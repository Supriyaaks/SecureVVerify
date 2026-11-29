"""
SecureVVerify — Person 3: Person 2 HTTP Ingestion Adapter.

Phase 4, Step 6:
- Implements an asynchronous HTTP adapter communicating with Person 2's verification API.
- Strictly supports:
  - POST /api/v1/verify/verify (Manual Verification)
  - POST /api/v1/verify/ocr (OCR Verification)
  - GET /health (Health Check)
- Validates outgoing requests against Person 2 request models.
- Validates and preserves all 6 fields of Person2VerificationResponse verbatim.
- Employs configurable connection and request timeouts.
- Catches and maps transport failures into domain-specific adapter exceptions.
- Never fabricates a successful or vehicle result when Person 2 fails or is unavailable.
- Supports dependency injection of httpx.AsyncClient for test isolation.
- Avoids leaking registration numbers, stack traces, or credentials in error messages and logs.
"""

import json
import logging
from typing import Optional, Union, Dict, Any
import httpx
from pydantic import ValidationError

from svv_person3.config import Settings, load_settings
from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
    Person2VerificationResponse,
)


logger = logging.getLogger("svv_person3.services.person2_adapter")

DEFAULT_TIMEOUT_SECONDS = 10.0


# ==============================================================================
# EXCEPTIONS
# ==============================================================================

class Person2AdapterError(Exception):
    """Base exception for all Person 2 HTTP adapter errors."""
    pass


class Person2ConnectionError(Person2AdapterError):
    """Raised when connection to Person 2 fails (e.g. connection refused, network down)."""
    pass


class Person2TimeoutError(Person2AdapterError):
    """Raised when a request to Person 2 exceeds the configured timeout."""
    pass


class Person2HTTPStatusError(Person2AdapterError):
    """Raised when Person 2 returns a non-2xx HTTP error status code."""
    def __init__(self, message: str, status_code: int, response_body: Optional[str] = None):
        super().__init__(message)
        self.status_code = status_code
        self.response_body = response_body


class Person2InvalidJSONError(Person2AdapterError):
    """Raised when Person 2 returns a response that cannot be parsed as JSON."""
    pass


class Person2ResponseValidationError(Person2AdapterError):
    """Raised when Person 2 returns a JSON response that fails Person2VerificationResponse schema."""
    pass


# ==============================================================================
# URL RESOLUTION HELPERS
# ==============================================================================

def resolve_verification_url(base_url: str, endpoint_suffix: str) -> str:
    """
    Safely resolves the complete URL for Person 2 verification endpoints.
    Normalizes base_url whether configured as host:port, /api/v1, or /api/v1/verify
    to avoid duplicate path segments.
    """
    clean_base = base_url.strip().rstrip("/")
    clean_suffix = endpoint_suffix.strip().lstrip("/")

    if clean_base.endswith("/api/v1/verify"):
        return f"{clean_base}/{clean_suffix}"
    elif clean_base.endswith("/api/v1"):
        return f"{clean_base}/verify/{clean_suffix}"
    elif clean_base.endswith("/verify"):
        return f"{clean_base}/{clean_suffix}"
    else:
        return f"{clean_base}/api/v1/verify/{clean_suffix}"


def resolve_health_url(base_url: str) -> str:
    """
    Safely resolves the Person 2 health check URL (GET /health).
    Strips api/v1 paths to locate the application root.
    """
    clean_base = base_url.strip().rstrip("/")
    if clean_base.endswith("/api/v1/verify"):
        root = clean_base[:-len("/api/v1/verify")]
    elif clean_base.endswith("/api/v1"):
        root = clean_base[:-len("/api/v1")]
    elif clean_base.endswith("/verify"):
        root = clean_base[:-len("/verify")]
    else:
        root = clean_base
    return f"{root.rstrip('/')}/health"


# ==============================================================================
# PERSON 2 HTTP ADAPTER
# ==============================================================================

class Person2Adapter:
    """
    Asynchronous HTTP client adapter for communicating with Person 2's verification service.
    
    Guarantees:
    - Never mutates, overrides, or fabricates Person 2 response fields.
    - All 6 response fields (registration_number, classification, verification_status,
      message, timestamp, correlation_id) are validated and preserved.
    - Fails cleanly with domain-specific exceptions on network, timeout, or HTTP errors.
    - Client lifecycle and resource cleanup are safely managed.
    """

    def __init__(
        self,
        base_url: Optional[str] = None,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        client: Optional[httpx.AsyncClient] = None,
        settings: Optional[Settings] = None,
    ):
        if settings is None:
            settings = load_settings()

        self.base_url = (base_url or settings.PERSON2_API_URL).strip()
        self.timeout = float(timeout)
        if self.timeout <= 0:
            raise ValueError(f"timeout must be greater than 0, received {self.timeout}")

        # Client lifecycle tracking
        if client is not None:
            self._client = client
            self._owns_client = False
        else:
            self._client = None
            self._owns_client = True

    def _get_client(self) -> httpx.AsyncClient:
        """Lazily creates or returns the active AsyncClient instance."""
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(self.timeout, connect=min(self.timeout, 5.0)),
                verify=True,
            )
            self._owns_client = True
        return self._client

    async def __aenter__(self) -> "Person2Adapter":
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        await self.close()

    async def close(self) -> None:
        """Closes the client only if owned by this adapter instance."""
        if self._owns_client and self._client is not None and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    async def verify_manual(
        self,
        request_input: Union[Person2ManualVerificationRequest, str, Dict[str, Any]],
    ) -> Person2VerificationResponse:
        """
        Sends a manual verification request to Person 2 (POST /api/v1/verify/verify).

        Args:
            request_input: Person2ManualVerificationRequest, registration number string, or dict.

        Returns:
            Validated, unmutated Person2VerificationResponse.

        Raises:
            Person2ConnectionError: If connection cannot be established.
            Person2TimeoutError: If the request times out.
            Person2HTTPStatusError: If Person 2 returns HTTP 4xx or 5xx.
            Person2InvalidJSONError: If response is not valid JSON.
            Person2ResponseValidationError: If response does not match the schema.
        """
        if isinstance(request_input, str):
            request_model = Person2ManualVerificationRequest(registration_number=request_input)
        elif isinstance(request_input, dict):
            request_model = Person2ManualVerificationRequest(**request_input)
        elif isinstance(request_input, Person2ManualVerificationRequest):
            request_model = request_input
        else:
            raise ValueError(
                f"Invalid request input type {type(request_input).__name__}. "
                "Expected Person2ManualVerificationRequest, str, or dict."
            )

        url = resolve_verification_url(self.base_url, "verify")
        logger.debug("Dispatching manual verification request to Person 2")
        return await self._execute_post(url, request_model.model_dump())

    async def verify_ocr(
        self,
        request_input: Union[Person2OCRVerificationRequest, Dict[str, Any]],
    ) -> Person2VerificationResponse:
        """
        Sends an OCR verification request to Person 2 (POST /api/v1/verify/ocr).

        Args:
            request_input: Person2OCRVerificationRequest or dict.

        Returns:
            Validated, unmutated Person2VerificationResponse.

        Raises:
            Person2ConnectionError: If connection cannot be established.
            Person2TimeoutError: If the request times out.
            Person2HTTPStatusError: If Person 2 returns HTTP 4xx or 5xx.
            Person2InvalidJSONError: If response is not valid JSON.
            Person2ResponseValidationError: If response does not match the schema.
        """
        if isinstance(request_input, dict):
            request_model = Person2OCRVerificationRequest(**request_input)
        elif isinstance(request_input, Person2OCRVerificationRequest):
            request_model = request_input
        else:
            raise ValueError(
                f"Invalid request input type {type(request_input).__name__}. "
                "Expected Person2OCRVerificationRequest or dict."
            )

        url = resolve_verification_url(self.base_url, "ocr")
        logger.debug("Dispatching OCR verification request to Person 2")
        payload = request_model.model_dump(exclude_none=True)
        return await self._execute_post(url, payload)

    async def health_check(self) -> bool:
        """
        Performs a health check request against Person 2 (GET /health).
        Returns True if Person 2 responds with HTTP 200, False otherwise.
        """
        url = resolve_health_url(self.base_url)
        client = self._get_client()
        try:
            response = await client.get(url, timeout=min(self.timeout, 5.0))
            return response.status_code == 200
        except Exception as e:
            logger.debug("Person 2 health check failed: %s", str(e))
            return False

    async def _execute_post(self, url: str, payload: Dict[str, Any]) -> Person2VerificationResponse:
        """
        Executes HTTP POST, enforces error handling, and validates response schema.
        Does not transmit credentials, tokens, or custom auth headers.
        """
        client = self._get_client()
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

        try:
            response = await client.post(url, json=payload, headers=headers)
        except httpx.TimeoutException as e:
            raise Person2TimeoutError(
                f"Request to Person 2 timed out after {self.timeout}s."
            ) from e
        except httpx.ConnectError as e:
            raise Person2ConnectionError(
                f"Failed to connect to Person 2 service at {url}."
            ) from e
        except httpx.NetworkError as e:
            raise Person2ConnectionError(
                f"Network communication failure while contacting Person 2: {str(e)}"
            ) from e
        except Exception as e:
            raise Person2ConnectionError(
                f"Unexpected transport failure contacting Person 2: {str(e)}"
            ) from e

        # Handle non-success HTTP status codes
        if response.status_code >= 400:
            sanitized_body = response.text[:300] if response.text else None
            raise Person2HTTPStatusError(
                f"Person 2 returned non-success HTTP status {response.status_code}.",
                status_code=response.status_code,
                response_body=sanitized_body,
            )

        # Parse JSON
        try:
            data = response.json()
        except Exception as e:
            raise Person2InvalidJSONError(
                f"Person 2 returned a non-JSON or malformed payload."
            ) from e

        if not isinstance(data, dict):
            raise Person2InvalidJSONError(
                f"Person 2 returned non-dictionary JSON: {type(data).__name__}."
            )

        # Validate response schema and field preservation
        try:
            return Person2VerificationResponse.model_validate(data)
        except ValidationError as e:
            messages = [
                f"{'.'.join(str(loc) for loc in err.get('loc', ()))}: {err.get('msg', str(err))}"
                for err in e.errors()
            ]
            clean_msg = "; ".join(messages)
            raise Person2ResponseValidationError(
                f"Person 2 response failed contract schema validation: {clean_msg}"
            ) from e

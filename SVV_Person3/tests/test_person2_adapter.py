"""
SecureVVerify — Person 3: Person 2 HTTP Ingestion Adapter Test Suite.

Verifies:
1. Manual verification endpoint dispatch and request payload (/api/v1/verify/verify).
2. OCR verification endpoint dispatch and request payload (/api/v1/verify/ocr).
3. Optional OCR fields handling (confidence_score, image_id).
4. Full validation and unmutated parsing of Person2VerificationResponse.
5. Exact preservation of all 6 Person 2 response fields.
6. Preserved ACTIVE response (VALID_VEHICLE / VALID).
7. Preserved EXPIRED response (INVALID_REGISTRATION / INVALID).
8. Preserved REVOKED response (REVOKED_REGISTRATION / INVALID).
9. Preserved UNREGISTERED response (UNREGISTERED_VEHICLE / NOT_FOUND).
10. Preserved INVALID_STRUCTURE response (INVALID_STRUCTURE / MALFORMED).
11. Preserved OCR_EXTRACTION_FAILED response (OCR_EXTRACTION_FAILED / ERROR).
12. Preserved SYSTEM_ERROR response (SYSTEM_ERROR / ERROR).
13. HTTP error response handling (HTTP 4xx / 5xx raises Person2HTTPStatusError).
14. Connection failure handling (httpx.ConnectError raises Person2ConnectionError).
15. Request timeout handling (httpx.TimeoutException raises Person2TimeoutError).
16. Non-JSON / malformed JSON handling (raises Person2InvalidJSONError).
17. Invalid response schema handling (raises Person2ResponseValidationError).
18. Missing required response fields rejection (raises Person2ResponseValidationError).
19. Base URL configuration and normalization across diverse URL formats.
20. Absence of authentication headers, admin tokens, or credentials in outgoing requests.
21. Injected httpx.AsyncClient lifecycle preservation (not unexpectedly closed).
22. Adapter health check endpoint operation.
"""

import json
import pytest
import httpx

from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
    Person2VerificationResponse,
)
from svv_person3.services.person2_adapter import (
    Person2Adapter,
    Person2AdapterError,
    Person2ConnectionError,
    Person2TimeoutError,
    Person2HTTPStatusError,
    Person2InvalidJSONError,
    Person2ResponseValidationError,
    resolve_verification_url,
    resolve_health_url,
)


VALID_TIMESTAMP = "2026-11-21T12:00:00.000000Z"
VALID_CORRELATION_ID = "550e8400-e29b-41d4-a716-446655440000"


def make_p2_response(
    registration_number: str = "KA01AB1234",
    classification: str = "VALID_VEHICLE",
    verification_status: str = "VALID",
    message: str = "Verification successful.",
    timestamp: str = VALID_TIMESTAMP,
    correlation_id: str = VALID_CORRELATION_ID,
) -> dict:
    """Helper creating a valid Person 2 response dictionary."""
    return {
        "registration_number": registration_number,
        "classification": classification,
        "verification_status": verification_status,
        "message": message,
        "timestamp": timestamp,
        "correlation_id": correlation_id,
    }


# ==============================================================================
# TESTS: ENDPOINTS & PAYLOADS
# ==============================================================================

@pytest.mark.anyio
async def test_manual_verification_endpoint_and_payload():
    """Manual verification sends POST to /api/v1/verify/verify with registration_number."""
    captured_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(200, json=make_p2_response())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(base_url="http://127.0.0.1:8001", client=client)

    response = await adapter.verify_manual("KA01AB1234")

    assert len(captured_requests) == 1
    req = captured_requests[0]
    assert req.method == "POST"
    assert req.url == "http://127.0.0.1:8001/api/v1/verify/verify"
    payload = json.loads(req.content.decode("utf-8"))
    assert payload == {"registration_number": "KA01AB1234"}

    assert isinstance(response, Person2VerificationResponse)
    assert response.registration_number == "KA01AB1234"


@pytest.mark.anyio
async def test_ocr_verification_endpoint_and_payload_with_optional_fields():
    """OCR verification sends POST to /api/v1/verify/ocr with all fields when supplied."""
    captured_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(200, json=make_p2_response())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(base_url="http://127.0.0.1:8001", client=client)

    req_model = Person2OCRVerificationRequest(
        registration_number="MH02CD5678",
        confidence_score=0.98,
        image_id="img_1234",
    )
    await adapter.verify_ocr(req_model)

    assert len(captured_requests) == 1
    req = captured_requests[0]
    assert req.method == "POST"
    assert req.url == "http://127.0.0.1:8001/api/v1/verify/ocr"
    payload = json.loads(req.content.decode("utf-8"))
    assert payload == {
        "registration_number": "MH02CD5678",
        "confidence_score": 0.98,
        "image_id": "img_1234",
    }


@pytest.mark.anyio
async def test_ocr_verification_omits_optional_fields_when_none():
    """OCR verification cleanly omits confidence_score and image_id if None."""
    captured_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(200, json=make_p2_response())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(base_url="http://127.0.0.1:8001", client=client)

    await adapter.verify_ocr({"registration_number": "DL01XY9999"})

    assert len(captured_requests) == 1
    payload = json.loads(captured_requests[0].content.decode("utf-8"))
    assert payload == {"registration_number": "DL01XY9999"}
    assert "confidence_score" not in payload
    assert "image_id" not in payload


# ==============================================================================
# TESTS: RESPONSE PRESERVATION ACROSS ALL 8 CLASSIFICATIONS
# ==============================================================================

@pytest.mark.anyio
@pytest.mark.parametrize(
    "classification,status,reg,msg",
    [
        ("VALID_VEHICLE", "VALID", "KA01AB1234", "Vehicle registration is valid and active."),
        ("INVALID_REGISTRATION", "INVALID", "KA01AB1234", "Vehicle registration has expired."),
        ("REVOKED_REGISTRATION", "INVALID", "KA01AB1234", "Vehicle registration has been revoked/blacklisted."),
        ("UNREGISTERED_VEHICLE", "NOT_FOUND", "KA01AB1234", "Vehicle registration record not found."),
        ("INVALID_STRUCTURE", "MALFORMED", "INVALID_FORMAT", "Vehicle registration syntax is invalid."),
        ("OCR_EXTRACTION_FAILED", "ERROR", "", "OCR text extraction failed: no plate detected."),
        ("SYSTEM_ERROR", "ERROR", "KA01AB1234", "Internal database connection failure."),
        ("UNKNOWN_STATUS", "ERROR", "KA01AB1234", "State registry reported unknown status code."),
    ],
)
async def test_preservation_of_all_person2_classifications(classification, status, reg, msg):
    """
    Every Person 2 classification and verification status must be parsed verbatim
    without alteration, rewriting, or reclassification.
    """
    mock_data = make_p2_response(
        registration_number=reg,
        classification=classification,
        verification_status=status,
        message=msg,
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=mock_data)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    resp = await adapter.verify_manual(reg if reg else "EMPTY")

    assert resp.registration_number == reg
    assert resp.classification == classification
    assert resp.verification_status == status
    assert resp.message == msg
    assert resp.timestamp == VALID_TIMESTAMP
    assert resp.correlation_id == VALID_CORRELATION_ID


# ==============================================================================
# TESTS: ERROR HANDLING & TRANSPORT FAILURES
# ==============================================================================

@pytest.mark.anyio
async def test_http_error_response_raises_status_error():
    """HTTP 4xx or 5xx responses must raise Person2HTTPStatusError."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, text="Bad Request: empty plate")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    with pytest.raises(Person2HTTPStatusError) as exc_info:
        await adapter.verify_manual("BAD_PLATE")

    assert exc_info.value.status_code == 400
    assert "400" in str(exc_info.value)
    assert issubclass(Person2HTTPStatusError, Person2AdapterError)


@pytest.mark.anyio
async def test_http_500_internal_error_raises_status_error():
    """HTTP 500 internal error raises Person2HTTPStatusError."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="Internal Server Error")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    with pytest.raises(Person2HTTPStatusError) as exc_info:
        await adapter.verify_manual("KA01AB1234")

    assert exc_info.value.status_code == 500


@pytest.mark.anyio
async def test_connection_failure_raises_connection_error():
    """httpx.ConnectError must be mapped to Person2ConnectionError."""
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused by peer", request=request)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    with pytest.raises(Person2ConnectionError) as exc_info:
        await adapter.verify_manual("KA01AB1234")

    assert "Failed to connect" in str(exc_info.value)
    assert issubclass(Person2ConnectionError, Person2AdapterError)


@pytest.mark.anyio
async def test_request_timeout_raises_timeout_error():
    """httpx.TimeoutException must be mapped to Person2TimeoutError."""
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Read operation timed out", request=request)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, timeout=5.0)

    with pytest.raises(Person2TimeoutError) as exc_info:
        await adapter.verify_manual("KA01AB1234")

    assert "timed out" in str(exc_info.value).lower()
    assert issubclass(Person2TimeoutError, Person2AdapterError)


@pytest.mark.anyio
async def test_invalid_json_raises_invalid_json_error():
    """Non-JSON response text raises Person2InvalidJSONError."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html><body>Not Found</body></html>", headers={"Content-Type": "text/html"})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    with pytest.raises(Person2InvalidJSONError):
        await adapter.verify_manual("KA01AB1234")


@pytest.mark.anyio
async def test_invalid_response_schema_raises_validation_error():
    """Response missing required fields or with wrong types raises Person2ResponseValidationError."""
    # Missing correlation_id
    bad_data = make_p2_response()
    del bad_data["correlation_id"]

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=bad_data)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    with pytest.raises(Person2ResponseValidationError) as exc_info:
        await adapter.verify_manual("KA01AB1234")

    assert "correlation_id" in str(exc_info.value).lower()
    assert issubclass(Person2ResponseValidationError, Person2AdapterError)


@pytest.mark.anyio
async def test_timezone_naive_timestamp_in_response_rejected():
    """Person 2 response returning timezone-naive timestamp must be rejected by validator."""
    bad_data = make_p2_response(timestamp="2026-11-21T12:00:00")  # Missing timezone

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=bad_data)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    with pytest.raises(Person2ResponseValidationError) as exc_info:
        await adapter.verify_manual("KA01AB1234")

    assert "timezone-naive" in str(exc_info.value).lower()


# ==============================================================================
# TESTS: SECURITY & HEADER INTEGRITY
# ==============================================================================

@pytest.mark.anyio
async def test_no_admin_token_or_secret_sent_in_headers():
    """
    Outgoing verification requests must NOT include Authorization, admin tokens,
    or internal API secrets.
    """
    captured_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(200, json=make_p2_response())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client)

    await adapter.verify_manual("KA01AB1234")

    assert len(captured_requests) == 1
    headers = captured_requests[0].headers

    assert "authorization" not in headers
    assert "x-admin-token" not in headers
    assert "x-api-key" not in headers
    assert headers.get("content-type") == "application/json"
    assert headers.get("accept") == "application/json"


# ==============================================================================
# TESTS: CLIENT LIFECYCLE & INJECTION
# ==============================================================================

@pytest.mark.anyio
async def test_injected_client_is_not_closed_by_adapter():
    """When an AsyncClient is injected, calling adapter.close() must NOT close the client."""
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json=make_p2_response()))
    client = httpx.AsyncClient(transport=transport)
    adapter = Person2Adapter(client=client)

    await adapter.verify_manual("KA01AB1234")
    assert not client.is_closed

    await adapter.close()
    assert not client.is_closed  # Client remains open for caller

    await client.aclose()
    assert client.is_closed


@pytest.mark.anyio
async def test_injected_client_is_not_closed_on_context_manager_exit():
    """When an AsyncClient is injected, exiting the adapter's async context does not close it."""
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json=make_p2_response()))
    client = httpx.AsyncClient(transport=transport)

    async with Person2Adapter(client=client) as adapter:
        await adapter.verify_manual("KA01AB1234")
        assert not client.is_closed

    assert not client.is_closed
    await client.aclose()


@pytest.mark.anyio
async def test_owned_client_is_closed_on_close():
    """When no client is injected, adapter creates and owns its client, closing it on close()."""
    adapter = Person2Adapter(base_url="http://127.0.0.1:8001")
    client = adapter._get_client()
    assert not client.is_closed

    await adapter.close()
    assert client.is_closed


# ==============================================================================
# TESTS: URL RESOLUTION LOGIC
# ==============================================================================

def test_resolve_verification_url_variations():
    """Verifies that resolve_verification_url produces clean URLs without duplicate segments."""
    # From root host
    assert resolve_verification_url("http://127.0.0.1:8001", "verify") == "http://127.0.0.1:8001/api/v1/verify/verify"
    assert resolve_verification_url("http://127.0.0.1:8001/", "verify") == "http://127.0.0.1:8001/api/v1/verify/verify"
    assert resolve_verification_url("http://127.0.0.1:8001", "ocr") == "http://127.0.0.1:8001/api/v1/verify/ocr"

    # From /api/v1
    assert resolve_verification_url("http://127.0.0.1:8001/api/v1", "verify") == "http://127.0.0.1:8001/api/v1/verify/verify"
    assert resolve_verification_url("http://127.0.0.1:8001/api/v1/", "ocr") == "http://127.0.0.1:8001/api/v1/verify/ocr"

    # From /api/v1/verify
    assert resolve_verification_url("http://127.0.0.1:8001/api/v1/verify", "verify") == "http://127.0.0.1:8001/api/v1/verify/verify"
    assert resolve_verification_url("http://127.0.0.1:8001/api/v1/verify/", "ocr") == "http://127.0.0.1:8001/api/v1/verify/ocr"


def test_resolve_health_url_variations():
    """Verifies health check URL resolution across base URL formats."""
    assert resolve_health_url("http://127.0.0.1:8001") == "http://127.0.0.1:8001/health"
    assert resolve_health_url("http://127.0.0.1:8001/") == "http://127.0.0.1:8001/health"
    assert resolve_health_url("http://127.0.0.1:8001/api/v1") == "http://127.0.0.1:8001/health"
    assert resolve_health_url("http://127.0.0.1:8001/api/v1/verify") == "http://127.0.0.1:8001/health"


# ==============================================================================
# TESTS: HEALTH CHECK OPERATION
# ==============================================================================

@pytest.mark.anyio
async def test_health_check_success():
    """health_check returns True on HTTP 200 response."""
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url == "http://127.0.0.1:8001/health"
        return httpx.Response(200, json={"status": "healthy"})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(base_url="http://127.0.0.1:8001", client=client)

    assert await adapter.health_check() is True


@pytest.mark.anyio
async def test_health_check_failure():
    """health_check returns False when Person 2 is unavailable or returns 500."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="Down")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(base_url="http://127.0.0.1:8001", client=client)

    assert await adapter.health_check() is False

"""
SecureVVerify — Person 3: Final Pipeline & Orchestrator Test Suite.

Verifies:
1. Manual verification successfully calls Person 2 and returns Person4VerificationOutput.
2. OCR verification successfully calls Person 2 and returns Person4VerificationOutput.
3. Manual request uses correct Person 2 endpoint (/api/v1/verify/verify) and body.
4. OCR request uses correct Person 2 endpoint (/api/v1/verify/ocr) and optional fields.
5. Actual Person 2 response is passed to PrivacyService.
6. Person 2 classification is preserved.
7. Person 2 verification_status is preserved.
8. All six original Person 2 fields remain unchanged.
9. Protected identifier is generated through existing privacy service.
10. Salted commitment is generated through existing privacy service.
11. Nonce is issued and consumed according to existing privacy service lifecycle.
12. Repeated caller-provided nonce is rejected (replay defense).
13. Person 2 connection failure is propagated safely.
14. Person 2 timeout is propagated safely.
15. Person 2 HTTP error is propagated safely.
16. Invalid Person 2 JSON is handled safely.
17. Invalid Person 2 response schema is handled safely.
18. Privacy service failure does not produce successful output.
19. Error outcomes preserve Person 2's actual classification and status.
20. Error outcomes do not receive inappropriate protected identifiers or commitments.
21. Blockchain record remains PENDING with is_confirmed=False.
22. No transaction hash or block number is fabricated.
23. Injected dependencies are not unexpectedly closed.
24. Internally owned dependencies are closed correctly.
25. Logs do not expose registration numbers or cryptographic secrets.
26. No direct Person 2 database access exists in the pipeline.
27. Delegated health check operation.
"""

import json
import logging
from datetime import datetime, timezone
from pathlib import Path
import pytest
import httpx
from pydantic import SecretStr

# Import models first
from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
    Person2VerificationResponse,
)
from svv_person3.models.person4_contract import Person4VerificationOutput
from svv_person3.config import Settings
from svv_person3.crypto.nonce_manager import NonceManager
from svv_person3.services.person2_adapter import (
    Person2Adapter,
    Person2ConnectionError,
    Person2TimeoutError,
    Person2HTTPStatusError,
    Person2InvalidJSONError,
    Person2ResponseValidationError,
)
from svv_person3.services.privacy_service import (
    PrivacyService,
    NonceLifecycleError,
    CryptographicOperationError,
)
from svv_person3.services.pipeline import (
    Person3Pipeline,
    PipelineError,
)


VALID_TIMESTAMP = "2026-11-21T12:00:00.000000Z"
VALID_CORRELATION_ID = "550e8400-e29b-41d4-a716-446655440000"

TEST_HMAC_HEX = "0123456789012345678901234567890123456789012345678901234567890123"
TEST_AES_HEX = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"


def make_p2_dict(
    registration_number: str = "KA01AB1234",
    classification: str = "VALID_VEHICLE",
    verification_status: str = "VALID",
    message: str = "Vehicle registration verified successfully.",
    timestamp: str = VALID_TIMESTAMP,
    correlation_id: str = VALID_CORRELATION_ID,
) -> dict:
    """Helper returning a standard Person 2 response dictionary."""
    return {
        "registration_number": registration_number,
        "classification": classification,
        "verification_status": verification_status,
        "message": message,
        "timestamp": timestamp,
        "correlation_id": correlation_id,
    }


# ==============================================================================
# FIXTURES
# ==============================================================================

@pytest.fixture
def test_settings(tmp_path: Path) -> Settings:
    """Fixture providing isolated Settings with valid 32-byte test keys."""
    return Settings(
        HMAC_SECRET_KEY=SecretStr(TEST_HMAC_HEX),
        AUDIT_AES_KEY=SecretStr(TEST_AES_HEX),
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH=tmp_path / "pipeline_test_nonces.db",
        PERSON2_API_URL="http://127.0.0.1:8001/api/v1/verify",
    )


@pytest.fixture
def nonce_manager(tmp_path: Path, test_settings: Settings) -> NonceManager:
    """Fixture providing an isolated temporary NonceManager."""
    mgr = NonceManager(db_path=tmp_path / "pipeline_nonces.db", ttl_seconds=300, settings=test_settings)
    yield mgr
    mgr.close()


@pytest.fixture
def privacy_service(test_settings: Settings, nonce_manager: NonceManager) -> PrivacyService:
    """Fixture providing an initialized PrivacyService instance with injected NonceManager."""
    service = PrivacyService(settings=test_settings, nonce_manager=nonce_manager)
    yield service
    service.close()


# ==============================================================================
# TESTS: END-TO-END VERIFICATION FLOW
# ==============================================================================

@pytest.mark.anyio
async def test_manual_verification_end_to_end(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """
    Manual verification sends POST to /api/v1/verify/verify with registration_number,
    receives response, applies cryptographic transformations, and returns Person4VerificationOutput.
    """
    captured_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(200, json=make_p2_dict())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    async with Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    ) as pipeline:
        output = await pipeline.verify_manual("KA01AB1234")

    # Assert request dispatch
    assert len(captured_requests) == 1
    req = captured_requests[0]
    assert req.method == "POST"
    assert req.url == "http://127.0.0.1:8001/api/v1/verify/verify"
    payload = json.loads(req.content.decode("utf-8"))
    assert payload == {"registration_number": "KA01AB1234"}

    # Assert output contract
    assert isinstance(output, Person4VerificationOutput)
    assert output.contract_version == "SVV-P3-P4-v1.0"
    assert output.registration_number == "KA01AB1234"
    assert output.classification == "VALID_VEHICLE"
    assert output.verification_status == "VALID"
    assert output.message == "Vehicle registration verified successfully."
    assert output.timestamp == VALID_TIMESTAMP
    assert output.correlation_id == VALID_CORRELATION_ID

    # Assert privacy evidence
    assert output.proof_metadata.has_protected_identifier is True
    assert output.proof_metadata.has_commitment is True
    assert output.proof_metadata.has_nonce is True
    assert output.proof_metadata.has_audit_encryption is True
    assert output.masked_plate == "KA 01 •••• 1234"

    # Assert pending blockchain record
    assert output.blockchain_record.confirmation_status == "PENDING"
    assert output.blockchain_record.is_confirmed is False
    assert output.blockchain_record.transaction_hash is None
    assert output.blockchain_record.block_number is None


@pytest.mark.anyio
async def test_ocr_verification_end_to_end_with_optional_fields(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """
    OCR verification sends POST to /api/v1/verify/ocr with all fields,
    receives response, applies cryptographic transformations, and returns Person4VerificationOutput.
    """
    captured_requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        return httpx.Response(200, json=make_p2_dict(registration_number="MH02CD5678"))

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    async with Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    ) as pipeline:
        output = await pipeline.verify_ocr(
            registration_number="MH02CD5678",
            confidence_score=0.97,
            image_id="img_9999",
        )

    # Assert request dispatch
    assert len(captured_requests) == 1
    req = captured_requests[0]
    assert req.method == "POST"
    assert req.url == "http://127.0.0.1:8001/api/v1/verify/ocr"
    payload = json.loads(req.content.decode("utf-8"))
    assert payload == {
        "registration_number": "MH02CD5678",
        "confidence_score": 0.97,
        "image_id": "img_9999",
    }

    # Assert output contract
    assert output.registration_number == "MH02CD5678"
    assert output.masked_plate == "MH 02 •••• 5678"
    assert output.proof_metadata.has_protected_identifier is True
    assert output.proof_metadata.has_commitment is True


# ==============================================================================
# TESTS: SESSION NONCE LIFECYCLE & REPLAY DEFENSE IN PIPELINE
# ==============================================================================

@pytest.mark.anyio
async def test_pipeline_issues_and_consumes_nonce_automatically(
    test_settings: Settings,
    privacy_service: PrivacyService,
    nonce_manager: NonceManager,
):
    """
    When session_nonce is omitted, the pipeline automatically coordinates nonce
    issuance and atomic consumption through PrivacyService.
    """
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=make_p2_dict())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )
    output = await pipeline.verify_manual("KA01AB1234")
    consumed_nonce = output.proof_metadata.nonce.session_nonce

    # Nonce was consumed
    assert len(consumed_nonce) == 32
    assert output.proof_metadata.nonce.is_consumed is True
    assert nonce_manager.is_nonce_valid(consumed_nonce) is False


@pytest.mark.anyio
async def test_pipeline_rejects_replayed_caller_provided_nonce(
    test_settings: Settings,
    privacy_service: PrivacyService,
    nonce_manager: NonceManager,
):
    """
    Supplying an already-consumed caller-provided nonce to the pipeline raises NonceLifecycleError.
    """
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=make_p2_dict())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    issued = nonce_manager.issue_nonce()
    target_nonce = issued.nonce

    # First execution succeeds
    out1 = await pipeline.verify_manual("KA01AB1234", session_nonce=target_nonce)
    assert out1.proof_metadata.nonce.session_nonce == target_nonce

    # Second execution with same nonce fails closed
    with pytest.raises(NonceLifecycleError):
        await pipeline.verify_manual("KA01AB1234", session_nonce=target_nonce)


# ==============================================================================
# TESTS: ERROR OUTCOMES PRESERVATION & SUPPRESSION
# ==============================================================================

@pytest.mark.anyio
@pytest.mark.parametrize(
    "classification,status,reg,expected_masked",
    [
        ("OCR_EXTRACTION_FAILED", "ERROR", "", "UNAVAILABLE (OCR FAILED)"),
        ("SYSTEM_ERROR", "ERROR", "KA01AB1234", "UNAVAILABLE (SYSTEM ERROR)"),
        ("UNKNOWN_STATUS", "ERROR", "KA01AB1234", "UNAVAILABLE (UNKNOWN STATUS)"),
        ("INVALID_STRUCTURE", "MALFORMED", "INVALID!", "UNAVAILABLE (INVALID STRUCTURE)"),
    ],
)
async def test_error_outcomes_preserve_person2_and_suppress_identifiers(
    test_settings: Settings,
    privacy_service: PrivacyService,
    classification: str,
    status: str,
    reg: str,
    expected_masked: str,
):
    """
    Error outcomes from Person 2 are preserved verbatim and do NOT receive
    protected vehicle identifiers or commitments.
    """
    mock_p2_error = make_p2_dict(
        registration_number=reg,
        classification=classification,
        verification_status=status,
        message="Technical processing message.",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=mock_p2_error)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    output = await pipeline.verify_manual(reg if reg else "EMPTY")

    # Person 2 decision preserved
    assert output.classification == classification
    assert output.verification_status == status

    # Vehicle-specific identifiers and commitments suppressed
    assert output.proof_metadata.protected_identifier is None
    assert output.proof_metadata.commitment is None

    # Masked plate formatted
    assert output.masked_plate == expected_masked


# ==============================================================================
# TESTS: PERSON 2 FAILURE PROPAGATION
# ==============================================================================

@pytest.mark.anyio
async def test_person2_connection_failure_propagates_safely(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """Connection failure to Person 2 backend raises Person2ConnectionError."""
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused by peer", request=request)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    with pytest.raises(Person2ConnectionError) as exc_info:
        await pipeline.verify_manual("KA01AB1234")

    assert "Failed to connect" in str(exc_info.value)


@pytest.mark.anyio
async def test_person2_timeout_propagates_safely(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """Request timeout contacting Person 2 backend raises Person2TimeoutError."""
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Timeout waiting for response", request=request)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    with pytest.raises(Person2TimeoutError) as exc_info:
        await pipeline.verify_manual("KA01AB1234")

    assert "timed out" in str(exc_info.value).lower()


@pytest.mark.anyio
async def test_person2_http_error_propagates_safely(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """HTTP 4xx or 5xx from Person 2 backend raises Person2HTTPStatusError."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, text="Bad Request")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    with pytest.raises(Person2HTTPStatusError) as exc_info:
        await pipeline.verify_manual("KA01AB1234")

    assert exc_info.value.status_code == 400


@pytest.mark.anyio
async def test_person2_invalid_json_propagates_safely(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """Non-JSON response from Person 2 backend raises Person2InvalidJSONError."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html>502 Bad Gateway</html>")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    with pytest.raises(Person2InvalidJSONError):
        await pipeline.verify_manual("KA01AB1234")


@pytest.mark.anyio
async def test_person2_invalid_schema_propagates_safely(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """Incomplete JSON response missing correlation_id raises Person2ResponseValidationError."""
    bad_data = make_p2_dict()
    del bad_data["correlation_id"]

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=bad_data)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    with pytest.raises(Person2ResponseValidationError):
        await pipeline.verify_manual("KA01AB1234")


# ==============================================================================
# TESTS: PRIVACY SERVICE FAILURE PROPAGATION
# ==============================================================================

@pytest.mark.anyio
async def test_privacy_service_crypto_failure_fails_closed(
    tmp_path: Path,
):
    """Missing HMAC key in PrivacyService causes pipeline to fail closed without output."""
    incomplete_settings = Settings(
        HMAC_SECRET_KEY=None,
        AUDIT_AES_KEY=SecretStr(TEST_AES_HEX),
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH=tmp_path / "test_nonces.db",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=make_p2_dict())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=incomplete_settings)
    privacy_svc = PrivacyService(settings=incomplete_settings)

    pipeline = Person3Pipeline(
        settings=incomplete_settings,
        person2_adapter=adapter,
        privacy_service=privacy_svc,
    )

    with pytest.raises(CryptographicOperationError):
        await pipeline.verify_manual("KA01AB1234")


# ==============================================================================
# TESTS: DEPENDENCY LIFECYCLE & INJECTION
# ==============================================================================

@pytest.mark.anyio
async def test_injected_dependencies_not_closed_by_pipeline(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """
    When Person2Adapter and PrivacyService are injected into Person3Pipeline,
    calling pipeline.close() does NOT close the injected instances.
    """
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json=make_p2_dict()))
    client = httpx.AsyncClient(transport=transport)
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    await pipeline.verify_manual("KA01AB1234")
    assert not client.is_closed

    await pipeline.close()

    # External dependencies remain open
    assert not client.is_closed
    assert privacy_service.nonce_manager is not None

    await client.aclose()


@pytest.mark.anyio
async def test_internally_owned_dependencies_closed_on_close(
    test_settings: Settings,
):
    """
    When Person3Pipeline creates its own dependencies, calling close() cleans them up.
    """
    pipeline = Person3Pipeline(settings=test_settings)
    adapter = pipeline.person2_adapter
    privacy_svc = pipeline.privacy_service

    assert adapter is not None
    assert privacy_svc is not None

    await pipeline.close()

    assert pipeline.person2_adapter is None
    assert pipeline.privacy_service is None


# ==============================================================================
# TESTS: PRIVACY & LOG LEAK PREVENTION
# ==============================================================================

@pytest.mark.anyio
async def test_no_registration_numbers_or_secrets_in_pipeline_logs(
    test_settings: Settings,
    privacy_service: PrivacyService,
    caplog: pytest.LogCaptureFixture,
):
    """
    Log inspection confirms that raw registration numbers, secrets, and keys
    are NEVER logged during pipeline execution.
    """
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=make_p2_dict())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    with caplog.at_level(logging.DEBUG):
        await pipeline.verify_manual("KA01AB1234")

    all_logs = caplog.text
    assert "KA01AB1234" not in all_logs
    assert TEST_HMAC_HEX not in all_logs
    assert TEST_AES_HEX not in all_logs


# ==============================================================================
# TESTS: INPUT MODEL COMPATIBILITY & NO DIRECT DATABASE ACCESS
# ==============================================================================

@pytest.mark.anyio
async def test_manual_verification_accepts_model_directly(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """Pipeline accepts Person2ManualVerificationRequest object directly."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=make_p2_dict())

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)
    pipeline = Person3Pipeline(settings=test_settings, person2_adapter=adapter, privacy_service=privacy_service)

    req_obj = Person2ManualVerificationRequest(registration_number="KA01AB1234")
    output = await pipeline.verify_manual(req_obj)

    assert output.registration_number == "KA01AB1234"
    assert output.classification == "VALID_VEHICLE"


@pytest.mark.anyio
async def test_ocr_verification_accepts_model_directly(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """Pipeline accepts Person2OCRVerificationRequest object directly."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=make_p2_dict(registration_number="MH02CD5678"))

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)
    pipeline = Person3Pipeline(settings=test_settings, person2_adapter=adapter, privacy_service=privacy_service)

    req_obj = Person2OCRVerificationRequest(registration_number="MH02CD5678", confidence_score=0.99)
    output = await pipeline.verify_ocr(req_obj)

    assert output.registration_number == "MH02CD5678"


@pytest.mark.anyio
async def test_pipeline_has_no_direct_person2_database_access(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """
    Confirms Person3Pipeline communicates exclusively via Person2Adapter (HTTP)
    and has no database drivers, connections, or queries directed at Person 2.
    """
    pipeline = Person3Pipeline(settings=test_settings, privacy_service=privacy_service)

    # Inspect pipeline attributes
    assert hasattr(pipeline, "person2_adapter")
    assert hasattr(pipeline, "privacy_service")
    assert not hasattr(pipeline, "db")
    assert not hasattr(pipeline, "database")
    assert not hasattr(pipeline, "session")
    assert not hasattr(pipeline, "sql")

    await pipeline.close()


# ==============================================================================
# TESTS: HEALTH CHECK DELEGATION
# ==============================================================================

@pytest.mark.anyio
async def test_pipeline_health_check_delegation(
    test_settings: Settings,
    privacy_service: PrivacyService,
):
    """Pipeline delegates health check to Person2Adapter."""
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url == "http://127.0.0.1:8001/health"
        return httpx.Response(200, json={"status": "healthy"})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    adapter = Person2Adapter(client=client, settings=test_settings)

    pipeline = Person3Pipeline(
        settings=test_settings,
        person2_adapter=adapter,
        privacy_service=privacy_service,
    )

    assert await pipeline.health_check() is True



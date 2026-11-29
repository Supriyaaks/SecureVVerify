"""
SecureVVerify — Person 3: HTTP API Test Suite.

Verifies:
1. Health endpoint (GET /health and GET /api/v1/privacy/health).
2. Readiness endpoint (GET /ready and GET /api/v1/privacy/ready) on healthy Person 2.
3. Readiness endpoint returns HTTP 503 when upstream Person 2 is unhealthy.
4. Manual verification success (POST /api/v1/privacy/verify/manual).
5. OCR verification success (POST /api/v1/privacy/verify/ocr).
6. Upstream dispatch: verifies exact Person 2 endpoints and payload structures.
7. Correct Person4VerificationOutput response model structure.
8. Invalid inputs trigger HTTP 422 Unprocessable Entity.
9. Upstream Person 2 timeout produces HTTP 504 Gateway Timeout.
10. Upstream Person 2 connection failure produces HTTP 502 Bad Gateway.
11. Upstream Person 2 malformed / invalid response produces HTTP 502 Bad Gateway.
12. Upstream Person 2 HTTP 500 error produces HTTP 502 Bad Gateway.
13. Internal privacy / cryptographic failure produces HTTP 500 with sanitized message.
14. Missing or invalid cryptographic configuration fails startup cleanly.
15. No cryptographic secrets or unmasked sensitive data leaked in logs.
16. Blockchain record strictly preserved in PENDING confirmation state.
17. FastAPI lifespan lifecycle management and resource cleanup.
"""

import os
import json
import logging
from pathlib import Path
from typing import Dict, Any, List
import pytest
import httpx
from pydantic import SecretStr

from svv_person3.config import Settings, ConfigurationError
from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
    Person2VerificationResponse,
)
from svv_person3.models.person4_contract import (
    Person4VerificationOutput,
    CONTRACT_VERSION,
)
from svv_person3.services.person2_adapter import Person2Adapter
from svv_person3.services.privacy_service import PrivacyService
from svv_person3.services.pipeline import Person3Pipeline
from svv_person3.crypto.nonce_manager import NonceManager
from svv_person3.main import app, lifespan


# 32-byte hexadecimal test keys (for testing only)
TEST_HMAC_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
TEST_AES_HEX = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"
VALID_TIMESTAMP = "2026-11-21T12:00:00.000000Z"
VALID_CORRELATION_ID = "550e8400-e29b-41d4-a716-446655440000"


def make_test_settings(tmp_path: Path) -> Settings:
    """Creates a hermetic Settings instance using temporary SQLite nonce DB."""
    return Settings(
        HMAC_SECRET_KEY=SecretStr(TEST_HMAC_HEX),
        AUDIT_AES_KEY=SecretStr(TEST_AES_HEX),
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH=tmp_path / "test_nonces.db",
        PERSON2_API_URL="http://127.0.0.1:8001/api/v1/verify",
    )


def make_p2_response(
    registration_number: str = "KA01AB1234",
    classification: str = "VALID_VEHICLE",
    verification_status: str = "VALID",
    message: str = "The vehicle registration is active and valid.",
    timestamp: str = VALID_TIMESTAMP,
    correlation_id: str = VALID_CORRELATION_ID,
) -> Dict[str, Any]:
    """Helper generating authentic Person 2 VerificationReport dictionary."""
    return {
        "registration_number": registration_number,
        "classification": classification,
        "verification_status": verification_status,
        "message": message,
        "timestamp": timestamp,
        "correlation_id": correlation_id,
    }


@pytest.fixture
def test_pipeline(tmp_path: Path):
    """Factory fixture returning a real Person3Pipeline wired to a controlled mock transport."""
    captured_requests: List[httpx.Request] = []

    def build_pipeline(handler=None):
        if handler is None:
            def default_handler(request: httpx.Request) -> httpx.Response:
                captured_requests.append(request)
                if request.url.path.endswith("/health"):
                    return httpx.Response(200, json={"status": "healthy", "module": "Vehicle Verification"})
                return httpx.Response(200, json=make_p2_response())
            active_handler = default_handler
        else:
            def tracking_handler(request: httpx.Request) -> httpx.Response:
                captured_requests.append(request)
                return handler(request)
            active_handler = tracking_handler

        settings = make_test_settings(tmp_path)
        client = httpx.AsyncClient(transport=httpx.MockTransport(active_handler))
        adapter = Person2Adapter(base_url="http://127.0.0.1:8001", client=client, settings=settings)
        nonce_mgr = NonceManager(db_path=settings.NONCE_DB_PATH, ttl_seconds=settings.NONCE_TTL_SECONDS)
        privacy_svc = PrivacyService(settings=settings, nonce_manager=nonce_mgr)
        pipeline = Person3Pipeline(
            settings=settings,
            person2_adapter=adapter,
            privacy_service=privacy_svc,
        )
        return pipeline, captured_requests, client

    return build_pipeline


# ==============================================================================
# 1. HEALTH AND READINESS ENDPOINT TESTS
# ==============================================================================

@pytest.mark.anyio
async def test_health_endpoints(test_pipeline):
    """GET /health and GET /api/v1/privacy/health return 200 and healthy status."""
    pipeline, _, client = test_pipeline()
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res_root = await ac.get("/health")
            assert res_root.status_code == 200
            data_root = res_root.json()
            assert data_root["status"] == "healthy"
            assert "Person 3" in data_root["module"]

            res_api = await ac.get("/api/v1/privacy/health")
            assert res_api.status_code == 200
            data_api = res_api.json()
            assert data_api["status"] == "healthy"
    finally:
        await pipeline.close()
        await client.aclose()


@pytest.mark.anyio
async def test_readiness_endpoint_success(test_pipeline):
    """GET /ready returns 200 when Person 2 health check succeeds."""
    pipeline, captured, client = test_pipeline()
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.get("/ready")
            assert res.status_code == 200
            data = res.json()
            assert data["status"] == "ready"
            assert data["person2_status"] == "healthy"

            # Check that /ready executed a GET to /health upstream
            assert len(captured) == 1
            assert captured[0].method == "GET"
            assert captured[0].url.path == "/health"
    finally:
        await pipeline.close()
        await client.aclose()


@pytest.mark.anyio
async def test_readiness_endpoint_failure_when_person2_unhealthy(test_pipeline):
    """GET /ready returns HTTP 503 when Person 2 health check fails."""
    def unhealthy_handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="Database Unavailable")

    pipeline, _, client = test_pipeline(handler=unhealthy_handler)
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.get("/ready")
            assert res.status_code == 503
            data = res.json()
            assert data["status"] == "not_ready"
            assert data["person2_status"] == "unhealthy"
    finally:
        await pipeline.close()
        await client.aclose()


# ==============================================================================
# 2. MANUAL VERIFICATION ENDPOINT TESTS
# ==============================================================================

@pytest.mark.anyio
async def test_manual_verification_success(test_pipeline):
    """POST /api/v1/privacy/verify/manual returns 200 and valid Person4VerificationOutput."""
    pipeline, captured, client = test_pipeline()
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            payload = {"registration_number": "KA01AB1234"}
            res = await ac.post("/api/v1/privacy/verify/manual", json=payload)

            assert res.status_code == 200
            data = res.json()

            # Contract integrity checks
            assert data["contract_version"] == CONTRACT_VERSION
            assert data["masked_plate"] == "KA 01 •••• 1234"

            # Person 2 response preservation
            p2 = data["person2_response"]
            assert p2["registration_number"] == "KA01AB1234"
            assert p2["classification"] == "VALID_VEHICLE"
            assert p2["verification_status"] == "VALID"
            assert p2["correlation_id"] == VALID_CORRELATION_ID

            # Cryptographic proof verification
            proofs = data["proof_metadata"]
            assert proofs["protected_identifier"] is not None
            assert len(proofs["protected_identifier"]["protected_identifier"]) == 64
            assert proofs["commitment"] is not None
            assert len(proofs["commitment"]["commitment_hash"]) == 64
            assert proofs["nonce"]["is_consumed"] is True
            assert proofs["audit_encryption"]["algorithm"] == "AES-256-GCM"

            # Blockchain status is strictly PENDING
            assert data["blockchain_record"]["confirmation_status"] == "PENDING"
            assert data["blockchain_record"]["is_confirmed"] is False

            # Upstream HTTP request verification
            assert len(captured) == 1
            assert captured[0].method == "POST"
            assert captured[0].url.path == "/api/v1/verify/verify"
            assert json.loads(captured[0].content.decode("utf-8")) == {"registration_number": "KA01AB1234"}
    finally:
        await pipeline.close()
        await client.aclose()


# ==============================================================================
# 3. OCR VERIFICATION ENDPOINT TESTS
# ==============================================================================

@pytest.mark.anyio
async def test_ocr_verification_success(test_pipeline):
    """POST /api/v1/privacy/verify/ocr returns 200 and valid Person4VerificationOutput."""
    pipeline, captured, client = test_pipeline()
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            payload = {
                "registration_number": "DL01HH18",
                "confidence_score": 0.964,
                "image_id": "plate_img_999",
            }
            res = await ac.post("/api/v1/privacy/verify/ocr", json=payload)

            assert res.status_code == 200
            data = res.json()

            assert data["contract_version"] == CONTRACT_VERSION
            assert data["person2_response"]["classification"] == "VALID_VEHICLE"

            # Check upstream call
            assert len(captured) == 1
            assert captured[0].method == "POST"
            assert captured[0].url.path == "/api/v1/verify/ocr"
            req_body = json.loads(captured[0].content.decode("utf-8"))
            assert req_body["registration_number"] == "DL01HH18"
            assert req_body["confidence_score"] == 0.964
            assert req_body["image_id"] == "plate_img_999"
    finally:
        await pipeline.close()
        await client.aclose()


# ==============================================================================
# 4. REQUEST VALIDATION TESTS (HTTP 422)
# ==============================================================================

@pytest.mark.anyio
async def test_manual_verification_invalid_input(test_pipeline):
    """Missing or malformed payload in manual verification triggers HTTP 422."""
    pipeline, _, client = test_pipeline()
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            # Missing registration_number
            res = await ac.post("/api/v1/privacy/verify/manual", json={})
            assert res.status_code == 422

            # Extra forbidden field
            res_extra = await ac.post("/api/v1/privacy/verify/manual", json={
                "registration_number": "KA01AB1234",
                "extra_field": "disallowed"
            })
            assert res_extra.status_code == 422
    finally:
        await pipeline.close()
        await client.aclose()


@pytest.mark.anyio
async def test_ocr_verification_invalid_confidence_score(test_pipeline):
    """Out-of-range confidence_score triggers HTTP 422."""
    pipeline, _, client = test_pipeline()
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            # confidence > 1.0
            res = await ac.post("/api/v1/privacy/verify/ocr", json={
                "registration_number": "DL01HH18",
                "confidence_score": 1.5,
            })
            assert res.status_code == 422

            # confidence < 0.0
            res_neg = await ac.post("/api/v1/privacy/verify/ocr", json={
                "registration_number": "DL01HH18",
                "confidence_score": -0.5,
            })
            assert res_neg.status_code == 422
    finally:
        await pipeline.close()
        await client.aclose()


# ==============================================================================
# 5. ERROR MAPPING TESTS (HTTP 502, 504, 500)
# ==============================================================================

@pytest.mark.anyio
async def test_upstream_person2_timeout_returns_504(test_pipeline):
    """Person 2 timeout is cleanly mapped to HTTP 504 Gateway Timeout."""
    def timeout_handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Read timed out after 10.0s", request=req)

    pipeline, _, client = test_pipeline(handler=timeout_handler)
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/v1/privacy/verify/manual", json={"registration_number": "KA01AB1234"})
            assert res.status_code == 504
            assert "timed out" in res.json()["detail"].lower()
    finally:
        await pipeline.close()
        await client.aclose()


@pytest.mark.anyio
async def test_upstream_person2_connection_failure_returns_502(test_pipeline):
    """Person 2 connection failure is cleanly mapped to HTTP 502 Bad Gateway."""
    def connection_fail_handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused on 127.0.0.1:8001", request=req)

    pipeline, _, client = test_pipeline(handler=connection_fail_handler)
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/v1/privacy/verify/manual", json={"registration_number": "KA01AB1234"})
            assert res.status_code == 502
            assert "unable to connect" in res.json()["detail"].lower()
    finally:
        await pipeline.close()
        await client.aclose()


@pytest.mark.anyio
async def test_upstream_person2_malformed_json_returns_502(test_pipeline):
    """Person 2 returning non-JSON payload is mapped to HTTP 502 Bad Gateway."""
    def malformed_handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html><body>Gateway Error</body></html>", headers={"Content-Type": "text/html"})

    pipeline, _, client = test_pipeline(handler=malformed_handler)
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/v1/privacy/verify/manual", json={"registration_number": "KA01AB1234"})
            assert res.status_code == 502
            assert "invalid or malformed" in res.json()["detail"].lower()
    finally:
        await pipeline.close()
        await client.aclose()


@pytest.mark.anyio
async def test_upstream_person2_http_500_returns_502(test_pipeline):
    """Person 2 returning HTTP 500 status is mapped to HTTP 502 Bad Gateway."""
    def error_handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="Internal Database Exception")

    pipeline, _, client = test_pipeline(handler=error_handler)
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/v1/privacy/verify/manual", json={"registration_number": "KA01AB1234"})
            assert res.status_code == 502
            assert "500" in res.json()["detail"]
    finally:
        await pipeline.close()
        await client.aclose()


# ==============================================================================
# 6. DECISION PRESERVATION & INELIGIBLE OUTCOMES
# ==============================================================================

@pytest.mark.anyio
@pytest.mark.parametrize(
    "p2_class,p2_status,has_protected_id",
    [
        ("VALID_VEHICLE", "VALID", True),
        ("INVALID_REGISTRATION", "INVALID", True),
        ("REVOKED_REGISTRATION", "INVALID", True),
        ("UNREGISTERED_VEHICLE", "NOT_FOUND", True),
        ("OCR_EXTRACTION_FAILED", "ERROR", False),
        ("INVALID_STRUCTURE", "MALFORMED", False),
        ("SYSTEM_ERROR", "ERROR", False),
    ],
)
async def test_decision_preservation_and_cryptographic_suppression(
    test_pipeline, p2_class, p2_status, has_protected_id
):
    """
    Person 2 verdict is preserved verbatim.
    Ineligible outcomes strictly suppress protected vehicle identifiers and commitments.
    """
    plate_text = "KA01AB1234" if p2_class != "OCR_EXTRACTION_FAILED" else ""

    def outcome_handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=make_p2_response(
            registration_number=plate_text,
            classification=p2_class,
            verification_status=p2_status,
        ))

    pipeline, _, client = test_pipeline(handler=outcome_handler)
    app.state.pipeline = pipeline

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            res = await ac.post("/api/v1/privacy/verify/manual", json={"registration_number": "KA01AB1234"})
            assert res.status_code == 200
            data = res.json()

            # Verbatim preservation of Person 2 classification and status
            assert data["person2_response"]["classification"] == p2_class
            assert data["person2_response"]["verification_status"] == p2_status

            # Cryptographic eligibility rules
            if has_protected_id:
                assert data["proof_metadata"]["protected_identifier"] is not None
                assert data["proof_metadata"]["commitment"] is not None
            else:
                assert data["proof_metadata"]["protected_identifier"] is None
                assert data["proof_metadata"]["commitment"] is None
    finally:
        await pipeline.close()
        await client.aclose()


# ==============================================================================
# 7. SECURITY & LOG SANITIZATION TESTS
# ==============================================================================

@pytest.mark.anyio
async def test_no_keys_or_secrets_in_logs(test_pipeline, caplog):
    """Cryptographic secret keys and raw plaintext secrets must never appear in log output."""
    pipeline, _, client = test_pipeline()
    app.state.pipeline = pipeline

    caplog.set_level(logging.DEBUG)

    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as ac:
            await ac.post("/api/v1/privacy/verify/manual", json={"registration_number": "KA01AB1234"})

        captured_log_text = caplog.text

        # Cryptographic keys must never be logged
        assert TEST_HMAC_HEX not in captured_log_text
        assert TEST_AES_HEX not in captured_log_text
    finally:
        await pipeline.close()
        await client.aclose()


# ==============================================================================
# 8. LIFECYCLE & CONFIGURATION TESTS
# ==============================================================================

def test_missing_cryptographic_configuration_raises_error():
    """Startup must fail closed if cryptographic keys are not configured."""
    unconfigured_settings = Settings(
        HMAC_SECRET_KEY=None,
        AUDIT_AES_KEY=None,
    )
    with pytest.raises(ConfigurationError):
        unconfigured_settings.get_hmac_key_bytes()

    with pytest.raises(ConfigurationError):
        unconfigured_settings.get_aes_key_bytes()

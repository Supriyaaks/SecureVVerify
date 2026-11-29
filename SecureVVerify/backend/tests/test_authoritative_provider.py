"""
Comprehensive Test Suite for Authoritative Vehicle Verification & Attestr RC Check Provider
Covers:
- Dynamic verification across arbitrary registration numbers
- Attestr RC Check API request format, headers (Basic auth + XAttestrSkipStore)
- Schema parsing: valid match (ACTIVE, SUSPENDED, REVOKED), no-record-found (valid: false)
- Error handling: insufficient credits (code 4005), invalid auth (code 4016), rate limit (429), timeout, malformed
- Multi-format validation: Standard, Bharat Series, Diplomatic, Temporary, Vintage, Defense/Military (unsupported)
- Unindexed plate handling when unconfigured (never labelling counterfeit)
"""

import pytest
import io
import json
import urllib.error
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient

from backend.main import app
from backend.services.authoritative_provider import (
    AuthoritativeVehicleProvider,
    VerificationOutcome,
    RegistrationCategory,
    detect_registration_format
)
from backend.db.session import SessionLocal

client = TestClient(app)


@pytest.fixture
def db_session():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


# ============================================================================
# 1. Multi-Format Detection Tests
# ============================================================================

def test_multi_format_detection_supported_and_unsupported():
    """Verifies that multi-category Indian registration formats are accurately detected."""
    # Standard State Series
    cat, sup, desc = detect_registration_format("KA03AB1234")
    assert cat == RegistrationCategory.STANDARD_STATE and sup is True

    cat, sup, desc = detect_registration_format("KA 44 L 6865")
    assert cat == RegistrationCategory.STANDARD_STATE and sup is True

    cat, sup, desc = detect_registration_format("DL 1C 1111")
    assert cat == RegistrationCategory.STANDARD_STATE and sup is True

    # Bharat Series (BH)
    cat, sup, desc = detect_registration_format("22BH1234AA")
    assert cat == RegistrationCategory.BHARAT_SERIES and sup is True

    # Diplomatic Corps (CD/CC/UN)
    cat, sup, desc = detect_registration_format("77CD1234")
    assert cat == RegistrationCategory.DIPLOMATIC and sup is True

    # Temporary / Trade Certificate
    cat, sup, desc = detect_registration_format("KA03TR1234")
    assert cat == RegistrationCategory.TEMPORARY_TRADE and sup is True

    # Vintage Motor Vehicle
    cat, sup, desc = detect_registration_format("DLVA0001AA")
    assert cat == RegistrationCategory.VINTAGE and sup is True

    # Defense / Military (Unsupported on civilian MoRTH/Attestr)
    cat, sup, desc = detect_registration_format("21D123456B")
    assert cat == RegistrationCategory.DEFENSE_MILITARY and sup is False

    # Malformed / Invalid
    cat, sup, desc = detect_registration_format("XYZ!@#123")
    assert cat == RegistrationCategory.UNSUPPORTED_FORMAT and sup is False


def test_unsupported_defense_format_returns_inconclusive(db_session):
    """
    Military plates are not indexed in civilian MoRTH/Attestr databases.
    The provider must return INCONCLUSIVE and explain the military registry separation.
    """
    provider = AuthoritativeVehicleProvider()
    result = provider.lookup_vehicle("21D123456B", db_session)

    assert result.outcome == VerificationOutcome.INCONCLUSIVE
    assert result.format_category == RegistrationCategory.DEFENSE_MILITARY.value
    assert "defense" in result.message.lower() or "military" in result.message.lower()


# ============================================================================
# 2. Local State RTO Ledger & Absent Vehicle Tests
# ============================================================================

def test_absent_plate_returns_verified_not_found(db_session):
    """
    When a plate is queried and does not exist in the local SQLite database,
    it must return VERIFIED_NOT_FOUND with database_status="NOT_FOUND",
    accurately reflecting that the database lookup completed successfully and no record exists.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = None
    provider.vahan_api_key = None
    provider.vahan_endpoint = None

    # Dynamic test plate (not in local DB)
    dynamic_plate = "KA 44 L 6865"
    result = provider.lookup_vehicle(dynamic_plate, db_session)

    assert result.outcome == VerificationOutcome.VERIFIED_NOT_FOUND
    assert result.is_official_national_source is False
    assert result.status == "UNKNOWN"
    assert result.status_code == 0
    assert result.database_status == "NOT_FOUND"
    assert "not found" in result.message.lower()


def test_invalid_registration_format(db_session):
    """
    Malformed or non-conforming plate numbers must return INVALID_FORMAT.
    """
    provider = AuthoritativeVehicleProvider()
    result = provider.lookup_vehicle("INVALID123", db_session)
    assert result.outcome == VerificationOutcome.INVALID_FORMAT
    assert result.status == "INVALID_FORMAT"
    assert result.status_code == 0
    assert result.format_category == "UNSUPPORTED_FORMAT"
    assert result.database_status == "NOT_QUERIED"


def test_local_database_unavailable():
    """
    When the database cannot be queried (e.g. connection lost or I/O error),
    it must return DATABASE_UNAVAILABLE, never silently treating it as unregistered.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = None
    mock_db = MagicMock()
    mock_db.query.side_effect = Exception("SQLite disk I/O error or connection lost")
    result = provider.lookup_vehicle("KA03AB1234", mock_db)
    assert result.outcome == VerificationOutcome.DATABASE_UNAVAILABLE
    assert result.status == "DATABASE_UNAVAILABLE"
    assert result.database_status == "UNAVAILABLE"


def test_inactive_and_expired_registration(db_session):
    """
    Vehicles with expired fitness certificates must return SUSPENDED status.
    """
    from backend.models.registration import Registration
    from backend.repositories.registration_repo import RegistrationRepository
    from backend.services.blockchain_adapter import PrivacyModule

    privacy = PrivacyModule()
    repo = RegistrationRepository(db_session)

    p_id = privacy.generate_protected_identifier("KA01EX1111").hex()
    reg = repo.create(
        registration_number="KA01EX1111",
        normalized_number="KA01EX1111",
        protected_id=p_id,
        status="ACTIVE",
        fitness_expiry="2020-01-01"
    )
    try:
        provider = AuthoritativeVehicleProvider()
        provider.attestr_api_key = None
        result = provider.lookup_vehicle("KA01EX1111", db_session)
        assert result.outcome == VerificationOutcome.VERIFIED_MATCH
        assert result.status == "SUSPENDED"
        assert result.status_code == 2
    finally:
        db_session.delete(reg)
        db_session.commit()


def test_blockchain_unavailable_preserves_db_result(db_session):
    """
    When blockchain RPC node is unreachable, the system must report blockchainStatus=UNAVAILABLE
    while preserving the successful local database match.
    """
    from backend.services.verification_service import verify_vehicle, VerificationRequest
    from backend.services.blockchain_adapter import PrivacyModule

    class BrokenAdapter:
        def is_connected(self):
            return False
        def get_vehicle_status(self, p_id):
            raise ConnectionError("Blockchain node unreachable")

    privacy = PrivacyModule()
    req = VerificationRequest(plateNumber="KA03AB1234", inputMode="manual")
    res = verify_vehicle(req, adapter=BrokenAdapter(), privacy=privacy, db=db_session)
    assert res.outcome == "VERIFIED_MATCH"
    assert res.status == "ACTIVE"
    assert res.statusCode == 1
    assert res.blockchainStatus == "UNAVAILABLE"
    assert res.databaseStatus == "MATCH"


def test_local_db_match_returns_verified_match_with_regional_source(db_session):
    """
    When a vehicle exists in local State RTO database, it returns VERIFIED_MATCH
    while accurately reporting the source as local ledger, not national MoRTH.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = None

    result = provider.lookup_vehicle("KA03AB1234", db_session)

    assert result.outcome == VerificationOutcome.VERIFIED_MATCH
    assert result.is_official_national_source is False
    assert "State RTO" in result.source
    assert result.status_code == 1
    assert result.masked_plate == "KA***34"


# ============================================================================
# 3. Attestr Vehicle RC Check API Integration Tests (Mocked API)
# ============================================================================

def test_attestr_valid_match_response_parsing(db_session):
    """
    Simulates Attestr HTTP 200 response with valid: true.
    Asserts request format, Basic auth, XAttestrSkipStore header, tracing ID,
    and DPDP-compliant omission of personal owner data.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "test_attestr_token_secret"

    mock_resp_body = {
        "valid": True,
        "status": "ACTIVE",
        "class": "Motor Car (LMV)",
        "fuel": "PETROL",
        "rto": "RTO, BANGALORE (CENTRAL)",
        "regDate": "2023-01-15",
        "fitnessUpto": "2038-01-14",
        "owner": "CONFIDENTIAL_OWNER_NAME_SHOULD_BE_FILTERED",
        "financed": False
    }

    mock_response = MagicMock()
    mock_response.getcode.return_value = 200
    mock_response.read.return_value = json.dumps(mock_resp_body).encode("utf-8")
    mock_response.headers = {"x-attestr-id": "6720abc99812ef"}
    mock_response.__enter__.return_value = mock_response

    captured_request = {}

    def mock_urlopen(req, timeout):
        captured_request["url"] = req.full_url
        captured_request["headers"] = dict(req.headers)
        captured_request["body"] = json.loads(req.data.decode("utf-8"))
        captured_request["timeout"] = timeout
        return mock_response

    with patch("urllib.request.urlopen", side_effect=mock_urlopen):
        result = provider.lookup_vehicle("KA 44 L 6865", db_session)

    # 1. Verify Request shape
    assert captured_request["url"] == "https://api.attestr.com/api/v2/public/checkx/rc"
    assert "Basic test_attestr_token_secret" in captured_request["headers"].get("Authorization", "")
    assert captured_request["headers"].get("Xattestrskipstore") == "true"
    assert captured_request["body"] == {"reg": "KA44L6865"}

    # 2. Verify Parsed Result
    assert result.outcome == VerificationOutcome.VERIFIED_MATCH
    assert result.is_official_national_source is True
    assert result.status == "ACTIVE"
    assert result.status_code == 1
    assert result.traceable_reference == "6720abc99812ef"
    assert result.vehicle_class == "Motor Car (LMV)"
    assert result.fuel_type == "PETROL"
    assert result.issuing_authority == "RTO, BANGALORE (CENTRAL)"
    assert result.registration_date == "2023-01-15"
    assert result.fitness_expiry == "2038-01-14"

    # 3. Verify Privacy Preservation: Owner name must NOT be leaked
    assert "CONFIDENTIAL_OWNER_NAME" not in str(result.raw_details)


def test_attestr_status_mappings_suspended_and_revoked(db_session):
    """Verifies that non-active statuses (SUSPENDED, REVOKED) from Attestr are accurately mapped."""
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "valid-key"

    # Case 1: SUSPENDED
    mock_susp = MagicMock()
    mock_susp.getcode.return_value = 200
    mock_susp.read.return_value = json.dumps({"valid": True, "status": "SUSPENDED"}).encode("utf-8")
    mock_susp.headers = {"x-attestr-id": "attestr-susp-id"}
    mock_susp.__enter__.return_value = mock_susp

    with patch("urllib.request.urlopen", return_value=mock_susp):
        res_susp = provider.lookup_vehicle("MH12AB1234", db_session)

    assert res_susp.outcome == VerificationOutcome.VERIFIED_MATCH
    assert res_susp.status == "SUSPENDED"
    assert res_susp.status_code == 2

    # Case 2: REVOKED / BLACKLISTED
    mock_rev = MagicMock()
    mock_rev.getcode.return_value = 200
    mock_rev.read.return_value = json.dumps({"valid": True, "status": "REVOKED"}).encode("utf-8")
    mock_rev.headers = {"x-attestr-id": "attestr-rev-id"}
    mock_rev.__enter__.return_value = mock_rev

    with patch("urllib.request.urlopen", return_value=mock_rev):
        res_rev = provider.lookup_vehicle("MH12AB1234", db_session)

    assert res_rev.outcome == VerificationOutcome.VERIFIED_MATCH
    assert res_rev.status == "REVOKED"
    assert res_rev.status_code == 3


def test_attestr_no_record_found_response(db_session):
    """
    Attestr returns valid: false with a message when an RC number is not found.
    Must map to VERIFIED_NOT_FOUND.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "valid-key"

    mock_resp = MagicMock()
    mock_resp.getcode.return_value = 200
    mock_resp.read.return_value = json.dumps({
        "valid": False,
        "message": "No vehicle record found in the central Parivahan database."
    }).encode("utf-8")
    mock_resp.headers = {"x-attestr-id": "trace-404"}
    mock_resp.__enter__.return_value = mock_resp

    with patch("urllib.request.urlopen", return_value=mock_resp):
        result = provider.lookup_vehicle("DL09ZZ9999", db_session)

    assert result.outcome == VerificationOutcome.VERIFIED_NOT_FOUND
    assert result.is_official_national_source is True
    assert "no vehicle record exists" in result.message.lower() or "no vehicle record found" in result.message.lower()


def test_attestr_insufficient_credits_code_4005(db_session):
    """
    When Attestr returns HTTP 400 with code 4005 (low credit balance),
    must return SOURCE_UNAVAILABLE and clearly report credits balance.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "valid-key"

    err = urllib.error.HTTPError(
        url="https://api.attestr.com/api/v2/public/checkx/rc",
        code=400,
        msg="Bad Request",
        hdrs={"x-attestr-id": "trace-low-credits"},
        fp=io.BytesIO(b'{"code": 4005, "message": "Operation could not be performed due to low credits balance"}')
    )

    with patch("urllib.request.urlopen", side_effect=err):
        result = provider.lookup_vehicle("KA44L6865", db_session)

    assert result.outcome == VerificationOutcome.SOURCE_UNAVAILABLE
    assert result.is_official_national_source is True
    assert "credit" in result.message.lower()


def test_attestr_invalid_authorization_code_4016(db_session):
    """
    When Attestr rejects API token (HTTP 401, code 4016),
    must return SOURCE_UNAVAILABLE and report invalid authorization.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "invalid-token"

    err = urllib.error.HTTPError(
        url="https://api.attestr.com/api/v2/public/checkx/rc",
        code=401,
        msg="Unauthorized",
        hdrs={"x-attestr-id": "trace-auth-fail"},
        fp=io.BytesIO(b'{"code": 4016, "message": "Invalid client authorization"}')
    )

    with patch("urllib.request.urlopen", side_effect=err):
        result = provider.lookup_vehicle("KA44L6865", db_session)

    assert result.outcome == VerificationOutcome.SOURCE_UNAVAILABLE
    assert result.is_official_national_source is True
    assert "authorization failed" in result.message.lower() or "invalid" in result.message.lower()


def test_attestr_rate_limit_exceeded(db_session):
    """
    When Attestr returns HTTP 429 (rate limit),
    must return SOURCE_UNAVAILABLE without crashing.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "valid-key"

    err = urllib.error.HTTPError(
        url="https://api.attestr.com/api/v2/public/checkx/rc",
        code=429,
        msg="Too Many Requests",
        hdrs={},
        fp=io.BytesIO(b'{"message": "Rate limit exceeded"}')
    )

    with patch("urllib.request.urlopen", side_effect=err):
        result = provider.lookup_vehicle("KA44L6865", db_session)

    assert result.outcome == VerificationOutcome.SOURCE_UNAVAILABLE
    assert "rate limit" in result.message.lower()


def test_attestr_timeout_handling(db_session):
    """
    When Attestr network connection times out,
    must return SOURCE_UNAVAILABLE and record timeout error cleanly.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "valid-key"

    with patch("urllib.request.urlopen", side_effect=TimeoutError("Request timed out after 5.0s")):
        result = provider.lookup_vehicle("KA44L6865", db_session)

    assert result.outcome == VerificationOutcome.SOURCE_UNAVAILABLE
    assert "timed out" in result.message.lower()


def test_attestr_malformed_response_handling(db_session):
    """
    When Attestr returns HTML error page or corrupted non-JSON body,
    must return INCONCLUSIVE without throwing an uncaught exception.
    """
    provider = AuthoritativeVehicleProvider()
    provider.attestr_api_key = "valid-key"

    mock_resp = MagicMock()
    mock_resp.getcode.return_value = 200
    mock_resp.read.return_value = b"<html><body>Cloudflare Gateway 502 Bad Gateway</body></html>"
    mock_resp.headers = {}
    mock_resp.__enter__.return_value = mock_resp

    with patch("urllib.request.urlopen", return_value=mock_resp):
        result = provider.lookup_vehicle("KA44L6865", db_session)

    assert result.outcome == VerificationOutcome.INCONCLUSIVE
    assert "unparseable" in result.message.lower()


# ============================================================================
# 4. OCR Correction to API Verification Flow
# ============================================================================

def test_ocr_correction_flow_integration():
    """
    Verifies that when OCR extraction returns a plate with ambiguities (e.g. 'KAO3AB1234'),
    passing the corrected plate ('KA03AB1234') to /api/v1/verify
    matches the authoritative record and returns ACTIVE status code 1.
    """
    # 1. Uncorrected plate with ambiguity
    resp_ambiguous = client.post(
        "/api/v1/verify",
        json={"plateNumber": "KAO3AB1234", "inputMode": "image"}
    )
    assert resp_ambiguous.status_code == 200
    data_amb = resp_ambiguous.json()
    # resolve_ocr_ambiguity automatically normalizes KAO3AB1234 -> KA03AB1234
    assert data_amb["status"] == "ACTIVE"
    assert data_amb["statusCode"] == 1

    # 2. Explicitly corrected plate
    resp_corrected = client.post(
        "/api/v1/verify",
        json={"plateNumber": "KA03AB1234", "inputMode": "image"}
    )
    assert resp_corrected.status_code == 200
    data_corr = resp_corrected.json()
    assert data_corr["status"] == "ACTIVE"
    assert data_corr["statusCode"] == 1
    assert data_corr["outcome"] == "VERIFIED_MATCH"


def test_image_extraction_to_verification_regression():
    """
    Regression Test:
    Proves that a valid number plate image extraction followed by confirmation
    verifies the exact same record as manual entry.
    Also verifies that unindexed plates preserve SOURCE_UNAVAILABLE and INCONCLUSIVE
    safeguards without treating OCR discrepancies as proof that a vehicle is invalid.
    """
    import os

    image_path = "sample_plate.png"
    assert os.path.exists(image_path), f"Sample image {image_path} must exist for regression testing."

    # 1. Image upload and OCR extraction
    with open(image_path, "rb") as f:
        resp_ocr = client.post(
            "/api/v1/ocr/extract",
            files={"plate_image": ("sample_plate.png", f, "image/png")}
        )
    assert resp_ocr.status_code == 200
    ocr_data = resp_ocr.json()
    extracted_text = ocr_data["extractedText"]
    normalized_plate = ocr_data["normalizedPlate"]

    # In sample_plate.png, 'O' is disambiguated to '0'
    assert extracted_text == "KAO3AB1234"
    assert normalized_plate == "KA03AB1234"

    # 2. Image Path: verification with extracted/confirmed plate
    resp_img_verify = client.post(
        "/api/v1/verify",
        json={"plateNumber": normalized_plate, "inputMode": "image"}
    )
    assert resp_img_verify.status_code == 200
    img_result = resp_img_verify.json()

    # 3. Manual Path: verification with identical manual entry
    resp_manual_verify = client.post(
        "/api/v1/verify",
        json={"plateNumber": "KA03AB1234", "inputMode": "manual"}
    )
    assert resp_manual_verify.status_code == 200
    manual_result = resp_manual_verify.json()

    # 4. Strict parity check between Image and Manual verification paths
    assert img_result["status"] == "ACTIVE"
    assert manual_result["status"] == "ACTIVE"
    assert img_result["statusCode"] == 1
    assert manual_result["statusCode"] == 1
    assert img_result["outcome"] == "VERIFIED_MATCH"
    assert manual_result["outcome"] == "VERIFIED_MATCH"
    assert img_result["protectedId"] == manual_result["protectedId"]
    assert img_result["txReference"] == manual_result["txReference"]
    assert img_result["maskedPlate"] == manual_result["maskedPlate"]
    assert img_result["permittedDetails"] == manual_result["permittedDetails"]

    # 5. Non-matching / unindexed plate must return VERIFIED_NOT_FOUND when absent from local DB
    resp_unindexed = client.post(
        "/api/v1/verify",
        json={"plateNumber": "KA99ZZ9999", "inputMode": "image"}
    )
    assert resp_unindexed.status_code == 200
    unindexed_data = resp_unindexed.json()
    assert unindexed_data["outcome"] == "VERIFIED_NOT_FOUND"
    assert unindexed_data["status"] == "UNKNOWN"
    assert unindexed_data["databaseStatus"] == "NOT_FOUND"
    assert "not found in the authorized" in unindexed_data["verificationMessage"]

    # 6. Safeguard: Defense / Military format must return INCONCLUSIVE
    resp_defense = client.post(
        "/api/v1/verify",
        json={"plateNumber": "21D123456B", "inputMode": "image"}
    )
    assert resp_defense.status_code == 200
    defense_data = resp_defense.json()
    assert defense_data["outcome"] == "INCONCLUSIVE"
    assert "Defense" in defense_data["verificationMessage"]

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.validation_service import InputValidationError
from app.repositories.vehicle_repository import MockVehicleRepository
from app.services.verification_service import VerificationService
from app.services.result_service import ResultService

client = TestClient(app)

# ==============================================================================
# FEATURE 8: OCR INTEGRATION TESTS
# ==============================================================================

def test_ocr_valid_active_vehicle():
    # Valid OCR input matching an ACTIVE mock record
    payload = {
        "registration_number": "KA01AB1234",
        "confidence_score": 0.95,
        "image_id": "img_1"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["registration_number"] == "KA01AB1234"
    assert data["classification"] == "VALID_VEHICLE"
    assert data["verification_status"] == "VALID"

def test_ocr_valid_expired_vehicle():
    # Valid OCR input matching an EXPIRED mock record
    payload = {
        "registration_number": "DL05CD1234",
        "confidence_score": 0.80,
        "image_id": "img_2"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200
    assert response.json()["classification"] == "INVALID_REGISTRATION"
    assert response.json()["verification_status"] == "INVALID"

def test_ocr_empty_registration():
    # Empty registration number -> OCR_EXTRACTION_FAILED
    payload = {
        "registration_number": "",
        "confidence_score": 0.5,
        "image_id": "img_3"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200
    assert response.json()["classification"] == "OCR_EXTRACTION_FAILED"
    assert response.json()["verification_status"] == "MALFORMED"

def test_ocr_whitespace_registration():
    # Whitespace only -> OCR_EXTRACTION_FAILED
    payload = {
        "registration_number": "   ",
        "confidence_score": 0.5,
        "image_id": "img_4"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200
    assert response.json()["classification"] == "OCR_EXTRACTION_FAILED"

def test_ocr_missing_registration():
    # Missing registration number field
    payload = {
        "confidence_score": 0.5,
        "image_id": "img_5"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 422 # Pydantic validation error

def test_ocr_malformed_text():
    # Non-empty but malformed text -> INVALID_STRUCTURE
    payload = {
        "registration_number": "INVALID123",
        "confidence_score": 0.9,
        "image_id": "img_6"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200
    assert response.json()["classification"] == "INVALID_STRUCTURE"
    assert response.json()["verification_status"] == "MALFORMED"

def test_ocr_confidence_below_zero():
    # Confidence score < 0.0 -> 422
    payload = {
        "registration_number": "KA01AB1234",
        "confidence_score": -0.1,
        "image_id": "img_7"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 422

def test_ocr_confidence_above_one():
    # Confidence score > 1.0 -> 422
    payload = {
        "registration_number": "KA01AB1234",
        "confidence_score": 1.1,
        "image_id": "img_8"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 422

def test_ocr_confidence_zero():
    # Confidence score == 0.0 -> PASS (valid range)
    payload = {
        "registration_number": "KA01AB1234",
        "confidence_score": 0.0,
        "image_id": "img_9"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200

def test_ocr_confidence_one():
    # Confidence score == 1.0 -> PASS (valid range)
    payload = {
        "registration_number": "KA01AB1234",
        "confidence_score": 1.0,
        "image_id": "img_10"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200

def test_ocr_optional_fields_omitted():
    # Omit confidence_score and image_id
    payload = {
        "registration_number": "KA01AB1234"
    }
    response = client.post("/api/v1/verify/ocr", json=payload)
    assert response.status_code == 200
    assert response.json()["classification"] == "VALID_VEHICLE"

def test_ocr_database_lookup_failure():
    # Inject failing repository
    from app.api.v1.endpoints.verification import get_verification_service
    from unittest.mock import MagicMock

    failing_repo = MagicMock()
    failing_repo.get_vehicle_by_reg_number.side_effect = Exception("DB Fail")
    app.dependency_overrides[get_verification_service] = lambda: VerificationService(failing_repo)
    try:
        payload = {"registration_number": "KA01AB1234"}
        response = client.post("/api/v1/verify/ocr", json=payload)
        assert response.status_code == 200
        assert response.json()["classification"] == "DATABASE_UNAVAILABLE"
        assert response.json()["verification_status"] == "ERROR"
    finally:
        app.dependency_overrides.clear()

def test_regression_manual_endpoints():
    # Ensure /input still works
    response = client.post("/api/v1/verify/input", json={"registration_number": "ka01ab1234"})
    assert response.status_code == 200
    assert "normalized_number" in response.json()

    # Ensure /verify still works
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB1234"})
    assert response.status_code == 200
    assert "verification_status" in response.json()

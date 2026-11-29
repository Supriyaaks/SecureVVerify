import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.validation_service import process_vehicle_input, InputValidationError

client = TestClient(app)

# ==========================================
# FEATURE 1: UNIT TESTS (Input Processing)
# ==========================================

def test_service_normal_input():
    assert process_vehicle_input("KA01AB1234") == "KA01AB1234"

def test_service_lowercase_input():
    assert process_vehicle_input("ka01ab1234") == "KA01AB1234"

def test_service_leading_trailing_spaces():
    assert process_vehicle_input("  KA01AB1234  ") == "KA01AB1234"

def test_service_internal_spaces():
    # Feature 1 must preserve internal spaces
    assert process_vehicle_input("KA 01 AB 1234") == "KA 01 AB 1234"

def test_service_empty_input():
    with pytest.raises(InputValidationError) as exc:
        process_vehicle_input("")
    assert "cannot be empty" in exc.value.message

def test_service_whitespace_only_input():
    with pytest.raises(InputValidationError) as exc:
        process_vehicle_input("   ")
    assert "cannot be empty" in exc.value.message

def test_service_none_input():
    with pytest.raises(InputValidationError):
        process_vehicle_input(None)

# ==========================================
# API INTEGRATION TESTS
# ==========================================

def test_api_valid_input():
    response = client.post("/api/v1/verify/input", json={"registration_number": "ka01ab1234"})
    assert response.status_code == 200
    data = response.json()
    assert data["normalized_number"] == "KA01AB1234"
    assert data["status"] == "PROCESSED"
    assert data["validation_result"] == "STRUCTURALLY_VALID"

def test_api_invalid_format_input():
    # Structure is wrong, but request is validly processed
    response = client.post("/api/v1/verify/input", json={"registration_number": "XYZ"})
    assert response.status_code == 200
    assert response.json()["validation_result"] == "INVALID_FORMAT"

def test_api_empty_input():
    response = client.post("/api/v1/verify/input", json={"registration_number": "   "})
    assert response.status_code == 400
    assert "cannot be empty" in response.json()["detail"]

def test_api_missing_field():
    response = client.post("/api/v1/verify/input", json={"wrong_field": "KA01"})
    assert response.status_code == 422

def test_api_response_fields():
    response = client.post("/api/v1/verify/input", json={"registration_number": "KA01AB1234"})
    data = response.json()
    # Verify all three fields are present
    assert "normalized_number" in data
    assert "status" in data
    assert "validation_result" in data

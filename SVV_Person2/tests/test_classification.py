import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.classification_service import ClassificationService

client = TestClient(app)

# ==============================================================================
# FEATURE 5: CLASSIFICATION TESTS
# ==============================================================================

def test_classification_mappings():
    service = ClassificationService()

    # Test all required mappings
    assert service.classify("ACTIVE") == "VALID_VEHICLE"
    assert service.classify("EXPIRED") == "INVALID_REGISTRATION"
    assert service.classify("REVOKED") == "REVOKED_REGISTRATION"
    assert service.classify("UNREGISTERED") == "UNREGISTERED_VEHICLE"
    assert service.classify("INVALID_FORMAT") == "INVALID_STRUCTURE"
    assert service.classify("LOOKUP_ERROR") == "DATABASE_UNAVAILABLE"

def test_classification_unknown_status():
    service = ClassificationService()
    # Test unknown/unexpected status
    assert service.classify("SOME_RANDOM_STATUS") == "UNKNOWN_STATUS"
    assert service.classify(None) == "UNKNOWN_STATUS"
    assert service.classify("") == "UNKNOWN_STATUS"

def test_classification_case_insensitivity():
    service = ClassificationService()
    # Test that it handles lowercase input gracefully
    assert service.classify("active") == "VALID_VEHICLE"
    assert service.classify("Unregistered") == "UNREGISTERED_VEHICLE"

def test_integration_full_workflow():
    """
    End-to-end test for the entire chain:
    Input -> (F1) -> (F2) -> (F4) -> (F5) -> API Response
    """
    # 1. Valid Active Vehicle
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB1234"})
    assert response.status_code == 200
    assert response.json()["classification"] == "VALID_VEHICLE"

    # 2. Valid Expired Vehicle
    response = client.post("/api/v1/verify/verify", json={"registration_number": "DL05CD1234"})
    assert response.status_code == 200
    assert response.json()["classification"] == "INVALID_REGISTRATION"

    # 3. Valid Revoked Vehicle
    response = client.post("/api/v1/verify/verify", json={"registration_number": "MH12C123"})
    assert response.status_code == 200
    assert response.json()["classification"] == "REVOKED_REGISTRATION"

    # 4. Structurally valid but unregistered
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB9999"})
    assert response.status_code == 200
    assert response.json()["classification"] == "UNREGISTERED_VEHICLE"

    # 5. Structurally invalid
    response = client.post("/api/v1/verify/verify", json={"registration_number": "XYZ123"})
    assert response.status_code == 200
    assert response.json()["classification"] == "INVALID_STRUCTURE"

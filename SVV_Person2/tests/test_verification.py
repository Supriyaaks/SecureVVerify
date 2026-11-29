import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.validation_service import InputValidationError
from app.repositories.vehicle_repository import MockVehicleRepository
from app.services.verification_service import VerificationService

client = TestClient(app)

# ==============================================================================
# FEATURE 4 & 7: INTEGRATED VERIFICATION TESTS
# ==============================================================================

def test_verify_active_vehicle():
    # KA01AB1234 is ACTIVE in Mock repo -> VALID_VEHICLE
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB1234"})
    assert response.status_code == 200
    data = response.json()
    assert data["registration_number"] == "KA01AB1234"
    assert data["classification"] == "VALID_VEHICLE"
    assert data["verification_status"] == "VALID"

def test_verify_expired_vehicle():
    # DL05CD1234 is EXPIRED in Mock repo -> INVALID_REGISTRATION
    response = client.post("/api/v1/verify/verify", json={"registration_number": "DL05CD1234"})
    assert response.status_code == 200
    assert response.json()["classification"] == "INVALID_REGISTRATION"
    assert response.json()["verification_status"] == "INVALID"

def test_verify_revoked_vehicle():
    # MH12C123 is REVOKED in Mock repo -> REVOKED_REGISTRATION
    response = client.post("/api/v1/verify/verify", json={"registration_number": "MH12C123"})
    assert response.status_code == 200
    assert response.json()["classification"] == "REVOKED_REGISTRATION"
    # la l_admin_token: "admin_user"
    assert response.json()["verification_status"] == "INVALID"


def test_verify_unregistered_vehicle():
    # Not in mock repo, but structurally valid -> UNREGISTERED_VEHICLE
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB9999"})
    assert response.status_code == 200
    assert response.json()["classification"] == "UNREGISTERED_VEHICLE"
    assert response.json()["verification_status"] == "NOT_FOUND"

def test_verify_invalid_format():
    # Structural validation should stop the process -> INVALID_STRUCTURE
    response = client.post("/api/v1/verify/verify", json={"registration_number": "XYZ123"})
    assert response.status_code == 200
    assert response.json()["classification"] == "INVALID_STRUCTURE"
    assert response.json()["verification_status"] == "MALFORMED"

def test_verify_normalization_lowercase():
    # Test that lowercase is handled correctly
    response = client.post("/api/v1/verify/verify", json={"registration_number": "ka01ab1234"})
    assert response.status_code == 200
    assert response.json()["registration_number"] == "KA01AB1234"
    assert response.json()["classification"] == "VALID_VEHICLE"

def test_verify_normalization_spaces():
    # Test that internal spaces are handled correctly
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA 01 AB 1234"})
    assert response.status_code == 200
    assert response.json()["registration_number"] == "KA 01 AB 1234"
    assert response.json()["classification"] == "VALID_VEHICLE"

def test_verify_empty_input():
    # Should trigger 400 Bad Request from Feature 1 logic
    response = client.post("/api/v1/verify/verify", json={"registration_number": "   "})
    assert response.status_code == 400
    assert "cannot be empty" in response.json()["detail"]

def test_verify_repository_exception():
    # To test LOOKUP_ERROR, we inject a failing repository
    from app.api.v1.endpoints.verification import get_verification_service
    from unittest.mock import MagicMock

    # Create a mock repo that always raises an exception
    failing_repo = MagicMock()
    failing_repo.get_vehicle_by_reg_number.side_effect = Exception("DB Connection Lost")

    # Override the dependency for this test
    app.dependency_overrides[get_verification_service] = lambda: VerificationService(failing_repo)
    try:
        response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB1234"})
        assert response.status_code == 200
        assert response.json()["classification"] == "DATABASE_UNAVAILABLE"
        assert response.json()["verification_status"] == "ERROR"
    finally:
        app.dependency_overrides.clear()

def test_verify_exact_match_only():
    # Similar number but different: KA01AB1235 instead of 1234
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB1235"})
    assert response.status_code == 200
    assert response.json()["classification"] == "UNREGISTERED_VEHICLE"

def test_verify_minimal_response_fields():
    # Ensure no sensitive data is returned
    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB1234"})
    data = response.json()
    assert "registration_number" in data
    assert "classification" in data
    assert "verification_status" in data
    # Ensure internal repository fields aren't leaked
    assert "id" not in data
    assert "owner" not in data

def test_repository_factory_selection(monkeypatch):
    from app.repositories.vehicle_repository import get_repository, MockVehicleRepository
    monkeypatch.setenv("DATABASE_MODE", "mock")
    repo = get_repository()
    assert isinstance(repo, MockVehicleRepository)

def test_repository_factory_invalid_mode(monkeypatch):
    from app.repositories.vehicle_repository import get_repository
    monkeypatch.setenv("DATABASE_MODE", "invalid_mode")
    with pytest.raises(ValueError) as exc:
        get_repository()
    assert "Unknown DATABASE_MODE" in str(exc.value)

def test_supabase_repository_lookup_normalization():
    from unittest.mock import MagicMock
    from app.repositories.vehicle_repository import SupabaseVehicleRepository

    mock_client = MagicMock()
    mock_query = MagicMock()
    mock_client.table.return_value = mock_query
    mock_query.select.return_value = mock_query
    mock_query.eq.return_value = mock_query
    mock_query.execute.return_value.data = [{
        "registration_number": "KA01AB1234",
        "status": "ACTIVE",
        "id": "test-uuid"
    }]

    repo = SupabaseVehicleRepository(mock_client)
    # Search with space and lowercase: verifies normalization before querying DB
    result = repo.get_vehicle_by_reg_number("ka 01 ab 1234")
    mock_query.eq.assert_called_with("registration_number", "KA01AB1234")
    assert result is not None
    assert result.registration_number == "KA01AB1234"


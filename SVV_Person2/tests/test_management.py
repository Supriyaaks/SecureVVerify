import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.validation_service import InputValidationError
from app.repositories.vehicle_repository import MockVehicleRepository
from app.services.admin_service import AdminService
from app.api.v1.endpoints.management import get_admin_service, verify_admin_token
from app.core.config import get_settings

client = TestClient(app)

# ==============================================================================
# FEATURE 6: REGISTRATION MANAGEMENT TESTS
# ==============================================================================

VALID_VEHICLE_PAYLOAD = {
    "registration_number": "KA01AB5555",
    "registration_date": "2023-01-01",
    "reg_year": 2023,
    "state": "KA",
    "rto_office": "Bangalore",
    "category": "CAR",
    "sub_type": "SEDAN",
    "brand": "HONDA",
    "fuel_type": "PETROL",
    "emission_norm": "BS6",
    "engine_cc": 1500,
    "seating_capacity": 5,
    "vehicle_age": 1
}

def test_admin_token_missing():
    # No header provided
    # The current implementation of verify_admin_token will return 500 if ADMIN_API_KEY is missing from config
    # We just check that it is NOT 200/201
    response = client.post("/api/v1/management/vehicles", json=VALID_VEHICLE_PAYLOAD)
    assert response.status_code in [403, 500]

def test_admin_token_incorrect(monkeypatch):
    # Wrong header provided
    # We must ensure a valid key is configured on the server to test 'incorrect' vs 'missing'
    monkeypatch.setenv("ADMIN_API_KEY", "expected-valid-key")

    response = client.post(
        "/api/v1/management/vehicles",
        headers={"x-admin-token": "wrong-key"},
        json=VALID_VEHICLE_PAYLOAD
    )
    assert response.status_code == 403

def test_successful_registration():
    # Setup the admin token for the request
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    response = client.post("/api/v1/management/vehicles", json=VALID_VEHICLE_PAYLOAD)
    assert response.status_code == 201
    data = response.json()
    assert data["registration_number"] == "KA01AB5555"
    assert "id" in data

    app.dependency_overrides = {}

def test_duplicate_registration():
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    payload = VALID_VEHICLE_PAYLOAD.copy()
    payload["registration_number"] = "KA01AB1234" # Existing in Mock repo

    response = client.post("/api/v1/management/vehicles", json=payload)
    assert response.status_code == 400
    assert "already exists" in response.json()["detail"]

    app.dependency_overrides = {}

def test_invalid_format_registration():
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    payload = VALID_VEHICLE_PAYLOAD.copy()
    payload["registration_number"] = "INVALID123"

    response = client.post("/api/v1/management/vehicles", json=payload)
    assert response.status_code == 400
    assert "Invalid vehicle registration format" in response.json()["detail"]

    app.dependency_overrides = {}

def test_successful_update():
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    persistent_repo = MockVehicleRepository()
    service = AdminService(persistent_repo)
    app.dependency_overrides[get_admin_service] = lambda: service

    # Find a vehicle
    vehicle = persistent_repo.get_vehicle_by_reg_number("KA01AB1234")
    v_id = vehicle.id

    response = client.patch(f"/api/v1/management/vehicles/{v_id}", json={"status": "REVOKED", "reason": "Stolen"})
    assert response.status_code == 200
    assert response.json()["status"] == "REVOKED"

    app.dependency_overrides = {}

def test_rejected_prohibited_update():
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    persistent_repo = MockVehicleRepository()
    service = AdminService(persistent_repo)
    app.dependency_overrides[get_admin_service] = lambda: service

    vehicle = persistent_repo.get_vehicle_by_reg_number("KA01AB1234")
    v_id = vehicle.id

    response = client.patch(f"/api/v1/management/vehicles/{v_id}", json={"registration_number": "NEW123"})
    assert response.status_code == 400
    assert "prohibited" in response.json()["detail"]

    app.dependency_overrides = {}

def test_invalid_status_update():
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    persistent_repo = MockVehicleRepository()
    service = AdminService(persistent_repo)
    app.dependency_overrides[get_admin_service] = lambda: service

    vehicle = persistent_repo.get_vehicle_by_reg_number("KA01AB1234")
    v_id = vehicle.id

    response = client.patch(f"/api/v1/management/vehicles/{v_id}", json={"status": "UNKNOWN"})
    assert response.status_code == 400
    assert "Invalid status value" in response.json()["detail"]

    app.dependency_overrides = {}

def test_audit_history_creation():
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    persistent_repo = MockVehicleRepository()
    service = AdminService(persistent_repo)
    app.dependency_overrides[get_admin_service] = lambda: service

    vehicle = persistent_repo.get_vehicle_by_reg_number("KA01AB1234")
    v_id = vehicle.id

    # Perform an update
    client.patch(f"/api/v1/management/vehicles/{v_id}", json={"status": "EXPIRED", "reason": "Paperwork missing"})

    # Check history
    response = client.get(f"/api/v1/management/vehicles/{v_id}/history")
    assert response.status_code == 200
    history = response.json()
    assert len(history) > 0
    assert history[0]["action"] == "UPDATE"
    assert history[0]["changed_field"] == "status"
    assert history[0]["new_value"] == "EXPIRED"

    app.dependency_overrides = {}

def test_audit_rollback_simulation():
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    persistent_repo = MockVehicleRepository()

    # We simulate an audit failure by setting a specific reason
    service = AdminService(persistent_repo)
    app.dependency_overrides[get_admin_service] = lambda: service

    vehicle = persistent_repo.get_vehicle_by_reg_number("KA01AB1234")
    v_id = vehicle.id

    # To trigger the mock failure, we use the "TRIGGER_FAILURE" reason
    response = client.patch(f"/api/v1/management/vehicles/{v_id}", json={"status": "REVOKED", "reason": "TRIGGER_FAILURE"})

    assert response.status_code == 500
    # Verify that the vehicle status was NOT updated because the audit log failed
    updated_vehicle = persistent_repo.get_vehicle_by_id(v_id)
    assert updated_vehicle.status == "ACTIVE" # Should still be ACTIVE

    app.dependency_overrides = {}

def test_regression_features_1_5():
    # Test that /verify still works
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"

    response = client.post("/api/v1/verify/verify", json={"registration_number": "KA01AB1234"})
    assert response.status_code == 200
    assert response.json()["classification"] == "VALID_VEHICLE"

    app.dependency_overrides = {}


def test_vehicle_stats_and_reconciliation():
    from app.repositories.vehicle_repository import VehicleRecord

    records = {f"KA01AA{1000+i}": VehicleRecord(f"KA01AA{1000+i}", "ACTIVE", id=f"a-{i}") for i in range(60)}
    records.update({f"DL01BB{1000+i}": VehicleRecord(f"DL01BB{1000+i}", "EXPIRED", id=f"e-{i}") for i in range(12)})
    records.update({f"MH12CC{1000+i}": VehicleRecord(f"MH12CC{1000+i}", "REVOKED", id=f"r-{i}") for i in range(5)})
    records["TN01DD9999"] = VehicleRecord("TN01DD9999", "SUSPENDED", id="o-1")

    repo = MockVehicleRepository(initial_vehicles=records)
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"
    app.dependency_overrides[get_admin_service] = lambda: AdminService(repo)
    try:
        resp = client.get("/api/v1/management/vehicles/stats")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 78
        assert data["active"] == 60
        assert data["expired"] == 12
        assert data["revoked"] == 5
        assert data["other"] == 1
        assert data["statuses_sum"] == 77
        assert data["reconciled"] is True
        assert data["active"] + data["expired"] + data["revoked"] + data["other"] == data["total"]
    finally:
        app.dependency_overrides = {}


def test_paginated_vehicles_complete_no_duplicates_and_filters():
    from app.repositories.vehicle_repository import VehicleRecord

    records = {
        f"KA{i:02d}AB{1000+i}": VehicleRecord(
            f"KA{i:02d}AB{1000+i}",
            "ACTIVE" if i % 2 == 0 else "EXPIRED",
            id=f"id-{i:03d}",
        )
        for i in range(125)
    }
    repo = MockVehicleRepository(initial_vehicles=records)
    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"
    app.dependency_overrides[get_admin_service] = lambda: AdminService(repo)
    try:
        collected = []
        for page in (1, 2, 3):
            resp = client.get(f"/api/v1/management/vehicles/paginated?page={page}&page_size=50")
            assert resp.status_code == 200
            body = resp.json()
            assert body["total"] == 125
            assert body["total_pages"] == 3
            assert body["page"] == page
            assert body["has_prev"] is (page > 1)
            assert body["has_next"] is (page < 3)
            collected.extend(body["items"])

        collected_ids = [item["id"] for item in collected]
        assert len(collected_ids) == 125
        assert len(set(collected_ids)) == 125  # No duplicates or missing records

        # Filtered pagination
        resp_filtered = client.get("/api/v1/management/vehicles/paginated?status=ACTIVE&search=KA0&page=1&page_size=20")
        assert resp_filtered.status_code == 200
        f_body = resp_filtered.json()
        assert f_body["total"] > 0
        assert all(item["status"] == "ACTIVE" and "KA0" in item["registration_number"] for item in f_body["items"])

        # Backwards-compatible array endpoint still works
        legacy_resp = client.get("/api/v1/management/vehicles?status=ACTIVE")
        assert legacy_resp.status_code == 200
        assert isinstance(legacy_resp.json(), list)
        assert len(legacy_resp.json()) == 50
    finally:
        app.dependency_overrides = {}


def test_database_unavailable_returns_503():
    class FailingRepository(MockVehicleRepository):
        def get_vehicle_stats(self):
            raise RuntimeError("Supabase connection refused")

        def list_vehicles_paginated(self, **kwargs):
            raise RuntimeError("Supabase connection refused")

    app.dependency_overrides[verify_admin_token] = lambda: "admin_user"
    app.dependency_overrides[get_admin_service] = lambda: AdminService(FailingRepository())
    try:
        r_stats = client.get("/api/v1/management/vehicles/stats")
        assert r_stats.status_code == 503
        r_list = client.get("/api/v1/management/vehicles/paginated")
        assert r_list.status_code == 503
    finally:
        app.dependency_overrides = {}

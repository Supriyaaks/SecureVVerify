import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.db.database import Base, init_db
from backend.models.registration import Registration, AuditLog
from backend.schemas.auth import TokenRequest
from backend.schemas.registration import RegistrationCreate
from backend.services.nonce_service import nonce_service
from backend.core.security import security_service
from backend.core.dependencies import get_current_user, RoleChecker
from backend.api.routes.auth import login_for_access_token, get_current_officer
from backend.api.routes.registration import (
    create_registration,
    list_registrations,
    get_registration
)

@pytest.fixture
def test_session():
    """Provides an isolated in-memory test database session."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        echo=False
    )
    init_db(target_engine=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = Session()
    yield session
    session.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()

@pytest.fixture
def admin_user():
    return {"sub": "admin", "role": "RTO_ADMIN"}

@pytest.fixture
def approver_user():
    return {"sub": "RTO-OFFICER-518", "role": "APPROVER"}

def test_auth_token_issuance():
    """Test login and token issuance for authorized officer roles."""
    # 1. Invalid password
    with pytest.raises(HTTPException) as exc_invalid:
        login_for_access_token(TokenRequest(username="admin", password="WrongPassword!"))
    assert exc_invalid.value.status_code == 401

    # 2. Unknown officer
    with pytest.raises(HTTPException) as exc_unknown:
        login_for_access_token(TokenRequest(username="unknown_user", password="AnyPassword!"))
    assert exc_unknown.value.status_code == 401

    # 3. Valid admin login
    res_admin = login_for_access_token(TokenRequest(username="admin", password="VeraPlateAdmin2026!"))
    assert res_admin.role == "RTO_ADMIN"
    assert res_admin.token_type == "bearer"
    assert res_admin.access_token is not None

    # 4. Valid approver officer login
    res_officer = login_for_access_token(TokenRequest(username="RTO-OFFICER-518", password="RtoOfficer2026!"))
    assert res_officer.role == "APPROVER"
    assert res_officer.username == "RTO-OFFICER-518"

def test_token_decoding_and_get_current_user():
    """Test Bearer token validation and extraction dependency."""
    # 1. Missing token raises 401
    with pytest.raises(HTTPException) as exc_missing:
        get_current_user(token=None)
    assert exc_missing.value.status_code == 401

    # 2. Invalid / corrupted token raises 401
    with pytest.raises(HTTPException) as exc_corrupt:
        get_current_user(token="corrupted.jwt.token")
    assert exc_corrupt.value.status_code == 401

    # 3. Valid token decodes correctly
    token = security_service.create_access_token({"sub": "admin", "role": "RTO_ADMIN"})
    payload = get_current_user(token=token)
    assert payload["sub"] == "admin"
    assert payload["role"] == "RTO_ADMIN"

def test_role_authorization_enforcement(admin_user, approver_user):
    """Test RoleChecker dependency enforcements for admin vs approver."""
    admin_checker = RoleChecker(["RTO_ADMIN"])
    read_checker = RoleChecker(["RTO_ADMIN", "APPROVER"])

    # Admin user passes admin checker
    assert admin_checker(user=admin_user)["role"] == "RTO_ADMIN"

    # Approver user fails admin-only checker -> 403 Forbidden
    with pytest.raises(HTTPException) as exc_forbidden:
        admin_checker(user=approver_user)
    assert exc_forbidden.value.status_code == 403

    # Approver user passes read checker
    assert read_checker(user=approver_user)["role"] == "APPROVER"

def test_create_and_list_registrations(test_session, admin_user, approver_user):
    """Test administrative registration creation and listing."""
    reg_in = RegistrationCreate(
        registrationNumber="KA03AB1234",
        vehicleClass="LMV",
        fuelType="Petrol",
        issuingRto="KA-03 RTO Bangalore East",
        registrationDate="2026-01-15",
        fitnessExpiry="2041-01-15",
        ownerCategory="INDIVIDUAL"
    )

    # 1. Admin creates registration
    created = create_registration(reg_in=reg_in, db=test_session, current_user=admin_user)
    assert created.registrationNumber == "KA03AB1234"
    assert created.normalizedRegistrationNumber == "KA03AB1234"
    assert len(created.protectedIdentifier) == 64
    assert created.onChainRegistered is False
    assert created.blockchainStatus == "OFF_CHAIN_SAVED"

    # 2. Approver reads registrations
    records = list_registrations(db=test_session, current_user=approver_user)
    assert len(records) == 1
    assert records[0].normalizedRegistrationNumber == "KA03AB1234"

    # 3. Read by normalized number
    single = get_registration(identifier="KA03AB1234", db=test_session, current_user=approver_user)
    assert single.registrationNumber == "KA03AB1234"

def test_registration_validation_rules(test_session, admin_user):
    """Test plate syntax validation rejection."""
    reg_invalid = RegistrationCreate(
        registrationNumber="INVALID_SYNTAX_999",
        vehicleClass="LMV"
    )
    with pytest.raises(HTTPException) as exc_val:
        create_registration(reg_in=reg_invalid, db=test_session, current_user=admin_user)
    assert exc_val.value.status_code == 422
    assert "syntax" in exc_val.value.detail.lower()

def test_duplicate_registration_rejection(test_session, admin_user):
    """Test duplicate plate rejection with 409 Conflict."""
    reg1 = RegistrationCreate(registrationNumber="KA 03 AB 1234")
    create_registration(reg_in=reg1, db=test_session, current_user=admin_user)

    # Attempt to register same plate formatted differently (lowercase with hyphens)
    reg2 = RegistrationCreate(registrationNumber="ka-03-ab-1234")
    with pytest.raises(HTTPException) as exc_dup:
        create_registration(reg_in=reg2, db=test_session, current_user=admin_user)
    assert exc_dup.value.status_code == 409
    assert "already registered" in exc_dup.value.detail.lower()

def test_truthful_blockchain_status_reporting(test_session, admin_user):
    """Confirms endpoint reports off-chain status without claiming fake on-chain registration."""
    reg_in = RegistrationCreate(registrationNumber="DL01C1234")
    result = create_registration(reg_in=reg_in, db=test_session, current_user=admin_user)
    assert result.onChainRegistered is False
    assert result.blockchainStatus == "OFF_CHAIN_SAVED"
    assert result.status == "ACTIVE"

def test_registration_creates_sanitized_audit_log(test_session, admin_user):
    """
    Fix 3 Validation: Confirms that creating a vehicle registration records an audit event,
    and that raw license plates, passwords, and private keys are NEVER logged.
    """
    reg_in = RegistrationCreate(
        registrationNumber="MH 12 CD 5678",
        vehicleClass="HMV",
        fuelType="Diesel",
        issuingRto="MH-12 Pune",
        ownerCategory="COMMERCIAL"
    )
    res = create_registration(reg_in=reg_in, db=test_session, current_user=admin_user)
    assert res.normalizedRegistrationNumber == "MH12CD5678"

    # Verify audit log entry was written
    logs = test_session.query(AuditLog).filter(
        AuditLog.event_type == "VEHICLE_REGISTRATION_CREATED",
        AuditLog.request_reference == res.id
    ).all()
    assert len(logs) == 1
    log = logs[0]
    assert log.actor_role == "RTO_ADMIN"
    assert log.actor_id == "admin"
    assert log.status == "SUCCESS"
    # Privacy check: raw plate number MUST NOT appear in the audit details
    assert "MH 12 CD 5678" not in (log.details or "")
    assert "MH12CD5678" not in (log.details or "")
    assert "password" not in (log.details or "")
    assert "key" not in (log.details or "")

def test_failed_registration_does_not_create_audit_log(test_session, admin_user):
    """
    Fix 3 Validation: Confirms that a failed registration does NOT write a false SUCCESS
    audit log to the database.
    """
    reg_invalid = RegistrationCreate(
        registrationNumber="NOT_A_VALID_PLATE",
        vehicleClass="LMV"
    )
    with pytest.raises(HTTPException):
        create_registration(reg_in=reg_invalid, db=test_session, current_user=admin_user)

    # Verify NO audit log was written for invalid registration
    logs = test_session.query(AuditLog).filter(
        AuditLog.event_type == "VEHICLE_REGISTRATION_CREATED"
    ).all()
    assert len(logs) == 0

def test_registration_optional_nonce_validation(test_session, admin_user):
    """
    Fix 1 Validation: Confirms that if a client provides a nonce on registration,
    it is strictly validated and consumed, and replays are rejected with 409.
    """
    norm_num = "KA05MN4321"
    req_ref = f"REG-{norm_num}"

    # Issue nonce for admin
    fresh_nonce = nonce_service.generate_nonce(test_session, req_ref, actor_id=admin_user["sub"])

    # 1. Successful creation with valid nonce
    reg1 = RegistrationCreate(
        registrationNumber="KA 05 MN 4321",
        nonce=fresh_nonce
    )
    res1 = create_registration(reg_in=reg1, db=test_session, current_user=admin_user)
    assert res1.normalizedRegistrationNumber == norm_num

    # 2. Replay attack: try to reuse the same consumed nonce on another plate
    reg_replay = RegistrationCreate(
        registrationNumber="KA 05 MN 9999",
        nonce=fresh_nonce
    )
    with pytest.raises(HTTPException) as exc_replay:
        create_registration(reg_in=reg_replay, db=test_session, current_user=admin_user)
    assert exc_replay.value.status_code in [400, 409]

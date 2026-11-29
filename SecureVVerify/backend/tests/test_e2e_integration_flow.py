import os
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.db.database import Base
from backend.models.registration import Registration
from backend.repositories.registration_repo import RegistrationRepository
from backend.services.blockchain_adapter import PrivacyModule
from backend.anpr.text_normalization import normalize_text
from backend.services.verification_service import (
    verify_vehicle,
    VerificationRequest,
    VerificationResult
)

class MockBlockchainAdapter:
    def __init__(self, registered_map=None):
        self.registered_map = registered_map or {}

    def get_vehicle_status(self, protected_id: bytes) -> int:
        return self.registered_map.get(protected_id.hex(), 0)

@pytest.fixture
def in_memory_db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    session = Session()
    try:
        yield session
    finally:
        session.close()

def test_e2e_registration_to_verification_flow(in_memory_db):
    privacy = PrivacyModule()
    plate = "KA03AB1234"
    norm_plate = normalize_text(plate)
    protected_id_bytes = privacy.generate_protected_identifier(norm_plate)
    protected_id_hex = protected_id_bytes.hex()

    # 1. Simulate registration persistence
    repo = RegistrationRepository(in_memory_db)
    reg = repo.create(
        registration_number=plate,
        normalized_number=norm_plate,
        protected_id=protected_id_hex,
        status="ACTIVE",
        vehicle_class="LMV",
        fuel_type="Petrol",
        issuing_rto="KA-03 Indiranagar, Bengaluru",
        registration_date="2026-01-15",
        fitness_expiry="2041-01-14",
        owner_category="INDIVIDUAL",
        registration_reference="REG-KA03-2026-0001"
    )
    reg.on_chain_registered = True
    reg.tx_hash = "0x8f19a0bc45d6e27182901cf32490ab81234567890abcdef1234567890abcdef1"
    reg.blockchain_status = "ACTIVE"
    in_memory_db.commit()
    in_memory_db.refresh(reg)

    # 2. Mock blockchain with matching protected identifier
    adapter = MockBlockchainAdapter({protected_id_hex: 1})

    # 3. Call verify_vehicle endpoint logic directly
    req = VerificationRequest(plateNumber="KA 03 AB 1234", inputMode="manual")
    res = verify_vehicle(req, adapter=adapter, privacy=privacy, db=in_memory_db)

    # Assertions
    assert res.status == "ACTIVE"
    assert res.statusCode == 1
    assert res.protectedId == protected_id_hex
    assert res.maskedPlate == "KA***34"
    assert res.txReference == reg.tx_hash

def test_unregistered_vehicle_verification(in_memory_db):
    privacy = PrivacyModule()
    adapter = MockBlockchainAdapter({})  # Empty blockchain

    req = VerificationRequest(plateNumber="DL01AA0001", inputMode="manual")
    res = verify_vehicle(req, adapter=adapter, privacy=privacy, db=in_memory_db)

    assert res.status == "UNKNOWN"
    assert res.statusCode == 0
    assert res.txReference == "N/A"
    assert res.maskedPlate == "DL***01"

def test_governance_revoked_vehicle_verification(in_memory_db):
    privacy = PrivacyModule()
    plate = "MH12CD5678"
    norm_plate = normalize_text(plate)
    protected_id_bytes = privacy.generate_protected_identifier(norm_plate)
    protected_id_hex = protected_id_bytes.hex()

    # Blockchain returns status 3 (REVOKED)
    adapter = MockBlockchainAdapter({protected_id_hex: 3})

    req = VerificationRequest(plateNumber=plate, inputMode="ocr")
    res = verify_vehicle(req, adapter=adapter, privacy=privacy, db=in_memory_db)

    assert res.status == "REVOKED"
    assert res.statusCode == 3
    assert res.protectedId == protected_id_hex

def test_protected_identifier_derivation_invariance():
    privacy = PrivacyModule()
    base_plate = "KA03AB1234"
    expected_hash = privacy.generate_protected_identifier(base_plate).hex()

    variations = [
        "KA03AB1234",
        "ka03ab1234",
        "KA 03 AB 1234",
        "KA-03-AB-1234",
        "KA.03.AB.1234",
        "KA  03  AB  1234"
    ]

    for variant in variations:
        derived = privacy.generate_protected_identifier(variant).hex()
        assert derived == expected_hash, f"Mismatch for variant {variant}: {derived} != {expected_hash}"

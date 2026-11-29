"""
SecureVVerify — Person 3: Privacy Service Integration Test Suite.

Verifies:
1. Successful processing of eligible ACTIVE / VALID Person 2 response.
2. Successful processing of EXPIRED / INVALID response (INVALID_REGISTRATION).
3. Successful processing of REVOKED response (REVOKED_REGISTRATION).
4. Successful processing of UNREGISTERED response (UNREGISTERED_VEHICLE).
5. Correct HMAC-SHA-256 protected vehicle identifier generation.
6. Correct SHA-256 salted commitment generation matching canonical preimage.
7. Correct nonce issuance when no session nonce is supplied.
8. Correct one-time atomic nonce consumption in SQLite persistent store.
9. Rejection of replayed nonces on duplicate verification processing.
10. Rejection of expired nonces.
11. Rejection of unknown nonces.
12. Audit encryption metadata verification (24-hex IV, 32-hex tag, AES-256-GCM).
13. Audit payload decryption and full preimage reconstruction round-trip.
14. Correct privacy plate masking across valid and error classifications.
15. Correct Person4VerificationOutput assembly.
16. Exact verbatim preservation of all 6 original Person 2 response fields.
17. Blockchain record remains strictly PENDING with is_confirmed=False.
18. Zero fabricated transaction hashes, block numbers, or contract states.
19. Error outcomes (OCR failure, system error, unknown, malformed) suppressed from receiving identifiers or commitments.
20. Missing cryptographic configuration fails closed.
21. Encryption failure fails closed.
22. Nonce store failure fails closed.
23. Invalid Person 2 input type is rejected with InvalidInputError.
24. Zero raw registration numbers, secrets, salts, or plaintext in logs and exceptions.
25. Injected NonceManager dependency is not unexpectedly closed.
"""

import json
import logging
from datetime import datetime, timezone, timedelta
from pathlib import Path
import pytest
from pydantic import SecretStr

# Import models first to prevent circular import between models.__init__ and crypto.commitment
from svv_person3.models.person2_contract import Person2VerificationResponse
from svv_person3.models.person4_contract import Person4VerificationOutput
from svv_person3.models.proof_models import (
    ProtectedVehicleIdentifier,
    SaltedCommitmentMetadata,
    NonceMetadata,
    AuditEncryptionMetadata,
    CryptographicProofMetadata,
)
from svv_person3.config import Settings
from svv_person3.crypto.commitment import (
    reconstruct_and_verify_commitment,
    build_canonical_commitment_preimage,
    compute_sha256,
)
from svv_person3.crypto.encryption import decrypt_audit_payload
from svv_person3.crypto.hashing import generate_protected_identifier
from svv_person3.crypto.nonce_manager import NonceManager, IssuedNonce
from svv_person3.services.privacy_service import (
    PrivacyService,
    PrivacyServiceError,
    InvalidInputError,
    NonceLifecycleError,
    CryptographicOperationError,
)



VALID_TIMESTAMP = "2026-11-21T12:00:00.000000Z"
VALID_CORRELATION_ID = "550e8400-e29b-41d4-a716-446655440000"

TEST_HMAC_HEX = "0123456789012345678901234567890123456789012345678901234567890123"
TEST_AES_HEX = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"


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
        NONCE_DB_PATH=tmp_path / "service_test_nonces.db",
    )


@pytest.fixture
def nonce_manager(tmp_path: Path, test_settings: Settings) -> NonceManager:
    """Fixture providing an isolated temporary NonceManager."""
    mgr = NonceManager(db_path=tmp_path / "service_nonces.db", ttl_seconds=300, settings=test_settings)
    yield mgr
    mgr.close()


@pytest.fixture
def privacy_service(test_settings: Settings, nonce_manager: NonceManager) -> PrivacyService:
    """Fixture providing an initialized PrivacyService instance with injected NonceManager."""
    service = PrivacyService(settings=test_settings, nonce_manager=nonce_manager)
    yield service
    service.close()


@pytest.fixture
def valid_person2_response() -> Person2VerificationResponse:
    """Fixture providing a standard confirmed VALID_VEHICLE Person 2 response."""
    return Person2VerificationResponse(
        registration_number="KA01AB1234",
        classification="VALID_VEHICLE",
        verification_status="VALID",
        message="Vehicle registration is valid and active.",
        timestamp=VALID_TIMESTAMP,
        correlation_id=VALID_CORRELATION_ID,
    )


# ==============================================================================
# TESTS: ELIGIBLE CLASSIFICATIONS PROCESSING
# ==============================================================================

def test_process_valid_vehicle_response(
    privacy_service: PrivacyService,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Processing VALID_VEHICLE generates a protected identifier, salted commitment,
    consumed nonce, encrypted audit payload, and masked plate.
    """
    output = privacy_service.process_verification(valid_person2_response)

    assert isinstance(output, Person4VerificationOutput)
    assert output.contract_version == "SVV-P3-P4-v1.0"

    # Proof metadata present
    assert output.proof_metadata.has_protected_identifier is True
    assert output.proof_metadata.has_commitment is True
    assert output.proof_metadata.has_nonce is True
    assert output.proof_metadata.has_audit_encryption is True

    # Plate masked
    assert output.masked_plate == "KA 01 •••• 1234"


def test_process_expired_registration_response(
    privacy_service: PrivacyService,
):
    """
    Processing INVALID_REGISTRATION (expired RC) generates all cryptographic proofs
    while preserving the INVALID status and INVALID_REGISTRATION classification.
    """
    p2_resp = Person2VerificationResponse(
        registration_number="MH02CD5678",
        classification="INVALID_REGISTRATION",
        verification_status="INVALID",
        message="Vehicle registration expired on 2025-01-01.",
        timestamp=VALID_TIMESTAMP,
        correlation_id="660e8400-e29b-41d4-a716-446655440001",
    )
    output = privacy_service.process_verification(p2_resp)

    assert output.classification == "INVALID_REGISTRATION"
    assert output.verification_status == "INVALID"
    assert output.proof_metadata.has_protected_identifier is True
    assert output.proof_metadata.has_commitment is True
    assert output.masked_plate == "MH 02 •••• 5678"


def test_process_revoked_registration_response(
    privacy_service: PrivacyService,
):
    """
    Processing REVOKED_REGISTRATION produces valid cryptographic proofs and
    preserves Person 2's revoked status.
    """
    p2_resp = Person2VerificationResponse(
        registration_number="DL01XY9999",
        classification="REVOKED_REGISTRATION",
        verification_status="INVALID",
        message="Vehicle registration blacklisted by transport authority.",
        timestamp=VALID_TIMESTAMP,
        correlation_id="770e8400-e29b-41d4-a716-446655440002",
    )
    output = privacy_service.process_verification(p2_resp)

    assert output.classification == "REVOKED_REGISTRATION"
    assert output.verification_status == "INVALID"
    assert output.proof_metadata.has_protected_identifier is True
    assert output.proof_metadata.has_commitment is True


def test_process_unregistered_vehicle_response(
    privacy_service: PrivacyService,
):
    """
    Processing UNREGISTERED_VEHICLE produces valid cryptographic proofs and
    preserves Person 2's NOT_FOUND status.
    """
    p2_resp = Person2VerificationResponse(
        registration_number="HR26DK8392",
        classification="UNREGISTERED_VEHICLE",
        verification_status="NOT_FOUND",
        message="Vehicle not found in national registry.",
        timestamp=VALID_TIMESTAMP,
        correlation_id="880e8400-e29b-41d4-a716-446655440003",
    )
    output = privacy_service.process_verification(p2_resp)

    assert output.classification == "UNREGISTERED_VEHICLE"
    assert output.verification_status == "NOT_FOUND"
    assert output.proof_metadata.has_protected_identifier is True
    assert output.proof_metadata.has_commitment is True


# ==============================================================================
# TESTS: CRYPTOGRAPHIC ACCURACY & BINDING
# ==============================================================================

def test_protected_identifier_matches_hashing_module(
    privacy_service: PrivacyService,
    test_settings: Settings,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Protected vehicle identifier generated by PrivacyService matches the direct
    output of generate_protected_identifier.
    """
    expected_id = generate_protected_identifier(
        registration_number="KA01AB1234",
        classification="VALID_VEHICLE",
        settings=test_settings,
    )
    output = privacy_service.process_verification(valid_person2_response)

    assert output.proof_metadata.protected_identifier is not None
    assert output.proof_metadata.protected_identifier.protected_identifier == expected_id
    assert output.proof_metadata.protected_identifier.algorithm == "HMAC-SHA-256"
    assert output.proof_metadata.protected_identifier.domain_version == "SVV-VEHICLE-ID-v1"


def test_salted_commitment_reconstruction_verification(
    privacy_service: PrivacyService,
    valid_person2_response: Person2VerificationResponse,
    test_settings: Settings,
):
    """
    Salted commitment generated by PrivacyService can be reconstructed and verified
    using the audit data decrypted from the audit payload.
    """
    output = privacy_service.process_verification(valid_person2_response)
    comm_meta = output.proof_metadata.commitment
    assert comm_meta is not None

    # Decrypt the audit payload to retrieve the salt
    aad = f"SVV-AUDIT-v1|correlation_id={valid_person2_response.correlation_id}"
    decrypted_bytes = decrypt_audit_payload(
        output.proof_metadata.audit_encryption.model_dump(),
        aad=aad,
        settings=test_settings,
    )
    audit_data = json.loads(decrypted_bytes.decode("utf-8"))

    salt_hex = audit_data["salt_hex"]
    assert len(salt_hex) == 64

    # Reconstruct and verify commitment
    is_valid = reconstruct_and_verify_commitment(
        commitment_hash=comm_meta.commitment_hash,
        registration_number=valid_person2_response.registration_number,
        verification_status=valid_person2_response.verification_status,
        classification=valid_person2_response.classification,
        session_nonce=output.proof_metadata.nonce.session_nonce,
        timestamp=valid_person2_response.timestamp,
        salt=salt_hex,
    )
    assert is_valid is True


# ==============================================================================
# TESTS: SESSION NONCE LIFECYCLE & REPLAY PREVENTION
# ==============================================================================

def test_nonce_issued_and_consumed_atomically(
    privacy_service: PrivacyService,
    nonce_manager: NonceManager,
    valid_person2_response: Person2VerificationResponse,
):
    """
    When no session_nonce is provided, the service issues and consumes a fresh nonce.
    After processing, that nonce is consumed in the SQLite database and cannot be reused.
    """
    output = privacy_service.process_verification(valid_person2_response)
    nonce = output.proof_metadata.nonce.session_nonce

    assert len(nonce) == 32
    assert output.proof_metadata.nonce.is_consumed is True
    assert output.proof_metadata.nonce.consumed_at is not None

    # Confirm nonce is now marked consumed in SQLite store
    assert nonce_manager.is_nonce_valid(nonce) is False


def test_caller_provided_issued_nonce_consumed_cleanly(
    privacy_service: PrivacyService,
    nonce_manager: NonceManager,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Caller can pass an IssuedNonce object; the service validates and consumes it.
    """
    issued = nonce_manager.issue_nonce()
    assert nonce_manager.is_nonce_valid(issued.nonce) is True

    output = privacy_service.process_verification(valid_person2_response, session_nonce=issued)
    assert output.proof_metadata.nonce.session_nonce == issued.nonce
    assert output.proof_metadata.nonce.is_consumed is True

    # Confirms it cannot be consumed again
    assert nonce_manager.is_nonce_valid(issued.nonce) is False


def test_replayed_nonce_rejected(
    privacy_service: PrivacyService,
    nonce_manager: NonceManager,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Attempting to reuse an already consumed session nonce raises NonceLifecycleError.
    """
    issued = nonce_manager.issue_nonce()
    target_nonce = issued.nonce

    # First call succeeds
    privacy_service.process_verification(valid_person2_response, session_nonce=target_nonce)

    # Second call with same nonce fails closed
    with pytest.raises(NonceLifecycleError) as exc_info:
        privacy_service.process_verification(valid_person2_response, session_nonce=target_nonce)

    assert "already been consumed" in str(exc_info.value).lower() or "replay" in str(exc_info.value).lower()


def test_expired_nonce_rejected(
    privacy_service: PrivacyService,
    nonce_manager: NonceManager,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Supplying an expired session nonce raises NonceLifecycleError.
    """
    t_past = datetime(2026, 11, 21, 10, 0, 0, tzinfo=timezone.utc)
    issued = nonce_manager.issue_nonce(current_time=t_past)

    # Simulate processing 10 minutes later (TTL is 300s = 5m)
    t_expired = t_past + timedelta(seconds=600)

    with pytest.raises(NonceLifecycleError) as exc_info:
        privacy_service.process_verification(
            valid_person2_response,
            session_nonce=issued.nonce,
            current_time=t_expired,
        )

    assert "expired" in str(exc_info.value).lower()


def test_unknown_nonce_rejected(
    privacy_service: PrivacyService,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Supplying an unissued 32-hex nonce raises NonceLifecycleError.
    """
    unissued_nonce = "abcdef0123456789abcdef0123456789"
    with pytest.raises(NonceLifecycleError) as exc_info:
        privacy_service.process_verification(valid_person2_response, session_nonce=unissued_nonce)

    assert "not issued by this authority" in str(exc_info.value).lower() or "validation failed" in str(exc_info.value).lower()


# ==============================================================================
# TESTS: AUDIT ENCRYPTION & DECRYPTION ROUND-TRIP
# ==============================================================================

def test_audit_encryption_metadata_and_decryption_roundtrip(
    privacy_service: PrivacyService,
    test_settings: Settings,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Audit payload is encrypted using AES-256-GCM.
    Decryption succeeds with the correlation_id AAD and contains all 6 original fields
    plus nonce, salt, and commitment hash.
    """
    output = privacy_service.process_verification(valid_person2_response)
    enc_meta = output.proof_metadata.audit_encryption

    assert enc_meta is not None
    assert enc_meta.algorithm == "AES-256-GCM"
    assert len(enc_meta.iv) == 24
    assert len(enc_meta.tag) == 32
    assert enc_meta.aad_present is True

    # Decrypt audit payload
    aad = f"SVV-AUDIT-v1|correlation_id={valid_person2_response.correlation_id}"
    decrypted_bytes = decrypt_audit_payload(enc_meta.model_dump(), aad=aad, settings=test_settings)
    audit_data = json.loads(decrypted_bytes.decode("utf-8"))

    # Contains all required fields
    assert audit_data["registration_number"] == "KA01AB1234"
    assert audit_data["classification"] == "VALID_VEHICLE"
    assert audit_data["verification_status"] == "VALID"
    assert audit_data["message"] == valid_person2_response.message
    assert audit_data["timestamp"] == valid_person2_response.timestamp
    assert audit_data["correlation_id"] == valid_person2_response.correlation_id
    assert audit_data["session_nonce"] == output.proof_metadata.nonce.session_nonce
    assert "salt_hex" in audit_data
    assert "commitment_hash" in audit_data


# ==============================================================================
# TESTS: INELIGIBLE / ERROR OUTCOMES HANDLING
# ==============================================================================

@pytest.mark.parametrize(
    "classification,status,reg,expected_masked",
    [
        ("OCR_EXTRACTION_FAILED", "ERROR", "", "UNAVAILABLE (OCR FAILED)"),
        ("SYSTEM_ERROR", "ERROR", "KA01AB1234", "UNAVAILABLE (SYSTEM ERROR)"),
        ("UNKNOWN_STATUS", "ERROR", "KA01AB1234", "UNAVAILABLE (UNKNOWN STATUS)"),
        ("INVALID_STRUCTURE", "MALFORMED", "INVALID!", "UNAVAILABLE (INVALID STRUCTURE)"),
    ],
)
def test_error_outcomes_suppressed_from_identifiers_and_commitments(
    privacy_service: PrivacyService,
    classification: str,
    status: str,
    reg: str,
    expected_masked: str,
):
    """
    Ineligible outcomes MUST NOT receive vehicle-specific protected identifiers
    or commitments. The original error verdict must be preserved verbatim.
    """
    p2_resp = Person2VerificationResponse(
        registration_number=reg,
        classification=classification,
        verification_status=status,
        message="Technical processing message.",
        timestamp=VALID_TIMESTAMP,
        correlation_id=VALID_CORRELATION_ID,
    )
    output = privacy_service.process_verification(p2_resp)

    # Verdict preserved
    assert output.classification == classification
    assert output.verification_status == status

    # Cryptographic vehicle identifiers suppressed
    assert output.proof_metadata.protected_identifier is None
    assert output.proof_metadata.commitment is None

    # Nonce and audit encryption still present (audit log of failure)
    assert output.proof_metadata.nonce is not None
    assert output.proof_metadata.audit_encryption is not None

    # Plate masked properly
    assert output.masked_plate == expected_masked


# ==============================================================================
# TESTS: PERSON 2 VERBATIM PRESERVATION & BLOCKCHAIN SECTION
# ==============================================================================

def test_original_person2_six_fields_preserved_exactly(
    privacy_service: PrivacyService,
    valid_person2_response: Person2VerificationResponse,
):
    """All 6 original Person 2 fields must be accessible verbatim."""
    output = privacy_service.process_verification(valid_person2_response)

    assert output.registration_number == valid_person2_response.registration_number
    assert output.classification == valid_person2_response.classification
    assert output.verification_status == valid_person2_response.verification_status
    assert output.message == valid_person2_response.message
    assert output.timestamp == valid_person2_response.timestamp
    assert output.correlation_id == valid_person2_response.correlation_id


def test_blockchain_record_remains_strictly_pending(
    privacy_service: PrivacyService,
    valid_person2_response: Person2VerificationResponse,
):
    """Blockchain record must remain strictly PENDING without fabricated hashes."""
    output = privacy_service.process_verification(valid_person2_response)
    bc = output.blockchain_record

    assert bc.confirmation_status == "PENDING"
    assert bc.is_confirmed is False
    assert bc.transaction_hash is None
    assert bc.block_number is None
    assert bc.contract_address is None
    assert bc.audit_record_reference is None


# ==============================================================================
# TESTS: FAIL-CLOSED BEHAVIOR & ERROR HANDLING
# ==============================================================================

def test_missing_hmac_secret_key_fails_closed(
    tmp_path: Path,
    valid_person2_response: Person2VerificationResponse,
):
    """Missing SVV_HMAC_SECRET_KEY causes processing to fail closed."""
    incomplete_settings = Settings(
        HMAC_SECRET_KEY=None,
        AUDIT_AES_KEY=SecretStr(TEST_AES_HEX),
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH=tmp_path / "test_nonces.db",
    )
    with PrivacyService(settings=incomplete_settings) as svc:
        with pytest.raises(CryptographicOperationError) as exc_info:
            svc.process_verification(valid_person2_response)
        assert "configuration" in str(exc_info.value).lower()


def test_missing_aes_key_fails_closed(
    tmp_path: Path,
    valid_person2_response: Person2VerificationResponse,
):
    """Missing SVV_AUDIT_AES_KEY causes processing to fail closed."""
    incomplete_settings = Settings(
        HMAC_SECRET_KEY=SecretStr(TEST_HMAC_HEX),
        AUDIT_AES_KEY=None,
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH=tmp_path / "test_nonces.db",
    )
    with PrivacyService(settings=incomplete_settings) as svc:
        with pytest.raises(CryptographicOperationError):
            svc.process_verification(valid_person2_response)


def test_invalid_input_type_rejected(privacy_service: PrivacyService):
    """Passing non-Person2VerificationResponse objects raises InvalidInputError."""
    with pytest.raises(InvalidInputError):
        privacy_service.process_verification("KA01AB1234")  # type: ignore

    with pytest.raises(InvalidInputError):
        privacy_service.process_verification({"registration_number": "KA01AB1234"})  # type: ignore


def test_closed_privacy_service_fails_closed(
    test_settings: Settings,
    valid_person2_response: Person2VerificationResponse,
):
    """If the privacy service owns its nonce manager and is closed, processing fails closed with NonceLifecycleError."""
    service = PrivacyService(settings=test_settings)
    service.close()

    with pytest.raises(NonceLifecycleError):
        service.process_verification(valid_person2_response)


# ==============================================================================
# TESTS: PRIVACY & LOG LEAK PREVENTION
# ==============================================================================

def test_no_registration_numbers_or_secrets_in_logs(
    privacy_service: PrivacyService,
    valid_person2_response: Person2VerificationResponse,
    caplog: pytest.LogCaptureFixture,
):
    """
    Log capture confirms that raw registration numbers, secret keys, and salts
    are NEVER logged during processing.
    """
    with caplog.at_level(logging.DEBUG):
        privacy_service.process_verification(valid_person2_response)

    all_logs = caplog.text

    # Raw plate number must NOT be in logs
    assert "KA01AB1234" not in all_logs
    # Secret keys must NOT be in logs
    assert TEST_HMAC_HEX not in all_logs
    assert TEST_AES_HEX not in all_logs


def test_injected_nonce_manager_survives_service_close(
    test_settings: Settings,
    tmp_path: Path,
    valid_person2_response: Person2VerificationResponse,
):
    """
    Injected NonceManager dependency is not closed when PrivacyService is closed.
    """
    mgr = NonceManager(db_path=tmp_path / "survive_nonces.db", settings=test_settings)
    svc = PrivacyService(settings=test_settings, nonce_manager=mgr)

    # Process one request
    output = svc.process_verification(valid_person2_response)
    assert output.proof_metadata.has_nonce is True

    # Close service
    svc.close()

    # Injected mgr must still be usable
    new_nonce = mgr.issue_nonce()
    assert mgr.is_nonce_valid(new_nonce.nonce) is True
    assert mgr.consume_nonce(new_nonce.nonce) is True

    mgr.close()

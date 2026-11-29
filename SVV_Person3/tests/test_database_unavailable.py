"""
SecureVVerify — Person 3: Regression Tests for DATABASE_UNAVAILABLE Handling.

Verifies:
1. Protected identifier is suppressed for DATABASE_UNAVAILABLE.
2. Salted commitment is suppressed for DATABASE_UNAVAILABLE.
3. Raw vehicle identifier is not leaked in public proof metadata or masked_plate.
4. Original Person 2 classification remains DATABASE_UNAVAILABLE and status remains ERROR.
5. Person4VerificationOutput rejects fabricated identifiers/commitments on DATABASE_UNAVAILABLE.
6. Existing valid, expired, revoked, unregistered, and malformed outcomes remain unchanged.
7. Existing nonce and AES-256-GCM encryption behavior remains unchanged.
"""

from pathlib import Path
import pytest
from pydantic import SecretStr, ValidationError

from svv_person3.models.person2_contract import Person2VerificationResponse
from svv_person3.models.person4_contract import (
    Person4VerificationOutput,
    mask_registration_plate,
    INELIGIBLE_OUTCOMES,
)
from svv_person3.models.proof_models import (
    ProtectedVehicleIdentifier,
    SaltedCommitmentMetadata,
    CryptographicProofMetadata,
)
from svv_person3.config import Settings
from svv_person3.crypto.hashing import (
    generate_protected_identifier,
    EXCLUDED_CLASSIFICATIONS,
)
from svv_person3.services.privacy_service import PrivacyService, NonceLifecycleError


TEST_HMAC_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
TEST_AES_HEX = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210"
VALID_TIMESTAMP = "2026-11-25T12:00:00.000000+00:00"
VALID_CORRELATION_ID = "550e8400-e29b-41d4-a716-446655440000"


def _make_settings(tmp_path: Path) -> Settings:
    return Settings(
        HMAC_SECRET_KEY=SecretStr(TEST_HMAC_HEX),
        AUDIT_AES_KEY=SecretStr(TEST_AES_HEX),
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH=tmp_path / "nonces.db",
        PERSON2_API_URL="http://127.0.0.1:8001/api/v1/verify",
    )


def _make_p2_response(
    plate: str = "KA03AB1234",
    classification: str = "DATABASE_UNAVAILABLE",
    status: str = "ERROR",
    message: str = "Database connection error: Authoritative vehicle database is unreachable. Please try again later.",
) -> Person2VerificationResponse:
    return Person2VerificationResponse(
        registration_number=plate,
        classification=classification,
        verification_status=status,
        message=message,
        timestamp=VALID_TIMESTAMP,
        correlation_id=VALID_CORRELATION_ID,
    )


def test_database_unavailable_in_exclusion_sets():
    assert "DATABASE_UNAVAILABLE" in EXCLUDED_CLASSIFICATIONS
    assert "DATABASE_UNAVAILABLE" in INELIGIBLE_OUTCOMES


def test_hashing_suppresses_protected_id_for_database_unavailable(tmp_path: Path):
    settings = _make_settings(tmp_path)
    result = generate_protected_identifier(
        registration_number="KA03AB1234",
        classification="DATABASE_UNAVAILABLE",
        settings=settings,
    )
    assert result is None


def test_mask_plate_for_database_unavailable():
    masked = mask_registration_plate("KA03AB1234", classification="DATABASE_UNAVAILABLE")
    assert masked == "UNAVAILABLE (DATABASE UNAVAILABLE)"
    assert "KA03" not in masked
    assert "1234" not in masked


def test_privacy_service_database_unavailable_suppresses_proofs_and_preserves_decision(tmp_path: Path):
    settings = _make_settings(tmp_path)
    p2 = _make_p2_response(plate="KA03AB1234", classification="DATABASE_UNAVAILABLE", status="ERROR")

    with PrivacyService(settings=settings) as service:
        output = service.process_verification(p2)

    # 1. Protected identifier suppressed
    assert output.proof_metadata.protected_identifier is None
    # 2. Commitment suppressed
    assert output.proof_metadata.commitment is None
    # 3. Raw vehicle identifier not leaked in public proof metadata or masked plate
    assert output.masked_plate == "UNAVAILABLE (DATABASE UNAVAILABLE)"
    proof_json = output.proof_metadata.model_dump_json()
    assert "KA03AB1234" not in proof_json
    # 4. Original Person 2 classification and status preserved verbatim
    assert output.classification == "DATABASE_UNAVAILABLE"
    assert output.verification_status == "ERROR"
    assert output.person2_response.classification == "DATABASE_UNAVAILABLE"
    assert output.person2_response.verification_status == "ERROR"
    # 5. Nonce consumed & blockchain strictly PENDING
    assert output.proof_metadata.nonce is not None
    assert output.proof_metadata.nonce.is_consumed is True
    assert output.blockchain_record.confirmation_status == "PENDING"
    assert output.blockchain_record.is_confirmed is False


def test_person4_contract_rejects_protected_id_or_commitment_on_database_unavailable():
    p2 = _make_p2_response()
    fake_id = ProtectedVehicleIdentifier(protected_identifier="a" * 64)
    with pytest.raises(ValidationError):
        Person4VerificationOutput(
            person2_response=p2,
            masked_plate="UNAVAILABLE (DATABASE UNAVAILABLE)",
            proof_metadata=CryptographicProofMetadata(protected_identifier=fake_id),
        )

    fake_commit = SaltedCommitmentMetadata(
        commitment_hash="b" * 64,
        canonical_timestamp="2026-11-25T12:00:00.000000Z",
    )
    with pytest.raises(ValidationError):
        Person4VerificationOutput(
            person2_response=p2,
            masked_plate="UNAVAILABLE (DATABASE UNAVAILABLE)",
            proof_metadata=CryptographicProofMetadata(commitment=fake_commit),
        )


@pytest.mark.parametrize(
    "classification,status,expect_proofs",
    [
        ("VALID_VEHICLE", "VALID", True),
        ("INVALID_REGISTRATION", "INVALID", True),
        ("REVOKED_REGISTRATION", "INVALID", True),
        ("UNREGISTERED_VEHICLE", "NOT_FOUND", True),
        ("INVALID_STRUCTURE", "MALFORMED", False),
    ],
)
def test_existing_classifications_unchanged(tmp_path: Path, classification: str, status: str, expect_proofs: bool):
    settings = _make_settings(tmp_path)
    p2 = _make_p2_response(plate="KA03AB1234", classification=classification, status=status, message="Test")

    with PrivacyService(settings=settings) as service:
        output = service.process_verification(p2)

    assert output.classification == classification
    assert output.verification_status == status
    if expect_proofs:
        assert output.proof_metadata.protected_identifier is not None
        assert output.proof_metadata.commitment is not None
        assert output.masked_plate == "KA 03 •••• 1234"
    else:
        assert output.proof_metadata.protected_identifier is None
        assert output.proof_metadata.commitment is None
        assert output.masked_plate == "UNAVAILABLE (INVALID STRUCTURE)"


def test_nonce_replay_and_aes_gcm_unchanged(tmp_path: Path):
    settings = _make_settings(tmp_path)
    p2 = _make_p2_response(plate="KA03AB1234", classification="VALID_VEHICLE", status="VALID", message="Active")

    with PrivacyService(settings=settings) as service:
        issued = service.nonce_manager.issue_nonce()
        out = service.process_verification(p2, session_nonce=issued)
        assert out.proof_metadata.nonce is not None
        assert out.proof_metadata.nonce.session_nonce == issued.nonce
        assert out.proof_metadata.nonce.is_consumed is True

        # Audit AES-256-GCM encryption intact
        enc = out.proof_metadata.audit_encryption
        assert enc is not None
        assert enc.algorithm == "AES-256-GCM"
        assert len(enc.iv) == 24
        assert len(enc.tag) == 32
        assert enc.aad_present is True

        # Replay with same nonce must fail
        with pytest.raises(NonceLifecycleError):
            service.process_verification(p2, session_nonce=issued)

"""
SecureVVerify — Person 3 to Person 4 Output Contract Test Suite.

Verifies:
1. Exact preservation of all 6 Person2VerificationResponse fields verbatim.
2. Unmutated Person 2 classification and verification status.
3. Enforcement of outcome eligibility: error outcomes (OCR_EXTRACTION_FAILED,
   SYSTEM_ERROR, UNKNOWN_STATUS, INVALID_STRUCTURE) MUST NOT receive vehicle
   identifiers or salted commitments.
4. Correct representation of missing/unavailable cryptographic evidence (None).
5. Default pending state of Person 4 blockchain fields (PENDING, is_confirmed=False).
6. Prevention of fabricated blockchain confirmations (is_confirmed cannot be True without confirmed status & tx hash).
7. Contract versioning validation (SVV-P3-P4-v1.0).
8. Strict rejection of unexpected / extra fields.
9. Serialization does not leak secrets, plaintext preimages, or keys.
10. Factory helper create_person4_output instantiates correctly with automatic plate masking.
11. mask_registration_plate utility correctly handles standard, short, and error plates.
12. Immutability of Person4VerificationOutput and Person4BlockchainRecord.
"""

import json
import pytest
from pydantic import ValidationError

from svv_person3.models.person2_contract import Person2VerificationResponse
from svv_person3.models.proof_models import (
    ProtectedVehicleIdentifier,
    SaltedCommitmentMetadata,
    NonceMetadata,
    AuditEncryptionMetadata,
    CryptographicProofMetadata,
)
from svv_person3.models.person4_contract import (
    Person4BlockchainRecord,
    Person4VerificationOutput,
    mask_registration_plate,
    create_person4_output,
    CONTRACT_VERSION,
)


VALID_HEX_64 = "a" * 64
VALID_HEX_32 = "b" * 32
VALID_HEX_24 = "c" * 24
VALID_TIMESTAMP = "2026-11-21T12:00:00.000000Z"


@pytest.fixture
def valid_person2_response() -> Person2VerificationResponse:
    """Fixture returning a standard VALID_VEHICLE Person 2 response."""
    return Person2VerificationResponse(
        registration_number="KA01AB1234",
        classification="VALID_VEHICLE",
        verification_status="VALID",
        message="Vehicle registration verified successfully.",
        timestamp=VALID_TIMESTAMP,
        correlation_id="550e8400-e29b-41d4-a716-446655440000",
    )


@pytest.fixture
def ocr_failure_person2_response() -> Person2VerificationResponse:
    """Fixture returning an OCR_EXTRACTION_FAILED Person 2 response."""
    return Person2VerificationResponse(
        registration_number="",
        classification="OCR_EXTRACTION_FAILED",
        verification_status="ERROR",
        message="License plate could not be extracted from the supplied image.",
        timestamp=VALID_TIMESTAMP,
        correlation_id="660e8400-e29b-41d4-a716-446655440001",
    )


@pytest.fixture
def system_error_person2_response() -> Person2VerificationResponse:
    """Fixture returning a SYSTEM_ERROR Person 2 response."""
    return Person2VerificationResponse(
        registration_number="DL01XY9999",
        classification="SYSTEM_ERROR",
        verification_status="ERROR",
        message="Database connection timed out during verification.",
        timestamp=VALID_TIMESTAMP,
        correlation_id="770e8400-e29b-41d4-a716-446655440002",
    )


# ==============================================================================
# TESTS: PRESERVATION OF PERSON 2 FIELDS
# ==============================================================================

def test_original_person2_fields_preserved_exactly(valid_person2_response: Person2VerificationResponse):
    """
    All six original Person 2 response fields must be accessible verbatim
    via both nested person2_response and read-only property accessors.
    """
    output = create_person4_output(valid_person2_response)

    assert output.person2_response.registration_number == "KA01AB1234"
    assert output.person2_response.classification == "VALID_VEHICLE"
    assert output.person2_response.verification_status == "VALID"
    assert output.person2_response.message == "Vehicle registration verified successfully."
    assert output.person2_response.timestamp == VALID_TIMESTAMP
    assert output.person2_response.correlation_id == "550e8400-e29b-41d4-a716-446655440000"

    # Property accessors match exactly
    assert output.registration_number == "KA01AB1234"
    assert output.classification == "VALID_VEHICLE"
    assert output.verification_status == "VALID"
    assert output.message == "Vehicle registration verified successfully."
    assert output.timestamp == VALID_TIMESTAMP
    assert output.correlation_id == "550e8400-e29b-41d4-a716-446655440000"


def test_person2_classification_and_status_remain_unmutated(valid_person2_response: Person2VerificationResponse):
    """
    Person 3 contract does not rename, overwrite, or reinterpret Person 2's verdict.
    """
    output = create_person4_output(valid_person2_response)

    assert output.classification == "VALID_VEHICLE"
    assert output.verification_status == "VALID"


# ==============================================================================
# TESTS: OUTCOME ELIGIBILITY ENFORCEMENT
# ==============================================================================

def test_ineligible_outcomes_reject_protected_identifiers(
    ocr_failure_person2_response: Person2VerificationResponse,
    system_error_person2_response: Person2VerificationResponse,
):
    """
    If classification is OCR_EXTRACTION_FAILED, SYSTEM_ERROR, UNKNOWN_STATUS,
    or INVALID_STRUCTURE, supplying a protected vehicle identifier must raise ValidationError.
    """
    ident = ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64)
    invalid_proof = CryptographicProofMetadata(protected_identifier=ident)

    # OCR extraction failure
    with pytest.raises(ValidationError, match="Ineligible classification"):
        Person4VerificationOutput(
            contract_version=CONTRACT_VERSION,
            person2_response=ocr_failure_person2_response,
            masked_plate="UNAVAILABLE (OCR FAILED)",
            proof_metadata=invalid_proof,
        )

    # System error
    with pytest.raises(ValidationError, match="Ineligible classification"):
        Person4VerificationOutput(
            contract_version=CONTRACT_VERSION,
            person2_response=system_error_person2_response,
            masked_plate="UNAVAILABLE (SYSTEM ERROR)",
            proof_metadata=invalid_proof,
        )


def test_ineligible_outcomes_reject_commitments(
    ocr_failure_person2_response: Person2VerificationResponse,
):
    """
    If classification is an error outcome, supplying a salted commitment must raise ValidationError.
    """
    comm = SaltedCommitmentMetadata(
        commitment_hash=VALID_HEX_64,
        canonical_timestamp=VALID_TIMESTAMP,
    )
    invalid_proof = CryptographicProofMetadata(commitment=comm)

    with pytest.raises(ValidationError, match="Ineligible classification"):
        Person4VerificationOutput(
            contract_version=CONTRACT_VERSION,
            person2_response=ocr_failure_person2_response,
            masked_plate="UNAVAILABLE (OCR FAILED)",
            proof_metadata=invalid_proof,
        )


def test_ineligible_outcomes_succeed_with_empty_proof(
    ocr_failure_person2_response: Person2VerificationResponse,
    system_error_person2_response: Person2VerificationResponse,
):
    """
    Ineligible outcomes succeed cleanly when protected_identifier and commitment are None.
    """
    output_ocr = create_person4_output(ocr_failure_person2_response)
    assert output_ocr.proof_metadata.protected_identifier is None
    assert output_ocr.proof_metadata.commitment is None
    assert output_ocr.masked_plate == "UNAVAILABLE (OCR FAILED)"

    output_sys = create_person4_output(system_error_person2_response)
    assert output_sys.proof_metadata.protected_identifier is None
    assert output_sys.proof_metadata.commitment is None
    assert output_sys.masked_plate == "UNAVAILABLE (SYSTEM ERROR)"


def test_eligible_outcomes_accept_full_proof(valid_person2_response: Person2VerificationResponse):
    """
    Confirmed vehicle outcomes accept protected identifier, commitment, nonce, and encryption.
    """
    ident = ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64)
    comm = SaltedCommitmentMetadata(commitment_hash=VALID_HEX_64, canonical_timestamp=VALID_TIMESTAMP)
    nonce = NonceMetadata(session_nonce=VALID_HEX_32, is_consumed=True, consumed_at=VALID_TIMESTAMP)
    enc = AuditEncryptionMetadata(iv=VALID_HEX_24, tag=VALID_HEX_32, ciphertext="00")

    full_proof = CryptographicProofMetadata(
        protected_identifier=ident,
        commitment=comm,
        nonce=nonce,
        audit_encryption=enc,
    )

    output = create_person4_output(valid_person2_response, proof_metadata=full_proof)
    assert output.proof_metadata.has_protected_identifier is True
    assert output.proof_metadata.has_commitment is True
    assert output.proof_metadata.has_nonce is True
    assert output.proof_metadata.has_audit_encryption is True


# ==============================================================================
# TESTS: BLOCKCHAIN PENDING SECTION & INTEGRITY
# ==============================================================================

def test_blockchain_fields_remain_pending_by_default(valid_person2_response: Person2VerificationResponse):
    """
    Default Person4BlockchainRecord has status PENDING, is_confirmed=False, and None for all IDs.
    """
    output = create_person4_output(valid_person2_response)
    bc = output.blockchain_record

    assert bc.confirmation_status == "PENDING"
    assert bc.is_confirmed is False
    assert bc.transaction_hash is None
    assert bc.block_number is None
    assert bc.contract_address is None
    assert bc.audit_record_reference is None


def test_blockchain_record_rejects_unconfirmed_claims():
    """
    is_confirmed cannot be True unless confirmation_status is 'CONFIRMED' and transaction_hash is set.
    """
    # is_confirmed=True with PENDING status
    with pytest.raises(ValidationError, match="confirmation_status is 'CONFIRMED'"):
        Person4BlockchainRecord(
            is_confirmed=True,
            confirmation_status="PENDING",
            transaction_hash="0x" + "1" * 64,
        )

    # is_confirmed=True with CONFIRMED status but missing transaction_hash
    with pytest.raises(ValidationError, match="valid transaction_hash"):
        Person4BlockchainRecord(
            is_confirmed=True,
            confirmation_status="CONFIRMED",
            transaction_hash=None,
        )


def test_blockchain_record_accepts_valid_confirmed_settlement():
    """
    Person 4 confirmed settlement with valid transaction hash and block number is valid.
    """
    bc = Person4BlockchainRecord(
        confirmation_status="CONFIRMED",
        transaction_hash="0x" + "1" * 64,
        block_number=1234567,
        contract_address="0x5FbDB2315678afecb367f032d93F642f64180aa3",
        audit_record_reference="ipfs://QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
        is_confirmed=True,
    )
    assert bc.is_confirmed is True
    assert bc.confirmation_status == "CONFIRMED"


# ==============================================================================
# TESTS: CONTRACT VERSIONING & STRICT SCHEMA
# ==============================================================================

def test_contract_version_validated(valid_person2_response: Person2VerificationResponse):
    """Contract version must match 'SVV-P3-P4-v1.0'."""
    output = create_person4_output(valid_person2_response)
    assert output.contract_version == "SVV-P3-P4-v1.0"

    with pytest.raises(ValidationError, match="Unsupported contract_version"):
        Person4VerificationOutput(
            contract_version="UNKNOWN-VERSION",
            person2_response=valid_person2_response,
            masked_plate="KA 01 •••• 1234",
        )


def test_forbids_extra_fields(valid_person2_response: Person2VerificationResponse):
    """Extra or invented fields must be rejected."""
    with pytest.raises(ValidationError):
        Person4VerificationOutput(
            contract_version=CONTRACT_VERSION,
            person2_response=valid_person2_response,
            masked_plate="KA 01 •••• 1234",
            invented_field="illegal_value",  # type: ignore
        )


def test_models_are_frozen(valid_person2_response: Person2VerificationResponse):
    """Person4VerificationOutput and Person4BlockchainRecord must be immutable."""
    output = create_person4_output(valid_person2_response)
    with pytest.raises(ValidationError):
        output.contract_version = "NEW-VERSION"  # type: ignore

    with pytest.raises(ValidationError):
        output.blockchain_record.is_confirmed = True  # type: ignore


# ==============================================================================
# TESTS: SERIALIZATION & PRIVACY
# ==============================================================================

def test_serialization_does_not_leak_keys_or_preimages(valid_person2_response: Person2VerificationResponse):
    """
    model_dump() and model_dump_json() must not contain plaintext secret keys
    or unhashed sensitive payloads.
    """
    ident = ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64)
    comm = SaltedCommitmentMetadata(commitment_hash=VALID_HEX_64, canonical_timestamp=VALID_TIMESTAMP)
    output = create_person4_output(
        valid_person2_response,
        proof_metadata=CryptographicProofMetadata(protected_identifier=ident, commitment=comm),
    )

    dumped_dict = output.model_dump()
    dumped_json = output.model_dump_json()

    # Secret keys must NOT appear
    assert "HMAC_SECRET_KEY" not in dumped_json
    assert "AUDIT_AES_KEY" not in dumped_json

    # Preimage string format must NOT appear in output
    assert "SVV-COMMITMENT-v1|reg=" not in dumped_json


# ==============================================================================
# TESTS: PLATE MASKING UTILITY
# ==============================================================================

def test_mask_registration_plate_cases():
    """Verifies privacy masking across standard, short, and error plates."""
    # Standard 10-char Indian plate
    assert mask_registration_plate("KA01AB1234") == "KA 01 •••• 1234"
    assert mask_registration_plate("MH-12-CD-5678") == "MH 12 •••• 5678"
    assert mask_registration_plate("DL 1C AA 1111") == "DL 1C •••• 1111"

    # Shorter plates (5-7 chars)
    assert mask_registration_plate("KA0112") == "KA •••• 12"

    # Very short plate (< 5 chars)
    assert mask_registration_plate("KA1") == "KA ••••"
    assert mask_registration_plate("X") == "••••"

    # Empty or whitespace
    assert mask_registration_plate("") == "UNAVAILABLE (EMPTY)"
    assert mask_registration_plate("   ") == "UNAVAILABLE (EMPTY)"
    assert mask_registration_plate(None) == "UNAVAILABLE (EMPTY)"

    # Error classifications
    assert mask_registration_plate("KA01AB1234", classification="OCR_EXTRACTION_FAILED") == "UNAVAILABLE (OCR FAILED)"
    assert mask_registration_plate("KA01AB1234", classification="SYSTEM_ERROR") == "UNAVAILABLE (SYSTEM ERROR)"
    assert mask_registration_plate("KA01AB1234", classification="UNKNOWN_STATUS") == "UNAVAILABLE (UNKNOWN STATUS)"
    assert mask_registration_plate("KA01AB1234", classification="INVALID_STRUCTURE") == "UNAVAILABLE (INVALID STRUCTURE)"

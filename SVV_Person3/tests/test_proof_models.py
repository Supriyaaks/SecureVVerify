"""
SecureVVerify — Person 3: Cryptographic Proof Models Test Suite.

Verifies:
1. ProtectedVehicleIdentifier model validation (64-hex, HMAC-SHA-256, domain version).
2. Rejection of invalid protected identifiers (bad length, non-hex, wrong algorithm).
3. SaltedCommitmentMetadata model validation (64-hex hash, canonical timestamp, salt).
4. Rejection of invalid commitment hashes, non-hex salts, and timezone-naive timestamps.
5. NonceMetadata model validation (32-hex nonce, atomic consumption lifecycle).
6. Unconsumed nonce cannot be represented with a consumed_at timestamp.
7. AuditEncryptionMetadata model validation (24-hex IV, 32-hex tag, even hex ciphertext).
8. Rejection of invalid IV or tag lengths (including passing a 16-byte session nonce as IV).
9. CryptographicProofMetadata container behavior and presence properties.
10. Strict rejection of unexpected or invented fields across all proof models.
11. Immutability (frozen models cannot be mutated).
"""

import pytest
from pydantic import ValidationError

from svv_person3.models.proof_models import (
    ProtectedVehicleIdentifier,
    SaltedCommitmentMetadata,
    NonceMetadata,
    AuditEncryptionMetadata,
    CryptographicProofMetadata,
)
from svv_person3.crypto.commitment import SaltedCommitmentResult
from svv_person3.crypto.encryption import EncryptedAuditPayload
from svv_person3.crypto.nonce_manager import IssuedNonce


VALID_HEX_64 = "a" * 64
VALID_HEX_32 = "b" * 32
VALID_HEX_24 = "c" * 24
VALID_TIMESTAMP = "2026-11-21T12:00:00.000000Z"


# ==============================================================================
# TESTS: PROTECTED VEHICLE IDENTIFIER
# ==============================================================================

def test_protected_vehicle_identifier_valid():
    """Valid 64-hex lowercase identifier with default algorithm and domain version."""
    ident = ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64)

    assert ident.protected_identifier == VALID_HEX_64
    assert ident.algorithm == "HMAC-SHA-256"
    assert ident.domain_version == "SVV-VEHICLE-ID-v1"


def test_protected_vehicle_identifier_rejects_invalid_length():
    """Identifiers with length != 64 characters must be rejected."""
    # 63 characters
    with pytest.raises(ValidationError):
        ProtectedVehicleIdentifier(protected_identifier="a" * 63)

    # 65 characters
    with pytest.raises(ValidationError):
        ProtectedVehicleIdentifier(protected_identifier="a" * 65)

    # 32 characters
    with pytest.raises(ValidationError):
        ProtectedVehicleIdentifier(protected_identifier="a" * 32)


def test_protected_vehicle_identifier_rejects_non_hex():
    """Non-hexadecimal characters must be rejected."""
    with pytest.raises(ValidationError):
        ProtectedVehicleIdentifier(protected_identifier="g" * 64)

    with pytest.raises(ValidationError):
        ProtectedVehicleIdentifier(protected_identifier="a" * 63 + "-")


def test_protected_vehicle_identifier_rejects_wrong_algorithm_or_version():
    """Unsupported algorithms or domain versions must be rejected."""
    with pytest.raises(ValidationError, match="algorithm"):
        ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64, algorithm="SHA-256")

    with pytest.raises(ValidationError, match="domain version"):
        ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64, domain_version="V2")


def test_protected_vehicle_identifier_forbids_extra_fields():
    """Extra fields like raw registration number must be strictly forbidden."""
    with pytest.raises(ValidationError):
        ProtectedVehicleIdentifier(
            protected_identifier=VALID_HEX_64,
            registration_number="KA01AB1234",  # type: ignore
        )


def test_protected_vehicle_identifier_is_frozen():
    """Model must be immutable."""
    ident = ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64)
    with pytest.raises(ValidationError):
        ident.protected_identifier = "f" * 64  # type: ignore


# ==============================================================================
# TESTS: SALTED COMMITMENT METADATA
# ==============================================================================

def test_salted_commitment_metadata_valid():
    """Valid commitment hash, UTC canonical timestamp, and optional salt."""
    comm = SaltedCommitmentMetadata(
        commitment_hash=VALID_HEX_64,
        canonical_timestamp=VALID_TIMESTAMP,
        salt_hex=VALID_HEX_64,
    )
    assert comm.commitment_hash == VALID_HEX_64
    assert comm.algorithm == "SHA-256"
    assert comm.commitment_version == "SVV-COMMITMENT-v1"
    assert comm.canonical_timestamp == VALID_TIMESTAMP
    assert comm.salt_hex == VALID_HEX_64


def test_salted_commitment_metadata_without_salt():
    """Salt is optional (may be redacted for public presentation)."""
    comm = SaltedCommitmentMetadata(
        commitment_hash=VALID_HEX_64,
        canonical_timestamp=VALID_TIMESTAMP,
    )
    assert comm.salt_hex is None


def test_salted_commitment_metadata_rejects_invalid_hash():
    """Invalid hash length or non-hex characters must be rejected."""
    with pytest.raises(ValidationError):
        SaltedCommitmentMetadata(
            commitment_hash="1234",  # Too short
            canonical_timestamp=VALID_TIMESTAMP,
        )

    with pytest.raises(ValidationError):
        SaltedCommitmentMetadata(
            commitment_hash="z" * 64,  # Non-hex
            canonical_timestamp=VALID_TIMESTAMP,
        )


def test_salted_commitment_metadata_rejects_invalid_salt():
    """Invalid salt length or non-hex characters must be rejected."""
    with pytest.raises(ValidationError):
        SaltedCommitmentMetadata(
            commitment_hash=VALID_HEX_64,
            canonical_timestamp=VALID_TIMESTAMP,
            salt_hex="short_salt",
        )


def test_salted_commitment_metadata_rejects_timezone_naive_timestamp():
    """Timezone-naive timestamp without offset must be rejected."""
    with pytest.raises(ValidationError, match="Timezone-naive"):
        SaltedCommitmentMetadata(
            commitment_hash=VALID_HEX_64,
            canonical_timestamp="2026-11-21T12:00:00.000000",  # Missing 'Z' or offset
        )


def test_salted_commitment_metadata_from_result():
    """Factory method from SaltedCommitmentResult instantiates cleanly."""
    result = SaltedCommitmentResult(
        commitment_hash=VALID_HEX_64,
        salt_hex=VALID_HEX_64,
        canonical_timestamp=VALID_TIMESTAMP,
        normalized_registration_number="KA01AB1234",
        session_nonce=VALID_HEX_32,
        preimage_bytes=b"sample",
        classification="VALID_VEHICLE",
        verification_status="VALID",
    )

    # Without salt
    meta_no_salt = SaltedCommitmentMetadata.from_commitment_result(result, include_salt=False)
    assert meta_no_salt.commitment_hash == VALID_HEX_64
    assert meta_no_salt.salt_hex is None

    # With salt
    meta_with_salt = SaltedCommitmentMetadata.from_commitment_result(result, include_salt=True)
    assert meta_with_salt.salt_hex == VALID_HEX_64


# ==============================================================================
# TESTS: NONCE METADATA
# ==============================================================================

def test_nonce_metadata_valid_unconsumed():
    """Valid unconsumed nonce metadata."""
    nonce = NonceMetadata(
        session_nonce=VALID_HEX_32,
        is_consumed=False,
        created_at=VALID_TIMESTAMP,
        expires_at=VALID_TIMESTAMP,
    )
    assert nonce.session_nonce == VALID_HEX_32
    assert nonce.is_consumed is False
    assert nonce.consumed_at is None


def test_nonce_metadata_valid_consumed():
    """Valid consumed nonce metadata with consumed_at timestamp."""
    nonce = NonceMetadata(
        session_nonce=VALID_HEX_32,
        is_consumed=True,
        created_at=VALID_TIMESTAMP,
        expires_at=VALID_TIMESTAMP,
        consumed_at="2026-11-21T12:01:00.000000Z",
    )
    assert nonce.is_consumed is True
    assert nonce.consumed_at == "2026-11-21T12:01:00.000000Z"


def test_unconsumed_nonce_cannot_have_consumed_at_timestamp():
    """An unconsumed nonce (is_consumed=False) cannot have consumed_at set."""
    with pytest.raises(ValidationError, match="Unconsumed nonce cannot have a consumed_at"):
        NonceMetadata(
            session_nonce=VALID_HEX_32,
            is_consumed=False,
            consumed_at="2026-11-21T12:01:00.000000Z",
        )


def test_nonce_metadata_rejects_invalid_nonce_format():
    """Nonce that is not 32 lowercase hex characters is rejected."""
    # 24 chars (IV length)
    with pytest.raises(ValidationError):
        NonceMetadata(session_nonce=VALID_HEX_24)

    # 64 chars (hash length)
    with pytest.raises(ValidationError):
        NonceMetadata(session_nonce=VALID_HEX_64)

    # Non-hex
    with pytest.raises(ValidationError):
        NonceMetadata(session_nonce="x" * 32)


def test_nonce_metadata_from_issued_nonce():
    """Factory method from IssuedNonce instantiates cleanly."""
    issued = IssuedNonce(
        nonce=VALID_HEX_32,
        created_at=VALID_TIMESTAMP,
        expires_at=VALID_TIMESTAMP,
        ttl_seconds=300,
    )
    meta = NonceMetadata.from_issued_nonce(issued, is_consumed=True, consumed_at=VALID_TIMESTAMP)
    assert meta.session_nonce == VALID_HEX_32
    assert meta.is_consumed is True
    assert meta.consumed_at == VALID_TIMESTAMP


# ==============================================================================
# TESTS: AUDIT ENCRYPTION METADATA
# ==============================================================================

def test_audit_encryption_metadata_valid():
    """Valid encryption metadata with 24-hex IV, 32-hex tag, even ciphertext."""
    enc = AuditEncryptionMetadata(
        iv=VALID_HEX_24,
        tag=VALID_HEX_32,
        ciphertext="0123456789abcdef",
        aad_present=True,
    )
    assert enc.algorithm == "AES-256-GCM"
    assert enc.iv == VALID_HEX_24
    assert enc.tag == VALID_HEX_32
    assert enc.ciphertext == "0123456789abcdef"
    assert enc.aad_present is True


def test_audit_encryption_metadata_rejects_invalid_iv():
    """IVs not exactly 24 hex characters (12 bytes) must be rejected."""
    # 32 hex chars (session nonce length)
    with pytest.raises(ValidationError, match="12 bytes"):
        AuditEncryptionMetadata(
            iv=VALID_HEX_32,
            tag=VALID_HEX_32,
            ciphertext="00",
        )

    # 16 hex chars
    with pytest.raises(ValidationError, match="12 bytes"):
        AuditEncryptionMetadata(
            iv="a" * 16,
            tag=VALID_HEX_32,
            ciphertext="00",
        )


def test_audit_encryption_metadata_rejects_invalid_tag():
    """Tags not exactly 32 hex characters (16 bytes) must be rejected."""
    # 24 hex chars
    with pytest.raises(ValidationError, match="16 bytes"):
        AuditEncryptionMetadata(
            iv=VALID_HEX_24,
            tag=VALID_HEX_24,
            ciphertext="00",
        )


def test_audit_encryption_metadata_rejects_invalid_ciphertext():
    """Ciphertext with odd length or non-hex chars must be rejected."""
    # Odd length
    with pytest.raises(ValidationError, match="even"):
        AuditEncryptionMetadata(
            iv=VALID_HEX_24,
            tag=VALID_HEX_32,
            ciphertext="abc",
        )

    # Non-hex
    with pytest.raises(ValidationError, match="hexadecimal"):
        AuditEncryptionMetadata(
            iv=VALID_HEX_24,
            tag=VALID_HEX_32,
            ciphertext="abcdxy",
        )


def test_audit_encryption_metadata_from_payload():
    """Factory method from EncryptedAuditPayload instantiates cleanly."""
    payload = EncryptedAuditPayload(
        ciphertext="abcd",
        iv=VALID_HEX_24,
        tag=VALID_HEX_32,
        algorithm="AES-256-GCM",
        aad_present=False,
    )
    meta = AuditEncryptionMetadata.from_encrypted_payload(payload)
    assert meta.iv == VALID_HEX_24
    assert meta.tag == VALID_HEX_32
    assert meta.ciphertext == "abcd"
    assert meta.aad_present is False


# ==============================================================================
# TESTS: CRYPTOGRAPHIC PROOF METADATA CONTAINER
# ==============================================================================

def test_cryptographic_proof_metadata_default_empty():
    """Default container has all evidence set to None."""
    container = CryptographicProofMetadata()

    assert container.protected_identifier is None
    assert container.commitment is None
    assert container.nonce is None
    assert container.audit_encryption is None

    assert container.has_protected_identifier is False
    assert container.has_commitment is False
    assert container.has_nonce is False
    assert container.has_audit_encryption is False


def test_cryptographic_proof_metadata_populated():
    """Fully populated container correctly reports presence flags."""
    ident = ProtectedVehicleIdentifier(protected_identifier=VALID_HEX_64)
    comm = SaltedCommitmentMetadata(commitment_hash=VALID_HEX_64, canonical_timestamp=VALID_TIMESTAMP)
    nonce = NonceMetadata(session_nonce=VALID_HEX_32, is_consumed=True, consumed_at=VALID_TIMESTAMP)
    enc = AuditEncryptionMetadata(iv=VALID_HEX_24, tag=VALID_HEX_32, ciphertext="1234")

    container = CryptographicProofMetadata(
        protected_identifier=ident,
        commitment=comm,
        nonce=nonce,
        audit_encryption=enc,
    )

    assert container.has_protected_identifier is True
    assert container.has_commitment is True
    assert container.has_nonce is True
    assert container.has_audit_encryption is True

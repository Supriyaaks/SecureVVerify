"""
SecureVVerify — Person 3: Salted Commitments & Preimage Canonicalization.

Phase 3, Step 2:
- Generates 32-byte cryptographically secure random salts (secrets.token_bytes).
- Canonicalizes timestamps to UTC RFC 3339 / ISO-8601 with 6-digit microsecond precision ('Z').
- Constructs deterministic UTF-8 canonical preimage:
  'SVV-COMMITMENT-v1|reg={reg}|status={status}|class={class}|nonce={nonce}|ts={ts}|salt={salt}'
- Generates SHA-256 commitment hashes for eligible Person 2 outcomes.
- Suppresses commitments for OCR failures, system errors, and invalid structure.
- Reconstructs and verifies commitments using constant-time comparison.
- Never logs raw registration numbers, salts, preimages, or secret keys.
"""

import logging
import secrets
from datetime import datetime, timezone
from dataclasses import dataclass
from typing import Optional, Union

from svv_person3.crypto.hashing import (
    compute_sha256,
    canonicalize_plate_for_hashing,
    constant_time_compare,
)
from svv_person3.models.person2_contract import Person2VerificationResponse


logger = logging.getLogger("svv_person3.crypto.commitment")

PREIMAGE_VERSION_PREFIX = "SVV-COMMITMENT-v1"

ELIGIBLE_COMMITMENT_CLASSIFICATIONS = frozenset({
    "VALID_VEHICLE",
    "INVALID_REGISTRATION",
    "REVOKED_REGISTRATION",
    "UNREGISTERED_VEHICLE",
})

INELIGIBLE_COMMITMENT_CLASSIFICATIONS = frozenset({
    "OCR_EXTRACTION_FAILED",
    "SYSTEM_ERROR",
    "UNKNOWN_STATUS",
    "INVALID_STRUCTURE",
})


class CommitmentError(ValueError):
    """Raised for commitment generation or formatting failures."""
    pass


class IneligibleOutcomeError(CommitmentError):
    """Raised when attempting to generate a commitment for an ineligible Person 2 outcome."""
    pass


class CommitmentVerificationError(ValueError):
    """Raised when verifying a commitment with malformed inputs."""
    pass


@dataclass(frozen=True)
class SaltedCommitmentResult:
    """
    Immutable container for commitment generation results.
    Preserves audit metadata and preimage components for authorized verification.
    """
    commitment_hash: str
    salt_hex: str
    canonical_timestamp: str
    normalized_registration_number: str
    session_nonce: str
    preimage_bytes: bytes
    classification: str
    verification_status: str

    def __repr__(self) -> str:
        # Redacts raw plate, salt, and preimage from repr to prevent accidental leakage in logs
        return (
            f"SaltedCommitmentResult(commitment_hash={repr(self.commitment_hash)}, "
            f"classification={repr(self.classification)}, "
            f"verification_status={repr(self.verification_status)}, "
            f"session_nonce={repr(self.session_nonce)}, "
            f"salt_hex='[REDACTED]', normalized_registration_number='[REDACTED]')"
        )


def generate_commitment_salt() -> bytes:
    """
    Generates a fresh 32-byte (256-bit) cryptographically secure random salt.
    Uses Python's standard secrets module.
    Never uses timestamps, registration numbers, UUIDs, or pseudo-random generators.
    """
    return secrets.token_bytes(32)


def canonicalize_timestamp(timestamp_input: Union[str, datetime]) -> str:
    """
    Converts a timezone-aware ISO-8601 timestamp string or datetime object to
    a strict canonical UTC RFC 3339 string with 6 fractional-second digits and 'Z'.

    Strictly rejects timezone-naive timestamps to eliminate host timezone ambiguity.
    """
    if isinstance(timestamp_input, str):
        clean_str = timestamp_input.strip()
        if not clean_str:
            raise CommitmentError("Timestamp cannot be empty.")
        try:
            dt = datetime.fromisoformat(clean_str)
        except ValueError as e:
            raise CommitmentError(f"Malformed ISO-8601 timestamp: '{timestamp_input}'.") from e
    elif isinstance(timestamp_input, datetime):
        dt = timestamp_input
    else:
        raise TypeError(f"timestamp must be str or datetime, received {type(timestamp_input).__name__}.")

    if dt.tzinfo is None or dt.tzinfo.utcoffset(dt) is None:
        raise CommitmentError(
            f"Timezone-naive timestamp rejected: '{timestamp_input}'. "
            "Timestamps must include an explicit UTC offset (e.g., '+00:00' or 'Z')."
        )

    utc_dt = dt.astimezone(timezone.utc)
    return utc_dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def is_eligible_for_commitment(classification: Optional[str]) -> bool:
    """
    Returns True if the Person 2 classification is eligible for a vehicle-specific commitment.
    Eligible: VALID_VEHICLE, INVALID_REGISTRATION, REVOKED_REGISTRATION, UNREGISTERED_VEHICLE.
    Ineligible: OCR_EXTRACTION_FAILED, SYSTEM_ERROR, UNKNOWN_STATUS, INVALID_STRUCTURE.
    """
    if not classification:
        return False
    return classification.strip().upper() in ELIGIBLE_COMMITMENT_CLASSIFICATIONS


def build_canonical_commitment_preimage(
    registration_number: str,
    verification_status: str,
    classification: str,
    session_nonce: str,
    timestamp: Union[str, datetime],
    salt: Union[str, bytes],
) -> bytes:
    """
    Constructs the canonical UTF-8 preimage byte sequence using the strict specification:
    'SVV-COMMITMENT-v1|reg={reg}|status={status}|class={class}|nonce={nonce}|ts={ts}|salt={salt}'

    Field order, delimiter (|), key-value delimiter (=), and version prefix are strictly enforced.
    Rejects missing or invalid inputs.
    """
    norm_reg = canonicalize_plate_for_hashing(registration_number)
    if not norm_reg:
        raise CommitmentError("Registration number cannot be empty for canonical preimage construction.")

    if not verification_status or not verification_status.strip():
        raise CommitmentError("verification_status cannot be empty.")
    clean_status = verification_status.strip()

    if not classification or not classification.strip():
        raise CommitmentError("classification cannot be empty.")
    clean_class = classification.strip()

    if not session_nonce or not session_nonce.strip():
        raise CommitmentError("session_nonce cannot be empty.")
    clean_nonce = session_nonce.strip()

    canonical_ts = canonicalize_timestamp(timestamp)

    if isinstance(salt, bytes):
        if len(salt) != 32:
            raise CommitmentError(f"Salt bytes must be exactly 32 bytes, received {len(salt)} bytes.")
        salt_hex = salt.hex().lower()
    elif isinstance(salt, str):
        clean_salt = salt.strip()
        if len(clean_salt) != 64 or not all(c in "0123456789abcdefABCDEF" for c in clean_salt):
            raise CommitmentError(
                f"Salt string must be exactly 64 hexadecimal characters, received length {len(clean_salt)}."
            )
        salt_hex = clean_salt.lower()
    else:
        raise TypeError(f"salt must be bytes or str, received {type(salt).__name__}.")

    preimage_str = (
        f"{PREIMAGE_VERSION_PREFIX}|"
        f"reg={norm_reg}|"
        f"status={clean_status}|"
        f"class={clean_class}|"
        f"nonce={clean_nonce}|"
        f"ts={canonical_ts}|"
        f"salt={salt_hex}"
    )

    return preimage_str.encode("utf-8")


def generate_salted_commitment(
    person2_response: Person2VerificationResponse,
    session_nonce: str,
    salt: Optional[Union[bytes, str]] = None,
) -> SaltedCommitmentResult:
    """
    Generates a salted SHA-256 cryptographic commitment for eligible Person 2 responses.

    Rules:
    1. Checks outcome eligibility. Ineligible outcomes raise IneligibleOutcomeError.
    2. Requires non-empty session_nonce supplied by caller.
    3. Generates fresh 32-byte cryptographically secure random salt if not provided.
    4. Canonicalizes inputs without modifying the original Person 2 response object.
    5. Computes SHA-256 over canonical UTF-8 preimage.
    6. Returns SaltedCommitmentResult with lowercase 64-character hex digest and metadata.
    """
    if not is_eligible_for_commitment(person2_response.classification):
        raise IneligibleOutcomeError(
            f"Person 2 classification '{person2_response.classification}' "
            f"is not eligible for a vehicle-specific cryptographic commitment."
        )

    if not session_nonce or not session_nonce.strip():
        raise CommitmentError("A non-empty session_nonce must be supplied by the caller.")

    if salt is None:
        raw_salt = generate_commitment_salt()
        salt_hex = raw_salt.hex().lower()
    elif isinstance(salt, bytes):
        if len(salt) != 32:
            raise CommitmentError(f"Salt bytes must be exactly 32 bytes, received {len(salt)} bytes.")
        salt_hex = salt.hex().lower()
    elif isinstance(salt, str):
        clean_salt = salt.strip()
        if len(clean_salt) != 64 or not all(c in "0123456789abcdefABCDEF" for c in clean_salt):
            raise CommitmentError(
                f"Salt string must be exactly 64 hexadecimal characters, received length {len(clean_salt)}."
            )
        salt_hex = clean_salt.lower()
    else:
        raise TypeError(f"salt must be bytes, str, or None, received {type(salt).__name__}.")

    preimage_bytes = build_canonical_commitment_preimage(
        registration_number=person2_response.registration_number,
        verification_status=person2_response.verification_status,
        classification=person2_response.classification,
        session_nonce=session_nonce,
        timestamp=person2_response.timestamp,
        salt=salt_hex,
    )

    commitment_hash = compute_sha256(preimage_bytes)
    canonical_ts = canonicalize_timestamp(person2_response.timestamp)
    norm_reg = canonicalize_plate_for_hashing(person2_response.registration_number)

    return SaltedCommitmentResult(
        commitment_hash=commitment_hash,
        salt_hex=salt_hex,
        canonical_timestamp=canonical_ts,
        normalized_registration_number=norm_reg or "",
        session_nonce=session_nonce.strip(),
        preimage_bytes=preimage_bytes,
        classification=person2_response.classification,
        verification_status=person2_response.verification_status,
    )


def reconstruct_and_verify_commitment(
    commitment_hash: str,
    registration_number: str,
    verification_status: str,
    classification: str,
    session_nonce: str,
    timestamp: Union[str, datetime],
    salt: Union[str, bytes],
) -> bool:
    """
    Reconstructs the canonical preimage and verifies that its SHA-256 digest
    matches the published commitment_hash using constant-time comparison.

    Important Security Scope:
    A successful comparison proves ONLY that the supplied preimage fields and salt
    match the recorded commitment. It does NOT independently prove database authenticity,
    upstream Person 2 identity, or real-world vehicle legality.
    """
    if not commitment_hash or not isinstance(commitment_hash, str):
        raise CommitmentVerificationError("commitment_hash must be a non-empty string.")

    clean_hash = commitment_hash.strip().lower()
    if clean_hash.startswith("0x"):
        clean_hash = clean_hash[2:]

    if len(clean_hash) != 64 or not all(c in "0123456789abcdef" for c in clean_hash):
        raise CommitmentVerificationError(
            f"Malformed commitment_hash: must be 64 hexadecimal characters, received length {len(clean_hash)}."
        )

    try:
        reconstructed_preimage = build_canonical_commitment_preimage(
            registration_number=registration_number,
            verification_status=verification_status,
            classification=classification,
            session_nonce=session_nonce,
            timestamp=timestamp,
            salt=salt,
        )
    except CommitmentError as e:
        if "salt" in str(e).lower():
            raise CommitmentVerificationError(f"Malformed salt: {str(e)}") from e
        return False

    computed_hash = compute_sha256(reconstructed_preimage)
    return constant_time_compare(clean_hash, computed_hash)

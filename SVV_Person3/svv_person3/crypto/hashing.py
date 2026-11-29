"""
SecureVVerify — Person 3: Cryptographic Hashing & Keyed Identifiers.

Phase 3, Step 1:
- SHA-256 cryptographic hashing (hashlib).
- HMAC-SHA-256 keyed hashing (hmac + hashlib).
- Protected vehicle identifier generation using domain separation prefix:
  'SVV-VEHICLE-ID-v1|{canonical_plate}'.
- Constant-time digest comparison (hmac.compare_digest).
- Reuses Phase 1 Settings for secret management; fails closed if unconfigured.
- Strictly never logs, prints, or exposes secret keys.
- Suppresses identifier generation for empty plates, OCR failures, and system errors.
"""

import hashlib
import hmac
import re
from typing import Optional, Union
from svv_person3.config import Settings, ConfigurationError, load_settings


DOMAIN_SEPARATOR_VEHICLE_ID = "SVV-VEHICLE-ID-v1|"

EXCLUDED_CLASSIFICATIONS = frozenset({
    "OCR_EXTRACTION_FAILED",
    "SYSTEM_ERROR",
    "DATABASE_UNAVAILABLE",
    "UNKNOWN_STATUS",
    "INVALID_STRUCTURE",
})


class HashingError(ValueError):
    """Raised for hashing or identifier generation errors."""
    pass


def compute_sha256(data: Union[str, bytes]) -> str:
    """
    Computes a standard SHA-256 digest of the input data.
    Accepts str (encoded as UTF-8) or bytes.
    Returns a 64-character lowercase hexadecimal string.
    """
    if isinstance(data, str):
        data_bytes = data.encode("utf-8")
    elif isinstance(data, (bytes, bytearray)):
        data_bytes = bytes(data)
    else:
        raise TypeError(f"data must be str or bytes, received {type(data).__name__}.")

    return hashlib.sha256(data_bytes).hexdigest()


def compute_hmac_sha256(key: Union[str, bytes], message: Union[str, bytes]) -> str:
    """
    Computes a standard HMAC-SHA-256 digest using the provided secret key and message.
    Accepts keys and messages as bytes or UTF-8 text.
    Returns a 64-character lowercase hexadecimal string.
    Never logs, prints, or includes the secret key in error messages.
    """
    if isinstance(key, str):
        key_bytes = key.encode("utf-8")
    elif isinstance(key, (bytes, bytearray)):
        key_bytes = bytes(key)
    else:
        raise TypeError(f"key must be str or bytes, received {type(key).__name__}.")

    if len(key_bytes) == 0:
        raise HashingError("HMAC secret key cannot be empty.")

    if isinstance(message, str):
        msg_bytes = message.encode("utf-8")
    elif isinstance(message, (bytes, bytearray)):
        msg_bytes = bytes(message)
    else:
        raise TypeError(f"message must be str or bytes, received {type(message).__name__}.")

    return hmac.new(key_bytes, msg_bytes, hashlib.sha256).hexdigest()


def canonicalize_plate_for_hashing(registration_number: Optional[str]) -> Optional[str]:
    """
    Normalizes a registration plate specifically for identifier derivation:
    - Strips leading and trailing whitespace.
    - Converts ASCII characters to uppercase.
    - Removes internal spaces, hyphens, and dots.
    Returns None if registration_number is None, empty, or whitespace-only.
    """
    if registration_number is None:
        return None
    trimmed = registration_number.strip()
    if not trimmed:
        return None

    # Remove internal whitespace, hyphens, and dots
    cleaned = re.sub(r'[\s\.\-]+', '', trimmed).upper()
    return cleaned if cleaned else None


def generate_protected_identifier(
    registration_number: Optional[str],
    classification: Optional[str] = None,
    settings: Optional[Settings] = None
) -> Optional[str]:
    """
    Generates a deterministic 32-byte (64 hex characters) protected vehicle identifier.
    Uses HMAC-SHA-256 with domain-separation prefix 'SVV-VEHICLE-ID-v1|'.

    Security & Privacy Rules:
    1. Returns None if registration_number is None, empty, or whitespace-only.
    2. Returns None if classification is an error or unestablished state:
       - OCR_EXTRACTION_FAILED
       - SYSTEM_ERROR
       - UNKNOWN_STATUS
       - INVALID_STRUCTURE
    3. Fails closed (raises ConfigurationError) if SVV_HMAC_SECRET_KEY is unconfigured or invalid.
    4. Never logs, prints, or exposes the secret key.
    5. Output is a 64-character lowercase hexadecimal string without a '0x' prefix.

    Privacy Disclosure:
    Because HMAC-SHA-256 is deterministic under a fixed secret key, identical plate numbers
    will produce identical identifiers across queries. This enables ledger lookup while
    preventing dictionary enumeration, but does NOT provide unlinkability across sessions.
    """
    # Rule 1: Check classification exclusions
    if classification is not None and classification.upper() in EXCLUDED_CLASSIFICATIONS:
        return None

    # Rule 2: Check plate normalization
    canonical_plate = canonicalize_plate_for_hashing(registration_number)
    if not canonical_plate:
        return None

    # Rule 3: Secure key acquisition from Phase 1 Settings (fails closed)
    if settings is None:
        settings = load_settings()
    key_bytes = settings.get_hmac_key_bytes()

    # Rule 4: Domain separation
    message_str = f"{DOMAIN_SEPARATOR_VEHICLE_ID}{canonical_plate}"

    # Rule 5: Deterministic HMAC-SHA-256 computation
    return compute_hmac_sha256(key_bytes, message_str)


def constant_time_compare(val1: str, val2: str) -> bool:
    """
    Compares two hexadecimal digest strings in constant time to prevent
    timing side-channel attacks.
    """
    if not isinstance(val1, str) or not isinstance(val2, str):
        return False
    return hmac.compare_digest(val1.lower(), val2.lower())

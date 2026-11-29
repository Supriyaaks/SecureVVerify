"""
Test suite for Phase 3, Step 1 — SHA-256 and HMAC-SHA-256 Implementation.
Tests standard test vectors, determinism, key sensitivity, error suppression, and security rules.
"""

import re
import pytest
from pydantic import SecretStr

from svv_person3.config import Settings, ConfigurationError
from svv_person3.crypto.hashing import (
    compute_sha256,
    compute_hmac_sha256,
    generate_protected_identifier,
    canonicalize_plate_for_hashing,
    constant_time_compare,
    HashingError,
    DOMAIN_SEPARATOR_VEHICLE_ID,
)


# Standard 32-byte (64 hex characters) test keys
TEST_HMAC_KEY_HEX_1 = "0123456789abcdef" * 4
TEST_HMAC_KEY_HEX_2 = "fedcba9876543210" * 4


# ==============================================================================
# 1. SHA-256 STANDARD TEST VECTORS (NIST FIPS 180-4)
# ==============================================================================

def test_sha256_nist_test_vectors():
    """Validates compute_sha256 against official NIST FIPS 180-4 test vectors."""
    # Vector 1: Empty string
    assert compute_sha256("") == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    assert compute_sha256(b"") == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

    # Vector 2: "abc"
    assert compute_sha256("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    assert compute_sha256(b"abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"

    # Vector 3: "The quick brown fox jumps over the lazy dog"
    fox_text = "The quick brown fox jumps over the lazy dog"
    expected_fox = "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592"
    assert compute_sha256(fox_text) == expected_fox
    assert compute_sha256(fox_text.encode("utf-8")) == expected_fox


def test_sha256_invalid_input_type():
    """Validates that non-string and non-bytes types raise TypeError."""
    with pytest.raises(TypeError) as exc:
        compute_sha256(12345)
    assert "data must be str or bytes" in str(exc.value)


# ==============================================================================
# 2. HMAC-SHA-256 STANDARD TEST VECTORS (RFC 4231)
# ==============================================================================

def test_hmac_sha256_rfc4231_test_vectors():
    """Validates compute_hmac_sha256 against RFC 4231 official test vectors."""
    # RFC 4231 Test Case 1:
    # Key: 20 bytes 0x0b
    # Data: "Hi There"
    key_tc1 = bytes([0x0b] * 20)
    data_tc1 = "Hi There"
    expected_tc1 = "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
    assert compute_hmac_sha256(key_tc1, data_tc1) == expected_tc1

    # RFC 4231 Test Case 2:
    # Key: "Jefe"
    # Data: "what do ya want for nothing?"
    key_tc2 = "Jefe"
    data_tc2 = "what do ya want for nothing?"
    expected_tc2 = "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
    assert compute_hmac_sha256(key_tc2, data_tc2) == expected_tc2


def test_hmac_sha256_empty_key_rejected():
    """Validates that an empty HMAC key raises HashingError."""
    with pytest.raises(HashingError) as exc:
        compute_hmac_sha256("", "valid message")
    assert "cannot be empty" in str(exc.value)

    with pytest.raises(HashingError):
        compute_hmac_sha256(b"", b"valid message")


def test_hmac_sha256_invalid_types():
    """Validates that non-string and non-bytes raise TypeError."""
    with pytest.raises(TypeError):
        compute_hmac_sha256(1234, "msg")

    with pytest.raises(TypeError):
        compute_hmac_sha256("key", 1234)


# ==============================================================================
# 3. OUTPUT LENGTH AND HEXADECIMAL FORMAT
# ==============================================================================

def test_digest_length_and_hex_format():
    """Validates that digests are exactly 64 lowercase hexadecimal characters."""
    sha = compute_sha256("KA01AB1234")
    hmac_val = compute_hmac_sha256(TEST_HMAC_KEY_HEX_1, "KA01AB1234")

    hex_pattern = re.compile(r"^[0-9a-f]{64}$")
    assert hex_pattern.match(sha) is not None
    assert hex_pattern.match(hmac_val) is not None
    assert len(sha) == 64
    assert len(hmac_val) == 64


# ==============================================================================
# 4. DETERMINISM AND KEY / MESSAGE SENSITIVITY
# ==============================================================================

def test_hmac_determinism():
    """Validates that identical key and message always produce the exact same digest."""
    digest1 = compute_hmac_sha256(TEST_HMAC_KEY_HEX_1, "KA01AB1234")
    digest2 = compute_hmac_sha256(TEST_HMAC_KEY_HEX_1, "KA01AB1234")
    assert digest1 == digest2


def test_hmac_key_sensitivity():
    """Validates that different keys produce completely different HMAC digests."""
    digest_key1 = compute_hmac_sha256(TEST_HMAC_KEY_HEX_1, "KA01AB1234")
    digest_key2 = compute_hmac_sha256(TEST_HMAC_KEY_HEX_2, "KA01AB1234")
    assert digest_key1 != digest_key2


def test_hmac_message_sensitivity():
    """Validates that different messages produce completely different HMAC digests."""
    digest_msg1 = compute_hmac_sha256(TEST_HMAC_KEY_HEX_1, "KA01AB1234")
    digest_msg2 = compute_hmac_sha256(TEST_HMAC_KEY_HEX_1, "KA01AB1235")
    assert digest_msg1 != digest_msg2


# ==============================================================================
# 5. PROTECTED VEHICLE IDENTIFIER GENERATION
# ==============================================================================

def test_protected_identifier_determinism():
    """Validates that generate_protected_identifier is deterministic for valid inputs."""
    settings = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_1))

    id1 = generate_protected_identifier("KA01AB1234", "VALID_VEHICLE", settings=settings)
    id2 = generate_protected_identifier("KA 01 AB 1234", "VALID_VEHICLE", settings=settings)
    id3 = generate_protected_identifier("ka-01-ab-1234", "VALID_VEHICLE", settings=settings)

    assert id1 is not None
    assert len(id1) == 64
    assert not id1.startswith("0x")  # No 0x prefix at this layer
    # Normalization ensures identical canonical plate yields identical identifier
    assert id1 == id2
    assert id1 == id3


def test_protected_identifier_key_sensitivity():
    """Validates that protected identifier changes when the secret key changes."""
    settings1 = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_1))
    settings2 = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_2))

    id1 = generate_protected_identifier("KA01AB1234", "VALID_VEHICLE", settings=settings1)
    id2 = generate_protected_identifier("KA01AB1234", "VALID_VEHICLE", settings=settings2)

    assert id1 is not None
    assert id2 is not None
    assert id1 != id2


def test_protected_identifier_uses_domain_separator():
    """Validates that protected identifier incorporates the domain separation prefix."""
    settings = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_1))
    key_bytes = settings.get_hmac_key_bytes()

    pid = generate_protected_identifier("KA01AB1234", "VALID_VEHICLE", settings=settings)
    expected_direct = compute_hmac_sha256(key_bytes, f"{DOMAIN_SEPARATOR_VEHICLE_ID}KA01AB1234")
    assert pid == expected_direct

    # Plain HMAC of plate without domain separation must NOT match
    plain_hmac = compute_hmac_sha256(key_bytes, "KA01AB1234")
    assert pid != plain_hmac


# ==============================================================================
# 6. SUPPRESSION OF IDENTIFIER FOR ERROR OUTCOMES & EMPTY INPUTS
# ==============================================================================

def test_empty_registration_number_returns_none():
    """Validates that empty, null, or whitespace-only plates do not receive identifiers."""
    settings = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_1))

    assert generate_protected_identifier("", "VALID_VEHICLE", settings=settings) is None
    assert generate_protected_identifier("   ", "VALID_VEHICLE", settings=settings) is None
    assert generate_protected_identifier(None, "VALID_VEHICLE", settings=settings) is None
    assert generate_protected_identifier("---", "VALID_VEHICLE", settings=settings) is None


def test_ocr_extraction_failure_returns_none():
    """Validates that OCR_EXTRACTION_FAILED does not receive a vehicle identifier."""
    settings = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_1))

    # Even if some noisy text is present, OCR_EXTRACTION_FAILED suppresses ID
    assert generate_protected_identifier("", "OCR_EXTRACTION_FAILED", settings=settings) is None
    assert generate_protected_identifier("KA01AB1234", "OCR_EXTRACTION_FAILED", settings=settings) is None


def test_system_error_and_unknown_status_return_none():
    """Validates that system errors and unknown outcomes do not receive vehicle identifiers."""
    settings = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_1))

    assert generate_protected_identifier("KA01AB1234", "SYSTEM_ERROR", settings=settings) is None
    assert generate_protected_identifier("KA01AB1234", "UNKNOWN_STATUS", settings=settings) is None
    assert generate_protected_identifier("KA01AB1234", "INVALID_STRUCTURE", settings=settings) is None


def test_substantive_decisions_receive_identifiers():
    """Validates that all legitimate vehicle classifications receive identifiers."""
    settings = Settings(HMAC_SECRET_KEY=SecretStr(TEST_HMAC_KEY_HEX_1))

    for classification in ["VALID_VEHICLE", "INVALID_REGISTRATION", "REVOKED_REGISTRATION", "UNREGISTERED_VEHICLE"]:
        pid = generate_protected_identifier("KA01AB1234", classification, settings=settings)
        assert pid is not None, f"Expected identifier for {classification}"
        assert len(pid) == 64


# ==============================================================================
# 7. SECURITY & FAIL-CLOSED BEHAVIOR
# ==============================================================================

def test_missing_or_invalid_secret_fails_closed(monkeypatch):
    """Validates that missing or unconfigured secrets fail closed with ConfigurationError."""
    # Ensure env var is unset
    monkeypatch.delenv("SVV_HMAC_SECRET_KEY", raising=False)
    unconfigured_settings = Settings()

    with pytest.raises(ConfigurationError):
        generate_protected_identifier("KA01AB1234", "VALID_VEHICLE", settings=unconfigured_settings)


def test_constant_time_comparison():
    """Validates constant-time string comparison using hmac.compare_digest."""
    hash_a = compute_sha256("test_string_1")
    hash_b = compute_sha256("test_string_1")
    hash_c = compute_sha256("test_string_2")

    assert constant_time_compare(hash_a, hash_b) is True
    assert constant_time_compare(hash_a, hash_c) is False
    assert constant_time_compare(hash_a, hash_a.upper()) is True  # Case insensitive hex comparison
    assert constant_time_compare(hash_a, "") is False
    assert constant_time_compare("", "") is True
    assert constant_time_compare(None, hash_a) is False


def test_secret_key_never_exposed_in_exceptions():
    """Validates that secret key values are never included in exception messages."""
    secret_value = "super_confidential_secret_key_123"
    try:
        # Invalid key length triggers ConfigurationError
        Settings(HMAC_SECRET_KEY=SecretStr(secret_value))
    except Exception as e:
        assert secret_value not in str(e)

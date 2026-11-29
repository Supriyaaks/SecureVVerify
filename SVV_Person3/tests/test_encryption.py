"""
SecureVVerify — Person 3: AES-256-GCM Encryption Test Suite.

Verifies:
1. AES-256-GCM encryption returns the expected structured EncryptedAuditPayload.
2. IV is exactly 12 bytes (24 lowercase hex characters).
3. Authentication tag is exactly 16 bytes (32 lowercase hex characters).
4. Ciphertext and tag are cleanly separated without duplication (no double-tagging).
5. Decryption reproduces the exact original plaintext.
6. Repeated encryption of the same plaintext generates fresh, unique IVs.
7. Empty plaintext (b"") is supported and handled consistently.
8. Arbitrary binary plaintext (null bytes, full 0x00-0xFF spectrum) is supported.
9. AAD (Additional Authenticated Data) round-trip succeeds.
10. Wrong, mismatched, or omitted AAD causes authentication failure.
11. Tampered / modified ciphertext is rejected with PayloadAuthenticationError.
12. Tampered / modified authentication tag is rejected with PayloadAuthenticationError.
13. Tampered / modified IV is rejected with PayloadAuthenticationError.
14. Decryption with an incorrect AES key is rejected with PayloadAuthenticationError.
15. Missing AES key fails closed with MissingEncryptionKeyError.
16. Invalid AES key length (not 256-bit / 32-byte) fails closed with InvalidKeyLengthError.
17. Malformed payload structures and JSON are rejected.
18. Invalid hex encodings in ciphertext, IV, or tag are rejected.
19. Secret keys and plaintext are never leaked in __repr__ or error messages.
20. Session nonces (16 bytes) are never used as AES IVs (12 bytes).
21. JSON string input to decrypt_audit_payload round-trips cleanly.
"""

import binascii
import json
import pytest
from pydantic import SecretStr

from svv_person3.config import Settings
from svv_person3.crypto.encryption import (
    encrypt_audit_payload,
    decrypt_audit_payload,
    EncryptedAuditPayload,
    EncryptionError,
    MissingEncryptionKeyError,
    InvalidKeyLengthError,
    InvalidPlaintextError,
    InvalidIVError,
    InvalidTagError,
    InvalidCiphertextError,
    MalformedEncryptedPayloadError,
    PayloadAuthenticationError,
    ALGORITHM_IDENTIFIER,
)


# ==============================================================================
# TEST FIXTURES
# ==============================================================================

# Deterministic test keys for testing only (never used in production)
TEST_AES_KEY_BYTES = b"01234567890123456789012345678901"  # Exactly 32 bytes (256 bits)
TEST_AES_KEY_HEX = TEST_AES_KEY_BYTES.hex()

WRONG_AES_KEY_BYTES = b"99999999999999999999999999999999"  # Alternate 32 bytes


@pytest.fixture
def test_settings() -> Settings:
    """Provides a Settings instance configured with a valid 32-byte test AES key."""
    return Settings(
        HMAC_SECRET_KEY=SecretStr("0123456789012345678901234567890123456789012345678901234567890123"),
        AUDIT_AES_KEY=SecretStr(TEST_AES_KEY_HEX),
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH="./data/test_nonces.db",
    )


@pytest.fixture
def empty_settings() -> Settings:
    """Provides a Settings instance where AUDIT_AES_KEY is unconfigured."""
    return Settings(
        HMAC_SECRET_KEY=SecretStr("0123456789012345678901234567890123456789012345678901234567890123"),
        AUDIT_AES_KEY=None,
        NONCE_TTL_SECONDS=300,
        NONCE_DB_PATH="./data/test_nonces.db",
    )


# ==============================================================================
# TESTS: ENCRYPTION STRUCTURE & PROPERTIES
# ==============================================================================

def test_encryption_returns_expected_structure(test_settings: Settings):
    """
    encrypt_audit_payload returns EncryptedAuditPayload with AES-256-GCM algorithm,
    hex-encoded IV, ciphertext, and tag.
    """
    plaintext = "Sensitive audit record for registration KA01AB1234"
    payload = encrypt_audit_payload(plaintext, settings=test_settings)

    assert isinstance(payload, EncryptedAuditPayload)
    assert payload.algorithm == ALGORITHM_IDENTIFIER
    assert isinstance(payload.iv, str)
    assert isinstance(payload.ciphertext, str)
    assert isinstance(payload.tag, str)
    assert payload.aad_present is False


def test_iv_is_exactly_12_bytes(test_settings: Settings):
    """
    IV must be exactly 96 bits (12 bytes = 24 lowercase hex characters).
    """
    payload = encrypt_audit_payload("Sample text", settings=test_settings)

    assert len(payload.iv) == 24
    iv_bytes = bytes.fromhex(payload.iv)
    assert len(iv_bytes) == 12
    assert payload.iv == payload.iv.lower()


def test_authentication_tag_is_exactly_16_bytes(test_settings: Settings):
    """
    Authentication tag must be exactly 128 bits (16 bytes = 32 lowercase hex characters).
    """
    payload = encrypt_audit_payload("Sample text", settings=test_settings)

    assert len(payload.tag) == 32
    tag_bytes = bytes.fromhex(payload.tag)
    assert len(tag_bytes) == 16
    assert payload.tag == payload.tag.lower()


def test_ciphertext_and_tag_cleanly_separated_without_duplication(test_settings: Settings):
    """
    AESGCM.encrypt() returns ciphertext + tag appended.
    EncryptedAuditPayload must cleanly separate them:
    - len(ciphertext) == len(plaintext)
    - len(tag) == 16 bytes
    Tag must NOT be included inside the ciphertext field.
    """
    plaintext = b"Test message of known length 32!"
    assert len(plaintext) == 32

    payload = encrypt_audit_payload(plaintext, settings=test_settings)
    ciphertext_bytes = bytes.fromhex(payload.ciphertext)
    tag_bytes = bytes.fromhex(payload.tag)

    assert len(ciphertext_bytes) == 32
    assert len(tag_bytes) == 16
    # Ciphertext must NOT contain tag at its tail
    assert not payload.ciphertext.endswith(payload.tag)


def test_encryption_decryption_roundtrip(test_settings: Settings):
    """
    Decryption of an encrypted payload reproduces the exact original plaintext bytes.
    """
    plaintext = "Registration: MH02CD5678 | Classification: VALID_VEHICLE | Salt: a1b2c3d4"
    payload = encrypt_audit_payload(plaintext, settings=test_settings)

    decrypted_bytes = decrypt_audit_payload(payload, settings=test_settings)
    assert decrypted_bytes.decode("utf-8") == plaintext


def test_different_encryption_calls_use_unique_ivs(test_settings: Settings):
    """
    Encrypting identical plaintext repeatedly must generate unique IVs every time,
    yielding distinct ciphertexts and tags (probabilistic encryption).
    """
    plaintext = "Identical message for semantic security test"
    payload1 = encrypt_audit_payload(plaintext, settings=test_settings)
    payload2 = encrypt_audit_payload(plaintext, settings=test_settings)

    assert payload1.iv != payload2.iv
    assert payload1.ciphertext != payload2.ciphertext
    assert payload1.tag != payload2.tag

    # Both decrypt to the same plaintext
    assert decrypt_audit_payload(payload1, settings=test_settings).decode("utf-8") == plaintext
    assert decrypt_audit_payload(payload2, settings=test_settings).decode("utf-8") == plaintext


def test_empty_plaintext_handled_consistently(test_settings: Settings):
    """
    Encrypting empty bytes b"" or empty string "" produces an empty ciphertext (0 bytes),
    a valid 12-byte IV, and a valid 16-byte tag. Decryption yields b"".
    """
    payload_bytes = encrypt_audit_payload(b"", settings=test_settings)
    assert payload_bytes.ciphertext == ""
    assert len(payload_bytes.iv) == 24
    assert len(payload_bytes.tag) == 32

    decrypted_bytes = decrypt_audit_payload(payload_bytes, settings=test_settings)
    assert decrypted_bytes == b""

    payload_str = encrypt_audit_payload("", settings=test_settings)
    assert payload_str.ciphertext == ""
    decrypted_str = decrypt_audit_payload(payload_str, settings=test_settings)
    assert decrypted_str == b""


def test_binary_plaintext_supported(test_settings: Settings):
    """
    Arbitrary binary plaintext containing null bytes and the full 0x00-0xFF range
    is encrypted and decrypted without corruption.
    """
    binary_data = bytes(range(256)) + b"\x00\x00\xff\xfe\x00\x01"
    payload = encrypt_audit_payload(binary_data, settings=test_settings)

    decrypted = decrypt_audit_payload(payload, settings=test_settings)
    assert decrypted == binary_data


# ==============================================================================
# TESTS: ADDITIONAL AUTHENTICATED DATA (AAD)
# ==============================================================================

def test_aad_roundtrip_success(test_settings: Settings):
    """
    Supplying matching AAD during both encryption and decryption succeeds.
    """
    plaintext = "Audit data bound to correlation ID"
    aad = "correlation-id: 550e8400-e29b-41d4-a716-446655440000"

    payload = encrypt_audit_payload(plaintext, aad=aad, settings=test_settings)
    assert payload.aad_present is True

    decrypted = decrypt_audit_payload(payload, aad=aad, settings=test_settings)
    assert decrypted.decode("utf-8") == plaintext


def test_wrong_aad_rejected_with_authentication_error(test_settings: Settings):
    """
    If AAD was provided at encryption, providing mismatched AAD or omitting AAD
    at decryption must raise PayloadAuthenticationError.
    """
    plaintext = "Data bound to specific session context"
    good_aad = "session-123"
    bad_aad = "session-999"

    payload = encrypt_audit_payload(plaintext, aad=good_aad, settings=test_settings)

    # Decrypt with wrong AAD
    with pytest.raises(PayloadAuthenticationError) as exc_info:
        decrypt_audit_payload(payload, aad=bad_aad, settings=test_settings)
    assert "authentication failed" in str(exc_info.value).lower()

    # Decrypt with missing AAD (None)
    with pytest.raises(PayloadAuthenticationError):
        decrypt_audit_payload(payload, aad=None, settings=test_settings)


def test_unexpected_aad_rejected_when_encrypted_without_aad(test_settings: Settings):
    """
    If payload was encrypted without AAD, supplying AAD during decryption must fail.
    """
    payload = encrypt_audit_payload("Plaintext without AAD", aad=None, settings=test_settings)
    assert payload.aad_present is False

    with pytest.raises(PayloadAuthenticationError):
        decrypt_audit_payload(payload, aad="unexpected-aad", settings=test_settings)


# ==============================================================================
# TESTS: INTEGRITY & TAMPER DETECTION
# ==============================================================================

def test_modified_ciphertext_rejected(test_settings: Settings):
    """
    Altering any byte in the ciphertext must cause authentication failure.
    """
    plaintext = "Protected vehicle registration audit payload"
    payload = encrypt_audit_payload(plaintext, settings=test_settings)

    # Flip the first hex character
    tampered_ct = ("0" if payload.ciphertext[0] != "0" else "1") + payload.ciphertext[1:]
    tampered_dict = payload.to_dict()
    tampered_dict["ciphertext"] = tampered_ct

    with pytest.raises(PayloadAuthenticationError) as exc_info:
        decrypt_audit_payload(tampered_dict, settings=test_settings)
    assert "authentication failed" in str(exc_info.value).lower()


def test_modified_authentication_tag_rejected(test_settings: Settings):
    """
    Altering any byte in the authentication tag must cause authentication failure.
    """
    plaintext = "Integrity check test"
    payload = encrypt_audit_payload(plaintext, settings=test_settings)

    # Flip the last character of the tag
    tampered_tag = payload.tag[:-1] + ("0" if payload.tag[-1] != "0" else "1")
    tampered_dict = payload.to_dict()
    tampered_dict["tag"] = tampered_tag

    with pytest.raises(PayloadAuthenticationError) as exc_info:
        decrypt_audit_payload(tampered_dict, settings=test_settings)
    assert "authentication failed" in str(exc_info.value).lower()


def test_modified_iv_rejected(test_settings: Settings):
    """
    Altering any byte in the IV must cause authentication failure.
    """
    plaintext = "IV integrity test"
    payload = encrypt_audit_payload(plaintext, settings=test_settings)

    # Flip the first character of the IV
    tampered_iv = ("0" if payload.iv[0] != "0" else "1") + payload.iv[1:]
    tampered_dict = payload.to_dict()
    tampered_dict["iv"] = tampered_iv

    with pytest.raises(PayloadAuthenticationError):
        decrypt_audit_payload(tampered_dict, settings=test_settings)


def test_wrong_aes_key_rejected(test_settings: Settings):
    """
    Attempting to decrypt with a different 256-bit key must fail authentication.
    """
    plaintext = "Encrypted under Key A"
    payload = encrypt_audit_payload(plaintext, key=TEST_AES_KEY_BYTES)

    with pytest.raises(PayloadAuthenticationError):
        decrypt_audit_payload(payload, key=WRONG_AES_KEY_BYTES)


# ==============================================================================
# TESTS: KEY VALIDATION & FAIL-CLOSED BEHAVIOR
# ==============================================================================

def test_missing_aes_key_fails_closed(empty_settings: Settings):
    """
    If no AES key is configured or passed, encrypt and decrypt must raise MissingEncryptionKeyError.
    """
    with pytest.raises(MissingEncryptionKeyError) as exc_info:
        encrypt_audit_payload("Test", settings=empty_settings)
    assert "missing or unconfigured" in str(exc_info.value).lower()

    # Decrypt fails closed similarly
    valid_payload = EncryptedAuditPayload(
        ciphertext="abcd",
        iv="0" * 24,
        tag="0" * 32,
        algorithm=ALGORITHM_IDENTIFIER,
    )
    with pytest.raises(MissingEncryptionKeyError):
        decrypt_audit_payload(valid_payload, settings=empty_settings)


def test_invalid_key_length_rejected():
    """
    Supplying an AES key that is not exactly 32 bytes (256 bits) must raise InvalidKeyLengthError.
    """
    # 16 bytes (AES-128 key)
    with pytest.raises(InvalidKeyLengthError, match="32 bytes"):
        encrypt_audit_payload("Test", key=b"0123456789012345")

    # 31 bytes
    with pytest.raises(InvalidKeyLengthError, match="32 bytes"):
        encrypt_audit_payload("Test", key=b"0" * 31)

    # 33 bytes
    with pytest.raises(InvalidKeyLengthError, match="32 bytes"):
        encrypt_audit_payload("Test", key=b"0" * 33)

    # Empty string key
    with pytest.raises(MissingEncryptionKeyError):
        encrypt_audit_payload("Test", key="")


def test_invalid_plaintext_rejected(test_settings: Settings):
    """
    Non-string, non-bytes plaintext (such as None, int, dict) must raise InvalidPlaintextError.
    """
    with pytest.raises(InvalidPlaintextError):
        encrypt_audit_payload(None, settings=test_settings)  # type: ignore

    with pytest.raises(InvalidPlaintextError):
        encrypt_audit_payload(12345, settings=test_settings)  # type: ignore

    with pytest.raises(InvalidPlaintextError):
        encrypt_audit_payload({"data": "value"}, settings=test_settings)  # type: ignore


# ==============================================================================
# TESTS: MALFORMED PAYLOAD & ENCODING
# ==============================================================================

def test_malformed_payload_structure_rejected(test_settings: Settings):
    """
    Payloads missing required fields, containing wrong algorithms, or wrong types are rejected.
    """
    # Missing IV
    with pytest.raises(InvalidIVError):
        decrypt_audit_payload({"ciphertext": "abcd", "tag": "0" * 32}, settings=test_settings)

    # Missing tag
    with pytest.raises(InvalidTagError):
        decrypt_audit_payload({"ciphertext": "abcd", "iv": "0" * 24}, settings=test_settings)

    # Missing ciphertext
    with pytest.raises(InvalidCiphertextError):
        decrypt_audit_payload({"iv": "0" * 24, "tag": "0" * 32}, settings=test_settings)

    # Unsupported algorithm
    with pytest.raises(MalformedEncryptedPayloadError, match="Unsupported algorithm"):
        decrypt_audit_payload({
            "algorithm": "DES-EDE3-CBC",
            "iv": "0" * 24,
            "ciphertext": "abcd",
            "tag": "0" * 32,
        }, settings=test_settings)

    # Non-dictionary, non-JSON string
    with pytest.raises(MalformedEncryptedPayloadError):
        decrypt_audit_payload(12345, settings=test_settings)  # type: ignore

    # Invalid JSON string
    with pytest.raises(MalformedEncryptedPayloadError, match="JSON"):
        decrypt_audit_payload("not-valid-json", settings=test_settings)


def test_invalid_encoding_rejected(test_settings: Settings):
    """
    Non-hex characters in IV, tag, or ciphertext, or odd hex length in ciphertext, must be rejected.
    """
    valid_iv = "0" * 24
    valid_tag = "0" * 32

    # Non-hex character in IV
    with pytest.raises(InvalidIVError, match="hexadecimal"):
        decrypt_audit_payload({
            "iv": "0" * 23 + "z",
            "tag": valid_tag,
            "ciphertext": "00",
        }, settings=test_settings)

    # Non-hex character in tag
    with pytest.raises(InvalidTagError, match="hexadecimal"):
        decrypt_audit_payload({
            "iv": valid_iv,
            "tag": "0" * 31 + "g",
            "ciphertext": "00",
        }, settings=test_settings)

    # Odd length ciphertext
    with pytest.raises(InvalidCiphertextError, match="even"):
        decrypt_audit_payload({
            "iv": valid_iv,
            "tag": valid_tag,
            "ciphertext": "abc",  # 3 chars (odd)
        }, settings=test_settings)

    # Non-hex character in ciphertext
    with pytest.raises(InvalidCiphertextError, match="hexadecimal"):
        decrypt_audit_payload({
            "iv": valid_iv,
            "tag": valid_tag,
            "ciphertext": "xyzw",
        }, settings=test_settings)


def test_iv_length_strictly_enforced(test_settings: Settings):
    """
    IVs that are not exactly 12 bytes (24 hex characters) are rejected.
    """
    valid_tag = "0" * 32

    # 16-byte IV (32 hex characters) — e.g. session nonce accidentally passed as IV
    with pytest.raises(InvalidIVError, match="12 bytes"):
        decrypt_audit_payload({
            "iv": "0" * 32,
            "tag": valid_tag,
            "ciphertext": "00",
        }, settings=test_settings)

    # 8-byte IV (16 hex characters)
    with pytest.raises(InvalidIVError, match="12 bytes"):
        decrypt_audit_payload({
            "iv": "0" * 16,
            "tag": valid_tag,
            "ciphertext": "00",
        }, settings=test_settings)


def test_tag_length_strictly_enforced(test_settings: Settings):
    """
    Tags that are not exactly 16 bytes (32 hex characters) are rejected.
    """
    valid_iv = "0" * 24

    # 8-byte tag (16 hex characters)
    with pytest.raises(InvalidTagError, match="16 bytes"):
        decrypt_audit_payload({
            "iv": valid_iv,
            "tag": "0" * 16,
            "ciphertext": "00",
        }, settings=test_settings)

    # 32-byte tag (64 hex characters)
    with pytest.raises(InvalidTagError, match="16 bytes"):
        decrypt_audit_payload({
            "iv": valid_iv,
            "tag": "0" * 64,
            "ciphertext": "00",
        }, settings=test_settings)


# ==============================================================================
# TESTS: PRIVACY & LEAK PREVENTION
# ==============================================================================

def test_secrets_and_plaintext_not_leaked_in_repr_or_errors(test_settings: Settings):
    """
    EncryptedAuditPayload.__repr__ masks ciphertext and tag.
    Exceptions raised on decryption or validation never expose raw keys or plaintext.
    """
    secret_text = "SECRET_PLAINTEXT_DO_NOT_LEAK"
    payload = encrypt_audit_payload(secret_text, settings=test_settings)

    repr_str = repr(payload)
    assert secret_text not in repr_str
    assert TEST_AES_KEY_HEX not in repr_str

    # Masking verified
    assert "..." in repr_str or "[REDACTED]" in repr_str

    # In exception messages
    tampered_dict = payload.to_dict()
    tampered_dict["ciphertext"] = "00" * len(bytes.fromhex(payload.ciphertext))
    try:
        decrypt_audit_payload(tampered_dict, settings=test_settings)
    except PayloadAuthenticationError as e:
        err_msg = str(e)
        assert secret_text not in err_msg
        assert TEST_AES_KEY_HEX not in err_msg


# ==============================================================================
# TESTS: JSON SERIALIZATION ROUNDTRIP
# ==============================================================================

def test_json_serialization_roundtrip(test_settings: Settings):
    """
    Payload serialized via to_json() or to_dict() can be passed directly
    as a JSON string to decrypt_audit_payload and decrypts correctly.
    """
    plaintext = "JSON serialization audit test"
    payload = encrypt_audit_payload(plaintext, aad="test-aad", settings=test_settings)

    json_str = payload.to_json()
    assert isinstance(json_str, str)

    decrypted = decrypt_audit_payload(json_str, aad="test-aad", settings=test_settings)
    assert decrypted.decode("utf-8") == plaintext

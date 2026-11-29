"""
SecureVVerify — Person 3: AES-256-GCM Authenticated Encryption for Audit Payloads.

Phase 3, Step 4:
- Authenticated symmetric encryption using AES-256-GCM (NIST SP 800-38D).
- 256-bit key loaded from SVV_AUDIT_AES_KEY via Phase 1 Settings (fails closed).
- Fresh, independent 96-bit (12-byte) IV generated per encryption (secrets.token_bytes).
- 128-bit (16-byte) authentication tag validated on decryption.
- Never reuses an IV with the same key.
- Never uses session nonces as AES IVs.
- Optional Additional Authenticated Data (AAD) for binding contextual metadata.
- Tag and ciphertext cleanly separated during serialization to prevent duplicate tags.
- Rejects tampered ciphertext, tags, IVs, keys, or AAD with PayloadAuthenticationError.
- Never leaks secret keys or plaintext in exceptions, logs, or string representations.
"""

import binascii
import json
import logging
import secrets
from dataclasses import dataclass
from typing import Optional, Union, Dict, Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag

from svv_person3.config import Settings, ConfigurationError, load_settings


logger = logging.getLogger("svv_person3.crypto.encryption")

ALGORITHM_IDENTIFIER = "AES-256-GCM"
KEY_SIZE_BYTES = 32     # 256 bits
IV_SIZE_BYTES = 12      # 96 bits (NIST SP 800-38D recommendation for GCM)
TAG_SIZE_BYTES = 16     # 128 bits


# ==============================================================================
# EXCEPTIONS
# ==============================================================================

class EncryptionError(Exception):
    """Base exception for all audit payload encryption and decryption errors."""
    pass


class MissingEncryptionKeyError(EncryptionError):
    """Raised when the AES-256 key is missing or unconfigured."""
    pass


class InvalidKeyLengthError(EncryptionError):
    """Raised when the supplied AES key is not exactly 256 bits (32 bytes)."""
    pass


class InvalidPlaintextError(EncryptionError):
    """Raised when plaintext input is invalid or missing."""
    pass


class InvalidIVError(EncryptionError):
    """Raised when the initialization vector is missing, malformed, or of invalid length."""
    pass


class InvalidTagError(EncryptionError):
    """Raised when the authentication tag is missing, malformed, or of invalid length."""
    pass


class InvalidCiphertextError(EncryptionError):
    """Raised when the ciphertext is missing, malformed, or contains invalid encoding."""
    pass


class MalformedEncryptedPayloadError(EncryptionError):
    """Raised when the encrypted payload data structure is malformed or invalid."""
    pass


class PayloadAuthenticationError(EncryptionError):
    """
    Raised when AES-256-GCM authentication fails.
    Indicates tampering with ciphertext, authentication tag, IV, AAD, or wrong key.
    """
    pass


class AuditDecryptionError(PayloadAuthenticationError):
    """Domain-specific alias for audit payload authentication/decryption failure."""
    pass


# ==============================================================================
# DATA MODELS
# ==============================================================================

@dataclass(frozen=True)
class EncryptedAuditPayload:
    """
    Immutable structured container for AES-256-GCM encrypted audit payloads.
    Separates ciphertext, IV, and 128-bit authentication tag.
    Masks ciphertext and tag in __repr__ to prevent log leakage.
    """
    ciphertext: str       # Lowercase hex string of ciphertext
    iv: str               # Lowercase hex string (24 chars = 12 bytes / 96 bits)
    tag: str              # Lowercase hex string (32 chars = 16 bytes / 128 bits)
    algorithm: str = ALGORITHM_IDENTIFIER
    aad_present: bool = False

    def to_dict(self) -> Dict[str, Any]:
        """Serializes the encrypted payload to a dictionary."""
        return {
            "algorithm": self.algorithm,
            "iv": self.iv,
            "ciphertext": self.ciphertext,
            "tag": self.tag,
            "aad_present": self.aad_present,
        }

    def to_json(self) -> str:
        """Serializes the encrypted payload to a JSON string."""
        return json.dumps(self.to_dict())

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "EncryptedAuditPayload":
        """Instantiates EncryptedAuditPayload from a dictionary with strict validation."""
        if not isinstance(data, dict):
            raise MalformedEncryptedPayloadError(
                f"Expected dictionary payload, received {type(data).__name__}."
            )

        algorithm = data.get("algorithm", ALGORITHM_IDENTIFIER)
        if algorithm != ALGORITHM_IDENTIFIER:
            raise MalformedEncryptedPayloadError(
                f"Unsupported algorithm '{algorithm}'. Only '{ALGORITHM_IDENTIFIER}' is supported."
            )

        if "iv" not in data or data["iv"] is None:
            raise InvalidIVError("Missing required field 'iv' in encrypted payload.")
        if "tag" not in data or data["tag"] is None:
            raise InvalidTagError("Missing required field 'tag' in encrypted payload.")
        if "ciphertext" not in data or data["ciphertext"] is None:
            raise InvalidCiphertextError("Missing required field 'ciphertext' in encrypted payload.")

        return cls(
            ciphertext=str(data["ciphertext"]).strip(),
            iv=str(data["iv"]).strip(),
            tag=str(data["tag"]).strip(),
            algorithm=str(algorithm),
            aad_present=bool(data.get("aad_present", False)),
        )

    def __repr__(self) -> str:
        # Mask ciphertext and tag to prevent accidental exposure in application logs
        if self.ciphertext:
            ct_masked = f"{self.ciphertext[:4]}...{self.ciphertext[-4:]}" if len(self.ciphertext) >= 8 else "[REDACTED]"
        else:
            ct_masked = "[EMPTY]"

        tag_masked = f"{self.tag[:4]}...{self.tag[-4:]}" if len(self.tag) >= 8 else "[REDACTED]"

        return (
            f"EncryptedAuditPayload(algorithm='{self.algorithm}', "
            f"iv='{self.iv}', "
            f"ciphertext='{ct_masked}', "
            f"tag='{tag_masked}', "
            f"aad_present={self.aad_present})"
        )


# ==============================================================================
# KEY RESOLUTION & ENCODING HELPERS
# ==============================================================================

def _resolve_aes_key(
    key: Optional[Union[bytes, str]] = None,
    settings: Optional[Settings] = None,
) -> bytes:
    """
    Resolves and validates the 256-bit (32-byte) AES key.
    Fails closed if the key is missing, empty, or not exactly 32 bytes.
    Never exposes key bytes in error messages.
    """
    if key is not None:
        if isinstance(key, str):
            clean_str = key.strip()
            if not clean_str:
                raise MissingEncryptionKeyError("AES key cannot be empty.")
            # If formatted as 64 hex characters
            if len(clean_str) == 64 and all(c in "0123456789abcdefABCDEF" for c in clean_str):
                try:
                    raw_bytes = binascii.unhexlify(clean_str)
                except Exception:
                    raw_bytes = clean_str.encode("utf-8")
            else:
                raw_bytes = clean_str.encode("utf-8")
        elif isinstance(key, (bytes, bytearray)):
            raw_bytes = bytes(key)
        else:
            raise InvalidKeyLengthError(
                f"AES key must be bytes or string, received {type(key).__name__}."
            )

        if len(raw_bytes) != KEY_SIZE_BYTES:
            raise InvalidKeyLengthError(
                f"AES-256 key must be exactly {KEY_SIZE_BYTES} bytes (256 bits), received {len(raw_bytes)} bytes."
            )
        return raw_bytes

    # Fallback to application settings
    if settings is None:
        settings = load_settings()

    try:
        return settings.get_aes_key_bytes()
    except ConfigurationError as e:
        err_msg = str(e).lower()
        if "not configured" in err_msg or "cannot be empty" in err_msg:
            raise MissingEncryptionKeyError(
                "SVV_AUDIT_AES_KEY is missing or unconfigured in settings."
            ) from e
        raise InvalidKeyLengthError(
            f"Invalid AES key configuration: {str(e)}"
        ) from e


def _normalize_aad(aad: Optional[Union[bytes, str]]) -> Optional[bytes]:
    """
    Normalizes Additional Authenticated Data (AAD) to bytes.
    AAD is authenticated by AES-GCM but not encrypted.
    """
    if aad is None:
        return None
    if isinstance(aad, str):
        return aad.encode("utf-8")
    if isinstance(aad, (bytes, bytearray)):
        return bytes(aad)
    raise MalformedEncryptedPayloadError(
        f"AAD must be bytes or str, received {type(aad).__name__}."
    )


# ==============================================================================
# ENCRYPTION & DECRYPTION INTERFACES
# ==============================================================================

def encrypt_audit_payload(
    plaintext: Union[bytes, str],
    aad: Optional[Union[bytes, str]] = None,
    key: Optional[Union[bytes, str]] = None,
    settings: Optional[Settings] = None,
) -> EncryptedAuditPayload:
    """
    Encrypts sensitive audit payloads using AES-256-GCM.

    Security properties:
    1. 256-bit AES key loaded securely from configuration or caller parameter.
    2. Fresh, cryptographically secure 96-bit (12-byte) IV generated per encryption.
    3. IV is NEVER reused with the same key.
    4. Authenticated encryption produces a 128-bit (16-byte) authentication tag.
    5. Ciphertext and tag are split cleanly to avoid double serialization.
    6. Optional AAD cryptographically binds contextual metadata to the ciphertext.
    7. Fails closed on missing or invalid key, bad plaintext, or cryptographic errors.

    Args:
        plaintext: Raw bytes or UTF-8 string to encrypt (empty bytes b"" is valid).
        aad: Optional Additional Authenticated Data (authenticated but not encrypted).
        key: Optional 32-byte key override for isolated testing.
        settings: Optional Settings instance for configuration.

    Returns:
        EncryptedAuditPayload containing lowercase hex IV, ciphertext, and tag.
    """
    # Validate plaintext input
    if plaintext is None:
        raise InvalidPlaintextError("Plaintext cannot be None.")

    if isinstance(plaintext, str):
        plaintext_bytes = plaintext.encode("utf-8")
    elif isinstance(plaintext, (bytes, bytearray)):
        plaintext_bytes = bytes(plaintext)
    else:
        raise InvalidPlaintextError(
            f"Plaintext must be bytes or str, received {type(plaintext).__name__}."
        )

    # Resolve AES key (fails closed)
    aes_key = _resolve_aes_key(key=key, settings=settings)

    # Normalize AAD
    aad_bytes = _normalize_aad(aad)

    # Generate fresh 96-bit IV (12 bytes)
    # NIST SP 800-38D recommends 96-bit IVs for AES-GCM for efficiency and security
    iv_bytes = secrets.token_bytes(IV_SIZE_BYTES)

    try:
        aesgcm = AESGCM(aes_key)
        # In cryptography.hazmat, AESGCM.encrypt(nonce, data, associated_data) returns:
        # ciphertext + 16-byte authentication tag appended.
        ciphertext_and_tag = aesgcm.encrypt(iv_bytes, plaintext_bytes, aad_bytes)

        # Cleanly split ciphertext from tag (tag is exactly the last 16 bytes)
        tag_bytes = ciphertext_and_tag[-TAG_SIZE_BYTES:]
        ciphertext_bytes = ciphertext_and_tag[:-TAG_SIZE_BYTES]

        return EncryptedAuditPayload(
            ciphertext=ciphertext_bytes.hex().lower(),
            iv=iv_bytes.hex().lower(),
            tag=tag_bytes.hex().lower(),
            algorithm=ALGORITHM_IDENTIFIER,
            aad_present=aad_bytes is not None and len(aad_bytes) > 0,
        )
    except Exception as e:
        if isinstance(e, EncryptionError):
            raise
        raise EncryptionError(f"Encryption failed due to cryptographic error: {str(e)}") from e


def decrypt_audit_payload(
    encrypted_payload: Union[EncryptedAuditPayload, Dict[str, Any], str],
    aad: Optional[Union[bytes, str]] = None,
    key: Optional[Union[bytes, str]] = None,
    settings: Optional[Settings] = None,
) -> bytes:
    """
    Authenticates and decrypts an AES-256-GCM encrypted audit payload.

    Security properties:
    1. Validates payload structure, IV length (12 bytes), and tag length (16 bytes).
    2. Reconstructs AESGCM input (ciphertext + tag).
    3. Recomputes and verifies the 128-bit authentication tag.
    4. Verifies Additional Authenticated Data (AAD) matches what was supplied at encryption.
    5. Returns original plaintext bytes ONLY after tag authentication succeeds.
    6. If authentication fails, raises PayloadAuthenticationError immediately.
    7. Never returns partial or unauthenticated plaintext.

    Args:
        encrypted_payload: EncryptedAuditPayload instance, dictionary, or JSON string.
        aad: Optional Additional Authenticated Data required if used during encryption.
        key: Optional 32-byte key override for isolated testing.
        settings: Optional Settings instance for configuration.

    Returns:
        Original decrypted plaintext bytes.

    Raises:
        PayloadAuthenticationError: If ciphertext, tag, IV, AAD, or key is modified.
        MalformedEncryptedPayloadError: If payload schema or JSON is malformed.
        InvalidIVError: If IV is missing or invalid length.
        InvalidTagError: If tag is missing or invalid length.
        InvalidCiphertextError: If ciphertext encoding is invalid.
    """
    # Parse payload structure
    payload_obj: EncryptedAuditPayload
    if isinstance(encrypted_payload, EncryptedAuditPayload):
        payload_obj = encrypted_payload
    elif isinstance(encrypted_payload, dict):
        payload_obj = EncryptedAuditPayload.from_dict(encrypted_payload)
    elif isinstance(encrypted_payload, str):
        try:
            parsed_json = json.loads(encrypted_payload)
            payload_obj = EncryptedAuditPayload.from_dict(parsed_json)
        except json.JSONDecodeError as e:
            raise MalformedEncryptedPayloadError(
                f"Failed to parse encrypted payload JSON: {str(e)}"
            ) from e
    else:
        raise MalformedEncryptedPayloadError(
            f"Unsupported payload type {type(encrypted_payload).__name__}. "
            f"Expected EncryptedAuditPayload, dict, or JSON str."
        )

    # Validate algorithm
    if payload_obj.algorithm != ALGORITHM_IDENTIFIER:
        raise MalformedEncryptedPayloadError(
            f"Unsupported algorithm '{payload_obj.algorithm}'. Only '{ALGORITHM_IDENTIFIER}' is supported."
        )

    # Validate and decode IV (must be 12 bytes / 24 hex characters)
    iv_hex = payload_obj.iv.strip()
    if len(iv_hex) != IV_SIZE_BYTES * 2:
        raise InvalidIVError(
            f"IV must be exactly {IV_SIZE_BYTES} bytes ({IV_SIZE_BYTES * 2} hex characters), "
            f"received length {len(iv_hex)}."
        )
    try:
        iv_bytes = binascii.unhexlify(iv_hex)
    except Exception as e:
        raise InvalidIVError("IV contains invalid hexadecimal characters.") from e

    # Validate and decode Tag (must be 16 bytes / 32 hex characters)
    tag_hex = payload_obj.tag.strip()
    if len(tag_hex) != TAG_SIZE_BYTES * 2:
        raise InvalidTagError(
            f"Authentication tag must be exactly {TAG_SIZE_BYTES} bytes ({TAG_SIZE_BYTES * 2} hex characters), "
            f"received length {len(tag_hex)}."
        )
    try:
        tag_bytes = binascii.unhexlify(tag_hex)
    except Exception as e:
        raise InvalidTagError("Authentication tag contains invalid hexadecimal characters.") from e

    # Validate and decode Ciphertext (even hex length)
    ct_hex = payload_obj.ciphertext.strip()
    if len(ct_hex) % 2 != 0:
        raise InvalidCiphertextError(
            f"Ciphertext hex length must be even, received length {len(ct_hex)}."
        )
    try:
        ciphertext_bytes = binascii.unhexlify(ct_hex) if ct_hex else b""
    except Exception as e:
        raise InvalidCiphertextError("Ciphertext contains invalid hexadecimal characters.") from e

    # Resolve AES key (fails closed)
    aes_key = _resolve_aes_key(key=key, settings=settings)

    # Normalize AAD
    aad_bytes = _normalize_aad(aad)

    # Reconstruct AESGCM input: ciphertext + 16-byte tag
    reconstructed_input = ciphertext_bytes + tag_bytes

    try:
        aesgcm = AESGCM(aes_key)
        plaintext_bytes = aesgcm.decrypt(iv_bytes, reconstructed_input, aad_bytes)
        return plaintext_bytes
    except InvalidTag:
        # Raised when authentication fails (tampering, wrong key, or wrong AAD)
        raise PayloadAuthenticationError(
            "Authentication failed: ciphertext, authentication tag, IV, AAD, or key is invalid or tampered with."
        ) from None
    except Exception as e:
        if isinstance(e, EncryptionError):
            raise
        raise PayloadAuthenticationError(
            f"Decryption failed due to cryptographic verification error."
        ) from None

"""
SecureVVerify — Person 3: Configuration & Environment Management.

Phase 1 Foundation:
- Loads environment variables safely using python-dotenv.
- Validates cryptographic key lengths (HMAC >= 32 bytes, AES == 32 bytes).
- Validates nonce TTL as a positive integer.
- Validates nonce database path.
- Strictly masks secret values in logs, __repr__, and __str__.
- Raises descriptive ConfigurationError on invalid settings.
- No hardcoded secrets or fallback keys.
"""

import os
import binascii
import base64
from pathlib import Path
from typing import Optional
from dotenv import load_dotenv
from pydantic import BaseModel, Field, SecretStr, field_validator, model_validator


class ConfigurationError(ValueError):
    """Raised when application configuration or cryptographic secrets are invalid."""
    pass


def _decode_key_material(key_val: str, expected_len: Optional[int] = None, key_name: str = "Key") -> bytes:
    """
    Decodes key material supplied as hex, base64, or raw bytes.
    Validates byte length if expected_len is specified.
    Never includes the secret value in error messages or exceptions.
    """
    if not key_val or not key_val.strip():
        raise ConfigurationError(f"{key_name} cannot be empty.")

    clean_val = key_val.strip()
    raw_bytes: Optional[bytes] = None

    # 1. Try Hexadecimal decoding (e.g. 64 hex characters for 32 bytes)
    if len(clean_val) in (64, 128) and all(c in "0123456789abcdefABCDEF" for c in clean_val):
        try:
            raw_bytes = binascii.unhexlify(clean_val)
        except Exception:
            raw_bytes = None

    # 2. Try Base64 decoding (e.g. 44 characters for 32 bytes)
    if raw_bytes is None:
        try:
            decoded = base64.b64decode(clean_val, validate=True)
            if expected_len is None or len(decoded) == expected_len:
                raw_bytes = decoded
        except Exception:
            raw_bytes = None

    # 3. Fallback to UTF-8 encoded bytes
    if raw_bytes is None:
        raw_bytes = clean_val.encode("utf-8")

    # Validate byte length constraints
    if expected_len is not None and len(raw_bytes) != expected_len:
        raise ConfigurationError(
            f"{key_name} must represent exactly {expected_len} bytes (256 bits). "
            f"Provided key decoded to {len(raw_bytes)} bytes."
        )

    return raw_bytes


class Settings(BaseModel):
    """
    Person 3 Configuration Settings.
    All secrets are stored as SecretStr to prevent leakage in prints, logs, or string representations.
    """
    HMAC_SECRET_KEY: Optional[SecretStr] = Field(default=None, description="Secret key for HMAC-SHA-256 protected ID")
    AUDIT_AES_KEY: Optional[SecretStr] = Field(default=None, description="256-bit secret key for AES-256-GCM audit encryption")
    NONCE_TTL_SECONDS: int = Field(default=300, description="Session nonce validity window in seconds")
    NONCE_DB_PATH: Path = Field(default=Path("./data/nonces.db"), description="Path to SQLite persistent nonce store")
    PERSON2_API_URL: str = Field(default="http://127.0.0.1:8001/api/v1/verify", description="Person 2 Verification API URL")

    def __init__(self, **data):
        try:
            super().__init__(**data)
        except ConfigurationError:
            raise
        except Exception as e:
            # If Pydantic wrapped our validator or raised another error, extract clean message
            if hasattr(e, "errors"):
                messages = []
                for err in e.errors():
                    raw_msg = err.get("msg", str(err))
                    if raw_msg.startswith("Value error, "):
                        raw_msg = raw_msg[len("Value error, "):]
                    messages.append(raw_msg)
                clean_msg = "; ".join(messages)
            else:
                clean_msg = str(e)
            raise ConfigurationError(clean_msg) from None

    @field_validator("NONCE_TTL_SECONDS")
    @classmethod
    def validate_nonce_ttl(cls, v: int) -> int:
        if v <= 0:
            raise ConfigurationError(f"NONCE_TTL_SECONDS must be a positive integer greater than 0, received {v}.")
        return v

    @field_validator("NONCE_DB_PATH", mode="before")
    @classmethod
    def validate_nonce_db_path(cls, v: object) -> Path:
        if not v or not str(v).strip():
            raise ConfigurationError("NONCE_DB_PATH cannot be empty.")
        return Path(str(v).strip())

    @model_validator(mode="after")
    def validate_cryptographic_keys(self) -> "Settings":
        # Validate HMAC key if supplied
        if self.HMAC_SECRET_KEY is not None:
            secret_str = self.HMAC_SECRET_KEY.get_secret_value()
            if secret_str.strip():
                raw_hmac = _decode_key_material(secret_str, expected_len=None, key_name="SVV_HMAC_SECRET_KEY")
                if len(raw_hmac) < 32:
                    raise ConfigurationError(
                        f"SVV_HMAC_SECRET_KEY must be at least 32 bytes (256 bits). Decoded to {len(raw_hmac)} bytes."
                    )

        # Validate AES key if supplied
        if self.AUDIT_AES_KEY is not None:
            secret_str = self.AUDIT_AES_KEY.get_secret_value()
            if secret_str.strip():
                # AES-256 requires exactly 32 bytes
                _decode_key_material(secret_str, expected_len=32, key_name="SVV_AUDIT_AES_KEY")

        return self

    def get_hmac_key_bytes(self) -> bytes:
        """Returns the decoded HMAC key bytes. Fails closed if unconfigured."""
        if self.HMAC_SECRET_KEY is None or not self.HMAC_SECRET_KEY.get_secret_value().strip():
            raise ConfigurationError("SVV_HMAC_SECRET_KEY is not configured in the environment.")
        return _decode_key_material(
            self.HMAC_SECRET_KEY.get_secret_value(),
            expected_len=None,
            key_name="SVV_HMAC_SECRET_KEY"
        )

    def get_aes_key_bytes(self) -> bytes:
        """Returns the decoded 32-byte AES key. Fails closed if unconfigured."""
        if self.AUDIT_AES_KEY is None or not self.AUDIT_AES_KEY.get_secret_value().strip():
            raise ConfigurationError("SVV_AUDIT_AES_KEY is not configured in the environment.")
        return _decode_key_material(
            self.AUDIT_AES_KEY.get_secret_value(),
            expected_len=32,
            key_name="SVV_AUDIT_AES_KEY"
        )

    def __repr__(self) -> str:
        return (
            f"Settings(NONCE_TTL_SECONDS={self.NONCE_TTL_SECONDS}, "
            f"NONCE_DB_PATH={repr(str(self.NONCE_DB_PATH))}, "
            f"PERSON2_API_URL={repr(self.PERSON2_API_URL)}, "
            f"HMAC_SECRET_KEY=SecretStr('**********'), "
            f"AUDIT_AES_KEY=SecretStr('**********'))"
        )

    def __str__(self) -> str:
        return self.__repr__()


def load_settings(env_file: Optional[Path] = None) -> Settings:
    """
    Loads and validates Settings from environment variables and optional .env file.
    Does not crash if .env file is absent.
    """
    if env_file is not None and env_file.is_file():
        load_dotenv(dotenv_path=str(env_file), override=False)
    else:
        # Check standard default candidate locations inside SVV_Person3
        default_env = Path(__file__).resolve().parent.parent / ".env"
        if default_env.is_file():
            load_dotenv(dotenv_path=str(default_env), override=False)

    # Parse TTL
    raw_ttl = os.getenv("SVV_NONCE_TTL_SECONDS", "300")
    try:
        ttl = int(raw_ttl)
    except ValueError as e:
        raise ConfigurationError(f"SVV_NONCE_TTL_SECONDS must be a valid integer, received '{raw_ttl}'.") from e

    # Parse Nonce DB Path
    raw_db_path = os.getenv("SVV_NONCE_DB_PATH", "./data/nonces.db")

    # Parse Person 2 URL
    p2_url = os.getenv("PERSON2_API_URL", "http://127.0.0.1:8001/api/v1/verify")

    # Read secrets
    raw_hmac = os.getenv("SVV_HMAC_SECRET_KEY")
    raw_aes = os.getenv("SVV_AUDIT_AES_KEY")

    hmac_sec = SecretStr(raw_hmac) if raw_hmac else None
    aes_sec = SecretStr(raw_aes) if raw_aes else None

    return Settings(
        HMAC_SECRET_KEY=hmac_sec,
        AUDIT_AES_KEY=aes_sec,
        NONCE_TTL_SECONDS=ttl,
        NONCE_DB_PATH=Path(raw_db_path),
        PERSON2_API_URL=p2_url
    )

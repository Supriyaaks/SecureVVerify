"""
Validation suite for Phase 1 — Foundation Setup ONLY.
Verifies project structure, dependencies, gitignore, env template, and configuration loading.
"""

import os
import pytest
from pathlib import Path
from pydantic import SecretStr

from svv_person3.config import Settings, ConfigurationError, load_settings


BASE_DIR = Path(__file__).resolve().parent.parent


def test_directory_structure_exists():
    """Validates that all required Phase 1 directories and files exist."""
    required_paths = [
        BASE_DIR / ".env.example",
        BASE_DIR / ".gitignore",
        BASE_DIR / "pytest.ini",
        BASE_DIR / "requirements.txt",
        BASE_DIR / "README.md",
        BASE_DIR / "svv_person3" / "__init__.py",
        BASE_DIR / "svv_person3" / "config.py",
        BASE_DIR / "svv_person3" / "crypto" / "__init__.py",
        BASE_DIR / "svv_person3" / "models" / "__init__.py",
        BASE_DIR / "svv_person3" / "services" / "__init__.py",
        BASE_DIR / "svv_person3" / "api" / "__init__.py",
        BASE_DIR / "tests" / "__init__.py",
    ]

    for p in required_paths:
        assert p.exists(), f"Required Phase 1 file missing: {p}"


def test_requirements_dependencies():
    """Validates that requirements.txt contains the exact approved versions."""
    req_file = BASE_DIR / "requirements.txt"
    assert req_file.exists()
    content = req_file.read_text(encoding="utf-8")

    expected_lines = [
        "cryptography==50.0.2",
        "pydantic==2.14.1",
        "fastapi==0.162.0",
        "uvicorn==0.54.0",
        "httpx==0.28.1",
        "pytest==9.1.1",
        "python-dotenv==1.2.4",
    ]

    for line in expected_lines:
        assert line in content, f"Expected requirement '{line}' missing from requirements.txt"


def test_env_example_placeholders_only():
    """Validates that .env.example contains only placeholders, no real secrets."""
    env_example = BASE_DIR / ".env.example"
    assert env_example.exists()
    lines = env_example.read_text(encoding="utf-8").splitlines()

    expected_keys = {
        "SVV_HMAC_SECRET_KEY": "",
        "SVV_AUDIT_AES_KEY": "",
        "SVV_NONCE_TTL_SECONDS": "300",
        "SVV_NONCE_DB_PATH": "./data/nonces.db",
        "PERSON2_API_URL": "",
    }

    found_keys = {}
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            found_keys[k.strip()] = v.strip()

    for k, expected_v in expected_keys.items():
        assert k in found_keys, f"Missing key in .env.example: {k}"
        assert found_keys[k] == expected_v, f"Key {k} has unexpected value '{found_keys[k]}' in .env.example"


def test_gitignore_exclusions():
    """Validates that .gitignore excludes sensitive and generated files."""
    gitignore = BASE_DIR / ".gitignore"
    assert gitignore.exists()
    content = gitignore.read_text(encoding="utf-8")

    required_patterns = [
        ".env",
        "*.db",
        "*.db-wal",
        "*.db-shm",
        "__pycache__/",
        ".pytest_cache/",
    ]

    for pat in required_patterns:
        assert pat in content, f"Pattern '{pat}' missing from .gitignore"


def test_config_defaults():
    """Validates configuration default values when no secrets are set."""
    settings = Settings()
    assert settings.NONCE_TTL_SECONDS == 300
    assert str(settings.NONCE_DB_PATH) == "data\\nonces.db" or str(settings.NONCE_DB_PATH) == "data/nonces.db"
    assert settings.HMAC_SECRET_KEY is None
    assert settings.AUDIT_AES_KEY is None


def test_config_masks_secrets():
    """Validates that __repr__ and __str__ never leak secret values."""
    test_hmac = "a" * 64
    test_aes = "b" * 64

    settings = Settings(
        HMAC_SECRET_KEY=SecretStr(test_hmac),
        AUDIT_AES_KEY=SecretStr(test_aes)
    )

    repr_str = repr(settings)
    str_str = str(settings)

    assert test_hmac not in repr_str
    assert test_aes not in repr_str
    assert test_hmac not in str_str
    assert test_aes not in str_str
    assert "**********" in repr_str


def test_config_validates_key_lengths():
    """Validates that invalid key lengths trigger ConfigurationError."""
    # HMAC key shorter than 32 bytes should raise ConfigurationError
    with pytest.raises(ConfigurationError) as exc_hmac:
        Settings(HMAC_SECRET_KEY=SecretStr("too_short_key"))
    assert "at least 32 bytes" in str(exc_hmac.value)

    # AES key not exactly 32 bytes should raise ConfigurationError
    with pytest.raises(ConfigurationError) as exc_aes:
        Settings(AUDIT_AES_KEY=SecretStr("not_32_bytes"))
    assert "exactly 32 bytes" in str(exc_aes.value)

    # Nonce TTL <= 0 should raise ConfigurationError
    with pytest.raises(ConfigurationError) as exc_ttl:
        Settings(NONCE_TTL_SECONDS=0)
    assert "positive integer greater than 0" in str(exc_ttl.value)


def test_config_valid_keys():
    """Validates that properly-sized keys decode cleanly without exception."""
    valid_hmac_hex = "0123456789abcdef" * 4  # 64 hex chars = 32 bytes
    valid_aes_hex = "fedcba9876543210" * 4   # 64 hex chars = 32 bytes

    settings = Settings(
        HMAC_SECRET_KEY=SecretStr(valid_hmac_hex),
        AUDIT_AES_KEY=SecretStr(valid_aes_hex)
    )

    hmac_bytes = settings.get_hmac_key_bytes()
    aes_bytes = settings.get_aes_key_bytes()

    assert len(hmac_bytes) == 32
    assert len(aes_bytes) == 32


def test_config_missing_keys_fail_closed():
    """Validates that getter methods fail closed when secrets are not configured."""
    settings = Settings()
    with pytest.raises(ConfigurationError):
        settings.get_hmac_key_bytes()

    with pytest.raises(ConfigurationError):
        settings.get_aes_key_bytes()


def test_load_settings_from_env(monkeypatch):
    """Validates that load_settings parses environment variables correctly."""
    valid_hmac = "a" * 64
    valid_aes = "b" * 64
    monkeypatch.setenv("SVV_HMAC_SECRET_KEY", valid_hmac)
    monkeypatch.setenv("SVV_AUDIT_AES_KEY", valid_aes)
    monkeypatch.setenv("SVV_NONCE_TTL_SECONDS", "120")
    monkeypatch.setenv("SVV_NONCE_DB_PATH", "./custom_data/nonces.db")
    monkeypatch.setenv("PERSON2_API_URL", "http://localhost:9000/api/v1/verify")

    settings = load_settings()
    assert settings.NONCE_TTL_SECONDS == 120
    assert "custom_data" in str(settings.NONCE_DB_PATH)
    assert settings.PERSON2_API_URL == "http://localhost:9000/api/v1/verify"
    assert len(settings.get_hmac_key_bytes()) == 32
    assert len(settings.get_aes_key_bytes()) == 32


def test_load_settings_invalid_ttl(monkeypatch):
    """Validates that invalid TTL from environment raises ConfigurationError."""
    monkeypatch.setenv("SVV_NONCE_TTL_SECONDS", "not_a_number")
    with pytest.raises(ConfigurationError) as exc:
        load_settings()
    assert "must be a valid integer" in str(exc.value)


def test_load_settings_negative_ttl(monkeypatch):
    """Validates that negative TTL from environment raises ConfigurationError."""
    monkeypatch.setenv("SVV_NONCE_TTL_SECONDS", "-10")
    with pytest.raises(ConfigurationError) as exc:
        load_settings()
    assert "greater than 0" in str(exc.value)


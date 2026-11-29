"""
Cryptographic security primitives for the Gateway:
- Argon2id password hashing and verification
- Strong password and email validation
- HS256 JWT signing and verification
- Session-bound CSRF token creation and constant-time validation
- Server-side registration plate masking and failure message sanitization
"""

import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from typing import Any, Dict, Optional, Tuple

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError


_password_hasher = PasswordHasher()

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
ETH_ADDRESS_REGEX = re.compile(r"^0x[0-9a-fA-F]{40}$")
ZERO_ETH_ADDRESS = "0x" + ("0" * 40)

# Patterns to redact raw registration numbers or secrets from sanitized failure logs
_PLATE_PATTERNS = [
    re.compile(r"\b[A-Z]{2}\s*[0-9]{1,2}\s*[A-Z]{0,3}\s*[0-9]{4}\b", re.IGNORECASE),
    re.compile(r"\b[0-9]{2}\s*BH\s*[0-9]{4}\s*[A-Z]{1,2}\b", re.IGNORECASE),
    re.compile(r"\b[0-9]{1,3}\s*(?:CD|CC|UN)\s*[0-9]{1,4}\b", re.IGNORECASE),
    re.compile(r"\b[0-9]{2}\s*[A-Z]\s*[0-9]{6}\s*[A-Z]\b", re.IGNORECASE),
]
_SECRET_PATTERNS = [
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-_\.]+", re.IGNORECASE),
    re.compile(r"(X-Admin-Token[:=]\s*)\S+", re.IGNORECASE),
    re.compile(r"(password|secret|api_key|token)\s*[:=]\s*\S+", re.IGNORECASE),
    re.compile(r"\beyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\b"),
]

INELIGIBLE_OUTCOMES = frozenset({
    "OCR_EXTRACTION_FAILED",
    "SYSTEM_ERROR",
    "DATABASE_UNAVAILABLE",
    "UNKNOWN_STATUS",
    "INVALID_STRUCTURE",
})


def normalize_email(email: str) -> str:
    return email.strip().lower()


def validate_email_format(email: str) -> str:
    clean = normalize_email(email)
    if not clean or len(clean) > 255 or not EMAIL_REGEX.match(clean):
        raise ValueError("Please provide a valid email address.")
    return clean


def validate_ethereum_address(address: str) -> str:
    if not isinstance(address, str):
        raise ValueError("Wallet address must be a string.")
    clean = address.strip()
    if not ETH_ADDRESS_REGEX.match(clean):
        raise ValueError("Wallet address must be a valid 0x-prefixed 40-hex Ethereum address.")
    if clean.lower() == ZERO_ETH_ADDRESS:
        raise ValueError("Wallet address cannot be the zero address.")
    return clean


def validate_password_strength(password: str) -> None:
    """Enforce strong password rules server-side."""
    if not password or len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(password) > 128:
        raise ValueError("Password must not exceed 128 characters.")
    if not re.search(r"[A-Z]", password):
        raise ValueError("Password must include at least one uppercase letter.")
    if not re.search(r"[a-z]", password):
        raise ValueError("Password must include at least one lowercase letter.")
    if not re.search(r"[0-9]", password):
        raise ValueError("Password must include at least one digit.")
    if not re.search(r"[^A-Za-z0-9]", password):
        raise ValueError("Password must include at least one special character.")


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash:
        return False
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError, Exception):
        return False


def _b64url_encode(data: bytes) -> bytes:
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def _b64url_decode(data: str) -> bytes:
    padding = 4 - (len(data) % 4)
    if padding != 4:
        data += "=" * padding
    return base64.urlsafe_b64decode(data.encode("utf-8"))


def create_jwt_token(payload: Dict[str, Any], secret: str, expire_minutes: int) -> Tuple[str, int, int]:
    """Create a signed HS256 JWT. Returns (token, iat, exp)."""
    if not secret or len(secret.encode("utf-8")) < 32:
        raise RuntimeError("GATEWAY_JWT_SECRET must be configured with at least 32 bytes.")
    now = int(time.time())
    exp = now + int(expire_minutes) * 60
    claims = {**payload, "iat": now, "exp": exp}

    header = json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8")
    body = json.dumps(claims, separators=(",", ":")).encode("utf-8")
    signing_input = _b64url_encode(header) + b"." + _b64url_encode(body)
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    token = (signing_input + b"." + _b64url_encode(sig)).decode("utf-8")
    return token, now, exp


def decode_jwt_token(token: str, secret: str) -> Optional[Dict[str, Any]]:
    """Verify HS256 signature, header algorithm, and expiration."""
    if not token or not secret:
        return None
    try:
        parts = token.strip().split(".")
        if len(parts) != 3:
            return None
        b64_header, b64_payload, b64_sig = parts
        header = json.loads(_b64url_decode(b64_header).decode("utf-8"))
        if header.get("alg") != "HS256":
            return None

        signing_input = (b64_header + "." + b64_payload).encode("utf-8")
        expected_sig = _b64url_encode(
            hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
        ).decode("utf-8")
        if not hmac.compare_digest(b64_sig, expected_sig):
            return None

        payload = json.loads(_b64url_decode(b64_payload).decode("utf-8"))
        exp = payload.get("exp")
        if not exp or int(time.time()) > int(exp):
            return None
        return payload
    except Exception:
        return None


def generate_csrf_secret() -> str:
    return secrets.token_hex(32)


def build_csrf_token(csrf_secret: str, jti: str) -> str:
    """Create a session-bound CSRF token: '<nonce>.<hmac>'."""
    nonce = secrets.token_hex(16)
    mac = hmac.new(
        csrf_secret.encode("utf-8"),
        f"{jti}:{nonce}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{nonce}.{mac}"


def verify_csrf_token(
    cookie_token: Optional[str],
    header_token: Optional[str],
    csrf_secret: str,
    jti: str,
) -> bool:
    """Constant-time validation of double-submit CSRF cookie, header, and session HMAC."""
    if not cookie_token or not header_token or not csrf_secret or not jti:
        return False
    if not hmac.compare_digest(cookie_token.strip(), header_token.strip()):
        return False
    if "." not in cookie_token:
        return False
    nonce, provided_mac = cookie_token.strip().split(".", 1)
    if not nonce or not provided_mac:
        return False
    expected_mac = hmac.new(
        csrf_secret.encode("utf-8"),
        f"{jti}:{nonce}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(provided_mac, expected_mac)


def mask_registration_plate(
    registration_number: Optional[str],
    classification: Optional[str] = None,
) -> str:
    """
    Server-side privacy-preserving plate masking (mirrors Person 3 mask_registration_plate).
    Gateway never trusts masked strings supplied by the frontend.
    """
    if classification == "OCR_EXTRACTION_FAILED":
        return "UNAVAILABLE (OCR FAILED)"
    if classification == "SYSTEM_ERROR":
        return "UNAVAILABLE (SYSTEM ERROR)"
    if classification == "DATABASE_UNAVAILABLE":
        return "UNAVAILABLE (DATABASE UNAVAILABLE)"
    if classification == "UNKNOWN_STATUS":
        return "UNAVAILABLE (UNKNOWN STATUS)"
    if classification == "INVALID_STRUCTURE":
        return "UNAVAILABLE (INVALID STRUCTURE)"

    if not registration_number or not registration_number.strip():
        return "UNAVAILABLE (EMPTY)"

    clean = re.sub(r"[\s.\-]+", "", registration_number.strip()).upper()
    if len(clean) >= 8:
        return f"{clean[:2]} {clean[2:4]} •••• {clean[-4:]}"
    if len(clean) >= 5:
        return f"{clean[:2]} •••• {clean[-2:]}"
    if len(clean) >= 2:
        return f"{clean[:2]} ••••"
    return "••••"


def resolve_server_masked_plate(p3_payload: Dict[str, Any]) -> str:
    """
    Compute and validate masked_plate strictly server-side from Person 3 / Person 2 response data.
    Never uses any client-supplied value.
    """
    p2 = p3_payload.get("person2_response") or {}
    classification = str(p2.get("classification") or "")
    reg_num = p2.get("registration_number")
    server_masked = mask_registration_plate(reg_num, classification)
    # Also ensure raw plate does not accidentally appear unmasked
    if reg_num and len(reg_num.strip()) >= 5:
        clean_raw = re.sub(r"[\s.\-]+", "", reg_num.strip()).upper()
        clean_masked = re.sub(r"[\s.\-]+", "", server_masked).upper()
        if clean_raw == clean_masked:
            return "••••"
    return server_masked


def sanitize_failure_message(
    raw_message: Optional[str],
    fallback: str = "Verification request failed due to an upstream or service error.",
) -> str:
    """
    Strip potential vehicle plates, tokens, secrets, headers, or stack traces
    before persisting failure messages in gateway.db.
    """
    if not raw_message:
        return fallback
    text = str(raw_message).splitlines()[0].strip()
    for pat in _SECRET_PATTERNS:
        text = pat.sub("[REDACTED]", text)
    for pat in _PLATE_PATTERNS:
        text = pat.sub("[PLATE_REDACTED]", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return fallback
    return text[:240]

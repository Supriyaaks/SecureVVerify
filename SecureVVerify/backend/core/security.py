import os
import time
import json
import hmac
import hashlib
import base64
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any

class SecurityService:
    """
    Standard HS256 JWT and credential authentication service.
    Uses Python standard library cryptography (hmac-sha256) for zero external dependencies
    and full compatibility with Python 3.14.
    """
    def __init__(self):
        self.secret_key = os.getenv("JWT_SECRET_KEY", "veraplate_demo_secret_key_2026_academic").encode("utf-8")
        self.algorithm = "HS256"
        self.expire_minutes = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

    @staticmethod
    def _b64url_encode(data: bytes) -> bytes:
        return base64.urlsafe_b64encode(data).rstrip(b"=")

    @staticmethod
    def _b64url_decode(data: str) -> bytes:
        padding = 4 - (len(data) % 4)
        if padding != 4:
            data += "=" * padding
        return base64.urlsafe_b64decode(data.encode("utf-8"))

    def create_access_token(self, data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
        """
        Creates a signed HS256 JWT access token.
        """
        to_encode = data.copy()
        now = int(time.time())
        expire = now + int((expires_delta or timedelta(minutes=self.expire_minutes)).total_seconds())

        to_encode.update({"iat": now, "exp": expire})

        header = json.dumps({"alg": self.algorithm, "typ": "JWT"}, separators=(",", ":")).encode("utf-8")
        payload = json.dumps(to_encode, separators=(",", ":")).encode("utf-8")

        b64_header = self._b64url_encode(header)
        b64_payload = self._b64url_encode(payload)
        signing_input = b64_header + b"." + b64_payload

        signature = hmac.new(self.secret_key, signing_input, hashlib.sha256).digest()
        b64_signature = self._b64url_encode(signature)

        return (signing_input + b"." + b64_signature).decode("utf-8")

    def decode_access_token(self, token: str) -> Optional[Dict[str, Any]]:
        """
        Decodes and verifies an HS256 JWT access token.
        Checks structure, cryptographic signature, and expiration claim.
        """
        try:
            parts = token.strip().split(".")
            if len(parts) != 3:
                return None

            b64_header, b64_payload, b64_signature = parts
            signing_input = (b64_header + "." + b64_payload).encode("utf-8")

            expected_sig = self._b64url_encode(
                hmac.new(self.secret_key, signing_input, hashlib.sha256).digest()
            ).decode("utf-8")

            if not hmac.compare_digest(b64_signature, expected_sig):
                return None

            payload_bytes = self._b64url_decode(b64_payload)
            payload = json.loads(payload_bytes.decode("utf-8"))

            # Check expiration
            exp = payload.get("exp")
            if exp and int(time.time()) > int(exp):
                return None

            return payload
        except Exception:
            return None

    def hash_password(self, password: str, salt: str = "veraplate_salt") -> str:
        """Computes salted SHA-256 hash of password for credential checking."""
        msg = f"{password}:{salt}".encode("utf-8")
        return hashlib.sha256(msg).hexdigest()

    def verify_password(self, plain_password: str, hashed_password: str, salt: str = "veraplate_salt") -> bool:
        """Constant-time verification of password."""
        expected = self.hash_password(plain_password, salt)
        return hmac.compare_digest(expected, hashed_password)

security_service = SecurityService()

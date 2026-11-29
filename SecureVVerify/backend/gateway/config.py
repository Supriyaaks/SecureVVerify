"""
Gateway environment configuration loader.

Reuses SecureVVerify's standard .env search order (backend/.env, project .env, cwd/.env)
without creating conflicting configuration loaders or overwriting OS environment variables.
"""

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional


BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_DIR = BACKEND_DIR.parent
DEFAULT_GATEWAY_DB_PATH = BACKEND_DIR / "gateway.db"


def load_gateway_dotenv() -> Optional[Path]:
    """Load .env safely without overwriting existing process environment variables."""
    candidate_paths = [
        BACKEND_DIR / ".env",
        PROJECT_DIR / ".env",
        Path.cwd() / ".env",
    ]
    for path in candidate_paths:
        if path.is_file():
            try:
                with open(path, "r", encoding="utf-8") as fh:
                    for raw_line in fh:
                        line = raw_line.strip()
                        if not line or line.startswith("#") or "=" not in line:
                            continue
                        key, val = line.split("=", 1)
                        key = key.strip()
                        val = val.strip()
                        if (val.startswith('"') and val.endswith('"')) or (
                            val.startswith("'") and val.endswith("'")
                        ):
                            val = val[1:-1]
                        if key and key not in os.environ:
                            os.environ[key] = val
                return path
            except Exception:
                pass
    return None


@dataclass(frozen=True)
class ApproverSlotConfig:
    slot: int
    email: Optional[str]
    full_name: str
    password: Optional[str]
    password_hash: Optional[str]
    wallet_address: Optional[str]


@dataclass(frozen=True)
class GatewaySettings:
    gateway_database_url: str
    jwt_secret: str
    access_token_expire_minutes: int
    max_session_hours: int
    cookie_secure: bool
    person1_url: str
    person2_url: str
    person3_url: str
    person2_admin_api_key: Optional[str]
    rto_admin_email: Optional[str]
    rto_admin_password: Optional[str]
    rto_admin_password_hash: Optional[str]
    rto_admin_full_name: str
    cors_origins: List[str]
    upstream_timeout_seconds: float
    person4_enabled: bool = False
    person4_base_url: str = "http://127.0.0.1:8004"
    person4_api_key: Optional[str] = None
    person4_timeout_seconds: float = 15.0
    approver_slots: Dict[int, ApproverSlotConfig] = field(default_factory=dict)


def _parse_bool(value: Optional[str], default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@lru_cache(maxsize=1)
def get_gateway_settings() -> GatewaySettings:
    """Resolve gateway settings from environment variables."""
    load_gateway_dotenv()

    default_db_url = f"sqlite:///{DEFAULT_GATEWAY_DB_PATH.as_posix()}"
    db_url = os.getenv("GATEWAY_DATABASE_URL", default_db_url).strip()

    jwt_secret = os.getenv("GATEWAY_JWT_SECRET", "").strip()
    expire_minutes = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    max_hours = int(os.getenv("MAX_SESSION_HOURS", "8"))
    cookie_secure = _parse_bool(os.getenv("COOKIE_SECURE"), default=False)

    person1_url = os.getenv("PERSON1_URL", "http://127.0.0.1:8000").rstrip("/")
    person2_url = os.getenv("PERSON2_URL", "http://127.0.0.1:8001").rstrip("/")
    person3_url = os.getenv("PERSON3_URL", "http://127.0.0.1:8002").rstrip("/")

    person2_admin_api_key = (os.getenv("PERSON2_ADMIN_API_KEY") or "").strip() or None
    rto_admin_email = (os.getenv("RTO_ADMIN_EMAIL") or "").strip().lower() or None
    rto_admin_password = os.getenv("RTO_ADMIN_PASSWORD") or None
    rto_admin_password_hash = (os.getenv("RTO_ADMIN_PASSWORD_HASH") or "").strip() or None
    rto_admin_full_name = (os.getenv("RTO_ADMIN_FULL_NAME") or "RTO Administrator").strip()

    raw_origins = os.getenv(
        "GATEWAY_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
    )
    cors_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
    upstream_timeout = float(os.getenv("UPSTREAM_TIMEOUT_SECONDS", "30.0"))

    person4_enabled = _parse_bool(os.getenv("PERSON4_ENABLED"), default=False)
    person4_base_url = os.getenv("PERSON4_BASE_URL", "http://127.0.0.1:8004").strip().rstrip("/")
    person4_api_key = (os.getenv("PERSON4_API_KEY") or "").strip() or None
    person4_timeout_seconds = max(1.0, min(120.0, float(os.getenv("PERSON4_TIMEOUT_SECONDS", "15.0"))))

    approver_slots: Dict[int, ApproverSlotConfig] = {}
    for slot in (1, 2, 3):
        prefix = f"RTO_APPROVER_{slot}"
        approver_slots[slot] = ApproverSlotConfig(
            slot=slot,
            email=(os.getenv(f"{prefix}_EMAIL") or "").strip().lower() or None,
            full_name=(os.getenv(f"{prefix}_FULL_NAME") or f"RTO Approver {slot}").strip(),
            password=os.getenv(f"{prefix}_PASSWORD") or None,
            password_hash=(os.getenv(f"{prefix}_PASSWORD_HASH") or "").strip() or None,
            wallet_address=(os.getenv(f"{prefix}_WALLET_ADDRESS") or "").strip() or None,
        )

    return GatewaySettings(
        gateway_database_url=db_url,
        jwt_secret=jwt_secret,
        access_token_expire_minutes=max(5, expire_minutes),
        max_session_hours=max(1, max_hours),
        cookie_secure=cookie_secure,
        person1_url=person1_url,
        person2_url=person2_url,
        person3_url=person3_url,
        person2_admin_api_key=person2_admin_api_key,
        rto_admin_email=rto_admin_email,
        rto_admin_password=rto_admin_password,
        rto_admin_password_hash=rto_admin_password_hash,
        rto_admin_full_name=rto_admin_full_name,
        cors_origins=cors_origins,
        upstream_timeout_seconds=upstream_timeout,
        person4_enabled=person4_enabled,
        person4_base_url=person4_base_url,
        person4_api_key=person4_api_key,
        person4_timeout_seconds=person4_timeout_seconds,
        approver_slots=approver_slots,
    )

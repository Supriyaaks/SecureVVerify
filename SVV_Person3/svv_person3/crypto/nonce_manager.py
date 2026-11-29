"""
SecureVVerify — Person 3: Persistent Nonce Management & Replay Prevention.

Phase 3, Step 3:
- Generates 128-bit cryptographically secure random session nonces (secrets.token_bytes).
- Formats nonces as 32 lowercase hexadecimal characters.
- Stores nonces persistently in an isolated SQLite database using WAL mode.
- Enforces configurable TTL expiration window (default 300s).
- Atomic single-use consumption using explicit 'BEGIN IMMEDIATE' transactions.
- Concurrency and replay defense across multiple threads and worker processes.
- Never stores vehicle registration numbers, vehicle details, HMAC secrets, or preimages.
- Redacts nonce values from logs and error representations.
"""

import logging
import re
import secrets
import sqlite3
import threading
from datetime import datetime, timezone, timedelta
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Union

from svv_person3.config import Settings, load_settings


logger = logging.getLogger("svv_person3.crypto.nonce_manager")

NONCE_HEX_REGEX = re.compile(r"^[0-9a-f]{32}$")


# ==============================================================================
# EXCEPTIONS
# ==============================================================================

class NonceError(Exception):
    """Base exception for nonce management errors."""
    pass


class NonceReplayError(NonceError):
    """Raised when a nonce cannot be consumed due to replay, expiration, or unknown status."""
    pass


class UnknownNonceError(NonceReplayError):
    """Raised when a nonce was not issued by this system."""
    pass


class ReplayedNonceError(NonceReplayError):
    """Raised when a nonce has already been consumed."""
    pass


class ExpiredNonceError(NonceReplayError):
    """Raised when a nonce validity TTL window has expired."""
    pass


class MalformedNonceError(NonceError):
    """Raised when a supplied nonce does not meet the 32 lowercase hex characters specification."""
    pass


class NonceStoreError(NonceError):
    """Raised for underlying SQLite operational or connection failures."""
    pass


class NonceStoreLockError(NonceStoreError):
    """Raised when the database is locked by another process and busy timeout is exceeded."""
    pass


# ==============================================================================
# DATA MODELS
# ==============================================================================

@dataclass(frozen=True)
class IssuedNonce:
    """
    Immutable representation of an issued session nonce.
    Masks the nonce value in __repr__ to prevent log leakage.
    """
    nonce: str
    created_at: str
    expires_at: str
    ttl_seconds: int

    def __repr__(self) -> str:
        masked = f"{self.nonce[:4]}...{self.nonce[-4:]}" if len(self.nonce) == 32 else "[REDACTED]"
        return (
            f"IssuedNonce(nonce='{masked}', "
            f"created_at='{self.created_at}', "
            f"expires_at='{self.expires_at}', "
            f"ttl_seconds={self.ttl_seconds})"
        )


# ==============================================================================
# NONCE MANAGER IMPLEMENTATION
# ==============================================================================

class NonceManager:
    """
    Persistent SQLite-backed session nonce manager providing atomic single-use
    consumption, TTL expiration, and replay defense across threads and processes.
    """

    def __init__(
        self,
        db_path: Optional[Union[str, Path]] = None,
        ttl_seconds: Optional[int] = None,
        settings: Optional[Settings] = None,
    ):
        if settings is None:
            settings = load_settings()

        # Database path resolution
        resolved_path = db_path if db_path is not None else settings.NONCE_DB_PATH
        self.db_path = Path(resolved_path)

        # TTL resolution
        self.ttl_seconds = ttl_seconds if ttl_seconds is not None else settings.NONCE_TTL_SECONDS
        if self.ttl_seconds <= 0:
            raise ValueError(f"ttl_seconds must be a positive integer, received {self.ttl_seconds}")

        # Ensure directory exists if not an in-memory or relative database
        if str(self.db_path) != ":memory:":
            self.db_path.parent.mkdir(parents=True, exist_ok=True)

        self._local = threading.local()
        self._lock = threading.Lock()

        # Initialize schema once upon startup
        self._init_database()

    def _get_connection(self) -> sqlite3.Connection:
        """
        Retrieves or initializes a thread-local SQLite connection with WAL mode
        and explicit 10-second busy timeout. Uses isolation_level=None to enable
        explicit 'BEGIN IMMEDIATE', 'COMMIT', and 'ROLLBACK' transaction control.
        """
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = sqlite3.connect(
                str(self.db_path),
                timeout=10.0,
                isolation_level=None,
                check_same_thread=True,
            )
            # Configure SQLite concurrency PRAGMAs
            if str(self.db_path) != ":memory:":
                conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA busy_timeout=10000;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            self._local.conn = conn
        return conn

    def _init_database(self) -> None:
        """
        Creates the session_nonces table and indexes safely using idempotent DDL.
        Does NOT store vehicle details, registration numbers, or secrets.
        """
        with self._lock:
            conn = self._get_connection()
            try:
                conn.execute("BEGIN IMMEDIATE;")
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS session_nonces (
                        nonce TEXT PRIMARY KEY,
                        created_at TEXT NOT NULL,
                        expires_at TEXT NOT NULL,
                        is_consumed INTEGER NOT NULL DEFAULT 0,
                        consumed_at TEXT
                    );
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_nonces_expires_at
                    ON session_nonces(expires_at);
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_nonces_is_consumed
                    ON session_nonces(is_consumed);
                    """
                )
                conn.execute("COMMIT;")
            except Exception:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
                raise

    def issue_nonce(self, current_time: Optional[datetime] = None) -> IssuedNonce:
        """
        Issues a fresh, cryptographically secure 128-bit session nonce.
        Stores the nonce with UTC created_at and expires_at timestamps.
        Returns an IssuedNonce object.
        """
        now = current_time or datetime.now(timezone.utc)
        if now.tzinfo is None or now.tzinfo.utcoffset(now) is None:
            now = now.replace(tzinfo=timezone.utc)

        # Generate 128 bits of cryptographically secure randomness
        raw_bytes = secrets.token_bytes(16)
        nonce_str = raw_bytes.hex().lower()

        expires = now + timedelta(seconds=self.ttl_seconds)

        now_str = now.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
        expires_str = expires.strftime("%Y-%m-%dT%H:%M:%S.%fZ")

        with self._lock:
            conn = self._get_connection()
            try:
                conn.execute("BEGIN IMMEDIATE;")
                conn.execute(
                    """
                    INSERT INTO session_nonces (nonce, created_at, expires_at, is_consumed, consumed_at)
                    VALUES (?, ?, ?, 0, NULL);
                    """,
                    (nonce_str, now_str, expires_str),
                )
                conn.execute("COMMIT;")
            except sqlite3.OperationalError as e:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
                if "locked" in str(e).lower() or "busy" in str(e).lower():
                    raise NonceStoreLockError(f"Database locked while issuing nonce: {str(e)}") from e
                raise NonceStoreError(f"Database operational error while issuing nonce: {str(e)}") from e
            except Exception:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
                raise

        return IssuedNonce(
            nonce=nonce_str,
            created_at=now_str,
            expires_at=expires_str,
            ttl_seconds=self.ttl_seconds,
        )

    def consume_nonce(self, nonce: str, current_time: Optional[datetime] = None) -> bool:
        """
        Atomically validates and consumes a session nonce in a single 'BEGIN IMMEDIATE' transaction.

        Guarantees:
        1. Confirms the nonce format is valid (32 lowercase hex chars).
        2. Rejects unknown nonces (UnknownNonceError).
        3. Rejects already-consumed nonces (ReplayedNonceError).
        4. Rejects expired nonces (ExpiredNonceError).
        5. Atomically marks the nonce as consumed.
        6. Returns True ONLY after the commit succeeds to persistent storage.
        """
        if not nonce or not isinstance(nonce, str):
            raise MalformedNonceError("Nonce must be a non-empty string.")

        clean_nonce = nonce.strip().lower()
        if not NONCE_HEX_REGEX.match(clean_nonce):
            raise MalformedNonceError(
                f"Malformed nonce: must be exactly 32 lowercase hexadecimal characters, received length {len(clean_nonce)}."
            )

        now = current_time or datetime.now(timezone.utc)
        if now.tzinfo is None or now.tzinfo.utcoffset(now) is None:
            now = now.replace(tzinfo=timezone.utc)
        now_str = now.strftime("%Y-%m-%dT%H:%M:%S.%fZ")

        with self._lock:
            conn = self._get_connection()
            try:
                conn.execute("BEGIN IMMEDIATE;")

                # Single-statement atomic conditional update
                cursor = conn.execute(
                    """
                    UPDATE session_nonces
                    SET is_consumed = 1, consumed_at = ?
                    WHERE nonce = ?
                      AND is_consumed = 0
                      AND expires_at >= ?;
                    """,
                    (now_str, clean_nonce, now_str),
                )

                if cursor.rowcount == 1:
                    conn.execute("COMMIT;")
                    return True

                # Atomic consumption failed; diagnose exact reason within transaction
                diag_cursor = conn.execute(
                    """
                    SELECT is_consumed, expires_at
                    FROM session_nonces
                    WHERE nonce = ?;
                    """,
                    (clean_nonce,),
                )
                record = diag_cursor.fetchone()
                conn.execute("COMMIT;")

                if not record:
                    raise UnknownNonceError(f"Nonce was not issued by this authority: '{clean_nonce[:4]}...'")

                is_consumed, expires_at = record
                if is_consumed == 1:
                    raise ReplayedNonceError(f"Replay detected: Nonce '{clean_nonce[:4]}...' has already been consumed.")
                elif expires_at < now_str:
                    raise ExpiredNonceError(f"Nonce '{clean_nonce[:4]}...' has expired (expired at {expires_at}).")
                else:
                    raise NonceReplayError(f"Nonce '{clean_nonce[:4]}...' could not be consumed.")

            except sqlite3.OperationalError as e:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
                if "locked" in str(e).lower() or "busy" in str(e).lower():
                    raise NonceStoreLockError(f"Database locked during nonce consumption: {str(e)}") from e
                raise NonceStoreError(f"Database operational error during nonce consumption: {str(e)}") from e
            except Exception:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
                raise

    def is_nonce_valid(self, nonce: str, current_time: Optional[datetime] = None) -> bool:
        """
        Read-only query to check whether a nonce is currently valid without consuming it.
        Returns True if the nonce exists, is unconsumed, and has not expired.
        """
        if not nonce or not isinstance(nonce, str):
            return False

        clean_nonce = nonce.strip().lower()
        if not NONCE_HEX_REGEX.match(clean_nonce):
            return False

        now = current_time or datetime.now(timezone.utc)
        if now.tzinfo is None or now.tzinfo.utcoffset(now) is None:
            now = now.replace(tzinfo=timezone.utc)
        now_str = now.strftime("%Y-%m-%dT%H:%M:%S.%fZ")

        with self._lock:
            conn = self._get_connection()
            cursor = conn.execute(
                """
                SELECT 1 FROM session_nonces
                WHERE nonce = ?
                  AND is_consumed = 0
                  AND expires_at >= ?;
                """,
                (clean_nonce, now_str),
            )
            return cursor.fetchone() is not None

    def cleanup_expired_nonces(self, current_time: Optional[datetime] = None) -> int:
        """
        Deletes expired nonce records from the persistent store.
        Preserves active, unexpired nonces.
        Returns the number of deleted records.
        Does NOT run automatically during verification requests.
        """
        now = current_time or datetime.now(timezone.utc)
        if now.tzinfo is None or now.tzinfo.utcoffset(now) is None:
            now = now.replace(tzinfo=timezone.utc)
        now_str = now.strftime("%Y-%m-%dT%H:%M:%S.%fZ")

        with self._lock:
            conn = self._get_connection()
            try:
                conn.execute("BEGIN IMMEDIATE;")
                cursor = conn.execute(
                    """
                    DELETE FROM session_nonces
                    WHERE expires_at < ?;
                    """,
                    (now_str,),
                )
                deleted_count = cursor.rowcount
                conn.execute("COMMIT;")
                return deleted_count
            except sqlite3.OperationalError as e:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
                if "locked" in str(e).lower() or "busy" in str(e).lower():
                    raise NonceStoreLockError(f"Database locked during cleanup: {str(e)}") from e
                raise NonceStoreError(f"Database error during cleanup: {str(e)}") from e
            except Exception:
                try:
                    conn.execute("ROLLBACK;")
                except Exception:
                    pass
                raise

    def close(self) -> None:
        """Closes the thread-local database connection if open."""
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
            self._local.conn = None

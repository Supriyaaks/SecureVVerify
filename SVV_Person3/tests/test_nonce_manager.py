"""
SecureVVerify — Person 3: Nonce Manager and Replay Prevention Test Suite.

Verifies:
1. 128-bit cryptographically secure session nonce generation (32 lowercase hex characters).
2. Nonce uniqueness under repeated generation.
3. Persistent storage across manager restarts / separate instances using SQLite WAL.
4. Atomic single-use consumption (exactly once).
5. Replay rejection with ReplayedNonceError on duplicate consumption.
6. Unknown nonce rejection with UnknownNonceError.
7. Malformed nonce validation and rejection with MalformedNonceError.
8. Expiration enforcement according to configured TTL with ExpiredNonceError.
9. Cleanup of expired nonces while preserving active nonces.
10. Concurrency safety: multi-threaded race conditions allow exactly ONE consumption.
11. Multi-instance sharing of SQLite database file.
12. Zero PII, plate numbers, preimages, or secrets stored in SQLite schema.
13. Sensitive nonce redaction in IssuedNonce.__repr__.
14. Read-only validity checks via is_nonce_valid.
15. Configuration validation for non-positive TTL.
"""

import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta
from pathlib import Path
import pytest

from svv_person3.config import Settings
from svv_person3.crypto.nonce_manager import (
    NonceManager,
    IssuedNonce,
    NonceError,
    NonceReplayError,
    UnknownNonceError,
    ReplayedNonceError,
    ExpiredNonceError,
    MalformedNonceError,
    NonceStoreError,
    NonceStoreLockError,
    NONCE_HEX_REGEX,
)


# ==============================================================================
# FIXTURES
# ==============================================================================

@pytest.fixture
def temp_db_path(tmp_path: Path) -> Path:
    """Provides a fresh isolated temporary SQLite database path."""
    return tmp_path / "test_session_nonces.db"


@pytest.fixture
def default_manager(temp_db_path: Path) -> NonceManager:
    """Provides a NonceManager instance with default 300s TTL."""
    manager = NonceManager(db_path=temp_db_path, ttl_seconds=300)
    yield manager
    manager.close()


# ==============================================================================
# TESTS: GENERATION & FORMAT
# ==============================================================================

def test_nonce_generation_format_and_entropy(default_manager: NonceManager):
    """
    Nonce must be 128 bits (16 bytes = 32 lowercase hex characters).
    Matches ^[0-9a-f]{32}$ exactly.
    """
    issued = default_manager.issue_nonce()

    assert isinstance(issued, IssuedNonce)
    assert isinstance(issued.nonce, str)
    assert len(issued.nonce) == 32
    assert NONCE_HEX_REGEX.match(issued.nonce) is not None
    assert issued.nonce == issued.nonce.lower()
    assert issued.ttl_seconds == 300
    assert "T" in issued.created_at
    assert "Z" in issued.created_at
    assert "T" in issued.expires_at
    assert "Z" in issued.expires_at


def test_nonce_uniqueness_across_many_generations(default_manager: NonceManager):
    """
    Generating 500 consecutive nonces must yield 500 distinct values.
    """
    issued_nonces = [default_manager.issue_nonce().nonce for _ in range(500)]
    unique_nonces = set(issued_nonces)

    assert len(unique_nonces) == 500


def test_issued_nonce_repr_redaction(default_manager: NonceManager):
    """
    IssuedNonce.__repr__ must mask the full nonce string to prevent log leakage.
    Should show prefix and suffix only (e.g. 'abcd...ef12').
    """
    issued = default_manager.issue_nonce()
    repr_str = repr(issued)

    expected_mask = f"{issued.nonce[:4]}...{issued.nonce[-4:]}"
    assert expected_mask in repr_str
    assert issued.nonce not in repr_str  # Full 32-char string must NOT be present
    assert "IssuedNonce" in repr_str
    assert "ttl_seconds=300" in repr_str


# ==============================================================================
# TESTS: PERSISTENCE ACROSS SESSIONS
# ==============================================================================

def test_nonce_persisted_across_manager_instances(temp_db_path: Path):
    """
    A nonce issued by one NonceManager instance must persist on disk in SQLite
    and be consumable by a completely separate NonceManager instance reading the same DB.
    """
    manager1 = NonceManager(db_path=temp_db_path, ttl_seconds=300)
    issued = manager1.issue_nonce()
    manager1.close()

    manager2 = NonceManager(db_path=temp_db_path, ttl_seconds=300)
    assert manager2.is_nonce_valid(issued.nonce) is True

    # Consuming on manager2 succeeds
    assert manager2.consume_nonce(issued.nonce) is True

    # After consumption, manager2 rejects duplicate
    assert manager2.is_nonce_valid(issued.nonce) is False
    with pytest.raises(ReplayedNonceError):
        manager2.consume_nonce(issued.nonce)
    manager2.close()


# ==============================================================================
# TESTS: ATOMIC CONSUMPTION & REPLAY PREVENTION
# ==============================================================================

def test_nonce_consumed_exactly_once(default_manager: NonceManager):
    """
    Valid nonce returns True on first consumption.
    Subsequent consumption raises ReplayedNonceError.
    """
    issued = default_manager.issue_nonce()
    nonce = issued.nonce

    # First consumption succeeds
    consumed = default_manager.consume_nonce(nonce)
    assert consumed is True

    # Immediate second consumption raises ReplayedNonceError
    with pytest.raises(ReplayedNonceError) as exc_info:
        default_manager.consume_nonce(nonce)

    assert "already been consumed" in str(exc_info.value).lower()
    assert issubclass(ReplayedNonceError, NonceReplayError)


def test_unknown_nonce_raises_unknown_nonce_error(default_manager: NonceManager):
    """
    A syntactically valid 32-hex nonce that was never issued must raise UnknownNonceError.
    """
    unissued_nonce = "abcdef0123456789abcdef0123456789"
    assert len(unissued_nonce) == 32

    with pytest.raises(UnknownNonceError) as exc_info:
        default_manager.consume_nonce(unissued_nonce)

    assert "not issued by this authority" in str(exc_info.value).lower()
    assert issubclass(UnknownNonceError, NonceReplayError)


def test_malformed_nonce_rejected(default_manager: NonceManager):
    """
    Malformed nonces must raise MalformedNonceError without querying or mutating the database.
    """
    malformed_cases = [
        "",                             # Empty
        "   ",                          # Whitespace
        "abcdef",                       # Too short (6 chars)
        "1234567890123456789012345678901",  # 31 chars
        "123456789012345678901234567890123", # 33 chars
        "1234567890123456789012345678901g", # Non-hex char 'g'
        "1234567890123456789012345678901-", # Non-hex char '-'
        None,                           # Non-string
        1234567890,                     # Integer
    ]

    for bad_nonce in malformed_cases:
        with pytest.raises(MalformedNonceError):
            default_manager.consume_nonce(bad_nonce)  # type: ignore


# ==============================================================================
# TESTS: TTL & EXPIRATION
# ==============================================================================

def test_nonce_expiration_enforcement(temp_db_path: Path):
    """
    A nonce consumed after its expiration timestamp must be rejected with ExpiredNonceError.
    """
    short_manager = NonceManager(db_path=temp_db_path, ttl_seconds=60)
    t0 = datetime(2026, 11, 21, 12, 0, 0, tzinfo=timezone.utc)

    # Issue nonce at t0 (expires at t0 + 60s)
    issued = short_manager.issue_nonce(current_time=t0)

    # At t0 + 30s: still valid
    assert short_manager.is_nonce_valid(issued.nonce, current_time=t0 + timedelta(seconds=30)) is True

    # At t0 + 61s: expired
    t_expired = t0 + timedelta(seconds=61)
    assert short_manager.is_nonce_valid(issued.nonce, current_time=t_expired) is False

    with pytest.raises(ExpiredNonceError) as exc_info:
        short_manager.consume_nonce(issued.nonce, current_time=t_expired)

    assert "expired" in str(exc_info.value).lower()
    short_manager.close()


def test_nonce_exact_ttl_boundary(temp_db_path: Path):
    """
    Verifies behavior around the boundary: valid at t0 + 59s, expired at t0 + 61s.
    """
    manager = NonceManager(db_path=temp_db_path, ttl_seconds=60)
    t0 = datetime(2026, 11, 21, 10, 0, 0, tzinfo=timezone.utc)

    issued = manager.issue_nonce(current_time=t0)

    # Valid and consumable at t0 + 59 seconds
    t_valid = t0 + timedelta(seconds=59)
    assert manager.consume_nonce(issued.nonce, current_time=t_valid) is True

    # Now that it's consumed, attempting at t0 + 61 raises ReplayedNonceError
    t_after = t0 + timedelta(seconds=61)
    with pytest.raises(ReplayedNonceError):
        manager.consume_nonce(issued.nonce, current_time=t_after)

    manager.close()


def test_invalid_ttl_configuration(temp_db_path: Path):
    """
    Initializing NonceManager with non-positive TTL must raise ValueError.
    """
    with pytest.raises(ValueError, match="positive integer"):
        NonceManager(db_path=temp_db_path, ttl_seconds=0)

    with pytest.raises(ValueError, match="positive integer"):
        NonceManager(db_path=temp_db_path, ttl_seconds=-10)


# ==============================================================================
# TESTS: CLEANUP OF EXPIRED NONCES
# ==============================================================================

def test_cleanup_expired_nonces_preserves_active(temp_db_path: Path):
    """
    cleanup_expired_nonces deletes expired records and preserves active unexpired records.
    """
    manager = NonceManager(db_path=temp_db_path, ttl_seconds=60)
    t0 = datetime(2026, 11, 21, 12, 0, 0, tzinfo=timezone.utc)

    # Issue 3 nonces at t0 (expire at t0 + 60s)
    n1 = manager.issue_nonce(current_time=t0).nonce
    n2 = manager.issue_nonce(current_time=t0).nonce
    n3 = manager.issue_nonce(current_time=t0).nonce

    # Consume n1 at t0 + 10s
    assert manager.consume_nonce(n1, current_time=t0 + timedelta(seconds=10)) is True

    # Advance time to t0 + 100s: n1, n2, n3 are all past their expires_at (t0 + 60s)
    t_future = t0 + timedelta(seconds=100)

    # Issue 2 fresh nonces at t_future (expire at t_future + 60s = t0 + 160s)
    active1 = manager.issue_nonce(current_time=t_future).nonce
    active2 = manager.issue_nonce(current_time=t_future).nonce

    # Run cleanup at t_future
    deleted_count = manager.cleanup_expired_nonces(current_time=t_future)

    # Exactly the 3 expired nonces (n1, n2, n3) must be deleted
    assert deleted_count == 3

    # Active nonces must still exist and be consumable at t_future + 10s
    t_active_consume = t_future + timedelta(seconds=10)
    assert manager.is_nonce_valid(active1, current_time=t_active_consume) is True
    assert manager.consume_nonce(active1, current_time=t_active_consume) is True

    assert manager.is_nonce_valid(active2, current_time=t_active_consume) is True
    assert manager.consume_nonce(active2, current_time=t_active_consume) is True

    # Attempting to query or consume deleted nonces raises UnknownNonceError
    with pytest.raises(UnknownNonceError):
        manager.consume_nonce(n1, current_time=t_active_consume)

    with pytest.raises(UnknownNonceError):
        manager.consume_nonce(n2, current_time=t_active_consume)

    manager.close()


# ==============================================================================
# TESTS: CONCURRENCY & THREAD SAFETY
# ==============================================================================

def test_concurrent_consumption_allows_exactly_one_winner(default_manager: NonceManager):
    """
    When 20 concurrent threads race to consume the SAME nonce simultaneously,
    exactly ONE thread must succeed (return True), and all 19 other threads
    must receive ReplayedNonceError.
    """
    issued = default_manager.issue_nonce()
    target_nonce = issued.nonce

    num_threads = 20
    results = []
    errors = []
    barrier = threading.Barrier(num_threads)

    def worker():
        try:
            # Wait for all threads to be ready before firing simultaneously
            barrier.wait(timeout=5.0)
            success = default_manager.consume_nonce(target_nonce)
            results.append(success)
        except ReplayedNonceError as e:
            errors.append(e)
        except Exception as e:
            errors.append(e)

    threads = [threading.Thread(target=worker) for _ in range(num_threads)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    # Exactly 1 success
    assert len(results) == 1
    assert results[0] is True

    # Exactly 19 ReplayedNonceErrors
    assert len(errors) == num_threads - 1
    for err in errors:
        assert isinstance(err, ReplayedNonceError)


def test_concurrent_nonce_issuance_safety(default_manager: NonceManager):
    """
    Multiple concurrent threads issuing nonces simultaneously must all succeed
    without database locks or collision.
    """
    num_threads = 10
    nonces_per_thread = 20
    total_expected = num_threads * nonces_per_thread
    all_issued = []
    lock = threading.Lock()

    def worker():
        thread_nonces = []
        for _ in range(nonces_per_thread):
            issued = default_manager.issue_nonce()
            thread_nonces.append(issued.nonce)
        with lock:
            all_issued.extend(thread_nonces)

    with ThreadPoolExecutor(max_workers=num_threads) as executor:
        futures = [executor.submit(worker) for _ in range(num_threads)]
        for f in as_completed(futures):
            f.result()

    assert len(all_issued) == total_expected
    assert len(set(all_issued)) == total_expected


def test_multi_instance_sharing_same_db_concurrency(temp_db_path: Path):
    """
    Two independent NonceManager instances accessing the same SQLite database file
    concurrently race to consume the same nonce. Exactly one must succeed.
    """
    manager_a = NonceManager(db_path=temp_db_path, ttl_seconds=300)
    manager_b = NonceManager(db_path=temp_db_path, ttl_seconds=300)

    issued = manager_a.issue_nonce()
    target_nonce = issued.nonce

    results = []
    errors = []
    barrier = threading.Barrier(2)

    def consume_on(mgr: NonceManager):
        try:
            barrier.wait(timeout=5.0)
            res = mgr.consume_nonce(target_nonce)
            results.append(res)
        except Exception as e:
            errors.append(e)

    t1 = threading.Thread(target=consume_on, args=(manager_a,))
    t2 = threading.Thread(target=consume_on, args=(manager_b,))
    t1.start()
    t2.start()
    t1.join()
    t2.join()

    manager_a.close()
    manager_b.close()

    assert len(results) == 1
    assert results[0] is True
    assert len(errors) == 1
    assert isinstance(errors[0], ReplayedNonceError)


# ==============================================================================
# TESTS: PRIVACY & SCHEMA PURITY
# ==============================================================================

def test_database_schema_contains_zero_pii_or_secrets(temp_db_path: Path):
    """
    Inspects SQLite table schema. Confirms session_nonces has only:
    ['nonce', 'created_at', 'expires_at', 'is_consumed', 'consumed_at'].
    Zero vehicle registration numbers, plates, secrets, or preimages.
    """
    manager = NonceManager(db_path=temp_db_path)
    manager.issue_nonce()

    # Query sqlite_master table columns directly
    raw_conn = sqlite3.connect(str(temp_db_path))
    cursor = raw_conn.execute("PRAGMA table_info(session_nonces);")
    columns = [row[1] for row in cursor.fetchall()]
    raw_conn.close()
    manager.close()

    expected_columns = {"nonce", "created_at", "expires_at", "is_consumed", "consumed_at"}
    actual_columns = set(columns)

    assert actual_columns == expected_columns

    # Explicitly check forbidden terms
    forbidden = ["plate", "reg", "registration", "secret", "preimage", "salt", "owner", "vehicle"]
    for col in columns:
        for f in forbidden:
            assert f not in col.lower()


# ==============================================================================
# TESTS: READ-ONLY VALIDITY CHECK
# ==============================================================================

def test_is_nonce_valid_read_only_semantics(default_manager: NonceManager):
    """
    is_nonce_valid queries status without changing state or marking nonce consumed.
    """
    issued = default_manager.issue_nonce()

    # Multiple queries report True
    assert default_manager.is_nonce_valid(issued.nonce) is True
    assert default_manager.is_nonce_valid(issued.nonce) is True

    # Still consumable
    assert default_manager.consume_nonce(issued.nonce) is True

    # Now False
    assert default_manager.is_nonce_valid(issued.nonce) is False

    # False for invalid nonces
    assert default_manager.is_nonce_valid("invalid-nonce") is False
    assert default_manager.is_nonce_valid("") is False
    assert default_manager.is_nonce_valid("0123456789abcdef0123456789abcdef") is False  # unissued

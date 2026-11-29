"""
Isolated SQLite database engine, WAL concurrency, schema versioning, and backup utilities
for SecureVVerify Gateway (SecureVVerify/backend/gateway.db).
"""

import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import declarative_base, sessionmaker, Session

from backend.gateway.config import get_gateway_settings


GatewayBase = declarative_base()

CURRENT_SCHEMA_VERSION = 2


def _add_column_if_missing(conn, table_name: str, column_name: str, column_sql: str) -> None:
    existing_cols = {
        row[1] for row in conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
    }
    if column_name not in existing_cols:
        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_sql}"))


def create_gateway_engine(database_url: Optional[str] = None) -> Engine:
    """Create an isolated SQLAlchemy engine with SQLite WAL concurrency pragmas."""
    url = database_url or get_gateway_settings().gateway_database_url
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=connect_args, echo=False, pool_pre_ping=True)

    if url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragmas(dbapi_conn, _connection_record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA busy_timeout=5000;")
            cursor.execute("PRAGMA temp_store=MEMORY;")
            cursor.execute("PRAGMA cache_size=-16000;")
            cursor.close()

    return engine


def create_session_factory(engine: Engine) -> sessionmaker:
    return sessionmaker(autocommit=False, autoflush=False, bind=engine)


def run_gateway_migrations(engine: Engine) -> int:
    """
    Idempotent schema migration runner.
    Preserves existing gateway.db data across application upgrades and records applied versions.
    """
    # Ensure ORM models are imported before create_all
    import backend.gateway.models  # noqa: F401

    GatewayBase.metadata.create_all(bind=engine)

    with engine.begin() as conn:
        # Additive column migrations (safe on existing gateway.db; preserves all rows)
        _add_column_if_missing(conn, "users", "approver_slot", "INTEGER")
        _add_column_if_missing(conn, "users", "wallet_address", "VARCHAR(64)")

        _add_column_if_missing(conn, "verification_logs", "verification_id", "VARCHAR(128)")
        _add_column_if_missing(conn, "verification_logs", "proposal_id", "VARCHAR(128)")
        _add_column_if_missing(conn, "verification_logs", "operation_hash", "VARCHAR(128)")
        _add_column_if_missing(conn, "verification_logs", "approval_count", "INTEGER NOT NULL DEFAULT 0")
        _add_column_if_missing(conn, "verification_logs", "required_approvals", "INTEGER NOT NULL DEFAULT 2")
        _add_column_if_missing(conn, "verification_logs", "blockchain_block_number", "INTEGER")
        _add_column_if_missing(conn, "verification_logs", "blockchain_contract_address", "VARCHAR(64)")
        _add_column_if_missing(conn, "verification_logs", "blockchain_error_code", "VARCHAR(64)")

        # Enforce at most one RTO_ADMIN account at the database level
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_single_rto_admin "
                "ON users(role) WHERE role = 'RTO_ADMIN';"
            )
        )
        # Enforce unique approver slots and unique bound wallet addresses across RTO_APPROVER accounts
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_unique_approver_slot "
                "ON users(approver_slot) WHERE approver_slot IS NOT NULL;"
            )
        )
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_unique_approver_wallet "
                "ON users(lower(wallet_address)) WHERE wallet_address IS NOT NULL;"
            )
        )
        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_users_approver_slot ON users(approver_slot);")
        )
        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_verification_logs_proposal_id ON verification_logs(proposal_id);")
        )
        conn.execute(
            text("CREATE INDEX IF NOT EXISTS ix_verification_logs_verification_id ON verification_logs(verification_id);")
        )
        # Enforce idempotency per user when idempotency_key is provided
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_verification_logs_user_idemp "
                "ON verification_logs(user_id, idempotency_key) "
                "WHERE idempotency_key IS NOT NULL;"
            )
        )

        applied = conn.execute(
            text("SELECT MAX(version) FROM schema_migrations")
        ).scalar()
        current = int(applied or 0)

        if current < 1:
            conn.execute(
                text(
                    "INSERT INTO schema_migrations (version, description, applied_at) "
                    "VALUES (:ver, :desc, :ts)"
                ),
                {
                    "ver": 1,
                    "desc": "Initial gateway schema: users, user_sessions, verification_logs, idempotency_cache",
                    "ts": datetime.now(timezone.utc).isoformat(),
                },
            )
            current = 1

        if current < 2:
            conn.execute(
                text(
                    "INSERT INTO schema_migrations (version, description, applied_at) "
                    "VALUES (:ver, :desc, :ts)"
                ),
                {
                    "ver": 2,
                    "desc": "Add RTO_APPROVER identity/wallet bindings, verification_logs Person 4 metadata, and governance_audit_logs",
                    "ts": datetime.now(timezone.utc).isoformat(),
                },
            )
            current = 2

        if engine.url.drivername.startswith("sqlite"):
            conn.execute(text(f"PRAGMA user_version = {current};"))

    return current


def check_gateway_db_health(db: Session) -> bool:
    """Verify gateway.db connectivity and schema availability."""
    try:
        db.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def backup_gateway_sqlite(source_path: Path, backup_path: Path) -> Path:
    """Perform a consistent online SQLite WAL backup using sqlite3.Connection.backup()."""
    if not source_path.exists():
        raise FileNotFoundError(f"Gateway database not found at {source_path}")
    backup_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(str(source_path)) as src_conn:
        with sqlite3.connect(str(backup_path)) as dst_conn:
            src_conn.backup(dst_conn)
    return backup_path


def verify_sqlite_integrity(db_path: Path) -> bool:
    """Run SQLite PRAGMA integrity_check on a database or backup file."""
    if not db_path.exists():
        return False
    with sqlite3.connect(str(db_path)) as conn:
        res = conn.execute("PRAGMA integrity_check;").fetchone()
        return bool(res and res[0] == "ok")

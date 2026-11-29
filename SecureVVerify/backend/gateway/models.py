"""
SQLAlchemy models for SecureVVerify Gateway (isolated in gateway.db).
Raw vehicle registration numbers, passwords, API keys, and JWT secrets are NEVER stored.
"""

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from backend.gateway.database import GatewayBase


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SchemaMigration(GatewayBase):
    __tablename__ = "schema_migrations"

    version = Column(Integer, primary_key=True)
    description = Column(String(255), nullable=False)
    applied_at = Column(String(64), nullable=False)


class User(GatewayBase):
    __tablename__ = "users"

    id = Column(String(64), primary_key=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, index=True)  # VERIFIER | RTO_ADMIN | RTO_APPROVER
    approver_slot = Column(Integer, nullable=True, index=True)  # 1 | 2 | 3 (RTO_APPROVER only)
    wallet_address = Column(String(64), nullable=True)  # Bound Ethereum address (never private key)
    status = Column(String(32), nullable=False, default="ACTIVE", index=True)  # ACTIVE | DISABLED
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")


class UserSession(GatewayBase):
    __tablename__ = "user_sessions"

    jti = Column(String(64), primary_key=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    role = Column(String(32), nullable=False)
    csrf_secret = Column(String(64), nullable=False)
    issued_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    absolute_expires_at = Column(DateTime(timezone=True), nullable=False)
    is_revoked = Column(Boolean, default=False, nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="sessions")


class VerificationLog(GatewayBase):
    __tablename__ = "verification_logs"

    id = Column(String(64), primary_key=True)
    correlation_id = Column(String(64), unique=True, index=True, nullable=False)
    idempotency_key = Column(String(128), nullable=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True)
    actor_email = Column(String(255), nullable=True)
    masked_plate = Column(String(64), nullable=False)
    verification_type = Column(String(16), nullable=False, index=True)  # OCR | MANUAL
    classification = Column(String(64), nullable=False, index=True)
    verification_status = Column(String(32), nullable=False, index=True)
    processing_status = Column(String(32), nullable=False, index=True)  # COMPLETED | FAILED
    failure_source = Column(String(64), nullable=True)
    http_status = Column(Integer, nullable=False, default=200)
    message = Column(String(512), nullable=False)
    ocr_confidence = Column(Float, nullable=True)

    # Person 3 cryptographic metadata (null when ineligible / upstream failed)
    hmac_protected_id = Column(String(128), nullable=True)
    sha256_commitment = Column(String(128), nullable=True)
    session_nonce = Column(String(128), nullable=True)
    nonce_consumed = Column(Boolean, nullable=True)
    encrypted_audit_status = Column(String(64), nullable=False, default="UNAVAILABLE")

    # Person 4 blockchain status (PENDING until Person 4 is genuinely integrated)
    verification_id = Column(String(128), nullable=True, index=True)
    proposal_id = Column(String(128), nullable=True, index=True)
    operation_hash = Column(String(128), nullable=True)
    approval_count = Column(Integer, nullable=False, default=0)
    required_approvals = Column(Integer, nullable=False, default=2)
    blockchain_status = Column(String(32), nullable=False, default="PENDING")
    blockchain_tx_hash = Column(String(128), nullable=True)
    blockchain_block_number = Column(Integer, nullable=True)
    blockchain_contract_address = Column(String(64), nullable=True)
    blockchain_error_code = Column(String(64), nullable=True)
    blockchain_confirmed = Column(Boolean, nullable=False, default=False)

    source_timestamp = Column(String(64), nullable=True)
    verified_at = Column(DateTime(timezone=True), default=utc_now, index=True, nullable=False)


class GovernanceAuditLog(GatewayBase):
    __tablename__ = "governance_audit_logs"

    id = Column(String(64), primary_key=True)
    proposal_id = Column(String(128), nullable=True, index=True)
    verification_id = Column(String(128), nullable=True, index=True)
    correlation_id = Column(String(64), nullable=True, index=True)
    action = Column(String(64), nullable=False, index=True)
    actor_user_id = Column(String(64), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_email = Column(String(255), nullable=True)
    actor_role = Column(String(32), nullable=False)
    approver_slot = Column(Integer, nullable=True)
    wallet_address = Column(String(64), nullable=True)
    transaction_hash = Column(String(128), nullable=True)
    block_number = Column(Integer, nullable=True)
    blockchain_status = Column(String(32), nullable=True)
    details = Column(String(512), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, index=True, nullable=False)


class IdempotencyCache(GatewayBase):
    __tablename__ = "idempotency_cache"

    user_id = Column(String(64), primary_key=True)
    idempotency_key = Column(String(128), primary_key=True)
    endpoint = Column(String(64), nullable=False)
    status_code = Column(Integer, nullable=False)
    response_json = Column(Text, nullable=False)
    is_error = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

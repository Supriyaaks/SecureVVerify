from sqlalchemy import Column, Integer, String, DateTime, Boolean
from sqlalchemy.sql import func
from backend.db.database import Base

class Registration(Base):
    """
    Vehicle registration record stored off-chain.
    Indexed by normalized registration number and salted SHA-256 protected identifier.
    Does NOT store sensitive private keys, authentication secrets, or unhashed identifiers.
    """
    __tablename__ = "registrations"

    id = Column(Integer, primary_key=True, index=True)
    registration_number = Column(String(32), nullable=False)
    normalized_registration_number = Column(String(32), unique=True, index=True, nullable=False)
    protected_identifier = Column(String(64), unique=True, index=True, nullable=False)
    status = Column(String(20), nullable=False, default="ACTIVE", index=True) # ACTIVE, SUSPENDED, REVOKED, PENDING
    vehicle_class = Column(String(32), nullable=True) # LMV, MCWG, MCWOG, HMV, EV_LMV, COMMERCIAL
    fuel_type = Column(String(32), nullable=True) # Petrol, Diesel, Electric, CNG, Hybrid
    issuing_rto = Column(String(128), nullable=True)
    registration_date = Column(String(32), nullable=True)
    fitness_expiry = Column(String(32), nullable=True)
    owner_category = Column(String(32), nullable=True) # INDIVIDUAL, COMMERCIAL, STATE_TRANS
    registration_reference = Column(String(64), unique=True, index=True, nullable=False)
    on_chain_registered = Column(Boolean, default=False, nullable=False)
    tx_hash = Column(String(128), nullable=True)
    blockchain_status = Column(String(32), default="OFF_CHAIN_SAVED", nullable=False)
    is_flagged_for_review = Column(Boolean, default=False, nullable=False)
    flag_reason = Column(String(255), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class AuditLog(Base):
    """
    Application-level audit trail.
    Records events without storing raw registration numbers, passwords, or cryptographic secrets.
    """
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    event_type = Column(String(64), nullable=False, index=True)
    request_reference = Column(String(64), index=True, nullable=True)
    actor_role = Column(String(32), nullable=False, default="PUBLIC_VERIFIER")
    actor_id = Column(String(64), nullable=True)
    status = Column(String(32), nullable=False, default="SUCCESS")
    details = Column(String(512), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class Nonce(Base):
    """
    Nonce records for replay protection on administrative and sensitive operations.
    """
    __tablename__ = "nonces"

    id = Column(Integer, primary_key=True, index=True)
    request_reference = Column(String(64), index=True, nullable=False)
    actor_id = Column(String(64), index=True, nullable=True) # Bound officer or actor
    nonce_hash = Column(String(64), index=True, nullable=False)
    is_used = Column(Boolean, default=False, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class GovernanceProposalRecord(Base):
    """
    Tracks multi-approval proposals for status changes (e.g. Revocation, Suspension).
    Corresponds to Governance.sol 2-of-3 multi-signature workflows.
    """
    __tablename__ = "governance_proposals"

    id = Column(Integer, primary_key=True, index=True)
    on_chain_proposal_id = Column(Integer, nullable=True, index=True)
    registration_reference = Column(String(64), index=True, nullable=False)
    protected_identifier = Column(String(64), index=True, nullable=False)
    registration_number = Column(String(32), nullable=False)
    action_type = Column(String(64), nullable=False) # STATUS_REVOCATION, STATUS_SUSPENSION, STATUS_ACTIVATION
    proposed_by = Column(String(64), nullable=False)
    proposer_role = Column(String(32), nullable=False)
    current_status = Column(String(32), nullable=False)
    proposed_status = Column(String(32), nullable=False)
    justification = Column(String(512), nullable=False)
    required_approvals = Column(Integer, default=2, nullable=False)
    total_approvers = Column(Integer, default=3, nullable=False)
    approvals = Column(String(255), default="[]", nullable=False) # JSON array of voter IDs
    rejections = Column(String(255), default="[]", nullable=False)
    status = Column(String(32), default="PENDING", nullable=False) # PENDING, APPROVED, REJECTED, EXECUTED
    tx_hash = Column(String(128), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

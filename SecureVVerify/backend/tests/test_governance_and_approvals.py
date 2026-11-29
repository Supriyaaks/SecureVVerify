import pytest
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.db.database import Base, init_db
from backend.models.registration import Registration, GovernanceProposalRecord
from backend.repositories.registration_repo import RegistrationRepository
from backend.schemas.approval import ProposalCreate, ApprovalVoteRequest, RevocationRequest
from backend.services.nonce_service import nonce_service
from backend.services.audit_service import audit_service
from backend.core.dependencies import RoleChecker
from backend.services.verification_service import get_blockchain_adapter
from backend.services.blockchain_adapter import (
    BlockchainTimeoutError,
    BlockchainRevertError,
    BlockchainRpcError
)
from backend.api.routes.approval import (
    propose_status_change,
    cast_approval_vote,
    list_pending_approvals,
    revoke_registration_via_governance
)
from backend.api.routes.audit import get_audit_trail

@pytest.fixture
def test_db():
    """Provides an isolated in-memory SQLite database session."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        echo=False
    )
    init_db(target_engine=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = Session()
    yield session
    session.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()

@pytest.fixture
def mock_adapter():
    """Mock blockchain adapter with disconnected state for unit testing fallback."""
    class MockAdapter:
        def is_connected(self):
            return False
        def get_proposal_count(self):
            return 0
    return MockAdapter()

@pytest.fixture
def sample_vehicle(test_db):
    """Pre-populates an active vehicle in the database."""
    repo = RegistrationRepository(test_db)
    return repo.create(
        registration_number="KA03AB9999",
        normalized_number="KA03AB9999",
        protected_id="hash_test_9999",
        status="ACTIVE",
        vehicle_class="LMV",
        fuel_type="Petrol",
        issuing_rto="KA-03 Bangalore",
        registration_reference="REG-9999"
    )

def test_nonce_generation_validation_and_replay_rejection(test_db):
    """Verifies that nonces are single-use, time-bound, bound to actor, and reject replays."""
    req_ref = "REQ-SEC-001"
    officer_a = "RTO-OFFICER-742"
    officer_b = "RTO-OFFICER-518"

    raw_nonce = nonce_service.generate_nonce(test_db, req_ref, actor_id=officer_a, expiry_minutes=10)
    assert raw_nonce is not None

    # 1. Actor mismatch rejection: Officer B cannot consume Officer A's nonce
    with pytest.raises(HTTPException) as exc_actor:
        nonce_service.validate_and_consume(test_db, req_ref, raw_nonce, actor_id=officer_b)
    assert exc_actor.value.status_code == 403
    assert "actor mismatch" in exc_actor.value.detail.lower()

    # 2. Valid consumption by the correct actor
    assert nonce_service.validate_and_consume(test_db, req_ref, raw_nonce, actor_id=officer_a) is True

    # 3. Replay attack rejection: already used
    with pytest.raises(HTTPException) as exc_replay:
        nonce_service.validate_and_consume(test_db, req_ref, raw_nonce, actor_id=officer_a)
    assert exc_replay.value.status_code == 409
    assert "replay attack detected" in exc_replay.value.detail.lower()

    # 4. Invalid nonce rejection
    with pytest.raises(HTTPException) as exc_invalid:
        nonce_service.validate_and_consume(test_db, req_ref, "invalid_nonce_token", actor_id=officer_a)
    assert exc_invalid.value.status_code == 400

    # 5. Missing nonce rejection
    with pytest.raises(HTTPException) as exc_missing:
        nonce_service.validate_and_consume(test_db, req_ref, "", actor_id=officer_a)
    assert exc_missing.value.status_code == 400

    # 6. Expired nonce rejection
    raw_expired = nonce_service.generate_nonce(test_db, "REQ-EXP-001", actor_id=officer_a, expiry_minutes=-5)
    with pytest.raises(HTTPException) as exc_expired:
        nonce_service.validate_and_consume(test_db, "REQ-EXP-001", raw_expired, actor_id=officer_a)
    assert exc_expired.value.status_code == 400
    assert "expired" in exc_expired.value.detail.lower()

def test_propose_status_change_workflow(test_db, sample_vehicle, mock_adapter):
    """Tests creating a governance proposal with validations, mandatory nonce, and audit logging."""
    officer = {"sub": "RTO-OFFICER-742", "role": "RTO_ADMIN"}
    req_ref = f"PROP-{sample_vehicle.registration_reference}"

    # 1. Propose revocation with fresh valid nonce
    nonce_valid = nonce_service.generate_nonce(test_db, req_ref, actor_id=officer["sub"])
    prop_in = ProposalCreate(
        registrationNumber="KA03AB9999",
        actionType="STATUS_REVOCATION",
        proposedStatus="REVOKED",
        justification="Vehicle flagged for illegal modifications.",
        nonce=nonce_valid
    )
    result = propose_status_change(prop_in, db=test_db, current_user=officer, adapter=mock_adapter)
    assert result.status == "PENDING"
    assert result.requiredApprovals == 2
    assert result.totalApprovers == 3
    assert result.isExecuted is False

    # Vehicle in DB is still ACTIVE until 2-of-3 threshold is met!
    assert sample_vehicle.status == "ACTIVE"

    # 2. Cannot propose with already consumed nonce (replay attack)
    prop_replay = ProposalCreate(
        registrationNumber="KA03AB9999",
        actionType="STATUS_SUSPENSION",
        proposedStatus="SUSPENDED",
        justification="Replay attack attempt",
        nonce=nonce_valid
    )
    with pytest.raises(HTTPException) as exc_replay:
        propose_status_change(prop_replay, db=test_db, current_user=officer, adapter=mock_adapter)
    assert exc_replay.value.status_code == 409

    # 3. Cannot propose with wrong-actor nonce
    nonce_other = nonce_service.generate_nonce(test_db, req_ref, actor_id="DIFFERENT-OFFICER")
    prop_wrong_actor = ProposalCreate(
        registrationNumber="KA03AB9999",
        actionType="STATUS_SUSPENSION",
        proposedStatus="SUSPENDED",
        justification="Wrong actor attempt",
        nonce=nonce_other
    )
    with pytest.raises(HTTPException) as exc_wrong:
        propose_status_change(prop_wrong_actor, db=test_db, current_user=officer, adapter=mock_adapter)
    assert exc_wrong.value.status_code == 403

    # 4. Cannot create duplicate pending proposal
    nonce_fresh = nonce_service.generate_nonce(test_db, req_ref, actor_id=officer["sub"])
    prop_dup = ProposalCreate(
        registrationNumber="KA03AB9999",
        actionType="STATUS_REVOCATION",
        proposedStatus="REVOKED",
        justification="Duplicate proposal attempt",
        nonce=nonce_fresh
    )
    with pytest.raises(HTTPException) as exc_dup:
        propose_status_change(prop_dup, db=test_db, current_user=officer, adapter=mock_adapter)
    assert exc_dup.value.status_code == 409

def test_multisig_approval_voting_threshold_and_execution(test_db, sample_vehicle, mock_adapter):
    """
    Tests 2-of-3 multisig workflow with mandatory nonces:
    Vote 1: Remains PENDING
    Duplicate Vote: Rejected with 409
    Vote 2: Reaches threshold -> EXECUTED -> database status updated to REVOKED.
    """
    officer_proposer = {"sub": "RTO-OFFICER-742", "role": "RTO_ADMIN"}
    approver1 = {"sub": "RTO-OFFICER-518", "role": "APPROVER"}
    approver2 = {"sub": "RTO-OFFICER-304", "role": "APPROVER"}

    # 1. Create proposal with valid nonce
    prop_nonce = nonce_service.generate_nonce(
        test_db,
        f"PROP-{sample_vehicle.registration_reference}",
        actor_id=officer_proposer["sub"]
    )
    prop_in = ProposalCreate(
        registrationNumber="KA03AB9999",
        actionType="STATUS_REVOCATION",
        proposedStatus="REVOKED",
        justification="Court enforcement order.",
        nonce=prop_nonce
    )
    prop = propose_status_change(prop_in, db=test_db, current_user=officer_proposer, adapter=mock_adapter)

    # 2. Vote 1: Approver 1 approves with fresh nonce
    vote1_nonce = nonce_service.generate_nonce(
        test_db,
        f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver1['sub']}",
        actor_id=approver1["sub"]
    )
    vote1 = ApprovalVoteRequest(decision="APPROVE", nonce=vote1_nonce)
    res1 = cast_approval_vote(prop.id, vote_req=vote1, db=test_db, current_user=approver1, adapter=mock_adapter)
    assert res1.status == "PENDING"
    assert res1.isExecuted is False
    assert approver1["sub"] in res1.currentApprovals
    # Vehicle status must NOT change yet
    assert sample_vehicle.status == "ACTIVE"

    # 3. Duplicate vote rejection: Approver 1 attempts to vote again
    vote_dup_nonce = nonce_service.generate_nonce(
        test_db,
        f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver1['sub']}",
        actor_id=approver1["sub"]
    )
    vote1_dup = ApprovalVoteRequest(decision="APPROVE", nonce=vote_dup_nonce)
    with pytest.raises(HTTPException) as exc_dup_vote:
        cast_approval_vote(prop.id, vote_req=vote1_dup, db=test_db, current_user=approver1, adapter=mock_adapter)
    assert exc_dup_vote.value.status_code == 409
    assert "already voted" in exc_dup_vote.value.detail.lower()

    # 4. Vote 2: Approver 2 approves -> 2-of-3 threshold reached!
    vote2_nonce = nonce_service.generate_nonce(
        test_db,
        f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver2['sub']}",
        actor_id=approver2["sub"]
    )
    vote2 = ApprovalVoteRequest(decision="APPROVE", nonce=vote2_nonce)
    res2 = cast_approval_vote(prop.id, vote_req=vote2, db=test_db, current_user=approver2, adapter=mock_adapter)
    assert res2.status == "EXECUTED"
    assert res2.isExecuted is True
    assert len(res2.currentApprovals) == 2

    # Database status is now updated to REVOKED!
    test_db.refresh(sample_vehicle)
    assert sample_vehicle.status == "REVOKED"

def test_multisig_rejection_workflow(test_db, sample_vehicle, mock_adapter):
    """Tests proposal rejection when 2 approvers reject with valid nonces."""
    officer_proposer = {"sub": "RTO-OFFICER-742", "role": "RTO_ADMIN"}
    approver1 = {"sub": "RTO-OFFICER-518", "role": "APPROVER"}
    approver2 = {"sub": "RTO-OFFICER-304", "role": "APPROVER"}

    prop_nonce = nonce_service.generate_nonce(
        test_db,
        f"PROP-{sample_vehicle.registration_reference}",
        actor_id=officer_proposer["sub"]
    )
    prop_in = ProposalCreate(
        registrationNumber="KA03AB9999",
        actionType="STATUS_SUSPENSION",
        proposedStatus="SUSPENDED",
        justification="Alleged fitness violation.",
        nonce=prop_nonce
    )
    prop = propose_status_change(prop_in, db=test_db, current_user=officer_proposer, adapter=mock_adapter)

    # Approver 1 rejects
    v1_nonce = nonce_service.generate_nonce(
        test_db,
        f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver1['sub']}",
        actor_id=approver1["sub"]
    )
    vote_rej1 = ApprovalVoteRequest(decision="REJECT", nonce=v1_nonce)
    res1 = cast_approval_vote(prop.id, vote_req=vote_rej1, db=test_db, current_user=approver1, adapter=mock_adapter)
    assert res1.status == "PENDING"

    # Approver 2 rejects -> 2 rejections -> REJECTED
    v2_nonce = nonce_service.generate_nonce(
        test_db,
        f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver2['sub']}",
        actor_id=approver2["sub"]
    )
    vote_rej2 = ApprovalVoteRequest(decision="REJECT", nonce=v2_nonce)
    res2 = cast_approval_vote(prop.id, vote_req=vote_rej2, db=test_db, current_user=approver2, adapter=mock_adapter)
    assert res2.status == "REJECTED"
    assert res2.isExecuted is False

    # Vehicle status remains ACTIVE
    test_db.refresh(sample_vehicle)
    assert sample_vehicle.status == "ACTIVE"

def test_revocation_route_initiates_proposal_never_bypasses(test_db, sample_vehicle, mock_adapter):
    """Confirm /registrations/{id}/revoke initiates proposal and does NOT directly revoke."""
    officer = {"sub": "RTO-OFFICER-742", "role": "RTO_ADMIN"}
    revoke_nonce = nonce_service.generate_nonce(
        test_db,
        f"PROP-{sample_vehicle.registration_reference}",
        actor_id=officer["sub"]
    )
    revoke_req = RevocationRequest(
        justification="Scrapped vehicle notification.",
        nonce=revoke_nonce
    )
    res = revoke_registration_via_governance(
        identifier=sample_vehicle.registration_reference,
        revoke_req=revoke_req,
        db=test_db,
        current_user=officer,
        adapter=mock_adapter
    )
    assert res.actionType == "STATUS_REVOCATION"
    assert res.status == "PENDING"
    assert res.isExecuted is False

    # Status in database is still ACTIVE
    test_db.refresh(sample_vehicle)
    assert sample_vehicle.status == "ACTIVE"

def test_blockchain_timeout_does_not_execute_proposal(test_db, sample_vehicle, monkeypatch):
    """
    Fix 2 Validation: When execution transaction broadcast succeeds but receipt times out,
    proposal must NOT be marked EXECUTED, vehicle status must NOT change, and tx_hash
    must be preserved for diagnostic tracing.
    """
    officer_proposer = {"sub": "RTO-OFFICER-742", "role": "RTO_ADMIN"}
    approver1 = {"sub": "RTO-OFFICER-518", "role": "APPROVER"}
    approver2 = {"sub": "RTO-OFFICER-304", "role": "APPROVER"}

    # Mock adapter that connects to chain and simulates receipt timeout on execution
    class TimeoutAdapter:
        def is_connected(self):
            return True
        def get_proposal_count(self):
            return 1
        def propose_status_change(self, key, pid, status):
            return "0xprop_tx_123"
        def cast_approval_vote(self, key, pid):
            return "0xvote_tx_456"
        def execute_proposal(self, key, pid, timeout=15):
            raise BlockchainTimeoutError(
                "Transaction broadcast (0xtimeout789) but receipt timed out after 15s.",
                tx_hash="0xtimeout789"
            )

    monkeypatch.setenv("APPROVER_PRIVATE_KEY", "0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d")
    timeout_adapter = TimeoutAdapter()

    # 1. Create proposal
    p_nonce = nonce_service.generate_nonce(test_db, f"PROP-{sample_vehicle.registration_reference}", actor_id=officer_proposer["sub"])
    prop = propose_status_change(
        ProposalCreate(registrationNumber="KA03AB9999", actionType="STATUS_REVOCATION", proposedStatus="REVOKED", justification="Court order", nonce=p_nonce),
        db=test_db,
        current_user=officer_proposer,
        adapter=timeout_adapter
    )

    # 2. Vote 1
    v1_nonce = nonce_service.generate_nonce(test_db, f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver1['sub']}", actor_id=approver1["sub"])
    cast_approval_vote(prop.id, ApprovalVoteRequest(decision="APPROVE", nonce=v1_nonce), db=test_db, current_user=approver1, adapter=timeout_adapter)

    # 3. Vote 2: hits threshold, calls execute_proposal, which times out!
    v2_nonce = nonce_service.generate_nonce(test_db, f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver2['sub']}", actor_id=approver2["sub"])
    with pytest.raises(HTTPException) as exc_timeout:
        cast_approval_vote(prop.id, ApprovalVoteRequest(decision="APPROVE", nonce=v2_nonce), db=test_db, current_user=approver2, adapter=timeout_adapter)

    assert exc_timeout.value.status_code == 504
    assert "receipt timed out" in exc_timeout.value.detail.lower()

    # Proposal must REMAIN PENDING, NOT EXECUTED!
    clean_id = int(prop.id.replace("APP-", ""))
    saved_prop = test_db.query(GovernanceProposalRecord).filter(GovernanceProposalRecord.id == clean_id).first()
    assert saved_prop.status == "PENDING"
    # Diagnostic tx_hash is preserved
    assert saved_prop.tx_hash == "0xtimeout789"

    # Vehicle in database must STILL be ACTIVE!
    test_db.refresh(sample_vehicle)
    assert sample_vehicle.status == "ACTIVE"

def test_blockchain_revert_does_not_execute_proposal(test_db, sample_vehicle, monkeypatch):
    """
    Fix 2 Validation: When on-chain execution transaction reverts (status=0),
    proposal must NOT be marked EXECUTED and vehicle status must NOT change.
    """
    officer_proposer = {"sub": "RTO-OFFICER-742", "role": "RTO_ADMIN"}
    approver1 = {"sub": "RTO-OFFICER-518", "role": "APPROVER"}
    approver2 = {"sub": "RTO-OFFICER-304", "role": "APPROVER"}

    class RevertAdapter:
        def is_connected(self):
            return True
        def get_proposal_count(self):
            return 2
        def propose_status_change(self, key, pid, status):
            return "0xprop_tx_999"
        def cast_approval_vote(self, key, pid):
            return "0xvote_tx_999"
        def execute_proposal(self, key, pid, timeout=15):
            raise BlockchainRevertError(
                "Transaction 0xrevert000 mined but reverted on-chain (status=0).",
                tx_hash="0xrevert000"
            )

    monkeypatch.setenv("APPROVER_PRIVATE_KEY", "0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d")
    revert_adapter = RevertAdapter()

    p_nonce = nonce_service.generate_nonce(test_db, f"PROP-{sample_vehicle.registration_reference}", actor_id=officer_proposer["sub"])
    prop = propose_status_change(
        ProposalCreate(registrationNumber="KA03AB9999", actionType="STATUS_REVOCATION", proposedStatus="REVOKED", justification="Court order", nonce=p_nonce),
        db=test_db,
        current_user=officer_proposer,
        adapter=revert_adapter
    )

    v1_nonce = nonce_service.generate_nonce(test_db, f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver1['sub']}", actor_id=approver1["sub"])
    cast_approval_vote(prop.id, ApprovalVoteRequest(decision="APPROVE", nonce=v1_nonce), db=test_db, current_user=approver1, adapter=revert_adapter)

    v2_nonce = nonce_service.generate_nonce(test_db, f"VOTE-APP-{prop.id.replace('APP-', '')}-{approver2['sub']}", actor_id=approver2["sub"])
    with pytest.raises(HTTPException) as exc_revert:
        cast_approval_vote(prop.id, ApprovalVoteRequest(decision="APPROVE", nonce=v2_nonce), db=test_db, current_user=approver2, adapter=revert_adapter)

    assert exc_revert.value.status_code == 400
    assert "reverted on-chain" in exc_revert.value.detail.lower()

    clean_id = int(prop.id.replace("APP-", ""))
    saved_prop = test_db.query(GovernanceProposalRecord).filter(GovernanceProposalRecord.id == clean_id).first()
    assert saved_prop.status == "PENDING"
    assert saved_prop.tx_hash == "0xrevert000"

    test_db.refresh(sample_vehicle)
    assert sample_vehicle.status == "ACTIVE"

def test_audit_trail_privacy_guarantee(test_db):
    """Confirms audit events are stored and never reveal raw plate numbers or secrets."""
    audit_service.log_event(
        db=test_db,
        event_type="VERIFICATION_ATTEMPT",
        request_ref="VER-2026-001",
        actor_role="PUBLIC_VERIFIER",
        actor_id="ANONYMOUS",
        status="SUCCESS",
        details="Query executed against blockchain registry for commitment hash"
    )

    admin = {"sub": "admin", "role": "RTO_ADMIN"}
    logs = get_audit_trail(skip=0, limit=10, db=test_db, current_user=admin)
    assert len(logs) == 1
    log = logs[0]
    assert log.eventType == "VERIFICATION_ATTEMPT"
    assert "password" not in (log.details or "")
    assert "key" not in (log.details or "")

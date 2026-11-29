import json
import os
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.db.session import get_db
from backend.models.registration import Registration, GovernanceProposalRecord
from backend.repositories.registration_repo import RegistrationRepository
from backend.schemas.approval import ProposalCreate, ApprovalVoteRequest, PendingApprovalResponse, RevocationRequest
from backend.core.dependencies import RoleChecker
from backend.services.blockchain_adapter import (
    PrivacyModule,
    BlockchainAdapter,
    BlockchainRpcError,
    BlockchainTimeoutError,
    BlockchainRevertError
)
from backend.services.verification_service import get_blockchain_adapter
from backend.services.audit_service import audit_service
from backend.services.nonce_service import nonce_service
from backend.anpr.text_normalization import normalize_text

router = APIRouter(prefix="/api/v1", tags=["Governance & Approvals"])

allow_admin_or_approver = RoleChecker(["RTO_ADMIN", "APPROVER"])
allow_approver = RoleChecker(["APPROVER"])
privacy_module = PrivacyModule()

STATUS_MAP_CONTRACT = {
    "UNKNOWN": 0,
    "ACTIVE": 1,
    "SUSPENDED": 2,
    "REVOKED": 3
}

def _to_approval_response(p: GovernanceProposalRecord) -> PendingApprovalResponse:
    approvals_list = json.loads(p.approvals) if p.approvals else []
    rejections_list = json.loads(p.rejections) if p.rejections else []
    return PendingApprovalResponse(
        id=f"APP-{p.id}",
        actionType=p.action_type,
        registrationNumber=p.registration_number,
        proposedBy=p.proposed_by,
        proposerRole=p.proposer_role,
        proposedAt=p.created_at.isoformat() if p.created_at else "",
        currentStatus=p.current_status,
        proposedStatus=p.proposed_status,
        justification=p.justification,
        requiredApprovals=p.required_approvals,
        totalApprovers=p.total_approvers,
        currentApprovals=approvals_list,
        rejections=rejections_list,
        status=p.status,
        onChainProposalId=p.on_chain_proposal_id,
        isExecuted=(p.status == "EXECUTED"),
        txHash=p.tx_hash
    )

@router.get("/approvals", response_model=List[PendingApprovalResponse])
def list_pending_approvals(
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_admin_or_approver)
):
    """
    Lists all governance status-change proposals (Pending, Approved, Executed, Rejected).
    Accessible to RTO Admins and Approvers.
    """
    proposals = db.query(GovernanceProposalRecord).order_by(GovernanceProposalRecord.created_at.desc()).all()
    return [_to_approval_response(p) for p in proposals]

@router.post("/approvals/propose", response_model=PendingApprovalResponse, status_code=status.HTTP_201_CREATED)
def propose_status_change(
    proposal_in: ProposalCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_admin_or_approver),
    adapter: BlockchainAdapter = Depends(get_blockchain_adapter)
):
    """
    Initiates a 2-of-3 multi-signature governance proposal to change vehicle status.
    Enforces replay protection if a nonce is provided.
    Does NOT directly update the vehicle status in the database or blockchain.
    """
    norm_num = normalize_text(proposal_in.registration_number)
    repo = RegistrationRepository(db)
    reg = repo.get_by_normalized_number(norm_num)
    if not reg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Registration '{proposal_in.registration_number}' not found in registry."
        )

    # 1. Nonce Replay Protection (Mandatory with Actor Binding)
    request_ref = f"PROP-{reg.registration_reference}"
    officer_id = current_user.get("sub", "ADMIN")
    officer_role = current_user.get("role", "RTO_ADMIN")
    nonce_service.validate_and_consume(db, request_ref, proposal_in.nonce, actor_id=officer_id)

    # 2. Prevent proposing same status
    target_status = proposal_in.proposed_status.upper()
    if reg.status == target_status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Vehicle already has status '{target_status}'."
        )

    # 3. Check for existing active pending proposal
    existing_pending = db.query(GovernanceProposalRecord).filter(
        GovernanceProposalRecord.protected_identifier == reg.protected_identifier,
        GovernanceProposalRecord.status == "PENDING"
    ).first()
    if existing_pending:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An active pending proposal already exists for this vehicle (Proposal APP-{existing_pending.id})."
        )

    # 4. Optional On-Chain Governance Proposal Submission
    on_chain_id = None
    tx_hash = None
    rpc_endpoint = getattr(adapter, "rpc_url", "")
    is_local_rpc = "127.0.0.1:8545" in str(rpc_endpoint) or "localhost:8545" in str(rpc_endpoint)
    HARDHAT_APPROVER1_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
    approver_key = os.getenv("APPROVER_PRIVATE_KEY") or (HARDHAT_APPROVER1_KEY if is_local_rpc else None)
    if approver_key and adapter.is_connected():
        try:
            protected_id_bytes = privacy_module.generate_protected_identifier(norm_num)
            contract_status = STATUS_MAP_CONTRACT.get(target_status, 0)
            tx_hash = adapter.propose_status_change(approver_key, protected_id_bytes, contract_status)
            on_chain_id = adapter.get_proposal_count()
        except BlockchainTimeoutError as e:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=f"Proposal submission broadcast ({e.tx_hash}) but receipt timed out. Transaction pending on-chain."
            )
        except BlockchainRevertError as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Proposal submission reverted on-chain: {str(e)}"
            )
        except Exception as e:
            # Report blockchain error honestly without fabricating
            raise HTTPException(status_code=503, detail=f"Failed to submit proposal to blockchain: {str(e)}")

    # 5. Persist Proposal Record
    record = GovernanceProposalRecord(
        on_chain_proposal_id=on_chain_id,
        registration_reference=reg.registration_reference,
        protected_identifier=reg.protected_identifier,
        registration_number=reg.registration_number,
        action_type=proposal_in.action_type,
        proposed_by=officer_id,
        proposer_role=officer_role,
        current_status=reg.status,
        proposed_status=target_status,
        justification=proposal_in.justification,
        required_approvals=2,
        total_approvers=3,
        approvals=json.dumps([]),
        rejections=json.dumps([]),
        status="PENDING",
        tx_hash=tx_hash
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    audit_service.log_event(
        db=db,
        event_type="GOVERNANCE_PROPOSAL_CREATED",
        request_ref=request_ref,
        actor_role=officer_role,
        actor_id=officer_id,
        status="SUCCESS",
        details=f"Created {proposal_in.action_type} proposal for {reg.registration_reference} targeting {target_status}"
    )

    return _to_approval_response(record)

@router.post("/approvals/{proposal_id}/vote", response_model=PendingApprovalResponse)
def cast_approval_vote(
    proposal_id: str,
    vote_req: ApprovalVoteRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_approver),
    adapter: BlockchainAdapter = Depends(get_blockchain_adapter)
):
    """
    Casts an officer vote (APPROVE or REJECT) on an active proposal.
    Enforces APPROVER_ROLE, single-vote per officer, and the 2-of-3 multisig threshold.
    Executes on-chain and updates off-chain database ONLY when threshold is reached.
    """
    clean_id = int(proposal_id.replace("APP-", "")) if "APP-" in proposal_id else int(proposal_id)
    proposal = db.query(GovernanceProposalRecord).filter(GovernanceProposalRecord.id == clean_id).first()
    if not proposal:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Proposal not found.")

    if proposal.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Proposal is already finalized with status '{proposal.status}'."
        )

    officer_id = current_user.get("sub")
    approvals = json.loads(proposal.approvals) if proposal.approvals else []
    rejections = json.loads(proposal.rejections) if proposal.rejections else []

    # 1. Prevent duplicate voting by the same officer
    if officer_id in approvals or officer_id in rejections:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Officer '{officer_id}' has already voted on this proposal."
        )

    # 2. Nonce Replay Protection (Mandatory with Actor Binding)
    request_ref = f"VOTE-APP-{proposal.id}-{officer_id}"
    nonce_service.validate_and_consume(db, request_ref, vote_req.nonce, actor_id=officer_id)

    # 3. Record decision
    if vote_req.decision == "APPROVE":
        approvals.append(officer_id)
        proposal.approvals = json.dumps(approvals)

        # On-chain vote if connected
        rpc_endpoint = getattr(adapter, "rpc_url", "")
        is_local_rpc = "127.0.0.1:8545" in str(rpc_endpoint) or "localhost:8545" in str(rpc_endpoint)
        dev_key = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" if officer_id == "APPROVER_2" else "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
        approver_key = vote_req.private_key or os.getenv("APPROVER_PRIVATE_KEY") or (dev_key if is_local_rpc else None)
        if approver_key and adapter.is_connected() and proposal.on_chain_proposal_id:
            try:
                adapter.cast_approval_vote(approver_key, proposal.on_chain_proposal_id)
            except BlockchainTimeoutError as e:
                raise HTTPException(
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                    detail=f"Approval vote broadcast ({e.tx_hash}) but receipt timed out. Vote is pending on-chain."
                )
            except BlockchainRevertError as e:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Approval vote reverted on-chain: {str(e)}"
                )
            except Exception as e:
                raise HTTPException(status_code=503, detail=f"On-chain vote failed: {str(e)}")

        # 4. Check 2-of-3 Consensus Threshold
        if len(approvals) >= proposal.required_approvals:
            # Threshold met! Execute proposal
            if approver_key and adapter.is_connected() and proposal.on_chain_proposal_id:
                try:
                    exec_tx = adapter.execute_proposal(approver_key, proposal.on_chain_proposal_id)
                    proposal.tx_hash = exec_tx
                except BlockchainTimeoutError as e:
                    # Preserve tx_hash for diagnostic tracing, but NEVER mark as EXECUTED in database!
                    proposal.tx_hash = e.tx_hash
                    db.commit()
                    raise HTTPException(
                        status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                        detail=f"Execution transaction broadcast ({e.tx_hash}) but receipt timed out. Proposal remains PENDING awaiting on-chain confirmation."
                    )
                except BlockchainRevertError as e:
                    # Transaction reverted: do NOT mark EXECUTED and do NOT change vehicle status!
                    proposal.tx_hash = e.tx_hash
                    db.commit()
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Execution transaction reverted on-chain ({e.tx_hash}): {str(e)}. Status remains unchanged."
                    )
                except Exception as e:
                    raise HTTPException(status_code=503, detail=f"On-chain execution failed: {str(e)}")

            # Update database status to match execution ONLY after confirmed success
            proposal.status = "EXECUTED"
            reg = db.query(Registration).filter(
                Registration.protected_identifier == proposal.protected_identifier
            ).first()
            if reg:
                reg.status = proposal.proposed_status

            audit_service.log_event(
                db=db,
                event_type="PROPOSAL_EXECUTED_CONSENSUS",
                request_ref=f"APP-{proposal.id}",
                actor_role=current_user.get("role", "APPROVER"),
                actor_id=officer_id,
                status="SUCCESS",
                details=f"2-of-3 consensus reached. Applied status '{proposal.proposed_status}' to {proposal.registration_reference}"
            )
    else:
        # Rejection
        rejections.append(officer_id)
        proposal.rejections = json.dumps(rejections)
        if len(rejections) >= proposal.required_approvals:
            proposal.status = "REJECTED"

    db.commit()
    db.refresh(proposal)

    audit_service.log_event(
        db=db,
        event_type="APPROVAL_VOTE_CAST",
        request_ref=f"APP-{proposal.id}",
        actor_role=current_user.get("role", "APPROVER"),
        actor_id=officer_id,
        status="SUCCESS",
        details=f"Voted {vote_req.decision} on proposal APP-{proposal.id}"
    )

    return _to_approval_response(proposal)

@router.post("/registrations/{identifier}/revoke", response_model=PendingApprovalResponse)
def revoke_registration_via_governance(
    identifier: str,
    revoke_req: RevocationRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_admin_or_approver),
    adapter: BlockchainAdapter = Depends(get_blockchain_adapter)
):
    """
    Submits a formal Revocation Proposal with mandatory nonce replay protection.
    Guarantees that revocation CANNOT bypass Governance; it requires 2-of-3 approver consensus.
    """
    repo = RegistrationRepository(db)
    record = None
    if identifier.isdigit():
        record = repo.get_by_id(int(identifier))
    if not record:
        record = repo.get_by_normalized_number(normalize_text(identifier))
    if not record:
        record = repo.get_by_protected_id(identifier)
    if not record:
        record = db.query(Registration).filter(Registration.registration_reference == identifier).first()

    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Registration '{identifier}' not found.")

    proposal_payload = ProposalCreate(
        registrationNumber=record.registration_number,
        actionType="STATUS_REVOCATION",
        proposedStatus="REVOKED",
        justification=revoke_req.justification or "Enforcement revocation proposal.",
        nonce=revoke_req.nonce
    )
    return propose_status_change(proposal_payload, db=db, current_user=current_user, adapter=adapter)

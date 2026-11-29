"""
RTO Governance & Multisig Blockchain API routes for SecureVVerify Gateway.

Enforces strict role & wallet separation:
- RTO_APPROVER: approves proposals exclusively with their own server-bound slot & wallet.
- RTO_ADMIN: inspects governance readiness/proposals, executes 2-of-3 ready proposals,
  and manages authorized approver slot provisioning (never casts approvals on behalf of approvers).
- VERIFIER: zero governance access (403 Forbidden).
"""

import uuid
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.gateway.bootstrap import provision_rto_approver_slot
from backend.gateway.config import GatewaySettings
from backend.gateway.dependencies import (
    AuthenticatedContext,
    get_gateway_db,
    require_roles,
    resolve_gateway_settings,
)
from backend.gateway.models import GovernanceAuditLog, User, VerificationLog
from backend.gateway.person4_client import Person4BridgeError, call_person4_bridge
from backend.gateway.routes.verify import _to_log_response, get_http_client
from backend.gateway.schemas import (
    ApproverProvisionRequest,
    GovernanceActionRequest,
    GovernanceAuditLogResponse,
    UserProfileResponse,
)
from backend.gateway.security import validate_ethereum_address

router = APIRouter(tags=["Gateway Governance"])

require_governance_read = require_roles(["RTO_ADMIN", "RTO_APPROVER"], require_csrf_check=False)
require_approver_write = require_roles(["RTO_APPROVER"], require_csrf_check=True)
require_governance_execute = require_roles(["RTO_ADMIN"], require_csrf_check=True)
require_admin_write = require_roles(["RTO_ADMIN"], require_csrf_check=True)


def _to_governance_audit_response(row: GovernanceAuditLog) -> GovernanceAuditLogResponse:
    return GovernanceAuditLogResponse(
        id=row.id,
        proposal_id=row.proposal_id,
        verification_id=row.verification_id,
        correlation_id=row.correlation_id,
        action=row.action,
        actor_user_id=row.actor_user_id,
        actor_email=row.actor_email,
        actor_role=row.actor_role,
        approver_slot=row.approver_slot,
        wallet_address=row.wallet_address,
        transaction_hash=row.transaction_hash,
        block_number=row.block_number,
        blockchain_status=row.blockchain_status,
        details=row.details,
        created_at=row.created_at.isoformat() if row.created_at else "",
    )


async def verify_governance_wallet_alignment(
    db: Session,
    http_client: httpx.AsyncClient,
    settings: GatewaySettings,
) -> Tuple[bool, Optional[str], Dict[str, Any]]:
    """
    Validates that Gateway's 3 active RTO_APPROVER accounts (slots 1, 2, 3) have
    pairwise-distinct valid wallet bindings matching the live MultisigGovernance contract
    via Person 4 bridge. Blocks governance operations cleanly on any mismatch.
    """
    if not settings.person4_enabled:
        return False, "Person 4 blockchain integration is disabled (PERSON4_ENABLED=false).", {}

    try:
        bridge_data = await call_person4_bridge(
            "GET",
            "/api/v1/blockchain/governance/approvers",
            http_client,
            settings,
        )
    except Person4BridgeError as exc:
        return False, f"Person 4 bridge unavailable or rejected governance check: {exc.detail}", {}

    if not bridge_data.get("valid"):
        return False, str(bridge_data.get("reason") or "On-chain approver alignment failed."), bridge_data

    chain_approvers: List[str] = list(bridge_data.get("chain_approvers") or [])
    slot_bindings: Dict[str, str] = dict(bridge_data.get("slot_bindings") or {})
    if len(chain_approvers) != 3:
        return False, "MultisigGovernance must report exactly 3 distinct approvers.", bridge_data

    db_approvers: Dict[int, User] = {}
    seen_wallets = set()
    for slot in (1, 2, 3):
        u = (
            db.query(User)
            .filter(User.role == "RTO_APPROVER", User.approver_slot == slot, User.status == "ACTIVE")
            .first()
        )
        if u is None or not u.wallet_address:
            return (
                False,
                f"Active RTO_APPROVER account for slot {slot} is not provisioned in Gateway.",
                bridge_data,
            )
        w_lower = u.wallet_address.lower()
        if w_lower in seen_wallets:
            return False, f"Duplicate wallet binding detected in Gateway for slot {slot}.", bridge_data
        seen_wallets.add(w_lower)

        bridge_wallet = (slot_bindings.get(str(slot)) or "").lower()
        chain_wallet = (chain_approvers[slot - 1] or "").lower()
        if not bridge_wallet or w_lower != bridge_wallet or w_lower != chain_wallet:
            return (
                False,
                f"Gateway slot {slot} wallet ({u.wallet_address}) does not match deployed MultisigGovernance approver ({chain_approvers[slot - 1]}).",
                bridge_data,
            )
        db_approvers[slot] = u

    return True, None, {
        "registry_address": bridge_data.get("registry_address"),
        "governance_address": bridge_data.get("governance_address"),
        "required_approvals": bridge_data.get("required_approvals", 2),
        "chain_approvers": chain_approvers,
        "provisioned_slots": {
            str(s): {"email": u.email, "wallet_address": u.wallet_address}
            for s, u in db_approvers.items()
        },
    }


@router.get("/governance/readiness")
async def get_governance_readiness(
    auth: AuthenticatedContext = Depends(require_governance_read),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    aligned, reason, details = await verify_governance_wallet_alignment(db, http_client, settings)
    return {
        "person4_enabled": settings.person4_enabled,
        "ready": aligned,
        "reason": reason,
        "required_approvals": 2,
        **details,
    }


@router.get("/governance/proposals")
def list_governance_proposals(
    blockchain_status: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    auth: AuthenticatedContext = Depends(require_governance_read),
    db: Session = Depends(get_gateway_db),
):
    q = db.query(VerificationLog).filter(VerificationLog.proposal_id.isnot(None))
    if blockchain_status and blockchain_status.upper() != "ALL":
        q = q.filter(VerificationLog.blockchain_status == blockchain_status.upper())

    total = q.count()
    rows = q.order_by(VerificationLog.verified_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [_to_log_response(r).model_dump() for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/governance/proposals/{proposal_id}")
async def get_governance_proposal_details(
    proposal_id: str,
    auth: AuthenticatedContext = Depends(require_governance_read),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    log_row = db.query(VerificationLog).filter(VerificationLog.proposal_id == proposal_id).first()
    audit_rows = (
        db.query(GovernanceAuditLog)
        .filter(GovernanceAuditLog.proposal_id == proposal_id)
        .order_by(GovernanceAuditLog.created_at.asc())
        .all()
    )

    on_chain = None
    on_chain_error = None
    if settings.person4_enabled:
        try:
            on_chain = await call_person4_bridge(
                "GET",
                f"/api/v1/blockchain/proposals/{proposal_id}",
                http_client,
                settings,
            )
            if log_row and on_chain:
                # Synchronize live on-chain state to Gateway database
                log_row.approval_count = int(on_chain.get("approval_count", log_row.approval_count))
                if on_chain.get("executed"):
                    log_row.blockchain_status = "CONFIRMED"
                    log_row.blockchain_confirmed = True
                else:
                    on_chain_state = str(on_chain.get("state") or log_row.blockchain_status)
                    log_row.blockchain_status = on_chain_state
                log_row.blockchain_error_code = None
                db.commit()
                db.refresh(log_row)
        except Person4BridgeError as exc:
            if exc.status_code == 404:
                if log_row is None:
                    raise HTTPException(status_code=404, detail="Proposal not found.") from exc
                log_row.blockchain_status = "FAILED"
                log_row.blockchain_error_code = "PROPOSAL_NOT_FOUND"
                db.commit()
                db.refresh(log_row)
            on_chain_error = exc.detail
    elif log_row is None:
        raise HTTPException(status_code=404, detail="Proposal not found.")

    return {
        "proposal_id": proposal_id,
        "record": _to_log_response(log_row).model_dump() if log_row else None,
        "on_chain": on_chain,
        "on_chain_error": on_chain_error,
        "audit_events": [_to_governance_audit_response(a).model_dump() for a in audit_rows],
    }


@router.post("/governance/proposals/{proposal_id}/approve")
async def approve_governance_proposal(
    proposal_id: str,
    req: Optional[GovernanceActionRequest] = None,
    auth: AuthenticatedContext = Depends(require_approver_write),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """
    Approves a pending blockchain proof registration proposal strictly as the
    authenticated RTO_APPROVER's own server-bound slot and wallet address.
    """
    aligned, reason, _ = await verify_governance_wallet_alignment(db, http_client, settings)
    if not aligned:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=reason or "Governance wallet-to-contract alignment check failed.",
        )

    log_row = db.query(VerificationLog).filter(VerificationLog.proposal_id == proposal_id).first()
    if log_row is None or not log_row.operation_hash:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification proposal record not found in Gateway.",
        )

    slot = auth.user.approver_slot
    wallet = auth.user.wallet_address
    if slot not in (1, 2, 3) or not wallet:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authenticated user does not hold a valid approver slot binding.",
        )

    # Reject duplicate approval by same Gateway user, slot, or wallet address
    existing_approvals = (
        db.query(GovernanceAuditLog)
        .filter(
            GovernanceAuditLog.proposal_id == proposal_id,
            GovernanceAuditLog.action == "PROPOSAL_APPROVED",
        )
        .all()
    )
    for prev in existing_approvals:
        if (
            prev.actor_user_id == auth.user.id
            or prev.approver_slot == slot
            or (prev.wallet_address and prev.wallet_address.lower() == wallet.lower())
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate approval from the same approver account or wallet is prohibited.",
            )

    try:
        bridge_res = await call_person4_bridge(
            "POST",
            f"/api/v1/blockchain/proposals/{proposal_id}/approve",
            http_client,
            settings,
            json_body={
                "operation_hash": log_row.operation_hash,
                "approver_slot": slot,
                "expected_wallet_address": wallet,
                "gateway_user_id": auth.user.id,
            },
        )
    except Person4BridgeError as exc:
        if exc.status_code == 404:
            log_row.blockchain_status = "FAILED"
            log_row.blockchain_error_code = "PROPOSAL_NOT_FOUND"
        db.add(
            GovernanceAuditLog(
                id=str(uuid.uuid4()),
                proposal_id=proposal_id,
                verification_id=log_row.verification_id,
                correlation_id=log_row.correlation_id,
                action="PROPOSAL_APPROVAL_FAILED",
                actor_user_id=auth.user.id,
                actor_email=auth.user.email,
                actor_role=auth.user.role,
                approver_slot=slot,
                wallet_address=wallet,
                blockchain_status=log_row.blockchain_status,
                details=f"Approval rejected by Person 4 bridge: {exc.detail}",
            )
        )
        db.commit()
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    new_count = int(bridge_res.get("approval_count") or (len(existing_approvals) + 1))
    new_status = str(bridge_res.get("blockchain_status") or (
        "READY_FOR_EXECUTION" if new_count >= 2 else "AWAITING_APPROVALS"
    ))
    tx_hash = bridge_res.get("transaction_hash")
    block_no = bridge_res.get("block_number")

    # Never mark CONFIRMED or executed during approve
    log_row.approval_count = new_count
    log_row.blockchain_status = new_status
    log_row.blockchain_error_code = None

    db.add(
        GovernanceAuditLog(
            id=str(uuid.uuid4()),
            proposal_id=proposal_id,
            verification_id=log_row.verification_id,
            correlation_id=log_row.correlation_id,
            action="PROPOSAL_APPROVED",
            actor_user_id=auth.user.id,
            actor_email=auth.user.email,
            actor_role=auth.user.role,
            approver_slot=slot,
            wallet_address=wallet,
            transaction_hash=tx_hash,
            block_number=block_no,
            blockchain_status=new_status,
            details=f"Slot {slot} approver ({auth.user.email}) approved proposal ({new_count}/2).",
        )
    )
    db.commit()
    db.refresh(log_row)

    return {
        "proposal_id": proposal_id,
        "verification_id": log_row.verification_id,
        "approver_slot": slot,
        "wallet_address": wallet,
        "approval_count": log_row.approval_count,
        "required_approvals": log_row.required_approvals,
        "blockchain_status": log_row.blockchain_status,
        "transaction_hash": tx_hash,
        "block_number": block_no,
        "transaction_confirmed": False,
        "message": bridge_res.get("message") or "Approval recorded on-chain.",
    }


@router.post("/governance/proposals/{proposal_id}/execute")
async def execute_governance_proposal(
    proposal_id: str,
    req: Optional[GovernanceActionRequest] = None,
    auth: AuthenticatedContext = Depends(require_governance_execute),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """
    Executes a proposal on-chain ONLY after two distinct approver wallets have approved it.
    Marks CONFIRMED only upon actual receipt confirmation + registry commitment read-back.
    """
    aligned, reason, _ = await verify_governance_wallet_alignment(db, http_client, settings)
    if not aligned:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=reason or "Governance wallet-to-contract alignment check failed.",
        )

    log_row = db.query(VerificationLog).filter(VerificationLog.proposal_id == proposal_id).first()
    if (
        log_row is None
        or not log_row.operation_hash
        or not log_row.verification_id
        or not log_row.sha256_commitment
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification proposal record not found or missing cryptographic bindings.",
        )

    # Verify two distinct authenticated approvers in audit trail as well as on-chain
    distinct_wallets = {
        row.wallet_address.lower()
        for row in db.query(GovernanceAuditLog)
        .filter(
            GovernanceAuditLog.proposal_id == proposal_id,
            GovernanceAuditLog.action == "PROPOSAL_APPROVED",
            GovernanceAuditLog.wallet_address.isnot(None),
        )
        .all()
    }
    if log_row.approval_count < 2 or len(distinct_wallets) < 2:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Execution blocked: 2 distinct approver confirmations required (observed {len(distinct_wallets)}).",
        )

    commitment_0x = (
        log_row.sha256_commitment
        if log_row.sha256_commitment.startswith("0x")
        else f"0x{log_row.sha256_commitment}"
    )

    try:
        bridge_res = await call_person4_bridge(
            "POST",
            f"/api/v1/blockchain/proposals/{proposal_id}/execute",
            http_client,
            settings,
            json_body={
                "operation_hash": log_row.operation_hash,
                "verification_id": log_row.verification_id,
                "commitment_hash": commitment_0x,
            },
        )
    except Person4BridgeError as exc:
        log_row.blockchain_error_code = exc.error_code
        if exc.status_code == 404:
            log_row.blockchain_status = "FAILED"
        db.add(
            GovernanceAuditLog(
                id=str(uuid.uuid4()),
                proposal_id=proposal_id,
                verification_id=log_row.verification_id,
                correlation_id=log_row.correlation_id,
                action="PROPOSAL_EXECUTION_FAILED",
                actor_user_id=auth.user.id,
                actor_email=auth.user.email,
                actor_role=auth.user.role,
                approver_slot=auth.user.approver_slot,
                wallet_address=auth.user.wallet_address,
                blockchain_status=log_row.blockchain_status,
                details=f"Execution rejected by Person 4 bridge: {exc.detail}",
            )
        )
        db.commit()
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    confirmed = (
        bridge_res.get("blockchain_status") == "CONFIRMED"
        and bool(bridge_res.get("transaction_confirmed"))
        and bool(bridge_res.get("transaction_hash"))
    )

    log_row.blockchain_status = str(bridge_res.get("blockchain_status") or "FAILED")
    log_row.blockchain_tx_hash = bridge_res.get("transaction_hash") or log_row.blockchain_tx_hash
    log_row.blockchain_block_number = bridge_res.get("block_number")
    log_row.blockchain_contract_address = bridge_res.get("contract_address") or log_row.blockchain_contract_address
    log_row.blockchain_confirmed = confirmed
    log_row.blockchain_error_code = bridge_res.get("error_code")

    db.add(
        GovernanceAuditLog(
            id=str(uuid.uuid4()),
            proposal_id=proposal_id,
            verification_id=log_row.verification_id,
            correlation_id=log_row.correlation_id,
            action="PROPOSAL_EXECUTED" if confirmed else "PROPOSAL_EXECUTION_INCOMPLETE",
            actor_user_id=auth.user.id,
            actor_email=auth.user.email,
            actor_role=auth.user.role,
            approver_slot=auth.user.approver_slot,
            wallet_address=auth.user.wallet_address,
            transaction_hash=log_row.blockchain_tx_hash,
            block_number=log_row.blockchain_block_number,
            blockchain_status=log_row.blockchain_status,
            details=str(bridge_res.get("message") or "Proposal execution completed."),
        )
    )
    db.commit()
    db.refresh(log_row)

    return {
        "proposal_id": proposal_id,
        "verification_id": log_row.verification_id,
        "blockchain_status": log_row.blockchain_status,
        "transaction_hash": log_row.blockchain_tx_hash,
        "block_number": log_row.blockchain_block_number,
        "contract_address": log_row.blockchain_contract_address,
        "transaction_confirmed": log_row.blockchain_confirmed,
        "approval_count": log_row.approval_count,
        "required_approvals": log_row.required_approvals,
        "message": bridge_res.get("message") or "",
    }


@router.get("/governance/proofs/{verification_id}")
async def check_on_chain_proof(
    verification_id: str,
    commitment: Optional[str] = None,
    auth: AuthenticatedContext = Depends(require_governance_read),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    params = {"commitment": commitment} if commitment else None
    try:
        return await call_person4_bridge(
            "GET",
            f"/api/v1/blockchain/proofs/{verification_id}",
            http_client,
            settings,
            params=params,
        )
    except Person4BridgeError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.get("/governance/audit")
def list_governance_audit(
    proposal_id: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    auth: AuthenticatedContext = Depends(require_governance_read),
    db: Session = Depends(get_gateway_db),
):
    q = db.query(GovernanceAuditLog)
    if proposal_id:
        q = q.filter(GovernanceAuditLog.proposal_id == proposal_id)
    total = q.count()
    rows = q.order_by(GovernanceAuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [_to_governance_audit_response(r).model_dump() for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.post("/admin/governance/approvers/{slot}/provision", response_model=UserProfileResponse)
async def admin_provision_approver_slot(
    slot: int,
    req: ApproverProvisionRequest,
    auth: AuthenticatedContext = Depends(require_admin_write),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """
    Controlled RTO_ADMIN provisioning / replacement of one of the 3 fixed approver slots.
    Wallet binding comes strictly from protected server configuration and is cross-checked
    against MultisigGovernance when Person 4 is enabled. Never modifies RTO_ADMIN.
    """
    if slot not in (1, 2, 3):
        raise HTTPException(status_code=422, detail="Approver slot must be 1, 2, or 3.")

    slot_cfg = settings.approver_slots.get(slot)
    if not slot_cfg or not slot_cfg.wallet_address:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Server-side wallet address for approver slot {slot} is not configured.",
        )

    try:
        configured_wallet = validate_ethereum_address(slot_cfg.wallet_address)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if settings.person4_enabled:
        try:
            bridge_data = await call_person4_bridge(
                "GET",
                "/api/v1/blockchain/governance/approvers",
                http_client,
                settings,
            )
            chain_approvers = list(bridge_data.get("chain_approvers") or [])
            if not bridge_data.get("valid") or len(chain_approvers) != 3:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=str(bridge_data.get("reason") or "Deployed contract approver mapping is invalid."),
                )
            if configured_wallet.lower() != chain_approvers[slot - 1].lower():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Configured wallet for slot {slot} does not match deployed MultisigGovernance approver[{slot - 1}].",
                )
        except Person4BridgeError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    try:
        user = provision_rto_approver_slot(
            db=db,
            slot=slot,
            email=req.email,
            full_name=req.full_name,
            wallet_address=configured_wallet,
            password=req.password,
            allow_replace=True,
            actor_user=auth.user,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    return UserProfileResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        status=user.status,
        created_at=user.created_at.isoformat() if user.created_at else "",
        approver_slot=user.approver_slot,
        wallet_address=user.wallet_address,
    )

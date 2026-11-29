import os
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.db.session import get_db
from backend.models.registration import Registration
from backend.repositories.registration_repo import RegistrationRepository
from backend.schemas.registration import RegistrationCreate, RegistrationResponse
from backend.core.dependencies import RoleChecker
from backend.anpr.text_normalization import normalize_text, resolve_ocr_ambiguity
from backend.anpr.validation import validate_indian_plate
from backend.services.blockchain_adapter import (
    PrivacyModule,
    BlockchainAdapter,
    BlockchainTimeoutError,
    BlockchainRevertError
)
from backend.services.verification_service import get_blockchain_adapter
from backend.services.audit_service import audit_service
from backend.services.nonce_service import nonce_service

router = APIRouter(prefix="/api/v1", tags=["Registration"])

# Role-based authorization: RTO admins can create registrations; approvers can view
allow_admin = RoleChecker(["RTO_ADMIN"])
allow_read = RoleChecker(["RTO_ADMIN", "APPROVER"])
privacy_module = PrivacyModule()

# Status code mapping matching RegistrationRegistry.sol (enum Status { UNKNOWN, ACTIVE, SUSPENDED, REVOKED })
CONTRACT_STATUS_MAP = {
    0: "UNKNOWN",
    1: "ACTIVE",
    2: "SUSPENDED",
    3: "REVOKED"
}

def _to_response(reg: Registration) -> RegistrationResponse:
    """Helper to convert database Registration model to RegistrationResponse."""
    return RegistrationResponse(
        id=reg.registration_reference,
        registrationNumber=reg.registration_number,
        normalizedRegistrationNumber=reg.normalized_registration_number,
        protectedIdentifier=reg.protected_identifier,
        status=reg.status,
        vehicleClass=reg.vehicle_class,
        fuelType=reg.fuel_type,
        issuingRto=reg.issuing_rto,
        registrationDate=reg.registration_date,
        fitnessExpiry=reg.fitness_expiry,
        ownerCategory=reg.owner_category,
        onChainRegistered=reg.on_chain_registered,
        blockchainStatus=reg.blockchain_status,
        txHash=reg.tx_hash,
        lastUpdated=reg.updated_at.isoformat() if reg.updated_at else (reg.created_at.isoformat() if reg.created_at else None),
        isFlaggedForReview=bool(reg.is_flagged_for_review),
        flagReason=reg.flag_reason
    )

@router.post("/registrations", response_model=RegistrationResponse, status_code=status.HTTP_201_CREATED)
def create_registration(
    reg_in: RegistrationCreate,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_admin),
    adapter: BlockchainAdapter = Depends(get_blockchain_adapter)
):
    """
    Creates an off-chain vehicle registration record.
    Requires RTO_ADMIN authentication role.
    Validates plate format using Person 1's ANPR normalizer and regex patterns.
    Computes protected identifier using salted SHA-256 (authoritative).
    Enforces uniqueness constraints.
    Truthfully reports that off-chain record is not yet synced to the blockchain ledger.
    """
    # 1. Normalize registration number
    raw_num = reg_in.registration_number.strip()
    norm_num = normalize_text(raw_num)

    # 2. Validate format against supported Indian registration categories
    if not validate_indian_plate(norm_num):
        resolved_norm, had_ambiguity, _ = resolve_ocr_ambiguity(norm_num)
        if had_ambiguity and validate_indian_plate(resolved_norm):
            norm_num = resolved_norm
        else:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Registration '{raw_num}' does not conform to standardized Indian vehicle registration syntax."
            )

    # 3. Generate authoritative salted SHA-256 protected identifier
    protected_id_bytes = privacy_module.generate_protected_identifier(norm_num)
    protected_id = protected_id_bytes.hex()

    repo = RegistrationRepository(db)

    # 4. Optional Nonce replay validation if supplied
    officer_id = current_user.get("sub", "ADMIN")
    officer_role = current_user.get("role", "RTO_ADMIN")
    if reg_in.nonce:
        request_ref = f"REG-{norm_num}"
        nonce_service.validate_and_consume(db, request_ref, reg_in.nonce, actor_id=officer_id)

    # 5. Enforce uniqueness
    if repo.get_by_normalized_number(norm_num) or repo.get_by_protected_id(protected_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Vehicle with registration number '{norm_num}' is already registered."
        )

    # 6. Persist to database
    db_record = repo.create(
        registration_number=raw_num,
        normalized_number=norm_num,
        protected_id=protected_id,
        status=reg_in.status or "ACTIVE",
        vehicle_class=reg_in.vehicle_class,
        fuel_type=reg_in.fuel_type,
        issuing_rto=reg_in.issuing_rto,
        registration_date=reg_in.registration_date,
        fitness_expiry=reg_in.fitness_expiry,
        owner_category=reg_in.owner_category,
        registration_reference=reg_in.registration_reference
    )

    # 7. Optional On-Chain Registration if node is connected and admin key is present
    rpc_endpoint = getattr(adapter, "rpc_url", "")
    is_local_rpc = "127.0.0.1:8545" in str(rpc_endpoint) or "localhost:8545" in str(rpc_endpoint)
    HARDHAT_LOCAL_DEV_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
    admin_key = os.getenv("ADMIN_PRIVATE_KEY") or os.getenv("DEPLOYER_PRIVATE_KEY") or (HARDHAT_LOCAL_DEV_KEY if is_local_rpc else None)
    if admin_key and adapter.is_connected():
        try:
            tx_hash = adapter.register_vehicle(admin_key, protected_id_bytes, status=1)
            db_record.on_chain_registered = True
            db_record.tx_hash = tx_hash
            db_record.blockchain_status = "ACTIVE"
            db.commit()
            db.refresh(db_record)
        except BlockchainTimeoutError as e:
            # Transaction timed out while awaiting receipt
            db_record.on_chain_registered = False
            db_record.tx_hash = e.tx_hash
            db_record.blockchain_status = "ON_CHAIN_PENDING"
            db.commit()
            db.refresh(db_record)
        except Exception:
            # RPC or contract error; keep truthful off-chain status without false claims
            db_record.on_chain_registered = False
            db_record.blockchain_status = "ON_CHAIN_FAILED"
            db.commit()
            db.refresh(db_record)
    else:
        db_record.on_chain_registered = False
        db_record.blockchain_status = "OFF_CHAIN_SAVED"
        db.commit()
        db.refresh(db_record)

    # 8. Audit Trail: Log sanitized registration event (NO raw plate, NO secrets)
    audit_service.log_event(
        db=db,
        event_type="VEHICLE_REGISTRATION_CREATED",
        request_ref=db_record.registration_reference,
        actor_role=officer_role,
        actor_id=officer_id,
        status="SUCCESS",
        details=f"Vehicle registration record persisted for reference {db_record.registration_reference} (Class: {db_record.vehicle_class}, On-Chain: {db_record.on_chain_registered})"
    )

    return _to_response(db_record)

@router.get("/registrations", response_model=List[RegistrationResponse])
def list_registrations(
    skip: int = 0,
    limit: int = 100,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_read)
):
    """
    Lists vehicle registration records.
    Protected: requires RTO_ADMIN or APPROVER role.
    """
    repo = RegistrationRepository(db)
    records = repo.list_all(skip=skip, limit=limit, status=status_filter)
    return [_to_response(r) for r in records]

@router.get("/registrations/{identifier}", response_model=RegistrationResponse)
def get_registration(
    identifier: str,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_read)
):
    """
    Retrieves a vehicle registration record by ID, normalized number, or reference.
    Protected: requires RTO_ADMIN or APPROVER role.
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
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Registration record '{identifier}' not found."
        )

    return _to_response(record)

@router.post("/registrations/{identifier}/sync-blockchain", response_model=RegistrationResponse)
def sync_registration_to_blockchain(
    identifier: str,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_admin),
    adapter: BlockchainAdapter = Depends(get_blockchain_adapter)
):
    """
    Reconciliation endpoint: Takes an off-chain saved or failed vehicle registration
    and anchors it on-chain via the deployed RegistrationRegistry contract.
    """
    repo = RegistrationRepository(db)
    clean_id = identifier.strip()
    reg = repo.get_by_reference(clean_id) or repo.get_by_normalized_number(normalize_text(clean_id))
    if not reg and clean_id.isdigit():
        reg = repo.get_by_id(int(clean_id))
    if not reg:
        reg = repo.get_by_protected_id(clean_id)

    if not reg:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Registration '{identifier}' not found in database."
        )

    if not adapter.is_connected():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Blockchain RPC node is offline or unreachable."
        )

    protected_id_bytes = bytes.fromhex(reg.protected_identifier)

    # Query live contract state to verify actual on-chain registration
    try:
        on_chain_status = adapter.get_vehicle_status(protected_id_bytes)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to query live blockchain contract state: {str(e)}"
        )

    # If the live contract confirms an already registered vehicle (1=ACTIVE, 2=SUSPENDED, 3=REVOKED),
    # avoid submitting a duplicate transaction and synchronize DB status to the actual contract status.
    if on_chain_status in (1, 2, 3):
        target_status = CONTRACT_STATUS_MAP.get(on_chain_status, "UNKNOWN")
        needs_update = False

        if not reg.on_chain_registered:
            reg.on_chain_registered = True
            needs_update = True

        if reg.blockchain_status != target_status:
            reg.blockchain_status = target_status
            needs_update = True

        if reg.status != target_status:
            reg.status = target_status
            needs_update = True

        if needs_update:
            db.commit()
            db.refresh(reg)

        return _to_response(reg)

    # If live contract returns status 0 (UNKNOWN), allow existing reconciliation workflow to proceed
    rpc_endpoint = getattr(adapter, "rpc_url", "")
    is_local_rpc = "127.0.0.1:8545" in str(rpc_endpoint) or "localhost:8545" in str(rpc_endpoint)
    HARDHAT_LOCAL_DEV_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
    admin_key = os.getenv("ADMIN_PRIVATE_KEY") or os.getenv("DEPLOYER_PRIVATE_KEY") or (HARDHAT_LOCAL_DEV_KEY if is_local_rpc else None)

    if not admin_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Admin/Deployer private key not configured for on-chain registration."
        )

    try:
        tx_hash = adapter.register_vehicle(admin_key, protected_id_bytes, status=1)
        reg.on_chain_registered = True
        reg.tx_hash = tx_hash
        reg.blockchain_status = "ACTIVE"
        db.commit()
        db.refresh(reg)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"On-chain registration failed: {str(e)}"
        )

    audit_service.log_event(
        db=db,
        event_type="VEHICLE_RECONCILED_ON_CHAIN",
        request_ref=reg.registration_reference,
        actor_role=current_user.get("role", "RTO_ADMIN"),
        actor_id=current_user.get("sub", "ADMIN"),
        status="SUCCESS",
        details=f"Reconciled registration {reg.registration_reference} on-chain with tx {tx_hash}"
    )

    return _to_response(reg)

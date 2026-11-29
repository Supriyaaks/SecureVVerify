from typing import Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from pydantic import BaseModel
from backend.services.blockchain_adapter import BlockchainAdapter, PrivacyModule
from backend.anpr.text_normalization import normalize_text, resolve_ocr_ambiguity
from backend.db.session import get_db
from backend.models.registration import Registration
from backend.repositories.registration_repo import RegistrationRepository
from backend.services.authoritative_provider import (
    authoritative_provider,
    VerificationOutcome,
    AuthoritativeLookupResult
)
import os
import json
from pathlib import Path

router = APIRouter(prefix="/api/v1", tags=["Verification"])

# Pydantic models for requests/responses
class VerificationRequest(BaseModel):
    plateNumber: str
    inputMode: str = "ocr" # "ocr" or "manual"

class VerificationResult(BaseModel):
    status: str
    statusCode: int
    protectedId: str
    maskedPlate: str
    txReference: str = "N/A"
    outcome: str = "INCONCLUSIVE"
    authoritativeSource: str = "State RTO Registry (Local)"
    isOfficialGovernmentSource: bool = False
    verificationMessage: str = ""
    traceableReference: str = "N/A"
    formatCategory: Optional[str] = None
    permittedDetails: Optional[Dict[str, Any]] = None
    databaseStatus: Optional[str] = None
    blockchainStatus: Optional[str] = None

def load_abi(contract_name: str):
    folder_name = contract_name
    file_name = contract_name.replace(".sol", ".json")

    # Resolve dynamically relative to project root
    base_dir = Path(__file__).resolve().parents[2]
    relative_path = base_dir / "contracts" / "artifacts" / "contracts" / folder_name / file_name

    custom_dir = os.getenv("CONTRACTS_ARTIFACTS_DIR")
    if custom_dir:
        full_path = Path(custom_dir) / folder_name / file_name
    elif relative_path.exists():
        full_path = relative_path
    else:
        full_path = Path(f"C:/Users/WCT/Desktop/InvalidVehicle/contracts/artifacts/contracts/{folder_name}/{file_name}")

    try:
        with open(full_path, 'r', encoding='utf-8') as f:
            data = json.load(f)
            return data['abi']
    except Exception as e:
        print(f"Error loading ABI for {contract_name} from {full_path}: {e}")
        return []

def get_blockchain_adapter():
    # Attempt to auto-discover local deployment addresses if available
    base_dir = Path(__file__).resolve().parents[2]
    deploy_file = base_dir / "contracts" / "deployments" / "localhost.json"
    file_reg_addr = None
    file_gov_addr = None
    if deploy_file.exists():
        try:
            with open(deploy_file, "r", encoding="utf-8") as f:
                data = json.load(f)
                file_reg_addr = data.get("registryAddress")
                file_gov_addr = data.get("governanceAddress")
        except Exception:
            pass

    reg_addr = os.getenv("REGISTRY_ADDRESS") or file_reg_addr or "0x851356ae760d987E095750cCeb3bC6014560891C"
    gov_addr = os.getenv("GOVERNANCE_ADDRESS") or file_gov_addr or "0xf5059a5D33d5853360D16C683c16e67980206f36"

    return BlockchainAdapter(
        rpc_url=os.getenv("RPC_URL", "http://127.0.0.1:8545"),
        registry_address=reg_addr,
        governance_address=gov_addr,
        abi_registry=load_abi("RegistrationRegistry.sol"),
        abi_governance=load_abi("Governance.sol")
    )

def get_privacy_module():
    return PrivacyModule()

@router.post("/verify", response_model=VerificationResult)
def verify_vehicle(
    request: VerificationRequest,
    adapter: BlockchainAdapter = Depends(get_blockchain_adapter),
    privacy: PrivacyModule = Depends(get_privacy_module),
    db: Session = Depends(get_db)
):
    """
    Orchestrates the authoritative flow:
    Plate -> OCR Disambiguation -> Protected ID -> Authoritative Source -> Blockchain Status -> Result
    """
    # 1. Generate Protected Identifier (Privacy Layer with OCR ambiguity resolution)
    raw_norm = normalize_text(request.plateNumber)
    resolved_norm, had_ambiguity, _ = resolve_ocr_ambiguity(raw_norm)
    norm_num = resolved_norm if had_ambiguity else raw_norm
    protected_id = privacy.generate_protected_identifier(norm_num)

    # 2. Authoritative Database Health & Lookup via AuthoritativeVehicleProvider
    try:
        provider_res: AuthoritativeLookupResult = authoritative_provider.lookup_vehicle(
            raw_plate_input=norm_num,
            db=db
        )
    except Exception as e:
        raise HTTPException(
            status_code=503,
            detail=f"Authoritative vehicle registration provider unavailable: {str(e)}"
        )

    # Retrieve existing local DB registration using Person 2's repository
    repo = RegistrationRepository(db)
    reg = repo.get_by_protected_id(protected_id.hex()) or repo.get_by_normalized_number(norm_num)

    # 3. Query Blockchain (Blockchain Layer)
    blockchain_status = "UNINDEXED"
    status_code = 0
    status_text = "UNKNOWN"

    if provider_res.outcome == VerificationOutcome.INVALID_FORMAT:
        status_text = "INVALID_FORMAT"
        blockchain_status = "NOT_QUERIED"
    elif provider_res.outcome == VerificationOutcome.DATABASE_UNAVAILABLE:
        status_text = "DATABASE_UNAVAILABLE"
        blockchain_status = "NOT_QUERIED"
    elif provider_res.outcome == VerificationOutcome.SOURCE_UNAVAILABLE:
        status_text = "SOURCE_UNAVAILABLE"
        blockchain_status = "NOT_QUERIED"
    else:
        # Check blockchain connection
        if hasattr(adapter, "is_connected") and not adapter.is_connected():
            blockchain_status = "UNAVAILABLE"
            status_text = provider_res.status or (reg.status if reg else "ACTIVE")
            code_map = {"ACTIVE": 1, "SUSPENDED": 2, "REVOKED": 3, "PENDING": 0}
            status_code = code_map.get(status_text, 1)
        else:
            try:
                on_chain_code = adapter.get_vehicle_status(protected_id)
                status_mapping = {
                    0: "UNKNOWN",
                    1: "ACTIVE",
                    2: "SUSPENDED",
                    3: "REVOKED"
                }

                if on_chain_code in (1, 2, 3):
                    status_code = on_chain_code
                    status_text = status_mapping.get(on_chain_code, "UNKNOWN")
                    blockchain_status = "CONFIRMED"
                else:
                    # On-chain status is 0 (UNINDEXED / NOT ON CHAIN)
                    if provider_res.outcome == VerificationOutcome.VERIFIED_MATCH:
                        status_text = provider_res.status or "ACTIVE"
                        status_code = provider_res.status_code if provider_res.status_code is not None else 1
                        blockchain_status = "OFF_CHAIN"
                    elif reg:
                        status_text = reg.status or reg.blockchain_status or "ACTIVE"
                        code_map = {"ACTIVE": 1, "SUSPENDED": 2, "REVOKED": 3, "PENDING": 0}
                        status_code = code_map.get(status_text, 0)
                        blockchain_status = "OFF_CHAIN"
                    elif provider_res.outcome == VerificationOutcome.INCONCLUSIVE:
                        status_text = "INCONCLUSIVE"
                        status_code = 0
                        blockchain_status = "UNINDEXED"
                    else:
                        status_text = "UNKNOWN"
                        status_code = 0
                        blockchain_status = "UNINDEXED"
            except Exception as e:
                blockchain_status = "UNAVAILABLE"
                status_text = provider_res.status or (reg.status if reg else "ACTIVE")
                code_map = {"ACTIVE": 1, "SUSPENDED": 2, "REVOKED": 3, "PENDING": 0}
                status_code = code_map.get(status_text, 1)

    # 5. Mask plate for privacy in response
    display_plate = norm_num if norm_num else request.plateNumber.strip().upper()
    masked_plate = f"{display_plate[:2]}***{display_plate[-2:]}" if len(display_plate) > 4 else "***"

    # 6. Retrieve real on-chain transaction reference if available
    tx_ref = "N/A"
    if reg and reg.tx_hash:
        tx_ref = reg.tx_hash
    elif provider_res.traceable_reference and provider_res.traceable_reference != "N/A":
        tx_ref = provider_res.traceable_reference

    # Prepare permitted vehicle details if available
    permitted = None
    if provider_res.vehicle_class or (reg and reg.vehicle_class):
        permitted = {
            "vehicleClass": provider_res.vehicle_class or (reg.vehicle_class if reg else None),
            "fuelType": provider_res.fuel_type or (reg.fuel_type if reg else None),
            "issuingRto": provider_res.issuing_authority or (reg.issuing_rto if reg else None),
            "registrationDate": provider_res.registration_date or (reg.registration_date if reg else None),
            "fitnessExpiry": provider_res.fitness_expiry or (reg.fitness_expiry if reg else None),
        }

    return VerificationResult(
        status=status_text,
        statusCode=status_code,
        protectedId=protected_id.hex(),
        maskedPlate=masked_plate,
        txReference=tx_ref,
        outcome=provider_res.outcome.value,
        authoritativeSource=provider_res.source,
        isOfficialGovernmentSource=provider_res.is_official_national_source,
        verificationMessage=provider_res.message,
        traceableReference=tx_ref if tx_ref != "N/A" else provider_res.traceable_reference,
        formatCategory=provider_res.format_category,
        permittedDetails=permitted,
        databaseStatus=provider_res.database_status,
        blockchainStatus=blockchain_status
    )

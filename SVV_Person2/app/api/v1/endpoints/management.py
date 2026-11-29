import math
from fastapi import APIRouter, HTTPException, Depends, Header, Query
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
from app.services.admin_service import AdminService
from app.repositories.vehicle_repository import MockVehicleRepository, get_repository
from app.core.config import get_settings
from app.core.security import verify_token

router = APIRouter()

# ==========================================
# REQUEST/RESPONSE MODELS
# ==========================================

class VehicleCreate(BaseModel):
    registration_number: str
    registration_date: Optional[str] = None
    reg_year: Optional[int] = None
    state: Optional[str] = None
    rto_office: Optional[str] = None
    category: Optional[str] = None
    sub_type: Optional[str] = None
    brand: Optional[str] = None
    fuel_type: Optional[str] = None
    emission_norm: Optional[str] = None
    engine_cc: Optional[int] = None
    seating_capacity: Optional[int] = None
    vehicle_age: Optional[int] = None
    status: str = "ACTIVE"
    reason: Optional[str] = "New Registration"

class VehicleUpdate(BaseModel):
    model_config = ConfigDict(extra="allow")

    status: Optional[str] = None
    brand: Optional[str] = None
    fuel_type: Optional[str] = None
    emission_norm: Optional[str] = None
    engine_cc: Optional[int] = None
    seating_capacity: Optional[int] = None
    vehicle_age: Optional[int] = None
    reason: Optional[str] = None

class VehicleResponse(BaseModel):
    id: str
    registration_number: str
    status: str
    brand: Optional[str] = None

class HistoryResponse(BaseModel):
    id: str
    action: str
    changed_field: Optional[str]
    old_value: Optional[str]
    new_value: Optional[str]
    changed_at: Optional[str]
    changed_by: str
    reason: Optional[str]

class VehicleDetailResponse(BaseModel):
    id: str
    registration_number: str
    status: str
    registration_date: Optional[str] = None
    reg_year: Optional[int] = None
    state: Optional[str] = None
    rto_office: Optional[str] = None
    category: Optional[str] = None
    sub_type: Optional[str] = None
    brand: Optional[str] = None
    fuel_type: Optional[str] = None
    emission_norm: Optional[str] = None
    engine_cc: Optional[int] = None
    seating_capacity: Optional[int] = None
    vehicle_age: Optional[int] = None

class PaginatedVehicleListResponse(BaseModel):
    items: List[VehicleDetailResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    has_next: bool
    has_prev: bool

class VehicleStatsResponse(BaseModel):
    total: int
    active: int
    expired: int
    revoked: int
    other: int
    statuses_sum: int
    reconciled: bool
    source: str

def _to_vehicle_detail(v) -> VehicleDetailResponse:
    return VehicleDetailResponse(
        id=v.id,
        registration_number=v.registration_number,
        status=v.status,
        registration_date=v.registration_date,
        reg_year=v.reg_year,
        state=v.state,
        rto_office=v.rto_office,
        category=v.category,
        sub_type=v.sub_type,
        brand=v.brand,
        fuel_type=v.fuel_type,
        emission_norm=v.emission_norm,
        engine_cc=v.engine_cc,
        seating_capacity=v.seating_capacity,
        vehicle_age=v.vehicle_age,
    )

# ==========================================
# SECURITY DEPENDENCY
# ==========================================

async def verify_admin_token(x_admin_token: Optional[str] = Header(None)):
    """
    Prototype-level authentication.
    Checks for the ADMIN_API_KEY in the request header using constant-time comparison.
    Fails closed if ADMIN_API_KEY is not configured on the server.
    """
    settings = get_settings()
    admin_key = getattr(settings, "ADMIN_API_KEY", None)

    if not admin_key:
        raise HTTPException(
            status_code=500,
            detail="Admin configuration is missing on the server."
        )

    if not x_admin_token or not verify_token(x_admin_token, admin_key):
        raise HTTPException(
            status_code=403,
            detail="Unauthorized: Invalid or missing Admin Token."
        )
    return "admin_user"

# ==========================================
# DEPENDENCY INJECTION
# ==========================================

def get_admin_service():
    repo = get_repository()
    return AdminService(repo)

# ==========================================
# ENDPOINTS
# ==========================================

@router.post("/vehicles", response_model=VehicleResponse, status_code=201)
async def register_vehicle(
    data: VehicleCreate,
    admin_user: str = Depends(verify_admin_token),
    service: AdminService = Depends(get_admin_service)
):
    """Register a new vehicle."""
    try:
        # Use model_dump() for Pydantic v2
        vehicle = service.register_vehicle(data.model_dump(), admin_user)
        return VehicleResponse(
            id=vehicle.id,
            registration_number=vehicle.registration_number,
            status=vehicle.status,
            brand=vehicle.brand
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        # Log the error here if a logger is available
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")

@router.patch("/vehicles/{vehicle_id}", response_model=VehicleResponse)
async def update_vehicle(
    vehicle_id: str,
    data: VehicleUpdate,
    admin_user: str = Depends(verify_admin_token),
    service: AdminService = Depends(get_admin_service)
):
    """Update vehicle details."""
    try:
        # Use model_dump(exclude_unset=True) for Pydantic v2
        updates = data.model_dump(exclude_unset=True)
        updated = service.update_vehicle_details(vehicle_id, updates, admin_user)
        return VehicleResponse(
            id=updated.id,
            registration_number=updated.registration_number,
            status=updated.status,
            brand=updated.brand
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail="Internal server error.")

@router.get("/vehicles/{vehicle_id}/history", response_model=List[HistoryResponse])
async def get_vehicle_history(
    vehicle_id: str,
    admin_user: str = Depends(verify_admin_token),
    service: AdminService = Depends(get_admin_service)
):
    """Get audit trail for a vehicle."""
    history = service.get_history(vehicle_id)
    return [
        HistoryResponse(
            id=log.id,
            action=log.action,
            changed_field=log.changed_field,
            old_value=log.old_value,
            new_value=log.new_value,
            changed_at=str(log.changed_at),
            changed_by=log.changed_by,
            reason=log.reason
        ) for log in history
    ]

@router.get("/vehicles", response_model=List[VehicleDetailResponse])
async def list_vehicles(
    search: Optional[str] = None,
    status: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    admin_user: str = Depends(verify_admin_token),
    service: AdminService = Depends(get_admin_service)
):
    """List and search vehicles with administrative authentication (preserves array response contract)."""
    try:
        vehicles, _ = service.list_vehicles_paginated(
            search=search,
            status=status,
            page=page,
            page_size=page_size,
        )
        return [_to_vehicle_detail(v) for v in vehicles]
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Vehicle database unavailable while listing records.") from exc

@router.get("/vehicles/paginated", response_model=PaginatedVehicleListResponse)
async def list_vehicles_paginated(
    search: Optional[str] = None,
    status: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    admin_user: str = Depends(verify_admin_token),
    service: AdminService = Depends(get_admin_service)
):
    """Paginated vehicle registry endpoint with exact filtered total and deterministic ordering."""
    try:
        vehicles, total = service.list_vehicles_paginated(
            search=search,
            status=status,
            page=page,
            page_size=page_size,
        )
        total_pages = math.ceil(total / page_size) if total > 0 else 1
        return PaginatedVehicleListResponse(
            items=[_to_vehicle_detail(v) for v in vehicles],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
            has_next=page < total_pages and total > 0,
            has_prev=page > 1,
        )
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Vehicle database unavailable while querying registry.") from exc

@router.get("/vehicles/stats", response_model=VehicleStatsResponse)
async def get_vehicle_stats(
    admin_user: str = Depends(verify_admin_token),
    service: AdminService = Depends(get_admin_service)
):
    """Aggregate exact vehicle counts directly from the authoritative database."""
    try:
        stats = service.get_vehicle_stats()
        return VehicleStatsResponse(**stats)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Vehicle database unavailable while computing registry statistics.") from exc

@router.get("/vehicles/{identifier}", response_model=VehicleDetailResponse)
async def get_vehicle(
    identifier: str,
    admin_user: str = Depends(verify_admin_token),
    service: AdminService = Depends(get_admin_service)
):
    """Get single vehicle by ID or registration number."""
    vehicle = service.repository.get_vehicle_by_id(identifier)
    if not vehicle:
        vehicle = service.repository.get_vehicle_by_reg_number(identifier)
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle record not found.")
    return _to_vehicle_detail(vehicle)

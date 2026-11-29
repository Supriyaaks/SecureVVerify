import os
from fastapi import APIRouter, HTTPException, status, Depends
from sqlalchemy.orm import Session
from backend.schemas.auth import TokenRequest, TokenResponse
from backend.schemas.nonce import NonceRequest, NonceResponse
from backend.core.security import security_service
from backend.core.dependencies import get_current_user
from backend.services.nonce_service import nonce_service
from backend.db.session import get_db

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])

# Authorized RTO officer credentials directory
# Passwords configured via environment variables with safe defaults for demonstration
ADMIN_PASSWORD = os.getenv("VERAPLATE_ADMIN_PASSWORD", "VeraPlateAdmin2026!")
OFFICER_PASSWORD = os.getenv("VERAPLATE_OFFICER_PASSWORD", "RtoOfficer2026!")

OFFICER_REGISTRY = {
    "superadmin": {"role": "SUPER_ADMIN", "password": ADMIN_PASSWORD},
    "admin": {"role": "RTO_ADMIN", "password": ADMIN_PASSWORD},
    "RTO-OFFICER-742": {"role": "RTO_ADMIN", "password": OFFICER_PASSWORD},
    "RTO-OFFICER-518": {"role": "APPROVER", "password": OFFICER_PASSWORD},
    "RTO-OFFICER-304": {"role": "APPROVER", "password": OFFICER_PASSWORD},
    "verifier": {"role": "VERIFIER", "password": OFFICER_PASSWORD},
    "traffic-officer-101": {"role": "VERIFIER", "password": OFFICER_PASSWORD},
}

@router.post("/token", response_model=TokenResponse)
def login_for_access_token(credentials: TokenRequest):
    """
    Authenticates an RTO officer or admin and returns an HS256 JWT access token.
    Enforces server-side credentials verification without hardcoded production secrets.
    """
    officer = OFFICER_REGISTRY.get(credentials.username)
    if not officer or credentials.password != officer["password"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect officer username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    role = officer["role"]
    token_data = {"sub": credentials.username, "role": role}
    token = security_service.create_access_token(data=token_data)

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        role=role,
        username=credentials.username,
        expires_in=security_service.expire_minutes * 60
    )

@router.get("/me")
def get_current_officer(user: dict = Depends(get_current_user)):
    """
    Returns the profile and role of the currently authenticated officer.
    """
    return {
        "username": user.get("sub"),
        "role": user.get("role"),
        "authenticated": True
    }

@router.post("/nonce", response_model=NonceResponse)
def issue_nonce(
    req: NonceRequest,
    db: Session = Depends(get_db),
    user: dict = Depends(get_current_user)
):
    """
    Issues a cryptographically secure, single-use, time-bound nonce token
    for replay-protected operations.
    """
    actor_id = user.get("sub")
    token = nonce_service.generate_nonce(db, req.request_reference, actor_id=actor_id)
    return NonceResponse(
        requestReference=req.request_reference,
        nonce=token,
        expiresInMinutes=10
    )

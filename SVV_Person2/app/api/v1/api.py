from fastapi import APIRouter
from app.api.v1.endpoints import verification, management

api_router = APIRouter()
api_router.include_router(verification.router, prefix="/verify", tags=["Verification"])
api_router.include_router(management.router, prefix="/management", tags=["Management"])

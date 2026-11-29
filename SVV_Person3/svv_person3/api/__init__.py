"""
SecureVVerify — Person 3: API Subpackage.

Exposes:
- router: FastAPI APIRouter with verification, health, and readiness endpoints
- get_pipeline: FastAPI dependency for Person3Pipeline
- schemas: Request and response schemas
"""

from svv_person3.api.router import router, get_pipeline
from svv_person3.api.schemas import (
    ManualVerificationRequest,
    OCRVerificationRequest,
    HealthResponse,
    ReadinessResponse,
)

__all__ = [
    "router",
    "get_pipeline",
    "ManualVerificationRequest",
    "OCRVerificationRequest",
    "HealthResponse",
    "ReadinessResponse",
]

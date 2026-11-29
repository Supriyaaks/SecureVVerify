"""
SecureVVerify — Person 3: API Request and Response Schemas.

Defines Pydantic models for the Person 3 HTTP API:
- Manual Verification Request (POST /api/v1/privacy/verify/manual)
- OCR Verification Request (POST /api/v1/privacy/verify/ocr)
- Health and Readiness Check Responses
"""

from typing import Optional
from pydantic import BaseModel, Field, ConfigDict

from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
)
from svv_person3.models.person4_contract import (
    Person4VerificationOutput,
)


class ManualVerificationRequest(Person2ManualVerificationRequest):
    """
    Request payload for manual vehicle verification through the privacy pipeline.
    Expects an authoritative registration plate string (e.g. 'KA01AB1234').
    """
    pass


class OCRVerificationRequest(Person2OCRVerificationRequest):
    """
    Request payload for OCR vehicle verification through the privacy pipeline.
    Receives an already-extracted registration number and optional confidence metrics.
    Does NOT accept or process raw image files.
    """
    pass


class HealthResponse(BaseModel):
    """Basic service health check response."""
    model_config = ConfigDict(extra="forbid")

    status: str = Field(default="healthy", description="Service status.")
    module: str = Field(
        default="Person 3: Privacy & Cryptographic Security",
        description="Module identifier."
    )


class ReadinessResponse(BaseModel):
    """Deep readiness check response reflecting upstream Person 2 dependency status."""
    model_config = ConfigDict(extra="forbid")

    status: str = Field(..., description="Overall readiness status ('ready' or 'not_ready').")
    person2_status: str = Field(..., description="Upstream Person 2 status ('healthy' or 'unhealthy').")
    message: Optional[str] = Field(default=None, description="Detailed readiness message.")

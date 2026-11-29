"""
Pydantic v2 request and response schemas for SecureVVerify Gateway.
Strict extra='forbid' on auth and mutation payloads to prevent mass-assignment or role escalation.
"""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)
    portal_role: Optional[Literal["VERIFIER", "RTO_ADMIN", "RTO_APPROVER"]] = None


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)


class UserProfileResponse(BaseModel):
    id: str
    full_name: str
    email: str
    role: str
    status: str
    created_at: str
    approver_slot: Optional[int] = None
    wallet_address: Optional[str] = None


class SessionInfoResponse(BaseModel):
    jti: str
    issued_at: str
    expires_at: str
    absolute_expires_at: str


class AuthResponse(BaseModel):
    user: UserProfileResponse
    session: SessionInfoResponse
    csrf_token: str


class ManualVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    registration_number: str = Field(..., min_length=1, max_length=64)


class OcrVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    registration_number: str = Field(..., max_length=64)
    confidence_score: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    image_id: Optional[str] = Field(default=None, max_length=128)


class OcrFailureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stage: Literal["NO_PLATE_DETECTED", "PERSON1_ERROR"]
    http_status: Optional[int] = Field(default=None, ge=100, le=599)
    message: Optional[str] = Field(default=None, max_length=256)


class UserStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ACTIVE", "DISABLED"]


class Person2VehicleCreatePayload(BaseModel):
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


class Person2VehicleUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    status: Optional[str] = None
    brand: Optional[str] = None
    fuel_type: Optional[str] = None
    emission_norm: Optional[str] = None
    engine_cc: Optional[int] = None
    seating_capacity: Optional[int] = None
    vehicle_age: Optional[int] = None
    reason: Optional[str] = None


class VerificationLogResponse(BaseModel):
    id: str
    correlation_id: str
    actor_email: Optional[str] = None
    masked_plate: str
    verification_type: str
    classification: str
    verification_status: str
    processing_status: str
    failure_source: Optional[str] = None
    http_status: int
    message: str
    ocr_confidence: Optional[float] = None
    hmac_protected_id: Optional[str] = None
    sha256_commitment: Optional[str] = None
    session_nonce: Optional[str] = None
    nonce_consumed: Optional[bool] = None
    encrypted_audit_status: str
    verification_id: Optional[str] = None
    proposal_id: Optional[str] = None
    operation_hash: Optional[str] = None
    approval_count: int = 0
    required_approvals: int = 2
    blockchain_status: str
    blockchain_tx_hash: Optional[str] = None
    blockchain_block_number: Optional[int] = None
    blockchain_contract_address: Optional[str] = None
    blockchain_error_code: Optional[str] = None
    blockchain_confirmed: bool
    source_timestamp: Optional[str] = None
    verified_at: str


class ApproverProvisionRequest(BaseModel):
    """Protected RTO_ADMIN payload to provision/replace a fixed server-bound approver slot."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)


class GovernanceActionRequest(BaseModel):
    """Strict payload for approver approval / execution. Never accepts wallet, slot, or private key."""

    model_config = ConfigDict(extra="forbid")

    note: Optional[str] = Field(default=None, max_length=256)


class GovernanceAuditLogResponse(BaseModel):
    id: str
    proposal_id: Optional[str] = None
    verification_id: Optional[str] = None
    correlation_id: Optional[str] = None
    action: str
    actor_user_id: Optional[str] = None
    actor_email: Optional[str] = None
    actor_role: str
    approver_slot: Optional[int] = None
    wallet_address: Optional[str] = None
    transaction_hash: Optional[str] = None
    block_number: Optional[int] = None
    blockchain_status: Optional[str] = None
    details: str
    created_at: str

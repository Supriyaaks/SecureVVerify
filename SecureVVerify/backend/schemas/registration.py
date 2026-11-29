from pydantic import BaseModel, Field, ConfigDict
from typing import Optional
from datetime import datetime

class RegistrationCreate(BaseModel):
    """
    Schema for creating a vehicle registration record.
    Supports both camelCase (from React frontend) and snake_case (standard API clients).
    """
    model_config = ConfigDict(populate_by_name=True)

    registration_number: str = Field(..., alias="registrationNumber", min_length=4, max_length=20)
    status: str = Field("ACTIVE", description="Initial registration status")
    vehicle_class: Optional[str] = Field(None, alias="vehicleClass")
    fuel_type: Optional[str] = Field(None, alias="fuelType")
    issuing_rto: Optional[str] = Field(None, alias="issuingRto")
    registration_date: Optional[str] = Field(None, alias="registrationDate")
    fitness_expiry: Optional[str] = Field(None, alias="fitnessExpiry")
    owner_category: Optional[str] = Field(None, alias="ownerCategory")
    registration_reference: Optional[str] = Field(None, alias="registrationReference")
    nonce: Optional[str] = Field(None, description="Optional single-use nonce for replay protection")

class RegistrationResponse(BaseModel):
    """
    Schema for serialized vehicle registration records returned by the API.
    Provides fields matching the frontend RegistrationRecord interface while maintaining
    full cryptographic and audit transparency.
    """
    model_config = ConfigDict(populate_by_name=True, from_attributes=True)

    id: str
    registrationNumber: str
    normalizedRegistrationNumber: str
    protectedIdentifier: str
    status: str
    vehicleClass: Optional[str] = None
    fuelType: Optional[str] = None
    issuingRto: Optional[str] = None
    registrationDate: Optional[str] = None
    fitnessExpiry: Optional[str] = None
    ownerCategory: Optional[str] = None
    onChainRegistered: bool = False
    blockchainStatus: str = "OFF_CHAIN_SAVED"
    txHash: Optional[str] = None
    lastUpdated: Optional[str] = None
    isFlaggedForReview: bool = False
    flagReason: Optional[str] = None

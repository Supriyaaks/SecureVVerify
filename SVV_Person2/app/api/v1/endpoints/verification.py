from fastapi import APIRouter, HTTPException, Depends, Header
from pydantic import BaseModel, Field
from typing import List, Optional
from app.services.validation_service import process_vehicle_input, validate_format, InputValidationError
from app.services.verification_service import VerificationService, VerificationResult
from app.services.classification_service import ClassificationService
from app.services.result_service import ResultService, VerificationReport
from app.repositories.vehicle_repository import MockVehicleRepository, get_repository

router = APIRouter()

# ==========================================
# RESPONSE MODELS
# ==========================================

class VehicleInput(BaseModel):
    registration_number: str

class OCRVehicleInput(BaseModel):
    registration_number: str
    confidence_score: Optional[float] = Field(None, ge=0.0, le=1.0)
    image_id: Optional[str] = None

class InputResponse(BaseModel):
    normalized_number: str
    status: str = "PROCESSED"
    validation_result: str

# ==========================================
# DEPENDENCY INJECTION
# ==========================================

def get_verification_service():
    """
    Provides the VerificationService configured with the active repository (Mock or Supabase).
    """
    repo = get_repository()
    return VerificationService(repo)

def get_classification_service():
    """
    Provides the ClassificationService.
    """
    return ClassificationService()

def get_result_service():
    """
    Provides the ResultService.
    """
    return ResultService()

# ==========================================
# ENDPOINTS
# ==========================================

@router.post("/input", response_model=InputResponse)
async def verify_input(data: VehicleInput):
    """
    Feature 1 & 2: Accepts, normalizes, and structurally validates numbers.
    Preserved for backward compatibility.
    """
    try:
        normalized = process_vehicle_input(data.registration_number)
        result = validate_format(normalized)
        return InputResponse(
            normalized_number=normalized,
            status="PROCESSED",
            validation_result=result
        )
    except InputValidationError as e:
        raise HTTPException(status_code=400, detail=e.message)

@router.post("/verify", response_model=VerificationReport)
async def verify_vehicle_complete(
    data: VehicleInput,
    verification_service: VerificationService = Depends(get_verification_service),
    classification_service: ClassificationService = Depends(get_classification_service),
    result_service: ResultService = Depends(get_result_service)
):
    """
    Complete verification workflow.
    Input -> (F1) Normalize -> (F2) Validate -> (F4) Match -> (F5) Classify -> (F7) Result Generation.
    """
    try:
        # 1. Perform the database matching (F1, F2, F4)
        match_result = verification_service.verify_vehicle(data.registration_number)

        # 2. Classify the result (F5)
        classification = classification_service.classify(match_result.result)

        # 3. Generate the standardized report (F7)
        report = result_service.generate_report(match_result.registration_number, classification)

        return report
    except InputValidationError as e:
        raise HTTPException(status_code=400, detail=e.message)

@router.post("/ocr", response_model=VerificationReport)
async def verify_ocr_complete(
    data: OCRVehicleInput,
    verification_service: VerificationService = Depends(get_verification_service),
    classification_service: ClassificationService = Depends(get_classification_service),
    result_service: ResultService = Depends(get_result_service)
):
    """
    OCR-based verification workflow.
    Input -> (OCR Fail Check) -> (F1) Normalize -> (F2) Validate -> (F4) Match -> (F5) Classify -> (F7) Result Generation.
    """
    try:
        # 1. Handle OCR extraction failure
        # If registration_number is missing, null, or whitespace-only
        if not data.registration_number or not data.registration_number.strip():
            # Use ResultService to generate a standardized report for OCR_EXTRACTION_FAILED
            return result_service.generate_report("", "OCR_EXTRACTION_FAILED")

        # 2. Continue through standard pipeline
        match_result = verification_service.verify_vehicle(data.registration_number)
        classification = classification_service.classify(match_result.result)
        report = result_service.generate_report(match_result.registration_number, classification)

        return report
    except InputValidationError as e:
        # Feature 1 errors (like empty input) are handled by result_service as OCR_EXTRACTION_FAILED
        return result_service.generate_report("", "OCR_EXTRACTION_FAILED")

"""
SecureVVerify — Person 3: Privacy Verification HTTP Router.

Exposes:
- POST /api/v1/privacy/verify/manual: Ingests registration number, verifies via Person 2,
  applies PrivacyService cryptographic transformations, and returns Person4VerificationOutput.
- POST /api/v1/privacy/verify/ocr: Ingests extracted registration number and optional confidence,
  verifies via Person 2 OCR endpoint, applies PrivacyService transformations, and returns
  Person4VerificationOutput.
- GET /health: Basic service liveness health check.
- GET /ready: Upstream readiness check delegating to Person 2 health check.
"""

import logging
from typing import Optional
from fastapi import APIRouter, Depends, Request, HTTPException, status
from fastapi.responses import JSONResponse

from svv_person3.models.person4_contract import Person4VerificationOutput
from svv_person3.services.pipeline import Person3Pipeline
from svv_person3.services.person2_adapter import (
    Person2AdapterError,
    Person2ConnectionError,
    Person2TimeoutError,
    Person2HTTPStatusError,
    Person2InvalidJSONError,
    Person2ResponseValidationError,
)
from svv_person3.services.privacy_service import (
    PrivacyServiceError,
    InvalidInputError,
    NonceLifecycleError,
    CryptographicOperationError,
)
from svv_person3.config import ConfigurationError
from svv_person3.api.schemas import (
    ManualVerificationRequest,
    OCRVerificationRequest,
    HealthResponse,
    ReadinessResponse,
)

logger = logging.getLogger("svv_person3.api.router")

router = APIRouter()


def get_pipeline(request: Request) -> Person3Pipeline:
    """
    FastAPI dependency resolving the shared Person3Pipeline instance from application state.
    Raises HTTP 503 if the pipeline is uninitialized or shut down.
    """
    pipeline = getattr(request.app.state, "pipeline", None)
    if pipeline is None:
        logger.error("Privacy verification pipeline requested but not initialized on application state.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Privacy verification pipeline is uninitialized or unavailable."
        )
    return pipeline


# ==============================================================================
# VERIFICATION ENDPOINTS
# ==============================================================================

@router.post(
    "/verify/manual",
    response_model=Person4VerificationOutput,
    status_code=status.HTTP_200_OK,
    summary="Manual Vehicle Privacy Verification",
    description="Verifies a vehicle registration number via Person 2 and applies cryptographic privacy transformations.",
)
async def verify_manual(
    request_data: ManualVerificationRequest,
    pipeline: Person3Pipeline = Depends(get_pipeline),
) -> Person4VerificationOutput:
    """
    Executes manual vehicle verification workflow:
    1. Validates request payload structure.
    2. Dispatches request to Person 2 manual verification endpoint.
    3. Ingests unmutated Person 2 verification decision.
    4. Executes PrivacyService (HMAC ID, Salted Commitment, Nonce consumption, AES-256-GCM).
    5. Returns complete Person4VerificationOutput contract.
    """
    logger.info("Executing manual privacy verification request")
    try:
        return await pipeline.verify_manual(request_data)
    except Person2TimeoutError as e:
        logger.warning("Upstream Person 2 request timed out during manual verification")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Upstream Person 2 verification service timed out."
        ) from e
    except Person2ConnectionError as e:
        logger.warning("Upstream Person 2 connection failed during manual verification")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to connect to upstream Person 2 verification service."
        ) from e
    except (Person2InvalidJSONError, Person2ResponseValidationError) as e:
        logger.warning("Upstream Person 2 returned invalid or malformed response during manual verification")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Upstream Person 2 returned an invalid or malformed response."
        ) from e
    except Person2HTTPStatusError as e:
        logger.warning(f"Upstream Person 2 returned non-success HTTP status {e.status_code} during manual verification")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Upstream Person 2 returned HTTP {e.status_code}."
        ) from e
    except (PrivacyServiceError, CryptographicOperationError, NonceLifecycleError, ConfigurationError) as e:
        logger.error("Cryptographic privacy transformation failure during manual verification")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Cryptographic privacy processing failed."
        ) from e
    except Exception as e:
        logger.error("Unexpected error occurred during manual verification processing")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error during verification processing."
        ) from e


@router.post(
    "/verify/ocr",
    response_model=Person4VerificationOutput,
    status_code=status.HTTP_200_OK,
    summary="OCR-Extracted Vehicle Privacy Verification",
    description="Verifies an already-extracted registration plate via Person 2 and applies cryptographic privacy transformations.",
)
async def verify_ocr(
    request_data: OCRVerificationRequest,
    pipeline: Person3Pipeline = Depends(get_pipeline),
) -> Person4VerificationOutput:
    """
    Executes OCR vehicle verification workflow:
    1. Validates request payload (registration number, confidence, image id).
    2. Dispatches request to Person 2 OCR verification endpoint.
    3. Ingests unmutated Person 2 verification decision.
    4. Executes PrivacyService (HMAC ID, Salted Commitment, Nonce consumption, AES-256-GCM).
       Suppresses vehicle identifiers if outcome is OCR_EXTRACTION_FAILED or MALFORMED.
    5. Returns complete Person4VerificationOutput contract.
    """
    logger.info("Executing OCR privacy verification request")
    try:
        return await pipeline.verify_ocr(request_data)
    except Person2TimeoutError as e:
        logger.warning("Upstream Person 2 request timed out during OCR verification")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Upstream Person 2 verification service timed out."
        ) from e
    except Person2ConnectionError as e:
        logger.warning("Upstream Person 2 connection failed during OCR verification")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to connect to upstream Person 2 verification service."
        ) from e
    except (Person2InvalidJSONError, Person2ResponseValidationError) as e:
        logger.warning("Upstream Person 2 returned invalid or malformed response during OCR verification")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Upstream Person 2 returned an invalid or malformed response."
        ) from e
    except Person2HTTPStatusError as e:
        logger.warning(f"Upstream Person 2 returned non-success HTTP status {e.status_code} during OCR verification")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Upstream Person 2 returned HTTP {e.status_code}."
        ) from e
    except (PrivacyServiceError, CryptographicOperationError, NonceLifecycleError, ConfigurationError) as e:
        logger.error("Cryptographic privacy transformation failure during OCR verification")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Cryptographic privacy processing failed."
        ) from e
    except Exception as e:
        logger.error("Unexpected error occurred during OCR verification processing")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal server error during verification processing."
        ) from e


# ==============================================================================
# HEALTH & READINESS ENDPOINTS
# ==============================================================================

@router.get(
    "/health",
    response_model=HealthResponse,
    status_code=status.HTTP_200_OK,
    summary="Person 3 Liveness Health Check",
    description="Returns service liveness status for Person 3.",
)
async def health_check() -> HealthResponse:
    """Returns basic liveness health status for Person 3."""
    return HealthResponse(status="healthy", module="Person 3: Privacy & Cryptographic Security")


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    status_code=status.HTTP_200_OK,
    summary="Person 3 Dependency Readiness Check",
    description="Checks if Person 3 and its upstream dependencies (Person 2) are healthy and ready to serve requests.",
)
async def readiness_check(
    pipeline: Person3Pipeline = Depends(get_pipeline),
) -> ReadinessResponse:
    """
    Deep readiness check delegating to Person 2 health check.
    Fails with HTTP 503 if Person 2 is unavailable or unhealthy.
    """
    try:
        is_ready = await pipeline.health_check()
    except Exception as e:
        logger.warning("Health check execution against Person 2 raised exception")
        is_ready = False

    if not is_ready:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=ReadinessResponse(
                status="not_ready",
                person2_status="unhealthy",
                message="Upstream Person 2 verification service is unreachable or unhealthy."
            ).model_dump()
        )

    return ReadinessResponse(
        status="ready",
        person2_status="healthy",
        message="All upstream dependencies are operational."
    )

"""
SecureVVerify — Person 3: Final Pipeline & Orchestrator Service.

Phase 4, Step 8:
- Connects Person2Adapter, PrivacyService, Person2VerificationResponse, and Person4VerificationOutput.
- Supports manual verification (POST /api/v1/verify/verify via Person2Adapter).
- Supports OCR verification (POST /api/v1/verify/ocr via Person2Adapter).
- Enforces Person 2 as the sole authority for classification and verification status.
- Coordinates atomic session nonce consumption and replay defense.
- Derives HMAC protected vehicle identifiers and salted SHA-256 commitments for eligible outcomes.
- Encrypts audit preimages using AES-256-GCM.
- Formats privacy-preserving masked plates for display.
- Produces the complete Person4VerificationOutput contract with blockchain records in PENDING status.
- Safely manages dependency lifecycle (injected vs owned).
- Prevents leakage of registration numbers, cryptographic secrets, or sensitive audit records in logs.
"""

import logging
from typing import Optional, Union, Dict, Any

from svv_person3.config import Settings, load_settings
from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
    Person2VerificationResponse,
)
from svv_person3.models.person4_contract import (
    Person4VerificationOutput,
)
from svv_person3.crypto.nonce_manager import IssuedNonce
from svv_person3.services.person2_adapter import (
    Person2Adapter,
    Person2AdapterError,
    Person2ConnectionError,
    Person2TimeoutError,
    Person2HTTPStatusError,
    Person2InvalidJSONError,
    Person2ResponseValidationError,
)
from svv_person3.services.privacy_service import (
    PrivacyService,
    PrivacyServiceError,
    InvalidInputError,
    NonceLifecycleError,
    CryptographicOperationError,
)


logger = logging.getLogger("svv_person3.services.pipeline")


# ==============================================================================
# PIPELINE EXCEPTIONS
# ==============================================================================

class PipelineError(Exception):
    """Base exception for Person3Pipeline orchestration failures."""
    pass


# ==============================================================================
# PERSON 3 PIPELINE ORCHESTRATOR
# ==============================================================================

class Person3Pipeline:
    """
    Final orchestrator coordinating vehicle verification between Person 2
    and the Person 3 privacy cryptographic security layer.

    Workflow:
    Caller -> Pipeline.verify_manual() / verify_ocr()
           -> Person2Adapter (HTTP call to Person 2 verification service)
           -> Validated Person2VerificationResponse
           -> PrivacyService.process_verification()
           -> CryptographicProofMetadata (HMAC ID, Salted Commitment, Nonce, AES-256-GCM)
           -> Final Person4VerificationOutput (ready for Person 4 / blockchain settlement).
    """

    def __init__(
        self,
        settings: Optional[Settings] = None,
        person2_adapter: Optional[Person2Adapter] = None,
        privacy_service: Optional[PrivacyService] = None,
    ):
        """
        Initializes Person3Pipeline with optional dependency injection.

        Args:
            settings: Optional Settings override.
            person2_adapter: Optional Person2Adapter instance (injected for testing/mocking).
            privacy_service: Optional PrivacyService instance (injected for testing/mocking).
        """
        self.settings = settings if settings is not None else load_settings()

        if person2_adapter is not None:
            self.person2_adapter = person2_adapter
            self._owns_adapter = False
        else:
            self.person2_adapter = Person2Adapter(settings=self.settings)
            self._owns_adapter = True

        if privacy_service is not None:
            self.privacy_service = privacy_service
            self._owns_privacy_service = False
        else:
            self.privacy_service = PrivacyService(settings=self.settings)
            self._owns_privacy_service = True

    async def __aenter__(self) -> "Person3Pipeline":
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        await self.close()

    async def close(self) -> None:
        """
        Closes internally owned dependencies.
        Does NOT close externally injected dependencies.
        """
        if self._owns_adapter and self.person2_adapter is not None:
            await self.person2_adapter.close()
            self.person2_adapter = None

        if self._owns_privacy_service and self.privacy_service is not None:
            self.privacy_service.close()
            self.privacy_service = None

    async def verify_manual(
        self,
        registration_number: Union[str, Person2ManualVerificationRequest, Dict[str, Any]],
        session_nonce: Optional[Union[str, IssuedNonce]] = None,
        salt: Optional[Union[bytes, str]] = None,
        include_salt_in_proof: bool = False,
    ) -> Person4VerificationOutput:
        """
        Executes manual vehicle verification through the Person 3 pipeline:
        1. Validates request using Person2ManualVerificationRequest.
        2. Queries Person 2 manual verification API (POST /api/v1/verify/verify).
        3. Receives validated, unmutated Person2VerificationResponse.
        4. Applies PrivacyService transformations (atomic nonce consumption,
           protected identifier derivation, salted commitment, audit encryption).
        5. Assembles and returns Person4VerificationOutput.

        Args:
            registration_number: Plate string, request model, or dict.
            session_nonce: Optional caller-provided session nonce string or IssuedNonce.
                           If None, PrivacyService automatically issues and consumes a fresh nonce.
            salt: Optional 32-byte salt override for deterministic testing.
            include_salt_in_proof: If True, includes salt_hex in public proof metadata.

        Returns:
            Complete Person4VerificationOutput contract.

        Raises:
            Person2AdapterError: If Person 2 connection, timeout, or HTTP error occurs.
            PrivacyServiceError: If nonce consumption, hashing, or encryption fails.
        """
        # Validate request model
        if isinstance(registration_number, str):
            req_model = Person2ManualVerificationRequest(registration_number=registration_number)
        elif isinstance(registration_number, dict):
            req_model = Person2ManualVerificationRequest(**registration_number)
        elif isinstance(registration_number, Person2ManualVerificationRequest):
            req_model = registration_number
        else:
            raise ValueError(
                f"Invalid registration_number type {type(registration_number).__name__}. "
                "Expected str, dict, or Person2ManualVerificationRequest."
            )

        logger.debug("Executing manual verification pipeline step")

        # Step 1: Query Person 2 verification backend
        person2_response = await self.person2_adapter.verify_manual(req_model)

        # Step 2: Apply cryptographic privacy transformations
        return self.privacy_service.process_verification(
            person2_response=person2_response,
            session_nonce=session_nonce,
            salt=salt,
            include_salt_in_proof=include_salt_in_proof,
        )

    async def verify_ocr(
        self,
        registration_number: Union[str, Person2OCRVerificationRequest, Dict[str, Any]],
        confidence_score: Optional[float] = None,
        image_id: Optional[str] = None,
        session_nonce: Optional[Union[str, IssuedNonce]] = None,
        salt: Optional[Union[bytes, str]] = None,
        include_salt_in_proof: bool = False,
    ) -> Person4VerificationOutput:
        """
        Executes OCR vehicle verification through the Person 3 pipeline:
        1. Validates request using Person2OCRVerificationRequest.
        2. Queries Person 2 OCR verification API (POST /api/v1/verify/ocr).
        3. Receives validated, unmutated Person2VerificationResponse.
        4. Applies PrivacyService transformations (atomic nonce consumption,
           protected identifier derivation, salted commitment, audit encryption).
        5. Assembles and returns Person4VerificationOutput.

        Args:
            registration_number: Extracted plate string, request model, or dict.
            confidence_score: Optional OCR confidence float (0.0 to 1.0).
            image_id: Optional image reference identifier.
            session_nonce: Optional caller-provided session nonce string or IssuedNonce.
            salt: Optional 32-byte salt override for deterministic testing.
            include_salt_in_proof: If True, includes salt_hex in public proof metadata.

        Returns:
            Complete Person4VerificationOutput contract.

        Raises:
            Person2AdapterError: If Person 2 connection, timeout, or HTTP error occurs.
            PrivacyServiceError: If nonce consumption, hashing, or encryption fails.
        """
        # Validate request model
        if isinstance(registration_number, str):
            req_model = Person2OCRVerificationRequest(
                registration_number=registration_number,
                confidence_score=confidence_score,
                image_id=image_id,
            )
        elif isinstance(registration_number, dict):
            req_model = Person2OCRVerificationRequest(**registration_number)
        elif isinstance(registration_number, Person2OCRVerificationRequest):
            req_model = registration_number
        else:
            raise ValueError(
                f"Invalid input type {type(registration_number).__name__}. "
                "Expected str, dict, or Person2OCRVerificationRequest."
            )

        logger.debug("Executing OCR verification pipeline step")

        # Step 1: Query Person 2 verification backend
        person2_response = await self.person2_adapter.verify_ocr(req_model)

        # Step 2: Apply cryptographic privacy transformations
        return self.privacy_service.process_verification(
            person2_response=person2_response,
            session_nonce=session_nonce,
            salt=salt,
            include_salt_in_proof=include_salt_in_proof,
        )

    async def health_check(self) -> bool:
        """
        Delegates health check to Person 2 verification service.
        Returns True if Person 2 responds with HTTP 200, False otherwise.
        """
        if self.person2_adapter is None:
            return False
        return await self.person2_adapter.health_check()

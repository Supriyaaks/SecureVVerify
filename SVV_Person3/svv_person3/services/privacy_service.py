"""
SecureVVerify — Person 3: Privacy Service Integration.

Phase 4, Step 7:
- Coordinates Person 3 cryptographic modules into one unified privacy service:
  1. Protected Vehicle Identifier derivation (HMAC-SHA-256).
  2. Salted Commitment generation with canonical UTF-8 preimages (SHA-256).
  3. Single-use session nonce management and atomic replay prevention (SQLite WAL).
  4. AES-256-GCM authenticated encryption of complete audit preimages.
  5. Privacy-preserving plate masking for display.
  6. CryptographicProofMetadata assembly.
  7. Person4VerificationOutput compilation.
- Enforces Person 2 Decision Preservation:
  - Person 2 is the sole authority for classification and verification status.
  - All 6 Person 2 response fields are preserved verbatim without mutation.
  - Error and malformed outcomes (OCR_EXTRACTION_FAILED, SYSTEM_ERROR,
    UNKNOWN_STATUS, INVALID_STRUCTURE) are strictly suppressed from receiving
    vehicle identifiers or commitments.
- Ensures fail-closed error handling and zero leakage of secret keys, plaintext
  audit payloads, salts, or plate numbers in logs and exception messages.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Optional, Union, Dict, Any

from svv_person3.config import Settings, ConfigurationError, load_settings
from svv_person3.models.person2_contract import (
    Person2VerificationResponse,
)
from svv_person3.models.proof_models import (
    ProtectedVehicleIdentifier,
    SaltedCommitmentMetadata,
    NonceMetadata,
    AuditEncryptionMetadata,
    CryptographicProofMetadata,
)
from svv_person3.models.person4_contract import (
    Person4VerificationOutput,
    Person4BlockchainRecord,
    mask_registration_plate,
    CONTRACT_VERSION,
)
from svv_person3.crypto.hashing import (
    generate_protected_identifier,
)
from svv_person3.crypto.commitment import (
    generate_salted_commitment,
    is_eligible_for_commitment,
    IneligibleOutcomeError,
    SaltedCommitmentResult,
)
from svv_person3.crypto.nonce_manager import (
    NonceManager,
    IssuedNonce,
    NonceError,
    ReplayedNonceError,
    ExpiredNonceError,
    UnknownNonceError,
    MalformedNonceError,
)
from svv_person3.crypto.encryption import (
    encrypt_audit_payload,
    EncryptionError,
    EncryptedAuditPayload,
)


logger = logging.getLogger("svv_person3.services.privacy_service")


# ==============================================================================
# EXCEPTIONS
# ==============================================================================

class PrivacyServiceError(Exception):
    """Base exception for all PrivacyService operations."""
    pass


class InvalidInputError(PrivacyServiceError):
    """Raised when the input Person 2 response or parameters are invalid."""
    pass


class NonceLifecycleError(PrivacyServiceError):
    """Raised when nonce validation, issuance, or atomic consumption fails."""
    pass


class CryptographicOperationError(PrivacyServiceError):
    """Raised when a cryptographic operation (hashing, commitment, encryption) fails."""
    pass


# ==============================================================================
# PRIVACY SERVICE
# ==============================================================================

class PrivacyService:
    """
    Coordinates cryptographic privacy transformations for SecureVVerify.
    
    Transforms verified Person 2 reports into privacy-preserving Person 4
    contracts containing cryptographic commitments, protected identifiers,
    consumed nonces, and encrypted audit preimages.
    """

    def __init__(
        self,
        settings: Optional[Settings] = None,
        nonce_manager: Optional[NonceManager] = None,
    ):
        """
        Initializes the PrivacyService.
        
        Args:
            settings: Optional Settings override (loads default if None).
            nonce_manager: Optional NonceManager dependency injection for test isolation.
        """
        self.settings = settings if settings is not None else load_settings()

        if nonce_manager is not None:
            self.nonce_manager = nonce_manager
            self._owns_nonce_manager = False
        else:
            self.nonce_manager = NonceManager(settings=self.settings)
            self._owns_nonce_manager = True

    def __enter__(self) -> "PrivacyService":
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.close()

    def close(self) -> None:
        """Closes the underlying nonce manager only if owned by this instance."""
        if self._owns_nonce_manager and self.nonce_manager is not None:
            self.nonce_manager.close()
            self.nonce_manager = None

    def process_verification(
        self,
        person2_response: Person2VerificationResponse,
        session_nonce: Optional[Union[str, IssuedNonce]] = None,
        salt: Optional[Union[bytes, str]] = None,
        include_salt_in_proof: bool = False,
        current_time: Optional[datetime] = None,
    ) -> Person4VerificationOutput:
        """
        Processes a validated Person 2 verification response and generates
        the privacy-preserving output contract for Person 4.

        Execution flow:
        1. Validates Person 2 response model.
        2. Resolves and atomically consumes the session nonce (replay defense).
        3. Derives HMAC protected identifier if outcome is eligible.
        4. Generates salted SHA-256 commitment if outcome is eligible.
        5. Encrypts audit preimage payload via AES-256-GCM.
        6. Derives privacy-preserving masked registration plate.
        7. Assembles CryptographicProofMetadata and Person4VerificationOutput.

        Args:
            person2_response: Validated Person2VerificationResponse from Person 2.
            session_nonce: Optional caller-provided nonce string or IssuedNonce.
                           If None, a fresh nonce is issued and consumed.
            salt: Optional 32-byte salt override for deterministic testing.
            include_salt_in_proof: If True, includes salt_hex in SaltedCommitmentMetadata.
                                   Defaults to False for privacy.
            current_time: Optional datetime override for time-controlled operations/tests.

        Returns:
            Person4VerificationOutput with proof metadata and pending blockchain record.

        Raises:
            InvalidInputError: If person2_response is not a Person2VerificationResponse.
            NonceLifecycleError: If nonce consumption fails (replayed, expired, unknown).
            CryptographicOperationError: If hashing or encryption fails.
        """
        # Step 1: Input Validation
        if not isinstance(person2_response, Person2VerificationResponse):
            raise InvalidInputError(
                f"Expected Person2VerificationResponse, received {type(person2_response).__name__}."
            )

        correlation_id = person2_response.correlation_id
        classification = person2_response.classification
        logger.debug("Processing privacy transformations for correlation_id=%s", correlation_id)

        # Step 2: Session Nonce Lifecycle & Atomic Consumption
        nonce_str, created_at, expires_at = self._resolve_nonce(session_nonce, current_time=current_time)
        self._consume_session_nonce(nonce_str, current_time=current_time)
        now_dt = current_time or datetime.now(timezone.utc)
        consumed_at = now_dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")

        nonce_metadata = NonceMetadata(
            session_nonce=nonce_str,
            is_consumed=True,
            created_at=created_at,
            expires_at=expires_at,
            consumed_at=consumed_at,
        )

        # Step 3: Protected Vehicle Identifier (HMAC-SHA-256)
        protected_identifier_model: Optional[ProtectedVehicleIdentifier] = None
        try:
            raw_protected_id = generate_protected_identifier(
                registration_number=person2_response.registration_number,
                classification=classification,
                settings=self.settings,
            )
            if raw_protected_id is not None:
                protected_identifier_model = ProtectedVehicleIdentifier(
                    protected_identifier=raw_protected_id
                )
        except ConfigurationError as e:
            raise CryptographicOperationError(
                f"Configuration error generating protected identifier: {str(e)}"
            ) from e
        except Exception as e:
            raise CryptographicOperationError(
                f"Unexpected error generating protected identifier: {type(e).__name__}"
            ) from e

        # Step 4: Salted Commitment (SHA-256)
        commitment_metadata: Optional[SaltedCommitmentMetadata] = None
        commitment_result: Optional[SaltedCommitmentResult] = None

        if is_eligible_for_commitment(classification):
            try:
                commitment_result = generate_salted_commitment(
                    person2_response=person2_response,
                    session_nonce=nonce_str,
                    salt=salt,
                )
                commitment_metadata = SaltedCommitmentMetadata.from_commitment_result(
                    commitment_result,
                    include_salt=include_salt_in_proof,
                )
            except IneligibleOutcomeError:
                # Should not occur given is_eligible_for_commitment check, but handle safely
                commitment_metadata = None
                commitment_result = None
            except Exception as e:
                raise CryptographicOperationError(
                    f"Unexpected error generating salted commitment: {type(e).__name__}"
                ) from e

        # Step 5: Audit Preimage AES-256-GCM Encryption
        audit_encryption_metadata = self._encrypt_audit_record(
            person2_response=person2_response,
            session_nonce=nonce_str,
            commitment_result=commitment_result,
        )

        # Step 6: Masked Plate Representation
        masked_plate = mask_registration_plate(
            person2_response.registration_number,
            classification=classification,
        )

        # Step 7: Assemble Proof Metadata Container
        proof_metadata = CryptographicProofMetadata(
            protected_identifier=protected_identifier_model,
            commitment=commitment_metadata,
            nonce=nonce_metadata,
            audit_encryption=audit_encryption_metadata,
        )

        # Step 8: Assemble Person 4 Output Contract
        return Person4VerificationOutput(
            contract_version=CONTRACT_VERSION,
            person2_response=person2_response,
            masked_plate=masked_plate,
            proof_metadata=proof_metadata,
            blockchain_record=Person4BlockchainRecord(),  # Strictly PENDING, is_confirmed=False
        )

    def _resolve_nonce(
        self,
        session_nonce: Optional[Union[str, IssuedNonce]],
        current_time: Optional[datetime] = None,
    ) -> tuple[str, Optional[str], Optional[str]]:
        """Resolves nonce string, created_at, and expires_at timestamps."""
        if self.nonce_manager is None:
            raise NonceLifecycleError("NonceManager is closed or uninitialized.")

        if session_nonce is None:
            try:
                issued = self.nonce_manager.issue_nonce(current_time=current_time)
                return issued.nonce, issued.created_at, issued.expires_at
            except Exception as e:
                raise NonceLifecycleError(f"Failed to issue session nonce: {type(e).__name__}") from e

        if isinstance(session_nonce, IssuedNonce):
            return session_nonce.nonce, session_nonce.created_at, session_nonce.expires_at

        if isinstance(session_nonce, str):
            clean = session_nonce.strip().lower()
            if not clean:
                raise NonceLifecycleError("Caller-provided session nonce cannot be empty.")
            return clean, None, None

        raise NonceLifecycleError(
            f"Invalid session_nonce type {type(session_nonce).__name__}. Expected str, IssuedNonce, or None."
        )

    def _consume_session_nonce(
        self,
        nonce_str: str,
        current_time: Optional[datetime] = None,
    ) -> None:
        """Atomically validates and consumes the session nonce in the persistent store."""
        if self.nonce_manager is None:
            raise NonceLifecycleError("NonceManager is closed or uninitialized.")

        try:
            self.nonce_manager.consume_nonce(nonce_str, current_time=current_time)
        except (ReplayedNonceError, ExpiredNonceError, UnknownNonceError, MalformedNonceError) as e:
            # Propagate specific replay/expiration error cleanly
            raise NonceLifecycleError(f"Nonce validation failed: {str(e)}") from e
        except NonceError as e:
            raise NonceLifecycleError(f"Nonce store error: {type(e).__name__}") from e
        except Exception as e:
            raise NonceLifecycleError(f"Unexpected error consuming nonce: {type(e).__name__}") from e

    def _encrypt_audit_record(
        self,
        person2_response: Person2VerificationResponse,
        session_nonce: str,
        commitment_result: Optional[SaltedCommitmentResult],
    ) -> AuditEncryptionMetadata:
        """
        Encrypts complete audit preimage data into an authenticated AES-256-GCM container.
        Contains all values required for an authorized auditor to reconstruct the preimage.
        Binds correlation_id as Additional Authenticated Data (AAD).
        """
        audit_payload_data: Dict[str, Any] = {
            "registration_number": person2_response.registration_number,
            "classification": person2_response.classification,
            "verification_status": person2_response.verification_status,
            "message": person2_response.message,
            "timestamp": person2_response.timestamp,
            "correlation_id": person2_response.correlation_id,
            "session_nonce": session_nonce,
        }

        if commitment_result is not None:
            audit_payload_data["salt_hex"] = commitment_result.salt_hex
            audit_payload_data["canonical_timestamp"] = commitment_result.canonical_timestamp
            audit_payload_data["commitment_hash"] = commitment_result.commitment_hash

        plaintext_json = json.dumps(audit_payload_data, separators=(",", ":"))
        aad_context = f"SVV-AUDIT-v1|correlation_id={person2_response.correlation_id}"

        try:
            encrypted_payload = encrypt_audit_payload(
                plaintext=plaintext_json,
                aad=aad_context,
                settings=self.settings,
            )
            return AuditEncryptionMetadata.from_encrypted_payload(encrypted_payload)
        except ConfigurationError as e:
            raise CryptographicOperationError(
                f"Configuration error during audit encryption: {str(e)}"
            ) from e
        except EncryptionError as e:
            raise CryptographicOperationError(
                f"Encryption failed: {type(e).__name__}"
            ) from e
        except Exception as e:
            raise CryptographicOperationError(
                f"Unexpected error encrypting audit payload: {type(e).__name__}"
            ) from e

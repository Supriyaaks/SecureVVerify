"""
Data models and contracts for Person 3.
Provides Person 2 Ingestion Contracts, Cryptographic Proof Models, and Person 4 Output Contract.
"""

from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
    Person2VerificationResponse,
    PERSON2_CLASSIFICATION_STATUS_MAP,
    SUPPORTED_CLASSIFICATIONS,
    SUPPORTED_VERIFICATION_STATUSES,
)
from svv_person3.models.proof_models import (
    ProtectedVehicleIdentifier,
    SaltedCommitmentMetadata,
    NonceMetadata,
    AuditEncryptionMetadata,
    CryptographicProofMetadata,
)
from svv_person3.models.person4_contract import (
    Person4BlockchainRecord,
    Person4VerificationOutput,
    mask_registration_plate,
    create_person4_output,
    CONTRACT_VERSION,
)

__all__ = [
    "Person2ManualVerificationRequest",
    "Person2OCRVerificationRequest",
    "Person2VerificationResponse",
    "PERSON2_CLASSIFICATION_STATUS_MAP",
    "SUPPORTED_CLASSIFICATIONS",
    "SUPPORTED_VERIFICATION_STATUSES",
    "ProtectedVehicleIdentifier",
    "SaltedCommitmentMetadata",
    "NonceMetadata",
    "AuditEncryptionMetadata",
    "CryptographicProofMetadata",
    "Person4BlockchainRecord",
    "Person4VerificationOutput",
    "mask_registration_plate",
    "create_person4_output",
    "CONTRACT_VERSION",
]


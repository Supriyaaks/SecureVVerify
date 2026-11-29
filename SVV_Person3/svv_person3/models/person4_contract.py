"""
SecureVVerify — Person 3 to Person 4 Output Contract.

Phase 3, Step 5:
- Defines the formal data contract provided by Person 3 (Privacy & Cryptographic Security)
  to Person 4 (Blockchain & Application Integration).
- Preserves all 6 fields of Person2VerificationResponse verbatim without mutation or renaming.
- Embeds Person 3 cryptographic proof metadata and privacy-preserving masked plate.
- Strictly prevents vehicle identifiers or commitments for ineligible outcomes:
  (OCR_EXTRACTION_FAILED, SYSTEM_ERROR, UNKNOWN_STATUS, INVALID_STRUCTURE).
- Provides explicit, pending placeholder section for future Person 4 on-chain settlement.
- Validates contract version explicitly ("SVV-P3-P4-v1.0").
- Forbids extra, invented, or fabricated fields.
"""

import re
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict, field_validator, model_validator

from svv_person3.models.person2_contract import Person2VerificationResponse
from svv_person3.models.proof_models import CryptographicProofMetadata


CONTRACT_VERSION = "SVV-P3-P4-v1.0"

INELIGIBLE_OUTCOMES = frozenset({
    "OCR_EXTRACTION_FAILED",
    "SYSTEM_ERROR",
    "DATABASE_UNAVAILABLE",
    "UNKNOWN_STATUS",
    "INVALID_STRUCTURE",
})


# ==============================================================================
# 1. PLATE MASKING UTILITY
# ==============================================================================

def mask_registration_plate(
    registration_number: Optional[str],
    classification: Optional[str] = None,
) -> str:
    """
    Produces a privacy-preserving display string for vehicle registration plates:
    - For OCR failures or empty inputs: returns 'UNAVAILABLE (OCR FAILED)' or 'UNAVAILABLE'.
    - For technical errors: returns 'UNAVAILABLE (SYSTEM ERROR)'.
    - For invalid syntax: returns 'UNAVAILABLE (INVALID STRUCTURE)'.
    - For valid plates: masks intermediate characters with dots (e.g. 'KA 01 •••• 1234').
    """
    if classification == "OCR_EXTRACTION_FAILED":
        return "UNAVAILABLE (OCR FAILED)"
    if classification == "SYSTEM_ERROR":
        return "UNAVAILABLE (SYSTEM ERROR)"
    if classification == "DATABASE_UNAVAILABLE":
        return "UNAVAILABLE (DATABASE UNAVAILABLE)"
    if classification == "UNKNOWN_STATUS":
        return "UNAVAILABLE (UNKNOWN STATUS)"
    if classification == "INVALID_STRUCTURE":
        return "UNAVAILABLE (INVALID STRUCTURE)"

    if not registration_number or not registration_number.strip():
        return "UNAVAILABLE (EMPTY)"

    # Clean internal whitespace, hyphens, and dots
    clean = re.sub(r'[\s\.\-]+', '', registration_number.strip()).upper()

    if len(clean) >= 8:
        # Standard Indian plate format: State(2) District(2) Series(1-2) Number(4)
        prefix = f"{clean[:2]} {clean[2:4]}"
        suffix = clean[-4:]
        return f"{prefix} •••• {suffix}"
    elif len(clean) >= 5:
        prefix = clean[:2]
        suffix = clean[-2:]
        return f"{prefix} •••• {suffix}"
    elif len(clean) >= 2:
        return f"{clean[:2]} ••••"
    else:
        return "••••"


# ==============================================================================
# 2. PERSON 4 BLOCKCHAIN SECTION MODEL
# ==============================================================================

class Person4BlockchainRecord(BaseModel):
    """
    Section reserved for future on-chain verification and settlement by Person 4.
    Fields remain None, 0, or 'PENDING' until Person 4 interacts with the EVM ledger.
    Does NOT fabricate transaction hashes, block numbers, or contract states.
    """
    model_config = ConfigDict(extra="forbid", frozen=True)

    confirmation_status: str = Field(
        default="PENDING",
        description="On-chain status: 'PENDING', 'CONFIRMED', or 'FAILED'."
    )
    transaction_hash: Optional[str] = Field(
        default=None,
        description="EVM transaction hash (e.g. 0x...) once submitted by Person 4."
    )
    block_number: Optional[int] = Field(
        default=None,
        ge=0,
        description="Block number containing the confirmed transaction."
    )
    contract_address: Optional[str] = Field(
        default=None,
        description="EVM address of RegistrationRegistry contract."
    )
    audit_record_reference: Optional[str] = Field(
        default=None,
        description="Decentralized storage CID or audit reference string."
    )
    is_confirmed: bool = Field(
        default=False,
        description="True ONLY if verified and confirmed on the blockchain."
    )

    @field_validator("confirmation_status")
    @classmethod
    def validate_confirmation_status(cls, v: str) -> str:
        clean = v.strip().upper()
        allowed = ("PENDING", "CONFIRMED", "FAILED")
        if clean not in allowed:
            raise ValueError(f"confirmation_status must be one of {allowed}, received '{v}'.")
        return clean

    @model_validator(mode="after")
    def validate_blockchain_integrity(self) -> "Person4BlockchainRecord":
        """Guarantees is_confirmed cannot be asserted without confirmed status and tx hash."""
        if self.is_confirmed:
            if self.confirmation_status != "CONFIRMED":
                raise ValueError("is_confirmed cannot be True unless confirmation_status is 'CONFIRMED'.")
            if not self.transaction_hash:
                raise ValueError("is_confirmed cannot be True without a valid transaction_hash.")
        return self


# ==============================================================================
# 3. PERSON 4 OUTPUT CONTRACT MODEL
# ==============================================================================

class Person4VerificationOutput(BaseModel):
    """
    Top-level output contract emitted by Person 3 for Person 4.
    
    Structure:
    1. contract_version: Explicit schema version ("SVV-P3-P4-v1.0").
    2. person2_response: Verbatim Person2VerificationResponse (all 6 fields preserved).
    3. masked_plate: Privacy-safe plate representation for UI.
    4. proof_metadata: Person 3 cryptographic proof container.
    5. blockchain_record: Placeholder section for Person 4 ledger operations.
    """
    model_config = ConfigDict(extra="forbid", frozen=True)

    contract_version: str = Field(
        default=CONTRACT_VERSION,
        description="Contract specification version."
    )
    person2_response: Person2VerificationResponse = Field(
        ...,
        description="Original, unmutated verification response from Person 2."
    )
    masked_plate: str = Field(
        ...,
        description="Privacy-preserving masked plate for display."
    )
    proof_metadata: CryptographicProofMetadata = Field(
        default_factory=CryptographicProofMetadata,
        description="Cryptographic evidence container generated by Person 3."
    )
    blockchain_record: Person4BlockchainRecord = Field(
        default_factory=Person4BlockchainRecord,
        description="Pending blockchain verification section managed by Person 4."
    )

    @field_validator("contract_version")
    @classmethod
    def validate_contract_version(cls, v: str) -> str:
        if v != CONTRACT_VERSION:
            raise ValueError(f"Unsupported contract_version '{v}'. Expected '{CONTRACT_VERSION}'.")
        return v

    @model_validator(mode="after")
    def validate_outcome_eligibility(self) -> "Person4VerificationOutput":
        """
        Enforces cryptographic safety boundary:
        Ineligible Person 2 outcomes (OCR_EXTRACTION_FAILED, SYSTEM_ERROR,
        UNKNOWN_STATUS, INVALID_STRUCTURE) MUST NEVER receive vehicle-specific
        protected identifiers or commitments.
        """
        classification = self.person2_response.classification
        if classification in INELIGIBLE_OUTCOMES:
            if self.proof_metadata.protected_identifier is not None:
                raise ValueError(
                    f"Ineligible classification '{classification}' must not receive a protected vehicle identifier."
                )
            if self.proof_metadata.commitment is not None:
                raise ValueError(
                    f"Ineligible classification '{classification}' must not receive a salted commitment."
                )
        return self

    # Read-only convenience accessors delegating strictly to person2_response
    @property
    def registration_number(self) -> str:
        """Original registration number from Person 2."""
        return self.person2_response.registration_number

    @property
    def classification(self) -> str:
        """Original classification from Person 2."""
        return self.person2_response.classification

    @property
    def verification_status(self) -> str:
        """Original verification status from Person 2."""
        return self.person2_response.verification_status

    @property
    def message(self) -> str:
        """Original message from Person 2."""
        return self.person2_response.message

    @property
    def timestamp(self) -> str:
        """Original ISO-8601 timestamp from Person 2."""
        return self.person2_response.timestamp

    @property
    def correlation_id(self) -> str:
        """Original correlation ID from Person 2."""
        return self.person2_response.correlation_id


# ==============================================================================
# 4. FACTORY HELPER
# ==============================================================================

def create_person4_output(
    person2_response: Person2VerificationResponse,
    proof_metadata: Optional[CryptographicProofMetadata] = None,
    masked_plate: Optional[str] = None,
    blockchain_record: Optional[Person4BlockchainRecord] = None,
) -> Person4VerificationOutput:
    """
    Factory helper to instantiate Person4VerificationOutput cleanly,
    automatically computing the masked plate if not explicitly provided.
    """
    resolved_proof = proof_metadata if proof_metadata is not None else CryptographicProofMetadata()
    resolved_masked_plate = (
        masked_plate
        if masked_plate is not None
        else mask_registration_plate(person2_response.registration_number, person2_response.classification)
    )
    resolved_blockchain = blockchain_record if blockchain_record is not None else Person4BlockchainRecord()

    return Person4VerificationOutput(
        contract_version=CONTRACT_VERSION,
        person2_response=person2_response,
        masked_plate=resolved_masked_plate,
        proof_metadata=resolved_proof,
        blockchain_record=resolved_blockchain,
    )

from pydantic import BaseModel
from datetime import datetime, timezone
import uuid
from typing import Dict, Tuple

class VerificationReport(BaseModel):
    """Standardized verification response model."""
    registration_number: str
    classification: str
    verification_status: str
    message: str
    timestamp: str
    correlation_id: str

class ResultService:
    """
    Handles the generation of the final verification report.
    Translates technical classifications into human-readable results.
    """

    # Exact mapping from Feature 5 classifications to (Status, Message)
    _RESPONSE_MAP: Dict[str, Tuple[str, str]] = {
        "VALID_VEHICLE": ("VALID", "The vehicle registration is active and valid."),
        "INVALID_REGISTRATION": ("INVALID", "The vehicle registration has expired."),
        "REVOKED_REGISTRATION": ("INVALID", "The vehicle registration has been revoked."),
        "UNREGISTERED_VEHICLE": ("NOT_FOUND", "No record found for this registration number."),
        "INVALID_STRUCTURE": ("MALFORMED", "The registration number format is invalid."),
        "OCR_EXTRACTION_FAILED": ("MALFORMED", "OCR extraction failed or no readable plate characters detected."),
        "DATABASE_UNAVAILABLE": ("ERROR", "Database connection error: Authoritative vehicle database is unreachable. Please try again later."),
        "SYSTEM_ERROR": ("ERROR", "Database connection error: Authoritative vehicle database is unreachable. Please try again later."),
        "UNKNOWN_STATUS": ("ERROR", "The system encountered an unrecognized status."),
    }

    def generate_report(self, registration_number: str, classification: str) -> VerificationReport:
        """
        Generates a standardized verification report.
        """
        # 1. Get the status and message from the map
        # Safe fallback to UNKNOWN_STATUS if classification is not found
        status, message = self._RESPONSE_MAP.get(
            classification,
            self._RESPONSE_MAP["UNKNOWN_STATUS"]
        )

        # 2. Generate timezone-aware UTC timestamp in ISO 8601 format
        # Use .isoformat() which includes the timezone offset (+00:00 or Z)
        timestamp = datetime.now(timezone.utc).isoformat()

        # 3. Generate a unique correlation ID
        correlation_id = str(uuid.uuid4())

        return VerificationReport(
            registration_number=registration_number,
            classification=classification,
            verification_status=status,
            message=message,
            timestamp=timestamp,
            correlation_id=correlation_id
        )

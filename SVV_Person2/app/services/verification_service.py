from app.services.validation_service import process_vehicle_input, validate_format, InputValidationError
from app.repositories.vehicle_repository import VehicleRepository
from typing import Optional

class VerificationResult:
    """Final result of the vehicle matching process."""
    def __init__(self, registration_number: str, result: str):
        self.registration_number = registration_number
        self.result = result

class VerificationService:
    """
    Orchestrates the vehicle verification workflow.
    Implements the logic: Normalize -> Validate -> Match.
    """
    def __init__(self, repository: VehicleRepository):
        # Dependency Injection: The service doesn't care if it's Mock or Supabase
        self.repository = repository

    def verify_vehicle(self, reg_number: str) -> VerificationResult:
        """
        Complete verification workflow.
        """
        try:
            # 1. Normalize (Feature 1)
            normalized = process_vehicle_input(reg_number)

            # 2. Validate Format (Feature 2)
            format_result = validate_format(normalized)
            if format_result == "INVALID_FORMAT":
                return VerificationResult(normalized, "INVALID_FORMAT")

            # 3. Database Matching (Feature 4)
            try:
                record = self.repository.get_vehicle_by_reg_number(normalized)

                if record:
                    # Found a match: return the record status (ACTIVE/EXPIRED/REVOKED)
                    return VerificationResult(normalized, record.status)
                else:
                    # No record found in the prototype database
                    return VerificationResult(normalized, "UNREGISTERED")

            except Exception as db_error:
                # Technical database connection or query failure
                return VerificationResult(normalized, "DATABASE_UNAVAILABLE")

        except InputValidationError as e:
            # Handle Feature 1 errors (Empty/Whitespace input)
            # We map this to a custom result or let the API handle the 400 error.
            # For the service layer, we can raise it or return a specific state.
            raise e


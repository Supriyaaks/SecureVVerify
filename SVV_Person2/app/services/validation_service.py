import re
from app.utils.normalization import normalize_vehicle_number

class InputValidationError(Exception):
    """Custom exception for input validation failures."""
    def __init__(self, message: str):
        self.message = message
        super().__init__(self.message)

def process_vehicle_input(reg_number: str) -> str:
    """
    Handles the business logic for vehicle number intake.
    Reusable for both manual input and OCR output.
    """
    # 1. Handle None or Empty strings
    if reg_number is None:
        raise InputValidationError("Vehicle registration number cannot be empty.")

    # 2. Normalize
    normalized = normalize_vehicle_number(reg_number)

    # 3. Reject whitespace-only input (after trimming)
    if not normalized:
        raise InputValidationError("Vehicle registration number cannot be empty or consist only of whitespace.")

    return normalized

def validate_format(normalized_number: str) -> str:
    """
    Validates the structural format of an Indian vehicle registration number.

    Current Version: 1.0 (Standard Civilian Format only)
    Structure: [State(2 letters)][District(2 digits)][Series(1-2 letters)][Number(1-4 digits)]
    """
    # SAFETY IMPROVEMENT:
    # Handle cases where the function might be called directly with None,
    # non-string types, or empty strings, bypassing process_vehicle_input().
    if not isinstance(normalized_number, str) or not normalized_number:
        return "INVALID_FORMAT"

    # 1. Create a temporary string for validation by removing ordinary spaces.
    # This ensures that "KA 01 AB 1234" is treated as "KA01AB1234".
    # We do not modify the original normalized_number.
    validation_string = normalized_number.replace(" ", "")

    # 2. Define the Standard Civilian Regex Pattern.
    # [A-Z]{2}    -> Exactly 2 uppercase letters (State Code)
    # [0-9]{2}    -> Exactly 2 digits (District Code)
    # [A-Z]{1,2}  -> 1 or 2 uppercase letters (Series)
    # [0-9]{1,4}  -> 1 to 4 digits (Unique Number)
    civilian_pattern = r"[A-Z]{2}[0-9]{2}[A-Z]{1,2}[0-9]{1,4}"

    # 3. Use re.fullmatch to ensure the entire string fits the pattern.
    if re.fullmatch(civilian_pattern, validation_string):
        # The structure is correct.
        # Note: We return 'STRUCTURALLY_VALID' because the state-code list
        # is not yet implemented.
        return "STRUCTURALLY_VALID"

    # If the pattern does not match, it is an invalid structure.
    return "INVALID_FORMAT"

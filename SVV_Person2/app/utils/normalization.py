def normalize_vehicle_number(reg_number: str) -> str:
    """
    Core normalization logic:
    - Trims leading and trailing whitespace.
    - Converts all alphabetic characters to uppercase.
    - Preserves internal spacing.
    """
    if not reg_number:
        return ""
    return reg_number.strip().upper()

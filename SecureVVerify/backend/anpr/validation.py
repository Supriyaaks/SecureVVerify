import re
from .config import PLATE_PATTERNS

def validate_indian_plate(plate: str) -> bool:
    """
    Checks if the plate conforms to any of the supported Indian registration formats.
    """
    # To ensure the regex matches exactly, we use re.fullmatch or anchor the regex.
    # The patterns in config.py already have ^ and $, so re.match is fine.
    for category, pattern in PLATE_PATTERNS.items():
        if re.match(pattern, plate):
            return True
    return False

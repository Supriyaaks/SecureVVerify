import secrets
from typing import Optional

def verify_token(provided_token: Optional[str], expected_token: Optional[str]) -> bool:
    """
    Constant-time token verification to prevent timing attacks.
    Returns True if provided_token matches expected_token, False otherwise.
    """
    if not provided_token or not expected_token:
        return False
    return secrets.compare_digest(provided_token, expected_token)

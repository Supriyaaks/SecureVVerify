import re

# Confidence threshold for quality flag
CONFIDENCE_THRESHOLD = 60.0

# File size limit (e.g., 5MB)
MAX_IMAGE_SIZE = 5 * 1024 * 1024

# Supported Image Formats
SUPPORTED_FORMATS = {"image/jpeg", "image/png", "image/webp"}

# Indian Plate Regex Patterns
# Based on frontend/src/utils/formatters.ts and authoritative_provider.py
PLATE_PATTERNS = {
    "STANDARD": r"^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$",
    "BH_SERIES": r"^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$",
    "DIPLOMATIC": r"^[0-9]{1,3}(CD|CC|UN)[0-9]{1,4}$",
    "TEMPORARY": r"^[A-Z]{2}[0-9]{1,2}(TR|TC)[0-9]{1,4}$",
    "DEFENSE": r"^[0-9]{2}[A-Z][0-9]{6}[A-Z]$",
}

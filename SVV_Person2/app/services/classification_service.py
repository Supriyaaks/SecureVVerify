class ClassificationService:
    """
    Handles the classification of vehicle verification results.
    Translates raw database statuses into business-meaningful categories.
    """

    # Mapping of Feature 4 results to Feature 5 classifications
    _MAPPING = {
        "ACTIVE": "VALID_VEHICLE",
        "EXPIRED": "INVALID_REGISTRATION",
        "REVOKED": "REVOKED_REGISTRATION",
        "UNREGISTERED": "UNREGISTERED_VEHICLE",
        "INVALID_FORMAT": "INVALID_STRUCTURE",
        "LOOKUP_ERROR": "DATABASE_UNAVAILABLE",
        "DATABASE_UNAVAILABLE": "DATABASE_UNAVAILABLE",
        "OCR_EXTRACTION_FAILED": "OCR_EXTRACTION_FAILED",
    }

    def classify(self, raw_status: str) -> str:
        """
        Classifies the raw status from the VerificationService.

        Args:
            raw_status: The result returned by Feature 4 (e.g., 'ACTIVE', 'UNREGISTERED').

        Returns:
            The classification string. Returns 'UNKNOWN_STATUS' if the input is unrecognized.
        """
        if not raw_status:
            return "UNKNOWN_STATUS"

        # Perform a case-insensitive lookup to be safe
        # though Feature 4 results are consistently uppercase.
        return self._MAPPING.get(raw_status.upper(), "UNKNOWN_STATUS")

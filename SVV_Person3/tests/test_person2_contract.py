"""
Compatibility and schema validation tests for Person 2 Data Contracts.
Strictly isolated using synthetic fixtures without modifying Person 2 files or database.
"""

import pytest
from pydantic import ValidationError

from svv_person3.models.person2_contract import (
    Person2ManualVerificationRequest,
    Person2OCRVerificationRequest,
    Person2VerificationResponse,
    PERSON2_CLASSIFICATION_STATUS_MAP,
    SUPPORTED_CLASSIFICATIONS,
    SUPPORTED_VERIFICATION_STATUSES,
)


# ==============================================================================
# 1. MANUAL REQUEST MODEL TESTS
# ==============================================================================

def test_manual_request_model_valid():
    """Validates Person2ManualVerificationRequest creation and serialization."""
    req = Person2ManualVerificationRequest(registration_number="KA01AB1234")
    assert req.registration_number == "KA01AB1234"
    assert req.model_dump() == {"registration_number": "KA01AB1234"}


def test_manual_request_model_rejects_missing_registration_number():
    """Validates that omitting registration_number raises ValidationError."""
    with pytest.raises(ValidationError):
        Person2ManualVerificationRequest.model_validate({})


def test_manual_request_model_rejects_extra_fields():
    """Validates that unexpected extra fields are rejected."""
    with pytest.raises(ValidationError):
        Person2ManualVerificationRequest.model_validate({
            "registration_number": "KA01AB1234",
            "extra_field": "unexpected"
        })


# ==============================================================================
# 2. OCR REQUEST MODEL TESTS
# ==============================================================================

def test_ocr_request_model_optional_omitted():
    """Validates Person2OCRVerificationRequest with optional fields omitted."""
    req = Person2OCRVerificationRequest(registration_number="KA01AB1234")
    assert req.registration_number == "KA01AB1234"
    assert req.confidence_score is None
    assert req.image_id is None
    assert req.model_dump() == {
        "registration_number": "KA01AB1234",
        "confidence_score": None,
        "image_id": None
    }


def test_ocr_request_model_optional_supplied():
    """Validates Person2OCRVerificationRequest with optional fields supplied."""
    req = Person2OCRVerificationRequest(
        registration_number="MH12DE1433",
        confidence_score=0.985,
        image_id="img_scan_9021"
    )
    assert req.registration_number == "MH12DE1433"
    assert req.confidence_score == 0.985
    assert req.image_id == "img_scan_9021"


def test_ocr_request_model_confidence_range_validation():
    """Validates that confidence_score must be between 0.0 and 1.0."""
    with pytest.raises(ValidationError):
        Person2OCRVerificationRequest(registration_number="KA01AB1234", confidence_score=1.5)

    with pytest.raises(ValidationError):
        Person2OCRVerificationRequest(registration_number="KA01AB1234", confidence_score=-0.1)


def test_ocr_request_model_rejects_extra_fields():
    """Validates that extra fields in OCR request are rejected."""
    with pytest.raises(ValidationError):
        Person2OCRVerificationRequest.model_validate({
            "registration_number": "KA01AB1234",
            "confidence_score": 0.95,
            "image_id": "img_1",
            "unauthorized_field": "bad"
        })


# ==============================================================================
# 3. VERIFICATION RESPONSE MODEL TESTS
# ==============================================================================

SYNTHETIC_VALID_RESPONSE = {
    "registration_number": "KA01AB1234",
    "classification": "VALID_VEHICLE",
    "verification_status": "VALID",
    "message": "The vehicle registration is active and valid.",
    "timestamp": "2026-11-21T14:27:15.123456+00:00",
    "correlation_id": "3f9e984a-5b12-4c28-98e3-0c4a17921a99",
}


def test_successful_response_parsing():
    """Validates that a canonical Person 2 response parses cleanly with all 6 fields."""
    resp = Person2VerificationResponse.model_validate(SYNTHETIC_VALID_RESPONSE)
    assert resp.registration_number == "KA01AB1234"
    assert resp.classification == "VALID_VEHICLE"
    assert resp.verification_status == "VALID"
    assert resp.message == "The vehicle registration is active and valid."
    assert resp.timestamp == "2026-11-21T14:27:15.123456+00:00"
    assert resp.correlation_id == "3f9e984a-5b12-4c28-98e3-0c4a17921a99"


def test_all_eight_classification_status_mappings():
    """
    Validates all eight supported Person 2 classifications,
    verifying their exact status mapping and non-mutation guarantees.
    """
    expected_mappings = {
        "VALID_VEHICLE": "VALID",
        "INVALID_REGISTRATION": "INVALID",
        "REVOKED_REGISTRATION": "INVALID",
        "UNREGISTERED_VEHICLE": "NOT_FOUND",
        "INVALID_STRUCTURE": "MALFORMED",
        "SYSTEM_ERROR": "ERROR",
        "UNKNOWN_STATUS": "ERROR",
        "OCR_EXTRACTION_FAILED": "ERROR",
    }

    assert len(expected_mappings) == 8
    assert set(expected_mappings.keys()) == set(SUPPORTED_CLASSIFICATIONS)
    assert set(expected_mappings.values()) == set(SUPPORTED_VERIFICATION_STATUSES)

    for classification, expected_status in expected_mappings.items():
        assert PERSON2_CLASSIFICATION_STATUS_MAP[classification] == expected_status

        payload = SYNTHETIC_VALID_RESPONSE.copy()
        payload["classification"] = classification
        payload["verification_status"] = expected_status

        resp = Person2VerificationResponse.model_validate(payload)
        assert resp.classification == classification
        assert resp.verification_status == expected_status


def test_invalid_registration_and_revoked_are_distinct():
    """
    Asserts that INVALID_REGISTRATION and REVOKED_REGISTRATION
    are distinct classifications even though both have verification_status INVALID.
    """
    payload_expired = SYNTHETIC_VALID_RESPONSE.copy()
    payload_expired["classification"] = "INVALID_REGISTRATION"
    payload_expired["verification_status"] = "INVALID"
    resp_expired = Person2VerificationResponse.model_validate(payload_expired)

    payload_revoked = SYNTHETIC_VALID_RESPONSE.copy()
    payload_revoked["classification"] = "REVOKED_REGISTRATION"
    payload_revoked["verification_status"] = "INVALID"
    resp_revoked = Person2VerificationResponse.model_validate(payload_revoked)

    assert resp_expired.classification != resp_revoked.classification
    assert resp_expired.verification_status == resp_revoked.verification_status


def test_confirmed_vehicle_decision_logic():
    """
    Validates that is_confirmed_vehicle_decision correctly differentiates
    substantive vehicle verdicts from technical/infrastructure/extraction errors.
    """
    # Substantive vehicle verdicts: True
    for c in ["VALID_VEHICLE", "INVALID_REGISTRATION", "REVOKED_REGISTRATION", "UNREGISTERED_VEHICLE"]:
        p = SYNTHETIC_VALID_RESPONSE.copy()
        p["classification"] = c
        p["verification_status"] = PERSON2_CLASSIFICATION_STATUS_MAP[c]
        r = Person2VerificationResponse.model_validate(p)
        assert r.is_confirmed_vehicle_decision() is True, f"Expected True for {c}"

    # Technical/syntax/extraction errors: False
    for c in ["INVALID_STRUCTURE", "SYSTEM_ERROR", "UNKNOWN_STATUS", "OCR_EXTRACTION_FAILED"]:
        p = SYNTHETIC_VALID_RESPONSE.copy()
        p["classification"] = c
        p["verification_status"] = PERSON2_CLASSIFICATION_STATUS_MAP[c]
        r = Person2VerificationResponse.model_validate(p)
        assert r.is_confirmed_vehicle_decision() is False, f"Expected False for {c}"


def test_empty_registration_number_for_ocr_extraction_failure():
    """
    Validates handling of OCR extraction failures:
    - registration_number is empty string ""
    - classification is OCR_EXTRACTION_FAILED
    - verification_status is ERROR
    - is_ocr_failure() evaluates to True
    """
    payload = {
        "registration_number": "",
        "classification": "OCR_EXTRACTION_FAILED",
        "verification_status": "ERROR",
        "message": "The system encountered an unrecognized status.",
        "timestamp": "2026-11-21T14:27:15.000000+00:00",
        "correlation_id": "ocr-fail-uuid-1234",
    }

    resp = Person2VerificationResponse.model_validate(payload)
    assert resp.registration_number == ""
    assert resp.classification == "OCR_EXTRACTION_FAILED"
    assert resp.verification_status == "ERROR"
    assert resp.is_ocr_failure() is True
    assert resp.is_confirmed_vehicle_decision() is False


def test_original_timestamp_string_preserved():
    """Validates that Person 2's timestamp string is preserved verbatim without rewriting."""
    exact_ts = "2026-11-21T14:27:15.987654+00:00"
    payload = SYNTHETIC_VALID_RESPONSE.copy()
    payload["timestamp"] = exact_ts

    resp = Person2VerificationResponse.model_validate(payload)
    assert resp.timestamp == exact_ts


def test_original_correlation_id_preserved():
    """Validates that Person 2's correlation_id is preserved verbatim."""
    exact_id = "test-custom-correlation-id-999"
    payload = SYNTHETIC_VALID_RESPONSE.copy()
    payload["correlation_id"] = exact_id

    resp = Person2VerificationResponse.model_validate(payload)
    assert resp.correlation_id == exact_id


def test_missing_required_response_fields_rejected():
    """Validates that omitting any of the 6 required response fields raises ValidationError."""
    required_fields = [
        "registration_number",
        "classification",
        "verification_status",
        "message",
        "timestamp",
        "correlation_id",
    ]

    for field in required_fields:
        payload = SYNTHETIC_VALID_RESPONSE.copy()
        del payload[field]
        with pytest.raises(ValidationError) as exc:
            Person2VerificationResponse.model_validate(payload)
        assert field in str(exc.value)


def test_incorrect_field_types_rejected():
    """Validates that non-string values for string fields are rejected."""
    # timestamp must be valid ISO-8601 string
    payload_bad_ts = SYNTHETIC_VALID_RESPONSE.copy()
    payload_bad_ts["timestamp"] = 123456789
    with pytest.raises(ValidationError):
        Person2VerificationResponse.model_validate(payload_bad_ts)


def test_timezone_naive_timestamps_rejected():
    """
    Validates that timestamps lacking an explicit timezone offset are rejected.
    """
    naive_timestamps = [
        "2026-11-21T14:27:15",
        "2026-11-21 14:27:15",
        "2026-11-21T14:27:15.123456",
        "invalid-date-string",
        "",
    ]

    for ts in naive_timestamps:
        payload = SYNTHETIC_VALID_RESPONSE.copy()
        payload["timestamp"] = ts
        with pytest.raises(ValidationError) as exc:
            Person2VerificationResponse.model_validate(payload)
        assert "explicit" in str(exc.value) or "valid ISO-8601" in str(exc.value) or "non-empty" in str(exc.value)

    # Valid timezone-aware formats must succeed
    valid_timestamps = [
        "2026-11-21T14:27:15+00:00",
        "2026-11-21T14:27:15Z",
        "2026-11-21T19:57:15.123456+05:30",
        "2026-11-21T09:27:15-05:00",
    ]
    for ts in valid_timestamps:
        payload = SYNTHETIC_VALID_RESPONSE.copy()
        payload["timestamp"] = ts
        resp = Person2VerificationResponse.model_validate(payload)
        assert resp.timestamp == ts


def test_extra_invented_fields_rejected():
    """
    Validates that extra/invented fields (such as owner, VIN, vehicleClass, etc.)
    are strictly rejected by Person2VerificationResponse (extra="forbid").
    """
    unauthorized_fields = [
        ("owner", "John Doe"),
        ("owner_name", "Jane Smith"),
        ("address", "123 Main St"),
        ("vin", "1HGCR2F83HA000000"),
        ("vehicleClass", "LMV"),
        ("fitnessExpiry", "2030-01-01"),
        ("fuelType", "Petrol"),
    ]

    for k, v in unauthorized_fields:
        payload = SYNTHETIC_VALID_RESPONSE.copy()
        payload[k] = v
        with pytest.raises(ValidationError) as exc:
            Person2VerificationResponse.model_validate(payload)
        assert "extra_forbidden" in str(exc.value) or "Extra inputs are not permitted" in str(exc.value)

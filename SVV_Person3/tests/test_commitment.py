"""
Test suite for Phase 3, Step 2 — Salted Commitments & Preimage Canonicalization.
Tests salt entropy, canonical formatting, eligibility restrictions, tamper detection, and security rules.
"""

import logging
import re
import pytest
from datetime import datetime, timezone

from svv_person3.models.person2_contract import Person2VerificationResponse
from svv_person3.crypto.commitment import (
    generate_commitment_salt,
    canonicalize_timestamp,
    build_canonical_commitment_preimage,
    generate_salted_commitment,
    reconstruct_and_verify_commitment,
    is_eligible_for_commitment,
    SaltedCommitmentResult,
    CommitmentError,
    IneligibleOutcomeError,
    CommitmentVerificationError,
    PREIMAGE_VERSION_PREFIX,
)


SYNTHETIC_P2_ACTIVE = {
    "registration_number": "KA 01 AB 1234",
    "classification": "VALID_VEHICLE",
    "verification_status": "VALID",
    "message": "The vehicle registration is active and valid.",
    "timestamp": "2026-11-21T19:57:15.123456+05:30",
    "correlation_id": "corr-uuid-1234",
}

SYNTHETIC_NONCE = "c92a4e10b19d554a72d1f938a11b640e"


# ==============================================================================
# 1. SALT GENERATION TESTS (Item 1 & 2)
# ==============================================================================

def test_salt_is_32_bytes_and_64_hex_chars():
    """Validates that generate_commitment_salt generates exactly 32 bytes and 64 hex chars."""
    salt_bytes = generate_commitment_salt()
    assert isinstance(salt_bytes, bytes)
    assert len(salt_bytes) == 32

    salt_hex = salt_bytes.hex().lower()
    assert len(salt_hex) == 64
    assert re.match(r"^[0-9a-f]{64}$", salt_hex) is not None


# ==============================================================================
# 2. SALT UNIQUENESS & DIVERGENT COMMITMENTS (Item 3 & 4)
# ==============================================================================

def test_two_commitments_use_different_salts():
    """Validates that successive calls generate different random salts."""
    p2_resp = Person2VerificationResponse.model_validate(SYNTHETIC_P2_ACTIVE)

    res1 = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)
    res2 = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)

    assert res1.salt_hex != res2.salt_hex
    assert res1.commitment_hash != res2.commitment_hash


def test_different_salts_produce_different_commitments():
    """Validates that varying only the salt produces divergent commitment hashes."""
    p2_resp = Person2VerificationResponse.model_validate(SYNTHETIC_P2_ACTIVE)
    salt1 = "0" * 64
    salt2 = "1" * 64

    res1 = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE, salt=salt1)
    res2 = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE, salt=salt2)

    assert res1.salt_hex == salt1
    assert res2.salt_hex == salt2
    assert res1.commitment_hash != res2.commitment_hash


# ==============================================================================
# 3. CANONICAL PREIMAGE FORMAT (Item 5)
# ==============================================================================

def test_canonical_preimage_format_and_field_order():
    """
    Validates exact format:
    SVV-COMMITMENT-v1|reg={norm}|status={status}|class={class}|nonce={nonce}|ts={ts}|salt={salt}
    """
    salt_hex = "a" * 64
    preimage_bytes = build_canonical_commitment_preimage(
        registration_number="KA 01 AB 1234",
        verification_status="VALID",
        classification="VALID_VEHICLE",
        session_nonce=SYNTHETIC_NONCE,
        timestamp="2026-11-21T14:27:15.123456+00:00",
        salt=salt_hex,
    )

    preimage_str = preimage_bytes.decode("utf-8")
    expected_str = (
        f"{PREIMAGE_VERSION_PREFIX}|"
        f"reg=KA01AB1234|"
        f"status=VALID|"
        f"class=VALID_VEHICLE|"
        f"nonce={SYNTHETIC_NONCE}|"
        f"ts=2026-11-21T14:27:15.123456Z|"
        f"salt={salt_hex}"
    )

    assert preimage_str == expected_str


# ==============================================================================
# 4. TIMESTAMP HANDLING & TIMEZONE AWARENESS (Item 6, 7 & 8)
# ==============================================================================

def test_timestamp_utc_conversion():
    """Validates that non-UTC offsets (+05:30) are correctly converted to canonical UTC representation."""
    # 19:57:15.123456+05:30 is 14:27:15.123456 UTC
    input_ts = "2026-11-21T19:57:15.123456+05:30"
    canonical_ts = canonicalize_timestamp(input_ts)
    assert canonical_ts == "2026-11-21T14:27:15.123456Z"


def test_timezone_naive_timestamps_rejected():
    """Validates that timestamps lacking explicit offsets are rejected."""
    with pytest.raises(CommitmentError) as exc1:
        canonicalize_timestamp("2026-11-21T14:27:15.123456")
    assert "Timezone-naive" in str(exc1.value)

    with pytest.raises(CommitmentError) as exc2:
        canonicalize_timestamp("2026-11-21 14:27:15")
    assert "Timezone-naive" in str(exc2.value)


def test_original_person2_timestamp_unchanged():
    """Validates that commitment generation does NOT modify the original Person 2 DTO timestamp."""
    original_ts = SYNTHETIC_P2_ACTIVE["timestamp"]
    p2_resp = Person2VerificationResponse.model_validate(SYNTHETIC_P2_ACTIVE)

    res = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)
    # Original remains untouched (+05:30)
    assert p2_resp.timestamp == original_ts
    # Canonical in result is converted to UTC (Z)
    assert res.canonical_timestamp.endswith("Z")
    assert res.canonical_timestamp != original_ts


# ==============================================================================
# 5. PERSON 2 DECISION PRESERVATION (Item 9)
# ==============================================================================

def test_original_person2_decision_preserved():
    """Validates that classification and verification_status are preserved verbatim."""
    p2_resp = Person2VerificationResponse.model_validate(SYNTHETIC_P2_ACTIVE)
    res = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)

    assert res.classification == p2_resp.classification
    assert res.verification_status == p2_resp.verification_status


# ==============================================================================
# 6. OUTCOME ELIGIBILITY & INELIGIBILITY (Item 10, 11, 12 & 13)
# ==============================================================================

def test_all_four_eligible_classifications_can_produce_commitments():
    """Validates commitment generation across all 4 eligible classifications."""
    eligible_pairs = [
        ("VALID_VEHICLE", "VALID"),
        ("INVALID_REGISTRATION", "INVALID"),
        ("REVOKED_REGISTRATION", "INVALID"),
        ("UNREGISTERED_VEHICLE", "NOT_FOUND"),
    ]

    for classification, status in eligible_pairs:
        assert is_eligible_for_commitment(classification) is True
        payload = SYNTHETIC_P2_ACTIVE.copy()
        payload["classification"] = classification
        payload["verification_status"] = status
        p2_resp = Person2VerificationResponse.model_validate(payload)

        res = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)
        assert res.commitment_hash is not None
        assert len(res.commitment_hash) == 64
        assert res.classification == classification


def test_ocr_extraction_failure_cannot_produce_commitment():
    """Validates that OCR_EXTRACTION_FAILED raises IneligibleOutcomeError."""
    assert is_eligible_for_commitment("OCR_EXTRACTION_FAILED") is False

    payload = {
        "registration_number": "",
        "classification": "OCR_EXTRACTION_FAILED",
        "verification_status": "ERROR",
        "message": "The system encountered an unrecognized status.",
        "timestamp": "2026-11-21T14:27:15.000000+00:00",
        "correlation_id": "ocr-fail-1",
    }
    p2_resp = Person2VerificationResponse.model_validate(payload)

    with pytest.raises(IneligibleOutcomeError) as exc:
        generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)
    assert "not eligible" in str(exc.value)


def test_system_error_and_unknown_status_cannot_produce_commitments():
    """Validates that SYSTEM_ERROR and UNKNOWN_STATUS raise IneligibleOutcomeError."""
    for c in ["SYSTEM_ERROR", "UNKNOWN_STATUS"]:
        assert is_eligible_for_commitment(c) is False
        payload = SYNTHETIC_P2_ACTIVE.copy()
        payload["classification"] = c
        payload["verification_status"] = "ERROR"
        p2_resp = Person2VerificationResponse.model_validate(payload)

        with pytest.raises(IneligibleOutcomeError) as exc:
            generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)
        assert "not eligible" in str(exc.value)


def test_invalid_structure_cannot_produce_commitment():
    """Validates that INVALID_STRUCTURE raises IneligibleOutcomeError."""
    assert is_eligible_for_commitment("INVALID_STRUCTURE") is False

    payload = SYNTHETIC_P2_ACTIVE.copy()
    payload["registration_number"] = "XYZ123"
    payload["classification"] = "INVALID_STRUCTURE"
    payload["verification_status"] = "MALFORMED"
    p2_resp = Person2VerificationResponse.model_validate(payload)

    with pytest.raises(IneligibleOutcomeError) as exc:
        generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)
    assert "not eligible" in str(exc.value)


# ==============================================================================
# 7. COMMITMENT VERIFICATION & TAMPER REJECTION (Item 14, 15, 16, 17, 18 & 19)
# ==============================================================================

def test_tamper_detection_on_all_fields():
    """Validates that modifying any single field of the preimage causes verification failure."""
    p2_resp = Person2VerificationResponse.model_validate(SYNTHETIC_P2_ACTIVE)
    res = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)

    # 1. Baseline verification succeeds
    assert reconstruct_and_verify_commitment(
        commitment_hash=res.commitment_hash,
        registration_number=p2_resp.registration_number,
        verification_status=p2_resp.verification_status,
        classification=p2_resp.classification,
        session_nonce=SYNTHETIC_NONCE,
        timestamp=p2_resp.timestamp,
        salt=res.salt_hex,
    ) is True

    # 2. Tampering with registration number fails
    assert reconstruct_and_verify_commitment(
        commitment_hash=res.commitment_hash,
        registration_number="KA 01 AB 9999",  # Tampered
        verification_status=p2_resp.verification_status,
        classification=p2_resp.classification,
        session_nonce=SYNTHETIC_NONCE,
        timestamp=p2_resp.timestamp,
        salt=res.salt_hex,
    ) is False

    # 3. Tampering with classification fails
    assert reconstruct_and_verify_commitment(
        commitment_hash=res.commitment_hash,
        registration_number=p2_resp.registration_number,
        verification_status=p2_resp.verification_status,
        classification="REVOKED_REGISTRATION",  # Tampered
        session_nonce=SYNTHETIC_NONCE,
        timestamp=p2_resp.timestamp,
        salt=res.salt_hex,
    ) is False

    # 4. Tampering with verification_status fails
    assert reconstruct_and_verify_commitment(
        commitment_hash=res.commitment_hash,
        registration_number=p2_resp.registration_number,
        verification_status="INVALID",  # Tampered
        classification=p2_resp.classification,
        session_nonce=SYNTHETIC_NONCE,
        timestamp=p2_resp.timestamp,
        salt=res.salt_hex,
    ) is False

    # 5. Tampering with timestamp fails
    assert reconstruct_and_verify_commitment(
        commitment_hash=res.commitment_hash,
        registration_number=p2_resp.registration_number,
        verification_status=p2_resp.verification_status,
        classification=p2_resp.classification,
        session_nonce=SYNTHETIC_NONCE,
        timestamp="2026-11-21T14:27:16.123456+00:00",  # Tampered by 1 second
        salt=res.salt_hex,
    ) is False

    # 6. Tampering with nonce fails
    assert reconstruct_and_verify_commitment(
        commitment_hash=res.commitment_hash,
        registration_number=p2_resp.registration_number,
        verification_status=p2_resp.verification_status,
        classification=p2_resp.classification,
        session_nonce="tampered_nonce_1234567890abcdef",  # Tampered
        timestamp=p2_resp.timestamp,
        salt=res.salt_hex,
    ) is False

    # 7. Tampering with salt fails
    altered_salt = ("f" if res.salt_hex[0] != "f" else "0") + res.salt_hex[1:]
    assert reconstruct_and_verify_commitment(
        commitment_hash=res.commitment_hash,
        registration_number=p2_resp.registration_number,
        verification_status=p2_resp.verification_status,
        classification=p2_resp.classification,
        session_nonce=SYNTHETIC_NONCE,
        timestamp=p2_resp.timestamp,
        salt=altered_salt,  # Tampered
    ) is False

    # 8. Tampering with commitment hash fails
    altered_hash = ("f" if res.commitment_hash[0] != "f" else "0") + res.commitment_hash[1:]
    assert reconstruct_and_verify_commitment(
        commitment_hash=altered_hash,  # Tampered
        registration_number=p2_resp.registration_number,
        verification_status=p2_resp.verification_status,
        classification=p2_resp.classification,
        session_nonce=SYNTHETIC_NONCE,
        timestamp=p2_resp.timestamp,
        salt=res.salt_hex,
    ) is False


# ==============================================================================
# 8. MALFORMED INPUTS & MISSING NONCE (Item 20 & 21)
# ==============================================================================

def test_malformed_salt_and_hash_rejected():
    """Validates that non-hex or invalid-length salts and hashes raise CommitmentVerificationError."""
    # Malformed commitment hash (short length)
    with pytest.raises(CommitmentVerificationError):
        reconstruct_and_verify_commitment(
            commitment_hash="short_hash",
            registration_number="KA01AB1234",
            verification_status="VALID",
            classification="VALID_VEHICLE",
            session_nonce=SYNTHETIC_NONCE,
            timestamp="2026-11-21T14:27:15+00:00",
            salt="a" * 64,
        )

    # Malformed salt (short length)
    with pytest.raises(CommitmentVerificationError):
        reconstruct_and_verify_commitment(
            commitment_hash="a" * 64,
            registration_number="KA01AB1234",
            verification_status="VALID",
            classification="VALID_VEHICLE",
            session_nonce=SYNTHETIC_NONCE,
            timestamp="2026-11-21T14:27:15+00:00",
            salt="short_salt",
        )


def test_missing_nonce_rejected():
    """Validates that empty or missing nonce raises CommitmentError."""
    p2_resp = Person2VerificationResponse.model_validate(SYNTHETIC_P2_ACTIVE)

    with pytest.raises(CommitmentError) as exc1:
        generate_salted_commitment(p2_resp, "")
    assert "session_nonce must be supplied" in str(exc1.value)

    with pytest.raises(CommitmentError) as exc2:
        generate_salted_commitment(p2_resp, "   ")
    assert "session_nonce must be supplied" in str(exc2.value)


# ==============================================================================
# 9. PRIVACY & LOG SCRUBBING (Item 22)
# ==============================================================================

def test_repr_redacts_sensitive_values():
    """Validates that SaltedCommitmentResult __repr__ redacts raw plate, salt, and preimage."""
    p2_resp = Person2VerificationResponse.model_validate(SYNTHETIC_P2_ACTIVE)
    res = generate_salted_commitment(p2_resp, SYNTHETIC_NONCE)

    repr_str = repr(res)
    assert p2_resp.registration_number not in repr_str
    assert res.normalized_registration_number not in repr_str
    assert res.salt_hex not in repr_str
    assert "SVV-COMMITMENT-v1" not in repr_str
    assert "[REDACTED]" in repr_str

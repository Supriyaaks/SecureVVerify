import pytest
from app.services.validation_service import validate_format

# ==========================================
# FEATURE 2: UNIT TESTS (Structural Validation)
# ==========================================

def test_valid_standard_format():
    assert validate_format("KA01AB1234") == "STRUCTURALLY_VALID"

def test_valid_with_spaces():
    # Feature 2 should handle spaces in the normalized string
    assert validate_format("KA 01 AB 1234") == "STRUCTURALLY_VALID"

def test_valid_one_letter_series():
    assert validate_format("KA01A123") == "STRUCTURALLY_VALID"

def test_valid_two_letter_series():
    assert validate_format("DL05AB1234") == "STRUCTURALLY_VALID"

def test_valid_one_digit_number():
    assert validate_format("MH12C1") == "STRUCTURALLY_VALID"

def test_valid_four_digit_number():
    assert validate_format("KA01AB1234") == "STRUCTURALLY_VALID"

def test_boundary_case_min_len():
    # State(2) + Dist(2) + Series(1) + Num(1) = 6 chars
    assert validate_format("KA01A1") == "STRUCTURALLY_VALID"

def test_boundary_case_max_len():
    # State(2) + Dist(2) + Series(2) + Num(4) = 10 chars
    assert validate_format("KA01AB1234") == "STRUCTURALLY_VALID"

def test_invalid_state_code_length():
    # 3 letters instead of 2
    assert validate_format("KAA01AB1234") == "INVALID_FORMAT"

def test_invalid_district_code_length():
    # 1 digit instead of 2
    assert validate_format("KA1AB1234") == "INVALID_FORMAT"

def test_invalid_unique_number_length():
    # 5 digits instead of max 4
    assert validate_format("KA01AB12345") == "INVALID_FORMAT"

def test_invalid_special_characters():
    assert validate_format("KA01AB#234") == "INVALID_FORMAT"
    assert validate_format("KA01-AB-1234") == "INVALID_FORMAT"

def test_invalid_empty_string():
    assert validate_format("") == "INVALID_FORMAT"

def test_invalid_none_input():
    assert validate_format(None) == "INVALID_FORMAT"

def test_invalid_integer_input():
    assert validate_format(12345) == "INVALID_FORMAT"

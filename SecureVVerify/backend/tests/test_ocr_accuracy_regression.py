import os
import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.anpr.text_normalization import score_and_disambiguate_plate, resolve_ocr_ambiguity, normalize_text
from backend.anpr.service import AnprService
from backend.anpr.schemas import OcrResult
from backend.anpr.image_preprocessing import check_blurriness

client = TestClient(app)

# ============================================================================
# 1. User-Reported Edge Case & Screw/Rivet Noise Resolution
# ============================================================================

def test_user_reported_bug_ka01mj2026_with_screws_and_edge_artifacts():
    """
    Directly tests the reported bug where 'KA01MJ2026' was misidentified as 'KA01MJ0267'.
    Proves that screw rivets ('7', '1'), attached HSRP badges ('IND', 'INDIA'),
    and character substitutions ('O' -> '0') correctly resolve to 'KA01MJ2026'.
    """
    variations = [
        ("KA01MJ2026", "Clean plate"),
        ("KAO1MJ2O26", "O vs 0 ambiguity"),
        ("KA01MJ20267", "Trailing screw recognized as digit 7"),
        ("KA01MJ20261", "Trailing screw recognized as digit 1"),
        ("KAO1MJ2O267", "Ambiguity + trailing screw 7"),
        ("1KA01MJ2026", "Leading frame border artifact 1"),
        ("INDKA01MJ2026", "Attached HSRP IND badge"),
        ("INDKAO1MJ20267", "IND badge + O vs 0 + trailing screw 7"),
        ("INDIAKA01MJ2026", "Attached INDIA badge")
    ]

    for raw_input, scenario in variations:
        res = score_and_disambiguate_plate(raw_input)
        assert res["candidate"] == "KA01MJ2026", (
            f"Failed on scenario '{scenario}' for raw input '{raw_input}'. "
            f"Expected 'KA01MJ2026', got '{res['candidate']}'"
        )
        assert res["is_valid"] is True, f"Plate must be flagged valid for scenario '{scenario}'"


# ============================================================================
# 2. General Multi-State Indian Registration Accuracy
# ============================================================================

@pytest.mark.parametrize("raw_input,expected_plate,state_name", [
    ("KA03AB1234", "KA03AB1234", "Karnataka Standard"),
    ("KAO3AB1234", "KA03AB1234", "Karnataka Ambiguous O"),
    ("DL09AB9125", "DL09AB9125", "Delhi Standard"),
    ("DLO9AB9125", "DL09AB9125", "Delhi Ambiguous O"),
    ("MH12CD5678", "MH12CD5678", "Maharashtra Standard"),
    ("MH12CD567B", "MH12CD5678", "Maharashtra B vs 8"),
    ("UP32AB0001", "UP32AB0001", "Uttar Pradesh Standard"),
    ("UP32ABOOO1", "UP32AB0001", "Uttar Pradesh Ambiguous OOO1"),
    ("TN09BK4321", "TN09BK4321", "Tamil Nadu Standard"),
    ("TN09BK432I", "TN09BK4321", "Tamil Nadu I vs 1"),
    ("GJ01XY9876", "GJ01XY9876", "Gujarat Standard"),
    ("GJO1XY9876", "GJ01XY9876", "Gujarat Ambiguous O"),
    ("TS07EA4567", "TS07EA4567", "Telangana Standard"),
    ("WB02AK5555", "WB02AK5555", "West Bengal Standard"),
    ("HR26DK8392", "HR26DK8392", "Haryana Standard"),
    ("KL07BN1234", "KL07BN1234", "Kerala Standard"),
    ("22BH1234AA", "22BH1234AA", "Bharat Series Clean"),
    ("228H1234AA", "22BH1234AA", "Bharat Series 8 vs B"),
])
def test_general_accuracy_across_indian_states(raw_input, expected_plate, state_name):
    """
    Verifies generalized accuracy across various Indian states and series formats.
    Ensures no state-specific favoritism or hardcoding.
    """
    res = score_and_disambiguate_plate(raw_input)
    assert res["candidate"] == expected_plate, (
        f"Failed for {state_name}: expected {expected_plate}, got {res['candidate']}"
    )
    assert res["is_valid"] is True


# ============================================================================
# 3. Full-Vehicle Photo Spatial Clustering Isolation
# ============================================================================

def test_full_vehicle_photo_spatial_clustering_isolates_plate():
    """
    Proves that in full-vehicle photographs containing windshield stickers ('FASTAG'),
    grille manufacturer emblems ('HYUNDAI'), and dealer bumper frames ('KALYANI MOTORS'),
    spatial clustering correctly isolates the license plate 'KA01MJ2026' with high accuracy.
    """
    car_path = "synthetic_car.png"
    if not os.path.exists(car_path):
        # Create synthetic vehicle test image if not present
        img = np.full((720, 1280, 3), 200, dtype=np.uint8)
        # Windshield FASTAG
        cv2.putText(img, "FASTAG", (600, 220), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (20, 20, 20), 2)
        # Grille HYUNDAI
        cv2.putText(img, "HYUNDAI", (580, 430), cv2.FONT_HERSHEY_SIMPLEX, 1.3, (30, 30, 30), 3)
        # Plate KA01 MJ2026
        cv2.rectangle(img, (460, 510), (830, 600), (255, 255, 255), -1)
        cv2.rectangle(img, (460, 510), (830, 600), (0, 0, 0), 3)
        cv2.putText(img, "KA01", (480, 570), cv2.FONT_HERSHEY_SIMPLEX, 1.5, (0, 0, 0), 4)
        cv2.putText(img, "MJ2026", (620, 570), cv2.FONT_HERSHEY_SIMPLEX, 1.5, (0, 0, 0), 4)
        # Dealer frame KALYANI MOTORS
        cv2.putText(img, "KALYANI MOTORS", (550, 640), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (40, 40, 40), 2)
        cv2.imwrite(car_path, img)

    with open(car_path, "rb") as f:
        img_bytes = f.read()

    service = AnprService()
    result: OcrResult = service.process_image(img_bytes, "image/png")

    assert result.normalizedPlate == "KA01MJ2026"
    assert result.confidence >= 70.0
    assert result.boundingBox is not None
    # Verify bounding box is around the plate area (y roughly 500-600, x roughly 460-830)
    assert 400 <= result.boundingBox.x <= 550
    assert 480 <= result.boundingBox.y <= 620


# ============================================================================
# 4. Uncertainty Handling & Blurriness Detection
# ============================================================================

def test_uncertainty_handling_for_blurry_or_low_quality_images():
    """
    Verifies that low quality, blurry, or syntax-violating images
    trigger isBlurryOrLowQuality=True so the user is prompted to review/edit,
    preventing false certainty.
    """
    # Heavily blurred image
    blurry_img = np.full((150, 500, 3), 128, dtype=np.uint8)
    cv2.putText(blurry_img, "KA01MJ2026", (50, 90), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 0), 2)
    blurry_img = cv2.GaussianBlur(blurry_img, (35, 35), 15.0)

    _, buf = cv2.imencode(".png", blurry_img)
    blurry_bytes = buf.tobytes()

    service = AnprService()
    result = service.process_image(blurry_bytes, "image/png")

    assert result.isBlurryOrLowQuality is True


def test_uncertainty_handling_for_invalid_syntax():
    """
    Random non-plate text should result in isBlurryOrLowQuality=True.
    """
    img = np.full((100, 400, 3), 255, dtype=np.uint8)
    cv2.putText(img, "PARKING ONLY", (30, 60), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 2)
    _, buf = cv2.imencode(".png", img)

    service = AnprService()
    result = service.process_image(buf.tobytes(), "image/png")

    assert result.isBlurryOrLowQuality is True


# ============================================================================
# 5. End-to-End OCR Endpoint to Verification Parity
# ============================================================================

def test_end_to_end_ocr_to_verification_flow():
    """
    Tests the complete API flow:
    1. POST /api/v1/ocr/extract extracts the normalized plate from sample_plate.png
    2. POST /api/v1/verify verifies the extracted plate against the SQLite / blockchain registry
    3. Confirms identical outcome to manual entry of 'KA03AB1234'
    """
    sample_path = "sample_plate.png"
    assert os.path.exists(sample_path)

    # 1. OCR Extraction endpoint
    with open(sample_path, "rb") as f:
        resp_ocr = client.post(
            "/api/v1/ocr/extract",
            files={"plate_image": ("sample_plate.png", f, "image/png")}
        )
    assert resp_ocr.status_code == 200
    ocr_json = resp_ocr.json()
    assert ocr_json["normalizedPlate"] == "KA03AB1234"

    # 2. Verification with OCR plate
    resp_verify_ocr = client.post(
        "/api/v1/verify",
        json={"plateNumber": ocr_json["normalizedPlate"], "inputMode": "image"}
    )
    assert resp_verify_ocr.status_code == 200
    verify_ocr_data = resp_verify_ocr.json()

    # 3. Verification with manual entry
    resp_verify_manual = client.post(
        "/api/v1/verify",
        json={"plateNumber": "KA03AB1234", "inputMode": "manual"}
    )
    assert resp_verify_manual.status_code == 200
    verify_manual_data = resp_verify_manual.json()

    # 4. Assert strict parity
    assert verify_ocr_data["status"] == verify_manual_data["status"] == "ACTIVE"
    assert verify_ocr_data["statusCode"] == verify_manual_data["statusCode"] == 1
    assert verify_ocr_data["outcome"] == verify_manual_data["outcome"] == "VERIFIED_MATCH"
    assert verify_ocr_data["protectedId"] == verify_manual_data["protectedId"]
    assert verify_ocr_data["txReference"] == verify_manual_data["txReference"]

import time
import cv2
import numpy as np
import pytest
from pathlib import Path
from unittest.mock import MagicMock

from modules.anpr_ocr.text_recognition import (
    PlateOCR,
    disambiguate_indian_plate,
    is_valid_indian_plate,
)
from modules.anpr_ocr.evaluator import calculate_cer
from modules.anpr_ocr.anpr_pipeline import ANPRPipeline


# ==============================================================================
# Unit Tests: Format Validation, Homoglyphs, Artifact Rejection, Uncertainty Gate
# ==============================================================================


def test_indian_plate_format_validation():
    assert is_valid_indian_plate("KA01AB1234") is True
    assert is_valid_indian_plate("KA44L6865") is True
    assert is_valid_indian_plate("DL01HH18") is True
    assert is_valid_indian_plate("DL01AJ0") is True
    assert is_valid_indian_plate("MH12ABC1234") is True
    assert is_valid_indian_plate("22BH1234AA") is True
    assert is_valid_indian_plate("77CD1234") is True
    assert is_valid_indian_plate("KA03TR1234") is True

    # Invalid / incomplete fragments must be rejected
    assert is_valid_indian_plate("HRO") is False
    assert is_valid_indian_plate("RCRG") is False
    assert is_valid_indian_plate("KAZZL6865") is False
    assert is_valid_indian_plate("IUP844E9889") is False


def test_disambiguation_resolves_homoglyphs_without_blind_forcing():
    # Genuine sans-serif homoglyphs in verified skeletons
    assert disambiguate_indian_plate("KAO1AB9999") == "KA01AB9999"
    assert disambiguate_indian_plate("KAO3AB1234") == "KA03AB1234"
    assert disambiguate_indian_plate("KA4SRD1849") == "KA45RD1849"
    assert disambiguate_indian_plate("DL01HHI8") == "DL01HH18"
    assert disambiguate_indian_plate("INDKA03AB1234") == "KA03AB1234"

    # Never blindly turn L->1, Z->2, or 1->I to invent plates
    assert disambiguate_indian_plate("KaLL1L6865") == "KALL1L6865"
    assert disambiguate_indian_plate("KAZL1L6865") == "KAZL1L6865"


def test_artifact_filter_rejects_vertical_hsrp_serial_and_badges():
    ocr = PlateOCR.__new__(PlateOCR)
    # Left-margin vertical serial strip (aspect h/w ~ 5.0)
    vert_box = [[111, 431], [143, 425], [173, 577], [141, 583]]
    assert ocr.is_badge_or_artifact("1", vert_box, crop_w=954, crop_h=646, conf=0.69) is True
    assert ocr.is_badge_or_artifact("IND", [[74, 340], [196, 340], [196, 412], [74, 412]], crop_w=954, crop_h=646, conf=0.99) is True
    assert ocr.is_badge_or_artifact("HERO", [[400, 10], [520, 10], [520, 45], [400, 45]], crop_w=954, crop_h=646, conf=0.80) is True

    # Legitimate interior state token must be preserved
    ka_box = [[220, 80], [360, 80], [360, 220], [220, 220]]
    assert ocr.is_badge_or_artifact("KA", ka_box, crop_w=954, crop_h=646, conf=0.95) is False


def test_confidence_gate_rejects_uncertain_or_invalid_reads():
    ocr = PlateOCR.__new__(PlateOCR)
    mock_reader = MagicMock()
    # Low-confidence noise even if matching length
    mock_reader.readtext.return_value = [
        ([[10, 10], [200, 10], [200, 70], [10, 70]], "RCRG", 0.04),
    ]
    ocr.reader = mock_reader

    dummy = np.full((80, 240, 3), 240, dtype=np.uint8)
    res = ocr.recognize(dummy)
    assert res["success"] is False
    assert res["text"] is None

    # High-confidence invalid structure must also not fabricate success
    mock_reader.readtext.return_value = [
        ([[60, 10], [220, 10], [220, 45], [60, 45]], "KAZL", 0.85),
        ([[60, 50], [220, 50], [220, 85], [60, 85]], "L6865", 0.99),
    ]
    ocr.reader.recognize.return_value = [([[0, 0], [20, 0], [20, 40], [0, 40]], "2", 0.15)]
    res_invalid = ocr.recognize(dummy)
    assert res_invalid["success"] is False
    assert res_invalid["text"] is None


# ==============================================================================
# Helper to synthesize diverse Indian license plate test scenes
# ==============================================================================


def _render_plate_scene(
    lines,
    mode="clear",
    width=560,
    height=150,
    font_scale=1.6,
    thickness=3,
):
    bg_val = 235
    fg_val = 20
    if mode == "lowlight":
        bg_val, fg_val = 70, 12
    elif mode == "glare":
        bg_val, fg_val = 250, 125

    plate = np.full((height, width, 3), bg_val, dtype=np.uint8)
    cv2.rectangle(plate, (6, 6), (width - 7, height - 7), (40, 40, 40), 2)

    # IND badge strip on left
    cv2.putText(plate, "IND", (14, int(height * 0.58)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (160, 60, 20), 2)

    if len(lines) == 1:
        cv2.putText(plate, lines[0], (68, int(height * 0.68)), cv2.FONT_HERSHEY_SIMPLEX, font_scale, (fg_val, fg_val, fg_val), thickness, cv2.LINE_AA)
    else:
        cv2.putText(plate, lines[0], (78, int(height * 0.43)), cv2.FONT_HERSHEY_SIMPLEX, font_scale * 0.78, (fg_val, fg_val, fg_val), max(2, thickness - 1), cv2.LINE_AA)
        cv2.putText(plate, lines[1], (74, int(height * 0.86)), cv2.FONT_HERSHEY_SIMPLEX, font_scale * 0.78, (fg_val, fg_val, fg_val), max(2, thickness - 1), cv2.LINE_AA)

    if mode == "tilted":
        mat = cv2.getRotationMatrix2D((width / 2, height / 2), 6.0, 0.92)
        plate = cv2.warpAffine(plate, mat, (width, height), borderValue=(220, 220, 220))
    elif mode == "blurred":
        plate = cv2.GaussianBlur(plate, (5, 5), 1.4)
    elif mode == "lowres":
        small = cv2.resize(plate, (210, 64), interpolation=cv2.INTER_AREA)
        plate = small
    elif mode == "embossed":
        # Add subtle diagonal specular texture + emboss rim
        noise = np.zeros_like(plate, dtype=np.int16)
        for d in range(-height, width, 18):
            cv2.line(noise, (d, 0), (d + height, height), (35, 35, 35), 2)
        plate = np.clip(plate.astype(np.int16) + noise, 0, 255).astype(np.uint8)

    return plate


def test_diverse_synthetic_conditions_and_workspace_benchmark():
    """
    Measures real accuracy, CER, detection rate, and processing speed across diverse
    synthetic conditions (tilted, blurred, low-light, glare, 2-line, BH-series) plus
    the workspace test_images and diagnostic KA44L6865 cases.
    """
    pipe = ANPRPipeline()

    # 1. Diverse multi-condition synthetic plates
    diverse_cases = [
        ("MH12DE1433", _render_plate_scene(["MH12DE1433"], mode="clear")),
        ("RJ14CV0002", _render_plate_scene(["RJ14CV0002"], mode="tilted")),
        ("TN09BW4411", _render_plate_scene(["TN09BW4411"], mode="blurred")),
        ("GJ01HR5521", _render_plate_scene(["GJ01HR5521"], mode="lowlight")),
        ("UP32DK7740", _render_plate_scene(["UP32DK7740"], mode="glare")),
        ("KL07CQ3319", _render_plate_scene(["KL07CQ3319"], mode="lowres")),
        ("PB10EK9042", _render_plate_scene(["PB10", "EK9042"], mode="clear", width=480, height=190)),
        ("22BH1234AA", _render_plate_scene(["22BH1234AA"], mode="clear")),
        ("HR26DK8337", _render_plate_scene(["HR26DK8337"], mode="embossed")),
    ]

    exact_matches = 0
    cers = []
    times = []
    for expected, img in diverse_cases:
        res = pipe.process_image(img)
        times.append(res["processing_time"])
        got = res["plates"][0]["plate_text"] if res["plates"] else ""
        if got == expected:
            exact_matches += 1
        cers.append(0.0 if got == expected else calculate_cer(expected, got or " "))

    assert exact_matches >= 7, f"Expected >=7/9 diverse plates accurate, got {exact_matches}/9"
    assert (sum(times) / len(times)) < 5.0

    # 2. Existing 10 synthetic benchmark images in scratch/test_images
    test_dir = Path(r"C:\Users\WCT\Documents\MINI\scratch\test_images")
    if test_dir.exists():
        synth_files = sorted(test_dir.glob("*.png"))
        synth_exact = 0
        for fp in synth_files:
            expected = fp.stem.split("_", 1)[1]
            res = pipe.process_image(str(fp))
            got = res["plates"][0]["plate_text"] if res["plates"] else ""
            if got == expected:
                synth_exact += 1
        assert synth_exact == len(synth_files), f"Synthetic regression: {synth_exact}/{len(synth_files)}"

    # 3. Diagnostic KA44L6865 crop must NEVER fabricate KA11IL6865 or KA21IL6865
    moto_crop = Path(r"C:\Users\WCT\Documents\MINI\scratch\motorcycle_plate_detected_crop.jpg")
    if moto_crop.exists():
        res_moto = pipe.process_image(str(moto_crop))
        assert res_moto["processing_time"] < 12.0
        if res_moto["plates"]:
            txt = res_moto["plates"][0]["plate_text"]
            assert txt not in ("KA11IL6865", "KA21IL6865")
        else:
            assert res_moto["status"] == "ocr_failed"

import os
import cv2
import numpy as np
import pytest
from PIL import Image, ImageDraw, ImageFont

from modules.anpr_ocr.anpr_pipeline import ANPRPipeline
from modules.anpr_ocr.hsrp_char_model import HSRPCharClassifier
from modules.anpr_ocr.text_recognition import (
    PlateOCR,
    disambiguate_indian_plate,
    is_valid_indian_plate,
)


def test_morth_formats_and_zero_district_rejection():
    assert is_valid_indian_plate("MH12DE1433") is True
    assert is_valid_indian_plate("KA44L6865") is True
    assert is_valid_indian_plate("22BH1234AB") is True
    assert is_valid_indian_plate("MH12TR4589") is True
    assert is_valid_indian_plate("101CD1234") is True
    assert is_valid_indian_plate("45UN890") is True
    # Older single-digit 1..9 districts are valid, but '0' and '00' must never pass
    assert is_valid_indian_plate("DL8CAF5031") is True
    assert is_valid_indian_plate("AN0JEK9042") is False
    assert is_valid_indian_plate("KA0ZEV9021") is False
    assert is_valid_indian_plate("MH00AB1234") is False


def test_diplomatic_and_bh_strict_disambiguation():
    assert disambiguate_indian_plate("101CDI234") == "101CD1234"
    assert disambiguate_indian_plate("22BHI234AB") == "22BH1234AB"
    # Blind L->1 forcing must still not run on malformed tokens
    assert disambiguate_indian_plate("KAZLL6865") == "KAZLL6865"


def test_hsrp_char_classifier_available_and_handles_open_top_4():
    clf = HSRPCharClassifier()
    assert clf.is_available, "Bundled offline HSRPCharNet weights must load cleanly on CPU"

    # Draw generic procedural open-top '4' (white stroke on black)
    canvas = np.zeros((64, 52), dtype=np.uint8)
    cv2.line(canvas, (22, 9), (10, 40), 255, 6, cv2.LINE_AA)
    cv2.line(canvas, (10, 40), (42, 40), 255, 6, cv2.LINE_AA)
    cv2.line(canvas, (34, 11), (34, 55), 255, 6, cv2.LINE_AA)

    preds = clf.predict_batch([canvas], mode="digits")
    assert len(preds) == 1
    ch, digit_prob, _ = preds[0]
    assert ch == "4"
    assert digit_prob >= 0.70


@pytest.fixture(scope="module")
def pipeline():
    return ANPRPipeline()


def _make_bumper_plate(text: str, tilt_deg: float = 0.0, bg=(246, 246, 246)) -> np.ndarray:
    w, h = 640, 155
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)
    draw.rectangle([4, 4, w - 5, h - 5], outline=(20, 20, 20), width=4)
    ind_w = 70
    draw.rectangle([8, 8, ind_w, h - 8], fill=(22, 55, 175))
    f_ind = ImageFont.truetype(r"C:\Windows\Fonts\arialbd.ttf", 20) if os.path.exists(r"C:\Windows\Fonts\arialbd.ttf") else ImageFont.load_default()
    draw.text((ind_w // 4, h // 2 - 12), "IND", fill=(255, 255, 255), font=f_ind)
    font = ImageFont.truetype(r"C:\Windows\Fonts\bahnschrift.ttf", 76) if os.path.exists(r"C:\Windows\Fonts\bahnschrift.ttf") else ImageFont.load_default()
    step = min(50, (w - ind_w - 36) // max(1, len(text)))
    x = ind_w + 22
    for ch in text:
        draw.text((x, 34), ch, fill=(15, 15, 15), font=font)
        x += step
    plate = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
    scene = np.full((560, 880, 3), (75, 80, 88), dtype=np.uint8)
    cv2.rectangle(scene, (60, 110), (820, 460), (55, 62, 70), -1)
    cv2.rectangle(scene, (60, 110), (820, 460), (140, 145, 150), 3)
    px, py = (880 - w) // 2, (560 - h) // 2 + 15
    scene[py : py + h, px : px + w] = plate
    if tilt_deg != 0.0:
        mat = cv2.getRotationMatrix2D((440, 280), tilt_deg, 0.90)
        scene = cv2.warpAffine(scene, mat, (880, 560), borderValue=(95, 95, 95))
    return scene


def test_tilted_and_diplomatic_plates_and_negative_rejection(pipeline):
    tilted_scene = _make_bumper_plate("UP84AE9889", tilt_deg=-22.0)
    res_tilt = pipeline.process_image(tilted_scene)
    assert res_tilt["status"] == "success"
    assert res_tilt["plates"][0]["plate_text"] == "UP84AE9889"

    diplo_scene = _make_bumper_plate("101CD1234", tilt_deg=0.0)
    res_diplo = pipeline.process_image(diplo_scene)
    assert res_diplo["status"] == "success"
    assert res_diplo["plates"][0]["plate_text"] == "101CD1234"

    # Negative non-plate signage scene must never return a fabricated plate
    neg = np.full((480, 640, 3), (120, 125, 118), dtype=np.uint8)
    cv2.putText(neg, "NO PARKING", (110, 220), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (240, 240, 240), 3)
    res_neg = pipeline.process_image(neg)
    assert res_neg["status"] in ("no_plate_detected", "ocr_failed")
    assert res_neg["plates"] == []


def test_polarity_invert_ignores_dark_bumper_frame():
    # White plate surrounded by dark car bumper must NOT trigger polarity inversion
    bumper_white_plate = np.full((100, 240), 25, dtype=np.uint8)
    bumper_white_plate[24:76, 40:200] = 220
    cv2.putText(bumper_white_plate, "UP84AE", (50, 62), cv2.FONT_HERSHEY_SIMPLEX, 0.9, 20, 2)
    assert PlateOCR._needs_polarity_invert(bumper_white_plate) is False

    # Dark green EV / blue diplomatic surface with light text MUST trigger polarity inversion
    ev_dark_plate = np.full((100, 240), 95, dtype=np.uint8)
    cv2.putText(ev_dark_plate, "KA02EV", (35, 62), cv2.FONT_HERSHEY_SIMPLEX, 1.0, 240, 2)
    assert PlateOCR._needs_polarity_invert(ev_dark_plate) is True

import pytest
from backend.anpr.text_normalization import normalize_text
from backend.anpr.validation import validate_indian_plate

def test_normalize_text():
    assert normalize_text("KA 03 AB 1234") == "KA03AB1234"
    assert normalize_text("ka-03-ab-1234") == "KA03AB1234"
    assert normalize_text("  KA03 AB 1234  ") == "KA03AB1234"
    assert normalize_text("KA03@AB#1234") == "KA03AB1234"

def test_validate_standard_plate():
    assert validate_indian_plate("KA03AB1234") is True
    assert validate_indian_plate("DL01C1234") is True
    assert validate_indian_plate("KA031234") is True # 0-3 letters allowed
    assert validate_indian_plate("KA03ABC1234") is True
    assert validate_indian_plate("KA03ABCD1234") is False # Max 3 letters

def test_validate_bh_plate():
    assert validate_indian_plate("22BH1234AA") is True
    assert validate_indian_plate("20BH1234A") is True
    assert validate_indian_plate("22BH1234AAA") is False # Max 2 letters

def test_validate_diplomatic_plate():
    assert validate_indian_plate("77CD1234") is True
    assert validate_indian_plate("01UN1234") is True
    assert validate_indian_plate("123CC123") is True
    assert validate_indian_plate("ABC CD 1234") is False

def test_validate_temporary_plate():
    assert validate_indian_plate("KA03TR1234") is True
    assert validate_indian_plate("DL01TC1234") is True
    assert validate_indian_plate("KA03XY1234") is True # Standard pattern matches this


def test_validate_defense_plate():
    assert validate_indian_plate("21D123456B") is True
    assert validate_indian_plate("20A123456C") is True
    assert validate_indian_plate("21123456B") is False # Missing base letter

def test_invalid_plates():
    assert validate_indian_plate("INVALID123") is False
    assert validate_indian_plate("1234567890") is False
    assert validate_indian_plate("") is False

def test_safe_resize_for_ocr():
    import numpy as np
    from backend.anpr.image_preprocessing import safe_resize_for_ocr

    # 1. Excessively large image downscaling
    large_img = np.zeros((2160, 3840, 3), dtype=np.uint8)
    resized = safe_resize_for_ocr(large_img, max_dim=1280)
    assert max(resized.shape[:2]) == 1280
    assert resized.shape == (720, 1280, 3)

    # 2. Moderate image preservation
    normal_img = np.zeros((200, 800, 3), dtype=np.uint8)
    kept = safe_resize_for_ocr(normal_img, max_dim=1280)
    assert kept.shape == (200, 800, 3)

    # 3. Tiny image upscaling for OCR readability
    tiny_img = np.zeros((30, 100, 3), dtype=np.uint8)
    upscaled = safe_resize_for_ocr(tiny_img, min_height=60)
    assert upscaled.shape[0] == 60
    assert upscaled.shape[1] == 200

def test_validate_image_and_rejection():
    import cv2
    import numpy as np
    from backend.anpr.image_preprocessing import validate_image

    # Valid image
    img = np.zeros((100, 300, 3), dtype=np.uint8)
    _, buf = cv2.imencode(".png", img)
    valid_bytes = buf.tobytes()

    decoded = validate_image(valid_bytes, "image/png")
    assert decoded is not None
    assert decoded.shape[0] == 100

    # Unsupported format rejection
    with pytest.raises(ValueError, match="Unsupported image format"):
        validate_image(valid_bytes, "application/pdf")

    # Corrupt data rejection
    with pytest.raises(ValueError, match="Invalid or corrupt image"):
        validate_image(b"not an image", "image/png")

def test_ocr_endpoint_schema_and_rejection():
    import cv2
    import numpy as np
    from fastapi.testclient import TestClient
    from backend.main import app

    client = TestClient(app)

    # Unsupported media type test (415)
    resp_bad = client.post(
        "/api/v1/ocr/extract",
        files={"plate_image": ("doc.pdf", b"%PDF-dummy", "application/pdf")}
    )
    assert resp_bad.status_code == 415

    # Health check returns 200
    resp_health = client.get("/health")
    assert resp_health.status_code == 200
    assert resp_health.json()["status"] == "healthy"


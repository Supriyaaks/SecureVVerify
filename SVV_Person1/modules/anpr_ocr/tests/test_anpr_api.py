import pytest
from fastapi.testclient import TestClient
from unittest.mock import MagicMock, patch
import numpy as np
import cv2
from modules.anpr_ocr.anpr_api import app

client = TestClient(app)

def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}

def test_ready_no_model():
    # In a fresh environment without the .pt file, this should return 503
    response = client.get("/ready")
    assert response.status_code == 503

def test_recognize_invalid_ext():
    response = client.post("/anpr/recognize", files={"file": ("test.txt", b"hello")})
    assert response.status_code == 400
    assert "Unsupported file type" in response.json()["detail"]

def test_recognize_empty_file():
    response = client.post("/anpr/recognize", files={"file": ("test.jpg", b"")})
    assert response.status_code == 400

@patch("modules.anpr_ocr.anpr_api.ml_models")
def test_recognize_success_mock(mock_models):
    # Mock the pipeline to avoid loading actual YOLO/OCR
    mock_pipeline = MagicMock()
    mock_pipeline.process_image.return_value = {
        "status": "success",
        "message": "Success",
        "processing_time": 0.1,
        "plates": [
            {
                "plate_index": 0,
                "plate_text": "KA01AB1234",
                "detection_confidence": 0.9,
                "ocr_confidence": 0.8,
                "bounding_box": [0, 0, 10, 10]
            }
        ]
    }
    mock_models.__contains__.return_value = True
    mock_models.__getitem__.return_value = mock_pipeline

    # Create a dummy valid image
    img = np.zeros((100, 100, 3), dtype=np.uint8)
    _, img_encoded = cv2.imencode('.jpg', img)
    img_bytes = img_encoded.tobytes()

    response = client.post("/anpr/recognize", files={"file": ("test.jpg", img_bytes)})
    assert response.status_code == 200
    assert response.json()["plates"][0]["plate_text"] == "KA01AB1234"

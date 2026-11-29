# SecureVVerify ANPR Module

This module provides Automatic Number Plate Recognition (ANPR) using YOLO for detection and EasyOCR for character recognition.

## Project Structure
modules/
    anpr_ocr/
        config.py          # Configuration settings
        plate_detection.py # YOLO plate localization
        text_recognition.py # EasyOCR text extraction
        anpr_pipeline.py    # Orchestration logic
        anpr_api.py        # FastAPI service
        models/            # YOLO weights (.pt files)

## Installation
1. Install dependencies:
   pip install -r requirements.txt

2. Place your trained YOLO plate detection model in:
   modules/anpr_ocr/models/license_plate_detector.pt

## Running the API
Start the server from the project root:
python -m modules.anpr_ocr.anpr_api

## API Integration (For Person 4)
Endpoint: POST /anpr/recognize
Request: multipart/form-data
Field name: "file" (Image file)
Response: JSON containing recognized plate text and confidence.

## Testing
Run tests using pytest:
pytest modules/anpr_ocr/tests

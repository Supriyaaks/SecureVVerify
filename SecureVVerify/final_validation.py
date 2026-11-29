import requests
import os

def test_full_pipeline():
    print("--- Starting End-to-End Pipeline Validation ---")
    
    # 1. OCR Stage
    ocr_url = "http://127.0.0.1:8001/api/v1/ocr/extract"
    file_path = "sample_plate.png"
    
    print(f"Step 1: Testing OCR Extraction ({file_path})...")
    try:
        with open(file_path, 'rb') as f:
            files = {'plate_image': (file_path, f, 'image/png')}
            response = requests.post(ocr_url, files=files, timeout=30)
        
        if response.status_code != 200:
            print(f"OCR Failed: HTTP {response.status_code}")
            return
        
        ocr_data = response.json()
        extracted_text = ocr_data.get('extractedText', '')
        print(f"OCR Success: Extracted '{extracted_text}'")
    except Exception as e:
        print(f"OCR Request Error: {e}")
        return

    # 2. Verification Stage
    verify_url = "http://127.0.0.1:8001/api/v1/verify"
    print(f"Step 2: Testing Blockchain Verification for '{extracted_text}'...")
    try:
        payload = {
            "plateNumber": extracted_text,
            "inputMode": "image"
        }
        response = requests.post(verify_url, json=payload, timeout=30)
        
        if response.status_code != 200:
            print(f"Verification Failed: HTTP {response.status_code}")
            print(f"Response: {response.text}")
            return
        
        result = response.json()
        print(f"Verification Success: Status = {result.get('status')}")
        print(f"Masked Plate: {result.get('maskedPlate')}")
    except Exception as e:
        print(f"Verification Request Error: {e}")
        return

    print("\n--- Full Pipeline Validated Successfully ---")

if __name__ == "__main__":
    test_full_pipeline()

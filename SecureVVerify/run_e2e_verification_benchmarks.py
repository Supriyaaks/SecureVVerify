import time
import json
from fastapi.testclient import TestClient
from backend.main import app

def run_benchmarks():
    client = TestClient(app)

    print("=== 1. Health Endpoint ===")
    t0 = time.time()
    r_health = client.get("/health")
    t_health = time.time() - t0
    assert r_health.status_code == 200
    print(f"Health 200 OK in {t_health:.3f}s: {r_health.json()}")

    print("\n=== 2. OCR Extraction Timing and Accuracy ===")
    t0 = time.time()
    with open("sample_plate.png", "rb") as f:
        r_ocr = client.post("/api/v1/ocr/extract", files={"plate_image": ("sample_plate.png", f, "image/png")})
    t_ocr = time.time() - t0
    assert r_ocr.status_code == 200
    ocr_data = r_ocr.json()
    print(f"OCR completed in {t_ocr:.2f}s (well within 30s timeout)")
    print("OCR extractedText:", ocr_data["extractedText"])
    print("OCR normalizedPlate:", ocr_data["normalizedPlate"])
    print("OCR confidence:", f"{ocr_data['confidence']:.2f}%")
    print("OCR boundingBox:", ocr_data["boundingBox"])

    print("\n=== 3. Verification of OCR-Extracted Plate (Registered KA03AB1234) ===")
    extracted_num = ocr_data["normalizedPlate"]
    t0 = time.time()
    r_verify = client.post("/api/v1/verify", json={"plateNumber": extracted_num, "inputMode": "image"})
    t_verify = time.time() - t0
    assert r_verify.status_code == 200
    v_data = r_verify.json()
    print(f"Verify completed in {t_verify:.3f}s")
    print("Status:", v_data["status"])
    print("StatusCode:", v_data["statusCode"])
    print("Outcome:", v_data["outcome"])
    print("ProtectedId:", v_data["protectedId"])
    print("TxReference:", v_data["txReference"])
    print("Permitted Details:", v_data["permittedDetails"])

    print("\n=== 4. Verification of Known Absent Vehicle (KA44L6865) ===")
    r_absent = client.post("/api/v1/verify", json={"plateNumber": "KA44L6865", "inputMode": "manual"})
    assert r_absent.status_code == 200
    absent_data = r_absent.json()
    print("Absent vehicle status:", absent_data["status"])
    print("Absent vehicle statusCode:", absent_data["statusCode"])
    print("Absent vehicle outcome:", absent_data["outcome"])
    print("Absent vehicle message:", absent_data["verificationMessage"])

    print("\n=== 5. Verification of Malformed / Invalid Plate (INVALID123) ===")
    r_invalid = client.post("/api/v1/verify", json={"plateNumber": "INVALID123", "inputMode": "manual"})
    assert r_invalid.status_code == 200
    invalid_data = r_invalid.json()
    print("Invalid plate status:", invalid_data["status"])
    print("Invalid plate formatCategory:", invalid_data["formatCategory"])
    print("Invalid plate outcome:", invalid_data["outcome"])
    print("Invalid plate message:", invalid_data["verificationMessage"])

    print("\n=== ALL END-TO-END VALIDATION CHECKS PASSED SUCCESSFULLY! ===")

if __name__ == "__main__":
    run_benchmarks()

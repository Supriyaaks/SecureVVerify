import json
from fastapi.testclient import TestClient
from backend.main import app

def run_parity():
    client = TestClient(app)

    print("=== TEST A: MANUAL ENTRY ===")
    resp_a = client.post("/api/v1/verify", json={"plateNumber": "KA03AB1234", "inputMode": "manual", "rawInput": "KA03AB1234"})
    print("Test A status code:", resp_a.status_code)
    data_a = resp_a.json()
    print("Test A response:")
    print(json.dumps(data_a, indent=2))

    print("\n=== TEST B: IMAGE UPLOAD ===")
    with open("sample_plate.png", "rb") as f:
        ocr_resp = client.post("/api/v1/ocr/extract", files={"plate_image": ("sample_plate.png", f, "image/png")})
    print("OCR status code:", ocr_resp.status_code)
    ocr_data = ocr_resp.json()
    print("OCR response:")
    print(json.dumps(ocr_data, indent=2))

    extracted_plate = ocr_data.get("normalizedPlate") or ocr_data.get("extractedText")
    print(f"\nSending extracted plate '{extracted_plate}' to /api/v1/verify...")
    resp_b = client.post("/api/v1/verify", json={"plateNumber": extracted_plate, "inputMode": "image", "rawInput": extracted_plate})
    print("Test B status code:", resp_b.status_code)
    data_b = resp_b.json()
    print("Test B response:")
    print(json.dumps(data_b, indent=2))

    print("\n=== VERIFYING EQUIVALENCE & PARITY ===")
    assert data_a["status"] == data_b["status"], f"Status mismatch: {data_a['status']} != {data_b['status']}"
    assert data_a["statusCode"] == data_b["statusCode"], f"StatusCode mismatch: {data_a['statusCode']} != {data_b['statusCode']}"
    assert data_a["outcome"] == data_b["outcome"], f"Outcome mismatch: {data_a['outcome']} != {data_b['outcome']}"
    assert data_a["protectedId"] == data_b["protectedId"], f"ProtectedId mismatch: {data_a['protectedId']} != {data_b['protectedId']}"
    assert data_a["txReference"] == data_b["txReference"], f"TxReference mismatch: {data_a['txReference']} != {data_b['txReference']}"
    print("SUCCESS: 100% PARITY CONFIRMED BETWEEN MANUAL ENTRY AND IMAGE UPLOAD!")

if __name__ == "__main__":
    run_parity()

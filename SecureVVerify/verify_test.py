import requests
import json

try:
    response = requests.post(
        "http://127.0.0.1:8000/api/v1/verify",
        json={"plateNumber": "ABC-1234", "inputMode": "manual"}
    )
    print(f"Status Code: {response.status_code}")
    print(f"Response: {response.text}")
except Exception as e:
    print(f"Request failed: {e}")

import requests
import os

url = "http://127.0.0.1:8001/api/v1/ocr/extract"
file_path = "sample_plate.png"

if not os.path.exists(file_path):
    print(f"Error: {file_path} not found.")
    exit(1)

try:
    print(f"Sending request to {url}...")
    with open(file_path, 'rb') as f:
        files = {'plate_image': (file_path, f, 'image/png')}
        response = requests.post(url, files=files, timeout=30)
    
    print(f"Status Code: {response.status_code}")
    print(f"Response Body: {response.text}")
except Exception as e:
    print(f"Request failed: {e}")

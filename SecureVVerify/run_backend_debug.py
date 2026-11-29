import subprocess
import time
import requests
import sys

def run():
    # Kill any existing uvicorn
    subprocess.run("taskkill /F /IM python.exe /T", shell=True, capture_output=True)
    
    # Start uvicorn
    process = subprocess.Popen(
        ["python", "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True
    )
    
    print("Starting backend...")
    time.sleep(10)
    
    try:
        print("Testing endpoint...")
        response = requests.post(
            "http://127.0.0.1:8000/api/v1/verify",
            json={"plateNumber": "ABC-1234", "inputMode": "manual"}
        )
        print(f"Status: {response.status_code}")
        print(f"Response: {response.text}")
    except Exception as e:
        print(f"Request failed: {e}")
    
    # Capture logs
    stdout, stderr = process.communicate(timeout=5)
    print("\n--- STDOUT ---")
    print(stdout)
    print("\n--- STDERR ---")
    print(stderr)

if __name__ == "__main__":
    run()

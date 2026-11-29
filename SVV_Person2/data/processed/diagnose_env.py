import os
from dotenv import load_dotenv
from pathlib import Path

# Absolute path to .env
env_path = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

def diagnose_env():
    if not env_path.exists():
        print("File: MISSING")
        return

    # Attempt to load
    load_dotenv(env_path)

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    # 1. Check URL
    url_present = "PRESENT" if url else "MISSING"
    url_format = "VALID" if (url and url.startswith("https://")) else "INVALID"

    # 2. Check Key
    key_present = "PRESENT" if key else "MISSING"

    # 3. Overall result
    overall = "SUCCESS" if (url_present == "PRESENT" and key_present == "PRESENT" and url_format == "VALID") else "FAILURE"

    print(f"URL variable: {url_present}")
    print(f"Service key variable: {key_present}")
    print(f"URL format: {url_format}")
    print(f"Environment verification: {overall}")

if __name__ == "__main__":
    diagnose_env()

import os
from pathlib import Path
from dotenv import load_dotenv

ENV_PATH = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

def debug_dotenv():
    print("--- Dotenv Debugging ---")

    # 1. Check Path
    print(f"Checking path: {ENV_PATH}")
    exists = ENV_PATH.exists()
    print(f"Path exists: {exists}")

    if not exists:
        return

    # 2. Check Readability
    try:
        with open(ENV_PATH, 'r') as f:
            first_line = f.readline()
            print(f"File is readable. First line starts with: {first_line[:10]}...")
    except Exception as e:
        print(f"File read error: {e}")
        return

    # 3. Try loading with various methods
    print("\nAttempting load_dotenv(dotenv_path=..., override=True)...")
    load_dotenv(dotenv_path=str(ENV_PATH), override=True)
    url_present = os.getenv("SUPABASE_URL") is not None
    key_present = os.getenv("SUPABASE_SERVICE_ROLE_KEY") is not None
    print(f"URL present: {url_present}")
    print(f"Key present: {key_present}")

if __name__ == "__main__":
    debug_dotenv()

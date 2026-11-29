import sys
sys.path.append('.')
import os
from pathlib import Path
from dotenv import load_dotenv
from app.core.config import get_settings
from app.db.supabase_client import get_supabase_client

ENV_PATH = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

def run_verification():
    print("--- Task 2: Environment & Settings Verification ---")

    # 1. Test load_dotenv()
    try:
        load_dotenv(dotenv_path=str(ENV_PATH), override=True)
        url_env = os.environ.get("SUPABASE_URL")
        key_env = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")

        env_load_pass = bool(url_env and key_env)
        print(f"load_dotenv(): {'PASS' if env_load_pass else 'FAIL'}")
    except Exception:
        print("load_dotenv(): FAIL")
        env_load_pass = False

    # 2. Test get_settings()
    try:
        settings = get_settings()
        # Check if fields are populated (Pydantic Settings)
        settings_pass = bool(settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY)
        print(f"get_settings(): {'PASS' if settings_pass else 'FAIL'}")
    except Exception:
        print("get_settings(): FAIL")
        settings_pass = False

    if not (env_load_pass and settings_pass):
        print("\nStopping: Environment verification failed.")
        return

    print("\n--- Task 3: Supabase Client Initialization ---")
    try:
        client = get_supabase_client()
        print("Client initialization: PASS")
    except Exception as e:
        print(f"Client initialization: FAIL")
        # Log the error but ensure secrets aren't in it
        print(f"Error: {str(e).replace(os.environ.get('SUPABASE_URL', 'URL'), '[REDACTED]').replace(os.environ.get('SUPABASE_SERVICE_ROLE_KEY', 'KEY'), '[REDACTED]')}")
        return

    print("\n--- Task 4: Database Access Test ---")
    try:
        # Read-only query: select id, limit 1
        response = client.table("vehicles").select("id").limit(1).execute()
        print("Database request: PASS")
        print("Vehicles table access: PASS")
        print("Table exists: YES")
    except Exception as e:
        error_msg = str(e).lower()
        print("Database request: FAIL")

        if "relation" in error_msg or "not found" in error_msg:
            print("Vehicles table access: FAIL")
            print("Table exists: NO")
            print("Error: The 'vehicles' table was not found in the database.")
        elif "jwt" in error_msg or "invalid" in error_msg or "unauthorized" in error_msg:
            print("Vehicles table access: FAIL")
            print("Table exists: UNKNOWN")
            print("Error: Authentication/Permission failure.")
        else:
            print("Vehicles table access: FAIL")
            print(f"Error: {str(e).replace(os.environ.get('SUPABASE_URL', 'URL'), '[REDACTED]').replace(os.environ.get('SUPABASE_SERVICE_ROLE_KEY', 'KEY'), '[REDACTED]')}")

if __name__ == "__main__":
    run_verification()

import os
from dotenv import load_dotenv
from supabase import create_client
from pathlib import Path

# Absolute path to .env
ENV_PATH = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

def get_credentials():
    """
    Attempts to load credentials using python-dotenv, falling back
    to a manual read if necessary.
    """
    # Attempt 1: Use load_dotenv
    load_dotenv(dotenv_path=ENV_PATH, override=True)
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    if url and key:
        return url, key

    # Attempt 2: Manual File Read (Fallback)
    try:
        creds = {}
        with open(ENV_PATH, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    creds[k.strip()] = v.strip()

        url = creds.get("SUPABASE_URL")
        key = creds.get("SUPABASE_SERVICE_ROLE_KEY")

        if url and key:
            return url, key
    except Exception:
        pass

    return None, None

def test_connection():
    # --- Phase 1: Environment Verification ---
    url, key = get_credentials()

    if not url or not key:
        print("Environment verification: FAILURE")
        return

    print("Environment verification: SUCCESS")

    # --- Phase 2: Supabase Connection Test ---
    try:
        # Initialize the client
        supabase = create_client(url, key)

        # Minimal read-only query: select only 'id' with limit 1.
        # This confirms the table 'vehicles' exists and the service_role key bypasses RLS.
        # We use .execute() to ensure the request is actually sent and processed.
        response = supabase.table("vehicles").select("id").limit(1).execute()

        # If no exception is raised, connection and basic table access are successful.
        print("Supabase connection: SUCCESS")
        print("Vehicles table access: SUCCESS")

    except Exception as e:
        error_msg = str(e).lower()
        print("Supabase connection: FAILURE")

        if "relation" in error_msg or "not found" in error_msg:
            print("Vehicles table access: FAILURE (TABLE_NOT_FOUND)")
        elif "jwt" in error_msg or "invalid" in error_msg or "unauthorized" in error_msg:
            print("Vehicles table access: FAILURE (PERMISSION_ERROR)")
        elif "connection" in error_msg or "timeout" in error_msg:
            print("Vehicles table access: FAILURE (NETWORK_ERROR)")
        else:
            # We do not print the full exception to avoid leaking credentials in tracebacks
            print("Vehicles table access: FAILURE (OTHER_DATABASE_ERROR)")

if __name__ == "__main__":
    test_connection()

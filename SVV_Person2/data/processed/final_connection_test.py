import os
from dotenv import load_dotenv
from supabase import create_client

# Absolute path to .env
ENV_PATH = r"C:/Users/WCT/Documents/SVV_Person2/.env"

def run_test():
    print("--- Supabase Connection Verification ---")

    # Force load using a simple approach that we KNOW works from the one-liner
    load_dotenv(dotenv_path=ENV_PATH, override=True)

    # Using os.environ.get to be as direct as possible
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")

    if not url or not key:
        # DEBUG: Print exactly what we see
        print(f"Environment verification: FAILURE")
        print(f"Path used: {ENV_PATH}")
        print(f"Path exists: {os.path.exists(ENV_PATH)}")
        print(f"URL present: {url is not None}")
        print(f"KEY present: {key is not None}")
        return

    print("Environment verification: SUCCESS")

    try:
        supabase = create_client(url, key)
        print("Supabase client initialization: SUCCESS")

        # Test table access
        supabase.table("vehicles").select("id").limit(1).execute()
        print("Supabase connection: SUCCESS")
        print("Vehicles table access: SUCCESS")

    except Exception as e:
        error_msg = str(e).lower()
        print("Supabase connection: FAILURE")
        if "relation" in error_msg or "not found" in error_msg:
            print("Vehicles table access: FAILURE (Table not found)")
            print("Action Required: Execute supabase/migrations/001_create_vehicles_table.sql in Supabase SQL Editor.")
        else:
            print(f"Vehicles table access: FAILURE (Error: {str(e)})")

if __name__ == "__main__":
    run_test()

import os
from dotenv import load_dotenv
from supabase import create_client

# Absolute path to .env
env_path = r"C:/Users/WCT/Documents/SVV_Person2/.env"

def run_verification():
    # --- Phase 1: Environment Verification ---
    load_dotenv(env_path)
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    env_ok = False
    if url and key and url.startswith("https://"):
        env_ok = True

    if not env_ok:
        print("Environment verification: FAILURE")
        print("Supabase connection: FAILURE")
        print("Vehicles table access: FAILURE")
        return

    print("Environment verification: SUCCESS")

    # --- Phase 2: Supabase Connection Test ---
    try:
        # Initialize client
        supabase = create_client(url, key)

        # Attempt a minimal read-only query
        # Selecting only 'id' with limit 1 to verify table existence and accessibility
        response = supabase.table("vehicles").select("id").limit(1).execute()

        # If we reach here without an exception, the connection and table access are successful
        print("Supabase connection: SUCCESS")
        print("Vehicles table access: SUCCESS")

    except Exception as e:
        error_msg = str(e).lower()
        print("Supabase connection: FAILURE")

        if "relation" in error_msg or "not found" in error_msg:
            print("Vehicles table access: FAILURE (Table not found/Missing)")
        elif "jwt" in error_msg or "invalid" in error_msg or "unauthorized" in error_msg:
            print("Vehicles table access: FAILURE (Permission/Auth error)")
        else:
            print("Vehicles table access: FAILURE (Connection error)")

if __name__ == "__main__":
    run_verification()

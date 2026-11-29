import sys
sys.path.append('.')
from app.core.config import get_settings
from supabase import create_client

def run_final_test():
    print("--- Supabase Connection Verification ---")
    try:
        # 1. Load Settings
        settings = get_settings()
        if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
            print("Environment verification: FAILURE (Empty settings)")
            return
        print("Environment verification: SUCCESS")

        # 2. Initialize Client
        client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)
        print("Supabase client initialization: SUCCESS")

        # 3. Test Database Access
        try:
            client.table("vehicles").select("id").limit(1).execute()
            print("Supabase connection: SUCCESS")
            print("Vehicles table access: SUCCESS")
        except Exception as e:
            error_msg = str(e).lower()
            print("Supabase connection: FAILURE")
            if "relation" in error_msg or "not found" in error_msg:
                print("Vehicles table access: FAILURE (Table not found)")
                print("Action Required: Please execute the migration file: supabase/migrations/001_create_vehicles_table.sql in the Supabase SQL Editor.")
            else:
                print(f"Vehicles table access: FAILURE (Error: {str(e)})")

    except Exception as e:
        print(f"Unexpected failure: {str(e)}")

if __name__ == "__main__":
    run_final_test()

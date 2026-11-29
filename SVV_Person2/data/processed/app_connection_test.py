from app.core.config import get_settings
from supabase import create_client

def run_app_test():
    print("--- Application-Style Connection Verification ---")
    try:
        # Use the project's own settings loader
        settings = get_settings()

        if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
            print("Environment verification: FAILURE")
            print("Settings loaded, but URL or KEY are empty strings.")
            return

        print("Environment verification: SUCCESS")

        # Initialize client
        supabase = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)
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
    run_app_test()

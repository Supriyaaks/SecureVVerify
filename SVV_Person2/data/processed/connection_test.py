import os
from app.db.supabase_client import get_supabase_client

def test_connection():
    try:
        # 1. Initialize the client
        # This internally uses the settings from app/core/config.py
        supabase = get_supabase_client()

        # 2. Minimal read-only query: select only 'id' with limit 1.
        # This confirms table existence and service_role access.
        response = supabase.table("vehicles").select("id").limit(1).execute()

        # If no exception is raised, the connection and table access are successful.
        print("CONNECTION_SUCCESS")
        print("Vehicles table access: SUCCESS")

    except Exception as e:
        error_msg = str(e).lower()
        print("CONNECTION_FAILURE")

        if "relation" in error_msg or "not found" in error_msg:
            print("Vehicles table access: TABLE_NOT_FOUND")
        elif "jwt" in error_msg or "invalid" in error_msg or "unauthorized" in error_msg:
            print("Vehicles table access: PERMISSION_ERROR")
        elif "connection" in error_msg or "timeout" in error_msg:
            print("Vehicles table access: NETWORK_ERROR")
        else:
            print(f"Vehicles table access: OTHER_DATABASE_ERROR")

if __name__ == "__main__":
    test_connection()

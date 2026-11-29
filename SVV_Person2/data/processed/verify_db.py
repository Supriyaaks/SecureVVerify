import os
from dotenv import load_dotenv
from supabase import create_client

# Load environment variables
load_dotenv()

URL = os.getenv("SUPABASE_URL")
KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

def verify_database():
    if not URL or not KEY:
        print("ERROR: Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env")
        return

    try:
        # Establish connection
        supabase = create_client(URL, KEY)

        # 1. Check if table exists and get current record count
        # We use a simple select to see if the table is accessible and get count
        response = supabase.table("vehicles").select("*", count="exact").limit(1).execute()
        count = response.count
        print(f"Table 'vehicles' exists. Current record count: {count}")

        # 2. Inspect Column Structure
        # The Supabase client does not have a direct 'DESCRIBE TABLE' method.
        # We will fetch one row (if exists) to check column keys.
        if response.data:
            cols = response.data[0].keys()
            print(f"Columns found: {list(cols)}")
            print(f"Column count: {len(cols)}")
        else:
            print("Table is empty, cannot verify columns via data sample.")

    except Exception as e:
        print(f"Connection/Verification Error: {str(e)}")

if __name__ == "__main__":
    verify_database()

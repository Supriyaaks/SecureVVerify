import sys
sys.path.append('.')
import os
from pathlib import Path
from dotenv import load_dotenv
from app.core.config import Settings, ENV_PATH

def debug_pydantic():
    print("--- Pydantic Settings Deep Debug ---")

    # 1. Verify .env path
    print(f"Path: {ENV_PATH}")
    print(f"Exists: {ENV_PATH.exists()}")

    # 2. Verify raw os.environ load
    load_dotenv(dotenv_path=str(ENV_PATH), override=True)
    print(f"os.environ SUPABASE_URL present: {os.environ.get('SUPABASE_URL') is not None}")
    print(f"os.environ SUPABASE_SERVICE_ROLE_KEY present: {os.environ.get('SUPABASE_SERVICE_ROLE_KEY') is not None}")

    # 3. Try instantiating Settings manually
    try:
        # We use the class directly
        s = Settings()
        print(f"Settings class URL present: {bool(s.SUPABASE_URL)}")
        print(f"Settings class KEY present: {bool(s.SUPABASE_SERVICE_ROLE_KEY)}")
    except Exception as e:
        print(f"Settings class instantiation failed: {e}")

if __name__ == "__main__":
    debug_pydantic()

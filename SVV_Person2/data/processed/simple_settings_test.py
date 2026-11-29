import sys
sys.path.append('.')
import os
from pathlib import Path
from dotenv import load_dotenv
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# Direct check for a simplified Settings class
class SimpleSettings(BaseSettings):
    SUPABASE_URL: str
    SUPABASE_SERVICE_ROLE_KEY: str

    model_config = SettingsConfigDict(env_file=".env") # Relative path

def run_test():
    print("--- Simple Settings Test ---")
    ENV_PATH = r"C:/Users/WCT/Documents/SVV_Person2/.env"
    load_dotenv(dotenv_path=ENV_PATH, override=True)

    print(f"os.environ URL: {os.environ.get('SUPABASE_URL') is not None}")

    try:
        # Pass the values directly from os.environ to see if Pydantic accepts them
        s = SimpleSettings(
            SUPABASE_URL=os.environ.get('SUPABASE_URL'),
            SUPABASE_SERVICE_ROLE_KEY=os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
        )
        print(f"Direct Pass URL: {bool(s.SUPABASE_URL)}")
        print(f"Direct Pass KEY: {bool(s.SUPABASE_SERVICE_ROLE_KEY)}")
    except Exception as e:
        print(f"Direct Pass failed: {e}")

if __name__ == "__main__":
    run_test()

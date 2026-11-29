import os
from pathlib import Path
from dotenv import load_dotenv
from pydantic import SecretStr
from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict

# Path to .env (check local project root .env first, fallback to external path)
ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if not ENV_PATH.exists():
    ENV_PATH = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

class Settings(BaseSettings):
    SUPABASE_URL: str
    SUPABASE_SERVICE_ROLE_KEY: SecretStr
    SUPABASE_ANON_KEY: Optional[SecretStr] = None
    ADMIN_API_KEY: Optional[str] = None
    DATABASE_MODE: str = "supabase"

    model_config = SettingsConfigDict(
        env_file=str(ENV_PATH),
        env_file_encoding='utf-8',
        extra='ignore'
    )

def get_settings():
    # Ensure dotenv is loaded into os.environ if not already present
    load_dotenv(dotenv_path=str(ENV_PATH), override=False)
    return Settings()

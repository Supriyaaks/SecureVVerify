from supabase import create_client
from app.core.config import get_settings

def get_supabase_client():
    """
    Initializes and returns the Supabase client using
    the secure settings from app.core.config.
    """
    settings = get_settings()
    key = settings.SUPABASE_SERVICE_ROLE_KEY.get_secret_value() if hasattr(settings.SUPABASE_SERVICE_ROLE_KEY, "get_secret_value") else str(settings.SUPABASE_SERVICE_ROLE_KEY)
    return create_client(settings.SUPABASE_URL, key)

import threading
from typing import Dict, Tuple, Any
from supabase import create_client
from app.core.config import get_settings

_CLIENT_LOCK = threading.Lock()
_CLIENT_CACHE: Dict[Tuple[str, str], Any] = {}


def get_supabase_client():
    """
    Initializes and reuses a persistent Supabase client keyed by (url, key)
    so HTTP/TLS connection pools are kept alive across verification and management calls.
    """
    settings = get_settings()
    key = (
        settings.SUPABASE_SERVICE_ROLE_KEY.get_secret_value()
        if hasattr(settings.SUPABASE_SERVICE_ROLE_KEY, "get_secret_value")
        else str(settings.SUPABASE_SERVICE_ROLE_KEY)
    )
    cache_key = (str(settings.SUPABASE_URL), key)
    client = _CLIENT_CACHE.get(cache_key)
    if client is not None:
        return client
    with _CLIENT_LOCK:
        client = _CLIENT_CACHE.get(cache_key)
        if client is None:
            client = create_client(settings.SUPABASE_URL, key)
            _CLIENT_CACHE[cache_key] = client
        return client


def reset_supabase_client_cache() -> None:
    """Clear cached Supabase client instances (intended for test isolation)."""
    with _CLIENT_LOCK:
        _CLIENT_CACHE.clear()

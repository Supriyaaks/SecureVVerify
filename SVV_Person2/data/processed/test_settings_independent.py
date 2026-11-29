import sys
sys.path.append('.')
from app.core.config import get_settings

def verify_settings():
    print("--- Settings Independent Verification ---")
    try:
        settings = get_settings()

        # Check URL
        url_present = bool(settings.SUPABASE_URL)
        url_valid = settings.SUPABASE_URL.startswith("https://") if url_present else False
        print(f"SUPABASE_URL: {'PRESENT' if url_present else 'MISSING'}")
        print(f"URL Format: {'SUCCESS' if url_valid else 'FAILURE'}")

        # Check Key
        # SecretStr is used, so we check if it exists and is not empty
        key_present = bool(settings.SUPABASE_SERVICE_ROLE_KEY)
        print(f"SUPABASE_SERVICE_ROLE_KEY: {'PRESENT' if key_present else 'MISSING'}")

        if url_present and url_valid and key_present:
            print("\nOverall Settings Verification: SUCCESS")
        else:
            print("\nOverall Settings Verification: FAILURE")

    except Exception as e:
        print(f"Verification error: {str(e)}")
        print("Overall Settings Verification: FAILURE")

if __name__ == "__main__":
    verify_settings()

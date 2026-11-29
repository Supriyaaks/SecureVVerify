import os
from dotenv import load_dotenv
from pathlib import Path

# Absolute path to .env
env_path = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

def deep_diagnose():
    results = {}

    # 1. Check file existence and size
    if not env_path.exists():
        print("File does not exist.")
        return

    file_size = env_path.stat().st_size
    print(f"File size: {file_size} bytes")

    # 2. Encoding and BOM check
    try:
        with open(env_path, 'rb') as f:
            raw_start = f.read(4)
            # UTF-8 BOM is EF BB BF
            if raw_start.startswith(b'\xef\xbb\xbf'):
                encoding = "UTF-8 with BOM"
            elif raw_start.startswith(b'\xff\xfe') or raw_start.startswith(b'\xfe\xff'):
                encoding = "UTF-16"
            else:
                encoding = "Likely UTF-8 or ASCII"
        print(f"Encoding detection: {encoding}")
    except Exception as e:
        encoding = f"Error: {e}"
        print(f"Encoding check failed: {encoding}")

    # 3. Variable and Format check (Read manually to avoid dotenv issues)
    found_url = False
    found_key = False
    has_spaces_around_eq = False

    try:
        with open(env_path, 'r', encoding='utf-8', errors='ignore') as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue

                if "SUPABASE_URL" in line:
                    found_url = True
                    if " = " in line or line.startswith(" ") or line.endswith(" "):
                        has_spaces_around_eq = True
                if "SUPABASE_SERVICE_ROLE_KEY" in line:
                    found_key = True
                    if " = " in line or line.startswith(" ") or line.endswith(" "):
                        has_spaces_around_eq = True
    except Exception as e:
        print(f"Read error: {e}")

    print(f"SUPABASE_URL variable found: {found_url}")
    print(f"SUPABASE_SERVICE_ROLE_KEY variable found: {found_key}")
    print(f"Malformed syntax (spaces around =): {has_spaces_around_eq}")

    # 4. python-dotenv check
    # We use override=True to ensure we aren't seeing stale env vars
    load_dotenv(dotenv_path=env_path, override=True)
    url_val = os.getenv("SUPABASE_URL")
    key_val = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    dotenv_success = (url_val is not None and key_val is not None)
    print(f"python-dotenv loading: {'SUCCESS' if dotenv_success else 'FAILURE'}")

if __name__ == "__main__":
    deep_diagnose()

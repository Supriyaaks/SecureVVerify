import os
from pathlib import Path
from dotenv import load_dotenv, dotenv_values

ENV_PATH = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

def inspect_file():
    print("--- Task 1: File Inspection ---")
    if not ENV_PATH.exists():
        print("File does not exist.")
        return

    # Read raw bytes to check BOM and encoding
    raw_bytes = ENV_PATH.read_bytes()

    # Detect BOM
    bom_status = "No BOM detected"
    if raw_bytes.startswith(b'\xef\xbb\xbf'):
        bom_status = "UTF-8 BOM detected"
    elif raw_bytes.startswith(b'\xff\xfe') or raw_bytes.startswith(b'\xfe\xff'):
        bom_status = "UTF-16 BOM detected"

    print(f"BOM Status: {bom_status}")

    # Test decoding
    encodings = ['utf-8', 'utf-8-sig', 'utf-16', 'utf-16-le', 'utf-16-be']
    detected_encoding = None

    for enc in encodings:
        try:
            content = raw_bytes.decode(enc)
            # If it decodes, check if it contains the expected variable names
            if "SUPABASE_URL" in content and "SUPABASE_SERVICE_ROLE_KEY" in content:
                detected_encoding = enc
                break
        except UnicodeDecodeError:
            continue

    if detected_encoding:
        print(f"Detected Encoding: {detected_encoding}")
        # Check if values are non-empty (checking for '=' followed by characters)
        lines = raw_bytes.decode(detected_encoding).splitlines()
        results = {}
        for var in ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]:
            found = False
            for line in lines:
                if line.startswith(f"{var}="):
                    val = line.split('=', 1)[1].strip()
                    results[var] = bool(val)
                    found = True
                    break
            if not found:
                results[var] = False

        print(f"SUPABASE_URL value present: {results.get('SUPABASE_URL', False)}")
        print(f"SUPABASE_SERVICE_ROLE_KEY value present: {results.get('SUPABASE_SERVICE_ROLE_KEY', False)}")
    else:
        print("Could not detect valid encoding with expected variable names.")

def test_parsing():
    print("\n--- Task 2: dotenv_values Test ---")
    # Use the standard path. dotenv_values typically handles common encodings.
    try:
        # we try utf-8-sig as it handles both BOM and no-BOM
        vals = dotenv_values(str(ENV_PATH), encoding='utf-8-sig')
        print(f"SUPABASE_URL in dict: {bool(vals.get('SUPABASE_URL'))}")
        print(f"SUPABASE_SERVICE_ROLE_KEY in dict: {bool(vals.get('SUPABASE_SERVICE_ROLE_KEY'))}")
    except Exception as e:
        print(f"dotenv_values error: {e}")

def test_process_env():
    print("\n--- Task 3: load_dotenv Test ---")
    # Clean environment first to avoid interference
    for var in ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]:
        if var in os.environ:
            del os.environ[var]

    try:
        load_dotenv(dotenv_path=str(ENV_PATH), override=True, encoding='utf-8-sig')
        print(f"SUPABASE_URL in os.environ: {bool(os.environ.get('SUPABASE_URL'))}")
        print(f"SUPABASE_SERVICE_ROLE_KEY in os.environ: {bool(os.environ.get('SUPABASE_SERVICE_ROLE_KEY'))}")
    except Exception as e:
        print(f"load_dotenv error: {e}")

if __name__ == "__main__":
    inspect_file()
    test_parsing()
    test_process_env()

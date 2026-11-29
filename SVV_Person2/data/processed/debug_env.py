import os

file_path = "C:/Users/WCT/Documents/SVV_Person2/.env"

try:
    with open(file_path, 'r') as f:
        lines = f.readlines()

    url_found = any("SUPABASE_URL=" in line for line in lines)
    key_found = any("SUPABASE_SERVICE_ROLE_KEY=" in line for line in lines)

    if url_found and key_found:
        print("Keys found in file, but dotenv failed to load them. Possible syntax or encoding issue.")
    else:
        print(f"Keys not found in file. URL: {url_found}, KEY: {key_found}")
except Exception as e:
    print(f"Error reading file: {e}")

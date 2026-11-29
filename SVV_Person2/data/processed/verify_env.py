import os
from dotenv import load_dotenv

# Absolute path to the .env file
env_path = r"C:/Users/WCT/Documents/SVV_Person2/.env"

def verify_environment():
    # Load environment variables from the specific path
    load_dotenv(env_path)

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

    # 1. Check SUPABASE_URL
    url_status = "MISSING"
    if url:
        if url.startswith("https://"):
            url_status = "PRESENT"
        else:
            url_status = "INVALID FORMAT"

    # 2. Check SUPABASE_SERVICE_ROLE_KEY
    key_status = "PRESENT" if key else "MISSING"

    # 3. Overall Result
    overall = "SUCCESS" if (url_status == "PRESENT" and key_status == "PRESENT") else "FAILURE"

    print(f"SUPABASE_URL: {url_status}")
    print(f"SUPABASE_SERVICE_ROLE_KEY: {key_status}")
    print(f"Overall result: {overall}")

if __name__ == "__main__":
    verify_environment()

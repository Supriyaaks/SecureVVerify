import getpass
from pathlib import Path

def configure_env():
    # Use the absolute path to ensure we write to the correct file
    env_path = Path(r"C:/Users/WCT/Documents/SVV_Person2/.env")

    # Verify the parent directory exists before attempting to write
    if not env_path.parent.is_dir():
        print(f"Error: The directory {env_path.parent} does not exist.")
        return

    print("--- Supabase Environment Configuration ---")
    print("Note: Your input will be hidden for security. Press Enter after each value.\n")

    try:
        # 1. Securely collect the URL
        supabase_url = getpass.getpass("Enter your SUPABASE_URL: ").strip()
        if not supabase_url:
            print("Error: SUPABASE_URL cannot be empty.")
            return

        # 2. Securely collect the Service Role Key
        supabase_key = getpass.getpass("Enter your SUPABASE_SERVICE_ROLE_KEY: ").strip()
        if not supabase_key:
            print("Error: SUPABASE_SERVICE_ROLE_KEY cannot be empty.")
            return

        # 3. Write to the .env file using UTF-8 encoding
        with open(env_path, "w", encoding="utf-8") as env_file:
            env_file.write(f"SUPABASE_URL={supabase_url}\n")
            env_file.write(f"SUPABASE_SERVICE_ROLE_KEY={supabase_key}\n")

        print("\nEnvironment file configured successfully.")

    except Exception as e:
        print("\nAn unexpected error occurred while saving the configuration.")

if __name__ == "__main__":
    configure_env()

import csv
import sys
from pathlib import Path
from datetime import datetime
from collections import Counter

# Ensure workspace root is in sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from app.db.supabase_client import get_supabase_client

CSV_PATH = "data/processed/master_vehicles.csv"
BATCH_SIZE = 500

def parse_and_validate_dataset(csv_path: str):
    """
    Reads master_vehicles.csv, maps columns to PostgreSQL schema,
    formats dates to ISO YYYY-MM-DD, and validates integrity.
    """
    records = []
    seen_reg_nums = set()

    with open(csv_path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader, start=2):
            reg = row["Registration_Number"].replace(" ", "").upper()
            if reg in seen_reg_nums:
                raise ValueError(f"Duplicate registration number '{reg}' at row {idx}")
            seen_reg_nums.add(reg)

            # Date conversion
            raw_date = row["Registration_Date"]
            try:
                date_obj = datetime.strptime(raw_date, "%d-%m-%Y")
                iso_date = date_obj.strftime("%Y-%m-%d")
            except ValueError:
                date_obj = datetime.strptime(raw_date, "%Y-%m-%d")
                iso_date = date_obj.strftime("%Y-%m-%d")

            status = row["status"].upper()
            if status not in ("ACTIVE", "EXPIRED", "REVOKED"):
                raise ValueError(f"Invalid status '{status}' at row {idx}")

            records.append({
                "registration_number": reg,
                "registration_date": iso_date,
                "reg_year": int(row["Registration_Year"]),
                "state": row["State"],
                "rto_office": row["RTO_Office"],
                "category": row["Vehicle_Category"],
                "sub_type": row["Vehicle_Sub_Type"],
                "brand": row["Manufacturer_Brand"],
                "fuel_type": row["Fuel_Type"],
                "emission_norm": row["Emission_Norm"],
                "engine_cc": int(row["Engine_CC"]),
                "seating_capacity": int(row["Seating_Capacity"]),
                "vehicle_age": int(row["Vehicle_Age_Years"]),
                "status": status,
                "data_source": row["data_source"],
                "is_synthetic": True
            })

    return records

def check_tables_exist(client) -> bool:
    """Verifies that both vehicles and vehicle_audit_logs exist on Supabase."""
    for table in ["vehicles", "vehicle_audit_logs"]:
        try:
            client.table(table).select("id").limit(1).execute()
        except Exception as e:
            print(f"Table check failed for '{table}': {e}")
            return False
    return True

def run_import():
    print("--- 1. Connecting to Supabase ---")
    client = get_supabase_client()

    print("--- 2. Checking Remote Database Schema ---")
    if not check_tables_exist(client):
        print("ERROR: Required tables do not exist on Supabase yet.")
        print("Please execute migrations 001 and 002 in the Supabase SQL Editor first.")
        return False

    print("--- 3. Checking Existing Records (Duplicate Guard) ---")
    existing_resp = client.table("vehicles").select("id", count="exact").limit(1).execute()
    existing_count = existing_resp.count or 0
    if existing_count > 0:
        print(f"WARNING: The 'vehicles' table already contains {existing_count} records.")
        print("Import aborted to avoid creating duplicate records.")
        return True

    print("--- 4. Parsing and Validating Dataset ---")
    records = parse_and_validate_dataset(CSV_PATH)
    total_records = len(records)
    print(f"Validated {total_records} records successfully. 0 duplicates.")

    print(f"--- 5. Importing {total_records} Records in Batches of {BATCH_SIZE} ---")
    inserted_count = 0
    total_batches = (total_records + BATCH_SIZE - 1) // BATCH_SIZE
    for b_idx in range(total_batches):
        start_idx = b_idx * BATCH_SIZE
        end_idx = min(start_idx + BATCH_SIZE, total_records)
        batch = records[start_idx:end_idx]
        try:
            resp = client.table("vehicles").insert(batch).execute()
            if not resp.data:
                raise RuntimeError(f"Batch {b_idx + 1} returned empty data.")
            inserted_count += len(resp.data)
            print(f"Inserted batch {b_idx + 1}/{total_batches} ({len(resp.data)} records): cumulative {inserted_count}/{total_records}.")
        except Exception as e:
            print(f"\nCRITICAL ERROR: Batch {b_idx + 1} (records {start_idx} to {end_idx}) failed: {e}")
            print(f"Successfully committed prior to failure: {inserted_count} records.")
            return False

    print("--- 6. Verifying Live Database Counts ---")
    count_resp = client.table("vehicles").select("id", count="exact").execute()
    print(f"Total live records in 'vehicles': {count_resp.count}")

    # Verify status distribution
    for status in ["ACTIVE", "EXPIRED", "REVOKED"]:
        st_resp = client.table("vehicles").select("id", count="exact").eq("status", status).execute()
        print(f"Status '{status}': {st_resp.count} records")

    print("\n--- 7. Sample Live Lookup Test ---")
    sample_reg = records[0]["registration_number"]
    sample_lookup = client.table("vehicles").select("*").eq("registration_number", sample_reg).execute()
    print(f"Queried '{sample_reg}': Match found: {bool(sample_lookup.data)}")
    if sample_lookup.data:
        print(f"Record details: ID={sample_lookup.data[0]['id']}, Status={sample_lookup.data[0]['status']}, Brand={sample_lookup.data[0]['brand']}")

    print("\nIMPORT AND VERIFICATION COMPLETED SUCCESSFULLY!")
    return True

if __name__ == "__main__":
    run_import()

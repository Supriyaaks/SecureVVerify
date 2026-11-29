import csv
from datetime import datetime
import os

INPUT_FILE = "data/processed/master_vehicles.csv"
OUTPUT_FILE = "data/processed/master_vehicles_import.csv"

def convert_date(date_str):
    """Converts DD-MM-YYYY to YYYY-MM-DD."""
    try:
        return datetime.strptime(date_str, "%d-%m-%Y").strftime("%Y-%m-%d")
    except (ValueError, TypeError):
        return date_str

def prepare_import_csv():
    processed_count = 0
    duplicates = set()
    format_errors = 0

    try:
        with open(INPUT_FILE, mode='r', encoding='utf-8') as infile:
            reader = csv.DictReader(infile)
            fieldnames = reader.fieldnames

            with open(OUTPUT_FILE, mode='w', newline='', encoding='utf-8') as outfile:
                writer = csv.DictWriter(outfile, fieldnames=fieldnames)
                writer.writeheader()

                for row in reader:
                    # 1. Date Conversion
                    original_date = row["Registration_Date"]
                    row["Registration_Date"] = convert_date(original_date)

                    # 2. Uniqueness Check
                    reg_no = row["Registration_Number"]
                    if reg_no in duplicates:
                        format_errors += 1
                    duplicates.add(reg_no)

                    # 3. Final Validation of critical fields
                    if not row["Registration_Number"] or row["status"] not in ["ACTIVE", "EXPIRED", "REVOKED"]:
                        format_errors += 1

                    writer.writerow(row)
                    processed_count += 1

        return processed_count, len(duplicates), format_errors

    except Exception as e:
        print(f"Error: {e}")
        return None

if __name__ == "__main__":
    result = prepare_import_csv()
    if result:
        count, unique, errors = result
        print(f"Processed: {count} rows")
        print(f"Unique RegNos: {unique}")
        print(f"Validation Errors: {errors}")

import csv
import random
import os
from app.services.validation_service import validate_format

# Constants for reproduction
RANDOM_SEED = 42
INPUT_FILE = "data/raw/github_vahan/India_VAHAN_Dataset.csv"
OUTPUT_FILE = "data/processed/master_vehicles.csv"

# Configuration for Synthetic IDs
STATE_CODES = ["KA", "DL", "MH", "TN", "UP", "GJ", "WB", "RJ", "PB", "HR"]
DISTRICT_CODES = ["01", "02", "05", "12", "22", "45", "88"]
SERIES_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
STATUS_WEIGHTS = {
    "ACTIVE": 0.80,
    "EXPIRED": 0.15,
    "REVOKED": 0.05
}

def generate_synthetic_reg():
    """Generates a single registration number following the Feature 2 structural format."""
    state = random.choice(STATE_CODES)
    dist = random.choice(DISTRICT_CODES)

    # Series: 1 or 2 letters
    series_len = random.randint(1, 2)
    series = "".join(random.choice(SERIES_CHARS) for _ in range(series_len))

    # Unique number: 1 to 4 digits
    num_len = random.randint(1, 4)
    number = "".join(random.choice("0123456789") for _ in range(num_len))

    return f"{state}{dist}{series}{number}"

def prepare_master_dataset():
    random.seed(RANDOM_SEED)
    used_numbers = set()
    processed_data = []

    status_options = list(STATUS_WEIGHTS.keys())
    status_probabilities = list(STATUS_WEIGHTS.values())

    try:
        with open(INPUT_FILE, mode='r', encoding='utf-8') as csvfile:
            reader = csv.DictReader(csvfile)
            original_columns = reader.fieldnames

            for row in reader:
                # 1. Generate a unique, structurally valid registration number
                max_attempts = 1000
                attempts = 0
                while True:
                    attempts += 1
                    new_reg = generate_synthetic_reg()
                    if new_reg not in used_numbers and validate_format(new_reg) == "STRUCTURALLY_VALID":
                        break
                    if attempts > max_attempts:
                        raise RuntimeError(f"Failed to generate unique reg after {max_attempts} attempts.")

                used_numbers.add(new_reg)

                # 2. Assign Status based on weights
                status = random.choices(status_options, weights=status_probabilities, k=1)[0]

                # 3. Build the new record
                new_row = row.copy()
                new_row["Registration_Number"] = new_reg
                new_row["status"] = status
                new_row["data_source"] = "GITHUB_SYNTHETIC"
                new_row["is_synthetic"] = "TRUE"

                processed_data.append(new_row)

        # Write to output file
        if not processed_data:
            print("No data processed.")
            return

        output_columns = list(processed_data[0].keys())
        with open(OUTPUT_FILE, mode='w', newline='', encoding='utf-8') as outfile:
            writer = csv.DictWriter(outfile, fieldnames=output_columns)
            writer.writeheader()
            writer.writerows(processed_data)

        return processed_data

    except Exception as e:
        print(f"Error during preparation: {e}")
        return None

if __name__ == "__main__":
    result = prepare_master_dataset()
    if result:
        print(f"Successfully processed {len(result)} records.")

        # FINAL QUALITY CHECKS
        # 1. Registration format check
        all_valid = all(validate_format(row["Registration_Number"]) == "STRUCTURALLY_VALID" for row in result)

        # 2. Duplicate check
        reg_nos = [row["Registration_Number"] for row in result]
        no_duplicates = len(reg_nos) == len(set(reg_nos))

        # 3. Status distribution
        status_counts = {}
        for row in result:
            s = row["status"]
            status_counts[s] = status_counts.get(s, 0) + 1

        print(f"Format Validation: {'PASSED' if all_valid else 'FAILED'}")
        print(f"Duplicate Check: {'PASSED' if no_duplicates else 'FAILED'}")
        print(f"Status Distribution: {status_counts}")

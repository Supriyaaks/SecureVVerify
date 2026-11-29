import csv
from app.services.validation_service import validate_format

INPUT_FILE = "data/processed/master_vehicles.csv"

def verify():
    with open(INPUT_FILE, mode='r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        rows = list(reader)
        
    count = len(rows)
    reg_nos = []
    invalid_formats = 0
    wrong_statuses = 0
    provenance_errors = 0
    
    for row in rows:
        reg = row["Registration_Number"]
        reg_nos.append(reg)
        
        # 1. Validate Format
        if validate_format(reg) != "STRUCTURALLY_VALID":
            invalid_formats += 1
            
        # 2. Validate Status
        if row["status"] not in ["ACTIVE", "EXPIRED", "REVOKED"]:
            wrong_statuses += 1
            
        # 3. Validate Provenance
        if row["is_synthetic"] != "TRUE" or row["data_source"] != "GITHUB_SYNTHETIC":
            provenance_errors += 1
            
    duplicates = len(reg_nos) - len(set(reg_nos))
    
    print(f"Total Records: {count}")
    print(f"Invalid Formats: {invalid_formats}")
    print(f"Duplicates: {duplicates}")
    print(f"Wrong Statuses: {wrong_statuses}")
    print(f"Provenance Errors: {provenance_errors}")

if __name__ == "__main__":
    verify()

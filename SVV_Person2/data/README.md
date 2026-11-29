# Dataset Documentation

## Original Source
The raw vehicle data was sourced from the GitHub repository:
`https://github.com/mitansh-shroff/vahaan-vehicle-registration-dashboard`
File: `India_VAHAN_Dataset.csv`

## Synthetic Transformation Process
To ensure privacy and compatibility with the prototype's validation logic, the original dataset was processed as follows:
1. **ID Replacement**: All original `Registration_Number` values (e.g., `REG100001`) were replaced with synthetic registration numbers generated to match the Indian Civilian Format `[A-Z]{2}[0-9]{2}[A-Z]{1,2}[0-9]{1,4}`.
2. **Reproducibility**: A fixed random seed (42) was used to ensure that the same input always produces the same synthetic IDs and statuses.
3. **Status Simulation**: Since the original dataset lacked registration status, a simulated status was assigned to each record based on the following probabilities:
   - ACTIVE: 80%
   - EXPIRED: 15%
   - REVOKED: 5%
4. **Provenance**: Two columns were added to every record:
   - `data_source = GITHUB_SYNTHETIC`
   - `is_synthetic = TRUE`

## Dataset Limitations
- **Not Genuine**: The registration numbers and statuses are entirely synthetic and generated for prototype testing. They do not represent real vehicle records.
- **Format Limit**: Only the standard civilian format is represented.

## Regeneration
To regenerate the processed CSV, execute:
`$env:PYTHONPATH = "C:\Users\WCT\Documents\SVV_Person2"; python data/processed/prepare_dataset.py`

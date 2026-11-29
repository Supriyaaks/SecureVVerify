# SecureVVerify

**A Smart Vehicle Verification and Validation System**

SecureVVerify is a vehicle verification platform designed to help verify vehicle registration details through number plate recognition, database validation, and supporting security mechanisms.

The project brings together image-based vehicle identification, registration verification, privacy-focused techniques, and blockchain-based verification to support a more reliable and transparent vehicle verification workflow.

---

## Project Objectives

- Automate vehicle number plate identification using ANPR and OCR.
- Verify extracted registration numbers against vehicle records.
- Provide role-based access for verification and administrative operations.
- Support secure handling and validation of vehicle information.
- Explore privacy and cryptographic mechanisms for protecting verification data.
- Maintain transparent verification records through blockchain integration.

## Key Features

### Vehicle Identification
- Upload vehicle number plate images.
- Extract registration numbers using ANPR/OCR.
- Validate extracted registration numbers.

### Vehicle Verification
- Check vehicle information against the connected vehicle database.
- Display verification results.
- Support vehicle record management.

### Role-Based Access
- Verifier interface.
- Management interface.
- RTO administration interface.
- Dedicated settings and system controls.

### Security and Privacy
- Cryptographic and privacy-related components.
- Secure verification workflow.
- Blockchain integration for verification records.

*The availability of individual features depends on their current implementation and integration status.*

## Technology Stack

The project uses a modular architecture. The technologies used across the modules include:

- **Frontend:** React, TypeScript, Vite
- **Backend:** Python and API services
- **Database:** Supabase and supporting local database components
- **Image Processing:** ANPR/OCR
- **Blockchain:** Smart contracts and blockchain integration
- **Development Tools:** Git, GitHub, and Visual Studio Code

## Project Structure

```text
MINI/
│
├── SecureVVerify/       # Frontend and gateway
├── SVV_Person1/         # ANPR and OCR module
├── SVV_Person2/         # Vehicle verification module
├── SVV_Person3/         # Privacy and cryptography module
├── SVV_Person4/         # Blockchain module
│
├── start_securevverify.ps1
├── .gitignore
└── README.md
```

## System Workflow

1. The user uploads a vehicle number plate image.
2. The ANPR/OCR module extracts the registration number.
3. The verification module checks the extracted number against vehicle records.
4. The system processes and displays the verification result.
5. Supporting privacy, security, and blockchain components provide additional verification capabilities as integrated.

## Getting Started

### Prerequisites

Install the tools and runtimes required by the individual project modules:

- Git
- Python
- Node.js and npm
- Access to the configured database
- Required dependencies for the backend and frontend

### Clone the Repository

```bash
git clone https://github.com/Supriyaaks/SecureVVerify.git
cd SecureVVerify
```

### Install Dependencies and Configure

Follow the setup instructions and dependency requirements provided in the individual module folders.

Configure the required environment variables using the appropriate example environment files. Do not upload passwords, API keys, database credentials, or other secrets to GitHub.

### Run the Application

Use the project startup instructions and the provided `start_securevverify.ps1` script where applicable.

## Team Contributions

The project is organized into four development modules:

| Module | Responsibility |
|---|---|
| Module 1 | ANPR and OCR |
| Module 2 | Vehicle verification and database integration |
| Module 3 | Privacy and cryptography |
| Module 4 | Blockchain integration |

## Demo

**Screenshots:** To be added.

**Demo Video:** To be added after deployment.

## Future Enhancements

- Improve number plate recognition accuracy.
- Enhance end-to-end integration between modules.
- Expand verification and administrative capabilities.
- Improve deployment and demonstration workflows.

## Repository

GitHub: https://github.com/Supriyaaks/SecureVVerify

---

**SecureVVerify — Smart, Secure and Reliable Vehicle Verification.**
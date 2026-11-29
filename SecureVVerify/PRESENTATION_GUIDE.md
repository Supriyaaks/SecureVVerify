# VeraPlate Presentation Guide
(Estimated Duration: 5–7 Minutes)

## 1. The Problem (1 Min)
- **The Challenge**: Vehicle registration fraud (counterfeit plates, unregistered vehicles) is a systemic issue. Existing checks often require slow manual database queries or lack privacy.
- **The Conflict**: Balancing the need for law enforcement to verify a vehicle's status with the owner's right to privacy (preventing the exposure of raw registration numbers to every intermediary).

## 2. The Proposed Solution (1 Min)
- **VeraPlate**: A privacy-preserving verification system that uses **Cryptographic Commitments** and **Blockchain** to verify vehicle status without exposing the actual registration number in plain text across the network.
- **Key Goal**: "Verify with confidence. Protect every identity."

## 3. Architecture & Technical Stack (1 Min)
- **Frontend**: React + Vite + Tailwind CSS (Pastel Palette UI).
- **Backend**: FastAPI (Python) acting as the orchestrator.
- **OCR Layer**: `easyocr` for automated plate extraction from images.
- **Privacy Layer**: Salted SHA-256 hashing to create "Protected Identifiers".
- **Blockchain Layer**: Solidity Smart Contracts deployed on Hardhat (Local Ethereum).
  - `RegistrationRegistry`: Stores hashed commitments and their current status (Active, Suspended, Revoked).
  - `Governance`: Manages the multi-signature approval process for status changes.

## 4. End-to-End Workflow (1.5 Mins)
1. **Capture**: User uploads a photo of a license plate.
2. **Extraction**: OCR extracts the text (e.g., "KA03AB1234").
3. **Anonymization**: The backend salts and hashes the plate to create a `protectedId`.
4. **Verification**: The system queries the Blockchain Registry using only the `protectedId`.
5. **Result**: The UI displays the status (e.g., "Unregistered" or "Active") without the blockchain ever seeing the raw plate number.

## 5. Key Novelties & Privacy (0.5 Min)
- **Privacy-Preserving**: Raw plates are never stored on-chain; only cryptographic commitments exist.
- **Decentralized Trust**: Status changes require a 2-of-3 multi-signature consensus from authorized RTO officers.

## 6. Limitations & Future Scope (1 Min)
- **Current Limitations**:
  - Demo uses a local Hardhat node (simulated blockchain).
  - OCR accuracy depends on image quality/lighting.
- **Future Scope**:
  - Integration with live government Vahan/MoRTH APIs.
  - Deployment to a public Layer-2 (e.g., Polygon) for actual decentralization.
  - Mobile app with real-time camera integration.

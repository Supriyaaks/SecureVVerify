# VeraPlate Demo Runbook

This guide provides the exact steps to start and demonstrate the VeraPlate privacy-preserving vehicle verification system.

## 1. Prerequisites
- Node.js (v18+ recommended)
- Python 3.10+
- Hardhat installed in `contracts/`

## 2. Startup Sequence

### Terminal 1: Blockchain Node
Start the local Hardhat node to simulate the blockchain registry.
```cmd
cd contracts
npx hardhat node --config hardhat.config.cjs
```
*Keep this terminal running.*

### Terminal 2: Contract Deployment
Deploy the Registry and Governance contracts to the local node.
```cmd
cd contracts
npx hardhat run scripts/deploy.cjs --network localhost --config hardhat.config.cjs
```
*Note: The backend is configured to use the deployment addresses from this process.*

### Terminal 3: Backend API
Start the FastAPI backend.
```cmd
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8001
```
*Keep this terminal running.*

### Terminal 4: Frontend Application
Start the Vite development server.
```cmd
cd frontend
npm run dev
```

## 3. Accessing the Application
Open your browser and navigate to:
`http://localhost:5174/verify`

## 4. Demo Scenarios

### Scenario A: Unregistered Vehicle (Default)
1. Upload `sample_plate.png` or enter `KA03AB1234`.
2. Click **Verify Registration**.
3. **Expected Result**: Status "Unregistered / Unmatched Identifier" with a neutral beige badge.

### Scenario B: Manual Entry
1. Select the **Manual Entry** tab.
2. Enter a valid Indian plate format (e.g., `DL01C1234`).
3. Click **Verify Registration**.
4. **Expected Result**: Status "Unregistered / Unmatched Identifier".

## 5. Troubleshooting
- **Failed to fetch**: Ensure Backend is running on port 8001 and the Hardhat node is active on port 8545.
- **OCR Timeout**: Ensure the image is clear. The system allows up to 30 seconds for OCR processing.
- **Blank Page**: Refresh the browser and check the Console for errors.

# SecureVVerify

**Privacy-Preserving Vehicle Number Plate Verification & Multisignature Blockchain Governance Platform**

[![Repository](https://img.shields.io/badge/GitHub-Supriyaaks%2FSecureVVerify-101D2B?style=flat-square&logo=github)](https://github.com/Supriyaaks/SecureVVerify)
[![Architecture](https://img.shields.io/badge/Architecture-Modular%20Microservices-FFE58A?style=flat-square&labelColor=101D2B)]
[![Privacy](https://img.shields.io/badge/Privacy-HMAC%20%7C%20SHA--256%20%7C%20AES--GCM-166534?style=flat-square&labelColor=FFFDF5)](https://github.com/Supriyaaks/SecureVVerify)
[![Blockchain](https://img.shields.io/badge/Governance-2--of--3%20EVM%20Multisig-B18A24?style=flat-square&labelColor=101D2B)](https://github.com/Supriyaaks/SecureVVerify)

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Problem Statement](#2-problem-statement)
3. [Project Objectives](#3-project-objectives)
4. [Key Features & Implementation Status](#4-key-features--implementation-status)
5. [System Architecture](#5-system-architecture)
6. [Technology Stack](#6-technology-stack)
7. [Project Folder Structure](#7-project-folder-structure)
8. [End-to-End Verification Workflow](#8-end-to-end-verification-workflow)
9. [Core Modules Explained](#9-core-modules-explained)
10. [Database Integration](#10-database-integration)
11. [Installation & Setup Instructions](#11-installation--setup-instructions)
12. [Environment Variables Reference](#12-environment-variables-reference)
13. [Starting the Application & Backend Services](#13-starting-the-application--backend-services)
14. [Application Screenshots](#14-application-screenshots)
15. [End-to-End Demo Video](#15-end-to-end-demo-video)
16. [Team Contribution Overview](#16-team-contribution-overview)
17. [Future Enhancements](#17-future-enhancements)

---

## 1. Project Overview

**SecureVVerify** is an end-to-end, modular vehicle registration verification platform designed to automatically detect vehicle number plates from imagery, validate registration standing against an authoritative vehicle database, enforce strict data-minimization privacy guarantees, and anchor tamper-evident verification proofs onto an EVM blockchain governed by a **2-of-3 multisignature threshold**.

Unlike traditional Automated Number Plate Recognition (ANPR) systems that store raw plate strings and expose personally identifiable vehicle owner metadata to roadside operators, SecureVVerify separates **computer vision extraction**, **authoritative database verification**, **cryptographic privacy transformation**, and **decentralized governance** behind an authenticated **Role-Based Access Control (RBAC) Gateway**.

---

## 2. Problem Statement

Conventional traffic enforcement and vehicle inspection pipelines face three structural challenges:

1. **Privacy Leakage at Checkpoints:** Unscoped access to centralized vehicle registries exposes owner names, addresses, phone numbers, and confidential VIN/chassis metadata to field operators, creating insider and data-breach risks.
2. **Auditability & Tampering Risks:** Plaintext verification logs in local databases can be altered or retroactively denied without verifiable cryptographic integrity commitments.
3. **Unilateral Administrative Control:** Single-administrator ledger mutations lack independent oversight, enabling unauthorized status changes or unverified proof anchoring.

SecureVVerify resolves these challenges by masking identifiers in the UI, never persisting raw registration strings in Gateway audit logs, replacing plaintext logs with keyed HMAC-SHA-256 identifiers and salted SHA-256 commitments, preventing replay attacks via atomic SQLite nonces, and requiring **2-of-3 distinct RTO approver wallet signatures** before committing verification proofs to the smart contract registry.

---

## 3. Project Objectives

- Automate vehicle license plate detection and text normalization from uploaded images using YOLOv8 and EasyOCR.
- Validate Indian registration syntax (Standard State/UT, Bharat Series, Diplomatic, Temporary/Trade, Defense) and query real vehicle records stored in Supabase PostgreSQL.
- Protect sensitive registration data via boundary redaction, plate masking, HMAC-SHA-256 protected identifiers, salted SHA-256 commitments, atomic replay-prevention nonces, and AES-256-GCM authenticated audit encryption.
- Enforce strict separation of duties across **Field Verifiers**, **RTO Approvers** (2-of-3 multisig), and **RTO Administrators** using Argon2id password hashing, HttpOnly JWT sessions, and CSRF protection.
- Anchor verification integrity proofs to an Ethereum-compatible smart contract registry (`VerificationProofRegistry.sol`) only after decentralized consensus in `MultisigGovernance.sol`.

---

## 4. Key Features & Implementation Status

### Implemented & Verified Features

| Domain | Implemented Capability |
|---|---|
| **ANPR / OCR Extraction** | Image upload (`.jpg`, `.jpeg`, `.png`), YOLOv8 license plate localization, EasyOCR extraction, aspect-ratio/regex normalization, confidence telemetry, and invalid-image rejection (HTTP 400 / 413). |
| **Authoritative Registry Verification** | Real-time Supabase lookup across 3,702+ vehicle records classifying into 8 outcomes (`VALID_VEHICLE`, `INVALID_REGISTRATION`, `REVOKED_REGISTRATION`, `UNREGISTERED_VEHICLE`, `INVALID_STRUCTURE`, `OCR_EXTRACTION_FAILED`, `SYSTEM_ERROR`, `UNKNOWN_STATUS`). |
| **Manual Verification** | Direct text input with live Indian HSRP syntax pattern matching, normalization, database lookup, and official printable report modal. |
| **Privacy & Cryptographic Layer** | Keyed HMAC-SHA-256 `bytes32` protected identifiers, salted SHA-256 commitments, SQLite atomic single-use session nonces (`SVV_NONCE_TTL_SECONDS`), AES-256-GCM encrypted audit payloads, and strict boundary redaction (raw plates stripped before Gateway/Blockchain storage). |
| **Auth, Session & RBAC Gateway** | FastAPI gateway with Argon2id password hashing, HttpOnly `svv_access_token` cookies, `svv_csrf_token` double-submit CSRF protection, server-side session revocation, and strict separation of roles (`VERIFIER`, `RTO_APPROVER`, `RTO_ADMIN`). |
| **RTO Approver Governance Console** | Dedicated `/approver` workspace bound to 3 distinct EVM wallets (Slots 1–3) enforcing 2-of-3 multisignature approvals, duplicate-vote prevention, live on-chain sync, and automatic flagging of stale/unavailable proposals from reset test chains. |
| **RTO Admin Console & Registry** | Live Supabase registry counts & analytics, paginated vehicle CRUD/status history (`/admin/registry`), user access control (`/admin/users`), cryptographic audit trail viewer (`/admin/audit`), CSV/JSON export, and 2-of-3 governance proposal execution (`/admin/governance`). |
| **Settings & Service Telemetry** | User profile metadata, server session inspection & renewal, Argon2id password rotation (revoking other active sessions), and live health telemetry across backend services. |

### Planned / Future Scope (Not Currently Enabled in Production)

- **Mainnet / Public Testnet Deployment:** Smart contracts currently run on a local Hardhat EVM node (`Chain ID 31337`); public L1/L2 deployment (Sepolia/Polygon) is planned.
- **External Government API Live Integration (Parivahan / VAHAN / Attestr):** Environment templates include optional configuration placeholders for external live MoRTH/Attestr endpoints; the running build uses the project's Supabase authoritative database.
- **Zero-Knowledge Proofs (zk-SNARKs):** Current cryptographic proofs use keyed HMAC-SHA-256 identifiers and salted SHA-256 commitments paired with multisig consensus rather than circuit-based ZK proofs.
- **Standalone Dark Mode Toggle:** The frontend was intentionally unified onto a single consistent light theme (ivory background `#FFFDF5`, lemon-yellow `#FFE58A` accents, and dark navy `#101D2B` sidebar/navigation), replacing earlier mixed dark/light themes.

---

## 5. System Architecture

```mermaid
flowchart TB
    User["React + Vite Web Portal (:5173)\nVerifier | RTO Approver | RTO Admin"]

    subgraph GatewayLayer["Auth, Session & Audit Gateway (:8003)"]
        GW["FastAPI Gateway\nArgon2id + JWT + CSRF + RBAC\nSQLite Audit & User DB"]
    end

    subgraph Microservices["Isolated Domain Microservices"]
        P1["ANPR / OCR Service (:8000)\nSVV_Person1\nYOLOv8 + EasyOCR"]
        P2["Vehicle Verification Service (:8001)\nSVV_Person2\nSyntax Rules + Supabase Client"]
        P3["Privacy & Crypto Service (:8002)\nSVV_Person3\nHMAC + Salted SHA-256 + AES-GCM + Nonces"]
        P4["Blockchain Bridge (:8004)\nSVV_Person4\nNode.js + Ethers.js v6"]
    end

    subgraph StorageAndChain["Databases & EVM Ledger"]
        Supa[("Supabase PostgreSQL\nAuthoritative Vehicle Registry")]
        Nonces[("SQLite Atomic Nonce DB")]
        Chain[("Hardhat Local EVM (:8545)\nChain ID 31337\nMultisigGovernance + ProofRegistry")]
    end

    User -->|"HttpOnly Cookie + X-CSRF-Token"| GW
    GW -->|"Image Upload"| P1
    P1 -->|"Normalized Plate Text"| GW
    GW -->|"Verification Query"| P2
    P2 <-->|"Vehicle Lookup / Admin CRUD"| Supa
    P2 -->|"6-Field Verification Report"| GW
    GW -->|"Privacy Pipeline Request"| P3
    P3 <-->|"Consume Single-Use Nonce"| Nonces
    P3 -->|"Redacted Contract (SVV-P3-P4-v1.0)"| GW
    GW -->|"X-Bridge-API-Key (No Raw Plate)"| P4
    P4 <-->|"Sign Proposal / Approve / Execute"| Chain
```

---

## 6. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend Web Portal** | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, Lucide Icons, Vitest |
| **Gateway & API Orchestration** | Python 3, FastAPI, Pydantic v2 (`extra="forbid"`), SQLAlchemy, SQLite (WAL mode), `argon2-cffi`, PyJWT, `httpx` |
| **ANPR & Computer Vision** | Ultralytics YOLOv8 (`license_plate_detector.pt`), EasyOCR, OpenCV, PyTorch, NumPy, Pillow |
| **Vehicle Registry & Cloud DB** | FastAPI, Supabase (`supabase-py`), PostgreSQL, Python regex/syntax validators |
| **Privacy & Cryptography** | HMAC-SHA-256, Salted SHA-256 Commitments, AES-256-GCM AEAD (`cryptography`), SQLite atomic replay nonces |
| **Blockchain & Smart Contracts** | Solidity (`^0.8.x`), Hardhat `2.30`, OpenZeppelin Contracts `5.6`, Ethers.js `v6.17`, Node.js HTTP Bridge |

---

## 7. Project Folder Structure

```text
MINI/
├── SecureVVerify/                        # Frontend Web App, Gateway (:8003) & Project Docs
│   ├── backend/
│   │   ├── gateway/                      # RBAC Auth, Sessions, Audit Logs, Proxy Routes & Tests
│   │   ├── anpr/                         # Integrated ANPR helpers
│   │   └── requirements.txt
│   ├── frontend/                         # React + TypeScript + Vite SPA (:5173)
│   │   ├── src/
│   │   │   ├── components/               # Layout, Governance, Verification UI, Modals
│   │   │   ├── pages/                    # Public, Auth, Verifier, Approver, Admin, Settings
│   │   │   └── services/api.ts           # Gateway & ANPR typed API client
│   │   └── package.json
│   └── docs/                             # Architecture, security & phase acceptance reports
│
├── SVV_Person1/                          # ANPR & OCR FastAPI Service (:8000)
│   ├── modules/anpr_ocr/                 # YOLOv8 detection, EasyOCR extraction, API & benchmarks
│   └── requirements.txt
│
├── SVV_Person2/                          # Vehicle Verification & Supabase Service (:8001)
│   ├── app/                              # Verification endpoints, Supabase repository, management API
│   ├── supabase/migrations/              # SQL schema migrations for vehicles & audit logs
│   └── tests/                            # Unit & integration test suite
│
├── SVV_Person3/                          # Privacy & Cryptography FastAPI Service (:8002)
│   ├── svv_person3/                      # HMAC, commitment, AES-256-GCM, atomic SQLite nonce store
│   └── tests/                            # Cryptographic & pipeline boundary tests
│
├── SVV_Person4/                          # Blockchain Bridge (:8004) & Smart Contracts (:8545)
│   ├── contracts/                        # MultisigGovernance.sol, VerificationProofRegistry.sol
│   ├── scripts/deploy.js                 # Local Hardhat deployment & contract export
│   ├── src/server/bridgeServer.js        # Authenticated Node.js JSON-RPC bridge
│   └── test/                             # Smart contract, governance & adversarial test suites
│
├── docs/
│   ├── screenshots/                      # Verified application screenshots
│   └── demo/SecureVVerify_Demo.mp4       # End-to-end live screen-recorded demo video
│
├── start_securevverify.ps1               # Automated PowerShell multi-service startup script
├── .gitignore                            # Root exclusion rules (.env, *.db, weights, node_modules)
└── README.md
```

---

## 8. End-to-End Verification Workflow

1. **Authentication:** A field operator logs into the web portal (`VERIFIER`, `RTO_APPROVER`, or `RTO_ADMIN`). The Gateway validates the Argon2id password hash and issues an `HttpOnly` JWT cookie (`svv_access_token`) plus CSRF protection (`svv_csrf_token`).
2. **Capture / Input:** The Verifier either uploads a license plate image on `/verifier/ocr` or enters a plate manually on `/verifier/manual`.
3. **ANPR / OCR Extraction (`:8000`):** For images, the ANPR service runs YOLOv8 plate detection and EasyOCR extraction, returning normalized alphanumeric text, bounding box coordinates, and confidence scores.
4. **Authoritative Database Verification (`:8001`):** The Gateway queries the Vehicle Verification service, which validates Indian syntax structure and retrieves vehicle standing from **Supabase PostgreSQL**.
5. **Privacy & Cryptographic Transformation (`:8002`):** The Gateway sends the verification report to the Privacy & Cryptography service, which derives a keyed HMAC-SHA-256 identifier, salted SHA-256 commitment, AES-256-GCM encrypted audit preimage, and consumes a single-use SQLite session nonce (`SVV-P3-P4-v1.0` contract). Raw registration strings are stripped before persisting Gateway audit logs or crossing to the blockchain layer.
6. **Governance Proposal Creation (`:8004` → `:8545`):** For eligible verified vehicles (`VALID_VEHICLE`), the Gateway invokes the Blockchain Bridge (`X-Bridge-API-Key`) to create a `REGISTER_PROOF` proposal on `MultisigGovernance.sol` (`PROPOSAL_PENDING`).
7. **2-of-3 Multisignature Consensus:** Two distinct **RTO Approvers** sign in separately to `/approver` and submit on-chain approvals using their server-bound approver slots and Hardhat wallets (`Slot 1`, `Slot 2`, `Slot 3`).
8. **Execution & Immutable Proof Anchoring:** Once `approval_count >= 2` (`READY_FOR_EXECUTION`), an **RTO Administrator** executes the proposal from `/admin/governance`, causing `MultisigGovernance` to anchor the commitment permanently inside `VerificationProofRegistry.sol` (`CONFIRMED`).

---

## 9. Core Modules Explained

### 1. ANPR & OCR Recognition Module (`SVV_Person1`, Port `8000`)
- Detects license plate bounding boxes using a custom-trained **YOLOv8** detector (`plate_detection.py`).
- Performs preprocessing (grayscale conversion, resizing, adaptive thresholding) and **EasyOCR** character recognition with Indian HSRP ambiguity heuristics (`text_recognition.py`).
- Exposes `POST /anpr/recognize`, `/health`, and `/ready` via FastAPI.

### 2. Authoritative Vehicle Verification & Database Module (`SVV_Person2`, Port `8001`)
- Validates registration numbers against official Indian syntax patterns (`validation_service.py`).
- Queries authoritative records in **Supabase PostgreSQL** (`vehicle_repository.py`) and enforces strict data minimization so owner PII never crosses upstream service boundaries.
- Exposes `POST /api/v1/vehicles/verify` and `X-Admin-Token`-protected management routes for RTO Admin fleet CRUD operations (`/api/v1/management/*`).

### 3. Privacy & Cryptographic Proof Module (`SVV_Person3`, Port `8002`)
- Implements `SVV-P3-P4-v1.0` contract generation (`privacy_service.py`, `pipeline.py`):
  - **HMAC-SHA-256** keyed `bytes32` protected identifier.
  - **Salted SHA-256** verification commitment hash.
  - **SQLite Persistent Nonce Manager** (`nonce_manager.py`) using `BEGIN IMMEDIATE` transactions to prevent replay attacks across concurrent workers.
  - **AES-256-GCM** authenticated audit encryption (`encryption.py`).

### 4. Blockchain & Multisig Governance Module (`SVV_Person4`, Port `8004` / Hardhat `8545`)
- **`VerificationProofRegistry.sol`:** Immutable registry storing proof existence, commitment hashes, submission timestamps, and revocation records callable only via authorized governance execution.
- **`MultisigGovernance.sol`:** Enforces a **2-of-3 threshold** across three distinct approver addresses with duplicate-approval protection and expiration controls.
- **`bridgeServer.js`:** Express-free Node.js HTTP server authenticated with `X-Bridge-API-Key` handling RPC interactions, proposal inspection, live alignment checks (`/ready`), and proof verification lookups.

### 5. Gateway & Web Application (`SecureVVerify`, Port `8003` / Vite `5173`)
- Orchestrates all cross-module calls server-side so API keys (`PERSON2_ADMIN_API_KEY`, `PERSON4_API_KEY`, signer private keys) never reach the browser.
- Provides unified role-based dashboards (`Verifier`, `RTO Approver`, `RTO Admin`, `Settings`) styled in an ivory (`#FFFDF5`), lemon-yellow (`#FFE58A`), and dark navy (`#101D2B`) UI theme.

---

## 10. Database Integration

SecureVVerify uses two purpose-separated persistence tiers:

1. **Authoritative Vehicle Database (Supabase PostgreSQL):**
   - Managed by `SVV_Person2` via `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
   - Stores registered vehicle metadata (`registration_number`, `status`, `brand`, `fuel_type`, `state`, `rto_office`, `emission_norm`, etc.) and vehicle status change history.
   - Configured with `DATABASE_MODE=supabase` in live runtime (and `DATABASE_MODE=mock` strictly for offline unit tests).

2. **Gateway Operational Store & Cryptographic Nonces (Local SQLite WAL):**
   - `SecureVVerify/backend/gateway.db`: Stores Gateway RBAC user accounts (`Argon2id` hashes, approver slots & wallet bindings), active sessions (`jti`), masked verification audit logs (`verification_logs`), and governance events (`governance_audit_logs`). Raw vehicle plate numbers are never stored in `verification_logs`.
   - `SVV_Person3/data/nonces.db`: Stores atomic replay-prevention nonces with TTL enforcement.

---

## 11. Installation & Setup Instructions

### Prerequisites

- **Python** 3.11+ (`pip`)
- **Node.js** 18+ and **npm**
- **Git**
- **Supabase Project** (with migrations applied from `SVV_Person2/supabase/migrations/`)

### Step 1: Clone the Repository

```bash
git clone https://github.com/Supriyaaks/SecureVVerify.git
cd SecureVVerify
```

### Step 2: Install Python Dependencies

```bash
# 1. ANPR / OCR Module
pip install -r SVV_Person1/requirements.txt

# 2. Vehicle Verification Module
pip install -r SVV_Person2/requirements.txt

# 3. Privacy & Cryptography Module
pip install -r SVV_Person3/requirements.txt

# 4. Gateway Backend
pip install -r SecureVVerify/backend/requirements.txt
```

### Step 3: Install Node.js Dependencies

```bash
# Blockchain contracts & Node.js bridge
cd SVV_Person4 && npm install && cd ..

# React Frontend
cd SecureVVerify/frontend && npm install && cd ../..
```

---

## 12. Environment Variables Reference

Copy each `.env.example` template into `.env` inside its respective directory and fill in your own secrets. **Never commit real `.env` files, keys, passwords, or `.db` files to Git.**

### `SVV_Person2/.env` (Vehicle Verification Service)
```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
SUPABASE_ANON_KEY=your_public_anon_key_here
ADMIN_API_KEY=replace_with_secure_admin_token
DATABASE_MODE=supabase
```

### `SVV_Person3/.env` (Privacy & Cryptography Service)
```env
SVV_HMAC_SECRET_KEY=replace_with_64_char_hex_secret
SVV_AUDIT_AES_KEY=replace_with_64_char_hex_aes_key
SVV_NONCE_TTL_SECONDS=300
SVV_NONCE_DB_PATH=./data/nonces.db
```

### `SVV_Person4/.env` (Blockchain Bridge & Contracts)
```env
RPC_URL=http://127.0.0.1:8545
CHAIN_ID=31337
PERSON4_API_KEY=replace_with_bridge_shared_api_key
VERIFICATION_REGISTRY_ADDRESS=0x...deployed_registry_address...
MULTISIG_GOVERNANCE_ADDRESS=0x...deployed_governance_address...
DEPLOYER_PRIVATE_KEY=
APPROVER_1_PRIVATE_KEY=
APPROVER_2_PRIVATE_KEY=
APPROVER_3_PRIVATE_KEY=
```

### `SecureVVerify/backend/.env` (Gateway)
```env
GATEWAY_PORT=8003
GATEWAY_JWT_SECRET=replace_with_64_char_hex_jwt_secret
MAX_SESSION_HOURS=8
COOKIE_SECURE=false
PERSON1_URL=http://127.0.0.1:8000
PERSON2_URL=http://127.0.0.1:8001
PERSON3_URL=http://127.0.0.1:8002
PERSON4_ENABLED=true
PERSON4_BASE_URL=http://127.0.0.1:8004
PERSON4_API_KEY=must_match_svv_person4_bridge_key
PERSON2_ADMIN_API_KEY=must_match_svv_person2_admin_api_key
RTO_ADMIN_EMAIL=admin@example.gov
RTO_ADMIN_PASSWORD=replace_with_strong_admin_password
RTO_ADMIN_FULL_NAME=RTO Administrator
GATEWAY_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

---

## 13. Starting the Application & Backend Services

### Option A: Dependency-Ordered Startup (Recommended)

Start services in the following dependency order across separate terminals from the project root (`MINI/`):

```powershell
# 1. Local Hardhat Blockchain Node (Port 8545)
cd SVV_Person4
npx hardhat node

# 2. Deploy Smart Contracts (in a new terminal once Hardhat is listening)
cd SVV_Person4
npx hardhat run scripts/deploy.js --network localhost

# 3. Blockchain Bridge (Port 8004)
cd SVV_Person4
node src/server/bridgeServer.js

# 4. ANPR / OCR Service (Port 8000)
cd SVV_Person1
python -m uvicorn modules.anpr_ocr.anpr_api:app --host 127.0.0.1 --port 8000

# 5. Vehicle Verification & Registry Service (Port 8001)
cd SVV_Person2
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001

# 6. Privacy & Cryptographic Service (Port 8002)
cd SVV_Person3
python -m uvicorn svv_person3.main:app --host 127.0.0.1 --port 8002

# 7. Auth, Session & Audit Gateway (Port 8003)
cd SecureVVerify
python -m uvicorn backend.gateway.main:app --host 127.0.0.1 --port 8003

# 8. React + Vite Frontend (Port 5173)
cd SecureVVerify/frontend
npm run dev
```

### Option B: PowerShell Launcher Script

For core service orchestration (`:8000`, `:8001`, `:8002`, `:5173`), run:

```powershell
.\start_securevverify.ps1
```

To cleanly stop tracked services started by the script:

```powershell
.\start_securevverify.ps1 -Stop
```

Once running, open the application at **[http://localhost:5173/](http://localhost:5173/)**.

---

## 14. Application Screenshots

All screenshots below were captured directly from the live running SecureVVerify stack (`1440×900`):

### Public Landing & Role-Based Login Portal
| Landing Page | Login Portal |
|---|---|
| ![Home Landing](docs/screenshots/home-landing.png) | ![Login Portal](docs/screenshots/login-portal.png) |

### Verifier Dashboard, OCR Extraction & Manual Verification
| Verifier Dashboard | ANPR / OCR Verification (`KA01MJ2026`) |
|---|---|
| ![Verifier Dashboard](docs/screenshots/verifier-dashboard.png) | ![OCR Verification](docs/screenshots/ocr-verification.png) |

| Manual Verification & Cryptographic Proof (`DL 01 •••• 2205`) |
|---|
| ![Manual Verification](docs/screenshots/manual-verification.png) |

### Multisig Governance Console, RTO Admin Dashboard, Vehicle Registry & Settings
| RTO Multisig Approver Console (2-of-3 Governance) | RTO Admin Dashboard Overview (`3,702` Vehicles) |
|---|---|
| ![Governance Console](docs/screenshots/management-dashboard.png) | ![RTO Admin Dashboard](docs/screenshots/rto-admin-dashboard.png) |

| RTO Admin Vehicle Registry | Settings & Live Service Health |
|---|---|
| ![RTO Admin Registry](docs/screenshots/rto-admin-registry.png) | ![Settings](docs/screenshots/settings.png) |

---

## 15. End-to-End Demo Video

A full unedited screencast recording (`1440×900`, H.264 MP4) demonstrating the public landing page, role-based login, live YOLOv8 + EasyOCR plate upload and extraction, Supabase manual verification with cryptographic proof generation, 2-of-3 multisig governance inspection, RTO Admin registry management, cryptographic audit trail, and Settings/Service Health controls is available in the repository:

- **[Watch / Download `SecureVVerify_Demo.mp4`](docs/demo/SecureVVerify_Demo.mp4)**

---

## 16. Team Contribution Overview

SecureVVerify was built as a coordinated four-module engineering system integrated behind a central security gateway and web application:

| Module | Directory | Core Engineering Responsibilities |
|---|---|---|
| **ANPR & Optical Character Recognition** | `SVV_Person1/` | YOLOv8 license plate localization, EasyOCR extraction, image preprocessing, syntax normalization, FastAPI inference server, and CPU/accuracy benchmarking. |
| **Vehicle Verification & Database Integration** | `SVV_Person2/` | Indian registration format validation, Supabase PostgreSQL integration, 8-state classification rules, vehicle history tracking, and admin management APIs. |
| **Privacy & Cryptographic Security** | `SVV_Person3/` | Privacy-preserving `SVV-P3-P4-v1.0` contract builder, keyed HMAC-SHA-256 `bytes32` identifiers, salted SHA-256 commitments, SQLite atomic replay nonces, and AES-256-GCM audit encryption. |
| **Blockchain, Governance Bridge & Web Platform** | `SVV_Person4/` & `SecureVVerify/` | `VerificationProofRegistry.sol` & `MultisigGovernance.sol` Solidity smart contracts, authenticated Node.js Ethers.js bridge, Gateway RBAC (`VERIFIER`, `RTO_APPROVER`, `RTO_ADMIN`), and React + TypeScript UI. |

---

## 17. Future Enhancements

- Deploy smart contracts onto a public EVM testnet (Sepolia / Polygon Amoy) with MetaMask / hardware wallet signing for distributed RTO approvers.
- Integrate live regional transport authority feeds (MoRTH / VAHAN / Parivahan) alongside the authoritative Supabase registry.
- Expand ANPR preprocessing with motion-deblurring and night-vision super-resolution for low-light roadside camera streams.
- Implement continuous automated end-to-end CI pipelines covering backend integration tests, Solidity security checks, and Playwright browser tests.

---

**Repository:** [https://github.com/Supriyaaks/SecureVVerify](https://github.com/Supriyaaks/SecureVVerify)

# SecureVVerify — Setup, Testing Results & Validation Evidence

---

## 1. Prerequisites & Environment Configuration

### Software Requirements
- **Python 3.10+** (verified on Python 3.14 in workspace runtime) with FastAPI, Uvicorn, Ultralytics YOLO, EasyOCR, PyTorch (CPU or CUDA), SQLAlchemy, HTTPX, Pydantic, `supabase`, `cryptography`.
- **Node.js 18+/20+ & npm** (workspace runs Node `v25.9.0`; note Hardhat prints an unsupported-Node warning on v25 even though all 78 Hardhat tests pass).

### Environment Files (Use `.env.example` Templates — Never Commit `.env` Secrets)

Configure `.env` locally inside each module from its `.env.example` template, replacing all placeholders with generated cryptographic values and test accounts:

1. **`SVV_Person2/.env`** (from `SVV_Person2/.env.example`):
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`
   - `ADMIN_API_KEY` (must match Gateway's `PERSON2_ADMIN_API_KEY`)
   - `DATABASE_MODE` (`supabase` for live server; pytest forces `mock` via `tests/conftest.py`)
2. **`SVV_Person3/.env`** (from `SVV_Person3/.env.example`):
   - `SVV_HMAC_SECRET_KEY` (>= 32 bytes), `SVV_AUDIT_AES_KEY` (exact 256-bit / 32-byte key)
   - `SVV_NONCE_TTL_SECONDS=300`, `SVV_NONCE_DB_PATH=./data/nonces.db`
   - `PERSON2_API_URL=http://127.0.0.1:8001/api/v1/verify`
3. **`SVV_Person4/.env`** (from `SVV_Person4/.env.example`, only needed when `PERSON4_ENABLED=true`):
   - `RPC_URL=http://127.0.0.1:8545`, `CHAIN_ID=31337`
   - `VERIFICATION_REGISTRY_ADDRESS`, `MULTISIG_GOVERNANCE_ADDRESS`
   - `APPROVER_1_ADDRESS` .. `APPROVER_3_ADDRESS`
   - `PERSON4_BRIDGE_HOST=127.0.0.1`, `PERSON4_BRIDGE_PORT=8004`, `PERSON4_API_KEY=<shared-bridge-key>`
   - `PROPOSER_PRIVATE_KEY`, `EXECUTOR_PRIVATE_KEY`, `APPROVER_1_PRIVATE_KEY` .. `APPROVER_3_PRIVATE_KEY` (strictly local Hardhat test keys only)
   - `PERSON3_API_BASE_URL=http://127.0.0.1:8002`
4. **`SecureVVerify/backend/.env`** (from `SecureVVerify/.env.example` / `backend/gateway/config.py`):
   - `GATEWAY_PORT=8003`, `GATEWAY_JWT_SECRET=<64-char-hex-secret>`, `COOKIE_SECURE=false` (local HTTP)
   - `PERSON1_URL=http://127.0.0.1:8000`, `PERSON2_URL=http://127.0.0.1:8001`, `PERSON3_URL=http://127.0.0.1:8002`
   - `PERSON2_ADMIN_API_KEY=<matches-person2-admin-key>`
   - `RTO_ADMIN_EMAIL`, `RTO_ADMIN_FULL_NAME`, `RTO_ADMIN_PASSWORD_HASH` (or `RTO_ADMIN_PASSWORD`)
   - `PERSON4_ENABLED=false` (default safe off-chain mode), `PERSON4_BASE_URL=http://127.0.0.1:8004`, `PERSON4_API_KEY=<matches-person4-bridge-key>`
   - `RTO_APPROVER_{1..3}_EMAIL`, `RTO_APPROVER_{1..3}_FULL_NAME`, `RTO_APPROVER_{1..3}_WALLET_ADDRESS`, `RTO_APPROVER_{1..3}_PASSWORD_HASH`
   - `GATEWAY_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173`

> **Fail-Closed Startup:** Person 3 aborts startup if HMAC/AES keys are missing or invalid length; Person 4 Bridge aborts if `PERSON4_API_KEY` or required signer/contract config is missing when started; Gateway refuses management proxying if `PERSON2_ADMIN_API_KEY` is absent.

---

## 2. Dependency Installation & Startup Sequence

### Installation Commands

```powershell
# Person 1
cd C:\Users\WCT\Documents\MINI\SVV_Person1
pip install -r requirements.txt

# Person 2
cd C:\Users\WCT\Documents\MINI\SVV_Person2
pip install -r requirements.txt

# Person 3
cd C:\Users\WCT\Documents\MINI\SVV_Person3
pip install -r requirements.txt

# Person 4 (Contracts & Bridge)
cd C:\Users\WCT\Documents\MINI\SVV_Person4
npm install

# Gateway Backend (run from SecureVVerify root so backend.* imports resolve)
cd C:\Users\WCT\Documents\MINI\SecureVVerify
pip install -r backend\requirements.txt

# Frontend
cd C:\Users\WCT\Documents\MINI\SecureVVerify\frontend
npm install
```

### Multi-Service Startup Order

Start services in dependency order (note `start_securevverify.ps1` automates Persons 1–3 + Frontend; start Gateway, and optionally Hardhat + Person 4 Bridge, explicitly as well):

```powershell
# Terminal 1: Person 1 ANPR/OCR (8000)
cd C:\Users\WCT\Documents\MINI\SVV_Person1
python -m uvicorn modules.anpr_ocr.anpr_api:app --host 127.0.0.1 --port 8000

# Terminal 2: Person 2 Vehicle Verification (8001)
cd C:\Users\WCT\Documents\MINI\SVV_Person2
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 3: Person 3 Privacy Service (8002)
cd C:\Users\WCT\Documents\MINI\SVV_Person3
python -m uvicorn svv_person3.main:app --host 127.0.0.1 --port 8002

# Optional Terminals (only needed when PERSON4_ENABLED=true or verifying historical EVM state):
# Terminal 4: Local Hardhat EVM Node (8545) + Deploy contracts if fresh node
cd C:\Users\WCT\Documents\MINI\SVV_Person4
npx hardhat node --hostname 127.0.0.1 --port 8545
# npx hardhat run scripts/deploy.js --network localhost
# Terminal 5: Person 4 Bridge (8004)
cd C:\Users\WCT\Documents\MINI\SVV_Person4
node src/server/bridgeServer.js

# Terminal 6: SecureVVerify Gateway (8003) — MUST launch from C:\Users\WCT\Documents\MINI\SecureVVerify
cd C:\Users\WCT\Documents\MINI\SecureVVerify
python -m uvicorn backend.gateway.main:app --host 127.0.0.1 --port 8003

# Terminal 7: React Vite Frontend (http://localhost:5173)
cd C:\Users\WCT\Documents\MINI\SecureVVerify\frontend
npm run dev
```

> **Localhost Binding Caveat:** By default Vite binds to IPv6 `[::1]:5173`, so open **`http://localhost:5173/`** in the browser (`127.0.0.1:5173` refuses connection unless `--host 127.0.0.1` is passed).

---

## 3. Verified Test Suites & Evidence Summary

All results below are taken directly from [PHASE_7_FINAL_VALIDATION_REPORT.md](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs/PHASE_7_FINAL_VALIDATION_REPORT.md) and post-fix verification runs:

| Suite / Scope | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Person 3 Privacy Suite** | `cd SVV_Person3; python -m pytest -q` | **`245 passed, 0 failed`** | HMAC ID, SHA-256 commitment, SQLite WAL nonces, AES-256-GCM, exclusion rules |
| **Person 4 Hardhat Suite** | `cd SVV_Person4; npx hardhat test` | **`78 passing, 0 failed`** | Registry, Multisig 2-of-3 permutations, adversarial bypasses, Bridge HTTP + Ethers services |
| **Gateway Backend Suite** | `cd SecureVVerify; python -m pytest backend\tests -q` | **`93 passed, 0 failed`** | Auth, CSRF, immediate session revocation, RBAC, Admin proxy, Governance RBAC & 2-of-3 flows |
| **Frontend Vitest + Build** | `cd SecureVVerify\frontend; npm test; npm run build` | **`76 passed (11 files), 0 failed`**, `vite build` `0` errors (`1.22s`) | Added post-fix regression checks in `phase7_responsive_registry_fixes.test.tsx` |
| **Person 1 API + General** | `cd SVV_Person1; python -m pytest modules\anpr_ocr\tests\test_anpr_api.py modules\anpr_ocr\tests\test_general_anpr_improvements.py -q` | **`10 passed, 0 failed`** | API upload limits, artifact filtering, homoglyph disambiguation |
| **Person 1 Full + CPU Benchmark** | `cd SVV_Person1; python -m pytest modules\anpr_ocr\tests -v` | **`14 passed, 1 failed`** | `test_ocr_pipeline_benchmark.py:192` failed at `250.471s < 12.0s` under concurrent CPU contention |
| **Person 2 Unit Suite** | `cd SVV_Person2; python -m pytest tests -q` | **`61 passed, 11 failed`** (`12 passed, 2 failed` standalone on `test_verification.py`) | Pre-existing assertion drift + cascading `dependency_overrides` leak |

---

## 4. Known Limitations & Root-Cause Disclosures

1. **Person 1 CPU-Only Benchmark Timing (`250.471s` concurrent vs `5.479s` isolated):**
   - Step 3 of `test_ocr_pipeline_benchmark.py` (`motorcycle_plate_detected_crop.jpg`, `954x646`) failed `assert res_moto["processing_time"] < 12.0` at `250.471s` during concurrent Phase 7 test execution while EasyOCR ran on CPU without GPU acceleration.
   - An isolated read-only run on the exact same crop (`954x646`) finished in **`5.479s`** (correctly extracting `KA44L6865`), confirming CPU contention rather than an accuracy regression or broken threshold.
2. **Person 2 Pre-Existing Unit Test Drift (`11 / 72` failed):**
   - `tests/conftest.py` sets `DATABASE_MODE=mock` (`MockVehicleRepository` resolves cleanly). However, **3 tests** assert legacy outcomes (`"SYSTEM_ERROR"` instead of `"DATABASE_UNAVAILABLE"` in `test_classification.py:21` and `test_result_generation.py:146`; `"ERROR"` instead of `"MALFORMED"` in `test_result_generation.py:51`).
   - When `test_ocr_database_lookup_failure` fails on assertion line `146`, it skips `app.dependency_overrides = {}` cleanup, leaking its mocked `failing_repo` into `8` downstream tests in `test_verification.py` (likewise `test_verify_repository_exception` leaks into `test_verify_exact_match_only`). Live Person 2 (`:8001`) against Supabase operates normally.
3. **Ephemeral Local Blockchain & Feature-Flagged Integration:**
   - Hardhat (`31337`) runs in-memory locally (`blockNumber = 41`, `totalProposals = 9`, `totalProofs = 4` verified read-only), and `PERSON4_ENABLED` stays `false` during normal validation/demonstration so no unrequested transactions occur.
4. **Supabase Registry Latency:**
   - Cross-network Supabase REST queries from Person 2 typically complete in `~2.0s–3.9s` for `/admin/vehicles?page=1&page_size=50` (up to `~10.3s` on cold multi-count `/admin/registry/stats`). `AdminRegistryPage` handles slow upstream latency gracefully with loading feedback and Retry controls rather than silent fallbacks.

# SecureVVerify — Final Three-Limitation Correction Report

**Date:** November 27, 2026  
**Workspace:** `C:\Users\WCT\Documents\MINI`  
**Scope:** Investigation and targeted resolution/documentation of the three outstanding limitations recorded in [`PHASE_11_FINAL_ACCEPTANCE_AND_DEMO_READINESS_REPORT.md`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs/PHASE_11_FINAL_ACCEPTANCE_AND_DEMO_READINESS_REPORT.md).

---

## Executive Summary

| Limitation Addressed | Root Cause | Resolution Applied | Final Verification Result |
| :--- | :--- | :--- | :--- |
| **1. Person 2 Test Failures (`11/72` failed)** | **3** stale test assertions (`"SYSTEM_ERROR"` / `"ERROR"` instead of intentional `"DATABASE_UNAVAILABLE"` / `"MALFORMED"`) + unguarded `app.dependency_overrides` reset after assertion failure leaking `failing_repo` across `8` downstream tests in `test_verification.py`. | Backed up 4 test files to `scratch\backups\phase11_person2_tests_backup\`; added `reset_dependency_overrides` (`autouse=True`) in [`conftest.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/tests/conftest.py); wrapped override blocks in `try/finally`; updated the 3 stale test assertions in `tests/` (zero changes to `SVV_Person2/app/` or API contracts). | **`72 passed, 0 failed, 0 skipped`** (`1.48s`) |
| **2. Person 1 CPU Benchmark (`250.471s < 12.0s`)** | Concurrent CPU thread contention from running 5+ heavy suites in parallel starved EasyOCR/PyTorch CPU threads. `PlateOCR` already implements variant early-exit and fast banner rejection; no code defect or threshold relaxation needed. | Preserved all OCR accuracy, preprocessing, detection, and `< 12.0s` threshold untouched; reproduced isolated crop (`5.535s`), benchmark file (`44.76s`), and full sequential `SVV_Person1` pytest suite cleanly. | **`15 passed, 0 failed, 0 skipped`** (`62.24s`; `moto_crop`: `5.535s`) |
| **3. Person 4 Live Demo Configuration (`PERSON4_ENABLED=false`)** | Normal validation mode intentionally keeps `PERSON4_ENABLED=false`. Ephemeral local Hardhat (`chainId = 31337`, Block `10`) and aligned Bridge (`:8004`) require a documented reversible activation flow without mutating baseline config. | Inspected Phase 9 evidence, verified live Hardhat bytecode & `2`-of-`3` contract parameters (`APPROVAL_THRESHOLD = 2`, `REQUIRED_APPROVERS_COUNT = 3`), verified Bridge/Gateway readiness, and documented the reversible step-by-step live demo procedure while keeping `PERSON4_ENABLED=false`. | **Verified & Preserved** (`PERSON4_ENABLED=false` intact; Hardhat Block `10`) |

---

## Backup & Preservation Checkpoint

Before modifying any file, all targeted files in `SVV_Person2/tests/` were backed up to:
- `C:\Users\WCT\Documents\MINI\scratch\backups\phase11_person2_tests_backup\`
  - `conftest.py`
  - `test_classification.py`
  - `test_result_generation.py`
  - `test_verification.py`

Zero edits were made to `SVV_Person1`, `SVV_Person2/app/`, `SVV_Person3`, `SVV_Person4`, `SecureVVerify/backend`, `SecureVVerify/frontend`, Supabase records/schema, contracts, credentials, wallet bindings, or `.env` files.

---

## Task 1 — Person 2 (`SVV_Person2`) Test Failures

### 1. Root-Cause Breakdown of All 11 Historical Failures (`11 / 72`)

| Failing Test | Historical Error | Actual Intentional Behavior (`SVV_Person2/app/`) | Classification |
| :--- | :--- | :--- | :--- |
| `tests/test_classification.py::test_classification_mappings` (line 21) | Expected `"SYSTEM_ERROR"` for `classify("LOOKUP_ERROR")` | [`classification_service.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/app/services/classification_service.py#L14) maps `"LOOKUP_ERROR": "DATABASE_UNAVAILABLE"` (required across Person 3, Gateway, and Frontend). | Stale test assertion |
| `tests/test_result_generation.py::test_ocr_empty_registration` (line 51) | Expected `verification_status == "ERROR"` for `OCR_EXTRACTION_FAILED` | [`result_service.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/app/services/result_service.py#L28) sets `"OCR_EXTRACTION_FAILED": ("MALFORMED", ...)`. | Stale test assertion |
| `tests/test_result_generation.py::test_ocr_database_lookup_failure` (line 146) | Expected `classification == "SYSTEM_ERROR"`; line 148 `app.dependency_overrides = {}` never ran on assertion failure | [`result_service.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/app/services/result_service.py#L29) returns `classification = "DATABASE_UNAVAILABLE"`, `verification_status = "ERROR"`. Failure skipped line 148 cleanup and leaked `failing_repo` globally. | Stale assertion + Missing override teardown |
| `tests/test_verification.py::test_verify_repository_exception` (line 87) | Expected `classification == "SYSTEM_ERROR"`; unguarded `app.dependency_overrides = {}` at line 90 | Same intentional `"DATABASE_UNAVAILABLE"` classification (`verification_status == "ERROR"`). Unguarded override leaked into downstream `test_verify_exact_match_only`. | Stale assertion + Missing override teardown |
| `test_verify_active_vehicle`, `test_verify_expired_vehicle`, `test_verify_revoked_vehicle`, `test_verify_unregistered_vehicle`, `test_verify_normalization_lowercase`, `test_verify_normalization_spaces`, `test_verify_exact_match_only` (`7` tests in `test_verification.py`) | Returned `"DATABASE_UNAVAILABLE"` | Direct cascade from `test_ocr_database_lookup_failure` (and `test_verify_repository_exception`) leaving `failing_repo` active in `app.dependency_overrides`. | Cascading `dependency_overrides` isolation leak |

### 2. Minimal Targeted Fixes Applied (`SVV_Person2/tests/` Only)
- [`SVV_Person2/tests/conftest.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/tests/conftest.py#L12-L16): Added function-scoped `@pytest.fixture(autouse=True) def reset_dependency_overrides()` importing `app.main.app` inside teardown and calling `app.dependency_overrides.clear()` after every test (preserving `os.environ["DATABASE_MODE"] = "mock"` before app import).
- [`SVV_Person2/tests/test_classification.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/tests/test_classification.py#L21): Updated line 21 expectation to `"DATABASE_UNAVAILABLE"`.
- [`SVV_Person2/tests/test_result_generation.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/tests/test_result_generation.py#L51): Updated line 51 to `"MALFORMED"` and wrapped lines 141–149 `dependency_overrides` in `try ... finally: app.dependency_overrides.clear()`, asserting `classification == "DATABASE_UNAVAILABLE"` and `verification_status == "ERROR"`.
- [`SVV_Person2/tests/test_verification.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2/tests/test_verification.py#L83-L90): Wrapped `dependency_overrides` in `try ... finally: app.dependency_overrides.clear()` and updated line 87 to `"DATABASE_UNAVAILABLE"`.

### 3. Re-Execution Verification
- **Command:** `cd C:\Users\WCT\Documents\MINI\SVV_Person2; python -m pytest tests -v --tb=short`
- **Result:** **`72 passed, 0 failed, 0 skipped` in `1.48s`**.

---

## Task 2 — Person 1 (`SVV_Person1`) CPU Benchmark Investigation

### 1. Root-Cause Analysis
- Inspected [`test_ocr_pipeline_benchmark.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person1/modules/anpr_ocr/tests/test_ocr_pipeline_benchmark.py) and [`text_recognition.py`](file:///C:/Users/WCT/Documents/MINI/SVV_Person1/modules/anpr_ocr/text_recognition.py):
  - `PlateOCR.recognize()` already skips the slower 4th pass (`rectified_lowtext`) once a valid plate passes confidence in variants 1–3, early-exits on canonical high-confidence reads, and fast-rejects non-plate banners.
  - The Phase 7 failure (`250.471s < 12.0s` on `motorcycle_plate_detected_crop.jpg`, `954x646`) occurred solely when running `pytest` concurrently alongside 5 other CPU-heavy suites (PyTorch/EasyOCR CPU thread contention).
  - No source code changes, preprocessing changes, or threshold relaxations were performed.

### 2. Controlled Reproduction & Sequential Validation
1. **Isolated Diagnostic Crop (`ANPRPipeline.process_image('motorcycle_plate_detected_crop.jpg')`):**
   - `init_s`: `2.472s`
   - Result: `{'status': 'success', 'processing_time': 5.535, 'plates': [{'plate_text': 'KA44L6865', 'detection_confidence': 0.85, 'ocr_confidence': 0.81}]}` (`5.535s < 12.0s`).
2. **Isolated Benchmark File (`pytest modules\anpr_ocr\tests\test_ocr_pipeline_benchmark.py -v`):**
   - **`5 passed, 0 failed, 0 skipped` (`6` deprecation/CUDA-pinning warnings) in `44.76s`**.
3. **Complete Sequential Person 1 Suite (`pytest modules\anpr_ocr\tests -v`):**
   - **`15 passed, 0 failed, 0 skipped` (`11` EasyOCR/PyTorch warnings) in `62.24s`**.

---

## Task 3 — Person 4 Live Demonstration Configuration (`PERSON4_ENABLED`)

### 1. Current Verified State (Preserved)
- **Gateway Configuration (`SecureVVerify/backend/.env`):** `PERSON4_ENABLED=false`, `PERSON4_BASE_URL=http://127.0.0.1:8004`.
- **Gateway `/ready`:** `{"status":"ready","database":"OPERATIONAL","upstreams":{"person1_anpr":"online","person2_registry":"online","person3_privacy":"online","person4_blockchain":"disabled"},"admin_proxy_configured":true}`.
- **Person 4 Bridge `/ready` (`:8004`):** `{"status":"ready","contract_aligned":true,"chain_id":31337,"registry_address":"0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512","governance_address":"0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0","required_approvals":2}`.
- **Live Hardhat Chain State (`http://127.0.0.1:8545` verified via Ethers read-only):**
  - `chainId = 31337`, `blockNumber = 10`
  - Bytecode confirmed on both contracts (`VerificationProofRegistry`: `codeLen = 8184`, `MultisigGovernance`: `codeLen = 16950`)
  - `totalProofs = 1`, `totalProposals = 2` (from Phase 9: `0x9daa41ce...` `CONFIRMED` at Block `9`; `0xcb9fe564...` `AWAITING_APPROVALS 1/2` at Block `10`)
  - Contract governance constants & slots (`MultisigGovernance.sol`): `APPROVAL_THRESHOLD = 2`, `REQUIRED_APPROVERS_COUNT = 3`:
    - Slot 1: `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` (`approver1@rto.gov.in`)
    - Slot 2: `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` (`approver2@rto.gov.in`)
    - Slot 3: `0x90F79bf6EB2c4f870365E785982E1f101E93b906` (`approver3@rto.gov.in`)

### 2. Ephemeral Local Hardhat Disclosure
Hardhat (`npx hardhat node --hostname 127.0.0.1 --port 8545`, `chainId = 31337`) stores blockchain blocks and contract storage strictly **in memory**. If the Hardhat process stops or restarts, chain state resets to Block `0` and all deployed contracts/proposals are erased, causing Bridge `/ready` to return `503` (`contract_aligned: false`) until `scripts/deploy.js` is re-run—while historical tx/block records in `SecureVVerify/backend/gateway.db` remain in SQLite.

### 3. Documented, Reversible Procedure for Enabling Live Blockchain Demo (`PERSON4_ENABLED=true`)
> Use this procedure only when intentionally performing a live blockchain governance demo; restore Step 5 afterward.

1. **Ensure Local Blockchain & Bridge Are Running and Aligned:**
   - Start Hardhat node if not running:
     ```powershell
     cd C:\Users\WCT\Documents\MINI\SVV_Person4
     npx hardhat node --hostname 127.0.0.1 --port 8545
     ```
   - Deploy contracts only if Hardhat restarted cleanly at Block `0` (`Bridge /ready` shows `contract_aligned: false`):
     ```powershell
     cd C:\Users\WCT\Documents\MINI\SVV_Person4
     npx hardhat run scripts/deploy.js --network localhost
     ```
   - Start Person 4 Bridge (`:8004`) and confirm `GET http://127.0.0.1:8004/ready` returns `contract_aligned: true`, `chain_id: 31337`, `required_approvals: 2`:
     ```powershell
     cd C:\Users\WCT\Documents\MINI\SVV_Person4
     node src/server/bridgeServer.js
     ```
2. **Temporarily Enable Feature Flag in Gateway Config:**
   - Edit `C:\Users\WCT\Documents\MINI\SecureVVerify\backend\.env` and change `PERSON4_ENABLED=false` to `PERSON4_ENABLED=true`.
   - Restart **only** the Gateway process (`:8003`) from `C:\Users\WCT\Documents\MINI\SecureVVerify`:
     ```powershell
     cd C:\Users\WCT\Documents\MINI\SecureVVerify
     python -m uvicorn backend.gateway.main:app --host 127.0.0.1 --port 8003
     ```
   - Verify `GET http://127.0.0.1:8003/ready` now reports `"person4_blockchain": "online"`.
3. **Conduct Controlled Governance Demonstration:**
   - **Verifier:** Perform an eligible `VALID_VEHICLE` verification -> Gateway submits `PROPOSAL_PENDING` (`0/2`).
   - **RTO Approver Slot 1 (`/login/approver`):** Approve -> `AWAITING_APPROVALS` (`1/2`). Executing now is blocked (`409` on API; disabled in UI).
   - **RTO Approver Slot 2 (`/login/approver`):** Approve -> `READY_FOR_EXECUTION` (`2/2`). (`RTO_APPROVER` never sees an Execute button.)
   - **RTO Admin (`/login` -> `/admin/governance`):** Click `"Execute Approved Proposal (2-of-3 Ready)"` -> `CONFIRMED` on-chain with proof readback (`matches: true, isValid: true`).
4. **Restore Safe Baseline (`PERSON4_ENABLED=false`):**
   - Revert `PERSON4_ENABLED=true` back to `PERSON4_ENABLED=false` in `C:\Users\WCT\Documents\MINI\SecureVVerify\backend\.env`.
   - Restart Gateway (`:8003`) from `C:\Users\WCT\Documents\MINI\SecureVVerify`.
   - Confirm `GET http://127.0.0.1:8003/ready` again reports `"person4_blockchain": "disabled"`.

*(Historical live governance execution following this exact procedure is documented verbatim in [`PHASE_9_COMPLETE_WEBSITE_E2E_REPORT.md`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs/PHASE_9_COMPLETE_WEBSITE_E2E_REPORT.md) Section 5.)*

---

## Final Validation Results

### 1. All Test Suites & Frontend Build
| Component | Command | Passed | Failed | Skipped | Notes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Person 1 (`SVV_Person1`)** | `python -m pytest modules\anpr_ocr\tests -v` | **`15`** | **`0`** | **`0`** | Sequential run (`62.24s`, `11` EasyOCR/PyTorch deprecation warnings) |
| **Person 2 (`SVV_Person2`)** | `python -m pytest tests -v --tb=short` | **`72`** | **`0`** | **`0`** | `1.48s`; resolved all 11 historical failures |
| **Person 3 (`SVV_Person3`)** | `python -m pytest -q` | **`245`** | **`0`** | **`0`** | `4.04s` |
| **Person 4 (`SVV_Person4`)** | `npx hardhat test` | **`78`** | **`0`** | **`0`** | `8s`; Node v25.9.0 unsupported-version warning from Hardhat |
| **Gateway (`SecureVVerify`)** | `python -m pytest backend\tests -q` | **`93`** | **`0`** | **`0`** | `32.99s`; `13` PyTorch/FastAPI/Starlette deprecation warnings |
| **Frontend Vitest (`SecureVVerify/frontend`)** | `npm test` (`vitest run`) | **`81`** (`12` files) | **`0`** | **`0`** | First sequential batch hit 1 transient render-timing miss on `person4_governance_ui.test.tsx:426` (`80/81`); immediate clean rerun passed **`81/81` (`12/12` files) in `12.37s`** |
| **Frontend Production Build** | `npm run build` (`tsc -b && vite build`) | **Exit `0`** | — | — | `955ms`, `1979` modules transformed (`index-C3iDo9Ju.js`: `576.65 kB`, >500 kB chunk advisory) |

### 2. Live Service Health Verification
- **Person 1 (`8000`):** `/health` `200` `{"status":"ok"}`; `/ready` `200` `{"status":"ready"}`
- **Person 2 (`8001`):** `/health` `200` `{"status":"healthy","module":"Vehicle Verification"}`
- **Person 3 (`8002`):** `/health` `200`; `/ready` `200` (`person2_status: "healthy"`)
- **Gateway (`8003`):** `/health` `200`; `/ready` `200` (`database: "OPERATIONAL"`, `person1_anpr: "online"`, `person2_registry: "online"`, `person3_privacy: "online"`, **`person4_blockchain: "disabled"`**)
- **Person 4 Bridge (`8004`):** `/health` `200`; `/ready` `200` (`contract_aligned: true`, `chain_id: 31337`, `required_approvals: 2`)
- **Hardhat RPC (`8545`):** `chainId = 31337`, `blockNumber = 10`
- **Frontend (`http://localhost:5173/`):** `200 OK` (`1476` bytes HTML)

### 3. Database, Flag & Credential Preservation
- **Supabase Live Vehicle Count (`GET :8001/api/v1/management/vehicles/stats`):** `total: 3702`, `active: 2993`, `expired: 527`, `revoked: 182`, `other: 0`, `reconciled: true`, `source: "supabase"` (unmodified).
- **Gateway SQLite ([`gateway.db`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/backend/gateway.db)):** `users: 9`, `verification_logs: 33`, `governance_audit_logs: 15`, `idempotency_cache: 31`, `schema_migrations: 2`, `user_sessions: 109` (no unintended modifications; credentials and wallet bindings untouched).
- **Normal Default Flag Preserved:** `PERSON4_ENABLED=false` verified in `SecureVVerify/backend/.env` and live `Gateway /ready`.

### 4. Remaining Documented Limitations (Honest Assessment)
1. **CPU-Only OCR Sensitivity to Heavy Concurrency:** `SVV_Person1` benchmark (`< 12.0s` per crop) passes (`5.535s` isolated, `62.24s` full sequential suite) but degrades if multiple CPU-intensive PyTorch/Node test processes are launched simultaneously without GPU acceleration.
2. **Ephemeral In-Memory Hardhat EVM (`31337`) & Local Signer Keys:** Suitable for local academic demonstration only; restarts wipe on-chain EVM state until contracts are redeployed, and Bridge uses `.env` local Hardhat test keys.
3. **Vite Default IPv6 Bind (`localhost:5173`):** `127.0.0.1:5173` refuses connections unless accessed at `http://localhost:5173/`.
4. **Transient Frontend Test Timing Sensitivity:** One test (`person4_governance_ui.test.tsx:426`) showed a single transient `Confirm Approval` lookup timing miss during chained execution before passing cleanly (`81/81`) on rerun.
5. **PyTorch / FastAPI / Hardhat Toolchain Warnings:** Upstream deprecation warnings (`torch.ao.quantization`, FastAPI `on_event`, Starlette `HTTP_422_UNPROCESSABLE_ENTITY`, Hardhat Node v25.9.0 advisory) remain present cleanly without functional failure.

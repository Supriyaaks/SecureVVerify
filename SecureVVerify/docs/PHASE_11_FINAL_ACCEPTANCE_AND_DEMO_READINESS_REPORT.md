# SecureVVerify — Phase 11 Final Acceptance & Demo Readiness Report

**Date:** November 27, 2026  
**Workspace:** `C:\Users\WCT\Documents\MINI`  
**Mode:** Controlled Final Acceptance Review (`PERSON4_ENABLED=false` preserved; zero source-code, contract, credential, or database mutations; existing implementations and historical reports preserved).  
**Final Classification:** **READY WITH DOCUMENTED LIMITATIONS**

---

## 1. Project Structure Inspection

Verified all five module directories and top-level orchestration files inside `C:\Users\WCT\Documents\MINI`:

| Path | Responsibility | Verified Key Files Present | Status |
| :--- | :--- | :--- | :---: |
| [`SVV_Person1`](file:///C:/Users/WCT/Documents/MINI/SVV_Person1) | YOLOv8 plate detection + EasyOCR + HSRP normalization (`:8000`) | `modules/anpr_ocr/anpr_api.py`, `tests/`, `README.md`, `requirements.txt` | `PASS` |
| [`SVV_Person2`](file:///C:/Users/WCT/Documents/MINI/SVV_Person2) | FastAPI authoritative vehicle verification + Supabase/Mock repo (`:8001`) | `app/main.py`, `app/core/config.py`, `tests/`, `.env.example`, `pytest.ini`, `README.md` | `PASS` |
| [`SVV_Person3`](file:///C:/Users/WCT/Documents/MINI/SVV_Person3) | HMAC-SHA-256 IDs, salted SHA-256 commitments, SQLite WAL nonces, AES-256-GCM audit encryption (`:8002`) | `svv_person3/main.py`, `data/nonces.db`, `tests/`, `.env.example`, `pytest.ini`, `README.md` | `PASS` |
| [`SVV_Person4`](file:///C:/Users/WCT/Documents/MINI/SVV_Person4) | Solidity contracts (`VerificationProofRegistry`, `MultisigGovernance`), deploy scripts & Node bridge (`:8004` / Hardhat `:8545`) | `contracts/`, `scripts/deploy.js`, `src/server/bridgeServer.js`, `deployments/`, `test/`, `.env.example`, `README.md` | `PASS` |
| [`SecureVVerify`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify) | Auth/Session/RBAC/Governance Gateway (`:8003`), `gateway.db`, React/Vite Frontend (`:5173`), docs | `backend/gateway/`, `backend/tests/`, `frontend/src/`, `docs/`, `.env.example`, `README.md` | `PASS` |
| [`start_securevverify.ps1`](file:///C:/Users/WCT/Documents/MINI/start_securevverify.ps1) | PowerShell launcher automating core services `8000`, `8001`, `8002`, `8003`, `5173` + `-Stop` cleanup | Verified lines 1–447 | `PASS` |

Verified historical and architecture documentation files inside [`SecureVVerify\docs`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs):
- `01_OVERVIEW_AND_ARCHITECTURE.md` through `06_DEMO_RUNBOOK_AND_VIVA_GUIDE.md`
- `PHASE_7_FINAL_VALIDATION_REPORT.md`
- `PHASE_9_COMPLETE_WEBSITE_E2E_REPORT.md`
- `PHASE_10_FRONTEND_CORRECTIONS_REPORT.md`
- `SecureVVerify_Final_Demonstration_and_Judge_QA_Report.pdf`
- Root docs: `README.md`, `DEMO_RUNBOOK.md`, `JUDGE_QA.md`, `PRESENTATION_GUIDE.md`

Verified architectural isolation in frontend (`SecureVVerify/frontend/src/utils`, `services`, `config`): **zero** direct Supabase client imports or keys; all API traffic flows exclusively through the Gateway (`/api/v1/gateway/*`).

---

## 2. Preservation and Backup Status

- **Preservation Guarantee:** All existing modules (`SVV_Person1`–`4`), `SecureVVerify/backend`, `gateway.db`, `nonces.db`, Supabase schema/records, `.env` configurations, credentials, wallet bindings, and historical reports (`Phase 7`, `Phase 9`, `Phase 10`) remain untouched.
- **Git Checkpoint Inspection:**
  - `SVV_Person1`, `SVV_Person2`, `SVV_Person3`: Not Git repositories (no `.git` directory).
  - `SVV_Person4`: `.git` initialized with untracked/working project files and no commits yet.
  - `SecureVVerify`: `.git` initialized (`d949c1b`, `8e93e21`, `c53c57f`) with pre-existing modified (`M`) and untracked (`??`) Phase 1–10 files in the working tree.
  - **Limitation Observed:** Because working-tree changes span active multi-phase deliverables and three upstream modules (`SVV_Person1`–`3`) lack `.git` tracking, creating a synthetic Git commit or stash checkpoint automatically was avoided to guarantee zero risk of altering or losing existing uncommitted work.

---

## 3. Service Health Acceptance

Inspected live without restarting services, altering `.env`, or enabling `PERSON4_ENABLED`:

| Service | Port | Endpoint(s) Checked | Live Response | Classification |
| :--- | :---: | :--- | :--- | :---: |
| **Person 1 (ANPR/OCR)** | `8000` | `GET /health`, `GET /ready` | `200` `{"status":"ok"}`<br/>`200` `{"status":"ready"}` | **Healthy** |
| **Person 2 (Vehicle Verification)** | `8001` | `GET /health`<br/>*(Note: `GET /ready` unsupported -> `404 Not Found`)* | `200` `{"status":"healthy","module":"Vehicle Verification"}` | **Healthy** |
| **Person 3 (Privacy & Cryptography)** | `8002` | `GET /health`, `GET /ready` | `200` `{"status":"healthy","module":"Person 3: Privacy & Cryptographic Security"}`<br/>`200` `{"status":"ready","person2_status":"healthy"}` | **Healthy** |
| **SecureVVerify Gateway** | `8003` | `GET /health`, `GET /ready` | `200` `{"status":"healthy","module":"Auth, Session & Audit Gateway"}`<br/>`200` `{"status":"ready","database":"OPERATIONAL","upstreams":{"person1_anpr":"online","person2_registry":"online","person3_privacy":"online","person4_blockchain":"disabled"},"admin_proxy_configured":true}` | **Healthy** *(Person 4 upstream intentionally Disabled by Configuration)* |
| **Person 4 Blockchain Bridge** | `8004` | `GET /health`, `GET /ready` | `200` `{"status":"healthy","module":"Person 4 Blockchain Bridge"}`<br/>`200` `{"status":"ready","contract_aligned":true,"chain_id":31337,"required_approvals":2}` | **Healthy** *(Standalone; Gateway forwarding disabled via `PERSON4_ENABLED=false`)* |
| **Local Hardhat Node** | `8545` | `POST` JSON-RPC `eth_chainId`, `eth_blockNumber` | `eth_chainId = 0x7a69` (`31337`), `eth_blockNumber = 0xa` (`10`) | **Healthy** |
| **React/Vite Frontend** | `5173` | `GET http://localhost:5173/` | `200 OK` (`HTML bytes=1476`) *(Note: default IPv6 `[::1]` bind; `127.0.0.1:5173` refuses connection)* | **Healthy** |

---

## 4. Complete Workflow Acceptance

| Workflow | Acceptance Evidence (Live Read-Only / Phase 11 vs Historical Phase 9) | Classification |
| :--- | :--- | :---: |
| **A. OCR Verification** | **Live Phase 11 (`:8000` stateless + UI):** `sample_plate.png` -> `HTTP 200` extracting `KA03AB1234` (`det: 0.590`, `ocr: 0.92`, `1.493s`); non-image `bad.txt` rejected `HTTP 400 {"detail":"Unsupported file type"}`; `/verifier/ocr` renders dropzone & `Port 8000` ready indicator.<br/>**Historical Phase 9 Full Pipeline:** `clear_DL01HH18.png` -> `VALID_VEHICLE / VALID`, HMAC + SHA-256 + nonce -> `PROPOSAL_PENDING`; `blank_test.png` -> `no_plate_detected` -> `OCR_EXTRACTION_FAILED` (`hmac/commitment/nonce = null`, zero proposal). | **PASS** *(live `:8000` + UI)* / **Historical E2E PASS** *(full OCR->DB->Crypto)* |
| **B. Manual Vehicle Verification** | **Live Phase 11 (`:8001` read-only + UI):** Direct `:8001/api/v1/verify/verify` on `DL01E38` (`VALID` / `VALID_VEHICLE`), `KA45RD1849` (`INVALID` / `INVALID_REGISTRATION`), `PB22XS9653` (`INVALID` / `REVOKED_REGISTRATION`), `KA01AB9999` (`NOT_FOUND` / `UNREGISTERED_VEHICLE`), `INVALID123` (`MALFORMED` / `INVALID_STRUCTURE`); `/verifier/manual` renders input & syntax validation cleanly.<br/>**Historical Phase 9 Full Pipeline:** All 5 outcomes confirmed end-to-end through Gateway UI & audit logs. | **PASS** |
| **C. Database Integration (Supabase & Gateway)** | **Live Phase 11 (`/admin` & `/admin/registry` via Gateway):** Live Supabase registry totals `3,702` (`2,993 ACTIVE`, `527 EXPIRED`, `182 REVOKED`) and `50` real vehicle rows populated on `/admin/registry` (`DL01AJ0`, etc.); Gateway `gateway.db` holds `33` verification logs; zero Supabase client imports/URLs exist in `SecureVVerify/frontend`. | **PASS** |
| **D. Privacy & Cryptography** | **Live Phase 11 (`/admin/audit`, `/verifier/history`, Person 3 suite/DB):** `33` masked audit records rendered with HMAC IDs & SHA-256 commitments; `nonces.db` maintains `77` consumed/session nonces; cryptographic keys are never exposed in responses or UI; UI/docs clearly state commitments are integrity/replay hashes rather than ZKPs (`AdminAuditViewerPage.tsx:70`).<br/>**Historical Phase 7 / Phase 9:** Person 3 suite `245/245 passed` (`HMAC-SHA-256`, salted `SHA-256`, atomic SQLite WAL nonces, `AES-256-GCM`); live replay protection (`consumed=1`) verified. | **PASS** |
| **E. Blockchain Governance (2-of-3 Multisig)** | **Current Runtime Flag (`PERSON4_ENABLED=false`):** Gateway `/ready` reports `"person4_blockchain": "disabled"`; `/approver` and `/admin/governance` display disabled-mode banners cleanly and block new on-chain submissions/approvals/executions.<br/>**Historical Phase 9 Live Evidence (Hardhat Block `10` still preserves state):** When `PERSON4_ENABLED=true`, valid `DL 01 •••• HH18` OCR created proposal `0x9daa41ce...` (Block `5`), Slot 1 approved (Block `7`), Slot 2 approved (Block `8`), `RTO_ADMIN` executed (Block `9`), and `VerificationProofRegistry.checkCommitment(...)` returned `matches: true, isValid: true, revoked: false`; all 3 slots (`0x7099...`, `0x3C44...`, `0x90F7...`), 2-of-3 quorum, duplicate-approval `409`, and role RBAC `403` passed. | **DISABLED BY CONFIGURATION** *(live runtime)* / **Historical E2E PASS** *(Phase 9)* |

---

## 5. Role-Based Website Acceptance (Live Browser `1440x900` & `375x812`)

Executed via live browser validation (`76553821-1ea0-4be8-8723-bee67ba5b722`; `BROWSER_HOST_FACTS`: `visited_origins: http://localhost:5173`, `blocked_origins: none`, `latest_screenshot: .../final_step_32.png`) with **0 console errors** and **0 unexpected non-200 HTTP responses** (aside from expected logged-out `401` on `/auth/me`):

| Role | Routes Verified | RBAC & Privacy Checks | Desktop (`1440x900`) & Mobile (`375x812`) | Result |
| :--- | :--- | :--- | :--- | :---: |
| **Public** | `/`, `/login`, `/login/verifier`, `/login/admin`, `/login/approver`, `/register` | Landing nav anchors (`/#features`, `/#how-it-works`, `/#security`, `/#about`, `/#contact`); native empty-form HTML5 validation | `1440px`; `369.33px` on `/`, `375.33px` subpixel width on standalone auth forms (zero scrolling overflow) | **PASS** |
| **VERIFIER** (`browser.verifier.e2e@securevverify.local`) | `/verifier`, `/verifier/ocr`, `/verifier/manual`, `/verifier/history`, `/verifier/settings` | History rows all masked (`DL •••• 38`, `KA 01 •••• 9999`, `PB 22 •••• 9653`, `KA 45 •••• 1849`, `DL 01 •••• HH18`, etc.); `/admin/governance` & `/approver` -> `/unauthorized`; Light/Dark toggle verified; clean logout | `1440x900` (`1434–1440px`); `375x812` (`369.33px <= 375px`) | **PASS** |
| **RTO_APPROVER** (`approver1@rto.gov.in`) | `/approver`, `/approver/history`, `/approver/settings` | `Slot #1` (`0x7099...dc79C8`) server-bound; `PERSON4_ENABLED=false` banner shown; `0` Execute buttons rendered; `/admin/registry` & `/verifier` -> `/unauthorized`; clean logout | `1440x900` (`1434–1440px`, desktop table `4` rows); `375x812` (`369.33px <= 375px`, responsive mobile cards, `tableVisible: false`) | **PASS** |
| **RTO_ADMIN** (`admin@rto.gov.in`) | `/admin`, `/admin/registry`, `/admin/verifications/overview`, `/admin/verifications`, `/admin/analytics`, `/admin/audit`, `/admin/governance`, `/admin/users`, `/admin/settings` | Live Supabase `3,702` + `50` table rows; `33` masked verifications & audit logs; `9` users without secret exposure; `/approver` & `/verifier` -> `/unauthorized`; mobile sidebar open/close drawer verified; clean logout -> `/admin` redirects to `/login` | `1440x900` (`1434–1440px`); `375x812` (`369.33px <= 375px`, drawer open/closed verified) | **PASS** |

---

## 6. Phase 10 Correction Regression Results

1. **Verifier History Privacy (`/verifier/history`):** **PASS** — Live browser inspection verified all rendered Gateway rows show masked identifiers with zero raw plates (`0` raw strings); legacy unmasked `localStorage` entry masking (`KA01AB9999`, `INVALID123`) verified via Vitest `phase10_frontend_corrections.test.tsx` Test A (browser sandbox disallows `localStorage`/`page.evaluate` injection).
2. **Approver Execution Button Removed (`/approver`):** **PASS** — Live browser inspection confirmed `0` Execute buttons on `/approver`; Vitest Test B & `person4_governance_ui.test.tsx` confirmed `Execute Approved Proposal` remains absent for `RTO_APPROVER` even at `2/2 READY_FOR_EXECUTION` (`PERSON4_ENABLED=true`) and remains available to `RTO_ADMIN` on `/admin/governance`.
3. **Responsive Approval History (`/approver/history`):** **PASS** — Verified at `1440x900` (4-row desktop table `1440px`) and `375x812` (`369.33px <= 375px`, stacked `.md:hidden` cards, zero horizontal overflow, all 6 columns/fields accessible).
4. **Admin Audit Subtitle (`/admin/audit`):** **PASS** — Exact text rendered: `"Privacy-preserving audit evidence generated by Person 3 alongside current verification and blockchain settlement status. Cryptographic keys are never exposed."`; outdated `"remains PENDING until Person 4 integration"` text absent.

---

## 7. Frontend Tests & Production Build Results (Fresh Phase 11 Run)

- **Test Command:** `cd C:\Users\WCT\Documents\MINI\SecureVVerify\frontend; npm test` (`vitest run`)
  - **Result:** **12 test files passed (12/12), 81 tests passed (81/81), 0 failed, 0 skipped** (`8.80s` runtime; React `act(...)` stderr warnings only).
  - **Comparison vs Phase 10 Baseline (`12 files, 81 passed`):** **Identical (`PASS`, zero regressions).**
- **Build Command:** `cd C:\Users\WCT\Documents\MINI\SecureVVerify\frontend; npm run build` (`tsc -b && vite build`)
  - **Result:** **Exited `0`** in `756ms`, `1979 modules transformed`:
    - `dist/index.html`: `1.30 kB` (gzip `0.71 kB`)
    - `dist/assets/index-C8A2DM8k.css`: `104.87 kB` (gzip `17.05 kB`)
    - `dist/assets/index-C3iDo9Ju.js`: `576.65 kB` (gzip `143.88 kB`)
    - *Advisory Warning:* Vite chunk >500 kB code-splitting notice (`index-C3iDo9Ju.js`).

---

## 8. Existing Backend Test Evidence (Historical Baseline from Phase 7)

Not re-executed in Phase 11 (reported verbatim from [`PHASE_7_FINAL_VALIDATION_REPORT.md`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs/PHASE_7_FINAL_VALIDATION_REPORT.md), with no backend source changes since Phase 7):

| Module | Command Recorded | Latest Recorded Counts | Classification |
| :--- | :--- | :--- | :---: |
| **Person 3 (Privacy)** | `cd SVV_Person3; python -m pytest -q` | `245 passed, 0 failed, 0 skipped` (`3.74s`) | **PASS** *(Historical)* |
| **Person 4 (Hardhat/Bridge)** | `cd SVV_Person4; npx hardhat test` | `78 passing, 0 failed, 0 skipped` (`5s`; Node v25.9.0 warning) | **PASS** *(Historical)* |
| **Gateway Backend** | `cd SecureVVerify; python -m pytest backend\tests -q` | `93 passed, 0 failed, 0 skipped` (`13` warnings, `31.57s`) | **PASS** *(Historical)* |
| **Person 1 (API & General)** | `python -m pytest modules\anpr_ocr\tests\test_anpr_api.py modules\anpr_ocr\tests\test_general_anpr_improvements.py -q` | `10 passed, 0 failed, 0 skipped` (`15.82s`) | **PASS** *(Historical)* |
| **Person 1 (Full Incl. CPU Benchmark)** | `python -m pytest modules\anpr_ocr\tests -v` | `14 passed, 1 failed, 0 skipped` (`test_ocr_pipeline_benchmark.py:192`: `250.471s < 12.0s` on CPU contention; isolated crop check ran in `5.479s`) | **FAIL** *(Historical CPU benchmark timing)* |
| **Person 2 (Vehicle Verification)** | `cd SVV_Person2; python -m pytest tests -q` | `61 passed, 11 failed, 0 skipped` (`2.56s`; pre-existing status string drift `DATABASE_UNAVAILABLE` / `MALFORMED` vs legacy `SYSTEM_ERROR` / `ERROR` + uncleaned `dependency_overrides` leak in `test_verification.py`) | **FAIL** *(Pre-existing unit test drift; live `:8001` service operational)* |

---

## 9. Database & System Preservation Results

Verified immediately after Phase 11 live browser acceptance:

| Store / Component | Observed Post-Phase-11 State | Status |
| :--- | :--- | :---: |
| **`PERSON4_ENABLED` Flag** | `false` (`Gateway /ready`: `"person4_blockchain": "disabled"`) | **PASS** |
| **Gateway SQLite ([`gateway.db`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/backend/gateway.db))** | `users: 9`, `verification_logs: 33`, `governance_audit_logs: 15`, `idempotency_cache: 31`, `schema_migrations: 2`, `user_sessions: 109` *(zero new verifications, users, or audit events)* | **PASS** |
| **Person 3 Nonce Store (`nonces.db`)** | `session_nonces: 77` *(unchanged)* | **PASS** |
| **Supabase Registry (`vehicles`)** | `3,702` total (`2,993 ACTIVE`, `527 EXPIRED`, `182 REVOKED`) *(read-only access, unmodified)* | **PASS** |
| **Hardhat Chain (`:8545`)** | `chainId = 31337`, `blockNumber = 10` *(zero new transactions)* | **PASS** |

---

## 10. Blockchain Status & Limitations

- **Current Runtime Mode:** **DISABLED BY CONFIGURATION** (`PERSON4_ENABLED=false` in Gateway). Hardhat (`:8545`, Block `10`) and Person 4 Bridge (`:8004`, aligned with Registry `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512` and Governance `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0`) remain online and ready, while Gateway suppresses automatic proposal submission and transaction execution safely.
- **Architectural & Environment Limitations:**
  1. **Ephemeral Local Blockchain:** Hardhat `:8545` holds state strictly in process memory (`chainId = 31337`). Restarting the Hardhat process resets block height to `0` and erases in-memory proofs until `scripts/deploy.js --network localhost` is re-run, whereas `gateway.db` persists historical transaction references (`Block #41` from pre-Phase-9 chain and `Block #9/#10` from Phase 9).
  2. **Key Custody Scope:** Academic prototype uses `.env`-configured local Hardhat keys on the Bridge server (`bridgeServer.js`) rather than hardware wallet / KMS custody or public testnet/mainnet deployment.
  3. **Non-ZKP Disclosure:** Salted `SHA-256` commitments provide preimage binding, tamper evidence, and nonce replay prevention—not zero-knowledge succinctness (zk-SNARK/zk-STARK).

---

## 11. Documentation Review

Reviewed all docs across `SecureVVerify/docs/`, root `.md` guides, and `start_securevverify.ps1`:
- **Consistent & Accurate Coverage:** Architecture diagrams, cryptographic disclosure (`SHA-256` commitments vs ZKPs), API/service port map (`8000`–`8004`, `8545`, `5173`), Supabase dataset schema, Gateway RBAC boundaries, and startup commands are thoroughly and truthfully documented across `01`–`06` and `PHASE_7` / `PHASE_9` / `PHASE_10` reports.
- **Minor Historical Staleness Noted (Preserved Without Rewrite per Phase 11 Rules):**
  1. [`05_SETUP_TESTING_AND_VALIDATION.md`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs/05_SETUP_TESTING_AND_VALIDATION.md#L121) lists the Phase 8 frontend baseline (`76 passed (11 files)`) instead of the Phase 10/11 count (`81 passed (12 files)`).
  2. [`06_DEMO_RUNBOOK_AND_VIVA_GUIDE.md`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs/06_DEMO_RUNBOOK_AND_VIVA_GUIDE.md#L49) cites preserved pre-reset `Block #41` / `0x9618b90c...` as the active on-chain proof; following the Phase 9 Hardhat host restart and authorized redeployment, live Hardhat (Block `10`) holds `0x9daa41ce...` (`CONFIRMED`, `Block #9`) and `0xcb9fe564...` (`1/2`, `Block #10`), while `Block #41` remains preserved in `gateway.db`.
  3. [`start_securevverify.ps1`](file:///C:/Users/WCT/Documents/MINI/start_securevverify.ps1#L281) prints banner `"Reliable 4-Service Startup"` even though it launches **5** services (`Person 1`, `Person 2`, `Person 3`, `Gateway`, and `Frontend Vite`).

---

## 12. Remaining Defects & Limitations

1. **Person 2 Pre-Existing Unit Tests (`11/72` failed):** Existing assertion drift in `tests/test_classification.py`, `test_result_generation.py`, and `test_verification.py`; live `:8001` service against Supabase operates normally.
2. **Person 1 CPU OCR Benchmark Timing (`1/15` failed):** Timing assertion `< 12.0s` failed (`250.471s`) under concurrent CPU test load without GPU; isolated run verified extraction of `KA44L6865` in `5.479s`, and Phase 11 live extraction on `sample_plate.png` completed in `1.493s`.
3. **Person 4 Integration Currently Paused (`PERSON4_ENABLED=false`):** Intentional safe default configuration; live on-chain submission/approvals/execution require switching `PERSON4_ENABLED=true` in `SecureVVerify/backend/.env` and restarting Gateway (`:8003`).
4. **Frontend Chunk Size Advisory & Test Warnings:** `vite build` prints a `> 500 kB` chunk warning (`index-C3iDo9Ju.js`: `576.65 kB`); Vitest emits React `act(...)` console warnings from `AppProvider` async effects without test failures.
5. **Vite `localhost` Only Bind & Mobile Subpixel Width:** Vite binds `[::1]:5173` by default (use `http://localhost:5173/`, not `http://127.0.0.1:5173/`); standalone auth forms report `375.33px` subpixel container width at `375x812` without horizontal scrolling.

---

## 13. Demo Startup Instructions

### Quick Core Startup (5 Services — Standard Mode with `PERSON4_ENABLED=false`)
```powershell
cd C:\Users\WCT\Documents\MINI
.\start_securevverify.ps1
```
*(Automates Person 1 `:8000`, Person 2 `:8001`, Person 3 `:8002`, Gateway `:8003`, and Vite Frontend `http://localhost:5173/`.)*

### Explicit Terminal Commands (Including Optional Local Blockchain Services)
```powershell
# Terminal 1 — Person 1 ANPR/OCR (:8000)
cd C:\Users\WCT\Documents\MINI\SVV_Person1
python -m uvicorn modules.anpr_ocr.anpr_api:app --host 127.0.0.1 --port 8000

# Terminal 2 — Person 2 Vehicle Verification (:8001)
cd C:\Users\WCT\Documents\MINI\SVV_Person2
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 3 — Person 3 Privacy & Cryptography (:8002)
cd C:\Users\WCT\Documents\MINI\SVV_Person3
python -m uvicorn svv_person3.main:app --host 127.0.0.1 --port 8002

# Terminal 4 (Optional for Hardhat / Bridge) — Hardhat Local RPC (:8545)
cd C:\Users\WCT\Documents\MINI\SVV_Person4
npx hardhat node --hostname 127.0.0.1 --port 8545

# Terminal 5 (Optional if contracts need fresh deployment on a restarted node)
cd C:\Users\WCT\Documents\MINI\SVV_Person4
npx hardhat run scripts/deploy.js --network localhost

# Terminal 6 (Optional for Bridge :8004)
cd C:\Users\WCT\Documents\MINI\SVV_Person4
node src/server/bridgeServer.js

# Terminal 7 — SecureVVerify Gateway (:8003) [MUST run from SecureVVerify root]
cd C:\Users\WCT\Documents\MINI\SecureVVerify
python -m uvicorn backend.gateway.main:app --host 127.0.0.1 --port 8003

# Terminal 8 — Vite Frontend (http://localhost:5173)
cd C:\Users\WCT\Documents\MINI\SecureVVerify\frontend
npm run dev
```

### Health Check Verification
- **Frontend UI:** `http://localhost:5173/` (`200 OK`)
- **Gateway Readiness:** `http://127.0.0.1:8003/ready` (`database: "OPERATIONAL"`, `person1_anpr: "online"`, `person2_registry: "online"`, `person3_privacy: "online"`, `person4_blockchain: "disabled"` or `"online"`)
- **Module Health:** `:8000/ready`, `:8001/health`, `:8002/ready`, `:8004/ready`, Hardhat JSON-RPC `:8545`

---

## 14. Complete Demonstration Sequence

> Note: Keep passwords and `.env` secrets private during screen sharing; authenticate using accounts configured in your local `SecureVVerify/backend/.env`.

### A. Startup & Landing Readiness
1. Open **`http://localhost:5173/`** in a browser to show the landing page (`Features`, `How It Works`, `Security`, Light/Dark theme support).
2. Confirm `/ready` on Gateway shows all upstream services operational (`person4_blockchain: "disabled"` in default off-chain preservation mode).

### B. Verifier Demonstration (`/login` -> `/verifier/*`)
1. **Login:** Go to **`/login`**, select the **Verifier** tab, and sign in. Confirm redirect to **`/verifier`**.
2. **OCR Upload Verification (`/verifier/ocr`):**
   - Upload `C:\Users\WCT\Documents\MINI\SecureVVerify\sample_plate.png` (or another PNG/JPG vehicle plate fixture `<= 10 MB`).
   - Show Person 1 ANPR/OCR plate extraction + confidence score (`KA03AB1234` on `sample_plate.png`), followed by Person 3 privacy processing and Person 2 Supabase registry lookup.
3. **Manual Verification & Outcomes (`/verifier/manual`):**
   - Enter real registry samples and observe distinct backend classifications:
     - Active plate (e.g., `DL01E38`) -> `VALID_VEHICLE` (`VALID`)
     - Expired plate (`KA45RD1849`) -> `INVALID_REGISTRATION` (`INVALID`)
     - Revoked plate (`PB22XS9653`) -> `REVOKED_REGISTRATION` (`INVALID`)
     - Missing syntactically valid plate (`KA01AB9999`) -> `UNREGISTERED_VEHICLE` (`NOT_FOUND`)
     - Invalid syntax (`INVALID123`) -> `INVALID_STRUCTURE` (`MALFORMED`)
4. **Verification History (`/verifier/history`):**
   - Point out that every identifier (both local browser-session and Gateway history) is strictly masked (`DL •••• 38`, `KA 01 •••• 9999`), search filters match masked plates/IDs, and `Inspect` reveals privacy metadata without raw plate leakage.

### C. Privacy & Cryptographic Proof Explanation
1. **Salted `SHA-256` Commitment:** Highlight in the result/inspect view and `/admin/audit` that the 64-hex digest binds the session verification evidence + nonce for tamper detection and on-chain verification (explicitly clarify it is a cryptographic hash commitment, **not** a zero-knowledge proof).
2. **`HMAC-SHA-256` Pseudonym:** Deterministic domain-separated pseudonym allowing consistent pseudonym linkage without storing raw plate strings in audit summaries.
3. **Nonce Freshness & Replay Prevention:** Single-use 128-bit SQLite WAL nonces in `SVV_Person3/data/nonces.db` prevent replay attacks; `AES-256-GCM` encrypts confidential audit payloads.

### D. RTO Governance Demonstration (`/approver` & Phase 9 Evidence)
1. Clarify live mode (`PERSON4_ENABLED=false`): existing proposals and audit history remain viewable cleanly in read-only mode, while new on-chain submissions/approvals are paused.
2. Explain the **2-of-3 Multisig Architecture**: three dedicated `RTO_APPROVER` accounts bound server-side to Slots 1–3 (`0x7099...`, `0x3C44...`, `0x90F7...`); `RTO_APPROVER` accounts inspect proposals (`/approver`) and approve strictly via their own slot (never seeing Execute); `RTO_ADMIN` executes (`/admin/governance`) once `2/2` distinct approvals are recorded.
3. Walk evaluators through the **verified Phase 9 blockchain evidence** ([`PHASE_9_COMPLETE_WEBSITE_E2E_REPORT.md`](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/docs/PHASE_9_COMPLETE_WEBSITE_E2E_REPORT.md)): OCR proposal `0x9daa41ce...` created in Block `5`, Slot 1 approved in Block `7`, Slot 2 approved in Block `8`, `RTO_ADMIN` executed in Block `9` (`CONFIRMED`), and on-chain `checkCommitment(...)` returning `matches: true, isValid: true`.

### E. RTO Admin Oversight Demonstration (`/login` -> `/admin/*`)
1. Log out cleanly from Verifier/Approver, sign in on the **RTO Admin** tab at **`/login`**.
2. **`/admin`:** Highlight separated real Supabase registry count (`3,702`) vs live Gateway verification counts (`33`).
3. **`/admin/registry`:** Show real paginated vehicle records from Supabase (`DL01AJ0`, etc.).
4. **`/admin/analytics` & `/admin/audit`:** Demonstrate classification analytics, neutral audit explanation, and masked audit rows.
5. **`/admin/governance` & `/admin/users`:** Show the 3 fixed Approver Slots, governance pipeline/audit log, and role/user management table (9 accounts, zero private keys exposed).
6. Click **Logout** cleanly at the end of the demo.

---

## 15. Shutdown & Recovery Instructions

### Safe Shutdown
- If started via `start_securevverify.ps1`:
  ```powershell
  cd C:\Users\WCT\Documents\MINI
  .\start_securevverify.ps1 -Stop
  ```
  *(Terminates only PIDs recorded in `logs/pids.json` after verifying process StartTime to prevent killing unrelated processes.)*
- If started in individual terminals (or daemons): press `Ctrl+C` cleanly in each running service window (Frontend -> Gateway -> Person 4 Bridge -> Hardhat -> Person 3 -> Person 2 -> Person 1). Do **not** delete `gateway.db` or `SVV_Person3/data/nonces.db`.

### Recovery When a Service Fails Without Destroying Data
1. **Single Python FastAPI service (`8000`–`8003`) exits or stalls:** Inspect `logs\*.err.log`, restart only that service from its documented working directory (note Gateway `:8003` **must** start from `C:\Users\WCT\Documents\MINI\SecureVVerify`). Wait for `/ready` `200`.
2. **Hardhat node (`8545`) restarts cleanly:** Because Hardhat is in-memory, contracts are wiped on node exit and Person 4 Bridge `/ready` reports `503` (`contract_aligned: false`). Run `npx hardhat run scripts/deploy.js --network localhost` in `SVV_Person4` and restart `node src/server/bridgeServer.js` (`:8004`) if testing with `PERSON4_ENABLED=true`.
3. **Frontend shows `127.0.0.1:5173` connection refused:** Open **`http://localhost:5173/`** (Vite's IPv6 default binding).
4. **Slow `/admin/registry` load:** Click the UI **Retry** button or verify internet/Supabase connectivity from `SVV_Person2` (`8001`); never switch `.env` `DATABASE_MODE` away from `supabase` during live registry demos.

---

## 16. Final Readiness Assessment

### Classification: **READY WITH DOCUMENTED LIMITATIONS**

**Reasoning:**
- All core website workflows—ANPR/OCR extraction, manual Supabase registry verification across `VALID` / `INVALID` / `REVOKED` / `NOT_FOUND` / `MALFORMED`, cryptographic commitment & nonce protection, Verifier privacy masking, strict three-role RBAC (`VERIFIER`, `RTO_APPROVER`, `RTO_ADMIN`), desktop & mobile (`375x812`) responsiveness, Light/Dark themes, and zero console/HTTP errors—are **verified PASS** end-to-end.
- All four Phase 10 frontend defects remain fixed with **12/12 Vitest files (81/81 tests)** and **`vite build` (`0` errors)** passing cleanly in Phase 11, and all **7 services** + databases (`gateway.db`, `nonces.db`, Supabase `3,702` rows, Hardhat Block `10`) are healthy and preserved.
- Classified as **READY WITH DOCUMENTED LIMITATIONS** (rather than unconditional production readiness) transparently because:
  1. `PERSON4_ENABLED` is intentionally **`false`** during default demo/validation mode (2-of-3 live on-chain governance execution was proven in Phase 9 and requires toggling `.env` + ephemeral local Hardhat `31337` / Bridge when demonstrating live chain writes);
  2. Two documented non-blocking historical backend test limitations remain untouched under preservation rules (`SVV_Person2` `11/72` pre-existing unit test drift; `SVV_Person1` `1/15` CPU-contention timing benchmark); and
  3. Academic prototype constraints apply (local ephemeral Hardhat EVM, `.env` test signer custody, and Vite `localhost` IPv6 bind).

# SecureVVerify — Phase 9 Complete Website End-to-End Test Report

**Date:** 2026-11-27  
**Workspace:** `C:\Users\WCT\Documents\MINI`  
**Environment Scope:** Integrated website end-to-end execution (`http://localhost:5173`) against Gateway (`:8003`), Person 1 (`:8000`), Person 2 (`:8001` / Supabase), Person 3 (`:8002`), Person 4 Bridge (`:8004`), and **local ephemeral Hardhat EVM** (`:8545`, `chainId = 31337`) — **not production blockchain deployment**.  
**Final Flag State:** `PERSON4_ENABLED=false` restored and verified after testing.

---

## 1. Executive Summary & Ephemeral-Chain Context

Phase 9 tested the end-to-end SecureVVerify website with `PERSON4_ENABLED=true`, including live OCR upload (`clear_DL01HH18.png`), OCR failure (`blank_test.png`), manual active/expired/revoked/unregistered/malformed queries, automatic Person 4 proposal creation, independent `RTO_APPROVER` Slot 1 and Slot 2 approvals, `RTO_ADMIN` execution, byte-for-byte on-chain proof readback, governance RBAC enforcement, negative commitment / `SYSTEM_ERROR` / Bridge-outage tests, and clean restoration to `PERSON4_ENABLED=false`.

- **Pre-Test Ephemeral Chain Reset Blocker & Authorized Redeployment:** Because a runtime host restart prior to Phase 9 terminated the previous in-memory Hardhat process (which had held Block `41`), the restarted Hardhat node initially reported `blockNumber = 0` and Bridge `/ready` returned `503` (`contract_aligned: false`). With explicit user authorization, `SVV_Person4/scripts/deploy.js` was executed against `localhost:8545` using the unchanged deployer account and existing three approver wallet bindings, deterministically redeploying contracts to the exact same configured addresses (`VerificationProofRegistry`: `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512`, `MultisigGovernance`: `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0`) at Block `4`. Historical `gateway.db` audit records referencing the pre-reset chain (`Block #41`, `0x9618...`) remain preserved in SQLite, while all Phase 9 blockchain proposals and proofs live strictly on Blocks `5`–`10` of the fresh Hardhat instance.
- **Outcome:** Core E2E OCR verification, Manual verification, 2-of-3 multisig workflow, on-chain proof commitment match (`bytes32`), backend RBAC/negative tests, and `PERSON4_ENABLED=false` restoration **PASS**. Four non-blocking frontend UI/privacy-display defects were observed and documented honestly in **Section 13** without modifying code during Phase 9.

---

## 2. Initial Service & Database Baseline (Pre-Test Snapshot)

Captured before enabling `PERSON4_ENABLED=true` (after authorized redeployment & Bridge alignment):

| Component / Check | Pre-Test Baseline State | Status |
| :--- | :--- | :---: |
| **Person 1 (`:8000`)** | `/health` `200` (`ok`), `/ready` `200` (`ready`) | `PASS` |
| **Person 2 (`:8001`)** | `/health` `200` (`healthy`); Supabase count `3,702` (`ACTIVE: 2,993`, `EXPIRED: 527`, `REVOKED: 182`, `other: 0`, `reconciled: true`) | `PASS` |
| **Person 3 (`:8002`)** | `/health` `200`, `/ready` `200` (`person2_status: "healthy"`) | `PASS` |
| **Gateway (`:8003`)** | `/ready` `200` (`database: "OPERATIONAL"`, `person1..3: "online"`, `person4_blockchain: "disabled"`, `admin_proxy_configured: true`) | `PASS` |
| **Person 4 Bridge (`:8004`)** | `/health` `200`, `/ready` `200` (`contract_aligned: true`, `chain_id: 31337`, `required_approvals: 2`) | `PASS` |
| **Hardhat RPC (`:8545`)** | `chainId = 31337`, post-deploy `blockNumber = 4`, `totalProposals = 0`, `totalProofs = 0` | `PASS` |
| **Frontend (`localhost:5173`)** | `200 OK` | `PASS` |
| **`gateway.db` Counts** | `users: 9` (`RTO_ADMIN: 1`, `RTO_APPROVER: 3`, `VERIFIER: 5`), `verification_logs: 25`, `governance_audit_logs: 8`, `idempotency_cache: 24`, `user_sessions: 90`, `schema_migrations: 2` | `PASS` |
| **`PERSON4_ENABLED` Flag** | `false` in [backend/.env](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/backend/.env) | `PASS` |

---

## 3. Fresh Hardhat Deployment Details & Bridge Alignment

Executed `npx hardhat run scripts/deploy.js --network localhost` inside [SVV_Person4](file:///C:/Users/WCT/Documents/MINI/SVV_Person4/scripts/deploy.js) with configured deployer (`0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`) and unchanged approvers:

- **Chain ID / Network:** `31337` (`localhost`)
- **Configured Approver Slots (Aligned 1-to-1 with `gateway.db`, Gateway `.env`, and `SVV_Person4/.env`):**
  - **Slot 1:** `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` (`approver1@rto.gov.in`)
  - **Slot 2:** `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` (`approver2@rto.gov.in`)
  - **Slot 3:** `0x90F79bf6EB2c4f870365E785982E1f101E93b906` (`approver3@rto.gov.in`)

| Block | Contract / Action | Address / Target | Deployment / Tx Hash | Status |
| :---: | :--- | :--- | :--- | :---: |
| `1` | `EnvironmentCheck` deploy | `0x5FbDB2315678afecb367f032d93F642f64180aa3` | `0xeee1a4d41c83612570fb4d00af0f929a6aa65e45beb00fc26dbcac48d27105ba` | `1` (`PASS`) |
| `2` | `VerificationProofRegistry` deploy (`codeLen=8184`) | `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512` | `0x90a48e79e064f640efcee630d6d47f774920d2150f69bb5fa5f239ed04c4a846` | `1` (`PASS`) |
| `3` | `MultisigGovernance` deploy (`codeLen=16950`) | `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0` | `0x4134de1023b25e3961c1f342c586f2d452c30e4dd552eb897002a607569d1e3b` | `1` (`PASS`) |
| `4` | `setGovernanceContract(0x9fE4...a6e0)` | `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512` | `0x246c533c6605243042a1e19a05e1b89263933cc988fc6797280e42992393f184` | `1` (`PASS`) |

### Controlled Activation (`PERSON4_ENABLED=true`)
- Temporarily updated `PERSON4_ENABLED=true` in [backend/.env](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/backend/.env) and restarted Gateway (`:8003`).
- `GET http://127.0.0.1:8003/ready` returned `{"status":"ready","database":"OPERATIONAL","upstreams":{"person1_anpr":"online","person2_registry":"online","person3_privacy":"online","person4_blockchain":"online"},"admin_proxy_configured":true}`.
- `GET /api/v1/gateway/governance/readiness` (as `RTO_ADMIN`) returned `{"person4_enabled":true,"ready":true,"required_approvals":2,"registry_address":"0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512","governance_address":"0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0", ...}` with all 3 approver slots aligned.

---

## 4. Verifier Website E2E Results (`/verifier/ocr`, `/verifier/manual`, `/verifier/history`)

Executed via live Chromium browser (`dd7da2c8`, `BROWSER_HOST_FACTS`: `visited_origins: http://localhost:5173`, `blocked_origins: none`, logged in as `browser.verifier.e2e@securevverify.local`):

### A. OCR Verification Results
| Case & Fixture | Person 1 OCR | Person 3 -> Person 2 Outcome | Person 4 Outcome | Masked DB Plate & Correlation ID |
| :--- | :--- | :--- | :--- | :--- |
| **Positive OCR** (`clear_DL01HH18.png`) | `DL01HH18` (`det: 46.7%`, `ocr: 84.0%`, `0.865s`) | `VALID_VEHICLE` / `VALID`, HMAC `cb00d3...de9`, SHA-256 `8c0382...3ec`, nonce `5e7f82...390` (`consumed=1`) | `PROPOSAL_PENDING`, `proposal_id: 0x9daa41ced53030a887e7949f22cd0629a0fc47907495ff379d3f3c4181ee724b`, Block `5` | `DL 01 •••• HH18`, `3c88ec4c-c877-4806-8154-253976d334ea` |
| **OCR Failure** (`blank_test.png`) | `no_plate_detected` (`0.414s`) | `OCR_EXTRACTION_FAILED` / `MALFORMED` (`POST /verify/ocr-failure` -> `201`), `hmac/commitment/nonce = null` | `NOT_SUBMITTED` (zero proposal created) | `UNAVAILABLE (OCR FAILED)`, `4b69f6da-6052-4291-b894-9d56e1d43473` |

### B. Manual Verification Results (`/verifier/manual`)
| Authorized Fixture | Expected Registry State | Observed Classification / Status | SHA-256 Commitment / Nonce | Person 4 Proposal State |
| :--- | :--- | :--- | :--- | :--- |
| **`DL01E38`** | `ACTIVE` (Supabase) | `VALID_VEHICLE` / `VALID` (`DL •••• 38`) | `6aa041775dea4a137cccb1b3531595363a4ad271b518863c65c61d86b7f1ddef` / `9fa209...8b6` (`consumed=1`) | `PROPOSAL_PENDING` (`0xcb9fe564...b04`, Block `6`, `tx: 0x66786b11...11919`) |
| **`KA45RD1849`** | `EXPIRED` (Supabase) | `INVALID_REGISTRATION` / `INVALID` (`KA 45 •••• 1849`) | `4773b35e6c0305a379253febfe54f0a891f564c679e3af52672b55fbbe96de06` / `e967b3...fb9` | `NOT_SUBMITTED` (`null` proposal) |
| **`PB22XS9653`** | `REVOKED` (Supabase) | `REVOKED_REGISTRATION` / `INVALID` (`PB 22 •••• 9653`) | `9eeae0c90a559b538d9f2f12529a2002bb0337622c6b1737f1d213c4374a4a14` / `9a6618...235` | `NOT_SUBMITTED` (`null` proposal) |
| **`KA01AB9999`** | Unregistered (absent) | `UNREGISTERED_VEHICLE` / `NOT_FOUND` (`KA 01 •••• 9999`) | `765fc0e97c259cc199c2997eb344fd112cdad0b1726a826cc11bd5f0a184f003` / `d5ec8e...041` | `NOT_SUBMITTED` (`null` proposal) |
| **`INVALID123`** | Malformed syntax | `INVALID_STRUCTURE` / `MALFORMED` (`UNAVAILABLE (INVALID STRUCTURE)`) | `null` commitment / `dad730...c4b` (`consumed=1`) | `NOT_SUBMITTED` (`null` proposal) |

### C. Gateway Verification History & Result Inspection
- `GET /api/v1/gateway/verifications/my-history` returned `200 OK` with strictly masked identifiers (`DL 01 •••• HH18`, `DL •••• 38`, etc.) and separated `Result Status` / `Blockchain State` columns.
- Clicking `Inspect` opened `Verification Record Details` with masked identifiers, correlation ID, HMAC ID, SHA-256 commitment, session nonce, and on-chain tx hash (`PROPOSAL_PENDING`).
- **Privacy Defect Observed in UI Table:** For browser-session rows merged from local client state, the `/verifier/history` table `Identifier` column displayed raw plates (`DL01HH18`, `DL01E38`, `KA45RD1849`, `PB22XS9653`, `KA01AB9999`, `INVALID123`), whereas backend `/admin/audit`, `gateway.db`, and the `Inspect` modal all preserved masked plates.

---

## 5. Person 4 Governance Workflow & Byte-for-Byte Proof Verification

Target proposal created automatically from the `clear_DL01HH18.png` OCR check:
- **Proposal ID:** `0x9daa41ced53030a887e7949f22cd0629a0fc47907495ff379d3f3c4181ee724b`
- **Verification ID (`bytes32`):** `0x75ee4b15495ffb2c571b7ca4b52efc21f1ba4509da54d32a399db48ff0af7af4`
- **Operation Hash:** `0x343719473b1d97e66de4e1d9061d6a02a0cb5651d8e67357cbbd2ef10f530519`
- **Person 3 SHA-256 Commitment:** `8c0382302e167b9e12c84c54e31f89cd280f125366de0679de1c82b9ccbae3ec` (`0x8c0382302e167b9e12c84c54e31f89cd280f125366de0679de1c82b9ccbae3ec`)

| Step | Actor / Route | Observed Result | Transaction Hash & Block |
| :--- | :--- | :--- | :--- |
| **1. Proposal Creation** | `browser.verifier.e2e@securevverify.local` via `/verifier/ocr` | `PROPOSAL_PENDING` (`0/2` approvals) | `0x640e7bfe25cb435643a6d08745f1192ab175f3900283e4c20c10b20c29ebdac9` (Block `5`) |
| **2. Slot 1 Approval** | `approver1@rto.gov.in` (`0x70997970...dc79C8`) on `/approver` | `200 OK` -> `AWAITING_APPROVALS` (`1/2`); UI duplicate guard active | `0x86c92aebf43809977be18fd00f29570321b4e58bc651f9c18a370846c5005568` (Block `7`) |
| **3. Interim `1/2` Admin Check** | `admin@rto.gov.in` on `/admin/governance` | Readiness `READY`, all 3 slots `ACTIVE`; Execute disabled while `< 2` approvals | `N/A` (non-mutating) |
| **4. Slot 2 Approval** | `approver2@rto.gov.in` (`0x3C44CdDd...A4293BC`) on `/approver` | `200 OK` -> `READY_FOR_EXECUTION` (`2/2`); recorded in `Approval History` | `0x0416b7d8f9378157f189e1b481abd1e30e2f090e1929abe3932f4c208b5bffcf` (Block `8`) |
| **5. RTO Admin Execution** | `admin@rto.gov.in` on `/admin/governance` | `200 OK` -> `CONFIRMED` (`2/2`), `status = 1`, executed by `0xf39Fd6e5...2266` | `0x208d94a9efb4c4921de1a1d8defb76942067eb7db72b7d5163948b7c4eb5dfd8` (Block `9`) |

### Direct On-Chain Proof Readback (`VerificationProofRegistry` & `MultisigGovernance`)
- `MultisigGovernance.getProposal(0x9daa41ce...)`: `executed = true`, `approvalCount = 2`, `verificationId = 0x75ee4b...af7af4`, `operationHash = 0x343719...0519`, `commitmentHash = 0x8c0382...bae3ec`.
- Execution Receipt (`0x208d94a9...5dfd8`): `status = 1`, `blockNumber = 9`, `to = 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0`.
- `VerificationProofRegistry.getProof(0x75ee4b...)`: `submittedBy = 0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0`, `revoked = false`.
- **Byte-for-Byte Commitment Match:** `proof.commitmentHash.toLowerCase() === "0x8c0382302e167b9e12c84c54e31f89cd280f125366de0679de1c82b9ccbae3ec"` -> **`true`**.
- `checkCommitment(0x75ee4b..., exact)`: `{ matches: true, revoked: false, isValid: true }`.
- `checkCommitment(0x75ee4b..., 0xff..ff)`: `{ matches: false, revoked: false, isValid: false }`.

*(As a controlled negative test for `< 2` approvals, `approver1` also cast Slot 1 approval on manual proposal `0xcb9fe564...` in Block `10` (`tx: 0xe6a65194...`), bringing it to `1/2`, after which `RTO_ADMIN` `POST .../execute` returned `409 Conflict`.)*

---

## 6. Governance Security, RBAC & Negative Outcome Tests

| Security / Negative Case Tested | Method / Actor | Expected & Observed Outcome | Status |
| :--- | :--- | :--- | :---: |
| `VERIFIER` governance access | `browser.verifier.e2e` -> `/governance/readiness`, `/approve`, `/execute` | `403 Forbidden` across all 3 endpoints; UI redirects `/admin/governance` & `/approver` -> `/unauthorized` | `PASS` |
| `RTO_APPROVER` execute attempt | `approver1@rto.gov.in` -> `POST .../execute` | **`403 Forbidden`** (`require_governance_execute` restricted to `RTO_ADMIN`) | `PASS` |
| `RTO_ADMIN` approve attempt | `admin@rto.gov.in` -> `POST .../approve` | **`403 Forbidden`** (`Access denied for your role.`) | `PASS` |
| Client slot spoofing | `approver1` passing `{"approver_slot": 2}` | **`422 Unprocessable Content`** (`extra_forbidden` rejects client slot overrides) | `PASS` |
| Duplicate slot approval | `approver1` re-approving `0x9daa41ce...` | **`409 Conflict`** (UI & backend block duplicate slot approval) | `PASS` |
| `0/2` and `1/2` execute attempts | `admin@rto.gov.in` -> `POST .../execute` on `0/2` & `1/2` proposals | **`409 Conflict`** (`Execution blocked: 2 distinct approver confirmations required`) | `PASS` |
| Duplicate execution attempt | `admin@rto.gov.in` -> `POST .../execute` on `CONFIRMED` `0x9daa41ce...` | **`409 Conflict`** (`Cannot execute proposal with 2/2 approvals (state: EXECUTED).`) | `PASS` |
| Zero / missing / malformed commitment | Bridge `POST /proposals/register` (`0x00..00`, `None`, `"not-valid-hex"`) | `NOT_SUBMITTED` (`INVALID_INPUT`, `MISSING_COMMITMENT`, `PERSON3_INVALID_RESPONSE`), zero tx created | `PASS` |
| `SYSTEM_ERROR` ineligibility | Bridge `POST /proposals/register` (`SYSTEM_ERROR` / `ERROR`) | `NOT_SUBMITTED` (`INELIGIBLE_VERIFICATION`), zero tx created | `PASS` |
| Person 4 Bridge unavailable simulation | Temporarily stopped Bridge (`:8004`) while `PERSON4_ENABLED=true`, ran `DL01E38` manual verify & readiness checks, then restarted Bridge | Gateway `/ready` reported `person4_blockchain: "offline"`; `/governance/readiness` `ready: false`; manual `DL01E38` returned `200` `VALID_VEHICLE / VALID` (`correlation_id: ea1d7617...`, `blockchain_record.confirmation_status: "FAILED"`, `error_code: "RPC_ERROR"` — NOT mislabeled as `INVALID_REGISTRATION`) | `PASS` |

---

## 7. Complete Website Validation (`1440x900` Desktop & `375x812` Mobile)

- **Public Routes (`/`, `/register`, `/login`):** `200 OK` at both `1440x900` and `375x812`, `0` console errors (minor `375.33px` subpixel measurement on standalone auth cards without horizontal scrolling).
- **Verifier Portal (`/verifier`, `/verifier/ocr`, `/verifier/manual`, `/verifier/history`):** Clean desktop and mobile (`369.33px <= 375px`) layout; mobile KPI cards clean without icon overlap; RBAC blocks `/admin/governance` & `/approver`.
- **RTO Admin Portal (`/admin`, `/admin/registry`, `/admin/analytics`, `/admin/audit`, `/admin/governance`):** Displayed live Supabase totals (`3,702`), live Gateway breakdown (`32` attempts at mid-test inspection), populated registry rows (`DL01AJ0`, `DL01HH18`, `DL01E38`), clean `/admin/governance` desktop & mobile (`369.33px <= 375px`), RBAC redirects `/approver` & `/verifier` -> `/unauthorized`.
- **All 3 RTO Approver Slots (`/login/approver` -> `/approver`):** Verified `Slot #1` (`0x7099...`), `Slot #2` (`0x3C44...`), and `Slot #3` (`0x90F7...`) bindings, mobile drawer open/close (`asideVisibleClosed: false`), and `/admin/governance` -> `/unauthorized`.
- **Console & HTTP Statuses:** Zero browser console errors observed; zero unexpected non-200 HTTP requests (only expected logged-out `401` on `/auth/me` and intentional RBAC/negative `409` checks).
- **Gateway DB Raw-Plate Leak Check:** Automated scan across all `verification_logs` (`masked_plate`, `message`) and `governance_audit_logs` (`details`) returned **`[]` (`0` leaks)**.

---

## 8. Persistent Records & Blockchain Transactions Created During Phase 9

### A. Blockchain Transactions Created (Fresh Hardhat `chainId = 31337`, Blocks `1`–`10`)
- **Blocks `1`–`4`:** Contract deployment & `setGovernanceContract` linking (`EnvironmentCheck`, `VerificationProofRegistry`, `MultisigGovernance`).
- **Block `5` (`0x640e7bfe25cb435643a6d08745f1192ab175f3900283e4c20c10b20c29ebdac9`):** `PROPOSAL_CREATED` for `DL 01 •••• HH18` (`0x9daa41ce...`)
- **Block `6` (`0x66786b1143158ece15e82489427d32635e51355efc4393b25cf4fba21d311919`):** `PROPOSAL_CREATED` for `DL •••• 38` (`0xcb9fe564...`)
- **Block `7` (`0x86c92aebf43809977be18fd00f29570321b4e58bc651f9c18a370846c5005568`):** Slot 1 `PROPOSAL_APPROVED` (`0x9daa41ce...`, `1/2`)
- **Block `8` (`0x0416b7d8f9378157f189e1b481abd1e30e2f090e1929abe3932f4c208b5bffcf`):** Slot 2 `PROPOSAL_APPROVED` (`0x9daa41ce...`, `2/2`)
- **Block `9` (`0x208d94a9efb4c4921de1a1d8defb76942067eb7db72b7d5163948b7c4eb5dfd8`):** RTO Admin `PROPOSAL_EXECUTED` (`0x9daa41ce...`, `CONFIRMED`, `ProofRegistered`)
- **Block `10` (`0xe6a65194a52189f93e661e5b3c36a07c6f0ce764f39c45a3bb8e8c6ef5f2f636`):** Slot 1 `PROPOSAL_APPROVED` (`0xcb9fe564...`, `1/2`, created during `1/2` non-execution enforcement check)

### B. Gateway Database Changes (`gateway.db`)
- **`verification_logs` (`25 -> 33`, +8 rows):** `32d6fdee...` (OCR `VALID_VEHICLE` -> `CONFIRMED`), `68e0b366...` (OCR failed -> `NOT_SUBMITTED`), `ebb78738...` (Manual `VALID_VEHICLE` -> `AWAITING_APPROVALS 1/2`), `29078a80...` (`INVALID_REGISTRATION`), `c279a8c9...` (`REVOKED_REGISTRATION`), `e6f9d9fd...` (`UNREGISTERED_VEHICLE`), `6377ff5e...` (`INVALID_STRUCTURE`), `58227aee...` (`VALID_VEHICLE` with Bridge offline -> `FAILED`).
- **`governance_audit_logs` (`8 -> 15`, +7 rows):** `99d60340...` (`PROPOSAL_CREATED`), `9165b0df...` (`PROPOSAL_CREATED`), `ded9039d...` (`PROPOSAL_APPROVED` Slot 1), `7f37f7d1...` (`PROPOSAL_APPROVED` Slot 2), `a672af39...` (`PROPOSAL_EXECUTED` Block 9), `72e2b977...` (`PROPOSAL_APPROVED` Slot 1 on `0xcb9fe564...`), `5446aa0a...` (`PROPOSAL_EXECUTION_FAILED` on duplicate execute rejection).
- **`idempotency_cache` (`24 -> 31`, +7 rows)**, **`user_sessions` (`90 -> 103`, +13 test sessions logged out cleanly)**.
- **`users` (`9`) & `schema_migrations` (`2`) & Supabase `vehicles` (`3,702`):** Unchanged.

---

## 9. Post-Test Restoration & Final Service Status

Restored `PERSON4_ENABLED=false` in [backend/.env](file:///C:/Users/WCT/Documents/MINI/SecureVVerify/backend/.env) and restarted Gateway (`:8003`):

| Service / Store | Final Verified Post-Restoration State | Status |
| :--- | :--- | :---: |
| **`PERSON4_ENABLED`** | **`false`** (confirmed in `.env`, `/ready`, and `/governance/readiness`) | `PASS` |
| **Person 1 (`:8000`)** | `/health` `200`, `/ready` `200` | `PASS` |
| **Person 2 (`:8001` / Supabase)** | `/health` `200`; `3,702` total vehicles unchanged | `PASS` |
| **Person 3 (`:8002`)** | `/health` `200`, `/ready` `200` | `PASS` |
| **Gateway (`:8003`)** | `/health` `200`, `/ready` `200` (`person4_blockchain: "disabled"`) | `PASS` |
| **Person 4 Bridge (`:8004`)** | `/health` `200`, `/ready` `200` (`contract_aligned: true`, `chain_id: 31337`) | `PASS` |
| **Hardhat RPC (`:8545`)** | `chainId = 31337`, final `blockNumber = 10`, `totalProposals = 2`, `totalProofs = 1`, Registry `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512`, Governance `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0` | `PASS` |
| **Frontend (`localhost:5173`)** | `200 OK` | `PASS` |

---

## 10. Remaining Defects & Limitations

1. **Client-Side `/verifier/history` Table Unmasked Identifier Display (Minor Privacy Defect):** For newly run queries merged from browser session storage, `/verifier/history` displayed raw plates (`DL01HH18`, `DL01E38`, `KA45RD1849`, etc.) in the table's `Identifier` column ([step_52_shot_1_p9_verifier_history.png](file:///C:/Users/WCT/.gemini/antigravity/brain/dd7da2c8-4021-4417-96ff-08ff2d23a5d0/browser_sandbox/screenshots/step_52_shot_1_p9_verifier_history.png)), whereas `gateway.db`, `GET /verifications/my-history`, `/admin/audit`, and the `Inspect` modal all enforce masked plates.
2. **Execute Button Rendered on `/approver` When Proposal Reaches `2/2` Ready:** Once `0x9daa41ce...` reached `READY_FOR_EXECUTION` (`2/2`), `/approver` displayed `Execute Approved Proposal (2-of-3 Ready)` to `RTO_APPROVER` ([step_79_shot_1_p9_slot2_approved.png](file:///C:/Users/WCT/.gemini/antigravity/brain/dd7da2c8-4021-4417-96ff-08ff2d23a5d0/browser_sandbox/screenshots/step_79_shot_1_p9_slot2_approved.png)). Server-side RBAC in Gateway (`POST .../execute`) properly blocks execution by `RTO_APPROVER` with `403 Forbidden`.
3. **Mobile `Approval History` Table Overflow on `/approver` (`375x812`):** Switching to the `Approval History` tab on `/approver` at `375x812` produced a `647.33px` document width (`> 375px`), whereas `Proposals & Signing` and `/admin/governance` stayed at `369.33px <= 375px`.
4. **Stale Subtitle Copy on `/admin/audit`:** The `/admin/audit` page description still states `"blockchain status remains PENDING until Person 4 integration"`, even though table rows correctly render live `CONFIRMED` and `AWAITING_APPROVALS` statuses.
5. **Ephemeral Hardhat Chain & Pre-Existing Person 1/Person 2 Items:** Hardhat state resets whenever the local node stops (prior `Block #41` proposals in `gateway.db` no longer exist on the redeployed local chain), `SHA-256` commitments are integrity/preimage commitments rather than zero-knowledge proofs, and the previously documented Person 1 CPU-contention benchmark and Person 2 stale unit tests remain untouched.

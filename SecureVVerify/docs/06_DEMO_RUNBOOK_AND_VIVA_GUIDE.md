# SecureVVerify — End-to-End Demonstration Workflow & Technical Viva Guide

> **Security & Credential Notice:** All login prompts below use **account placeholders** (configured in your local `backend/.env`). Never expose real passwords, private keys, API tokens, or JWT secrets in slides, printouts, or documentation.

---

## 1. End-to-End Demonstration Sequence

### Step 1: Verify Service Readiness (`PERSON4_ENABLED=false` Baseline or Controlled Live Mode)

1. Confirm all core services are online:
   - Person 1 (`http://127.0.0.1:8000/ready`) -> `{"status": "ready"}`
   - Person 2 (`http://127.0.0.1:8001/health`) -> `{"status": "healthy"}`
   - Person 3 (`http://127.0.0.1:8002/ready`) -> `{"status": "ready", "person2_status": "healthy"}`
   - Gateway (`http://127.0.0.1:8003/ready`) -> `database: "OPERATIONAL"`, upstreams `"online"`, `"person4_blockchain": "disabled"` (or `"ready"` when demonstrating blockchain governance)
   - Hardhat (`:8545`) & Person 4 Bridge (`:8004/ready`) -> `contract_aligned: true`, `chain_id: 31337`
2. Open **`http://localhost:5173/`** (Landing Page) -> navigate to **`/login`**.

### Step 2: Verifier Portal Login & Image Upload (ANPR/OCR)

1. Sign in under the **`Verifier`** tab using `<VERIFIER_EMAIL>` / `<VERIFIER_PASSWORD>` (or self-register via `/register`).
2. Confirm redirect to **`/verifier`** (`Traffic Verifier Dashboard`). Note masked historical summary cards (`Total Verifications`, `Valid / Active`, `Revoked / Invalid`, `Verification Rate`).
3. Open **`/verifier/ocr`** and upload a vehicle plate image (`PNG`/`JPG`/`JPEG` `<= 10 MB`).
4. Walk evaluators through the live pipeline:
   - Gateway sends the image to **Person 1 (`:8000/anpr/recognize`)** -> YOLOv8 detection + EasyOCR extraction + `HSRPCharClassifier`.
   - Gateway forwards extracted plate + confidence to **Person 3 (`:8002/api/v1/privacy/verify/ocr`)** -> calls **Person 2 (`:8001`)** against Supabase.
   - Show an OCR failure case (`OCR_EXTRACTION_FAILED`) cleanly suppressing `HMAC` / `SHA-256` commitment and `encrypted_audit_payload`.

### Step 3: Manual Verification Across Registry Outcomes

1. Open **`/verifier/manual`**.
2. Demonstrate all four registry outcomes from real Supabase queries (without guessing or fabricating records):
   - **Active Vehicle -> `VALID_VEHICLE` (`VALID`)**
   - **Expired Vehicle -> `INVALID_REGISTRATION` (`INVALID`)**
   - **Revoked Vehicle -> `REVOKED_REGISTRATION` (`INVALID`)**
   - **Syntactically Valid Missing Plate -> `UNREGISTERED_VEHICLE` (`NOT_FOUND`)**
   - Plus **Malformed Input -> `INVALID_STRUCTURE` (`MALFORMED`)** (400 / validation message).
3. Open **`/verifier/history`** and search masked records (e.g., `WB •••• 38`): point out that **`Result Status`** (`VALID`) and **`Blockchain State`** (`PENDING` or `CONFIRMED`) sit in strictly separated columns, raw plate strings are never exposed, and SHA-256 commitment hashes are integrity digests (not ZKPs).
4. Show RBAC boundary: manually visiting `/admin/governance` or `/approver` redirects to `/unauthorized`. Click **Logout**.

### Step 4: RTO Admin Oversight & Vehicle Registry (`/admin`)

1. Return to **`/login`**, select **`RTO Admin`** tab, and sign in with `<RTO_ADMIN_EMAIL>` / `<RTO_ADMIN_PASSWORD>`.
2. On **`/admin`**, contrast the two distinct metric blocks:
   - **Authoritative Vehicle Registry (Supabase via Person 2):** `3,702` total (`2,993` `ACTIVE`, `527` `EXPIRED`, `182` `REVOKED`).
   - **Gateway Verification Attempts & Classification Breakdown:** session queries across OCR & Manual paths.
3. Open **`/admin/registry`**: search or paginate real Supabase vehicles (`Page 1 of 75`).
4. Open **`/admin/audit`** and **`/admin/analytics`**: show masked audit trail, cryptographic hashes, and CSV/JSON export controls.
5. Open **`/admin/governance`**: explain **`PERSON4_ENABLED`** feature-flag status (`DISABLED` in safe validation mode; `READY` when enabled with Hardhat + Bridge running), 3 fixed Approver Slots, preserved historical proposal (`0x9618b90c...`, `CONFIRMED`, `Block #41`), and governance audit table. Click **Logout**.

### Step 5: Controlled 2-of-3 Multisignature Governance Flow *(Demonstrable Live Only When `PERSON4_ENABLED=true`, or Walked Through via Preserved Block `41` Audit Evidence)*

1. **Verifier Proposal Creation (when `PERSON4_ENABLED=true`):** A `VALID_VEHICLE` verification with consumed nonce submits `MultisigGovernance.proposeProofRegistration(...)` -> `PROPOSAL_PENDING` (`0/2` approvals).
2. **Approver Slot 1 (`/login/approver`):** Sign in with `<APPROVER_1_EMAIL>` / `<APPROVER_1_PASSWORD>`. Show server-bound **`Slot #1`** and wallet address (zero slot-switching dropdown, zero Execute button). Approving emits `AWAITING_APPROVALS` (`1/2`); `RTO_ADMIN` still cannot execute yet (`409 Conflict`).
3. **Approver Slot 2 (`/login/approver`):** Logout Slot 1 cleanly, sign in with `<APPROVER_2_EMAIL>` / `<APPROVER_2_PASSWORD>`. Confirm **`Slot #2`** identity and distinct wallet. Second approval reaches **`READY_FOR_EXECUTION` (`2/2`)**.
4. **Approver Slot 3 (`/login/approver`):** (Optional inspection) Sign in with `<APPROVER_3_EMAIL>` / `<APPROVER_3_PASSWORD>` to confirm Slot 3 stays independent and was not required once 2-of-3 quorum was satisfied.
5. **RTO Admin Execution (`/admin/governance`):** Sign back in as `<RTO_ADMIN_EMAIL>`. Execute ready proposal -> `MultisigGovernance.executeProposal(...)` invokes `VerificationProofRegistry.registerProof(...)` -> mined receipt (`status = 1`), updated status **`CONFIRMED`**, on-chain `checkCommitment(...)` confirming commitment integrity without exposing any plate string.

---

## 2. Role-Wise Responsibilities & Security Restrictions

| Dimension | `VERIFIER` | `RTO_APPROVER` (Slots 1, 2, 3) | `RTO_ADMIN` |
| :--- | :--- | :--- | :--- |
| **Login Entry** | `/login` (Verifier tab) / self-register `/register` | Dedicated `/login/approver` | `/login` (RTO Admin tab) |
| **Core Actions** | OCR & manual vehicle verification; view own masked history | Review proposals, cast **1 approval vote strictly under server-bound slot** | Registry CRUD proxy, user status control, analytics/audit export, **execute ready 2-of-3 proposals**, provision approver slots |
| **Blocked Actions (`403`)** | All `/admin/*` & all `/governance/*` endpoints | Executing proposals (`POST .../execute`), approving via another slot, all `/admin/*` & `/verify/*` | Casting approver votes (`POST .../approve`), disabling admin accounts |

---

## 3. Technical Viva Questions & Code-Accurate Answers

1. **Q: How does SecureVVerify protect privacy when checking a vehicle?**  
   **A:** Gateway and frontend audit logs never persist raw registration numbers—only masked plates (`WB •••• 38`). Owner names, addresses, and phone numbers are never fetched or included in Person 2's 6-field `VerificationReport` or on-chain structs. Person 3 adds keyed `HMAC-SHA-256` pseudonyms (`SVV-VEHICLE-ID-v1`), salted `SHA-256` commitments (`SVV-COMMITMENT-v1`), 128-bit single-use SQLite WAL nonces (`session_nonces`), and `AES-256-GCM` audit encryption.

2. **Q: Are your `SHA-256` commitments Zero-Knowledge Proofs?**  
   **A:** No. Salted `SHA-256` commitments guarantee **preimage binding, tamper evidence, and session freshness** (via the consumed nonce and salt) rather than zero-knowledge succinctness. Verifying a commitment (`checkCommitment`) confirms that a disclosed preimage matches the anchored hash on-chain; proving statements without disclosing preimages would require a zk-SNARK/zk-STARK circuit, which is outside this prototype.

3. **Q: Why use both `HMAC-SHA-256` and salted `SHA-256`?**  
   **A:** `HMAC-SHA-256` creates a deterministic pseudonym (`bytes32` derived under `SVV-VEHICLE-ID-v1`) enabling stable identity linkage in Person 4 key-value lookups (`keccak256` over non-sensitive `correlation_id`, `protected_identifier`, and `session_nonce` produces `verificationId`). Meanwhile, the salted `SHA-256` commitment uses a fresh 256-bit salt and 128-bit single-use nonce per verification session so individual verification proofs remain unique and replay-protected.

4. **Q: How is the 2-of-3 multisig protected against single-officer abuse or slot spoofing?**  
   **A:** Enforced in two layers: (1) At Gateway (`routes/governance.py` & `schemas.py`), Pydantic `extra="forbid"` rejects client-supplied `approver_slot` or `wallet_address`, `RTO_APPROVER` accounts are permanently bound server-side to Slots 1–3, `RTO_ADMIN` gets `403` on `/approve`, and `RTO_APPROVER` gets `403` on `/execute`. (2) On-chain in `MultisigGovernance.sol`, 3 distinct approver addresses must yield `approvalCount >= 2` (`APPROVAL_THRESHOLD = 2`) with matching domain-separated `operationHash` before `executeProposal` can invoke `VerificationProofRegistry`.

5. **Q: Why does Person 4 verify on a local Hardhat node, and why is `PERSON4_ENABLED` set to `false` by default?**  
   **A:** Local Hardhat (`chainId = 31337`) provides deterministic zero-cost EVM testing and receipt confirmation without public gas tokens or production KMS/HSM infrastructure. Keeping `PERSON4_ENABLED=false` during standard demonstration ensures verification workflows run deterministically and read-only governance validation cannot accidentally mutate preserved on-chain state (Block `41`).

6. **Q: What happens when Person 1 ANPR fails or Person 2 / Supabase is slow or down?**  
   **A:** Person 1's confidence gates and artifact filters reject unreadable crops as `ocr_failed` / `no_plate_detected` rather than guessing random plates, and Person 3 suppresses cryptographic identifiers on `OCR_EXTRACTION_FAILED` and `DATABASE_UNAVAILABLE` so failed attempts never anchor false blockchain proofs. On the Admin Registry page, slow upstream Supabase responses trigger an explicit slow-load hint and Retry recovery UI rather than synthetic data.

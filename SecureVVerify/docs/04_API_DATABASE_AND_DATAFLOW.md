# SecureVVerify — API Endpoints, Service Ports & Database Design

---

## 1. Service Port Allocation

| Port | Service | Framework / Runtime | Health / Readiness Endpoints | Exposure Boundary |
| :---: | :--- | :--- | :--- | :--- |
| **`5173`** | SecureVVerify Frontend | Vite + React 19 (`localhost:5173`) | `GET /` (`200`) | Browser UI (`vite.config.ts` proxies `/api/v1/gateway` -> `127.0.0.1:8003`) |
| **`8000`** | Person 1 ANPR / OCR | FastAPI + PyTorch/YOLO + EasyOCR | `GET /health`, `GET /ready` | Consumed by Gateway & UI health probe |
| **`8001`** | Person 2 Vehicle Verification | FastAPI + `supabase-py` | `GET /health` (`/ready` not defined -> `404`) | Consumed by Person 3 & Gateway (`X-Admin-Token` admin proxy) |
| **`8002`** | Person 3 Privacy Service | FastAPI + `cryptography` | `GET /health`, `GET /ready` | Consumed by Gateway (`/api/v1/privacy/*`) |
| **`8003`** | SecureVVerify Gateway | FastAPI + SQLAlchemy (`gateway.db`) | `GET /health`, `GET /ready` (and `/api/v1/gateway/*`) | Primary authenticated API plane for Frontend |
| **`8004`** | Person 4 Blockchain Bridge | Node.js HTTP + Ethers.js v6 | `GET /health`, `GET /ready` | Internal Gateway only (`X-Person4-API-Key`) |
| **`8545`** | Local Hardhat EVM Node | Hardhat Network (`chainId = 31337`) | JSON-RPC `eth_chainId`, `eth_blockNumber` | Local Person 4 Bridge RPC only |

---

## 2. Verified HTTP API Endpoints

### A. SecureVVerify Gateway (`http://127.0.0.1:8003/api/v1/gateway`)

#### Authentication & Session Routes (`routes/auth.py`)

| Method | Path | Auth / CSRF Requirement | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/gateway/auth/csrf` | Public | Bootstrap `svv_csrf_token` cookie |
| `POST` | `/api/v1/gateway/auth/register` | Public (`VERIFIER` registration) | Register active field verifier account |
| `POST` | `/api/v1/gateway/auth/login` | Public | Issue HttpOnly `svv_access_token` + `svv_csrf_token` cookies |
| `POST` | `/api/v1/gateway/auth/refresh` | Valid session + CSRF | Slide session expiry within `MAX_SESSION_HOURS` |
| `POST` | `/api/v1/gateway/auth/logout` | Valid session + CSRF | Immediately revoke current `UserSession` (`is_revoked=True`) |
| `GET` | `/api/v1/gateway/auth/me` | Valid session | Return authenticated user profile & session metadata |
| `POST` | `/api/v1/gateway/auth/change-password` | Valid session + CSRF | Verify current password, update bcrypt hash, revoke prior sessions |

#### Verification Routes (`routes/verify.py`)

| Method | Path | Role Required | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/gateway/verify/manual` | Authenticated (`VERIFIER` etc.) + CSRF | Send plate to Person 3 -> Person 2, optional Person 4 proposal if enabled, persist masked `VerificationLog` |
| `POST` | `/api/v1/gateway/verify/ocr` | Authenticated + CSRF | Upload image to Person 1 -> Person 3 -> Person 2, optional Person 4 proposal, persist masked log |
| `POST` | `/api/v1/gateway/verify/ocr-failure` | Authenticated + CSRF | Persist honest `OCR_EXTRACTION_FAILED` audit record |
| `GET` | `/api/v1/gateway/verifications/my-history` | Authenticated | Return caller-owned masked verification history |

#### RTO Admin Oversight & Person 2 Proxy Routes (`routes/admin.py`)

| Method | Path | Role Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/gateway/admin/overview` | `RTO_ADMIN` | Combined Supabase registry summary + Gateway verification stats |
| `GET` | `/api/v1/gateway/admin/registry/stats` | `RTO_ADMIN` | Reconciled authoritative vehicle counts via Person 2 |
| `GET` | `/api/v1/gateway/admin/verifications` | `RTO_ADMIN` | Paginated, filtered Gateway verification logs |
| `GET` | `/api/v1/gateway/admin/verifications/{log_id}` | `RTO_ADMIN` | Detailed verification audit entry |
| `GET` | `/api/v1/gateway/admin/analytics` | `RTO_ADMIN` | Daily/weekly/monthly persisted attempt trends |
| `GET` | `/api/v1/gateway/admin/audit-trail` | `RTO_ADMIN` | Cryptographic audit viewer (masked plates, commitments, nonces) |
| `GET` | `/api/v1/gateway/admin/reports/export` | `RTO_ADMIN` | JSON / CSV report download (`_csv_safe` formula escaping) |
| `GET` | `/api/v1/gateway/admin/vehicles` | `RTO_ADMIN` | Proxy -> Person 2 `/vehicles/paginated` (falls back to `/vehicles` if `404`) |
| `GET` | `/api/v1/gateway/admin/vehicles/{identifier}` | `RTO_ADMIN` | Proxy -> Person 2 single vehicle lookup |
| `POST` | `/api/v1/gateway/admin/vehicles` | `RTO_ADMIN` + CSRF | Proxy -> Person 2 register new vehicle |
| `PATCH` | `/api/v1/gateway/admin/vehicles/{vehicle_id}` | `RTO_ADMIN` + CSRF | Proxy -> Person 2 update vehicle status/details with audit reason |
| `GET` | `/api/v1/gateway/admin/vehicles/{vehicle_id}/history` | `RTO_ADMIN` | Proxy -> Person 2 `vehicle_audit_logs` |
| `GET` | `/api/v1/gateway/admin/users` | `RTO_ADMIN` | List provisioned Gateway accounts (`VERIFIER`, `RTO_APPROVER`, `RTO_ADMIN`) |
| `PATCH` | `/api/v1/gateway/admin/users/{user_id}/status` | `RTO_ADMIN` + CSRF | Enable/disable non-admin accounts and revoke active sessions |

#### Governance Routes (`routes/governance.py`)

| Method | Path | Role / Guard Required | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/gateway/governance/readiness` | `RTO_ADMIN` or `RTO_APPROVER` | Check `PERSON4_ENABLED`, Bridge `/ready`, and 3-slot wallet alignment |
| `GET` | `/api/v1/gateway/governance/proposals` | `RTO_ADMIN` or `RTO_APPROVER` | List proposals persisted in `VerificationLog` |
| `GET` | `/api/v1/gateway/governance/proposals/{proposal_id}` | `RTO_ADMIN` or `RTO_APPROVER` | Retrieve live/persisted proposal status & approval details |
| `POST` | `/api/v1/gateway/governance/proposals/{proposal_id}/approve` | `RTO_APPROVER` + CSRF | Cast slot-bound approval (`1/2` -> `2/2`); `409` if `PERSON4_ENABLED=false` |
| `POST` | `/api/v1/gateway/governance/proposals/{proposal_id}/execute` | **`RTO_ADMIN` only** + CSRF | Execute 2-of-3 ready proposal on-chain; `403` for `RTO_APPROVER` & `VERIFIER` |
| `GET` | `/api/v1/gateway/governance/proofs/{verification_id}` | `RTO_ADMIN` or `RTO_APPROVER` | On-chain proof readback & commitment match check |
| `GET` | `/api/v1/gateway/governance/audit` | `RTO_ADMIN` or `RTO_APPROVER` | Paginated `governance_audit_logs` |
| `POST` | `/api/v1/gateway/admin/governance/approvers/{slot}/provision` | `RTO_ADMIN` + CSRF | Provision/update fixed `RTO_APPROVER` slot (`1`, `2`, `3`) & bound wallet |

---

### B. Downstream & Internal Service Endpoints

| Service | Method & Path | Access / Notes |
| :--- | :--- | :--- |
| **Person 1 (`:8000`)** | `GET /health`, `GET /ready`, `POST /anpr/recognize` | Multipart `"file"` (`.jpg`, `.jpeg`, `.png`, `<= 10 MB`) |
| **Person 2 (`:8001`)** | `GET /health`, `POST /api/v1/verify/input`, `POST /api/v1/verify/verify`, `POST /api/v1/verify/ocr` | Core structural validation & registry verification |
| **Person 2 (`:8001`)** | `POST /api/v1/management/vehicles`, `PATCH /api/v1/management/vehicles/{id}`, `GET /api/v1/management/vehicles`, `/paginated`, `/stats`, `/{id}`, `/{id}/history` | Protected server-side via `X-Admin-Token` (`ADMIN_API_KEY`) |
| **Person 3 (`:8002`)** | `GET /health`, `GET /ready`, `POST /api/v1/privacy/verify/manual`, `POST /api/v1/privacy/verify/ocr` | Emits `Person4VerificationOutput` (`SVV-P3-P4-v1.0`) |
| **Person 4 Bridge (`:8004`)** | `GET /health`, `GET /ready`, `GET /api/v1/blockchain/governance/approvers`, `POST /api/v1/blockchain/proposals/register`, `POST /api/v1/blockchain/proposals/{id}/approve`, `POST /api/v1/blockchain/proposals/{id}/execute`, `GET /api/v1/blockchain/proposals/{id}`, `GET /api/v1/blockchain/proofs/{verificationId}` | Internal Gateway access only via `X-Person4-API-Key` |

---

## 3. Database Design & Privacy Data Flow

### Store-by-Store Schema Summary

1. **Authoritative Vehicle Registry (Supabase — Person 2):**
   - **`vehicles`:** `id`, `registration_number`, `status` (`ACTIVE` | `EXPIRED` | `REVOKED`), `registration_date`, `reg_year`, `state`, `rto_office`, `category`, `sub_type`, `brand`, `fuel_type`, `emission_norm`, `engine_cc`, `seating_capacity`, `vehicle_age`, `data_source`, `is_synthetic`. (`3,702` synthetic rows in validated Supabase project.)
   - **`vehicle_audit_logs`:** `id`, `vehicle_id`, `action`, `changed_field`, `old_value`, `new_value`, `changed_at`, `changed_by`, `reason`.
2. **Person 3 Persistent Nonce Store (`SVV_Person3/data/nonces.db`, SQLite WAL):**
   - **`session_nonces`:** `nonce` (`TEXT PRIMARY KEY`, 32 lowercase hex), `created_at`, `expires_at` (`idx_nonces_expires_at`), `is_consumed` (`INTEGER`, `idx_nonces_is_consumed`), `consumed_at`. Stores **zero** plate numbers, secrets, or vehicle metadata.
3. **Gateway Auth & Audit Database (`SecureVVerify/backend/gateway.db`, SQLite):**
   - **`schema_migrations`:** `version`, `description`, `applied_at`.
   - **`users`:** `id`, `full_name`, `email`, `password_hash`, `role`, `approver_slot` (`1|2|3`), `wallet_address` (public address only), `status`, `created_at`, `updated_at`.
   - **`user_sessions`:** `jti`, `user_id`, `role`, `csrf_secret`, `issued_at`, `expires_at`, `absolute_expires_at`, `is_revoked`, `revoked_at`.
   - **`verification_logs`:** `id`, `correlation_id`, `idempotency_key`, `user_id`, `actor_email`, `masked_plate`, `verification_type`, `classification`, `verification_status`, `processing_status`, `failure_source`, `http_status`, `message`, `ocr_confidence`, Person 3 metadata (`hmac_protected_id`, `sha256_commitment`, `session_nonce`, `nonce_consumed`, `encrypted_audit_status`), Person 4 tracking (`verification_id`, `proposal_id`, `operation_hash`, `approval_count`, `required_approvals`, `blockchain_status`, `blockchain_tx_hash`, `blockchain_block_number`, `blockchain_contract_address`, `blockchain_error_code`, `blockchain_confirmed`), `source_timestamp`, `verified_at`.
   - **`governance_audit_logs`:** `id`, `proposal_id`, `verification_id`, `correlation_id`, `action`, `actor_user_id`, `actor_email`, `actor_role`, `approver_slot`, `wallet_address`, `transaction_hash`, `block_number`, `blockchain_status`, `details`, `created_at`.
   - **`idempotency_cache`:** composite key `(user_id, idempotency_key)`, `endpoint`, `status_code`, `response_json`, `is_error`, `created_at`.
4. **Hardhat EVM On-Chain Storage (`SVV_Person4/contracts/`):**
   - **`VerificationProofRegistry`:** `_proofs[verificationId]` (`ProofRecord`), `_registeredCommitments[commitmentHash]`, `totalProofs`, `governanceContract`.
   - **`MultisigGovernance`:** `_approvers[3]`, `isApprover`, `_proposals[proposalId]`, `hasApproved`, `activeProposalForOperation`, `executedOperations`, `totalProposals`, `proposalExpiryDuration`.

### Data Privacy Boundary Across Tiers

| Data Element | Frontend Browser | Gateway `gateway.db` | Person 3 `nonces.db` | Supabase (`vehicles`) | Hardhat EVM |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Raw plate in verification audit | Masked only (`WB •••• 38`) | Masked only | Never stored | Stored (`registration_number`) | Never stored |
| Owner PII (name, phone, address) | Never exposed | Never stored | Never stored | Not in schema | Never stored |
| Passwords / API Keys / Private Keys | Never exposed | Bcrypt hashes only; keys in `.env` | Never stored | Not stored | Public wallet addresses only |
| Commitment / Protected ID | Displayed in audit/proof views | Stored (`sha256_commitment`, `hmac_protected_id`) | Never stored | Never stored | Stored (`bytes32 commitmentHash`, `bytes32 verificationId`) |

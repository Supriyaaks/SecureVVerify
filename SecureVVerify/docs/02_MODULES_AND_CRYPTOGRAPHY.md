# SecureVVerify — Person 1–4 Module & Cryptography Reference

---

## 1. Person 1 — ANPR & OCR Service (`SVV_Person1`, Port `8000`)

`SVV_Person1` extracts alphanumeric Indian license plate strings from vehicle images before database and privacy processing.

### Core Components

- **HTTP Service (`modules/anpr_ocr/anpr_api.py`):**
  - FastAPI application with lifespan initialization loading `ANPRPipeline` (`YOLO` detector + `EasyOCR` reader + `HSRPCharClassifier`).
  - Enforces extension allowlist (`.jpg`, `.jpeg`, `.png`) and max upload size (`MAX_FILE_SIZE = 10 MB`).
  - Exposes `GET /health`, `GET /ready`, and `POST /anpr/recognize`.
- **Plate Detection (`modules/anpr_ocr/plate_detection.py`):**
  - Uses Ultralytics `YOLO` (`modules/anpr_ocr/models/license_plate_detector.pt`).
  - Primary detection threshold `ANPR_CONF_THRESHOLD = 0.5` with a secondary fallback threshold (`ANPR_FALLBACK_CONF_THRESHOLD = 0.25`) and image dimension cap `MAX_DETECT_DIM = 1280`.
  - Produces asymmetric padded bounding crops (`expanded_crop` and `two_line_crop` candidates) to preserve left HSRP region/state characters and multi-line motorcycle plate text.
- **Optical Character Recognition & Post-Processing (`modules/anpr_ocr/text_recognition.py`, `hsrp_char_model.py`):**
  - Uses EasyOCR (`gpu=False` by default in `ANPRPipeline`) plus an optional PyTorch `HSRPCharClassifier` (`modules/anpr_ocr/models/hsrp_char_cnn.pt`, enabled via `ANPR_ENABLE_HSRP_VERIFIER=1`).
  - **Artifact & Non-Plate Rejection:** `is_badge_or_artifact()` filters out `"IND"` HSRP badges, thin vertical HSRP serial strips, manufacturer brand text (`HERO`, `HONDA`, `MARUTI`, `HYUNDAI`, etc.), and gate/signage keywords (`PARKING`, `EXIT`, `STOP`, etc.).
  - **Controlled Disambiguation & Validation:** Corrects well-defined sans-serif homoglyphs without fabricating plates out of non-plate noise, enforcing confidence gates (`MIN_OCR_CONFIDENCE = 0.42`, `MIN_SEGMENT_CONFIDENCE = 0.35`, `EARLY_EXIT_CONFIDENCE = 0.78`) and MoRTH patterns (`_STANDARD_RE`, `_STANDARD_NUMERIC_RE`, `_BH_RE`, `_DIPLOMATIC_RE`, `_TEMP_RE`).
- **Pipeline Fallbacks (`modules/anpr_ocr/anpr_pipeline.py`):**
  - Evaluates primary crop first; only runs `expanded_crop` and `two_line_crop` fallbacks when recognition fails or lacks valid Indian plate structure.
  - Emits `"status"` (`"success"`, `"no_plate_detected"`, `"ocr_failed"`, or `"error"`), `"processing_time"`, and `"plates"` list (`plate_index`, `plate_text`, `detection_confidence`, `ocr_confidence`, `bounding_box`).

---

## 2. Person 2 — Vehicle Verification & Authoritative Registry (`SVV_Person2`, Port `8001`)

`SVV_Person2` validates registration number syntax, queries the vehicle registry, classifies regulatory standing, and serves management CRUD endpoints to Gateway.

### Verification Pipeline (`app/api/v1/endpoints/verification.py`)

1. **Normalization & Structural Validation (`validation_service.py`):**
   - `POST /api/v1/verify/input` normalizes case/whitespace and validates Indian registration format (`InputValidationError` -> HTTP `400`).
   - `POST /api/v1/verify/ocr` treats empty/whitespace/malformed OCR strings as `OCR_EXTRACTION_FAILED` cleanly without crashing.
2. **Repository Lookup (`vehicle_repository.py`):**
   - **`SupabaseVehicleRepository`** (`DATABASE_MODE=supabase`): queries Supabase table `vehicles` using uppercase space-stripped `registration_number`. Never silently falls back to mock data when Supabase is unavailable.
   - **`MockVehicleRepository`** (`DATABASE_MODE=mock`): strictly restricted to isolated pytest unit tests (`tests/conftest.py`).
3. **Classification Mapping (`classification_service.py`):**

| Upstream DB / Pipeline State | Classification (`classification`) | Status (`verification_status`) |
| :--- | :--- | :--- |
| `ACTIVE` | `VALID_VEHICLE` | `VALID` |
| `EXPIRED` | `INVALID_REGISTRATION` | `INVALID` |
| `REVOKED` | `REVOKED_REGISTRATION` | `INVALID` |
| `UNREGISTERED` | `UNREGISTERED_VEHICLE` | `NOT_FOUND` |
| `INVALID_FORMAT` | `INVALID_STRUCTURE` | `MALFORMED` |
| `LOOKUP_ERROR` / `DATABASE_UNAVAILABLE` | `DATABASE_UNAVAILABLE` | `ERROR` |
| `OCR_EXTRACTION_FAILED` | `OCR_EXTRACTION_FAILED` | `ERROR` |
| Any unrecognized value | `UNKNOWN_STATUS` | `ERROR` |

4. **Standardized 6-Field Contract (`ResultService`):** Emits strictly `registration_number`, `classification`, `verification_status`, `message`, `timestamp` (UTC ISO-8601), and `correlation_id` — **never** owner names, addresses, or phone numbers.

### Dataset Provenance & Limitations (`SVV_Person2/data/README.md`)

- **Source & Generation:** Derived from `India_VAHAN_Dataset.csv` (`mitansh-shroff/vahaan-vehicle-registration-dashboard`) using seed `42`, replacing raw IDs with synthetic Indian civilian-format registrations (`ACTIVE` ~80%, `EXPIRED` ~15%, `REVOKED` ~5%) tagged `data_source = GITHUB_SYNTHETIC`, `is_synthetic = TRUE`.
- **Current Supabase Count Observed in Live Verification:** `3,702` records (`2,993` `ACTIVE`, `527` `EXPIRED`, `182` `REVOKED`, `0` other; reconciled). These records are **synthetic prototype records**, not live VAHAN government data.

### Management Proxy Surface (`app/api/v1/endpoints/management.py`)

Protected by constant-time `X-Admin-Token` check against server `ADMIN_API_KEY`:
- Supports vehicle creation (`POST`), updates (`PATCH` with mandatory audit logging to `vehicle_audit_logs`), history (`GET`), legacy capped list (`GET /vehicles`), paginated list with exact count (`GET /vehicles/paginated`), and reconciled exact counts (`GET /vehicles/stats`).

---

## 3. Person 3 — Privacy & Cryptographic Security (`SVV_Person3`, Port `8002`)

`SVV_Person3` wraps Person 2's upstream verification in cryptographic selective disclosure and emits the frozen Pydantic contract `Person4VerificationOutput` (`contract_version = "SVV-P3-P4-v1.0"`).

### Fail-Closed Startup & Decision Preservation

- **Startup Key Validation (`svv_person3/main.py`):** Refuses to start if `SVV_HMAC_SECRET_KEY` or `SVV_AUDIT_AES_KEY` (32 bytes / 256 bits) is missing or malformed (`ConfigurationError`).
- **Decision Preservation:** Runtime checks raise `DecisionPreservationError` if Person 3 alters Person 2's `classification`, `verification_status`, `message`, `timestamp`, or `correlation_id`.

### Cryptographic Primitives Implemented

1. **Keyed Protected Identifier (`svv_person3/crypto/hashing.py`):**
   - Computes `HMAC-SHA-256(SVV_HMAC_SECRET_KEY, canonical_plate)` under `domain_version = "SVV-VEHICLE-ID-v1"`.
   - Emits a 64-character lowercase hexadecimal digest (`bytes32` compatible).
   - *Linkability disclosure:* Stable pseudonyms allow de-duplication/lookup for the same vehicle under the same key, so unlinkability across multiple queries is **not** claimed.
2. **Salted SHA-256 Session Commitment (`svv_person3/crypto/commitment.py`):**
   - Canonical serialized string (`commitment_version = "SVV-COMMITMENT-v1"`):
     `SVV-COMMITMENT-v1|reg={norm}|status={status}|class={class}|nonce={nonce}|ts={canonical_ts}|salt={salt_hex}`
   - Uses a fresh 256-bit random salt (`secrets.token_hex(32)`) and standard `SHA-256` (output as 64 lowercase hex characters without `"0x"`).
3. **Persistent Single-Use Session Nonces (`svv_person3/crypto/nonce_manager.py`):**
   - Generates 128-bit random hex nonces (`32` lowercase hex chars).
   - Persisted in SQLite `session_nonces` table (`data/nonces.db`) using `PRAGMA journal_mode=WAL` and `BEGIN IMMEDIATE` transactions with configurable TTL (`SVV_NONCE_TTL_SECONDS=300`) so cross-process replay attacks are blocked atomically.
4. **Authenticated Audit Encryption (`svv_person3/crypto/encryption.py`):**
   - Encrypts authorized audit recovery metadata (`plate`, `salt`, `correlation_id`) using **`AES-256-GCM`** with a fresh independent 96-bit random IV (`24` hex chars), `128-bit` authentication tag (`32` hex chars), and associated authenticated data (`aad_present: true`).
5. **Plate Masking & Ineligible Outcome Suppression:**
   - Exposes masked display strings (`e.g. KA 01 •••• 1234`, `WB •••• 38`).
   - Suppresses `protected_identifier`, `commitment`, and `audit_encryption` (`null`) and sets `masked_plate = "UNAVAILABLE (...)"` on `OCR_EXTRACTION_FAILED`, `INVALID_STRUCTURE`, `SYSTEM_ERROR`, `DATABASE_UNAVAILABLE`, and `UNKNOWN_STATUS`.

### Critical Cryptographic Clarification (Non-ZKP Disclosure)

> **SHA-256 Commitments Are NOT Zero-Knowledge Proofs:**  
> Person 3's `SHA-256` commitment binds `(registration_number, verification_status, classification, nonce, timestamp, salt)` into a tamper-evident hash digest. It proves **preimage integrity, non-mutation since anchoring, and nonce freshness** if the authorized preimage is revealed for verification (`checkCommitment` / audit check). It is **not** a zk-SNARK, zk-STARK, or interactive zero-knowledge proof; verifying the preimage requires disclosing the committed inputs to the verifier/auditor checking the hash.

---

## 4. Person 4 — Blockchain Proof Registry & 2-of-3 Multisig Governance (`SVV_Person4`, Port `8004`)

`SVV_Person4` implements Solidity smart contracts (OpenZeppelin v5.6.1, Solidity `0.8.28`) and an authenticated Node.js / Ethers.js v6 HTTP bridge (`src/server/bridgeServer.js`).

### Smart Contracts (`SVV_Person4/contracts/`)

1. **`VerificationProofRegistry.sol`:**
   - Stores `ProofRecord`: `verificationId` (`bytes32`), `commitmentHash` (`bytes32`), `submittedBy`, `registeredAt`, `revoked`, `revokedAt`, `revokedBy`, `revocationReasonCode`.
   - Rejects duplicate `verificationId` (`ProofAlreadyExists`) and duplicate `commitmentHash` (`CommitmentAlreadyRegistered`), enforces role checks (`DEFAULT_ADMIN_ROLE`, `RTO_ADMIN_ROLE`, `VERIFIER_ROLE`), and restricts governance-driven registration/revocation (`OnlyGovernanceAllowed`) when routed through `MultisigGovernance`.
   - Provides read/verify functions: `verifyProof`, `checkCommitment`, `getProof`, `proofExists`, `isRevoked`, `isCommitmentRegistered`, and `computeSha256`.
   - **Privacy Guarantee:** Stores zero raw registration numbers, owner PII, images, or API keys.
2. **`MultisigGovernance.sol`:**
   - Enforces **2-of-3 multisignature threshold approval** (`APPROVAL_THRESHOLD = 2`, `REQUIRED_APPROVERS_COUNT = 3`) across **3 distinct non-zero approver addresses** (`_approvers[3]`).
   - Proposal expiry bounds: `MIN_EXPIRY_DURATION = 60s`, `MAX_EXPIRY_DURATION = 30 days`.
   - Domain-separated `operationHash` binds approvers to exact operation type (`REGISTER_PROOF` or `REVOKE_PROOF`), `verificationId`, `commitmentHash`, and `reasonCode`.
   - Enforces `PROPOSER_ROLE`, `APPROVER_ROLE`, `DEFAULT_ADMIN_ROLE`, `ReentrancyGuard`, and `Checks-Effects-Interactions`.
   - Prevents proposer self-counting, duplicate same-approver signatures, execution with `< 2` approvals, replay of executed operations, and mutation/execution of expired or cancelled proposals.

### Person 3 -> Person 4 Deterministic Derivation (`SVV-P3-P4-v1.0` Mapping)

Because Person 3 does not output a `bytes32 verification_id` natively, `SVV_Person4`'s `person3Adapter.js` derives non-sensitive `bytes32` keys strictly excluding `registration_number`:

```text
verification_id = keccak256(utf8("SVV-VERIFICATION-ID-v1|" + correlation_id + "|" + protected_identifier + "|" + session_nonce))
proposal_nonce  = keccak256(utf8("SVV-PROPOSAL-NONCE-v1|" + verification_id + "|" + session_nonce))
```

And preserves Person 3's 64-hex `SHA-256` commitment verbatim by prepending `"0x"` (never re-hashing with Keccak-256). Only eligible records (`contract_version === "SVV-P3-P4-v1.0"`, `classification === "VALID_VEHICLE"`, `verification_status === "VALID"`, valid `protected_identifier` + non-zero `SHA-256` commitment + `nonce.is_consumed === true` and non-expired) can create proposals.

### Bridge Server (`SVV_Person4/src/server/bridgeServer.js`, Port `8004`)

- Authenticates internal Gateway calls via constant-time `X-Person4-API-Key` header validation (no public/CORS access from browser).
- Validates strict allowlisted EVM state inputs, strips sensitive secrets/keys from all logs/responses, maps explicit `approverSlot` (`1 | 2 | 3`) strictly to server-side configured local Hardhat signers inside `.env`, and executes readback verification after mining receipt confirmation (`status === 1`).

### Local Hardhat Testing vs. Production Blockchain Deployment

| Aspect | Local Prototype Implementation (`SVV_Person4`) | Production Deployment Requirements (Out of Current Scope) |
| :--- | :--- | :--- |
| **Network** | Ephemeral local Hardhat JSON-RPC node (`http://127.0.0.1:8545`, `chainId = 31337`). State resets whenever the Hardhat node stops. | Persistent permissioned EVM consortium (e.g., Besu/Quorum) or audited public/L2 network with durable validators. |
| **Key Custody** | Signer private keys loaded in backend/bridge `.env` exclusively for local Hardhat testing. | HSM / KMS / hardware wallet or independent approver client EIP-712 / MetaMask signing so each RTO approver controls their own private key custody. |
| **Bridge Trust Model** | Single Gateway -> Person 4 HTTP bridge holds local approver signers after verifying server-side user sessions. | Decentralized client-side wallet signatures verified directly on-chain by `MultisigGovernance`. |
| **Current Live Flag** | `PERSON4_ENABLED=false` (historical Block `41` evidence preserved read-only). | Controlled rollout only after key management, network RPC failover, and monitoring are provisioned. |

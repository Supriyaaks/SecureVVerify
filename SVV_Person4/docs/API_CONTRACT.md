# API Contract — Person 3 to Person 4 Integration (`SVV-P3-P4-v1.0`)

This contract is derived directly from inspecting `SVV_Person3` (`svv_person3/api/router.py`, `svv_person3/api/schemas.py`, `svv_person3/models/person2_contract.py`, `svv_person3/models/person4_contract.py`, `svv_person3/models/proof_models.py`, and `svv_person3/crypto/commitment.py`).

## 1. Person 3 HTTP API Endpoints

Base URL (configurable via `PERSON3_API_BASE_URL`, default `http://127.0.0.1:8002`):

| Method | Path | Request Schema | Response Schema |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/privacy/verify/manual` | `ManualVerificationRequest` | `Person4VerificationOutput` (`200 OK`) |
| `POST` | `/api/v1/privacy/verify/ocr` | `OCRVerificationRequest` | `Person4VerificationOutput` (`200 OK`) |
| `GET` | `/health` (or `/api/v1/privacy/health`) | — | `HealthResponse` (`200 OK`) |
| `GET` | `/ready` (or `/api/v1/privacy/ready`) | — | `ReadinessResponse` (`200 OK` / `503`) |

### Request Schemas (`extra="forbid"`)

**`ManualVerificationRequest`**
- `registration_number` (`string`, required): Vehicle registration plate string.

**`OCRVerificationRequest`**
- `registration_number` (`string`, required): OCR-extracted plate string.
- `confidence_score` (`number | null`, optional, `0.0 <= x <= 1.0`)
- `image_id` (`string | null`, optional)

### Person 3 HTTP Error Responses

Person 3 raises FastAPI `HTTPException` JSON payloads (`{"detail": "..."}`):
- `422 Unprocessable Entity`: Request schema validation error.
- `500 Internal Server Error`: Cryptographic privacy, nonce, or configuration failure.
- `502 Bad Gateway`: Upstream Person 2 connection error, malformed JSON/schema, or non-success HTTP status.
- `503 Service Unavailable`: Privacy pipeline uninitialized or upstream Person 2 unhealthy (`/ready`).
- `504 Gateway Timeout`: Upstream Person 2 request timed out.

## 2. Person 3 Output Schema (`Person4VerificationOutput`)

Top-level fields (`extra="forbid"`, `frozen=True`):

1. `contract_version` (`string`, required): Must equal `"SVV-P3-P4-v1.0"`.
2. `person2_response` (`object`, required): Verbatim 6-field Person 2 result:
   - `registration_number` (`string`, required): **SENSITIVE — MUST NEVER BE SENT TO BLOCKCHAIN OR LOGGED BY PERSON 4.**
   - `classification` (`string`, required): One of:
     - Confirmed vehicle decisions: `"VALID_VEHICLE"`, `"INVALID_REGISTRATION"`, `"REVOKED_REGISTRATION"`, `"UNREGISTERED_VEHICLE"`
     - Ineligible outcomes: `"OCR_EXTRACTION_FAILED"`, `"SYSTEM_ERROR"`, `"DATABASE_UNAVAILABLE"`, `"UNKNOWN_STATUS"`, `"INVALID_STRUCTURE"`
   - `verification_status` (`string`, required): One of `"VALID"`, `"INVALID"`, `"NOT_FOUND"`, `"MALFORMED"`, `"ERROR"`.
   - `message` (`string`, required)
   - `timestamp` (`string`, required): Timezone-aware ISO-8601 string (must include UTC offset or `'Z'`).
   - `correlation_id` (`string`, required): Non-empty UUIDv4 / correlation identifier.
3. `masked_plate` (`string`, required): Privacy-preserving masked string (e.g., `"KA 01 •••• 1234"` or `"UNAVAILABLE (...)"`).
4. `proof_metadata` (`object`, required):
   - `protected_identifier` (`object | null`):
     - `protected_identifier` (`string`): 64 lowercase hex characters (`HMAC-SHA-256`, `domain_version: "SVV-VEHICLE-ID-v1"`).
     - `algorithm` (`"HMAC-SHA-256"`), `domain_version` (`"SVV-VEHICLE-ID-v1"`).
   - `commitment` (`object | null`):
     - `commitment_hash` (`string`): **64 lowercase hex characters without `"0x"` prefix** (`^[0-9a-f]{64}$`).
     - `algorithm` (`"SHA-256"`), `commitment_version` (`"SVV-COMMITMENT-v1"`), `canonical_timestamp` (UTC RFC 3339), `salt_hex` (`string | null`).
   - `nonce` (`object | null`):
     - `session_nonce` (`string`): 32 lowercase hex characters (`^[0-9a-f]{32}$`).
     - `is_consumed` (`boolean`): Must be `true` to prove atomic SQLite nonce consumption.
     - `created_at`, `expires_at`, `consumed_at` (`string | null`).
   - `audit_encryption` (`object | null`):
     - `algorithm` (`"AES-256-GCM"`), `iv` (24 hex), `tag` (32 hex), `ciphertext` (even hex), `aad_present` (`boolean`).
5. `blockchain_record` (`object`, required): Placeholder initially set to `confirmation_status: "PENDING"`, `is_confirmed: false`, `transaction_hash: null`, `block_number: null`.

## 3. Person 3 -> Person 4 Mapping & Documented Schema Gaps

### Commitment Hash Mapping (SHA-256 Preserved Verbatim)
- Person 3 computes `SHA-256("SVV-COMMITMENT-v1|reg=...|status=...|class=...|nonce=...|ts=...|salt=...")` and outputs 64 lowercase hex characters **without** `"0x"`.
- Person 4 validates `/^[0-9a-f]{64}$/` (case-insensitive, normalized to lowercase), rejects all-zero commitments, and prepends `"0x"` to form the exact 32-byte `bytes32` passed to `VerificationProofRegistry` / `MultisigGovernance`.
- **Never re-hashed**, **never replaced with Keccak-256**, and **not a Zero-Knowledge Proof**.

### Documented Gap: Missing `verification_id` in Person 3 Output
- Person 3 (`SVV-P3-P4-v1.0`) does not emit a `bytes32 verification_id` field.
- Rather than inventing an upstream field or mutating Person 3, Person 4 derives a deterministic `bytes32` identifier strictly from **non-sensitive** Person 3 fields:
  ```text
  verification_id = keccak256(utf8("SVV-VERIFICATION-ID-v1|" + correlation_id + "|" + protected_identifier + "|" + session_nonce))
  proposal_nonce  = keccak256(utf8("SVV-PROPOSAL-NONCE-v1|" + verification_id + "|" + session_nonce))
  ```
- `person2_response.registration_number` is **excluded** from all on-chain inputs, identifiers, and logs.

### Eligibility Policy for On-Chain Proof Registration
Person 4 rejects on-chain registration (`blockchain_status: "NOT_SUBMITTED"`) unless **all** of the following hold:
1. `contract_version === "SVV-P3-P4-v1.0"`
2. `person2_response.classification === "VALID_VEHICLE"` and `person2_response.verification_status === "VALID"` (rejects `INVALID_REGISTRATION`, `REVOKED_REGISTRATION`, `UNREGISTERED_VEHICLE`, `OCR_EXTRACTION_FAILED`, `SYSTEM_ERROR`, `DATABASE_UNAVAILABLE`, `UNKNOWN_STATUS`, `INVALID_STRUCTURE`)
3. `proof_metadata.protected_identifier.protected_identifier` is present (64 hex)
4. `proof_metadata.commitment.commitment_hash` is present (64 hex, non-zero) and `algorithm === "SHA-256"`
5. `proof_metadata.nonce` is present with `is_consumed === true` and `expires_at` (if provided) has not elapsed

## 4. Person 4 Integration Response Schema

```json
{
  "verification_id": "0x...",
  "correlation_id": "uuid-v4",
  "masked_plate": "KA 01 •••• 1234",
  "upstream_classification": "VALID_VEHICLE",
  "upstream_verification_status": "VALID",
  "blockchain_status": "NOT_SUBMITTED | PROPOSAL_PENDING | AWAITING_APPROVALS | READY_FOR_EXECUTION | TRANSACTION_SUBMITTED | CONFIRMED | FAILED",
  "commitment_hash": "0x...",
  "proposal_id": "0x... | null",
  "operation_hash": "0x... | null",
  "approval_count": 0,
  "required_approvals": 2,
  "transaction_hash": "0x... | null",
  "block_number": 12,
  "transaction_confirmed": false,
  "error_code": "string | null",
  "message": "Human-readable status message"
}
```

### Status Semantics
- `NOT_SUBMITTED`: Person 3 verification ineligible, malformed, unavailable, or rejected before proposal submission.
- `PROPOSAL_PENDING`: Registration proposal created (`approval_count = 0`).
- `AWAITING_APPROVALS`: `0 < approval_count < 2`; cannot execute yet.
- `READY_FOR_EXECUTION`: `approval_count >= 2`; ready for `executeProposal`.
- `TRANSACTION_SUBMITTED`: Execution transaction submitted with `transaction_hash`, awaiting receipt confirmation (`transaction_confirmed: false`).
- `CONFIRMED`: Receipt obtained with `status === 1` AND on-chain commitment verified (`transaction_confirmed: true`).
- `FAILED`: Proposal expired/cancelled, execution reverted, RPC failure, or confirmation timeout (`transaction_confirmed: false`).

## 5. Timeouts, Retries & Error Handling

- **Person 3 HTTP calls:** Configurable timeout (`PERSON3_TIMEOUT_MS`, default `15000ms`) via `AbortController`. Connection failures (`PERSON3_UNAVAILABLE`), timeouts (`PERSON3_TIMEOUT`), HTTP errors (`PERSON3_HTTP_ERROR`), and invalid JSON/schema (`PERSON3_INVALID_RESPONSE`) return `NOT_SUBMITTED` or `FAILED` cleanly without submitting anything on-chain.
- **Idempotency & Safe Retries:** Because `verification_id` and `proposal_nonce` are deterministically derived from `(correlation_id, protected_identifier, session_nonce)`, Person 4 checks `registryService.proofExists(verification_id)`, `registryService.isCommitmentRegistered(commitmentHash)`, and existing proposal state (`governanceService.getProposal`) before submitting new transactions. If a previous transaction hash is in `TRANSACTION_SUBMITTED` (unknown confirmation state), callers inspect `transactionManager.getTransactionStatus(txHash)` rather than blindly resubmitting.

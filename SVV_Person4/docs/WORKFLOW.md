# Workflow — SecureVVerify Person 4 (Phase 6 — End-to-End)

## Complete End-to-End Workflow (Persons 1–3 -> Person 4)

1. **Input / OCR / Registry Check (Persons 1–2):** Vehicle plate is entered manually or extracted via OCR and verified against the vehicle registry by Person 2.
2. **Privacy & Cryptography (Person 3, `:8002`):** Person 3 receives manual (`/api/v1/privacy/verify/manual`) or OCR (`/api/v1/privacy/verify/ocr`) requests, calls Person 2, consumes an atomic SQLite session nonce, derives HMAC-SHA-256 `protected_identifier`, computes salted SHA-256 `commitment_hash` (64 hex without `0x`), encrypts AES-256-GCM audit payload, and returns `Person4VerificationOutput` (`SVV-P3-P4-v1.0`).
3. **Ingestion & Eligibility Gate (Person 4 `Person3Adapter` + `IntegrationWorkflowService`):**
   - Validates `SVV-P3-P4-v1.0` schema, timezone-aware timestamp, and `correlation_id`.
   - Rejects (`NOT_SUBMITTED`) if `classification !== "VALID_VEHICLE"` or `verification_status !== "VALID"`, if `commitment` or `protected_identifier` is missing, or if `nonce` is unconsumed or expired.
   - Extracts exact SHA-256 commitment bytes (`"0x" + commitment_hash`) without re-hashing.
   - Derives non-sensitive deterministic `verification_id` and `proposal_nonce` from `(correlation_id, protected_identifier, session_nonce)`.
   - Checks on-chain duplicates (`proofExists`, `isCommitmentRegistered`).
4. **2-of-3 Multisignature Registration (Separated Operations):**
   - `initiateRegistrationProposal`: `PROPOSER_ROLE` creates proposal (`PROPOSAL_PENDING`, `approval_count: 0`). Retrying reuses an active proposal instead of creating duplicates.
   - `submitApproval` (#1): First distinct approver approves (`AWAITING_APPROVALS`, `approval_count: 1`). Premature execution reverts (`FAILED`).
   - `submitApproval` (#2): Second distinct approver approves (`READY_FOR_EXECUTION`, `approval_count: 2`).
   - `executeApprovedRegistration`: Submits execution (`TRANSACTION_SUBMITTED`), awaits receipt (`status === 1`), verifies `registryService.checkCommitment`, and returns `CONFIRMED` (`transaction_confirmed: true`).

## Standalone Revocation Workflow

Controlled proof revocations continue to execute exclusively through `GovernanceService` (`proposeProofRevocation` -> 2 distinct approvals -> `executeProposal`), preserving historical proof records on-chain.

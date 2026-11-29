# Architecture — SecureVVerify Person 4 (Phase 6 — Integration Complete)

## End-to-End Component Architecture

```text
[Person 1: OCR] -> [Person 2: Vehicle Registry] -> [Person 3: Privacy & Crypto API (FastAPI :8002)]
                                                              |
                                                 SVV-P3-P4-v1.0 (HTTPS/HTTP JSON)
                                                              |
                                                              v
                                      [Person 4: Person3Adapter & IntegrationWorkflowService]
                                        ├── Validates schema, eligibility, commitment, nonce
                                        ├── Derives deterministic non-sensitive verificationId
                                        └── Routes via GovernanceService (2-of-3 Multisig)
                                                              |
                                                              v
                                      [TransactionManager] -> [MultisigGovernance.sol]
                                                              | (after 2 distinct approvals)
                                                              v
                                                     [VerificationProofRegistry.sol]
```

## Person 4 Integration Modules

- [src/services/person3Adapter.js](file:///C:/Users/WCT/Documents/SVV_Person4/src/services/person3Adapter.js): HTTP client for Person 3 (`/api/v1/privacy/verify/manual`, `/api/v1/privacy/verify/ocr`, `/health`, `/ready`) with `AbortController` timeouts, strict `SVV-P3-P4-v1.0` validation, and zero logging of `registration_number`.
- [src/services/integrationWorkflow.js](file:///C:/Users/WCT/Documents/SVV_Person4/src/services/integrationWorkflow.js): Enforces upstream eligibility (`VALID_VEHICLE` / `VALID`, consumed non-expired nonce, valid non-zero 64-hex SHA-256 commitment), derives deterministic `bytes32 verification_id` without raw plates, orchestrates separate proposal -> approval 1 -> approval 2 -> execution steps, guards against duplicate/unknown-status retries, and confirms on-chain commitment state after `receipt.status === 1`.
- [docs/API_CONTRACT.md](file:///C:/Users/WCT/Documents/SVV_Person4/docs/API_CONTRACT.md): Authoritative schema mapping between Person 3 (`SVV-P3-P4-v1.0`) and Person 4.

## Privacy & Security Boundaries

1. **Zero Raw PII On-Chain:** `person2_response.registration_number` is never passed to `VerificationProofRegistry`, `MultisigGovernance`, event logs, or error objects.
2. **2-of-3 Threshold Preserved:** Registration proposals created by `IntegrationWorkflowService` always require 2 distinct authorized approver wallets before execution; no single signer or adapter bypasses multisig.
3. **Truthful Confirmation:** `transaction_confirmed: true` and `blockchain_status: "CONFIRMED"` are returned only after `receipt.status === 1` and on-chain `checkCommitment().isValid === true`.
4. **Remaining Risks:** Live testing against Person 3 (`http://127.0.0.1:8002`) verified real schema compatibility and rejection of `UNREGISTERED_VEHICLE`; live anchoring of a `VALID_VEHICLE` record from Person 2's database requires a valid seeded vehicle record in Person 2 and production KMS/HSM key custody for the 3 approver wallets.

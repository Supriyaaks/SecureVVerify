# Algorithms & Cryptographic Mechanisms — SecureVVerify Person 4 (Phase 6)

## 1. SHA-256 Commitment Preservation (Person 3 -> Person 4)
- Person 3 generates a 64-hex SHA-256 digest over `"SVV-COMMITMENT-v1|reg=...|status=...|class=...|nonce=...|ts=...|salt=..."` and omits the `"0x"` prefix.
- Person 4 validates the 64-hex non-zero format and prepends `"0x"` to pass the exact 32-byte digest into Solidity `bytes32` without re-hashing.
- SHA-256 commitments provide integrity anchoring upon opening—they are **not** encryption and **not** Zero-Knowledge Proofs.

## 2. Deterministic Non-Sensitive Identifier Derivation (Keccak-256)
- Because `SVV-P3-P4-v1.0` does not emit a `bytes32 verification_id`, Person 4 computes:
  - `verification_id = keccak256(utf8("SVV-VERIFICATION-ID-v1|" + correlation_id + "|" + protected_identifier + "|" + session_nonce))`
  - `proposal_nonce = keccak256(utf8("SVV-PROPOSAL-NONCE-v1|" + verification_id + "|" + session_nonce))`
- Uses only non-sensitive cryptographic references (`correlation_id`, HMAC ID, consumed nonce), never `registration_number`.

## 3. 2-of-3 Threshold Multisignature Approval
- `IntegrationWorkflowService` enforces separate proposal creation, two distinct approver confirmations, and threshold-gated execution in `MultisigGovernance`.

## 4. Role-Based Access Control & Direct-Bypass Prevention
- Enforced on-chain in `VerificationProofRegistry` (`VERIFIER_ROLE`, `RTO_ADMIN_ROLE`, `DEFAULT_ADMIN_ROLE`, `OnlyGovernanceAllowed`) and `MultisigGovernance` (`PROPOSER_ROLE`, 3-slot `APPROVER_ROLE`).

## 5. Nonce, Replay & Retry Idempotency
- Upstream SQLite atomic nonce consumption (`is_consumed: true`, non-expired) is verified before proposal creation.
- On-chain `executedOperations`, `activeProposalForOperation`, and `ProofAlreadyExists` / `CommitmentAlreadyRegistered` block duplicates and replays.
- Off-chain `_submittedExecutionTxs` and `TransactionManager.idempotencyKey` inspect `getTransactionStatus` before resubmitting unknown transactions.

## 6. Event-Based Audit & Deduplication
- `EventHistoryService` retrieves ABI-verified Registry and Governance logs with `txHash:logIndex` deduplication and `proposalId`-scoped filtering.

## 7. Receipt-Validated Transaction Confirmation
- Integration status transitions `NOT_SUBMITTED` -> `PROPOSAL_PENDING` -> `AWAITING_APPROVALS` -> `READY_FOR_EXECUTION` -> `TRANSACTION_SUBMITTED` -> `CONFIRMED` (only after `receipt.status === 1` and on-chain `checkCommitment().isValid === true`) or `FAILED`.

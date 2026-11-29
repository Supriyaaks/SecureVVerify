# SecureVVerify — Project Overview & System Architecture

> **Project Title:** SecureVVerify — Blockchain-Based Detection of Invalid Vehicle Numbers While Preserving Privacy  
> **Documentation Scope:** Implemented workspace architecture across `SVV_Person1`, `SVV_Person2`, `SVV_Person3`, `SVV_Person4`, and `SecureVVerify` (`backend/gateway` + `frontend`).

---

## 1. Project Overview

**SecureVVerify** is a modular, multi-service vehicle registration verification platform built to detect active (`VALID`), expired (`INVALID`), revoked (`REVOKED`), unregistered (`NOT_FOUND`), and malformed (`MALFORMED`) Indian vehicle registration numbers from either uploaded license-plate images (ANPR/OCR) or manual entry, while minimizing exposure of raw plate numbers and excluding owner Personally Identifiable Information (PII) across audit trails and on-chain storage.

### Problem Statement

Conventional vehicle-verification dashboards typically either:
1. Expose unmasked vehicle numbers, owner names, addresses, and query logs broadly across client UIs and logs, or
2. Allow single-administrator database mutations without cryptographic tamper-evidence or separation of duties.

SecureVVerify addresses both concerns by separating image extraction (Person 1), authoritative database verification (Person 2), cryptographic privacy transformation (Person 3), multisignature blockchain proof governance (Person 4), centralized authentication/RBAC/audit gating (SecureVVerify Gateway), and role-scoped React portals (Frontend).

### Core Objectives

1. **Automated & Manual Verification:** Extract Indian registration numbers from vehicle images using YOLOv8 + EasyOCR + a character verifier (`HSRPCharClassifier`), or validate manual syntax directly.
2. **Authoritative Registry Classification:** Verify normalized plate numbers against an authoritative vehicle registry (Supabase in live mode) without inventing vehicle records or exposing owner PII.
3. **Privacy-Preserving Cryptographic Metadata:** Produce keyed `HMAC-SHA-256` pseudonymous identifiers (`bytes32`), salted `SHA-256` session commitments, single-use replay-resistant nonces, `AES-256-GCM` audit ciphertexts, and masked plate strings (`e.g. WB •••• 38`).
4. **Role Separation & 2-of-3 Multisignature Governance:** Enforce independent `VERIFIER`, `RTO_APPROVER` (Slots 1–3), and `RTO_ADMIN` roles through an HttpOnly JWT + CSRF Gateway and anchor eligible verification proofs on EVM smart contracts only after **2 distinct approver confirmations** plus authorized `RTO_ADMIN` execution.
5. **Truthful Operational State:** Keep blockchain settlement states strictly honest (`PENDING`, `NOT_SUBMITTED`, `PROPOSAL_PENDING`, `AWAITING_APPROVALS`, `READY_FOR_EXECUTION`, `TRANSACTION_SUBMITTED`, `CONFIRMED`, `FAILED`), gated cleanly by the server-side `PERSON4_ENABLED` feature flag.

### Project Scope & Boundaries

- **What SecureVVerify Validates:** Registration syntax conformance, registry standing (`ACTIVE`, `EXPIRED`, `REVOKED`, `UNREGISTERED`), cryptographic commitment integrity, nonce freshness, and smart-contract 2-of-3 multisig execution state.
- **Physical Cloning Boundary:** As an optical/registry/blockchain software system, SecureVVerify cannot by itself detect physical plate cloning where an unauthorized vehicle physically copies a valid vehicle's plate onto an identical make/model. Detecting physical cloning requires hardware/field controls (HSRP RFID/laser serial inspection, VIN matching, multi-camera toll geofencing).
- **Local Academic Prototype Environment:** Blockchain components run against an ephemeral local Hardhat EVM node (`chainId = 31337`), the Supabase `vehicles` table holds `3,702` synthetic India-VAHAN-derived records (`data_source = GITHUB_SYNTHETIC`, `is_synthetic = TRUE`), and `PERSON4_ENABLED` defaults to `false` for normal read-only/off-chain operation unless controlled blockchain integration is explicitly enabled.

---

## 2. System Architecture & Component Interactions

### High-Level Service Topology

```text
+-------------------------------------------------------------------------+
| React 19 + TypeScript Frontend (Vite Dev :5173 -> Proxy /api/v1/gateway)|
|  - Public Landing / Login (/login, /login/approver, /register)          |
|  - Verifier Portal (/verifier/*)                                        |
|  - RTO Admin Portal (/admin/*)                                          |
|  - RTO Approver Console (/approver/*)                                   |
+------------------------------------+------------------------------------+
                                     | HttpOnly Cookie (svv_access_token)
                                     | + Double-Submit CSRF (svv_csrf_token)
                                     v
+-------------------------------------------------------------------------+
| SecureVVerify Auth, Session & Audit Gateway (FastAPI :8003, gateway.db) |
|  - /auth/*        Users, Bcrypt Hashes, Session Revocation, CSRF        |
|  - /verify/*      Orchestrates Person 1 -> Person 3; logs masked audit  |
|  - /admin/*       Analytics, Reports, Users, Person 2 Admin Proxy       |
|  - /governance/*  2-of-3 Slot Alignment, Approve, Execute, Proof Check  |
+----+--------------------+--------------------+---------------------+----+
     |                    |                    |                     |
     | Multipart Image    | JSON Verify        | X-Admin-Token       | X-Person4-API-Key
     | (OCR only)         | (Manual / OCR)     | (Admin Proxy)       | (when PERSON4_ENABLED=true)
     v                    v                    v                     v
+------------+     +--------------+     +---------------+     +------------------------+
| Person 1   |     | Person 3     |     | Person 2      |     | Person 4 Bridge        |
| ANPR / OCR |     | Privacy API  |     | Vehicle DB    |     | Node.js HTTP (:8004)   |
| FastAPI    |     | FastAPI      |---->| FastAPI       |     | + Ethers.js v6         |
| (:8000)    |     | (:8002)      |     | (:8001)       |     +-----------+------------+
+------------+     +------+-------+     +-------+-------+                 |
                          |                     |                         | JSON-RPC
                          v                     v                         v
                   +--------------+     +---------------+     +------------------------+
                   | data/        |     | Supabase      |     | Local Hardhat Node     |
                   | nonces.db    |     | vehicles &    |     | (:8545, chainId 31337) |
                   | (SQLite WAL) |     | audit_logs    |     | - VerificationProof-   |
                   +--------------+     +---------------+     |   Registry.sol         |
                                                              | - MultisigGovernance   |
                                                              +------------------------+
```

### Interaction Sequence: End-to-End Verification & Multisig Proof Registration

```mermaid
sequenceDiagram
    autonumber
    actor Verifier
    actor Approver1 as RTO Approver Slot 1
    actor Approver2 as RTO Approver Slot 2
    actor Admin as RTO Admin
    participant UI as Frontend (:5173)
    participant GW as Gateway (:8003)
    participant P1 as Person 1 ANPR (:8000)
    participant P3 as Person 3 Privacy (:8002)
    participant P2 as Person 2 Registry (:8001)
    participant P4 as Person 4 Bridge (:8004)
    participant EVM as Hardhat EVM (:8545)

    Verifier->>UI: Upload image or enter plate
    UI->>GW: POST /api/v1/gateway/verify/ocr or /manual
    opt Image OCR Flow
        GW->>P1: POST /anpr/recognize (image)
        P1-->>GW: plate_text, confidences, bbox
    end
    GW->>P3: POST /api/v1/privacy/verify/ocr or /manual
    P3->>P2: POST /api/v1/verify/ocr or /verify
    P2-->>P3: 6-field VerificationReport
    P3-->>GW: Person4VerificationOutput (masked_plate, HMAC ID, SHA-256 commitment, consumed nonce, AES audit payload)
    opt PERSON4_ENABLED=true AND VALID_VEHICLE + consumed nonce
        GW->>P4: POST /api/v1/blockchain/proposals/register
        P4->>EVM: MultisigGovernance.proposeProofRegistration(...)
        EVM-->>P4: proposalId, operationHash, txHash
        P4-->>GW: PROPOSAL_PENDING
    end
    GW-->>UI: Masked verification result + blockchain status

    Approver1->>UI: Sign in at /login/approver -> Approve proposal
    UI->>GW: POST /api/v1/gateway/governance/proposals/{id}/approve
    GW->>P4: POST .../approve (approverSlot: 1)
    P4->>EVM: approveProposal (Signer Slot 1)
    EVM-->>P4: AWAITING_APPROVALS (1/2)

    Approver2->>UI: Sign in at /login/approver -> Approve proposal
    UI->>GW: POST /api/v1/gateway/governance/proposals/{id}/approve
    GW->>P4: POST .../approve (approverSlot: 2)
    P4->>EVM: approveProposal (Signer Slot 2)
    EVM-->>P4: READY_FOR_EXECUTION (2/2)

    Admin->>UI: Execute ready proposal on /admin/governance
    UI->>GW: POST /api/v1/gateway/governance/proposals/{id}/execute
    GW->>P4: POST .../execute
    P4->>EVM: executeProposal -> VerificationProofRegistry.registerProof(...)
    EVM-->>P4: Receipt status=1, blockNumber, ProofRegistered event
    P4-->>GW: CONFIRMED
```

### Architectural Invariants

1. **Zero Upstream Mutation:** Person 3 raises `DecisionPreservationError` if any output classification or status differs from Person 2's authoritative report. Gateway persists Person 3 and Person 2 outcomes faithfully and separates **Authoritative Vehicle Registry Counts** (Supabase via Person 2) from **Gateway Verification Attempt Analytics** (`verification_logs` in `gateway.db`).
2. **Server-Side Secret Containment:** The frontend never receives `ADMIN_API_KEY`, `PERSON4_API_KEY`, `GATEWAY_JWT_SECRET`, `SVV_HMAC_SECRET_KEY`, `SVV_AUDIT_AES_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or blockchain private keys.
3. **Zero Unmasked Plate Storage in Gateway or On-Chain:** Gateway's `VerificationLog` and `GovernanceAuditLog` store only `masked_plate` (e.g., `WB •••• 38`) and cryptographic metadata (`hmac_protected_id`, `sha256_commitment`, `session_nonce`, `verification_id`, `proposal_id`). Smart contracts receive strictly `bytes32` digests/IDs.
4. **Fail-Closed `PERSON4_ENABLED` Switch:** When `PERSON4_ENABLED=false` (current validated runtime configuration), normal verifications still complete through Persons 1, 2, and 3 and record `blockchain_status = "PENDING"`, while governance write/execute routes return `409 Conflict` and historical blockchain records remain viewable in read-only audit views.

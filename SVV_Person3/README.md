# SecureVVerify — Person 3: Privacy & Cryptographic Security Module

**Project Title:** SecureVVerify — Blockchain-Based Detection of Invalid Vehicle Numbers While Preserving Privacy  
**Assigned Role:** Person 3 — Privacy and Cryptographic Security  
**Workspace:** `C:\Users\WCT\Documents\SVV_Person3`  
**Current Phase:** Phase 1 — Foundation Setup ONLY (Planned components labeled accordingly)

---

## 1. Project Overview

SecureVVerify is a multi-tier privacy-preserving vehicle number verification platform designed to detect invalid, expired, revoked, or unregistered motor vehicles without exposing sensitive owner information (Personally Identifiable Information — PII) such as owner names, home addresses, phone numbers, or vehicle identification numbers (VINs).

The system integrates Automatic Number Plate Recognition (ANPR), Optical Character Recognition (OCR), authentic database state verification, cryptographic selective disclosure, and decentralized blockchain consensus audit trails.

---

## 2. Team Member Responsibilities & Module Boundaries

The project architecture is strictly divided into four distinct roles:

- **Person 1 — ANPR & OCR Module (Implemented):** Localizes license plates in vehicle imagery using YOLO and extracts alphanumeric character sequences using EasyOCR. Passes recognized plate text to Person 2.
- **Person 2 — Vehicle Database Verification & Classification Module (Implemented):** Validates registration syntax, queries authentic vehicle databases (Supabase / local repository), classifies vehicle standing into business categories, and generates standardized verification reports.
- **Person 3 — Privacy & Cryptographic Security Module (Current Scope - Phase 1 Foundation):** Protects sensitive vehicle data, derives keyed EVM-compatible protected identifiers, creates salted cryptographic commitments, enforces multi-process persistent replay-prevention nonces, applies AES-256-GCM authenticated encryption for audit recovery, and produces privacy-preserving verification contracts.
- **Person 4 — Blockchain, Smart Contracts, Governance & UI Module (Pending):** Implements EVM smart contracts (`RegistrationRegistry.sol`), 2-of-3 threshold multisignature governance policies, on-chain audit indexing, and verifier/admin user interfaces.

---

## 3. Person 3 Intended Architecture

Person 3 functions as an **isolated module with no direct Python imports from Person 1, Person 2, or Person 4**. It communicates strictly across documented data boundaries:

```
[Person 1: ANPR] ──(plate_text)──> [Person 2: DB Verification]
                                              │
                       (VerificationReport)   │
                                              v
                              +───────────────────────────────+
                              │     Person 3 (SVV_Person3)    │
                              │ ── Ingestion Adapter          │
                              │ ── Decision Preservation      │
                              │ ── [PLANNED] Persistent Nonce │
                              │ ── [PLANNED] HMAC bytes32 ID  │
                              │ ── [PLANNED] Salted Commit    │
                              │ ── [PLANNED] AES-256-GCM AEAD │
                              +───────────────────────────────+
                                              │
                      (SecureVerificationOutput)
                                              v
                              [Person 4: Blockchain & Ledger]
```

---

## 4. Person 2 Input Contract

Person 3 ingests the exact six-field data model emitted by Person 2's `ResultService` (`SVV_Person2/app/services/result_service.py`):

```json
{
  "registration_number": "KA01AB1234",
  "classification": "VALID_VEHICLE",
  "verification_status": "VALID",
  "message": "The vehicle registration is active and valid.",
  "timestamp": "2026-11-21T14:27:15.123456+00:00",
  "correlation_id": "3f9e984a-5b12-4c28-98e3-0c4a17921a99"
}
```

No additional fields (such as owner name, residential address, VIN, vehicle class, or expiry date) are returned by Person 2, and Person 3 never fabricates or assumes missing attributes.

---

## 5. Supported Person 2 Classifications and Statuses

Person 2 produces exactly eight classification outcomes across five verification statuses:

| Classification | Verification Status | Meaning / System Outcome |
| :--- | :--- | :--- |
| `VALID_VEHICLE` | `VALID` | Registration is active in the authentic vehicle ledger |
| `INVALID_REGISTRATION` | `INVALID` | Registration has expired |
| `REVOKED_REGISTRATION` | `INVALID` | Registration has been formally revoked |
| `UNREGISTERED_VEHICLE` | `NOT_FOUND` | Structurally valid plate syntax, but no record exists |
| `INVALID_STRUCTURE` | `MALFORMED` | Failed civilian plate format regular expression check |
| `SYSTEM_ERROR` | `ERROR` | Database connectivity failure or internal lookup error |
| `UNKNOWN_STATUS` | `ERROR` | Unrecognized status string returned by database |
| `OCR_EXTRACTION_FAILED` | `ERROR` | Missing, empty, or whitespace plate passed from OCR stage |

---

## 6. Decision Preservation Requirement

Person 3 must **never** modify, invert, or recalculate Person 2's verification decision.

To prevent optimization flags (such as `python -O`) from stripping checks, decision preservation is enforced via explicit runtime checks raising `DecisionPreservationError`:
- If Person 3's output `verification_status != person2_report.verification_status`, an exception is raised immediately.
- If Person 3's output `classification != person2_report.classification`, an exception is raised immediately.
- Original `message`, `source_timestamp`, and `correlation_id` are preserved verbatim.

---

## 7. Planned Cryptographic Components (Post-Phase 1)

*Note: The following cryptographic primitives are planned for subsequent phases and are NOT operational in Phase 1:*

1. **Keyed Protected Identifiers (`HMAC-SHA-256`):**
   - Algorithm: `HMAC-SHA-256(SVV_HMAC_SECRET_KEY, canonical_plate)`.
   - Produces a 32-byte deterministic pseudonym matching EVM `bytes32` (`0x` + 64 hex characters) for `RegistrationRegistry.sol`.
   - *Privacy Trade-off:* Stable identifier allows state lookup in key-value ledgers, but allows linkability across queries for the same vehicle over time.
2. **Salted Cryptographic Commitments (`SHA-256`):**
   - Canonical format: `SVV-COMMITMENT-v1|reg={norm}|status={status}|class={class}|nonce={nonce}|ts={canonical_ts}|salt={salt_hex}`.
   - Generates a fresh 256-bit random salt per session.
   - Binds the verification decision to the specific query session without revealing the raw plate publicly.
3. **Persistent Replay-Attack Prevention (Session Nonces):**
   - Cryptographically secure 128-bit random nonces (`secrets.token_hex(16)`).
   - 300-second freshness window.
   - Multi-process persistent SQLite storage (`data/nonces.db`) utilizing `WAL` mode and `BEGIN IMMEDIATE` atomic consumption updates.
4. **Authenticated Encryption (`AES-256-GCM`):**
   - Encrypts recoverable audit preimage (`plate`, `salt`, `correlation_id`).
   - Uses an independently generated 96-bit random IV (strictly NEVER derived from the session nonce).
   - Validates 128-bit authentication tag on decryption; rejects tampered ciphertexts.
5. **Selective Disclosure & Masking:**
   - Registration numbers masked for verifier view (e.g., `KA 01 •••• 1234`).
   - Log streams sanitized to prevent leakage of plates, keys, or salts.

---

## 8. Corrected OCR Failure and Invalid Input Handling

- **OCR Extraction Failure (`OCR_EXTRACTION_FAILED` or empty plate):**
  - Person 3 **suppresses** protected identifier generation (`protected_identifier = null`).
  - Person 3 **suppresses** vehicle commitment generation (`commitment_hash = null`).
  - Person 3 **suppresses** audit payload generation (`encrypted_audit_payload = null`).
  - Sets `masked_plate = "UNAVAILABLE (OCR FAILED)"`.
  - Preserves Person 2's `classification = "OCR_EXTRACTION_FAILED"` and `verification_status = "ERROR"`.
- **Invalid Registration Structure (`INVALID_STRUCTURE`):**
  - Does not generate a vehicle-specific identifier for malformed syntax.
- **Infrastructure / System Errors (`SYSTEM_ERROR`, `UNKNOWN_STATUS`):**
  - Preserves outcome verbatim; does not generate misleading proof metadata asserting real-world roadworthiness.

---

## 9. Scopes and Limitations of Commitment Verification

A successful commitment validation establishes:
- **Preimage Integrity:** Mathematical certainty that the revealed parameters match the published commitment digest.
- **Tamper Evidence:** Certainty that none of the committed attributes have changed since publication.
- **Session Freshness:** Proof that the evidence was bound to the single-use session nonce.

A successful commitment validation **DOES NOT** prove:
- **Database Authenticity:** Does not prove the central database was authentic or uncompromised when it generated the record.
- **Provenance Identity:** Does not verify Person 2's identity (requires asymmetric digital signatures).
- **Ground-Truth Reality:** If an incorrect record exists in the database, the commitment only verifies what the database reported.
- **Zero-Knowledge Property:** A hash commitment is not a zk-SNARK; selective disclosure requires revealing the preimage during verification.

---

## 10. Pending Blockchain Output Contract (Person 4 Interface)

In Person 3's output model (`SecureVerificationOutput`), blockchain fields remain strictly pending until Person 4 performs the relevant on-chain transaction:

- `blockchain_indexed_status`: `"PENDING_PERSON4_LOOKUP"`
- `blockchain_tx_reference`: `null`

Person 3 does not execute smart contracts or falsely claim on-chain validation has occurred.

---

## 11. Environment Configuration

Copy `.env.example` to `.env` inside `SVV_Person3`:

```bash
cp .env.example .env
```

Set appropriate configuration variables:
```env
SVV_HMAC_SECRET_KEY=  # At least 32 bytes (hex or base64 or raw string)
SVV_AUDIT_AES_KEY=   # Exactly 32 bytes (256 bits) for AES-256-GCM
SVV_NONCE_TTL_SECONDS=300
SVV_NONCE_DB_PATH=./data/nonces.db
PERSON2_API_URL=http://127.0.0.1:8001/api/v1/verify
```

---

## 12. Dependency Installation

Dependencies are declared in `requirements.txt`:
```bash
pip install -r requirements.txt
```

Pinned versions:
- `cryptography==50.0.2`
- `pydantic==2.14.1`
- `fastapi==0.162.0`
- `uvicorn==0.54.0`
- `httpx==0.28.1`
- `pytest==9.1.1`
- `python-dotenv==1.2.4`

---

## 13. How to Run Phase 1 Foundation Validation

Execute the Phase 1 foundation test suite:
```bash
pytest tests/test_phase1_foundation.py -v
```

This verifies:
1. All required Phase 1 directory trees and `__init__.py` files exist.
2. `requirements.txt` contains the approved dependency versions.
3. `.env.example` contains only placeholders.
4. `.gitignore` excludes sensitive `.env` and SQLite files.
5. `svv_person3.config` correctly validates key lengths, TTL bounds, and masks secrets in representations.

---

## 14. Security and Workspace Isolation Restrictions

- **Strict Workspace Boundary:** All code, tests, and configuration for Person 3 reside exclusively within `C:\Users\WCT\Documents\SVV_Person3`.
- **Read-Only Peer Modules:** Person 1 (`SVV_Person1`), Person 2 (`SVV_Person2`), and Person 4 (`SecureVVerify/contracts`, frontend) must remain completely untouched.
- **No Shared File Mutations:** No databases, credentials, or global configuration files outside `SVV_Person3` may be edited.
- **Phase 1 Limitation Notice:** No cryptographic operations, nonce storage tables, or API endpoints are active in Phase 1. Implementation proceeds only upon explicit authorization.

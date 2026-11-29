"""
Focused integration and security tests for:
- RTO_APPROVER role, slot uniqueness, wallet uniqueness, and anti-escalation
- Secure approver provisioning & replacement without overwriting RTO_ADMIN
- Multisig governance authorization (2 distinct approvers required; RTO_ADMIN & VERIFIER blocked from approving)
- Contract-to-wallet alignment blocking
- Gateway Person 4 proposal integration, redaction, timeout/failure resilience, and disabled fallback
- Idempotent v1 -> v2 SQLite migration preserving existing users and verification_logs rows

NOTE: Gateway tests use isolated temporary SQLite databases and httpx.MockTransport
for unit-isolated Person 3 / Person 4 HTTP simulation (live blockchain contract behavior
is separately tested against Hardhat EVM in SVV_Person4/test/BridgeServer.test.js).
"""

import json
import sqlite3
import uuid
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.gateway.bootstrap import ensure_rto_admin, ensure_rto_approvers, provision_rto_approver_slot
from backend.gateway.config import ApproverSlotConfig, GatewaySettings
from backend.gateway.database import CURRENT_SCHEMA_VERSION, create_gateway_engine, run_gateway_migrations
from backend.gateway.main import create_gateway_app
from backend.gateway.models import GovernanceAuditLog, User, VerificationLog
from backend.gateway.security import hash_password, mask_registration_plate


WALLET_1 = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
WALLET_2 = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
WALLET_3 = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"
ALT_WALLET = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65"


def _make_settings(tmp_path: Path, **overrides) -> GatewaySettings:
    db_path = tmp_path / "gateway_gov_test.db"
    approver_slots = {
        1: ApproverSlotConfig(
            slot=1,
            email="approver1@rto.gov.in",
            full_name="RTO Approver One",
            password="Approver1!Password",
            password_hash=None,
            wallet_address=WALLET_1,
        ),
        2: ApproverSlotConfig(
            slot=2,
            email="approver2@rto.gov.in",
            full_name="RTO Approver Two",
            password="Approver2!Password",
            password_hash=None,
            wallet_address=WALLET_2,
        ),
        3: ApproverSlotConfig(
            slot=3,
            email="approver3@rto.gov.in",
            full_name="RTO Approver Three",
            password="Approver3!Password",
            password_hash=None,
            wallet_address=WALLET_3,
        ),
    }
    defaults = dict(
        gateway_database_url=f"sqlite:///{db_path.as_posix()}",
        jwt_secret="test_gateway_jwt_secret_key_with_at_least_32_bytes_length",
        access_token_expire_minutes=60,
        max_session_hours=8,
        cookie_secure=False,
        person1_url="http://127.0.0.1:8000",
        person2_url="http://127.0.0.1:8001",
        person3_url="http://127.0.0.1:8002",
        person2_admin_api_key="server-side-test-admin-key",
        rto_admin_email="rto.admin@securevverify.gov.in",
        rto_admin_password="AdminPassword!2026",
        rto_admin_password_hash=None,
        rto_admin_full_name="Chief RTO Administrator",
        cors_origins=["http://localhost:5173"],
        upstream_timeout_seconds=5.0,
        person4_enabled=True,
        person4_base_url="http://127.0.0.1:8004",
        person4_api_key="test-person4-bridge-api-key-32bytes",
        person4_timeout_seconds=5.0,
        approver_slots=approver_slots,
    )
    defaults.update(overrides)
    return GatewaySettings(**defaults)


def _person3_payload(reg_num: str = "KA03AB1234", classification: str = "VALID_VEHICLE", v_status: str = "VALID", eligible: bool = True):
    corr = str(uuid.uuid4())
    return {
        "contract_version": "SVV-P3-P4-v1.0",
        "person2_response": {
            "registration_number": reg_num,
            "classification": classification,
            "verification_status": v_status,
            "message": f"Classification {classification}",
            "timestamp": "2026-11-27T05:00:00.000000+00:00",
            "correlation_id": corr,
        },
        "masked_plate": mask_registration_plate(reg_num, classification),
        "proof_metadata": {
            "protected_identifier": (
                {
                    "protected_identifier": "1" * 64,
                    "algorithm": "HMAC-SHA-256",
                    "domain_version": "SVV-VEHICLE-ID-v1",
                }
                if eligible
                else None
            ),
            "commitment": (
                {
                    "commitment_hash": "2" * 64,
                    "algorithm": "SHA-256",
                    "commitment_version": "SVV-COMMITMENT-v1",
                    "canonical_timestamp": "2026-11-27T05:00:00.000000Z",
                    "salt_hex": None,
                }
                if eligible
                else None
            ),
            "nonce": {
                "session_nonce": "3" * 32,
                "is_consumed": True,
                "created_at": "2026-11-27T04:59:59.000000Z",
                "expires_at": "2026-11-27T05:04:59.000000Z",
                "consumed_at": "2026-11-27T05:00:00.000000Z",
            },
            "audit_encryption": {
                "algorithm": "AES-256-GCM",
                "iv": "4" * 24,
                "tag": "5" * 32,
                "ciphertext": "abcdef123456",
                "aad_present": True,
            },
        },
        "blockchain_record": {
            "confirmation_status": "PENDING",
            "transaction_hash": None,
            "block_number": None,
            "contract_address": None,
            "audit_record_reference": None,
            "is_confirmed": False,
        },
    }


def _login(client: TestClient, email: str, password: str, portal_role: str):
    r = client.post(
        "/api/v1/gateway/auth/login",
        json={"email": email, "password": password, "portal_role": portal_role},
    )
    assert r.status_code == 200, r.text
    return r.json()


def test_rto_approver_rbac_slot_wallet_uniqueness_and_anti_escalation(tmp_path: Path):
    cfg = _make_settings(tmp_path, person4_enabled=False)
    app = create_gateway_app(settings_override=cfg)

    with TestClient(app) as client:
        # 1. Existing RTO_ADMIN and public VERIFIER login still work
        admin_auth = _login(client, "rto.admin@securevverify.gov.in", "AdminPassword!2026", "RTO_ADMIN")
        assert admin_auth["user"]["role"] == "RTO_ADMIN"

        reg = client.post(
            "/api/v1/gateway/auth/register",
            json={
                "full_name": "Field Verifier",
                "email": "verifier.gov@example.com",
                "password": "Verifier!Password1",
                "confirm_password": "Verifier!Password1",
            },
        )
        assert reg.status_code == 201
        ver_auth = _login(client, "verifier.gov@example.com", "Verifier!Password1", "VERIFIER")
        assert ver_auth["user"]["role"] == "VERIFIER"

        # 2. All 3 RTO_APPROVER accounts authenticate cleanly via RTO_APPROVER portal
        with TestClient(app) as c1, TestClient(app) as c2, TestClient(app) as c3:
            a1 = _login(c1, "approver1@rto.gov.in", "Approver1!Password", "RTO_APPROVER")
            a2 = _login(c2, "approver2@rto.gov.in", "Approver2!Password", "RTO_APPROVER")
            a3 = _login(c3, "approver3@rto.gov.in", "Approver3!Password", "RTO_APPROVER")
            assert a1["user"]["approver_slot"] == 1
            assert a1["user"]["wallet_address"] == WALLET_1
            assert a2["user"]["approver_slot"] == 2
            assert a3["user"]["approver_slot"] == 3

            # Approver cannot log in via RTO_ADMIN or VERIFIER portals
            wrong_portal = c1.post(
                "/api/v1/gateway/auth/login",
                json={"email": "approver1@rto.gov.in", "password": "Approver1!Password", "portal_role": "RTO_ADMIN"},
            )
            assert wrong_portal.status_code == 403

        # 3. Duplicate slot and duplicate wallet bindings rejected at DB & provisioning level
        with app.state.session_factory() as db:
            with pytest.raises(ValueError):
                provision_rto_approver_slot(
                    db=db,
                    slot=1,
                    email="dup.slot@rto.gov.in",
                    full_name="Dup Slot",
                    wallet_address=ALT_WALLET,
                    password="Strong!Password1",
                    allow_replace=False,
                )

            with pytest.raises(ValueError):
                provision_rto_approver_slot(
                    db=db,
                    slot=2,
                    email="dup.wallet@rto.gov.in",
                    full_name="Dup Wallet",
                    wallet_address=WALLET_1,  # Already bound to slot 1!
                    password="Strong!Password1",
                    allow_replace=True,
                )

            # Raw SQL attempt to insert duplicate slot also blocked by ix_unique_approver_slot
            dup_sql_user = User(
                id=str(uuid.uuid4()),
                full_name="SQL Injection Slot",
                email="rawdup@rto.gov.in",
                password_hash=hash_password("Strong!Password1"),
                role="RTO_APPROVER",
                approver_slot=1,
                wallet_address=ALT_WALLET,
                status="ACTIVE",
            )
            db.add(dup_sql_user)
            with pytest.raises(Exception):
                db.commit()
            db.rollback()

            # Single RTO_ADMIN index preserved strictly
            admins = db.query(User).filter(User.role == "RTO_ADMIN").all()
            assert len(admins) == 1

        # 4. Non-admin cannot access approver provisioning, and admin cannot accept client-selected slot/wallet
        ver_client = TestClient(app)
        _login(ver_client, "verifier.gov@example.com", "Verifier!Password1", "VERIFIER")
        v_auth = ver_client.get("/api/v1/gateway/auth/me").json()
        assert (
            ver_client.post(
                "/api/v1/gateway/admin/governance/approvers/1/provision",
                json={"full_name": "Self Escalate", "email": "x@rto.gov.in", "password": "Strong!Password1"},
                headers={"X-CSRF-Token": v_auth["csrf_token"]},
            ).status_code
            == 403
        )
        assert ver_client.get("/api/v1/gateway/governance/proposals").status_code == 403

        admin_c = TestClient(app)
        adm = _login(admin_c, "rto.admin@securevverify.gov.in", "AdminPassword!2026", "RTO_ADMIN")
        tamper = admin_c.post(
            "/api/v1/gateway/admin/governance/approvers/1/provision",
            json={
                "full_name": "Tamper",
                "email": "tamper@rto.gov.in",
                "password": "Strong!Password1",
                "wallet_address": ALT_WALLET,
            },
            headers={"X-CSRF-Token": adm["csrf_token"]},
        )
        assert tamper.status_code == 422  # extra='forbid' blocks wallet_address in request body


def test_full_governance_proposal_distinct_two_approver_flow_and_redaction(tmp_path: Path):
    """
    Isolated unit test using httpx.MockTransport simulating Person 3 and Person 4 bridge
    to verify Gateway RBAC, plate redaction, duplicate approval blocking, 1-of-3 execute block,
    2-of-3 confirmation persistence, and governance audit logs.
    """
    state = {
        "captured_bridge_register_bodies": [],
        "approvals": set(),
        "executed": False,
        "chain_approvers": [WALLET_1, WALLET_2, WALLET_3],
    }
    proposal_id = "0x" + ("aa" * 32)
    verification_id = "0x" + ("bb" * 32)
    operation_hash = "0x" + ("cc" * 32)

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/api/v1/privacy/verify/manual"):
            body = json.loads(request.content.decode("utf-8"))
            if body["registration_number"] == "KA03AB1234":
                return httpx.Response(200, json=_person3_payload("KA03AB1234", "VALID_VEHICLE", "VALID", True))
            return httpx.Response(200, json=_person3_payload(body["registration_number"], "UNREGISTERED_VEHICLE", "NOT_FOUND", True))

        # Bridge requests require server-side X-Bridge-API-Key
        if ":8004/api/v1/blockchain/" in url:
            assert request.headers.get("X-Bridge-API-Key") == "test-person4-bridge-api-key-32bytes"

        if url.endswith("/api/v1/blockchain/governance/approvers"):
            return httpx.Response(
                200,
                json={
                    "valid": True,
                    "reason": None,
                    "required_approvals": 2,
                    "registry_address": "0x5FbDB2315678afecb367f032d93F642f64180aa3",
                    "governance_address": "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512",
                    "chain_approvers": state["chain_approvers"],
                    "slot_bindings": {
                        "1": state["chain_approvers"][0],
                        "2": state["chain_approvers"][1],
                        "3": state["chain_approvers"][2],
                    },
                },
            )

        if url.endswith("/api/v1/blockchain/proposals/register"):
            body = json.loads(request.content.decode("utf-8"))
            state["captured_bridge_register_bodies"].append(body)
            return httpx.Response(
                200,
                json={
                    "blockchain_status": "PROPOSAL_PENDING",
                    "verification_id": verification_id,
                    "proposal_id": proposal_id,
                    "operation_hash": operation_hash,
                    "commitment_hash": "0x" + ("2" * 64),
                    "approval_count": 0,
                    "required_approvals": 2,
                    "transaction_hash": "0x" + ("11" * 32),
                    "block_number": 5,
                    "contract_address": "0x5FbDB2315678afecb367f032d93F642f64180aa3",
                    "transaction_confirmed": False,
                    "error_code": None,
                    "message": "Proposal created",
                },
            )

        if url.endswith(f"/api/v1/blockchain/proposals/{proposal_id}/approve"):
            body = json.loads(request.content.decode("utf-8"))
            slot = body["approver_slot"]
            state["approvals"].add(slot)
            cnt = len(state["approvals"])
            return httpx.Response(
                200,
                json={
                    "blockchain_status": "READY_FOR_EXECUTION" if cnt >= 2 else "AWAITING_APPROVALS",
                    "proposal_id": proposal_id,
                    "operation_hash": operation_hash,
                    "approver_slot": slot,
                    "approver_address": body["expected_wallet_address"],
                    "approval_count": cnt,
                    "required_approvals": 2,
                    "transaction_hash": "0x" + (f"{slot}2" * 32),
                    "block_number": 6 + cnt,
                    "transaction_confirmed": False,
                    "message": "Approved",
                },
            )

        if url.endswith(f"/api/v1/blockchain/proposals/{proposal_id}/execute"):
            if state["executed"]:
                return httpx.Response(
                    409,
                    json={
                        "blockchain_status": "CONFIRMED",
                        "error_code": "APPROVAL_REJECTED",
                        "message": "Cannot execute proposal with 2/2 approvals (state: EXECUTED).",
                    },
                )
            state["executed"] = True
            return httpx.Response(
                200,
                json={
                    "blockchain_status": "CONFIRMED",
                    "proposal_id": proposal_id,
                    "verification_id": verification_id,
                    "transaction_hash": "0x" + ("99" * 32),
                    "block_number": 10,
                    "contract_address": "0x5FbDB2315678afecb367f032d93F642f64180aa3",
                    "transaction_confirmed": True,
                    "approval_count": len(state["approvals"]),
                    "required_approvals": 2,
                    "error_code": None,
                    "message": "Confirmed on-chain with registry read-back",
                },
            )

        if url.endswith(f"/api/v1/blockchain/proofs/{verification_id}"):
            return httpx.Response(
                200,
                json={
                    "exists": True,
                    "verification_id": verification_id,
                    "commitment_hash": "0x" + ("2" * 64),
                    "revoked": False,
                },
            )

        return httpx.Response(404)

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg, http_client_override=mock_client)

    with TestClient(app) as v_client, TestClient(app) as admin_client, TestClient(app) as app1, TestClient(app) as app2:
        # Verifier verifies valid plate -> creates PROPOSAL_PENDING (not auto-approved!)
        reg_v = v_client.post(
            "/api/v1/gateway/auth/register",
            json={"full_name": "Verifier One", "email": "v@example.com", "password": "Verifier!Password1", "confirm_password": "Verifier!Password1"},
        )
        assert reg_v.status_code == 201, reg_v.text
        v_auth = _login(v_client, "v@example.com", "Verifier!Password1", "VERIFIER")

        res = v_client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "KA03AB1234"},
            headers={"X-CSRF-Token": v_auth["csrf_token"], "X-Idempotency-Key": str(uuid.uuid4())},
        )
        assert res.status_code == 200
        res_json = res.json()
        assert res_json["blockchain_record"]["confirmation_status"] == "PROPOSAL_PENDING"
        assert res_json["blockchain_record"]["is_confirmed"] is False
        assert res_json["blockchain_record"]["proposal_id"] == proposal_id

        # Raw registration_number was NEVER sent to Person 4 bridge
        assert len(state["captured_bridge_register_bodies"]) == 1
        sent_str = json.dumps(state["captured_bridge_register_bodies"][0])
        assert "KA03AB1234" not in sent_str
        assert state["captured_bridge_register_bodies"][0]["person3_output"]["person2_response"]["registration_number"] == "[REDACTED]"

        # Ineligible plate does NOT call bridge /register
        unreg = v_client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "KA99ZZ9999"},
            headers={"X-CSRF-Token": v_auth["csrf_token"], "X-Idempotency-Key": str(uuid.uuid4())},
        )
        assert unreg.status_code == 200
        assert unreg.json()["blockchain_record"]["confirmation_status"] == "NOT_SUBMITTED"
        assert len(state["captured_bridge_register_bodies"]) == 1

        adm = _login(admin_client, "rto.admin@securevverify.gov.in", "AdminPassword!2026", "RTO_ADMIN")
        a1 = _login(app1, "approver1@rto.gov.in", "Approver1!Password", "RTO_APPROVER")
        a2 = _login(app2, "approver2@rto.gov.in", "Approver2!Password", "RTO_APPROVER")

        # RTO_ADMIN CANNOT approve on behalf of approvers
        assert (
            admin_client.post(
                f"/api/v1/gateway/governance/proposals/{proposal_id}/approve",
                headers={"X-CSRF-Token": adm["csrf_token"]},
            ).status_code
            == 403
        )

        # Approver 1 approves -> AWAITING_APPROVALS (1/2)
        ok1 = app1.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/approve",
            headers={"X-CSRF-Token": a1["csrf_token"]},
        )
        assert ok1.status_code == 200
        assert ok1.json()["blockchain_status"] == "AWAITING_APPROVALS"
        assert ok1.json()["approval_count"] == 1
        assert ok1.json()["transaction_confirmed"] is False

        # Approver 1 CANNOT approve a second time
        dup = app1.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/approve",
            headers={"X-CSRF-Token": a1["csrf_token"]},
        )
        assert dup.status_code == 409

        # Execution with only 1 approval MUST fail cleanly (409)
        early_exec = admin_client.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/execute",
            headers={"X-CSRF-Token": adm["csrf_token"]},
        )
        assert early_exec.status_code == 409
        assert state["executed"] is False

        # Approver 2 approves -> READY_FOR_EXECUTION (2/2)
        ok2 = app2.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/approve",
            headers={"X-CSRF-Token": a2["csrf_token"]},
        )
        assert ok2.status_code == 200
        assert ok2.json()["blockchain_status"] == "READY_FOR_EXECUTION"
        assert ok2.json()["approval_count"] == 2

        # VERIFIER and RTO_APPROVER CANNOT execute proposals even when READY_FOR_EXECUTION (403)
        ver_exec = v_client.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/execute",
            headers={"X-CSRF-Token": v_auth["csrf_token"]},
        )
        assert ver_exec.status_code == 403
        app1_exec = app1.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/execute",
            headers={"X-CSRF-Token": a1["csrf_token"]},
        )
        assert app1_exec.status_code == 403
        app2_exec = app2.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/execute",
            headers={"X-CSRF-Token": a2["csrf_token"]},
        )
        assert app2_exec.status_code == 403
        assert state["executed"] is False

        # Execute succeeds now ONLY for RTO_ADMIN -> CONFIRMED
        ex = admin_client.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/execute",
            headers={"X-CSRF-Token": adm["csrf_token"]},
        )
        assert ex.status_code == 200
        assert ex.json()["blockchain_status"] == "CONFIRMED"
        assert ex.json()["transaction_confirmed"] is True
        assert ex.json()["transaction_hash"] == "0x" + ("99" * 32)

        # Duplicate execution remains rejected (409)
        dup_exec = admin_client.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/execute",
            headers={"X-CSRF-Token": adm["csrf_token"]},
        )
        assert dup_exec.status_code == 409

        # Proof check endpoint works for governance users
        proof_r = admin_client.get(f"/api/v1/gateway/governance/proofs/{verification_id}")
        assert proof_r.status_code == 200
        assert proof_r.json()["exists"] is True

        # Governance audit log records actors, slots, wallets without raw plates
        audit_r = admin_client.get(f"/api/v1/gateway/governance/audit?proposal_id={proposal_id}")
        assert audit_r.status_code == 200
        actions = [item["action"] for item in audit_r.json()["items"]]
        assert "PROPOSAL_CREATED" in actions
        assert "PROPOSAL_EXECUTED" in actions
        assert actions.count("PROPOSAL_APPROVED") == 2
        assert "KA03AB1234" not in json.dumps(audit_r.json())

        # Invalid wallet-to-contract mapping MUST block governance
        state["chain_approvers"] = [ALT_WALLET, WALLET_2, WALLET_3]
        readiness = admin_client.get("/api/v1/gateway/governance/readiness")
        assert readiness.status_code == 200
        assert readiness.json()["ready"] is False
        blocked = app2.post(
            f"/api/v1/gateway/governance/proposals/{proposal_id}/approve",
            headers={"X-CSRF-Token": a2["csrf_token"]},
        )
        assert blocked.status_code == 409


def test_bridge_timeout_failure_and_person4_disabled_preserve_verification(tmp_path: Path):
    """
    Verifies that bridge failures/timeouts never break VALID_VEHICLE verification and never
    re-call Person 3 on idempotent retry, and PERSON4_ENABLED=false keeps legacy PENDING behavior.
    """
    counters = {"p3": 0, "p4": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/api/v1/privacy/verify/manual"):
            counters["p3"] += 1
            return httpx.Response(200, json=_person3_payload("DL01HH18", "VALID_VEHICLE", "VALID", True))
        if ":8004/" in url:
            counters["p4"] += 1
            raise httpx.ReadTimeout("Hardhat RPC timeout")
        return httpx.Response(404)

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))

    # Case 1: Person 4 enabled, bridge times out -> vehicle verdict still VALID_VEHICLE (200)
    cfg_on = _make_settings(tmp_path, gateway_database_url=f"sqlite:///{(tmp_path / 'on.db').as_posix()}", person4_enabled=True)
    app_on = create_gateway_app(settings_override=cfg_on, http_client_override=mock_client)
    with TestClient(app_on) as client:
        client.post(
            "/api/v1/gateway/auth/register",
            json={"full_name": "V1", "email": "v1@example.com", "password": "Verifier!Password1", "confirm_password": "Verifier!Password1"},
        )
        auth = _login(client, "v1@example.com", "Verifier!Password1", "VERIFIER")
        idem = str(uuid.uuid4())
        r1 = client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "DL01HH18"},
            headers={"X-CSRF-Token": auth["csrf_token"], "X-Idempotency-Key": idem},
        )
        r2 = client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "DL01HH18"},
            headers={"X-CSRF-Token": auth["csrf_token"], "X-Idempotency-Key": idem},
        )
        assert r1.status_code == 200
        assert r1.json()["person2_response"]["classification"] == "VALID_VEHICLE"
        assert r1.json()["blockchain_record"]["confirmation_status"] == "FAILED"
        assert r1.json()["blockchain_record"]["is_confirmed"] is False
        assert r1.json() == r2.json()
        assert counters["p3"] == 1  # Retry did NOT re-call Person 3 (nonce preserved!)

    # Case 2: PERSON4_ENABLED=false -> returns PENDING and never touches bridge
    counters_off = {"p4": 0}
    cfg_off = _make_settings(tmp_path, gateway_database_url=f"sqlite:///{(tmp_path / 'off.db').as_posix()}", person4_enabled=False)
    app_off = create_gateway_app(settings_override=cfg_off, http_client_override=mock_client)
    with TestClient(app_off) as client:
        client.post(
            "/api/v1/gateway/auth/register",
            json={"full_name": "V2", "email": "v2@example.com", "password": "Verifier!Password1", "confirm_password": "Verifier!Password1"},
        )
        auth = _login(client, "v2@example.com", "Verifier!Password1", "VERIFIER")
        before_p4 = counters["p4"]
        r = client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "DL01HH18"},
            headers={"X-CSRF-Token": auth["csrf_token"], "X-Idempotency-Key": str(uuid.uuid4())},
        )
        assert r.status_code == 200
        assert r.json()["blockchain_record"]["confirmation_status"] == "PENDING"
        assert counters["p4"] == before_p4


def test_v1_to_v2_migration_preserves_existing_gateway_rows_and_idempotency(tmp_path: Path):
    """
    Constructs a genuine v1 schema gateway SQLite file with pre-existing users and verification logs,
    runs v2 migration twice, and confirms all existing rows and single-admin constraint remain intact.
    """
    db_file = tmp_path / "legacy_v1.db"
    con = sqlite3.connect(str(db_file))
    con.executescript(
        """
        CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, description VARCHAR(255) NOT NULL, applied_at VARCHAR(64) NOT NULL);
        INSERT INTO schema_migrations VALUES (1, 'Initial gateway schema', '2026-11-26T10:00:00Z');
        CREATE TABLE users (
            id VARCHAR(64) PRIMARY KEY, full_name VARCHAR(120) NOT NULL, email VARCHAR(255) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL, role VARCHAR(32) NOT NULL, status VARCHAR(32) NOT NULL,
            created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL
        );
        CREATE UNIQUE INDEX ix_single_rto_admin ON users(role) WHERE role = 'RTO_ADMIN';
        INSERT INTO users VALUES ('u-admin', 'Admin', 'admin@rto.gov.in', '$argon2id$v=19$m=65536,t=3,p=4$dummy', 'RTO_ADMIN', 'ACTIVE', '2026-11-26 10:00:00', '2026-11-26 10:00:00');
        INSERT INTO users VALUES ('u-ver', 'Verifier', 'ver@example.com', '$argon2id$v=19$m=65536,t=3,p=4$dummy', 'VERIFIER', 'ACTIVE', '2026-11-26 10:00:00', '2026-11-26 10:00:00');
        CREATE TABLE user_sessions (
            jti VARCHAR(64) PRIMARY KEY, user_id VARCHAR(64) NOT NULL, role VARCHAR(32) NOT NULL, csrf_secret VARCHAR(64) NOT NULL,
            issued_at DATETIME NOT NULL, expires_at DATETIME NOT NULL, absolute_expires_at DATETIME NOT NULL,
            is_revoked BOOLEAN NOT NULL, revoked_at DATETIME
        );
        CREATE TABLE verification_logs (
            id VARCHAR(64) PRIMARY KEY, correlation_id VARCHAR(64) NOT NULL UNIQUE, idempotency_key VARCHAR(128),
            user_id VARCHAR(64), actor_email VARCHAR(255), masked_plate VARCHAR(64) NOT NULL,
            verification_type VARCHAR(16) NOT NULL, classification VARCHAR(64) NOT NULL,
            verification_status VARCHAR(32) NOT NULL, processing_status VARCHAR(32) NOT NULL,
            failure_source VARCHAR(64), http_status INTEGER NOT NULL, message VARCHAR(512) NOT NULL,
            ocr_confidence FLOAT, hmac_protected_id VARCHAR(128), sha256_commitment VARCHAR(128),
            session_nonce VARCHAR(128), nonce_consumed BOOLEAN, encrypted_audit_status VARCHAR(64) NOT NULL,
            blockchain_status VARCHAR(32) NOT NULL, blockchain_tx_hash VARCHAR(128),
            blockchain_confirmed BOOLEAN NOT NULL, source_timestamp VARCHAR(64), verified_at DATETIME NOT NULL
        );
        INSERT INTO verification_logs VALUES (
            'log-1', 'corr-legacy-1', NULL, 'u-ver', 'ver@example.com', 'DL 01 •••• HH18',
            'MANUAL', 'VALID_VEHICLE', 'VALID', 'COMPLETED', NULL, 200, 'Active valid vehicle',
            NULL, 'aaaa', 'bbbb', 'cccc', 1, 'AES-256-GCM_PROTECTED', 'PENDING', NULL, 0,
            '2026-11-26T10:00:00Z', '2026-11-26 10:00:00'
        );
        CREATE TABLE idempotency_cache (
            user_id VARCHAR(64) NOT NULL, idempotency_key VARCHAR(128) NOT NULL,
            endpoint VARCHAR(64) NOT NULL, status_code INTEGER NOT NULL, response_json TEXT NOT NULL,
            is_error BOOLEAN NOT NULL, created_at DATETIME NOT NULL, PRIMARY KEY (user_id, idempotency_key)
        );
        """
    )
    con.commit()
    con.close()

    engine = create_gateway_engine(f"sqlite:///{db_file.as_posix()}")
    ver1 = run_gateway_migrations(engine)
    ver2 = run_gateway_migrations(engine)  # Safe idempotent rerun
    assert ver1 == CURRENT_SCHEMA_VERSION == 2
    assert ver2 == CURRENT_SCHEMA_VERSION == 2

    with engine.connect() as conn:
        assert conn.execute(text("SELECT COUNT(*) FROM users")).scalar() == 2
        assert conn.execute(text("SELECT COUNT(*) FROM verification_logs")).scalar() == 1
        row = conn.execute(text("SELECT masked_plate, approval_count, required_approvals, blockchain_status FROM verification_logs WHERE id='log-1'")).fetchone()
        assert row == ("DL 01 •••• HH18", 0, 2, "PENDING")
        # Single RTO_ADMIN index preserved
        with pytest.raises(Exception):
            conn.execute(
                text("INSERT INTO users (id, full_name, email, password_hash, role, status, created_at, updated_at) VALUES ('u-admin-2', 'Admin2', 'a2@rto.gov.in', 'h', 'RTO_ADMIN', 'ACTIVE', '2026-11-27', '2026-11-27')")
            )
    engine.dispose()

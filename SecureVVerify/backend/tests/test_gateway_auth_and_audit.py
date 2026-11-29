"""
Comprehensive automated tests for SecureVVerify Auth, Session & Audit Gateway.
Covers: registration, duplicate emails, role escalation prevention, idempotent admin bootstrap,
HttpOnly cookie + CSRF enforcement, logout invalidation, account deactivation, session renewal,
server-side ADMIN_API_KEY proxy, Person 1/2/3 verification & failure logging, idempotency on
success and failure, failure message sanitization, server-side masking, analytics, CSV export,
Person 2 50-record partial cap reporting, schema versioning, online backup, and DB unavailability.
"""

import json
import sqlite3
import uuid
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.gateway.bootstrap import ensure_rto_admin
from backend.gateway.config import GatewaySettings
from backend.gateway.database import (
    CURRENT_SCHEMA_VERSION,
    backup_gateway_sqlite,
    create_gateway_engine,
    create_session_factory,
    run_gateway_migrations,
    verify_sqlite_integrity,
)
from backend.gateway.main import create_gateway_app
from backend.gateway.models import User, VerificationLog
from backend.gateway.security import mask_registration_plate, sanitize_failure_message


def _make_settings(tmp_path: Path, **overrides) -> GatewaySettings:
    db_path = tmp_path / "gateway_test.db"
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
    )
    defaults.update(overrides)
    return GatewaySettings(**defaults)


def _person4_payload(
    reg_num: str = "KA03AB1234",
    classification: str = "VALID_VEHICLE",
    v_status: str = "VALID",
    eligible: bool = True,
):
    corr = str(uuid.uuid4())
    proof = {
        "protected_identifier": (
            {
                "protected_identifier": "a" * 64,
                "algorithm": "HMAC-SHA-256",
                "domain_version": "SVV-VEHICLE-ID-v1",
            }
            if eligible
            else None
        ),
        "commitment": (
            {
                "commitment_hash": "b" * 64,
                "algorithm": "SHA-256",
                "commitment_version": "SVV-COMMITMENT-v1",
                "canonical_timestamp": "2026-11-26T10:00:00.000000Z",
                "salt_hex": None,
            }
            if eligible
            else None
        ),
        "nonce": {
            "session_nonce": "c" * 32,
            "is_consumed": True,
            "created_at": "2026-11-26T09:59:59.000000Z",
            "expires_at": "2026-11-26T10:04:59.000000Z",
            "consumed_at": "2026-11-26T10:00:00.000000Z",
        },
        "audit_encryption": {
            "algorithm": "AES-256-GCM",
            "iv": "d" * 24,
            "tag": "e" * 32,
            "ciphertext": "abcdef123456",
            "aad_present": True,
        },
    }
    return {
        "contract_version": "SVV-P3-P4-v1.0",
        "person2_response": {
            "registration_number": reg_num,
            "classification": classification,
            "verification_status": v_status,
            "message": f"Classification {classification}",
            "timestamp": "2026-11-26T10:00:00.000000+00:00",
            "correlation_id": corr,
        },
        "masked_plate": mask_registration_plate(reg_num, classification),
        "proof_metadata": proof,
        "blockchain_record": {
            "confirmation_status": "PENDING",
            "transaction_hash": None,
            "block_number": None,
            "contract_address": None,
            "audit_record_reference": None,
            "is_confirmed": False,
        },
    }


def _register_and_login_verifier(client: TestClient, email="verifier1@example.com", password="Verifier!Password1"):
    reg = client.post(
        "/api/v1/gateway/auth/register",
        json={
            "full_name": "Field Verifier One",
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )
    assert reg.status_code == 201, reg.text
    login = client.post(
        "/api/v1/gateway/auth/login",
        json={"email": email, "password": password, "portal_role": "VERIFIER"},
    )
    assert login.status_code == 200, login.text
    return login.json()


def _login_admin(client: TestClient):
    login = client.post(
        "/api/v1/gateway/auth/login",
        json={
            "email": "rto.admin@securevverify.gov.in",
            "password": "AdminPassword!2026",
            "portal_role": "RTO_ADMIN",
        },
    )
    assert login.status_code == 200, login.text
    return login.json()


def test_registration_validation_and_duplicate_rejection(tmp_path: Path):
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg)
    with TestClient(app) as client:
        # Role escalation attempt rejected (extra='forbid')
        esc = client.post(
            "/api/v1/gateway/auth/register",
            json={
                "full_name": "Attacker",
                "email": "attacker@example.com",
                "password": "Strong!Password1",
                "confirm_password": "Strong!Password1",
                "role": "RTO_ADMIN",
            },
        )
        assert esc.status_code == 422

        # Weak password rejected
        weak = client.post(
            "/api/v1/gateway/auth/register",
            json={
                "full_name": "Weak User",
                "email": "weak@example.com",
                "password": "password",
                "confirm_password": "password",
            },
        )
        assert weak.status_code == 422

        # Invalid email rejected
        bad_email = client.post(
            "/api/v1/gateway/auth/register",
            json={
                "full_name": "Bad Email",
                "email": "not-an-email",
                "password": "Strong!Password1",
                "confirm_password": "Strong!Password1",
            },
        )
        assert bad_email.status_code == 422

        # Valid registration forces VERIFIER and hashes with Argon2
        ok = client.post(
            "/api/v1/gateway/auth/register",
            json={
                "full_name": "Officer Priya",
                "email": "Priya.Test@Example.com",
                "password": "Strong!Password1",
                "confirm_password": "Strong!Password1",
            },
        )
        assert ok.status_code == 201
        data = ok.json()
        assert data["role"] == "VERIFIER"
        assert data["email"] == "priya.test@example.com"
        assert "password_hash" not in data

        # Duplicate email (case-insensitive) rejected with 409
        dup = client.post(
            "/api/v1/gateway/auth/register",
            json={
                "full_name": "Officer Priya Dup",
                "email": "priya.test@example.com",
                "password": "Strong!Password1",
                "confirm_password": "Strong!Password1",
            },
        )
        assert dup.status_code == 409

        # Confirm Argon2id hash stored in gateway.db
        with app.state.session_factory() as db:
            row = db.query(User).filter(User.email == "priya.test@example.com").first()
            assert row is not None
            assert row.password_hash.startswith("$argon2id$")


def test_idempotent_single_admin_bootstrap_and_role_separation(tmp_path: Path):
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg)
    with TestClient(app) as client:
        # Running bootstrap again does NOT create a second admin
        with app.state.session_factory() as db:
            ensure_rto_admin(db, cfg)
            admins = db.query(User).filter(User.role == "RTO_ADMIN").all()
            assert len(admins) == 1

        # Verifier cannot log in through RTO_ADMIN portal
        _register_and_login_verifier(client)
        bad_portal = client.post(
            "/api/v1/gateway/auth/login",
            json={
                "email": "verifier1@example.com",
                "password": "Verifier!Password1",
                "portal_role": "RTO_ADMIN",
            },
        )
        assert bad_portal.status_code == 403

        # RTO_ADMIN cannot log in through VERIFIER portal
        bad_admin_portal = client.post(
            "/api/v1/gateway/auth/login",
            json={
                "email": "rto.admin@securevverify.gov.in",
                "password": "AdminPassword!2026",
                "portal_role": "VERIFIER",
            },
        )
        assert bad_admin_portal.status_code == 403

        # Wrong password rejected
        wrong_pw = client.post(
            "/api/v1/gateway/auth/login",
            json={
                "email": "rto.admin@securevverify.gov.in",
                "password": "WrongPassword!99",
                "portal_role": "RTO_ADMIN",
            },
        )
        assert wrong_pw.status_code == 401


def test_cookie_csrf_logout_refresh_and_deactivation(tmp_path: Path):
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg)
    with TestClient(app) as client:
        auth = _register_and_login_verifier(client)
        csrf = auth["csrf_token"]
        assert "svv_access_token" in client.cookies

        # Verifier blocked from RTO Admin endpoints
        assert client.get("/api/v1/gateway/admin/overview").status_code == 403

        # State-changing request without CSRF fails closed
        assert client.post("/api/v1/gateway/auth/logout").status_code == 403

        # Refresh rotates jti within max lifetime
        refreshed = client.post(
            "/api/v1/gateway/auth/refresh",
            headers={"X-CSRF-Token": csrf},
        )
        assert refreshed.status_code == 200
        new_csrf = refreshed.json()["csrf_token"]
        assert refreshed.json()["session"]["jti"] != auth["session"]["jti"]

        # Logout revokes session server-side
        saved_cookie = client.cookies.get("svv_access_token")
        out = client.post("/api/v1/gateway/auth/logout", headers={"X-CSRF-Token": new_csrf})
        assert out.status_code == 200

        # Replaying old cookie after logout fails with 401
        client.cookies.set("svv_access_token", saved_cookie, path="/api/v1/gateway")
        assert client.get("/api/v1/gateway/auth/me").status_code == 401

    # Test account deactivation revokes active session immediately
    with TestClient(app) as verifier_client, TestClient(app) as admin_client:
        _register_and_login_verifier(verifier_client, email="v2@example.com")
        me_before = verifier_client.get("/api/v1/gateway/auth/me")
        assert me_before.status_code == 200
        v2_id = me_before.json()["user"]["id"]

        admin_auth = _login_admin(admin_client)
        disable = admin_client.patch(
            f"/api/v1/gateway/admin/users/{v2_id}/status",
            json={"status": "DISABLED"},
            headers={"X-CSRF-Token": admin_auth["csrf_token"]},
        )
        assert disable.status_code == 200
        assert disable.json()["status"] == "DISABLED"

        # Disabled verifier session is immediately invalidated
        assert verifier_client.get("/api/v1/gateway/auth/me").status_code in (401, 403)


def test_admin_api_key_proxy_and_registry_partial_cap(tmp_path: Path):
    seen_headers = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_headers.append((str(request.url), request.headers.get("X-Admin-Token")))
        if "/api/v1/management/vehicles" in str(request.url):
            status_param = request.url.params.get("status")
            if status_param == "ACTIVE":
                # Simulate Person 2 hitting 50-record cap
                return httpx.Response(
                    200,
                    json=[
                        {"id": f"v-{i}", "registration_number": f"KA01AA{1000+i}", "status": "ACTIVE"}
                        for i in range(50)
                    ],
                )
            if status_param == "EXPIRED":
                return httpx.Response(
                    200,
                    json=[{"id": "v-exp-1", "registration_number": "DL01BB1234", "status": "EXPIRED"}],
                )
            if status_param == "REVOKED":
                return httpx.Response(200, json=[])
            return httpx.Response(200, json=[])
        return httpx.Response(404, json={"detail": "Not found"})

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg, http_client_override=mock_client)

    with TestClient(app) as client:
        _login_admin(client)
        ov = client.get("/api/v1/gateway/admin/overview")
        assert ov.status_code == 200
        body = ov.json()

        # Secret ADMIN_API_KEY was injected server-side and never exposed
        assert all(tok == "server-side-test-admin-key" for _, tok in seen_headers)
        assert "server-side-test-admin-key" not in json.dumps(body)

        reg = body["registry_stats"]
        assert reg["available"] is True
        assert reg["is_partial"] is True
        assert reg["total_registered"] is None  # Must NOT report 51 as complete total
        assert reg["valid_vehicles"]["count"] == 50
        assert reg["valid_vehicles"]["is_capped_at_50"] is True
        assert reg["invalid_expired_vehicles"]["count"] == 1
        assert reg["invalid_expired_vehicles"]["is_capped_at_50"] is False
        assert reg["pending_verifications"]["status"] == "UNAVAILABLE"


def test_admin_exact_registry_stats_pagination_and_unavailable_handling(tmp_path: Path):
    seen_calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_calls.append((str(request.url), request.headers.get("X-Admin-Token")))
        path = request.url.path
        if path == "/api/v1/management/vehicles/stats":
            return httpx.Response(
                200,
                json={
                    "total": 3702,
                    "active": 2993,
                    "expired": 527,
                    "revoked": 182,
                    "other": 0,
                    "statuses_sum": 3702,
                    "reconciled": True,
                    "source": "supabase",
                },
            )
        if path == "/api/v1/management/vehicles/paginated":
            page = int(request.url.params.get("page", "1"))
            page_size = int(request.url.params.get("page_size", "50"))
            search = request.url.params.get("search", "")
            status_val = request.url.params.get("status", "ACTIVE")
            return httpx.Response(
                200,
                json={
                    "items": [
                        {
                            "id": f"v-{page}-{i}",
                            "registration_number": f"{search or 'KA'}01AA{1000 + i}",
                            "status": status_val,
                        }
                        for i in range(2)
                    ],
                    "total": 309,
                    "page": page,
                    "page_size": page_size,
                    "total_pages": 7,
                    "has_next": page < 7,
                    "has_prev": page > 1,
                },
            )
        return httpx.Response(404, json={"detail": "Not found"})

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg, http_client_override=mock_client)

    with TestClient(app) as client:
        # Unauthenticated blocked
        assert client.get("/api/v1/gateway/admin/registry/stats").status_code == 401

        _login_admin(client)
        stats_resp = client.get("/api/v1/gateway/admin/registry/stats")
        assert stats_resp.status_code == 200
        stats = stats_resp.json()
        assert stats["available"] is True
        assert stats["is_partial"] is False
        assert stats["total_registered"] == 3702
        assert stats["valid_vehicles"]["count"] == 2993
        assert stats["invalid_expired_vehicles"]["count"] == 527
        assert stats["revoked_vehicles"]["count"] == 182
        assert stats["reconciled"] is True

        ov_resp = client.get("/api/v1/gateway/admin/overview")
        assert ov_resp.status_code == 200
        assert ov_resp.json()["registry_stats"]["total_registered"] == 3702
        assert ov_resp.json()["registry_stats"]["is_partial"] is False

        veh_resp = client.get("/api/v1/gateway/admin/vehicles?search=DL&status=ACTIVE&page=2&page_size=50")
        assert veh_resp.status_code == 200
        v_body = veh_resp.json()
        assert v_body["total"] == 309
        assert v_body["page"] == 2
        assert v_body["page_size"] == 50
        assert v_body["total_pages"] == 7
        assert v_body["has_prev"] is True
        assert v_body["has_next"] is True
        assert v_body["is_capped_at_50"] is False
        assert all(tok == "server-side-test-admin-key" for _, tok in seen_calls)
        assert "server-side-test-admin-key" not in json.dumps(stats) + json.dumps(v_body)

    # Test honest unavailable handling when Supabase/Person 2 returns 503
    def down_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"detail": "Vehicle database unavailable"})

    down_app = create_gateway_app(
        settings_override=cfg,
        http_client_override=httpx.AsyncClient(transport=httpx.MockTransport(down_handler)),
    )
    with TestClient(down_app) as down_client:
        _login_admin(down_client)
        down_stats = down_client.get("/api/v1/gateway/admin/registry/stats")
        assert down_stats.status_code == 200
        ds = down_stats.json()
        assert ds["available"] is False
        assert ds["total_registered"] is None
        assert "unavailable" in ds["reason"].lower()

        down_list = down_client.get("/api/v1/gateway/admin/vehicles?page=1&page_size=50")
        assert down_list.status_code == 503


def test_verification_logging_failures_idempotency_and_analytics(tmp_path: Path):
    call_counter = {"manual": 0, "ocr": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/api/v1/privacy/verify/manual"):
            call_counter["manual"] += 1
            body = json.loads(request.content.decode("utf-8"))
            plate = body["registration_number"]
            if plate == "KA03AB1234":
                return httpx.Response(200, json=_person4_payload(plate, "VALID_VEHICLE", "VALID", True))
            if plate == "TIMEOUT99":
                raise httpx.ReadTimeout("Timed out reading Person 3")
            if plate == "DBDOWN99":
                return httpx.Response(
                    200, json=_person4_payload(plate, "DATABASE_UNAVAILABLE", "ERROR", False)
                )
            return httpx.Response(
                200, json=_person4_payload(plate, "REVOKED_REGISTRATION", "INVALID", True)
            )
        if url.endswith("/api/v1/privacy/verify/ocr"):
            call_counter["ocr"] += 1
            body = json.loads(request.content.decode("utf-8"))
            return httpx.Response(
                200, json=_person4_payload(body["registration_number"], "UNREGISTERED_VEHICLE", "NOT_FOUND", True)
            )
        return httpx.Response(404)

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg, http_client_override=mock_client)

    with TestClient(app) as v_client, TestClient(app) as a_client:
        v_auth = _register_and_login_verifier(v_client)
        v_csrf = v_auth["csrf_token"]

        # 1. Successful manual verification + retry idempotency
        idem_ok = str(uuid.uuid4())
        r1 = v_client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "KA03AB1234"},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": idem_ok},
        )
        r1_retry = v_client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "KA03AB1234"},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": idem_ok},
        )
        assert r1.status_code == 200
        assert r1_retry.status_code == 200
        assert r1.json() == r1_retry.json()
        assert call_counter["manual"] == 1  # Retry did not call Person 3 again

        # 2. Failed upstream timeout + retry idempotency (MUST NOT create duplicate record)
        idem_fail = str(uuid.uuid4())
        f1 = v_client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "TIMEOUT99"},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": idem_fail},
        )
        f1_retry = v_client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "TIMEOUT99"},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": idem_fail},
        )
        assert f1.status_code == 504
        assert f1_retry.status_code == 504
        assert call_counter["manual"] == 2  # Retry did not call Person 3 again

        # 3. DB unavailable from Person 2
        d1 = v_client.post(
            "/api/v1/gateway/verify/manual",
            json={"registration_number": "DBDOWN99"},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": str(uuid.uuid4())},
        )
        assert d1.status_code == 200

        # 4. OCR verification + OCR failure telemetry
        o1 = v_client.post(
            "/api/v1/gateway/verify/ocr",
            json={"registration_number": "MH12DE1433", "confidence_score": 0.94},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": str(uuid.uuid4())},
        )
        assert o1.status_code == 200

        idem_ocr_fail = str(uuid.uuid4())
        of1 = v_client.post(
            "/api/v1/gateway/verify/ocr-failure",
            json={"stage": "NO_PLATE_DETECTED", "message": "No plate in KA03AB1234 image"},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": idem_ocr_fail},
        )
        of1_retry = v_client.post(
            "/api/v1/gateway/verify/ocr-failure",
            json={"stage": "NO_PLATE_DETECTED", "message": "No plate in KA03AB1234 image"},
            headers={"X-CSRF-Token": v_csrf, "X-Idempotency-Key": idem_ocr_fail},
        )
        assert of1.status_code == 201
        assert of1_retry.status_code == 201

        # Verify raw plates were NEVER stored in gateway.db and failure message was sanitized
        with app.state.session_factory() as db:
            logs = db.query(VerificationLog).all()
            assert len(logs) == 5
            serialized = json.dumps([l.masked_plate + " " + l.message for l in logs])
            assert "KA03AB1234" not in serialized
            assert "MH12DE1433" not in serialized
            assert "TIMEOUT99" not in serialized

        # Check admin analytics & CSV export accuracy
        _login_admin(a_client)
        analytics = a_client.get("/api/v1/gateway/admin/analytics?granularity=daily")
        assert analytics.status_code == 200
        totals = analytics.json()["totals"]
        assert totals["total_attempts"] == 5
        assert totals["valid_vehicles"] == 1
        assert totals["invalid_expired_vehicles"] == 0  # System/DB/OCR errors NOT counted as invalid!
        assert totals["unregistered_vehicles"] == 1
        assert totals["system_errors"] == 1
        assert totals["database_unavailable"] == 1
        assert totals["ocr_extraction_failed"] == 1
        assert totals["ocr_attempts"] == 2
        assert totals["manual_attempts"] == 3

        csv_resp = a_client.get("/api/v1/gateway/admin/reports/export?report_type=activity&format=csv")
        assert csv_resp.status_code == 200
        assert "text/csv" in csv_resp.headers["content-type"]
        assert "KA03AB1234" not in csv_resp.text


def test_schema_versioning_backup_and_sanitization(tmp_path: Path):
    cfg = _make_settings(tmp_path)
    engine = create_gateway_engine(cfg.gateway_database_url)
    ver = run_gateway_migrations(engine)
    assert ver == CURRENT_SCHEMA_VERSION
    with engine.connect() as conn:
        applied = conn.execute(text("SELECT MAX(version) FROM schema_migrations")).scalar()
        assert applied == CURRENT_SCHEMA_VERSION
    engine.dispose()

    db_file = tmp_path / "gateway_test.db"
    backup_file = tmp_path / "backups" / "gateway_backup.db"
    backup_gateway_sqlite(db_file, backup_file)
    assert verify_sqlite_integrity(backup_file) is True

    # Sanitization strips Bearer JWTs and plate numbers
    cleaned = sanitize_failure_message(
        "Bearer eyJhbGciOiJIUzI1NiJ9.abc.def failed for KA03AB1234\nTraceback line 2"
    )
    assert "eyJhbGciOiJIUzI1NiJ9" not in cleaned
    assert "KA03AB1234" not in cleaned
    assert "Traceback" not in cleaned


def test_gateway_db_unavailable_fails_closed(tmp_path: Path):
    cfg = _make_settings(tmp_path)
    app = create_gateway_app(settings_override=cfg)
    with TestClient(app) as client:
        # Simulate missing/uninitialized session_factory (DB unavailable)
        orig_sf = app.state.session_factory
        app.state.session_factory = None
        try:
            ready = client.get("/ready")
            assert ready.status_code == 503
            assert ready.json()["database"] == "UNAVAILABLE"

            reg = client.post(
                "/api/v1/gateway/auth/register",
                json={
                    "full_name": "Test User",
                    "email": "dbdown@example.com",
                    "password": "Strong!Password1",
                    "confirm_password": "Strong!Password1",
                },
            )
            assert reg.status_code == 503
        finally:
            app.state.session_factory = orig_sf


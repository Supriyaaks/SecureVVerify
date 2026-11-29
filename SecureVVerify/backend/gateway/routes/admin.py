"""
RTO Administrator routes for SecureVVerify Gateway:
- Dashboard Overview (strictly separated registry vs verification attempt metrics)
- Verification activity table (search, date, status filters, pagination, detail view)
- Analytics & CSV/JSON Reports from genuine verification_logs & Person 2 records
- Cryptographic Audit Trail viewer (zero secrets, blockchain status truthful)
- Server-side ADMIN_API_KEY proxy to SVV_Person2 management endpoints
- Verifier User Management (status enable/disable with immediate session revocation)
"""

import csv
import io
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.gateway.config import GatewaySettings
from backend.gateway.dependencies import AuthenticatedContext, get_gateway_db, require_roles, resolve_gateway_settings
from backend.gateway.models import User, UserSession, VerificationLog
from backend.gateway.routes.verify import _to_log_response, get_http_client
from backend.gateway.schemas import (
    Person2VehicleCreatePayload,
    Person2VehicleUpdatePayload,
    UserProfileResponse,
    UserStatusUpdateRequest,
    VerificationLogResponse,
)
from backend.gateway.security import sanitize_failure_message

router = APIRouter(prefix="/admin", tags=["Gateway RTO Admin"])

require_admin_read = require_roles(["RTO_ADMIN"], require_csrf_check=False)
require_admin_write = require_roles(["RTO_ADMIN"], require_csrf_check=True)

PERSON2_PAGE_CAP = 50


def _parse_date_bound(value: Optional[str], end_of_day: bool = False) -> Optional[datetime]:
    if not value or not value.strip():
        return None
    raw = value.strip()
    try:
        if len(raw) == 10:
            dt = datetime.fromisoformat(raw).replace(tzinfo=timezone.utc)
            if end_of_day:
                dt = dt + timedelta(days=1) - timedelta(microseconds=1)
            return dt
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Invalid date format '{raw}'. Use YYYY-MM-DD or ISO-8601.",
        ) from exc


def _csv_safe(val: Any) -> str:
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


async def _call_person2_management(
    method: str,
    path: str,
    http_client: httpx.AsyncClient,
    settings: GatewaySettings,
    params: Optional[Dict[str, str]] = None,
    json_body: Optional[Dict[str, Any]] = None,
) -> Any:
    if not settings.person2_admin_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server-side Person 2 management integration key is not configured.",
        )

    url = f"{settings.person2_url}/api/v1/management{path}"
    headers = {"X-Admin-Token": settings.person2_admin_api_key}
    try:
        resp = await http_client.request(
            method=method,
            url=url,
            params=params,
            json=json_body,
            headers=headers,
            timeout=settings.upstream_timeout_seconds,
        )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Person 2 registry service timed out.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to connect to Person 2 registry service.",
        ) from exc

    if resp.status_code >= 400:
        detail = f"Person 2 registry service returned HTTP {resp.status_code}."
        try:
            err_data = resp.json()
            if isinstance(err_data, dict) and err_data.get("detail"):
                detail = sanitize_failure_message(str(err_data["detail"]), fallback=detail)
        except Exception:
            pass
        # Never leak 403/500 internal token strings
        if resp.status_code == 403:
            detail = "Server-side Person 2 management authorization rejected."
        raise HTTPException(status_code=resp.status_code, detail=detail)

    return resp.json()


async def _fetch_registry_summary_legacy_capped(
    http_client: httpx.AsyncClient,
    settings: GatewaySettings,
) -> Dict[str, Any]:
    statuses = [("ACTIVE", "valid_vehicles"), ("EXPIRED", "invalid_expired_vehicles"), ("REVOKED", "revoked_vehicles")]
    results: Dict[str, Any] = {}
    any_partial = False
    observed_sum = 0

    for p2_status, key in statuses:
        rows = await _call_person2_management(
            "GET",
            "/vehicles",
            http_client,
            settings,
            params={"status": p2_status},
        )
        count = len(rows) if isinstance(rows, list) else 0
        capped = count >= PERSON2_PAGE_CAP
        if capped:
            any_partial = True
        observed_sum += count
        results[key] = {
            "count": count,
            "is_capped_at_50": capped,
            "is_partial": capped,
        }

    return {
        "available": True,
        "total_registered": None if any_partial else observed_sum,
        "minimum_observed": observed_sum,
        "is_partial": any_partial,
        "note": (
            "Person 2 /management/vehicles caps each status query at 50 records without pagination or count endpoints; exact registry total is unavailable."
            if any_partial
            else "Exact count from Person 2 registry (each status below 50-record cap)."
        ),
        "valid_vehicles": results["valid_vehicles"],
        "invalid_expired_vehicles": results["invalid_expired_vehicles"],
        "revoked_vehicles": results["revoked_vehicles"],
        "pending_verifications": {
            "count": None,
            "status": "UNAVAILABLE",
            "reason": "Person 2 registry supports ACTIVE, EXPIRED, and REVOKED only; no pending queue exists.",
        },
    }


async def _fetch_registry_summary(
    http_client: httpx.AsyncClient,
    settings: GatewaySettings,
) -> Dict[str, Any]:
    """
    Fetch exact vehicle registry counts from Person 2 /management/vehicles/stats.
    Falls back to legacy 50-cap scan only if Person 2 returns HTTP 404 (older instance).
    Never fabricates numbers when Supabase or Person 2 is unavailable.
    """
    if not settings.person2_admin_api_key:
        return {
            "available": False,
            "reason": "Server-side Person 2 management API key is not configured.",
            "total_registered": None,
            "is_partial": False,
            "valid_vehicles": None,
            "invalid_expired_vehicles": None,
            "revoked_vehicles": None,
            "pending_verifications": {
                "count": None,
                "status": "UNAVAILABLE",
                "reason": "Person 2 registry supports ACTIVE, EXPIRED, and REVOKED only; no pending queue exists.",
            },
        }

    try:
        stats_data = await _call_person2_management("GET", "/vehicles/stats", http_client, settings)
        if not isinstance(stats_data, dict) or "total" not in stats_data:
            return await _fetch_registry_summary_legacy_capped(http_client, settings)
        total = int(stats_data.get("total", 0))
        active = int(stats_data.get("active", 0))
        expired = int(stats_data.get("expired", 0))
        revoked = int(stats_data.get("revoked", 0))
        other = int(stats_data.get("other", max(0, total - (active + expired + revoked))))
        reconciled = bool(stats_data.get("reconciled", (active + expired + revoked + other) == total))
        return {
            "available": True,
            "total_registered": total,
            "minimum_observed": total,
            "is_partial": False,
            "other_status_count": other,
            "reconciled": reconciled,
            "note": "Exact authoritative vehicle counts queried directly from Supabase via Person 2.",
            "valid_vehicles": {"count": active, "is_capped_at_50": False, "is_partial": False},
            "invalid_expired_vehicles": {"count": expired, "is_capped_at_50": False, "is_partial": False},
            "revoked_vehicles": {"count": revoked, "is_capped_at_50": False, "is_partial": False},
            "pending_verifications": {
                "count": None,
                "status": "UNAVAILABLE",
                "reason": "Person 2 registry supports ACTIVE, EXPIRED, and REVOKED only; no pending queue exists.",
            },
        }
    except HTTPException as exc:
        if exc.status_code == status.HTTP_404_NOT_FOUND:
            try:
                return await _fetch_registry_summary_legacy_capped(http_client, settings)
            except HTTPException as legacy_exc:
                err_detail = legacy_exc.detail
        else:
            err_detail = exc.detail
        return {
            "available": False,
            "reason": err_detail,
            "total_registered": None,
            "is_partial": False,
            "valid_vehicles": None,
            "invalid_expired_vehicles": None,
            "revoked_vehicles": None,
            "pending_verifications": {
                "count": None,
                "status": "UNAVAILABLE",
                "reason": "Person 2 registry supports ACTIVE, EXPIRED, and REVOKED only; no pending queue exists.",
            },
        }


def _compute_verification_stats(db: Session, start_dt: Optional[datetime] = None, end_dt: Optional[datetime] = None) -> Dict[str, Any]:
    q = db.query(VerificationLog)
    if start_dt:
        q = q.filter(VerificationLog.verified_at >= start_dt)
    if end_dt:
        q = q.filter(VerificationLog.verified_at <= end_dt)

    rows = (
        q.with_entities(VerificationLog.classification, VerificationLog.verification_type, func.count(VerificationLog.id))
        .group_by(VerificationLog.classification, VerificationLog.verification_type)
        .all()
    )

    by_class: Dict[str, int] = defaultdict(int)
    by_type: Dict[str, int] = defaultdict(int)
    total = 0
    for cls_name, v_type, cnt in rows:
        c = int(cnt)
        by_class[cls_name] += c
        by_type[v_type] += c
        total += c

    return {
        "total_attempts": total,
        "valid_vehicles": by_class.get("VALID_VEHICLE", 0),
        "invalid_expired_vehicles": by_class.get("INVALID_REGISTRATION", 0),
        "revoked_vehicles": by_class.get("REVOKED_REGISTRATION", 0),
        "unregistered_vehicles": by_class.get("UNREGISTERED_VEHICLE", 0),
        "invalid_structure": by_class.get("INVALID_STRUCTURE", 0),
        "ocr_extraction_failed": by_class.get("OCR_EXTRACTION_FAILED", 0),
        "system_errors": by_class.get("SYSTEM_ERROR", 0),
        "database_unavailable": by_class.get("DATABASE_UNAVAILABLE", 0),
        "unknown_status": by_class.get("UNKNOWN_STATUS", 0),
        "ocr_attempts": by_type.get("OCR", 0),
        "manual_attempts": by_type.get("MANUAL", 0),
    }


@router.get("/overview")
async def admin_overview(
    auth: AuthenticatedContext = Depends(require_admin_read),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """Returns strictly separated vehicle registry stats and verification attempt stats."""
    registry_stats = await _fetch_registry_summary(http_client, settings)
    verification_stats = _compute_verification_stats(db)
    return {
        "registry_stats": registry_stats,
        "verification_stats": verification_stats,
    }


def _apply_verification_filters(
    q,
    search: Optional[str],
    classification: Optional[str],
    verification_type: Optional[str],
    processing_status: Optional[str],
    start_dt: Optional[datetime],
    end_dt: Optional[datetime],
):
    if search and search.strip():
        s = f"%{search.strip()}%"
        q = q.filter(
            (VerificationLog.correlation_id.ilike(s))
            | (VerificationLog.masked_plate.ilike(s))
            | (VerificationLog.hmac_protected_id.ilike(s))
            | (VerificationLog.sha256_commitment.ilike(s))
            | (VerificationLog.actor_email.ilike(s))
        )
    if classification and classification.upper() != "ALL":
        q = q.filter(VerificationLog.classification == classification.upper())
    if verification_type and verification_type.upper() != "ALL":
        q = q.filter(VerificationLog.verification_type == verification_type.upper())
    if processing_status and processing_status.upper() != "ALL":
        q = q.filter(VerificationLog.processing_status == processing_status.upper())
    if start_dt:
        q = q.filter(VerificationLog.verified_at >= start_dt)
    if end_dt:
        q = q.filter(VerificationLog.verified_at <= end_dt)
    return q


@router.get("/verifications")
def list_verifications(
    search: Optional[str] = None,
    classification: Optional[str] = None,
    verification_type: Optional[str] = None,
    processing_status: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    auth: AuthenticatedContext = Depends(require_admin_read),
    db: Session = Depends(get_gateway_db),
):
    start_dt = _parse_date_bound(start_date, end_of_day=False)
    end_dt = _parse_date_bound(end_date, end_of_day=True)
    q = _apply_verification_filters(
        db.query(VerificationLog),
        search,
        classification,
        verification_type,
        processing_status,
        start_dt,
        end_dt,
    )
    total = q.count()
    order_col = VerificationLog.verified_at.asc() if sort_order == "asc" else VerificationLog.verified_at.desc()
    rows = q.order_by(order_col).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": [_to_log_response(r).model_dump() for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get("/verifications/{log_id}", response_model=VerificationLogResponse)
def get_verification_detail(
    log_id: str,
    auth: AuthenticatedContext = Depends(require_admin_read),
    db: Session = Depends(get_gateway_db),
):
    row = (
        db.query(VerificationLog)
        .filter((VerificationLog.id == log_id) | (VerificationLog.correlation_id == log_id))
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Verification record not found.")
    return _to_log_response(row)


@router.get("/analytics")
def get_analytics(
    granularity: str = Query(default="daily", pattern="^(daily|weekly|monthly)$"),
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    auth: AuthenticatedContext = Depends(require_admin_read),
    db: Session = Depends(get_gateway_db),
):
    start_dt = _parse_date_bound(start_date, end_of_day=False)
    end_dt = _parse_date_bound(end_date, end_of_day=True)
    stats = _compute_verification_stats(db, start_dt=start_dt, end_dt=end_dt)

    q = db.query(VerificationLog)
    if start_dt:
        q = q.filter(VerificationLog.verified_at >= start_dt)
    if end_dt:
        q = q.filter(VerificationLog.verified_at <= end_dt)
    logs = q.order_by(VerificationLog.verified_at.asc()).all()

    buckets: Dict[str, Dict[str, Any]] = {}
    for item in logs:
        dt = item.verified_at or datetime.now(timezone.utc)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        if granularity == "monthly":
            key = dt.strftime("%Y-%m")
        elif granularity == "weekly":
            iso_year, iso_week, _ = dt.isocalendar()
            key = f"{iso_year}-W{iso_week:02d}"
        else:
            key = dt.strftime("%Y-%m-%d")

        if key not in buckets:
            buckets[key] = {
                "period": key,
                "total": 0,
                "valid": 0,
                "invalid_expired": 0,
                "revoked": 0,
                "unregistered": 0,
                "system_errors": 0,
                "ocr": 0,
                "manual": 0,
            }
        b = buckets[key]
        b["total"] += 1
        if item.classification == "VALID_VEHICLE":
            b["valid"] += 1
        elif item.classification == "INVALID_REGISTRATION":
            b["invalid_expired"] += 1
        elif item.classification == "REVOKED_REGISTRATION":
            b["revoked"] += 1
        elif item.classification == "UNREGISTERED_VEHICLE":
            b["unregistered"] += 1
        elif item.classification in {"SYSTEM_ERROR", "DATABASE_UNAVAILABLE", "UNKNOWN_STATUS"}:
            b["system_errors"] += 1

        if item.verification_type == "OCR":
            b["ocr"] += 1
        else:
            b["manual"] += 1

    total = stats["total_attempts"]
    def _pct(count: int) -> float:
        return round((count / total) * 100.0, 2) if total > 0 else 0.0

    outcome_percentages = {
        "VALID_VEHICLE": _pct(stats["valid_vehicles"]),
        "INVALID_REGISTRATION": _pct(stats["invalid_expired_vehicles"]),
        "REVOKED_REGISTRATION": _pct(stats["revoked_vehicles"]),
        "UNREGISTERED_VEHICLE": _pct(stats["unregistered_vehicles"]),
        "INVALID_STRUCTURE": _pct(stats["invalid_structure"]),
        "OCR_EXTRACTION_FAILED": _pct(stats["ocr_extraction_failed"]),
        "SYSTEM_ERROR": _pct(stats["system_errors"]),
        "DATABASE_UNAVAILABLE": _pct(stats["database_unavailable"]),
    }

    return {
        "granularity": granularity,
        "totals": stats,
        "trend_series": list(buckets.values()),
        "outcome_percentages": outcome_percentages,
        "ocr_vs_manual": {
            "ocr": stats["ocr_attempts"],
            "manual": stats["manual_attempts"],
        },
    }


@router.get("/audit-trail")
def get_audit_trail(
    search: Optional[str] = None,
    classification: Optional[str] = None,
    blockchain_status: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    auth: AuthenticatedContext = Depends(require_admin_read),
    db: Session = Depends(get_gateway_db),
):
    start_dt = _parse_date_bound(start_date, end_of_day=False)
    end_dt = _parse_date_bound(end_date, end_of_day=True)
    q = _apply_verification_filters(
        db.query(VerificationLog), search, classification, None, None, start_dt, end_dt
    )
    if blockchain_status and blockchain_status.upper() != "ALL":
        q = q.filter(VerificationLog.blockchain_status == blockchain_status.upper())

    total = q.count()
    rows = q.order_by(VerificationLog.verified_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    items = [
        {
            "id": r.id,
            "verification_reference": r.correlation_id,
            "masked_plate": r.masked_plate,
            "verification_type": r.verification_type,
            "classification": r.classification,
            "hmac_protected_id": r.hmac_protected_id,
            "sha256_commitment": r.sha256_commitment,
            "session_nonce": r.session_nonce,
            "nonce_consumed": r.nonce_consumed,
            "encrypted_audit_status": r.encrypted_audit_status,
            "verified_at": r.verified_at.isoformat() if r.verified_at else "",
            "verification_id": r.verification_id,
            "proposal_id": r.proposal_id,
            "approval_count": r.approval_count,
            "required_approvals": r.required_approvals,
            "blockchain_status": r.blockchain_status,
            "blockchain_tx_hash": r.blockchain_tx_hash,
            "blockchain_block_number": r.blockchain_block_number,
            "blockchain_confirmed": r.blockchain_confirmed,
        }
        for r in rows
    ]
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.get("/reports/export")
async def export_report(
    report_type: str = Query(
        ...,
        pattern="^(verification_summary|vehicle_status|activity|ocr_vs_manual|invalid_revoked|unregistered)$",
    ),
    format: str = Query(default="csv", pattern="^(csv|json)$"),
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    auth: AuthenticatedContext = Depends(require_admin_read),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    start_dt = _parse_date_bound(start_date, end_of_day=False)
    end_dt = _parse_date_bound(end_date, end_of_day=True)

    rows_data: List[Dict[str, Any]] = []
    headers: List[str] = []

    if report_type == "verification_summary":
        stats = _compute_verification_stats(db, start_dt=start_dt, end_dt=end_dt)
        if stats["total_attempts"] > 0:
            headers = ["metric", "count"]
            rows_data = [{"metric": k, "count": v} for k, v in stats.items()]
    elif report_type == "ocr_vs_manual":
        stats = _compute_verification_stats(db, start_dt=start_dt, end_dt=end_dt)
        if stats["total_attempts"] > 0:
            headers = ["verification_type", "attempts", "percentage"]
            total = stats["total_attempts"]
            rows_data = [
                {
                    "verification_type": "OCR",
                    "attempts": stats["ocr_attempts"],
                    "percentage": round((stats["ocr_attempts"] / total) * 100, 2),
                },
                {
                    "verification_type": "MANUAL",
                    "attempts": stats["manual_attempts"],
                    "percentage": round((stats["manual_attempts"] / total) * 100, 2),
                },
            ]
    elif report_type == "vehicle_status":
        summary = await _fetch_registry_summary(http_client, settings)
        if summary.get("available"):
            headers = ["registry_status", "observed_count", "is_partial_cap_50"]
            rows_data = [
                {
                    "registry_status": "ACTIVE",
                    "observed_count": summary["valid_vehicles"]["count"],
                    "is_partial_cap_50": summary["valid_vehicles"]["is_partial"],
                },
                {
                    "registry_status": "EXPIRED",
                    "observed_count": summary["invalid_expired_vehicles"]["count"],
                    "is_partial_cap_50": summary["invalid_expired_vehicles"]["is_partial"],
                },
                {
                    "registry_status": "REVOKED",
                    "observed_count": summary["revoked_vehicles"]["count"],
                    "is_partial_cap_50": summary["revoked_vehicles"]["is_partial"],
                },
            ]
    else:
        q = _apply_verification_filters(db.query(VerificationLog), None, None, None, None, start_dt, end_dt)
        if report_type == "invalid_revoked":
            q = q.filter(VerificationLog.classification.in_(["INVALID_REGISTRATION", "REVOKED_REGISTRATION"]))
        elif report_type == "unregistered":
            q = q.filter(VerificationLog.classification == "UNREGISTERED_VEHICLE")

        logs = q.order_by(VerificationLog.verified_at.desc()).limit(2000).all()
        headers = [
            "correlation_id",
            "masked_plate",
            "verification_type",
            "classification",
            "verification_status",
            "processing_status",
            "blockchain_status",
            "verified_at",
        ]
        rows_data = [
            {
                "correlation_id": r.correlation_id,
                "masked_plate": r.masked_plate,
                "verification_type": r.verification_type,
                "classification": r.classification,
                "verification_status": r.verification_status,
                "processing_status": r.processing_status,
                "blockchain_status": r.blockchain_status,
                "verified_at": r.verified_at.isoformat() if r.verified_at else "",
            }
            for r in logs
        ]

    if not rows_data:
        if format == "csv":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No genuine backend records exist for the selected report criteria.",
            )
        return {
            "report_type": report_type,
            "empty": True,
            "headers": headers,
            "records": [],
            "message": "No genuine backend records exist for the selected report criteria.",
        }

    if format == "json":
        return {
            "report_type": report_type,
            "empty": False,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "headers": headers,
            "records": rows_data,
        }

    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=headers)
    writer.writeheader()
    for row in rows_data:
        writer.writerow({k: _csv_safe(row.get(k)) for k in headers})
    buf.seek(0)
    filename = f"securevverify_{report_type}_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ==============================================================================
# Person 2 Management Proxy (ADMIN_API_KEY injected strictly server-side)
# ==============================================================================

@router.get("/registry/stats")
async def admin_registry_stats(
    auth: AuthenticatedContext = Depends(require_admin_read),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """Admin-only endpoint returning exact authoritative vehicle registry counts from Supabase via Person 2."""
    return await _fetch_registry_summary(http_client, settings)


@router.get("/vehicles")
async def admin_list_vehicles(
    search: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    auth: AuthenticatedContext = Depends(require_admin_read),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    params: Dict[str, str] = {
        "page": str(page),
        "page_size": str(page_size),
    }
    if search and search.strip():
        params["search"] = search.strip()
    if status_filter and status_filter.upper() != "ALL":
        params["status"] = status_filter.upper()

    try:
        data = await _call_person2_management("GET", "/vehicles/paginated", http_client, settings, params=params)
        items = data.get("items", []) if isinstance(data, dict) else []
        total = int(data.get("total", len(items))) if isinstance(data, dict) else len(items)
        total_pages = int(data.get("total_pages", 1)) if isinstance(data, dict) else 1
        return {
            "items": items,
            "total": total,
            "count": len(items),
            "page": int(data.get("page", page)) if isinstance(data, dict) else page,
            "page_size": int(data.get("page_size", page_size)) if isinstance(data, dict) else page_size,
            "total_pages": total_pages,
            "has_next": bool(data.get("has_next", False)) if isinstance(data, dict) else False,
            "has_prev": bool(data.get("has_prev", False)) if isinstance(data, dict) else False,
            "is_capped_at_50": False,
            "is_partial": False,
        }
    except HTTPException as exc:
        if exc.status_code != status.HTTP_404_NOT_FOUND:
            raise
        legacy_params: Dict[str, str] = {}
        if search and search.strip():
            legacy_params["search"] = search.strip()
        if status_filter and status_filter.upper() != "ALL":
            legacy_params["status"] = status_filter.upper()
        rows = await _call_person2_management("GET", "/vehicles", http_client, settings, params=legacy_params)
        items = rows if isinstance(rows, list) else []
        capped = len(items) >= PERSON2_PAGE_CAP
        return {
            "items": items,
            "total": len(items),
            "count": len(items),
            "page": 1,
            "page_size": len(items) or page_size,
            "total_pages": 1,
            "has_next": False,
            "has_prev": False,
            "is_capped_at_50": capped,
            "is_partial": capped,
        }


@router.get("/vehicles/{identifier}")
async def admin_get_vehicle(
    identifier: str,
    auth: AuthenticatedContext = Depends(require_admin_read),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    return await _call_person2_management("GET", f"/vehicles/{identifier}", http_client, settings)


@router.post("/vehicles", status_code=status.HTTP_201_CREATED)
async def admin_create_vehicle(
    payload: Person2VehicleCreatePayload,
    auth: AuthenticatedContext = Depends(require_admin_write),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    return await _call_person2_management(
        "POST", "/vehicles", http_client, settings, json_body=payload.model_dump()
    )


@router.patch("/vehicles/{vehicle_id}")
async def admin_update_vehicle(
    vehicle_id: str,
    payload: Person2VehicleUpdatePayload,
    auth: AuthenticatedContext = Depends(require_admin_write),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    return await _call_person2_management(
        "PATCH",
        f"/vehicles/{vehicle_id}",
        http_client,
        settings,
        json_body=payload.model_dump(exclude_unset=True),
    )


@router.get("/vehicles/{vehicle_id}/history")
async def admin_vehicle_history(
    vehicle_id: str,
    auth: AuthenticatedContext = Depends(require_admin_read),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    return await _call_person2_management("GET", f"/vehicles/{vehicle_id}/history", http_client, settings)


# ==============================================================================
# User Management (RTO_ADMIN only)
# ==============================================================================

@router.get("/users", response_model=List[UserProfileResponse])
def admin_list_users(
    search: Optional[str] = None,
    role: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    auth: AuthenticatedContext = Depends(require_admin_read),
    db: Session = Depends(get_gateway_db),
):
    q = db.query(User)
    if search and search.strip():
        s = f"%{search.strip()}%"
        q = q.filter((User.full_name.ilike(s)) | (User.email.ilike(s)))
    if role and role.upper() != "ALL":
        q = q.filter(User.role == role.upper())
    if status_filter and status_filter.upper() != "ALL":
        q = q.filter(User.status == status_filter.upper())

    users = q.order_by(User.created_at.desc()).all()
    return [
        UserProfileResponse(
            id=u.id,
            full_name=u.full_name,
            email=u.email,
            role=u.role,
            status=u.status,
            created_at=u.created_at.isoformat() if u.created_at else "",
        )
        for u in users
    ]


@router.patch("/users/{user_id}/status", response_model=UserProfileResponse)
def admin_update_user_status(
    user_id: str,
    req: UserStatusUpdateRequest,
    auth: AuthenticatedContext = Depends(require_admin_write),
    db: Session = Depends(get_gateway_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    if target.id == auth.user.id or target.role == "RTO_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrator accounts cannot be disabled via user management.",
        )

    target.status = req.status
    if req.status == "DISABLED":
        now = datetime.now(timezone.utc)
        (
            db.query(UserSession)
            .filter(UserSession.user_id == target.id, UserSession.is_revoked == False)  # noqa: E712
            .update({"is_revoked": True, "revoked_at": now})
        )
    db.commit()
    db.refresh(target)
    return UserProfileResponse(
        id=target.id,
        full_name=target.full_name,
        email=target.email,
        role=target.role,
        status=target.status,
        created_at=target.created_at.isoformat() if target.created_at else "",
    )

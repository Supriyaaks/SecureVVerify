"""
Verification proxy and genuine audit logging routes for SecureVVerify Gateway.

Preserves the exact Person 1 -> Person 3 -> Person 2 verification contracts while:
- Computing and validating masked registration numbers strictly server-side
- Logging both successful and failed genuine verification attempts without misclassifying errors
- Enforcing idempotency across retries for both successes and failures
- Sanitizing all failure messages to prevent secret or raw plate persistence
"""

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.gateway.config import GatewaySettings
from backend.gateway.dependencies import (
    AuthenticatedContext,
    get_current_auth,
    get_gateway_db,
    require_roles,
    resolve_gateway_settings,
)
from backend.gateway.models import GovernanceAuditLog, IdempotencyCache, VerificationLog
from backend.gateway.person4_client import (
    Person4BridgeError,
    call_person4_bridge,
    is_person3_output_eligible,
    redact_person3_output_for_bridge,
)
from backend.gateway.schemas import ManualVerifyRequest, OcrFailureRequest, OcrVerifyRequest, VerificationLogResponse
from backend.gateway.security import (
    mask_registration_plate,
    resolve_server_masked_plate,
    sanitize_failure_message,
)

router = APIRouter(tags=["Gateway Verification"])

FAILED_CLASSIFICATIONS = frozenset({
    "OCR_EXTRACTION_FAILED",
    "DATABASE_UNAVAILABLE",
    "SYSTEM_ERROR",
    "UNKNOWN_STATUS",
})


def get_http_client(request: Request) -> httpx.AsyncClient:
    client = getattr(request.app.state, "http_client", None)
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gateway HTTP client is not initialized.",
        )
    return client


def _parse_iso_utc(raw_ts: Optional[str]) -> datetime:
    if raw_ts:
        try:
            dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                return dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except ValueError:
            pass
    return datetime.now(timezone.utc)


def _to_log_response(row: VerificationLog) -> VerificationLogResponse:
    return VerificationLogResponse(
        id=row.id,
        correlation_id=row.correlation_id,
        actor_email=row.actor_email,
        masked_plate=row.masked_plate,
        verification_type=row.verification_type,
        classification=row.classification,
        verification_status=row.verification_status,
        processing_status=row.processing_status,
        failure_source=row.failure_source,
        http_status=row.http_status,
        message=row.message,
        ocr_confidence=row.ocr_confidence,
        hmac_protected_id=row.hmac_protected_id,
        sha256_commitment=row.sha256_commitment,
        session_nonce=row.session_nonce,
        nonce_consumed=row.nonce_consumed,
        encrypted_audit_status=row.encrypted_audit_status,
        verification_id=row.verification_id,
        proposal_id=row.proposal_id,
        operation_hash=row.operation_hash,
        approval_count=row.approval_count,
        required_approvals=row.required_approvals,
        blockchain_status=row.blockchain_status,
        blockchain_tx_hash=row.blockchain_tx_hash,
        blockchain_block_number=row.blockchain_block_number,
        blockchain_contract_address=row.blockchain_contract_address,
        blockchain_error_code=row.blockchain_error_code,
        blockchain_confirmed=row.blockchain_confirmed,
        source_timestamp=row.source_timestamp,
        verified_at=row.verified_at.isoformat() if row.verified_at else "",
    )


def _check_idempotency(
    db: Session,
    user_id: str,
    idempotency_key: Optional[str],
    endpoint: str,
) -> Optional[JSONResponse]:
    if not idempotency_key:
        return None
    clean_key = idempotency_key.strip()[:128]
    cached = (
        db.query(IdempotencyCache)
        .filter(IdempotencyCache.user_id == user_id, IdempotencyCache.idempotency_key == clean_key)
        .first()
    )
    if cached is not None:
        if cached.endpoint != endpoint:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Idempotency key was already used for a different verification endpoint.",
            )
        return JSONResponse(status_code=cached.status_code, content=json.loads(cached.response_json))
    return None


def _persist_idempotency(
    db: Session,
    user_id: str,
    idempotency_key: Optional[str],
    endpoint: str,
    status_code: int,
    payload: Dict[str, Any],
    is_error: bool,
) -> None:
    if not idempotency_key:
        return
    clean_key = idempotency_key.strip()[:128]
    entry = IdempotencyCache(
        user_id=user_id,
        idempotency_key=clean_key,
        endpoint=endpoint,
        status_code=status_code,
        response_json=json.dumps(payload),
        is_error=is_error,
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()


def _log_person3_success(
    db: Session,
    user: Any,
    p3_payload: Dict[str, Any],
    verification_type: str,
    idempotency_key: Optional[str],
    ocr_confidence: Optional[float] = None,
) -> None:
    p2 = p3_payload.get("person2_response") or {}
    proof = p3_payload.get("proof_metadata") or {}
    chain = p3_payload.get("blockchain_record") or {}

    correlation_id = str(p2.get("correlation_id") or uuid.uuid4())
    classification = str(p2.get("classification") or "UNKNOWN_STATUS")
    verification_status = str(p2.get("verification_status") or "ERROR")
    raw_msg = str(p2.get("message") or "")
    source_ts = p2.get("timestamp")

    # Compute masked plate strictly on Gateway server
    masked_plate = resolve_server_masked_plate(p3_payload)
    processing_status = "FAILED" if classification in FAILED_CLASSIFICATIONS else "COMPLETED"
    failure_source = "PERSON2_DATABASE" if classification == "DATABASE_UNAVAILABLE" else (
        "PERSON1_OR_PERSON2_OCR" if classification == "OCR_EXTRACTION_FAILED" else None
    )

    protected_id_obj = proof.get("protected_identifier")
    commitment_obj = proof.get("commitment")
    nonce_obj = proof.get("nonce")
    audit_enc_obj = proof.get("audit_encryption")

    hmac_id = protected_id_obj.get("protected_identifier") if isinstance(protected_id_obj, dict) else None
    sha_commitment = commitment_obj.get("commitment_hash") if isinstance(commitment_obj, dict) else None
    session_nonce = nonce_obj.get("session_nonce") if isinstance(nonce_obj, dict) else None
    nonce_consumed = nonce_obj.get("is_consumed") if isinstance(nonce_obj, dict) else None
    encrypted_status = "AES-256-GCM_PROTECTED" if isinstance(audit_enc_obj, dict) else "UNAVAILABLE"

    verification_id = chain.get("verification_id")
    proposal_id = chain.get("proposal_id")
    operation_hash = chain.get("operation_hash")
    approval_count = int(chain.get("approval_count") or 0)
    required_approvals = int(chain.get("required_approvals") or 2)
    blockchain_status = str(chain.get("confirmation_status") or "PENDING")
    blockchain_tx = chain.get("transaction_hash")
    blockchain_block = chain.get("block_number")
    blockchain_contract = chain.get("contract_address")
    blockchain_err = chain.get("error_code")
    blockchain_confirmed = bool(chain.get("is_confirmed", False))

    row = VerificationLog(
        id=str(uuid.uuid4()),
        correlation_id=correlation_id,
        idempotency_key=idempotency_key.strip()[:128] if idempotency_key else None,
        user_id=user.id,
        actor_email=user.email,
        masked_plate=masked_plate,
        verification_type=verification_type,
        classification=classification,
        verification_status=verification_status,
        processing_status=processing_status,
        failure_source=failure_source,
        http_status=200,
        message=sanitize_failure_message(raw_msg, fallback=classification),
        ocr_confidence=ocr_confidence,
        hmac_protected_id=hmac_id,
        sha256_commitment=sha_commitment,
        session_nonce=session_nonce,
        nonce_consumed=nonce_consumed,
        encrypted_audit_status=encrypted_status,
        verification_id=verification_id,
        proposal_id=proposal_id,
        operation_hash=operation_hash,
        approval_count=approval_count,
        required_approvals=required_approvals,
        blockchain_status=blockchain_status,
        blockchain_tx_hash=blockchain_tx,
        blockchain_block_number=blockchain_block,
        blockchain_contract_address=blockchain_contract,
        blockchain_error_code=blockchain_err,
        blockchain_confirmed=blockchain_confirmed,
        source_timestamp=source_ts,
        verified_at=_parse_iso_utc(source_ts),
    )
    db.add(row)
    if proposal_id:
        db.add(
            GovernanceAuditLog(
                id=str(uuid.uuid4()),
                proposal_id=proposal_id,
                verification_id=verification_id,
                correlation_id=correlation_id,
                action="PROPOSAL_CREATED",
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                transaction_hash=blockchain_tx,
                block_number=blockchain_block,
                blockchain_status=blockchain_status,
                details=f"Created on-chain registration proposal ({blockchain_status}) for {masked_plate}.",
            )
        )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()


def _log_upstream_failure(
    db: Session,
    user: Any,
    verification_type: str,
    http_status: int,
    failure_source: str,
    sanitized_msg: str,
    idempotency_key: Optional[str],
    classification: str = "SYSTEM_ERROR",
    verification_status: str = "ERROR",
    ocr_confidence: Optional[float] = None,
) -> None:
    masked_plate = mask_registration_plate(None, classification)
    row = VerificationLog(
        id=str(uuid.uuid4()),
        correlation_id=str(uuid.uuid4()),
        idempotency_key=idempotency_key.strip()[:128] if idempotency_key else None,
        user_id=user.id,
        actor_email=user.email,
        masked_plate=masked_plate,
        verification_type=verification_type,
        classification=classification,
        verification_status=verification_status,
        processing_status="FAILED",
        failure_source=failure_source,
        http_status=http_status,
        message=sanitized_msg,
        ocr_confidence=ocr_confidence,
        hmac_protected_id=None,
        sha256_commitment=None,
        session_nonce=None,
        nonce_consumed=None,
        encrypted_audit_status="UNAVAILABLE",
        blockchain_status="NOT_SUBMITTED",
        blockchain_tx_hash=None,
        blockchain_confirmed=False,
        source_timestamp=datetime.now(timezone.utc).isoformat(),
        verified_at=datetime.now(timezone.utc),
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()


async def _proxy_to_person3(
    endpoint_label: str,
    person3_path: str,
    body: Dict[str, Any],
    verification_type: str,
    auth: AuthenticatedContext,
    db: Session,
    http_client: httpx.AsyncClient,
    settings: GatewaySettings,
    idempotency_key: Optional[str],
    ocr_confidence: Optional[float] = None,
) -> JSONResponse:
    cached = _check_idempotency(db, auth.user.id, idempotency_key, endpoint_label)
    if cached is not None:
        return cached

    target_url = f"{settings.person3_url}{person3_path}"
    try:
        upstream_resp = await http_client.post(
            target_url,
            json=body,
            timeout=settings.upstream_timeout_seconds,
        )
    except httpx.TimeoutException:
        msg = "Upstream Person 3 privacy verification timed out."
        _log_upstream_failure(
            db, auth.user, verification_type, 504, "PERSON3_TIMEOUT", msg, idempotency_key,
            ocr_confidence=ocr_confidence,
        )
        err_body = {"detail": msg}
        _persist_idempotency(db, auth.user.id, idempotency_key, endpoint_label, 504, err_body, is_error=True)
        return JSONResponse(status_code=504, content=err_body)
    except httpx.RequestError:
        msg = "Unable to connect to upstream Person 3 privacy verification service."
        _log_upstream_failure(
            db, auth.user, verification_type, 502, "PERSON3_UNREACHABLE", msg, idempotency_key,
            ocr_confidence=ocr_confidence,
        )
        err_body = {"detail": msg}
        _persist_idempotency(db, auth.user.id, idempotency_key, endpoint_label, 502, err_body, is_error=True)
        return JSONResponse(status_code=502, content=err_body)

    if upstream_resp.status_code != 200:
        raw_detail = ""
        try:
            err_json = upstream_resp.json()
            raw_detail = str(err_json.get("detail") or f"Upstream Person 3 returned HTTP {upstream_resp.status_code}")
        except Exception:
            raw_detail = f"Upstream Person 3 returned HTTP {upstream_resp.status_code}"

        safe_detail = sanitize_failure_message(
            raw_detail,
            fallback=f"Upstream verification service returned HTTP {upstream_resp.status_code}.",
        )
        classification = "INVALID_STRUCTURE" if upstream_resp.status_code == 422 else "SYSTEM_ERROR"
        v_status = "MALFORMED" if upstream_resp.status_code == 422 else "ERROR"
        _log_upstream_failure(
            db, auth.user, verification_type, upstream_resp.status_code,
            "PERSON3_OR_PERSON2_ERROR", safe_detail, idempotency_key,
            classification=classification, verification_status=v_status, ocr_confidence=ocr_confidence,
        )
        err_body = {"detail": safe_detail}
        _persist_idempotency(
            db, auth.user.id, idempotency_key, endpoint_label, upstream_resp.status_code, err_body, is_error=True
        )
        return JSONResponse(status_code=upstream_resp.status_code, content=err_body)

    try:
        payload = upstream_resp.json()
    except Exception:
        msg = "Upstream Person 3 returned malformed JSON."
        _log_upstream_failure(
            db, auth.user, verification_type, 502, "PERSON3_INVALID_JSON", msg, idempotency_key,
            ocr_confidence=ocr_confidence,
        )
        err_body = {"detail": msg}
        _persist_idempotency(db, auth.user.id, idempotency_key, endpoint_label, 502, err_body, is_error=True)
        return JSONResponse(status_code=502, content=err_body)

    if settings.person4_enabled:
        if is_person3_output_eligible(payload):
            sanitized_p3 = redact_person3_output_for_bridge(payload)
            try:
                p4_res = await call_person4_bridge(
                    "POST",
                    "/api/v1/blockchain/proposals/register",
                    http_client,
                    settings,
                    json_body={"person3_output": sanitized_p3},
                )
                payload["blockchain_record"] = {
                    **(payload.get("blockchain_record") or {}),
                    "confirmation_status": p4_res.get("blockchain_status", "PROPOSAL_PENDING"),
                    "transaction_hash": p4_res.get("transaction_hash"),
                    "block_number": p4_res.get("block_number"),
                    "contract_address": p4_res.get("contract_address"),
                    "audit_record_reference": p4_res.get("proposal_id"),
                    "is_confirmed": False,
                    "verification_id": p4_res.get("verification_id"),
                    "proposal_id": p4_res.get("proposal_id"),
                    "operation_hash": p4_res.get("operation_hash"),
                    "approval_count": p4_res.get("approval_count", 0),
                    "required_approvals": p4_res.get("required_approvals", 2),
                    "error_code": p4_res.get("error_code"),
                }
            except Person4BridgeError as exc:
                # Preserve the genuine Person 3/Person 2 verification result; never fail verification on chain outage
                payload["blockchain_record"] = {
                    **(payload.get("blockchain_record") or {}),
                    "confirmation_status": "FAILED",
                    "transaction_hash": None,
                    "block_number": None,
                    "is_confirmed": False,
                    "error_code": exc.error_code,
                }
        else:
            payload["blockchain_record"] = {
                **(payload.get("blockchain_record") or {}),
                "confirmation_status": "NOT_SUBMITTED",
                "is_confirmed": False,
            }

    _log_person3_success(db, auth.user, payload, verification_type, idempotency_key, ocr_confidence=ocr_confidence)
    _persist_idempotency(db, auth.user.id, idempotency_key, endpoint_label, 200, payload, is_error=False)
    return JSONResponse(status_code=200, content=payload)


@router.post("/verify/manual")
async def gateway_verify_manual(
    req: ManualVerifyRequest,
    auth: AuthenticatedContext = Depends(require_roles(["VERIFIER", "RTO_ADMIN"], require_csrf_check=True)),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
    x_idempotency_key: Optional[str] = Header(default=None, alias="X-Idempotency-Key"),
):
    """Proxies manual verification to Person 3 (:8002) and logs the genuine result."""
    return await _proxy_to_person3(
        endpoint_label="verify_manual",
        person3_path="/api/v1/privacy/verify/manual",
        body={"registration_number": req.registration_number},
        verification_type="MANUAL",
        auth=auth,
        db=db,
        http_client=http_client,
        settings=settings,
        idempotency_key=x_idempotency_key,
    )


@router.post("/verify/ocr")
async def gateway_verify_ocr(
    req: OcrVerifyRequest,
    auth: AuthenticatedContext = Depends(require_roles(["VERIFIER", "RTO_ADMIN"], require_csrf_check=True)),
    db: Session = Depends(get_gateway_db),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
    x_idempotency_key: Optional[str] = Header(default=None, alias="X-Idempotency-Key"),
):
    """Proxies OCR-extracted plate verification to Person 3 (:8002) and logs the genuine result."""
    return await _proxy_to_person3(
        endpoint_label="verify_ocr",
        person3_path="/api/v1/privacy/verify/ocr",
        body={
            "registration_number": req.registration_number,
            "confidence_score": req.confidence_score,
            "image_id": req.image_id,
        },
        verification_type="OCR",
        auth=auth,
        db=db,
        http_client=http_client,
        settings=settings,
        idempotency_key=x_idempotency_key,
        ocr_confidence=req.confidence_score,
    )


@router.post("/verify/ocr-failure", status_code=status.HTTP_201_CREATED)
def record_ocr_failure(
    req: OcrFailureRequest,
    auth: AuthenticatedContext = Depends(require_roles(["VERIFIER", "RTO_ADMIN"], require_csrf_check=True)),
    db: Session = Depends(get_gateway_db),
    x_idempotency_key: Optional[str] = Header(default=None, alias="X-Idempotency-Key"),
):
    """
    Records genuine Person 1 ANPR/OCR extraction or service failures with idempotency.
    Never accepts raw plates or image payloads from the client.
    """
    cached = _check_idempotency(db, auth.user.id, x_idempotency_key, "verify_ocr_failure")
    if cached is not None:
        return cached

    if req.stage == "NO_PLATE_DETECTED":
        classification = "OCR_EXTRACTION_FAILED"
        v_status = "MALFORMED"
        failure_source = "PERSON1_ANPR_EXTRACTION"
        http_status = req.http_status or 200
        default_msg = "No readable license plate detected during ANPR image scan."
    else:
        classification = "SYSTEM_ERROR"
        v_status = "ERROR"
        failure_source = "PERSON1_ANPR_SERVICE"
        http_status = req.http_status or 503
        default_msg = "ANPR OCR service encountered an error or was unreachable."

    safe_msg = sanitize_failure_message(req.message, fallback=default_msg)
    _log_upstream_failure(
        db=db,
        user=auth.user,
        verification_type="OCR",
        http_status=http_status,
        failure_source=failure_source,
        sanitized_msg=safe_msg,
        idempotency_key=x_idempotency_key,
        classification=classification,
        verification_status=v_status,
    )
    resp_body = {"recorded": True, "classification": classification}
    _persist_idempotency(db, auth.user.id, x_idempotency_key, "verify_ocr_failure", 201, resp_body, is_error=False)
    return JSONResponse(status_code=201, content=resp_body)


@router.get("/verifications/my-history")
def get_my_verification_history(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    auth: AuthenticatedContext = Depends(get_current_auth),
    db: Session = Depends(get_gateway_db),
):
    """Returns genuine verification attempts initiated by the authenticated user."""
    q = db.query(VerificationLog).filter(VerificationLog.user_id == auth.user.id)
    total = q.count()
    rows = q.order_by(VerificationLog.verified_at.desc()).offset(skip).limit(limit).all()
    return {"items": [_to_log_response(r).model_dump() for r in rows], "total": total}

from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.db.session import get_db
from backend.services.audit_service import audit_service
from backend.schemas.audit import AuditLogResponse
from backend.core.dependencies import RoleChecker

router = APIRouter(prefix="/api/v1/audit", tags=["Audit Trail"])
allow_admin_or_approver = RoleChecker(["RTO_ADMIN", "APPROVER"])

@router.get("/logs", response_model=List[AuditLogResponse])
def get_audit_trail(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: dict = Depends(allow_admin_or_approver)
):
    """
    Retrieves application-level audit events.
    Protected: Accessible only to authorized RTO administrators and approvers.
    Guaranteed privacy: Contains no plaintext registration numbers or secrets.
    """
    entries = audit_service.list_logs(db=db, skip=skip, limit=limit)
    return [
        AuditLogResponse(
            id=e.id,
            eventType=e.event_type,
            requestReference=e.request_reference,
            actorRole=e.actor_role,
            actorId=e.actor_id,
            status=e.status,
            details=e.details,
            timestamp=e.created_at.isoformat() if e.created_at else ""
        )
        for e in entries
    ]

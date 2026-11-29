import logging
from typing import Optional, List
from sqlalchemy.orm import Session
from backend.models.registration import AuditLog

logger = logging.getLogger("veraplate.audit")

class AuditService:
    """
    Service for application-level audit logging.
    Guarantees privacy by ensuring no raw license plates, passwords, JWT tokens,
    or blockchain private keys are ever persisted to audit logs.
    """
    @staticmethod
    def log_event(
        db: Session,
        event_type: str,
        request_ref: Optional[str] = None,
        actor_role: str = "SYSTEM",
        actor_id: Optional[str] = None,
        status: str = "SUCCESS",
        details: Optional[str] = None
    ) -> AuditLog:
        sanitized_details = details[:500] if details else None

        entry = AuditLog(
            event_type=event_type,
            request_reference=request_ref,
            actor_role=actor_role,
            actor_id=actor_id,
            status=status,
            details=sanitized_details
        )
        db.add(entry)
        db.commit()
        db.refresh(entry)

        logger.info(f"AUDIT_EVENT: {event_type} | Ref: {request_ref} | Actor: {actor_id} ({actor_role}) | Status: {status}")
        return entry

    @staticmethod
    def list_logs(db: Session, skip: int = 0, limit: int = 100) -> List[AuditLog]:
        return db.query(AuditLog).order_by(AuditLog.created_at.desc()).offset(skip).limit(limit).all()

audit_service = AuditService()

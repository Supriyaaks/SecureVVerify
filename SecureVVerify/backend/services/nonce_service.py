import secrets
import hashlib
from typing import Optional
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from backend.models.registration import Nonce

class NonceService:
    """
    Cryptographically secure nonce lifecycle and replay protection service.
    Enforces atomic consumption, single-use, actor binding, and expiration guarantees.
    """
    @staticmethod
    def _hash_nonce(raw_nonce: str) -> str:
        return hashlib.sha256(raw_nonce.encode("utf-8")).hexdigest()

    @classmethod
    def generate_nonce(
        cls,
        db: Session,
        request_ref: str,
        actor_id: Optional[str] = None,
        expiry_minutes: int = 10
    ) -> str:
        """
        Generates, hashes, and stores a fresh nonce for a request reference and actor.
        """
        raw_nonce = secrets.token_hex(16)
        nonce_hash = cls._hash_nonce(raw_nonce)
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=expiry_minutes)

        record = Nonce(
            request_reference=request_ref,
            actor_id=actor_id,
            nonce_hash=nonce_hash,
            is_used=False,
            expires_at=expires_at
        )
        db.add(record)
        db.commit()
        db.refresh(record)

        return raw_nonce

    @classmethod
    def validate_and_consume(
        cls,
        db: Session,
        request_ref: str,
        raw_nonce: str,
        actor_id: Optional[str] = None
    ) -> bool:
        """
        Validates that a nonce exists, matches the bound actor, has not been used,
        and has not expired. Consumes it atomically using a conditional database update
        to prevent concurrent replay attacks.
        """
        if not raw_nonce or not str(raw_nonce).strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Nonce token is mandatory for replay protection."
            )
        if not request_ref or not str(request_ref).strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Request reference is required for replay protection."
            )

        nonce_hash = cls._hash_nonce(str(raw_nonce).strip())

        record = db.query(Nonce).filter(
            Nonce.request_reference == request_ref,
            Nonce.nonce_hash == nonce_hash
        ).first()

        if not record:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid nonce token for the specified request reference."
            )

        if record.is_used:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Replay attack detected: Nonce has already been consumed."
            )

        # Actor binding verification: prevent nonces generated for Officer A from being used by Officer B
        if actor_id and record.actor_id and record.actor_id != actor_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Actor mismatch: Nonce was issued to '{record.actor_id}', cannot be consumed by '{actor_id}'."
            )

        now = datetime.now(timezone.utc)
        expires_at = record.expires_at if record.expires_at.tzinfo else record.expires_at.replace(tzinfo=timezone.utc)
        if now > expires_at:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Nonce has expired. Please request a fresh nonce token."
            )

        # Atomic conditional update: ensures only one concurrent transaction consumes the nonce
        updated_rows = db.query(Nonce).filter(
            Nonce.id == record.id,
            Nonce.is_used == False
        ).update({"is_used": True}, synchronize_session="fetch")
        db.commit()

        if updated_rows == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Replay attack detected: Nonce was consumed by a concurrent transaction."
            )

        return True

nonce_service = NonceService()

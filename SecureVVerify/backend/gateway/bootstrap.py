"""
Idempotent single RTO Administrator provisioning for SecureVVerify Gateway.

Reads RTO_ADMIN_EMAIL and RTO_ADMIN_PASSWORD (or RTO_ADMIN_PASSWORD_HASH) from environment
variables. Never hardcodes credentials, never exposes passwords in logs, and refuses to
create more than one RTO_ADMIN account.
"""

import logging
import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.gateway.config import GatewaySettings, get_gateway_settings
from backend.gateway.database import create_gateway_engine, create_session_factory, run_gateway_migrations
from backend.gateway.models import GovernanceAuditLog, User, UserSession
from backend.gateway.security import (
    hash_password,
    validate_email_format,
    validate_ethereum_address,
    validate_password_strength,
)

logger = logging.getLogger("svv_gateway.bootstrap")


def ensure_rto_admin(db: Session, settings: GatewaySettings) -> Optional[User]:
    """
    Idempotently provisions at most one RTO_ADMIN user from protected env config.
    Returns the existing or created User, or None if not configured.
    """
    existing_admin = db.query(User).filter(User.role == "RTO_ADMIN").first()
    if existing_admin is not None:
        return existing_admin

    if not settings.rto_admin_email:
        logger.warning("RTO_ADMIN_EMAIL not configured; RTO Admin account not provisioned.")
        return None

    try:
        clean_email = validate_email_format(settings.rto_admin_email)
    except ValueError as exc:
        logger.error("Invalid RTO_ADMIN_EMAIL format during bootstrap: %s", str(exc))
        return None

    # Prevent conflict if a verifier already registered with that email
    existing_email = db.query(User).filter(User.email == clean_email).first()
    if existing_email is not None:
        logger.error("Cannot bootstrap RTO_ADMIN: configured email already belongs to a non-admin account.")
        return None

    password_hash = settings.rto_admin_password_hash
    if not password_hash:
        raw_pw = settings.rto_admin_password
        if not raw_pw:
            logger.warning("RTO_ADMIN_PASSWORD / RTO_ADMIN_PASSWORD_HASH not set; RTO Admin not provisioned.")
            return None
        try:
            validate_password_strength(raw_pw)
        except ValueError as exc:
            logger.error("Configured RTO_ADMIN_PASSWORD failed strength validation: %s", str(exc))
            return None
        password_hash = hash_password(raw_pw)

    admin_user = User(
        id=str(uuid.uuid4()),
        full_name=settings.rto_admin_full_name or "RTO Administrator",
        email=clean_email,
        password_hash=password_hash,
        role="RTO_ADMIN",
        status="ACTIVE",
    )
    db.add(admin_user)
    db.commit()
    db.refresh(admin_user)
    logger.info("Provisioned single RTO_ADMIN account from environment configuration.")
    return admin_user


def provision_rto_approver_slot(
    db: Session,
    slot: int,
    email: str,
    full_name: str,
    wallet_address: str,
    password: Optional[str] = None,
    password_hash: Optional[str] = None,
    allow_replace: bool = False,
    actor_user: Optional[User] = None,
) -> User:
    """
    Safely provisions or replaces one of the 3 fixed RTO_APPROVER accounts (slot 1, 2, or 3).
    Never overwrites RTO_ADMIN, rejects duplicate slots/wallets, and hashes passwords with Argon2id.
    """
    if slot not in (1, 2, 3):
        raise ValueError("Approver slot must be 1, 2, or 3.")

    clean_email = validate_email_format(email)
    clean_name = (full_name or f"RTO Approver {slot}").strip()
    if len(clean_name) < 2:
        raise ValueError("Approver full name must be at least 2 characters.")
    clean_wallet = validate_ethereum_address(wallet_address)

    if password_hash:
        if not password_hash.startswith("$argon2id$"):
            raise ValueError("Pre-hashed approver password must use Argon2id.")
        final_hash = password_hash
    elif password:
        validate_password_strength(password)
        final_hash = hash_password(password)
    else:
        raise ValueError(f"Approver slot {slot} requires a configured password or password hash.")

    # Never allow email or slot collision with RTO_ADMIN or active non-slot accounts
    email_owner = db.query(User).filter(User.email == clean_email).first()
    if email_owner is not None:
        if email_owner.role == "RTO_ADMIN":
            raise ValueError("Cannot provision RTO_APPROVER using the RTO_ADMIN email.")
        if email_owner.approver_slot != slot or not allow_replace:
            raise ValueError(f"Email {clean_email} is already assigned to another account.")

    # Ensure no OTHER slot holds the same wallet address
    wallet_owners = db.query(User).filter(User.wallet_address.isnot(None)).all()
    for owner in wallet_owners:
        if owner.wallet_address and owner.wallet_address.lower() == clean_wallet.lower():
            if owner.approver_slot != slot:
                raise ValueError(
                    f"Wallet address {clean_wallet} is already bound to approver slot {owner.approver_slot}."
                )

    existing_slot_user = db.query(User).filter(User.approver_slot == slot).first()
    if existing_slot_user is not None:
        if not allow_replace:
            raise ValueError(f"Approver slot {slot} is already assigned to another account.")
        now = datetime.now(timezone.utc)
        (
            db.query(UserSession)
            .filter(UserSession.user_id == existing_slot_user.id, UserSession.is_revoked == False)  # noqa: E712
            .update({"is_revoked": True, "revoked_at": now})
        )
        # Release unique slot/wallet binding while keeping historic account disabled for FK auditability
        existing_slot_user.status = "DISABLED"
        existing_slot_user.approver_slot = None
        existing_slot_user.wallet_address = None
        db.flush()

        # If replacing with same email that was disabled cleanly, ensure email uniqueness handled cleanly
        if email_owner is not None and email_owner.id == existing_slot_user.id:
            email_owner.full_name = clean_name
            email_owner.password_hash = final_hash
            email_owner.role = "RTO_APPROVER"
            email_owner.approver_slot = slot
            email_owner.wallet_address = clean_wallet
            email_owner.status = "ACTIVE"
            db.add(
                GovernanceAuditLog(
                    id=str(uuid.uuid4()),
                    action="APPROVER_REPLACED",
                    actor_user_id=actor_user.id if actor_user else email_owner.id,
                    actor_email=actor_user.email if actor_user else clean_email,
                    actor_role=actor_user.role if actor_user else "SYSTEM",
                    approver_slot=slot,
                    wallet_address=clean_wallet,
                    details=f"Rotated RTO_APPROVER credentials for slot {slot}.",
                )
            )
            db.commit()
            db.refresh(email_owner)
            return email_owner

    approver = User(
        id=str(uuid.uuid4()),
        full_name=clean_name,
        email=clean_email,
        password_hash=final_hash,
        role="RTO_APPROVER",
        approver_slot=slot,
        wallet_address=clean_wallet,
        status="ACTIVE",
    )
    db.add(approver)
    db.flush()
    db.add(
        GovernanceAuditLog(
            id=str(uuid.uuid4()),
            action="APPROVER_PROVISIONED",
            actor_user_id=actor_user.id if actor_user else approver.id,
            actor_email=actor_user.email if actor_user else clean_email,
            actor_role=actor_user.role if actor_user else "SYSTEM",
            approver_slot=slot,
            wallet_address=clean_wallet,
            details=f"Provisioned RTO_APPROVER slot {slot} bound to wallet {clean_wallet}.",
        )
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ValueError(f"Approver provisioning rejected by uniqueness constraint: {exc}") from exc
    db.refresh(approver)
    return approver


def ensure_rto_approvers(db: Session, settings: GatewaySettings) -> Dict[int, User]:
    """
    Idempotently provisions configured RTO_APPROVER slots (1..3) from protected env config.
    Refuses duplicate slots or duplicate wallet bindings; never overwrites RTO_ADMIN.
    """
    provisioned: Dict[int, User] = {}
    seen_wallets: set = set()
    candidates: List[int] = []

    for slot in (1, 2, 3):
        cfg = settings.approver_slots.get(slot)
        existing = db.query(User).filter(User.approver_slot == slot).first()
        if existing is not None:
            provisioned[slot] = existing
            if existing.wallet_address:
                seen_wallets.add(existing.wallet_address.lower())
            continue
        if cfg and cfg.email and cfg.wallet_address and (cfg.password or cfg.password_hash):
            candidates.append(slot)

    for slot in candidates:
        cfg = settings.approver_slots[slot]
        try:
            wallet_clean = validate_ethereum_address(cfg.wallet_address or "")
            if wallet_clean.lower() in seen_wallets:
                logger.error("Duplicate approver wallet detected for slot %s; skipping.", slot)
                continue
            user = provision_rto_approver_slot(
                db=db,
                slot=slot,
                email=cfg.email or "",
                full_name=cfg.full_name,
                wallet_address=wallet_clean,
                password=cfg.password,
                password_hash=cfg.password_hash,
                allow_replace=False,
            )
            seen_wallets.add(wallet_clean.lower())
            provisioned[slot] = user
            logger.info("Provisioned RTO_APPROVER slot %s.", slot)
        except ValueError as exc:
            logger.error("Skipped RTO_APPROVER slot %s provisioning: %s", slot, str(exc))

    return provisioned


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    cfg = get_gateway_settings()
    eng = create_gateway_engine(cfg.gateway_database_url)
    run_gateway_migrations(eng)
    SessionMaker = create_session_factory(eng)
    with SessionMaker() as session:
        user = ensure_rto_admin(session, cfg)
        approvers = ensure_rto_approvers(session, cfg)
        print("RTO Admin status:", "provisioned" if user else "not_configured")
        print("RTO Approver slots:", sorted(approvers.keys()))

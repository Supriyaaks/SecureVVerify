"""
FastAPI dependencies for database access, HttpOnly cookie session validation,
CSRF enforcement, and strict server-side Role-Based Access Control (RBAC).
"""

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Generator, Iterable, Optional

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.gateway.config import GatewaySettings, get_gateway_settings
from backend.gateway.database import check_gateway_db_health
from backend.gateway.models import User, UserSession
from backend.gateway.security import decode_jwt_token, validate_ethereum_address, verify_csrf_token

ACCESS_COOKIE_NAME = "svv_access_token"
CSRF_COOKIE_NAME = "svv_csrf_token"


@dataclass
class AuthenticatedContext:
    user: User
    session: UserSession


def resolve_gateway_settings(request: Request) -> GatewaySettings:
    return getattr(request.app.state, "settings", None) or get_gateway_settings()


def get_gateway_db(request: Request) -> Generator[Session, None, None]:
    session_factory = getattr(request.app.state, "session_factory", None)
    if session_factory is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gateway database is not initialized.",
        )

    db: Session = session_factory()
    try:
        if not check_gateway_db_health(db):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Gateway database is unavailable.",
            )
        yield db
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gateway database operation failed.",
        ) from exc
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _ensure_aware_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_current_auth(
    request: Request,
    db: Session = Depends(get_gateway_db),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
) -> AuthenticatedContext:
    """
    Validate HttpOnly JWT cookie, server-side session revocation/expiration,
    and active user status. Fails closed on missing/invalid/expired/revoked state.
    """
    token = request.cookies.get(ACCESS_COOKIE_NAME)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    if not settings.jwt_secret or len(settings.jwt_secret.encode("utf-8")) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gateway authentication configuration is incomplete.",
        )

    payload = decode_jwt_token(token, settings.jwt_secret)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session token is invalid or expired.",
        )

    jti = payload.get("jti")
    user_id = payload.get("sub")
    if not jti or not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed session token.",
        )

    session_row: Optional[UserSession] = (
        db.query(UserSession).filter(UserSession.jti == jti, UserSession.user_id == user_id).first()
    )
    if session_row is None or session_row.is_revoked:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been invalidated. Please log in again.",
        )

    now = datetime.now(timezone.utc)
    if now > _ensure_aware_utc(session_row.expires_at) or now > _ensure_aware_utc(session_row.absolute_expires_at):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has expired. Please log in again.",
        )

    user: Optional[User] = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found.",
        )
    if user.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled. Contact the RTO Administrator.",
        )
    if user.role != session_row.role or user.role != payload.get("role"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session role mismatch.",
        )

    if user.role == "RTO_APPROVER":
        if user.approver_slot not in (1, 2, 3) or not user.wallet_address:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Approver slot or wallet binding is missing for this account.",
            )
        try:
            validate_ethereum_address(user.wallet_address)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Approver wallet binding is invalid.",
            ) from exc
        if payload.get("approver_slot") != user.approver_slot:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session approver slot binding mismatch.",
            )

    return AuthenticatedContext(user=user, session=session_row)


def require_csrf(
    request: Request,
    auth: AuthenticatedContext = Depends(get_current_auth),
    x_csrf_token: Optional[str] = Header(default=None, alias="X-CSRF-Token"),
) -> AuthenticatedContext:
    """Enforce session-bound double-submit CSRF verification for state-changing requests."""
    cookie_csrf = request.cookies.get(CSRF_COOKIE_NAME)
    if not verify_csrf_token(
        cookie_token=cookie_csrf,
        header_token=x_csrf_token,
        csrf_secret=auth.session.csrf_secret,
        jti=auth.session.jti,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing CSRF token.",
        )
    return auth


def require_roles(allowed_roles: Iterable[str], require_csrf_check: bool = False):
    """Strict server-side RBAC dependency without hidden superuser bypasses."""
    allowed = frozenset(allowed_roles)

    def _checker(
        request: Request,
        auth: AuthenticatedContext = Depends(get_current_auth),
        x_csrf_token: Optional[str] = Header(default=None, alias="X-CSRF-Token"),
    ) -> AuthenticatedContext:
        if auth.user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied for your role.",
            )
        if require_csrf_check or request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            cookie_csrf = request.cookies.get(CSRF_COOKIE_NAME)
            if not verify_csrf_token(
                cookie_token=cookie_csrf,
                header_token=x_csrf_token,
                csrf_secret=auth.session.csrf_secret,
                jti=auth.session.jti,
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Invalid or missing CSRF token.",
                )
        return auth

    return _checker

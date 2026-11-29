"""
Authentication, registration, session management, CSRF, and password routes
for SecureVVerify Gateway.
"""

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.gateway.config import GatewaySettings
from backend.gateway.dependencies import (
    ACCESS_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    AuthenticatedContext,
    get_current_auth,
    get_gateway_db,
    require_csrf,
    resolve_gateway_settings,
)
from backend.gateway.models import User, UserSession
from backend.gateway.schemas import (
    AuthResponse,
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    SessionInfoResponse,
    UserProfileResponse,
)
from backend.gateway.security import (
    build_csrf_token,
    create_jwt_token,
    generate_csrf_secret,
    hash_password,
    normalize_email,
    validate_email_format,
    validate_ethereum_address,
    validate_password_strength,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Gateway Authentication"])


def _to_user_profile(user: User) -> UserProfileResponse:
    return UserProfileResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        status=user.status,
        created_at=user.created_at.isoformat() if user.created_at else "",
        approver_slot=user.approver_slot,
        wallet_address=user.wallet_address,
    )


def _to_session_info(sess: UserSession) -> SessionInfoResponse:
    return SessionInfoResponse(
        jti=sess.jti,
        issued_at=sess.issued_at.isoformat() if sess.issued_at else "",
        expires_at=sess.expires_at.isoformat() if sess.expires_at else "",
        absolute_expires_at=sess.absolute_expires_at.isoformat() if sess.absolute_expires_at else "",
    )


def _set_auth_cookies(
    response: Response,
    jwt_token: str,
    csrf_token: str,
    settings: GatewaySettings,
) -> None:
    max_age = settings.access_token_expire_minutes * 60
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=jwt_token,
        max_age=max_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/v1/gateway",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=max_age,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def _clear_auth_cookies(response: Response, settings: GatewaySettings) -> None:
    response.delete_cookie(
        key=ACCESS_COOKIE_NAME,
        path="/api/v1/gateway",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        path="/",
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
    )


@router.get("/csrf")
def get_csrf_bootstrap(response: Response, settings: GatewaySettings = Depends(resolve_gateway_settings)):
    """Issues a pre-login CSRF token cookie for clients needing an explicit CSRF bootstrap."""
    pre_token = secrets.token_hex(24)
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=pre_token,
        max_age=settings.access_token_expire_minutes * 60,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    return {"csrf_token": pre_token}


@router.post("/register", response_model=UserProfileResponse, status_code=status.HTTP_201_CREATED)
def register_verifier(
    req: RegisterRequest,
    db: Session = Depends(get_gateway_db),
):
    """
    Public Verifier registration.
    - Enforces email format, password strength, password confirmation, and unique email.
    - Unconditionally assigns role='VERIFIER' (no public RTO_ADMIN registration).
    """
    clean_name = req.full_name.strip()
    if len(clean_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Full name must be at least 2 characters.",
        )

    try:
        clean_email = validate_email_format(req.email)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc

    if req.password != req.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Passwords do not match.",
        )

    try:
        validate_password_strength(req.password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc

    existing = db.query(User).filter(User.email == clean_email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        id=str(uuid.uuid4()),
        full_name=clean_name,
        email=clean_email,
        password_hash=hash_password(req.password),
        role="VERIFIER",
        status="ACTIVE",
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        ) from exc
    db.refresh(user)
    return _to_user_profile(user)


@router.post("/login", response_model=AuthResponse)
def login(
    req: LoginRequest,
    response: Response,
    db: Session = Depends(get_gateway_db),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """
    Combined Verifier and RTO Admin login.
    Verifies Argon2id password hash, enforces active status and portal role separation,
    creates a server-side session record, and issues HttpOnly JWT + session-bound CSRF cookies.
    """
    if not settings.jwt_secret or len(settings.jwt_secret.encode("utf-8")) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gateway JWT configuration is incomplete.",
        )

    clean_email = normalize_email(req.email)
    user: Optional[User] = db.query(User).filter(User.email == clean_email).first()
    if user is None or not verify_password(req.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if user.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is disabled. Please contact the RTO Administrator.",
        )

    if req.portal_role and user.role != req.portal_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This portal is restricted to {req.portal_role} accounts.",
        )

    if user.role == "RTO_APPROVER":
        if user.approver_slot not in (1, 2, 3) or not user.wallet_address:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Approver account is missing a valid slot or bound wallet address.",
            )
        try:
            validate_ethereum_address(user.wallet_address)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Approver account has an invalid bound wallet address.",
            ) from exc

    now = datetime.now(timezone.utc)
    jti = str(uuid.uuid4())
    csrf_secret = generate_csrf_secret()
    expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    absolute_expires_at = now + timedelta(hours=settings.max_session_hours)

    sess = UserSession(
        jti=jti,
        user_id=user.id,
        role=user.role,
        csrf_secret=csrf_secret,
        issued_at=now,
        expires_at=expires_at,
        absolute_expires_at=absolute_expires_at,
        is_revoked=False,
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)

    jwt_claims = {"sub": user.id, "email": user.email, "role": user.role, "jti": jti}
    if user.role == "RTO_APPROVER":
        jwt_claims["approver_slot"] = user.approver_slot

    jwt_token, _, _ = create_jwt_token(
        payload=jwt_claims,
        secret=settings.jwt_secret,
        expire_minutes=settings.access_token_expire_minutes,
    )
    csrf_token = build_csrf_token(csrf_secret, jti)
    _set_auth_cookies(response, jwt_token, csrf_token, settings)

    return AuthResponse(
        user=_to_user_profile(user),
        session=_to_session_info(sess),
        csrf_token=csrf_token,
    )


@router.post("/refresh", response_model=AuthResponse)
def refresh_session(
    response: Response,
    auth: AuthenticatedContext = Depends(require_csrf),
    db: Session = Depends(get_gateway_db),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """
    Rotates the active session token within the absolute session lifetime ceiling.
    Revokes the prior jti immediately.
    """
    now = datetime.now(timezone.utc)
    abs_exp = auth.session.absolute_expires_at
    if abs_exp.tzinfo is None:
        abs_exp = abs_exp.replace(tzinfo=timezone.utc)
    if now >= abs_exp:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Maximum session duration reached. Please log in again.",
        )

    # Revoke old session token
    auth.session.is_revoked = True
    auth.session.revoked_at = now

    new_jti = str(uuid.uuid4())
    new_csrf_secret = generate_csrf_secret()
    sliding_exp = min(now + timedelta(minutes=settings.access_token_expire_minutes), abs_exp)
    ttl_minutes = max(1, int((sliding_exp - now).total_seconds() // 60))

    new_sess = UserSession(
        jti=new_jti,
        user_id=auth.user.id,
        role=auth.user.role,
        csrf_secret=new_csrf_secret,
        issued_at=now,
        expires_at=sliding_exp,
        absolute_expires_at=abs_exp,
        is_revoked=False,
    )
    db.add(new_sess)
    db.commit()
    db.refresh(new_sess)

    jwt_claims = {"sub": auth.user.id, "email": auth.user.email, "role": auth.user.role, "jti": new_jti}
    if auth.user.role == "RTO_APPROVER":
        jwt_claims["approver_slot"] = auth.user.approver_slot

    jwt_token, _, _ = create_jwt_token(
        payload=jwt_claims,
        secret=settings.jwt_secret,
        expire_minutes=ttl_minutes,
    )
    csrf_token = build_csrf_token(new_csrf_secret, new_jti)
    _set_auth_cookies(response, jwt_token, csrf_token, settings)

    return AuthResponse(
        user=_to_user_profile(auth.user),
        session=_to_session_info(new_sess),
        csrf_token=csrf_token,
    )


@router.post("/logout")
def logout(
    response: Response,
    auth: AuthenticatedContext = Depends(require_csrf),
    db: Session = Depends(get_gateway_db),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """Server-side logout: revokes current session jti and clears auth cookies."""
    auth.session.is_revoked = True
    auth.session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    _clear_auth_cookies(response, settings)
    return {"logged_out": True}


@router.get("/me", response_model=AuthResponse)
def get_me(
    response: Response,
    auth: AuthenticatedContext = Depends(get_current_auth),
    settings: GatewaySettings = Depends(resolve_gateway_settings),
):
    """Returns the authenticated user profile and ensures a fresh session-bound CSRF token."""
    csrf_token = build_csrf_token(auth.session.csrf_secret, auth.session.jti)
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        max_age=settings.access_token_expire_minutes * 60,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    return AuthResponse(
        user=_to_user_profile(auth.user),
        session=_to_session_info(auth.session),
        csrf_token=csrf_token,
    )


@router.post("/change-password")
def change_password(
    req: ChangePasswordRequest,
    auth: AuthenticatedContext = Depends(require_csrf),
    db: Session = Depends(get_gateway_db),
):
    """Updates password for the authenticated user and revokes other active sessions."""
    if not verify_password(req.current_password, auth.user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect.",
        )

    if req.new_password != req.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="New passwords do not match.",
        )

    if req.new_password == req.current_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="New password must differ from current password.",
        )

    try:
        validate_password_strength(req.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc

    auth.user.password_hash = hash_password(req.new_password)
    now = datetime.now(timezone.utc)
    # Revoke all other sessions for security
    (
        db.query(UserSession)
        .filter(
            UserSession.user_id == auth.user.id,
            UserSession.jti != auth.session.jti,
            UserSession.is_revoked == False,  # noqa: E712
        )
        .update({"is_revoked": True, "revoked_at": now})
    )
    db.commit()
    return {"updated": True}

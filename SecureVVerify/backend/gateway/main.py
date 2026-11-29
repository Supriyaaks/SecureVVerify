"""
SecureVVerify — Auth, Session & Audit Gateway FastAPI Entry Point (Port 8003).
"""

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator, Dict, Optional

import httpx
from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from backend.gateway.bootstrap import ensure_rto_admin, ensure_rto_approvers
from backend.gateway.config import GatewaySettings, get_gateway_settings
from backend.gateway.database import (
    check_gateway_db_health,
    create_gateway_engine,
    create_session_factory,
    run_gateway_migrations,
)
from backend.gateway.routes.admin import router as admin_router
from backend.gateway.routes.auth import router as auth_router
from backend.gateway.routes.governance import router as governance_router
from backend.gateway.routes.verify import router as verify_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("svv_gateway")


def create_gateway_app(
    settings_override: Optional[GatewaySettings] = None,
    http_client_override: Optional[httpx.AsyncClient] = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncGenerator[None, None]:
        cfg = settings_override or get_gateway_settings()
        application.state.settings = cfg

        engine = create_gateway_engine(cfg.gateway_database_url)
        run_gateway_migrations(engine)
        session_factory = create_session_factory(engine)
        application.state.engine = engine
        application.state.session_factory = session_factory

        with session_factory() as db:
            ensure_rto_admin(db, cfg)
            ensure_rto_approvers(db, cfg)

        owns_http = http_client_override is None
        application.state.http_client = http_client_override or httpx.AsyncClient(
            limits=httpx.Limits(max_connections=100, max_keepalive_connections=30, keepalive_expiry=30.0)
        )
        logger.info("SecureVVerify Gateway initialized.")
        try:
            yield
        finally:
            if owns_http and getattr(application.state, "http_client", None) is not None:
                await application.state.http_client.aclose()
            engine.dispose()

    cfg = settings_override or get_gateway_settings()
    app = FastAPI(
        title="SecureVVerify Auth, Session & Audit Gateway",
        description="Isolated gateway for authentication, RBAC sessions, server-side Person 2 proxying, and genuine audit logging.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )
    app.add_middleware(GZipMiddleware, minimum_size=1024)

    app.include_router(auth_router, prefix="/api/v1/gateway")
    app.include_router(verify_router, prefix="/api/v1/gateway")
    app.include_router(governance_router, prefix="/api/v1/gateway")
    app.include_router(admin_router, prefix="/api/v1/gateway")

    @app.get("/health", tags=["System"])
    @app.get("/api/v1/gateway/health", tags=["System"])
    async def health():
        return {"status": "healthy", "module": "Auth, Session & Audit Gateway"}

    @app.get("/ready", tags=["System"])
    @app.get("/api/v1/gateway/ready", tags=["System"])
    async def ready():
        session_factory = getattr(app.state, "session_factory", None)
        db_ok = False
        if session_factory is not None:
            try:
                with session_factory() as db:
                    db_ok = check_gateway_db_health(db)
            except Exception:
                db_ok = False

        http_client: Optional[httpx.AsyncClient] = getattr(app.state, "http_client", None)
        active_cfg: GatewaySettings = getattr(app.state, "settings", cfg)

        async def _probe(url: str) -> str:
            if http_client is None:
                return "unknown"
            try:
                r = await http_client.get(f"{url}/health", timeout=2.0)
                return "online" if r.status_code == 200 else f"http_{r.status_code}"
            except Exception:
                return "offline"

        async def _probe_person4(url: str) -> str:
            if http_client is None:
                return "unknown"
            try:
                r = await http_client.get(f"{url.rstrip('/')}/ready", timeout=2.0)
            except Exception:
                return "offline"
            if r.status_code == 503:
                return "not_ready"
            if r.status_code != 200:
                return f"http_{r.status_code}"
            try:
                body = r.json()
            except Exception:
                return "not_ready"
            if (
                isinstance(body, dict)
                and body.get("status") == "ready"
                and body.get("contract_aligned") is True
            ):
                return "online"
            return "not_ready"

        async def _disabled() -> str:
            return "disabled"

        p1_st, p2_st, p3_st, p4_st = await asyncio.gather(
            _probe(active_cfg.person1_url),
            _probe(active_cfg.person2_url),
            _probe(active_cfg.person3_url),
            _probe_person4(active_cfg.person4_base_url) if active_cfg.person4_enabled else _disabled(),
        )
        upstreams: Dict[str, str] = {
            "person1_anpr": p1_st,
            "person2_registry": p2_st,
            "person3_privacy": p3_st,
            "person4_blockchain": p4_st,
        }

        payload = {
            "status": "ready" if db_ok else "not_ready",
            "database": "OPERATIONAL" if db_ok else "UNAVAILABLE",
            "upstreams": upstreams,
            "admin_proxy_configured": bool(active_cfg.person2_admin_api_key),
        }
        if not db_ok:
            return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=payload)
        return payload

    return app


app = create_gateway_app()

if __name__ == "__main__":
    import os
    import uvicorn

    port = int(os.getenv("GATEWAY_PORT", "8003"))
    uvicorn.run("backend.gateway.main:app", host="127.0.0.1", port=port, reload=False)

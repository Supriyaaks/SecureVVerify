"""
SecureVVerify — Person 3: Privacy & Cryptographic Security Service.

FastAPI entry point running on port 8002.
Coordinates cryptographic transformations, session nonces, HMAC protected identifiers,
salted commitments, and AES-256-GCM authenticated encryption.
"""

import os
import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator
from fastapi import FastAPI, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from svv_person3.config import Settings, ConfigurationError, load_settings
from svv_person3.services.pipeline import Person3Pipeline
from svv_person3.api.router import router as privacy_router, get_pipeline
from svv_person3.api.schemas import HealthResponse, ReadinessResponse

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("svv_person3.main")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """
    Application lifespan context manager:
    - Startup: Validates cryptographic configuration fail-closed and initializes
      the shared Person3Pipeline instance.
    - Shutdown: Safely closes owned pipeline resources, network connections, and nonce databases.
    """
    owns_pipeline = False
    if not hasattr(app.state, "pipeline") or app.state.pipeline is None:
        logger.info("Initializing Person 3 Cryptographic Privacy Pipeline...")
        settings: Settings = getattr(app.state, "settings", None) or load_settings()

        # Fail startup clearly if cryptographic keys are unconfigured or invalid length
        try:
            settings.get_hmac_key_bytes()
            settings.get_aes_key_bytes()
        except ConfigurationError as e:
            logger.critical("Person 3 cryptographic configuration failure during startup: %s", str(e))
            raise RuntimeError(f"Person 3 startup aborted due to configuration error: {str(e)}") from e

        # Initialize the shared Person3Pipeline instance
        app.state.pipeline = Person3Pipeline(settings=settings)
        owns_pipeline = True
        logger.info("Person 3 Privacy Pipeline successfully initialized.")

    yield

    # Controlled shutdown
    if owns_pipeline and hasattr(app.state, "pipeline") and app.state.pipeline is not None:
        logger.info("Shutting down Person 3 Privacy Pipeline...")
        await app.state.pipeline.close()
        app.state.pipeline = None
        logger.info("Person 3 Privacy Pipeline shutdown complete.")


app = FastAPI(
    title="SecureVVerify — Person 3: Privacy & Cryptographic Security",
    description="Cryptographic privacy engine, HMAC protected identifiers, salted commitments, and AES-256-GCM audit encryption",
    version="1.0.0",
    lifespan=lifespan,
)

# Configure CORS for frontend integration
_default_origins = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000,http://localhost:4173,http://127.0.0.1:4173"
_origins = os.getenv("CORS_ORIGINS", _default_origins).split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in _origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# Register the Person 3 Privacy API Router
app.include_router(privacy_router, prefix="/api/v1/privacy", tags=["Privacy Verification"])


# Root & Top-level Health Endpoints
@app.get("/", tags=["System"])
async def root():
    """Service information root endpoint."""
    return {
        "service": "SecureVVerify — Person 3: Privacy & Cryptographic Security",
        "status": "online",
        "port": 8002,
        "docs_url": "/docs",
        "health_url": "/health",
        "readiness_url": "/ready",
    }


@app.get("/health", response_model=HealthResponse, tags=["System"])
async def app_health():
    """Top-level liveness health check."""
    return HealthResponse(status="healthy", module="Person 3: Privacy & Cryptographic Security")


@app.get("/ready", response_model=ReadinessResponse, tags=["System"])
async def app_ready(pipeline: Person3Pipeline = Depends(get_pipeline)):
    """Top-level deep readiness check delegating to Person 2 health check."""
    try:
        is_ready = await pipeline.health_check()
    except Exception:
        is_ready = False

    if not is_ready:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=ReadinessResponse(
                status="not_ready",
                person2_status="unhealthy",
                message="Upstream Person 2 verification service is unreachable or unhealthy."
            ).model_dump()
        )

    return ReadinessResponse(
        status="ready",
        person2_status="healthy",
        message="All upstream dependencies are operational."
    )


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8002"))
    uvicorn.run("svv_person3.main:app", host="127.0.0.1", port=port, reload=False)

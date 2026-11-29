import backend.core.config
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.anpr.router import router as anpr_router
from backend.services.verification_service import router as verification_router
from backend.api.routes.auth import router as auth_router
from backend.api.routes.registration import router as registration_router
from backend.api.routes.approval import router as approval_router
from backend.api.routes.audit import router as audit_router
from backend.api.routes.system import router as system_router
from backend.db.database import init_db

app = FastAPI(
    title="SecureVVerify Backend",
    description="Backend services for Blockchain-Based Detection of Invalid Vehicle Numbers While Preserving Privacy",
    version="1.0.0"
)

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, replace with specific frontend domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include ANPR router
app.include_router(anpr_router)
# Include Verification router
app.include_router(verification_router)
# Include Authentication router
app.include_router(auth_router)
# Include Administrative Registration router
app.include_router(registration_router)
# Include Governance & Approval router
app.include_router(approval_router)
# Include Audit Trail router
app.include_router(audit_router)
# Include System Monitoring router
app.include_router(system_router)

@app.on_event("startup")
async def startup_event():
    # 1. Ensure database tables exist safely without overwriting data
    try:
        import backend.models.registration
        init_db()
    except Exception as e:
        pass

    # 2. Preload and warm up OCR models in background threadpool so first request doesn't suffer cold-start penalty
    try:
        from backend.anpr.ocr_engine import OcrEngine
        from starlette.concurrency import run_in_threadpool
        engine = OcrEngine()
        await run_in_threadpool(engine.warmup)
    except Exception:
        pass

@app.get("/health")
async def health_check():
    return {"status": "healthy", "module": "ANPR/OCR"}

if __name__ == "__main__":
    import uvicorn
    import os
    port = int(os.getenv("PORT", "8001"))
    uvicorn.run(app, host="127.0.0.1", port=port)

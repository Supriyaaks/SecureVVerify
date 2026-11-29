import asyncio
import logging
import os
import numpy as np
import cv2
import torch
from fastapi import FastAPI, File, UploadFile, HTTPException, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from typing import List
from contextlib import asynccontextmanager

from modules.anpr_ocr.anpr_pipeline import ANPRPipeline
from modules.anpr_ocr.config import MODEL_PATH, CONF_THRESHOLD, PLATE_CLASS_ID, MAX_FILE_SIZE, ALLOWED_EXTENSIONS

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("SecureVVerify_API")

class PlateResult(BaseModel):
    plate_index: int
    plate_text: str
    detection_confidence: float
    ocr_confidence: float
    bounding_box: List[int]

class ANPRResponse(BaseModel):
    status: str
    message: str
    processing_time: float
    plates: List[PlateResult]

ml_models = {}
_OCR_SEMAPHORE = asyncio.Semaphore(max(1, int(os.getenv("ANPR_MAX_CONCURRENT", "2"))))


def _run_pipeline_inference(pipeline: ANPRPipeline, img: np.ndarray) -> dict:
    with torch.inference_mode():
        return pipeline.process_image(img)

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing ANPR Pipeline...")
    try:
        ml_models["pipeline"] = ANPRPipeline(
            model_path=MODEL_PATH,
            conf_threshold=CONF_THRESHOLD,
            plate_class_id=PLATE_CLASS_ID
        )
    except Exception as e:
        logger.error(f"CRITICAL: Model loading failed: {e}")
    yield
    ml_models.clear()

app = FastAPI(title="SecureVVerify ANPR API", lifespan=lifespan)

# Enable CORS for frontend integration
from fastapi.middleware.cors import CORSMiddleware
import os

_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000,http://localhost:4173,http://127.0.0.1:4173").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in _origins if origin.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

@app.get("/health")
async def health():
    return {"status": "ok"}

@app.get("/ready")
async def ready():
    if "pipeline" in ml_models:
        return {"status": "ready"}
    return JSONResponse(status_code=503, content={"status": "not_ready"})

@app.post("/anpr/recognize", response_model=ANPRResponse)
async def recognize(file: UploadFile = File(...)):
    ext = "." + file.filename.split(".")[-1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported file type")

    contents = await file.read()
    if not contents or len(contents) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large")

    nparr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Corrupted image")

    if "pipeline" not in ml_models:
        raise HTTPException(status_code=503, detail="Pipeline not ready")

    async with _OCR_SEMAPHORE:
        result = await run_in_threadpool(_run_pipeline_inference, ml_models["pipeline"], img)

    if result["status"] == "error":
        raise HTTPException(status_code=500, detail=result["message"])

    cleaned_plates = []
    for p in result["plates"]:
        cleaned_plates.append({
            "plate_index": int(p["plate_index"]),
            "plate_text": str(p["plate_text"]),
            "detection_confidence": float(p["detection_confidence"]),
            "ocr_confidence": float(p["ocr_confidence"]),
            "bounding_box": [int(x) for x in p["bounding_box"]]
        })

    return {
        "status": result["status"],
        "message": result["message"],
        "processing_time": float(result["processing_time"]),
        "plates": cleaned_plates
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

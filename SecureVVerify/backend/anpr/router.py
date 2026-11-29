from fastapi import APIRouter, UploadFile, File, HTTPException
from starlette.concurrency import run_in_threadpool
from .service import AnprService
from .schemas import OcrResult

router = APIRouter(prefix="/api/v1/ocr", tags=["OCR"])
anpr_service = AnprService()

@router.post("/extract", response_model=OcrResult)
async def extract_plate(plate_image: UploadFile = File(...)):
    """
    Extracts vehicle registration number from an uploaded image.
    Offloads heavy CPU-bound EasyOCR and CV operations to a worker thread
    to prevent blocking the FastAPI asynchronous event loop.
    """
    if not plate_image.content_type.startswith("image/"):
        raise HTTPException(status_code=415, detail="Unsupported media type. Please upload an image.")

    try:
        content = await plate_image.read()
        result = await run_in_threadpool(anpr_service.process_image, content, plate_image.content_type)
        return result
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        # In production, log the exception
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")

from pydantic import BaseModel, Field
from typing import Optional

class OcrResult(BaseModel):
    extractedText: str = Field(..., description="The raw text recognized from the image")
    normalizedPlate: str = Field(..., description="The text cleaned of special characters and uppercased")
    confidence: float = Field(..., description="Confidence score (0 to 100)")
    isBlurryOrLowQuality: bool = Field(..., description="Flag indicating if the image quality was poor")
    boundingBox: Optional[BoundingBox] = Field(None, description="Coordinates of the plate in the image")

class BoundingBox(BaseModel):
    x: int
    y: int
    width: int
    height: int

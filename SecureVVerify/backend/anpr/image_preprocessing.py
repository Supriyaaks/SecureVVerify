import cv2
import numpy as np
from .config import MAX_IMAGE_SIZE, SUPPORTED_FORMATS

def safe_resize_for_ocr(img: np.ndarray, max_dim: int = 1280, min_height: int = 60) -> np.ndarray:
    """
    Inspects image dimensions and safely resizes excessively large images before inference,
    while preserving aspect ratio and number-plate character readability.
    Also upscales very low-resolution crops to ensure OCR models can resolve characters.
    """
    if img is None or img.size == 0:
        return img

    h, w = img.shape[:2]

    # Downscale excessively large images (e.g. 4K or high-res camera photos)
    if max(h, w) > max_dim:
        scale = max_dim / float(max(h, w))
        new_w = max(1, int(w * scale))
        new_h = max(1, int(h * scale))
        img = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)

    # Upscale tiny images where text would otherwise be too small for CRAFT
    elif h < min_height:
        scale = min_height / float(h)
        new_w = int(w * scale)
        new_h = min_height
        img = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_CUBIC)

    return img

import io
from PIL import Image, ImageOps
from typing import List

def decode_image_safely(content: bytes) -> np.ndarray:
    """
    Safely decodes image bytes, applying EXIF orientation metadata so that
    photos taken on mobile devices or cameras are oriented right-side up.
    """
    try:
        pil_img = Image.open(io.BytesIO(content))
        pil_img = ImageOps.exif_transpose(pil_img)
        rgb = np.array(pil_img.convert("RGB"))
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        return bgr
    except Exception:
        nparr = np.frombuffer(content, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        return img

def correct_plate_skew(img: np.ndarray, max_angle: float = 20.0) -> np.ndarray:
    """
    Detects and corrects slight angular tilt/skew in license plate crops (within +/- max_angle degrees)
    to improve OCR character alignment.
    """
    if img is None or img.size == 0:
        return img
    try:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if len(img.shape) == 3 else img
        edges = cv2.Canny(gray, 50, 150, apertureSize=3)
        lines = cv2.HoughLinesP(edges, 1, np.pi / 180, threshold=40, minLineLength=max(20, img.shape[1] // 5), maxLineGap=10)
        if lines is None:
            return img

        angles = []
        for line in lines:
            x1, y1, x2, y2 = line[0]
            if x2 != x1:
                angle = np.degrees(np.arctan2(y2 - y1, x2 - x1))
                if abs(angle) <= max_angle:
                    angles.append(angle)

        if not angles:
            return img

        median_angle = float(np.median(angles))
        if abs(median_angle) < 1.0:
            return img

        h, w = img.shape[:2]
        center = (w // 2, h // 2)
        M = cv2.getRotationMatrix2D(center, median_angle, 1.0)
        rotated = cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        return rotated
    except Exception:
        return img

def extract_candidate_plate_crops(img: np.ndarray) -> List[np.ndarray]:
    """
    Detects rectangular number plate region candidates in full vehicle images.
    Supports both standard single-line plates (aspect ratio 3.0 to 6.0) and
    two-line motorcycle / commercial plates (aspect ratio 1.2 to 2.5).
    If the image is already a cropped plate, returns [img].
    Otherwise, returns candidate crops along with the original image.
    """
    if img is None or img.size == 0:
        return []

    h, w = img.shape[:2]
    aspect_ratio = float(w) / float(h)

    # If the image itself is already cropped to plate proportions (aspect ratio 1.2 to 6.5)
    # and moderate dimensions (e.g. focused on plate), return [img]
    if 1.2 <= aspect_ratio <= 6.5 and w <= 850 and h <= 350:
        return [img]

    crops = []
    try:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if len(img.shape) == 3 else img
        # Morphological gradient to highlight high-contrast plate boundaries
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (17, 3))
        morphed = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, kernel)
        _, thresh = cv2.threshold(morphed, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)

        contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        min_area = max(1000, (w * h) * 0.0005)  # at least 0.05% of image or 1000px
        max_area = (w * h) * 0.85

        for cnt in contours:
            x, y, cw, ch = cv2.boundingRect(cnt)
            area = cw * ch
            if min_area <= area <= max_area:
                ar = float(cw) / float(ch)
                if 1.2 <= ar <= 6.5 and ch >= 20 and cw >= 50:
                    pad_x = int(cw * 0.10)
                    pad_y = int(ch * 0.15)
                    x1 = max(0, x - pad_x)
                    y1 = max(0, y - pad_y)
                    x2 = min(w, x + cw + pad_x)
                    y2 = min(h, y + ch + pad_y)
                    crop = img[y1:y2, x1:x2]
                    if crop.size > 0:
                        if crop.shape[0] < 60:
                            crop = safe_resize_for_ocr(crop, min_height=60)
                        crops.append(crop)
    except Exception:
        pass

    crops.sort(key=lambda c: c.shape[0] * c.shape[1], reverse=True)
    return crops[:3] + [img]

def validate_image(content: bytes, content_type: str) -> np.ndarray:
    """
    Validates image size and format, decodes with EXIF orientation handling,
    and applies safe dimension normalization for CPU inference.
    """
    if len(content) > MAX_IMAGE_SIZE:
        raise ValueError("Image file size exceeds the maximum limit.")

    if content_type not in SUPPORTED_FORMATS:
        raise ValueError(f"Unsupported image format: {content_type}")

    img = decode_image_safely(content)

    if img is None:
        raise ValueError("Invalid or corrupt image data.")

    # Safely constrain excessive pixel dimensions to protect CPU inference latency
    img = safe_resize_for_ocr(img)

    return img

def preprocess_for_ocr(img: np.ndarray) -> np.ndarray:
    """
    Enhanced preprocessing to improve OCR accuracy:
    - Safely handles 2D (grayscale) or 3D (BGR) arrays
    - CLAHE (Contrast Limited Adaptive Histogram Equalization) for localized illumination normalization
    - Bilateral filter for edge-preserving noise reduction
    - Unsharp mask sharpening to improve character edge acuity
    - Converts back to 3-channel BGR for PyTorch CRAFT model compatibility
    """
    if img is None or img.size == 0:
        return img

    if len(img.shape) == 3:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    else:
        gray = img.copy()

    # Apply CLAHE to equalize contrast across uneven lighting and shadows
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    equalized = clahe.apply(gray)

    # Bilateral filter to reduce noise while maintaining sharp character boundaries
    denoised = cv2.bilateralFilter(equalized, 9, 75, 75)

    # Unsharp masking for character edge enhancement
    gaussian = cv2.GaussianBlur(denoised, (0, 0), 2.0)
    sharpened = cv2.addWeighted(denoised, 1.5, gaussian, -0.5, 0)

    # Convert back to 3-channel BGR format expected by EasyOCR reader
    bgr = cv2.cvtColor(sharpened, cv2.COLOR_GRAY2BGR)
    return bgr

def check_blurriness(img: np.ndarray) -> bool:
    """
    Detects if an image is blurry using the Laplacian variance method.
    Safely handles both 2D grayscale and 3D color images.
    """
    if img is None or img.size == 0:
        return True
    if len(img.shape) == 3:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    else:
        gray = img
    variance = cv2.Laplacian(gray, cv2.CV_64F).var()
    # Threshold for blurriness depends on the image; 100 is a common starting point.
    return variance < 100.0

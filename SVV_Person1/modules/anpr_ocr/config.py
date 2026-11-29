import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Model configuration
MODEL_PATH = os.getenv("ANPR_MODEL_PATH", str(BASE_DIR / "modules" / "anpr_ocr" / "models" / "license_plate_detector.pt"))
CONF_THRESHOLD = float(os.getenv("ANPR_CONF_THRESHOLD", "0.5"))
FALLBACK_CONF_THRESHOLD = float(os.getenv("ANPR_FALLBACK_CONF_THRESHOLD", "0.25"))
PLATE_CLASS_ID = int(os.getenv("ANPR_PLATE_CLASS_ID", "0"))
MAX_DETECT_DIM = int(os.getenv("ANPR_MAX_DETECT_DIM", "1280"))

# OCR preprocessing and confidence configuration
MIN_CROP_HEIGHT = int(os.getenv("ANPR_MIN_CROP_HEIGHT", "85"))
TARGET_MIN_CROP_HEIGHT = int(os.getenv("ANPR_TARGET_MIN_CROP_HEIGHT", "105"))
MAX_OCR_CROP_WIDTH = int(os.getenv("ANPR_MAX_OCR_CROP_WIDTH", "460"))
MIN_OCR_CONFIDENCE = float(os.getenv("ANPR_MIN_OCR_CONFIDENCE", "0.42"))
MIN_SEGMENT_CONFIDENCE = float(os.getenv("ANPR_MIN_SEGMENT_CONFIDENCE", "0.35"))
EARLY_EXIT_CONFIDENCE = float(os.getenv("ANPR_EARLY_EXIT_CONFIDENCE", "0.78"))
FAST_REJECT_NONPLATE_CONF = float(os.getenv("ANPR_FAST_REJECT_NONPLATE_CONF", "0.88"))
TWO_LINE_PAD_TOP = float(os.getenv("ANPR_TWO_LINE_PAD_TOP", "1.35"))
TWO_LINE_PAD_BOTTOM = float(os.getenv("ANPR_TWO_LINE_PAD_BOTTOM", "1.15"))
ENABLE_HSRP_VERIFIER = os.getenv("ANPR_ENABLE_HSRP_VERIFIER", "1") == "1"
HSRP_CHAR_MODEL_PATH = os.getenv(
    "ANPR_HSRP_CHAR_MODEL_PATH",
    str(BASE_DIR / "modules" / "anpr_ocr" / "models" / "hsrp_char_cnn.pt"),
)
HSRP_CHAR_MIN_PROB = float(os.getenv("ANPR_HSRP_CHAR_MIN_PROB", "0.55"))

# API Configuration
MAX_FILE_SIZE = int(os.getenv("ANPR_MAX_FILE_SIZE", "10485760")) # 10MB
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png"}

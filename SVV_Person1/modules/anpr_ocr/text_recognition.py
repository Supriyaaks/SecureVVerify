import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import cv2
import easyocr
import numpy as np

from modules.anpr_ocr.config import (
    EARLY_EXIT_CONFIDENCE,
    ENABLE_HSRP_VERIFIER,
    FAST_REJECT_NONPLATE_CONF,
    HSRP_CHAR_MIN_PROB,
    MAX_OCR_CROP_WIDTH,
    MIN_CROP_HEIGHT,
    MIN_OCR_CONFIDENCE,
    MIN_SEGMENT_CONFIDENCE,
    TARGET_MIN_CROP_HEIGHT,
)
from modules.anpr_ocr.hsrp_char_model import HSRPCharClassifier

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("PlateOCR")

ALPHANUM_ALLOWLIST = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-."
DIGITS_ALLOWLIST = "0123456789"

# Standard 2-letter State/UT codes in India (including BH for Bharat series)
VALID_STATES = {
    "AN", "AP", "AR", "AS", "BR", "CG", "CH", "DD", "DL", "DN", "GA", "GJ",
    "HP", "HR", "JH", "JK", "KA", "KL", "LA", "LD", "MH", "ML", "MN", "MP",
    "MZ", "NL", "OD", "PB", "PY", "RJ", "SK", "TN", "TR", "TS", "UK", "UP", "WB", "BH",
}

STATE_ONLY_CODES = VALID_STATES - {"BH"}

# Known vehicle manufacturer brands & signage words commonly captured around bumpers/gates
MANUFACTURER_BRANDS = {
    "HERO", "HONDA", "BAJAJ", "TVS", "YAMAHA", "SUZUKI", "KTM", "ROYAL", "ENFIELD",
    "VESPA", "TATA", "MARUTI", "HYUNDAI", "MAHINDRA", "TOYOTA", "FORD", "CHEVROLET",
    "RENAULT", "NISSAN", "VOLKSWAGEN", "SKODA", "BMW", "AUDI", "MERCEDES",
}

_NONPLATE_KEYWORDS = (
    "PARKING", "EXIT", "GATE", "STOP", "SERVICE", "CENTER", "CENTRE",
    "OPEN", "CAUTION", "WARNING", "WELCOME", "SPEED", "LIMIT",
)

# Real Indian RTO district codes are 01..99 or older single-digit 1..9 (never 0 or 00)
_STANDARD_RE = re.compile(r"^([A-Z]{2})(?!0(?![0-9])|00)([0-9]{1,2})([A-Z]{1,3})([0-9]{1,4})$")
_STANDARD_NUMERIC_RE = re.compile(r"^([A-Z]{2})(?!00)([0-9]{2})([0-9]{4})$")
_BH_RE = re.compile(r"^([0-9]{2})BH([0-9]{4})([A-Z]{1,2})$")
_DIPLOMATIC_RE = re.compile(r"^([0-9]{2,3})(CD|CC|UN)([0-9]{1,4})$")
_TEMP_RE = re.compile(r"^([A-Z]{2})(?!00)([0-9]{2})(TR|TC)([0-9]{1,4})$")


def is_valid_indian_plate(text: str) -> bool:
    """Validate strictly against supported Indian MoRTH vehicle registration patterns."""
    clean = re.sub(r"[^A-Z0-9]", "", (text or "").upper())
    if not (7 <= len(clean) <= 11):
        return False
    m_std = _STANDARD_RE.fullmatch(clean)
    if m_std and m_std.group(1) in STATE_ONLY_CODES:
        return True
    m_num = _STANDARD_NUMERIC_RE.fullmatch(clean)
    if m_num and m_num.group(1) in STATE_ONLY_CODES:
        return True
    if _BH_RE.fullmatch(clean):
        return True
    if _DIPLOMATIC_RE.fullmatch(clean):
        return True
    m_tmp = _TEMP_RE.fullmatch(clean)
    if m_tmp and m_tmp.group(1) in STATE_ONLY_CODES:
        return True
    return False


def strip_known_badges(text: str) -> str:
    """Strip attached HSRP IND badge tokens only when the remainder looks like a valid plate."""
    clean = re.sub(r"[^A-Z0-9]", "", (text or "").upper())
    for prefix in ("FIND", "1ND", "IND"):
        if clean.startswith(prefix) and len(clean) >= len(prefix) + 7:
            rem = clean[len(prefix) :]
            if is_valid_indian_plate(rem) or rem[:2] in VALID_STATES:
                clean = rem
                break
    for suffix in ("FIND", "1ND", "IND"):
        if clean.endswith(suffix) and len(clean) >= len(suffix) + 7:
            rem = clean[: -len(suffix)]
            if is_valid_indian_plate(rem) or rem[:2] in VALID_STATES:
                clean = rem
                break
    return clean


def _homoglyph_to_digit(ch: str) -> str:
    """
    Strictly normalize visually indistinguishable sans-serif numeric homoglyphs.
    Excludes 'L' and 'Z' to avoid inventing '1' or '2' from distorted open-top '4's.
    """
    return {
        "O": "0",
        "Q": "0",
        "D": "0",
        "I": "1",
        "S": "5",
        "B": "8",
        "G": "6",
    }.get(ch, ch)


def _normalize_numeric_slots_strict(text: str) -> Optional[str]:
    """
    Apply strict homoglyph normalization ONLY when the string matches an Indian
    plate skeleton with a confirmed State/UT, BH, or Diplomatic prefix.
    Checks canonical 2-digit-district + 1-2-letter-series slots BEFORE allowing
    3-letter series or 1-digit district splits.
    """
    clean = strip_known_badges(text)
    n = len(clean)
    if not (7 <= n <= 11):
        return None

    if clean[:2] in STATE_ONLY_CODES:
        # Priority 1: Canonical [SS:2][DD:2][Series:1-2 alpha][Tail:1-4 digits]
        for series_len in (2, 1):
            tail_start = 4 + series_len
            if tail_start >= n:
                continue
            dd_norm = _homoglyph_to_digit(clean[2]) + _homoglyph_to_digit(clean[3])
            series = clean[4:tail_start]
            tail_norm = "".join(_homoglyph_to_digit(c) for c in clean[tail_start:])
            if dd_norm.isdigit() and series.isalpha() and tail_norm.isdigit() and 1 <= len(tail_norm) <= 4:
                cand = clean[:2] + dd_norm + series + tail_norm
                if is_valid_indian_plate(cand):
                    return cand

        # Priority 2: Temporary [SS:2][DD:2][TR|TC][NNNN:1-4] or 3-letter series
        if n >= 8:
            dd_norm = _homoglyph_to_digit(clean[2]) + _homoglyph_to_digit(clean[3])
            if dd_norm.isdigit():
                tail_start = 7
                if tail_start < n:
                    series = clean[4:tail_start]
                    tail_norm = "".join(_homoglyph_to_digit(c) for c in clean[tail_start:])
                    if series.isalpha() and tail_norm.isdigit() and 1 <= len(tail_norm) <= 4:
                        cand = clean[:2] + dd_norm + series + tail_norm
                        if is_valid_indian_plate(cand):
                            return cand

        # Priority 3: 8-char legacy numeric-only format [SS:2][DD:2][NNNN:4]
        if n == 8:
            rest_norm = "".join(_homoglyph_to_digit(c) for c in clean[2:])
            if rest_norm.isdigit():
                cand = clean[:2] + rest_norm
                if is_valid_indian_plate(cand):
                    return cand

        # Priority 4: Single-digit district [SS:2][D:1-9][Series:1-3][Tail:1-4]
        for series_len in (2, 1, 3):
            tail_start = 3 + series_len
            if tail_start >= n:
                continue
            d1 = _homoglyph_to_digit(clean[2])
            series = clean[3:tail_start]
            tail_norm = "".join(_homoglyph_to_digit(c) for c in clean[tail_start:])
            if d1.isdigit() and d1 != "0" and series.isalpha() and tail_norm.isdigit() and 1 <= len(tail_norm) <= 4:
                cand = clean[:2] + d1 + series + tail_norm
                if is_valid_indian_plate(cand):
                    return cand

    # Bharat Series: [YY:2][BH][NNNN:4][XX:1-2]
    if n in (9, 10) and clean[2:4] == "BH":
        yy = _homoglyph_to_digit(clean[0]) + _homoglyph_to_digit(clean[1])
        nnnn = "".join(_homoglyph_to_digit(c) for c in clean[4:8])
        xx = clean[8:]
        if yy.isdigit() and nnnn.isdigit() and xx.isalpha():
            cand = yy + "BH" + nnnn + xx
            if is_valid_indian_plate(cand):
                return cand

    # Diplomatic Series: [CC:2-3][CD|CC|UN][NNNN:1-4]
    for dip_idx in (2, 3):
        if n >= dip_idx + 3 and clean[dip_idx : dip_idx + 2] in ("CD", "CC", "UN"):
            cc_norm = "".join(_homoglyph_to_digit(c) for c in clean[:dip_idx])
            code = clean[dip_idx : dip_idx + 2]
            num_norm = "".join(_homoglyph_to_digit(c) for c in clean[dip_idx + 2 :])
            if cc_norm.isdigit() and num_norm.isdigit() and 1 <= len(num_norm) <= 4:
                cand = cc_norm + code + num_norm
                if is_valid_indian_plate(cand):
                    return cand

    if is_valid_indian_plate(clean):
        return clean

    return None


def disambiguate_indian_plate(text: str) -> str:
    """
    Normalize OCR text, strip confirmed IND badges, and apply strictly bounded homoglyph
    resolution only when an exact Indian skeleton matches. Never forces arbitrary characters.
    """
    norm = _normalize_numeric_slots_strict(text)
    return norm if norm is not None else strip_known_badges(text)


def _could_be_plate_prefix(clean: str) -> bool:
    if len(clean) < 4:
        return True
    if clean[:2] in STATE_ONLY_CODES:
        return True
    if clean[2:4] == "BH":
        return True
    if clean[2:4] in ("CD", "CC", "UN") or clean[3:5] in ("CD", "CC", "UN"):
        return True
    return False


class PlateOCR:
    def __init__(self, languages=["en"], gpu=False):
        try:
            self.reader = easyocr.Reader(languages, gpu=gpu)
            self.hsrp_clf = HSRPCharClassifier() if ENABLE_HSRP_VERIFIER else None
            logger.info("EasyOCR initialized.")
        except Exception as e:
            logger.error(f"EasyOCR init failure: {e}")
            raise RuntimeError(f"OCR Init error: {e}")

    @staticmethod
    def _normalize_crop(crop):
        """Normalize crop resolution so tiny plates are sharp and huge crops run fast."""
        if crop is None or crop.size == 0:
            return None
        h, w = crop.shape[:2]
        if w > MAX_OCR_CROP_WIDTH:
            scale = MAX_OCR_CROP_WIDTH / float(w)
            new_h = max(16, int(round(h * scale)))
            return cv2.resize(crop, (MAX_OCR_CROP_WIDTH, new_h), interpolation=cv2.INTER_AREA)
        if h < MIN_CROP_HEIGHT:
            scale = TARGET_MIN_CROP_HEIGHT / float(max(1, h))
            new_w = min(720, max(24, int(round(w * scale))))
            new_h = max(TARGET_MIN_CROP_HEIGHT, int(round(h * scale)))
            return cv2.resize(crop, (new_w, new_h), interpolation=cv2.INTER_LANCZOS4)
        return crop

    @staticmethod
    def _to_gray(img):
        return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img

    @staticmethod
    def _order_quad_points(pts: np.ndarray) -> np.ndarray:
        rect = np.zeros((4, 2), dtype="float32")
        s = pts.sum(axis=1)
        rect[0] = pts[np.argmin(s)]
        rect[2] = pts[np.argmax(s)]
        diff = np.diff(pts, axis=1)
        rect[1] = pts[np.argmin(diff)]
        rect[3] = pts[np.argmax(diff)]
        return rect

    def _warp_plate_quad(self, img: np.ndarray, orig_h: Optional[int] = None) -> Optional[np.ndarray]:
        """Attempt 4-point perspective trapezoid rectification when plate borders form a tilted quad."""
        h, w = img.shape[:2]
        if (orig_h is not None and orig_h < 60) or h < 45 or w < 90:
            return None
        gray = self._to_gray(img)
        den = cv2.bilateralFilter(gray, 5, 40, 40)
        edges = cv2.Canny(den, 45, 140)
        edges = cv2.dilate(edges, np.ones((3, 3), np.uint8), iterations=1)
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        img_area = float(h * w)

        best_quad = None
        best_area = 0.0
        for cnt in contours:
            area = cv2.contourArea(cnt)
            if not (0.24 * img_area <= area <= 0.92 * img_area):
                continue
            peri = cv2.arcLength(cnt, True)
            approx = cv2.approxPolyDP(cnt, 0.03 * peri, True)
            if len(approx) != 4 or not cv2.isContourConvex(approx):
                continue
            pts = approx.reshape(4, 2).astype("float32")
            cx, cy = pts.mean(axis=0)
            if not (0.20 * w <= cx <= 0.80 * w and 0.20 * h <= cy <= 0.80 * h):
                continue
            if area > best_area:
                best_area = area
                best_quad = self._order_quad_points(pts)

        if best_quad is None:
            return None

        tl, tr, br, bl = best_quad
        width_top = float(np.linalg.norm(tr - tl))
        width_bot = float(np.linalg.norm(br - bl))
        height_left = float(np.linalg.norm(bl - tl))
        height_right = float(np.linalg.norm(br - tr))
        max_w = int(round(max(width_top, width_bot)))
        max_h = int(round(max(height_left, height_right)))
        if max_h < 20 or max_w < 50:
            return None
        aspect = max_w / float(max_h)
        if not (1.25 <= aspect <= 7.5):
            return None

        top_angle = abs(float(np.degrees(np.arctan2(tr[1] - tl[1], max(1.0, tr[0] - tl[0])))))
        trap_skew = abs(height_left - height_right) / float(max(1.0, max_h))
        if top_angle < 2.2 and trap_skew < 0.08:
            return None

        dst = np.array([[0, 0], [max_w - 1, 0], [max_w - 1, max_h - 1], [0, max_h - 1]], dtype="float32")
        M = cv2.getPerspectiveTransform(best_quad, dst)
        warped = cv2.warpPerspective(img, M, (max_w, max_h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))
        return self._normalize_crop(warped)

    @staticmethod
    def _estimate_skew_angle(gray) -> float:
        """Estimate plate tilt angle up to +-35 deg using length-weighted Hough lines."""
        h, w = gray.shape[:2]
        if h < 20 or w < 60:
            return 0.0
        blur = cv2.bilateralFilter(gray, 5, 35, 35)
        edges = cv2.Canny(blur, 40, 140)
        min_len = max(28, int(w * 0.22))
        lines = cv2.HoughLinesP(edges, 1, np.pi / 180.0, threshold=max(25, int(w * 0.14)), minLineLength=min_len, maxLineGap=15)
        if lines is None:
            return 0.0
        weighted = []
        for x1, y1, x2, y2 in np.asarray(lines).reshape(-1, 4):
            ang = float(np.degrees(np.arctan2(y2 - y1, x2 - x1)))
            if -35.0 <= ang <= 35.0:
                weighted.append((ang, float(np.hypot(x2 - x1, y2 - y1))))
        if not weighted:
            return 0.0
        weighted.sort(key=lambda t: t[0])
        total_len = sum(l for _, l in weighted)
        acc = 0.0
        for ang, l in weighted:
            acc += l
            if acc >= total_len * 0.5:
                return ang
        return 0.0

    @staticmethod
    def _rotate_preserve(img: np.ndarray, angle: float) -> np.ndarray:
        h, w = img.shape[:2]
        rad = np.radians(abs(angle))
        nh = int(round(h * np.cos(rad) + w * np.sin(rad)))
        nw = int(round(w * np.cos(rad) + h * np.sin(rad)))
        mat = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle, 1.0)
        mat[0, 2] += (nw - w) / 2.0
        mat[1, 2] += (nh - h) / 2.0
        bval = (255, 255, 255) if img.ndim == 3 else 255
        return cv2.warpAffine(img, mat, (nw, nh), flags=cv2.INTER_CUBIC, borderValue=bval)

    @staticmethod
    def _needs_polarity_invert(gray: np.ndarray) -> bool:
        """Detect genuinely dark-background light-text plates (e.g. EV green / Diplomatic blue) without inverting bright plates on dark cars."""
        h, w = gray.shape[:2]
        core = gray[int(h * 0.28) : max(1, int(h * 0.72)), int(w * 0.25) : max(1, int(w * 0.75))]
        if core.size == 0:
            return False
        return float(np.median(core)) < 112.0 and float(np.percentile(core, 70)) < 135.0

    def preprocess(self, crop):
        """
        Produce primary normalized, mildly denoised/sharpened CLAHE grayscale crop
        while preserving stroke thickness and character geometry.
        """
        norm = self._normalize_crop(crop)
        if norm is None:
            return None
        gray = self._to_gray(norm)
        den = cv2.bilateralFilter(gray, 5, 32, 32)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(den)
        blurred = cv2.GaussianBlur(clahe, (0, 0), 1.0)
        sharpened = cv2.addWeighted(clahe, 1.38, blurred, -0.38, 0)
        if self._needs_polarity_invert(sharpened):
            sharpened = 255 - sharpened
        return cv2.copyMakeBorder(sharpened, 12, 12, 16, 16, cv2.BORDER_CONSTANT, value=255)

    def _build_variants(self, crop) -> List[Tuple[str, np.ndarray, Dict[str, Any]]]:
        """Build ordered visual preprocessing variants from fastest/cleanest to robust fallbacks."""
        norm = self._normalize_crop(crop)
        if norm is None:
            return []
        orig_h = int(crop.shape[0])
        variants: List[Tuple[str, np.ndarray, Dict[str, Any]]] = []

        # 1. Normalized BGR + clean white border
        bordered_bgr = cv2.copyMakeBorder(norm, 12, 12, 16, 16, cv2.BORDER_CONSTANT, value=[255, 255, 255])
        variants.append(("bordered_bgr", bordered_bgr, {}))

        # Geometric rectification (perspective trapezoid quad -> fallback Hough tilt rotation)
        warped = self._warp_plate_quad(norm, orig_h=orig_h)
        if warped is not None:
            rect_bgr = warped
        else:
            skew_angle = self._estimate_skew_angle(self._to_gray(norm))
            rect_bgr = self._rotate_preserve(norm, skew_angle) if 2.0 <= abs(skew_angle) <= 35.0 else norm

        rect_gray = self._to_gray(rect_bgr)
        is_dark_plate = self._needs_polarity_invert(rect_gray)
        # Use mild bilateral denoising on tiny (<60px) crops to avoid JPEG noise artifacts while keeping strokes crisp
        rect_den = cv2.bilateralFilter(rect_gray, 5, 32, 32) if orig_h >= 60 else cv2.bilateralFilter(rect_gray, 5, 22, 22)
        clahe = cv2.createCLAHE(clipLimit=2.1, tileGridSize=(8, 8)).apply(rect_den)
        blurred = cv2.GaussianBlur(clahe, (0, 0), 1.0)
        sharp = cv2.addWeighted(clahe, 1.38, blurred, -0.38, 0)
        if is_dark_plate:
            sharp = 255 - sharp
        variants.append(("rectified_clahe", cv2.copyMakeBorder(sharp, 12, 12, 16, 16, cv2.BORDER_CONSTANT, value=255), {}))

        # 3. Adaptive dark-foreground closing (fuses internal HSRP security watermark gaps)
        k_close = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
        ad_src = rect_den if not is_dark_plate else (255 - rect_den)
        ad_inv = cv2.adaptiveThreshold(
            cv2.GaussianBlur(ad_src, (5, 5), 0),
            255,
            cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY_INV,
            35,
            10,
        )
        ad_closed = cv2.morphologyEx(ad_inv, cv2.MORPH_CLOSE, k_close)
        variants.append(("adaptive_closed", cv2.copyMakeBorder(255 - ad_closed, 12, 12, 16, 16, cv2.BORDER_CONSTANT, value=255), {}))

        # 4. Relaxed CRAFT low-contrast pass for low-res/glared/blurred plates
        low_kwargs: Dict[str, Any] = {"low_text": 0.28, "link_threshold": 0.28, "text_threshold": 0.55}
        if orig_h < 55:
            low_kwargs["mag_ratio"] = 1.5
            low_kwargs["contrast_ths"] = 0.05
        variants.append(
            (
                "rectified_lowtext",
                cv2.copyMakeBorder(rect_bgr if not is_dark_plate else (255 - rect_gray), 14, 14, 18, 18, cv2.BORDER_CONSTANT, value=[255, 255, 255] if not is_dark_plate else 255),
                low_kwargs,
            )
        )

        return variants

    def normalize(self, text):
        return re.sub(r"[^a-zA-Z0-9]", "", text).upper()

    def is_badge_or_artifact(self, text, bbox, crop_w, crop_h, conf: float = 1.0):
        """Identify HSRP IND badges, vertical laser serial strips, brand logos, and border noise."""
        clean = re.sub(r"[^A-Z0-9]", "", text.upper())
        if not clean:
            return True
        if clean in {"IND", "1ND", "FIND", "IN", "NO", "INDIA"}:
            return True
        if clean in MANUFACTURER_BRANDS or clean.startswith("PLATE"):
            return True

        xs = [p[0] for p in bbox]
        ys = [p[1] for p in bbox]
        box_w = max(1.0, max(xs) - min(xs))
        box_h = max(1.0, max(ys) - min(ys))
        x_center = sum(xs) / 4.0
        y_center = sum(ys) / 4.0

        # Reject vertical HSRP serial strips in left/right margins (e.g. AA1033962201)
        in_side_margin = x_center < crop_w * 0.28 or x_center > crop_w * 0.90
        if in_side_margin and box_h > box_w * 1.9 and len(clean) <= 3:
            return True
        if box_h > box_w * 1.5 and clean.isdigit() and len(clean) >= 6:
            return True

        # Legitimate 2-letter state codes inside the plate interior must be preserved
        if clean in VALID_STATES and 0.10 * crop_h <= y_center <= 0.90 * crop_h:
            return False

        # Extreme top/bottom frame border noise
        if (y_center < crop_h * 0.08 or y_center > crop_h * 0.94) and len(clean) <= 4:
            return True
        if conf < 0.15 and len(clean) <= 2:
            return True
        return False

    @staticmethod
    def _sort_reading_order(results: List[Any]) -> List[Any]:
        """Group OCR boxes into horizontal lines using vertical gaps, then sort left-to-right."""
        if len(results) <= 1:
            return list(results)
        heights = [max(p[1] for p in item[0]) - min(p[1] for p in item[0]) for item in results]
        median_h = float(np.median(heights)) if heights else 20.0
        y_sorted = sorted(results, key=lambda item: sum(p[1] for p in item[0]) / 4.0)

        rows: List[List[Any]] = [[y_sorted[0]]]
        for item in y_sorted[1:]:
            prev_y = sum(p[1] for p in rows[-1][-1][0]) / 4.0
            cur_y = sum(p[1] for p in item[0]) / 4.0
            if (cur_y - prev_y) > max(10.0, median_h * 0.55):
                rows.append([item])
            else:
                rows[-1].append(item)

        ordered = []
        for row in rows:
            row.sort(key=lambda item: min(p[0] for p in item[0]))
            ordered.extend(row)
        return ordered

    @staticmethod
    def _segment_box_glyphs(gray_variant: np.ndarray, seg_bbox, expected_chars: int = 0) -> List[Tuple[np.ndarray, np.ndarray]]:
        """
        Segment foreground character columns inside an OCR bounding box after stripping
        horizontal plate-border bars, keeping broken multi-part glyphs (e.g. open-top '4') intact.
        """
        vh, vw = gray_variant.shape[:2]
        xs = [int(p[0]) for p in seg_bbox]
        ys = [int(p[1]) for p in seg_bbox]
        sx1, sy1 = max(0, min(xs) - 2), max(0, min(ys) - 2)
        sx2, sy2 = min(vw, max(xs) + 2), min(vh, max(ys) + 2)
        seg_crop = gray_variant[sy1:sy2, sx1:sx2]
        if seg_crop.size == 0 or seg_crop.shape[0] < 16 or seg_crop.shape[1] < 20:
            return []

        blur = cv2.GaussianBlur(seg_crop, (3, 3), 0)
        _, th = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
        sh, sw = seg_crop.shape[:2]

        # Strip horizontal border lines touching top/bottom edges
        n_lbl, lbls, stats, _ = cv2.connectedComponentsWithStats(th)
        th_clean = np.zeros_like(th)
        for i in range(1, n_lbl):
            gx, gy, gw, gh, area = stats[i]
            if (gy <= 2 or gy + gh >= sh - 2) and gw > sw * 0.35 and gh < sh * 0.25:
                continue
            if area >= 15:
                th_clean[lbls == i] = 255

        # Vertical ink projection isolates character columns without splitting diagonally watermarked glyphs
        col_ink = (th_clean > 0).sum(axis=0) > max(1, int(sh * 0.06))
        spans: List[Tuple[int, int]] = []
        in_col = False
        s0 = 0
        for cx in range(sw):
            if col_ink[cx] and not in_col:
                in_col = True
                s0 = cx
            elif not col_ink[cx] and in_col:
                in_col = False
                if cx - s0 >= 5:
                    spans.append((s0, cx))
        if in_col and sw - s0 >= 5:
            spans.append((s0, sw))

        if expected_chars and len(spans) < expected_chars:
            return []

        out = []
        for a, b in spans:
            col_mask = th_clean[:, a:b]
            ys_m = np.where(col_mask > 0)[0]
            if len(ys_m) == 0:
                continue
            y_lo = max(0, int(ys_m.min()))
            y_hi = min(sh, int(ys_m.max()) + 1)
            fg_mask = col_mask[y_lo:y_hi, :]
            sub_raw = seg_crop[max(0, y_lo - 4) : min(sh, y_hi + 4), max(0, a - 4) : min(sw, b + 4)]
            out.append((fg_mask, sub_raw))
        return out

    def _verify_digits_ensemble(
        self,
        glyphs: List[Tuple[np.ndarray, np.ndarray]],
        indices: List[int],
    ) -> Optional[Tuple[List[str], float]]:
        """
        Verify target character positions via CPU HSRPCharNet + digit-constrained EasyOCR.
        Requires confident model support; never fabricates weak guesses.
        """
        if not glyphs:
            return None
        target_masks = [glyphs[i][0] for i in indices]
        cnn_preds = self.hsrp_clf.predict_batch(target_masks, mode="digits") if (self.hsrp_clf and self.hsrp_clf.is_available) else []

        resolved: List[str] = []
        confs: List[float] = []
        for pos, g_idx in enumerate(indices):
            _, sub_raw = glyphs[g_idx]
            sub_b = cv2.copyMakeBorder(sub_raw, 12, 12, 14, 14, cv2.BORDER_CONSTANT, value=255)
            rec = self.reader.recognize(sub_b, allowlist=DIGITS_ALLOWLIST)
            ez_ch = re.sub(r"[^0-9]", "", rec[0][1]) if rec and rec[0][1] else ""
            ez_conf = float(rec[0][2]) if rec and len(ez_ch) == 1 else 0.0

            cnn_ch, cnn_mode_p, _ = cnn_preds[pos] if pos < len(cnn_preds) else ("", 0.0, 0.0)

            if cnn_ch and cnn_mode_p >= HSRP_CHAR_MIN_PROB:
                if ez_ch == cnn_ch:
                    # Strong multi-model agreement (handles open-top embossed '4' cleanly)
                    comb = min(0.99, max(cnn_mode_p, ez_conf) * 0.65 + min(cnn_mode_p, ez_conf) * 0.35)
                    resolved.append(cnn_ch)
                    confs.append(comb)
                elif cnn_mode_p >= 0.65:
                    # Dedicated DIN/HSRP CNN is high-confidence on clean isolated glyph mask
                    resolved.append(cnn_ch)
                    confs.append(cnn_mode_p * 0.85)
                else:
                    return None
            elif len(ez_ch) == 1 and ez_conf >= MIN_SEGMENT_CONFIDENCE:
                resolved.append(ez_ch)
                confs.append(ez_conf)
            else:
                return None

        return resolved, min(confs)

    def _refine_candidate_with_visual_evidence(
        self,
        img_variant: np.ndarray,
        ordered_results: List[Any],
    ) -> Tuple[str, float, float]:
        """
        Combine ordered segments cleanly; apply strict homoglyph normalization when exact
        Indian pattern matches, or invoke ensemble HSRP CNN + EasyOCR digit check on
        ambiguous numeric slots.
        """
        texts = [re.sub(r"[^A-Z0-9]", "", r[1].upper()) for r in ordered_results]
        confs = [float(r[2]) for r in ordered_results]
        full_text = "".join(texts)
        cleaned = strip_known_badges(full_text)
        avg_conf = sum(confs) / len(confs)
        min_conf = min(confs)

        strict_norm = _normalize_numeric_slots_strict(cleaned)
        if strict_norm is not None:
            return strict_norm, avg_conf, min_conf

        gray_variant = self._to_gray(img_variant)

        # Case A: Leading segment with valid State code followed by 2 ambiguous district glyphs (e.g. 'KAZL' + 'L6865')
        if len(ordered_results) >= 2 and len(texts[0]) == 4 and texts[0][:2] in STATE_ONLY_CODES and not texts[0][2:].isdigit():
            glyphs = self._segment_box_glyphs(gray_variant, ordered_results[0][0], expected_chars=4)
            if len(glyphs) >= 4:
                check = self._verify_digits_ensemble(glyphs, [len(glyphs) - 2, len(glyphs) - 1])
                if check is not None:
                    d_chars, d_min = check
                    tail = "".join(texts[1:])
                    candidate = _normalize_numeric_slots_strict(texts[0][:2] + "".join(d_chars) + tail)
                    if candidate is not None and d_min >= MIN_SEGMENT_CONFIDENCE:
                        adj = [min(confs[0], d_min)] + confs[1:]
                        return candidate, sum(adj) / len(adj), min(adj)

        # Case A2: 2-line plate where row-2 starts with spurious 'I' caused by vertical HSRP micro-serial next to IND strip
        if (
            len(ordered_results) >= 2
            and len(texts[0]) == 4
            and texts[0][:2] in STATE_ONLY_CODES
            and texts[0][2:].isdigit()
            and len(texts[1]) >= 6
            and texts[1].startswith("I")
        ):
            r2_box = ordered_results[1][0]
            xs = [int(p[0]) for p in r2_box]
            ys = [int(p[1]) for p in r2_box]
            vh, vw = gray_variant.shape[:2]
            sx1, sy1 = max(0, min(xs)), max(0, min(ys))
            sx2, sy2 = min(vw, max(xs)), min(vh, max(ys))
            if sx2 - sx1 > 40 and sy2 - sy1 > 16:
                seg = gray_variant[sy1:sy2, sx1:sx2]
                _, th = cv2.threshold(cv2.GaussianBlur(seg, (3, 3), 0), 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
                n_lbl, _, stats, _ = cv2.connectedComponentsWithStats(th)
                sh, sw = seg.shape[:2]
                comps = [(stats[i][0], stats[i][2], stats[i][3]) for i in range(1, n_lbl) if stats[i][4] >= 12]
                comps.sort(key=lambda c: c[0])
                # Only strip leading region if small vertically-stacked micro-serial ticks sit left of the first tall glyph
                tall_xs = [cx for cx, cw, ch in comps if ch >= sh * 0.52 and cw >= 4]
                if tall_xs and tall_xs[0] > max(10, int(sw * 0.06)):
                    small_left = [ch for cx, cw, ch in comps if cx < tall_xs[0] and ch < sh * 0.48]
                    if small_left:
                        trimmed = seg[:, max(0, tall_xs[0] - 6) :]
                        trimmed_b = cv2.copyMakeBorder(trimmed, 10, 10, 14, 14, cv2.BORDER_CONSTANT, value=255)
                        re_r = self.reader.readtext(trimmed_b, allowlist=ALPHANUM_ALLOWLIST)
                        if re_r:
                            re_txt = re.sub(r"[^A-Z0-9]", "", "".join(t[1] for t in re_r).upper())
                            re_conf = sum(float(t[2]) for t in re_r) / len(re_r)
                            cand = _normalize_numeric_slots_strict(texts[0] + re_txt)
                            if cand is not None and re_conf >= MIN_OCR_CONFIDENCE:
                                return cand, (confs[0] + re_conf) / 2.0, min(confs[0], re_conf)

        # Case B: Single merged segment starting with State code where district [2:4] has non-digit distortion
        if 8 <= len(cleaned) <= 10 and cleaned[:2] in STATE_ONLY_CODES and not cleaned[2:4].isdigit():
            bad_positions = [idx for idx in (2, 3) if not cleaned[idx].isdigit()]
            if bad_positions and len(ordered_results) == 1:
                glyphs = self._segment_box_glyphs(gray_variant, ordered_results[0][0], expected_chars=len(cleaned))
                if len(glyphs) == len(cleaned):
                    check = self._verify_digits_ensemble(glyphs, bad_positions)
                    if check is not None:
                        d_chars, d_min = check
                        ch_list = list(cleaned)
                        for p_i, ch_rep in zip(bad_positions, d_chars):
                            ch_list[p_i] = ch_rep
                        candidate = _normalize_numeric_slots_strict("".join(ch_list))
                        if candidate is not None and d_min >= MIN_SEGMENT_CONFIDENCE:
                            return candidate, min(avg_conf, d_min * 0.95 + avg_conf * 0.05), min(min_conf, d_min)

        return cleaned, avg_conf, min_conf

    def recognize(self, crop):
        if crop is None or crop.size == 0:
            return {"success": False, "text": None, "confidence": 0.0, "message": "Empty image"}

        try:
            variants = self._build_variants(crop)
            best_candidate: Optional[Dict[str, Any]] = None

            def score_cand(cand: Dict[str, Any]) -> Tuple[int, int, int, int, int, float]:
                txt = cand["text"]
                orig_clean = strip_known_badges(cand.get("original_text", ""))
                valid_struct = 1 if is_valid_indian_plate(txt) else 0
                passes_gate = 1 if (cand["confidence"] >= MIN_OCR_CONFIDENCE and cand["min_seg_conf"] >= MIN_SEGMENT_CONFIDENCE) else 0
                canonical_2digit = 1 if (valid_struct and not re.fullmatch(r"^[A-Z]{2}[1-9][A-Z]{3}[0-9]{1,4}$", txt)) else 0
                direct_raw_match = 1 if (valid_struct and orig_clean == txt) else 0
                full_len_bonus = 1 if len(txt) >= 8 else 0
                return (valid_struct, passes_gate, canonical_2digit, direct_raw_match, full_len_bonus, cand["confidence"])

            fast_nonplate = False

            for vname, img_variant, ez_kwargs in variants:
                # Skip slower 4th low-text pass if variants 1-3 already produced a valid plate
                if vname == "rectified_lowtext" and best_candidate is not None and is_valid_indian_plate(best_candidate["text"]) and best_candidate["confidence"] >= MIN_OCR_CONFIDENCE:
                    break

                vh, vw = img_variant.shape[:2]
                raw_results = self.reader.readtext(img_variant, allowlist=ALPHANUM_ALLOWLIST, **ez_kwargs)
                if not raw_results:
                    continue

                valid_results = [
                    item
                    for item in raw_results
                    if not self.is_badge_or_artifact(item[1], item[0], vw, vh, float(item[2]))
                ]
                if not valid_results:
                    continue

                ordered_results = self._sort_reading_order(valid_results)
                cleaned, avg_conf, min_seg_conf = self._refine_candidate_with_visual_evidence(img_variant, ordered_results)
                if not cleaned:
                    continue

                cand_data = {
                    "success": True,
                    "text": cleaned,
                    "original_text": "".join(item[1] for item in ordered_results),
                    "confidence": round(float(avg_conf), 2),
                    "min_seg_conf": float(min_seg_conf),
                    "variant": vname,
                    "message": "OCR successful",
                }
                if best_candidate is None or score_cand(cand_data) > score_cand(best_candidate):
                    best_candidate = cand_data

                # Early-exit only on clean, un-substituted, canonical plates without 2-line spurious 'I' risk
                is_rare_1digit_3let = bool(re.fullmatch(r"^[A-Z]{2}[1-9][A-Z]{3}[0-9]{1,4}$", cand_data["text"]))
                is_twoline_i_series = bool(len(ordered_results) >= 2 and re.sub(r"[^A-Z0-9]", "", ordered_results[1][1].upper()).startswith("I"))
                orig_clean = strip_known_badges(cand_data.get("original_text", ""))
                has_substitution = orig_clean != cand_data["text"]
                if (
                    is_valid_indian_plate(cand_data["text"])
                    and not (vname == "bordered_bgr" and is_rare_1digit_3let)
                    and not is_twoline_i_series
                    and not has_substitution
                    and len(cand_data["text"]) >= 8
                    and cand_data["confidence"] >= EARLY_EXIT_CONFIDENCE
                    and cand_data["min_seg_conf"] >= 0.50
                ):
                    break

                # Fast-reject clearly legible English signage / banners (never reject digit-heavy plate candidates like IHI2DEI433)
                digit_count = sum(1 for c in cleaned if c.isdigit())
                if (
                    vname == "bordered_bgr"
                    and not is_valid_indian_plate(cleaned)
                    and avg_conf >= FAST_REJECT_NONPLATE_CONF
                    and min_seg_conf >= 0.82
                    and (any(kw in cleaned for kw in _NONPLATE_KEYWORDS) or (len(cleaned) >= 10 and digit_count <= 2 and not _could_be_plate_prefix(cleaned)))
                ):
                    fast_nonplate = True
                    break

            if best_candidate is None:
                return {"success": False, "text": None, "confidence": 0.0, "message": "No reliable text found"}

            min_required_conf = max(MIN_OCR_CONFIDENCE, 0.65) if int(crop.shape[0]) < 50 else MIN_OCR_CONFIDENCE
            if (
                not is_valid_indian_plate(best_candidate["text"])
                or best_candidate["confidence"] < min_required_conf
                or best_candidate["min_seg_conf"] < MIN_SEGMENT_CONFIDENCE
            ):
                logger.info(
                    "Uncertain/invalid OCR output rejected: text=%s conf=%.2f min_seg=%.2f",
                    best_candidate["text"],
                    best_candidate["confidence"],
                    best_candidate["min_seg_conf"],
                )
                return {
                    "success": False,
                    "text": None,
                    "confidence": best_candidate["confidence"],
                    "nonplate_banner": fast_nonplate,
                    "message": "OCR extraction uncertain or did not match a valid Indian registration format.",
                }

            return {
                "success": True,
                "text": best_candidate["text"],
                "original_text": best_candidate["original_text"],
                "confidence": best_candidate["confidence"],
                "message": "OCR successful",
            }

        except Exception as e:
            logger.error(f"OCR error: {e}")
            return {"success": False, "text": None, "confidence": 0.0, "message": str(e)}

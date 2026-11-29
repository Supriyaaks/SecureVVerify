import cv2
import numpy as np
from ultralytics import YOLO
import logging
from modules.anpr_ocr.config import (
    MODEL_PATH,
    CONF_THRESHOLD,
    FALLBACK_CONF_THRESHOLD,
    PLATE_CLASS_ID,
    MAX_DETECT_DIM,
    TWO_LINE_PAD_TOP,
    TWO_LINE_PAD_BOTTOM,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("PlateDetection")


def _box_iou(box_a, box_b) -> float:
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0, ix2 - ix1) * max(0, iy2 - iy1)
    if inter <= 0:
        return 0.0
    area_a = max(0, ax2 - ax1) * max(0, ay2 - ay1)
    area_b = max(0, bx2 - bx1) * max(0, by2 - by1)
    denom = area_a + area_b - inter
    return inter / float(denom) if denom > 0 else 0.0


class PlateDetector:
    def __init__(
        self,
        model_path=MODEL_PATH,
        conf_threshold=CONF_THRESHOLD,
        plate_class_id=PLATE_CLASS_ID,
        fallback_conf_threshold=FALLBACK_CONF_THRESHOLD,
    ):
        try:
            self.model = YOLO(model_path)
            self.conf_threshold = conf_threshold
            self.fallback_conf_threshold = min(fallback_conf_threshold, conf_threshold)
            self.plate_class_id = plate_class_id
            logger.info(f"YOLO model loaded from {model_path}")
        except Exception as e:
            logger.error(f"Model loading failed: {e}")
            raise RuntimeError(f"Could not load YOLO model: {e}")

    @staticmethod
    def _build_detection_record(img, orig_x1: int, orig_y1: int, orig_x2: int, orig_y2: int, conf: float):
        h, w = img.shape[:2]
        box_w = orig_x2 - orig_x1
        box_h = orig_y2 - orig_y1

        # Asymmetric padding preserves left HSRP state/IND area and right edge digits while scaling cleanly for tiny crops
        pad_w_left = max(int(box_w * 0.16), 6)
        pad_w_right = max(int(box_w * 0.14), 5)
        pad_h = max(int(box_h * 0.16), 4)
        crop_x1 = max(0, orig_x1 - pad_w_left)
        crop_y1 = max(0, orig_y1 - pad_h)
        crop_x2 = min(w, orig_x2 + pad_w_right)
        crop_y2 = min(h, orig_y2 + pad_h)
        crop = img[crop_y1:crop_y2, crop_x1:crop_x2]

        exp_pad_w_left = max(int(box_w * 0.28), 28)
        exp_pad_w_right = max(int(box_w * 0.20), 16)
        exp_crop_x1 = max(0, orig_x1 - exp_pad_w_left)
        exp_crop_x2 = min(w, orig_x2 + exp_pad_w_right)
        exp_crop_y1 = max(0, orig_y1 - max(int(box_h * 0.25), 10))
        exp_crop_y2 = min(h, orig_y2 + max(int(box_h * 0.25), 10))
        expanded_crop = img[exp_crop_y1:exp_crop_y2, exp_crop_x1:exp_crop_x2]

        # Generous vertical window reserved solely for partial 2-line plate recovery fallback
        tl_y1 = max(0, orig_y1 - max(int(box_h * TWO_LINE_PAD_TOP), 22))
        tl_y2 = min(h, orig_y2 + max(int(box_h * TWO_LINE_PAD_BOTTOM), 18))
        two_line_crop = img[tl_y1:tl_y2, exp_crop_x1:exp_crop_x2]

        return {
            "bbox": [orig_x1, orig_y1, orig_x2, orig_y2],
            "confidence": conf,
            "crop": crop,
            "expanded_crop": expanded_crop,
            "two_line_crop": two_line_crop,
        }

    def _run_yolo(self, frame, orig_img, conf_thresh: float, scale_x: float = 1.0, scale_y: float = 1.0, pad_x: int = 0, pad_y: int = 0):
        orig_h, orig_w = orig_img.shape[:2]
        results = self.model.predict(source=frame, conf=conf_thresh, verbose=False)
        found = []
        for result in results:
            for box in result.boxes:
                if int(box.cls[0]) != self.plate_class_id:
                    continue
                bx1, by1, bx2, by2 = box.xyxy[0].tolist()
                orig_x1 = max(0, min(orig_w, int((bx1 - pad_x) * scale_x)))
                orig_y1 = max(0, min(orig_h, int((by1 - pad_y) * scale_y)))
                orig_x2 = max(0, min(orig_w, int((bx2 - pad_x) * scale_x)))
                orig_y2 = max(0, min(orig_h, int((by2 - pad_y) * scale_y)))
                bw = orig_x2 - orig_x1
                bh = orig_y2 - orig_y1
                if bw < 18 or bh < 9:
                    continue
                aspect = bw / float(max(1, bh))
                if not (0.65 <= aspect <= 9.5):
                    continue
                found.append(
                    self._build_detection_record(
                        orig_img, orig_x1, orig_y1, orig_x2, orig_y2, float(box.conf[0])
                    )
                )
        return found

    @staticmethod
    def _enhance_for_detection(frame):
        lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
        l_chan, a_chan, b_chan = cv2.split(lab)
        l_eq = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8)).apply(l_chan)
        return cv2.cvtColor(cv2.merge((l_eq, a_chan, b_chan)), cv2.COLOR_LAB2BGR)

    @staticmethod
    def _deduplicate(detections, iou_thresh: float = 0.55):
        ordered = sorted(detections, key=lambda x: x["confidence"], reverse=True)
        kept = []
        for cand in ordered:
            if any(_box_iou(cand["bbox"], existing["bbox"]) >= iou_thresh for existing in kept):
                continue
            kept.append(cand)
        return kept

    def detect(self, image_source):
        if isinstance(image_source, str):
            img = cv2.imread(image_source)
            if img is None:
                return {"success": False, "message": "Could not read image from path", "detections": []}
        else:
            img = image_source

        if img is None or img.size == 0:
            return {"success": False, "message": "Empty image data", "detections": []}

        h, w = img.shape[:2]
        # Downscale oversized frames solely for YOLO inference speed, keeping original pixel crops
        det_img = img
        scale_x = 1.0
        scale_y = 1.0
        if max(h, w) > MAX_DETECT_DIM:
            det_scale = MAX_DETECT_DIM / float(max(h, w))
            det_w = max(1, int(w * det_scale))
            det_h = max(1, int(h * det_scale))
            det_img = cv2.resize(img, (det_w, det_h), interpolation=cv2.INTER_AREA)
            scale_x = w / float(det_w)
            scale_y = h / float(det_h)

        # Pass 1: Standard detection
        detections = self._run_yolo(det_img, img, self.conf_threshold, scale_x=scale_x, scale_y=scale_y)

        # Pass 2a: Relaxed confidence + luminance CLAHE for low-light / shadowed / faint plates
        if not detections:
            enhanced = self._enhance_for_detection(det_img)
            detections = self._run_yolo(
                enhanced, img, self.fallback_conf_threshold, scale_x=scale_x, scale_y=scale_y
            )

        # Pass 2b: Contextual border padding for close-up plates (e.g. motorcycles filling frame)
        if not detections:
            dh, dw = det_img.shape[:2]
            for factor in (1.5, 2.0):
                pad_h = int(dh * factor)
                pad_w = int(dw * factor)
                padded = cv2.copyMakeBorder(
                    det_img, pad_h, pad_h, pad_w, pad_w, cv2.BORDER_CONSTANT, value=[128, 128, 128]
                )
                detections = self._run_yolo(
                    padded,
                    img,
                    self.fallback_conf_threshold,
                    scale_x=scale_x,
                    scale_y=scale_y,
                    pad_x=pad_w,
                    pad_y=pad_h,
                )
                if detections:
                    break

        # Pass 2c: Distant / low-res or high-res tiled fallback (only when Passes 1-2b found nothing)
        if not detections:
            if max(h, w) <= 480:
                up = cv2.resize(img, (w * 2, h * 2), interpolation=cv2.INTER_CUBIC)
                up_enh = self._enhance_for_detection(up)
                detections = self._run_yolo(
                    up_enh,
                    img,
                    max(0.18, self.fallback_conf_threshold * 0.8),
                    scale_x=0.5,
                    scale_y=0.5,
                )
            elif max(h, w) >= 900:
                tile_w = int(w * 0.58)
                tile_h = int(h * 0.58)
                offsets = [
                    (0, 0),
                    (max(0, w - tile_w), 0),
                    (0, max(0, h - tile_h)),
                    (max(0, w - tile_w), max(0, h - tile_h)),
                ]
                tile_dets = []
                for ox, oy in offsets:
                    tile = img[oy : min(h, oy + tile_h), ox : min(w, ox + tile_w)]
                    found = self._run_yolo(tile, img, max(0.28, self.fallback_conf_threshold))
                    for d in found:
                        bx1, by1, bx2, by2 = d["bbox"]
                        tile_dets.append(
                            self._build_detection_record(
                                img,
                                min(w, bx1 + ox),
                                min(h, by1 + oy),
                                min(w, bx2 + ox),
                                min(h, by2 + oy),
                                d["confidence"],
                            )
                        )
                detections = tile_dets

        # Pass 3: Direct cropped plate fallback for standalone plate images
        if not detections and h >= 25 and w >= 50:
            aspect = w / float(h)
            if 1.4 <= aspect <= 7.5:
                detections.append({
                    "bbox": [0, 0, w, h],
                    "confidence": 0.85,
                    "crop": img,
                    "expanded_crop": img,
                    "two_line_crop": img,
                })

        detections = self._deduplicate(detections)
        return {
            "success": True,
            "detections": detections,
            "message": f"Found {len(detections)} plate(s)" if detections else "No plate detected",
        }

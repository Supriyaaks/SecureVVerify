import time
import logging
from modules.anpr_ocr.plate_detection import PlateDetector
from modules.anpr_ocr.text_recognition import PlateOCR, is_valid_indian_plate
from modules.anpr_ocr.config import MODEL_PATH, CONF_THRESHOLD, PLATE_CLASS_ID

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ANPRPipeline")

class ANPRPipeline:
    def __init__(self, model_path=MODEL_PATH, conf_threshold=CONF_THRESHOLD, plate_class_id=PLATE_CLASS_ID, languages=['en'], gpu=False):
        try:
            self.detector = PlateDetector(model_path=model_path, conf_threshold=conf_threshold, plate_class_id=plate_class_id)
            self.ocr = PlateOCR(languages=languages, gpu=gpu)
            logger.info("ANPR Pipeline initialized successfully.")
        except Exception as e:
            logger.error(f"Pipeline initialization failed: {e}")
            raise RuntimeError(f"Pipeline error: {e}")

    def process_image(self, image_source):
        start_time = time.time()
        detect_res = self.detector.detect(image_source)
        if not detect_res["success"]:
            return {
                "status": "error",
                "message": detect_res["message"],
                "processing_time": round(time.time() - start_time, 3),
                "plates": []
            }

        detections = detect_res["detections"]
        if not detections:
            return {
                "status": "no_plate_detected",
                "message": "No license plate detected in this image.",
                "processing_time": round(time.time() - start_time, 3),
                "plates": []
            }

        final_plates = []
        # Process highest-confidence detections first so secondary low-conf false positives skip heavy multi-crop fallbacks
        ordered_dets = sorted(detections, key=lambda d: d.get("confidence", 0.0), reverse=True)
        for det in ordered_dets:
            crop = det["crop"]
            bbox = det["bbox"]
            det_conf = det["confidence"]
            ocr_res = self.ocr.recognize(crop)

            # Fallback passes only when initial recognition fails/invalid AND either no high-conf plate found yet or det_conf >= 0.70
            is_valid_structure = bool(ocr_res.get("success") and is_valid_indian_plate(ocr_res.get("text") or ""))
            allow_fallback = (not final_plates) or (det_conf >= 0.70)
            if allow_fallback and not ocr_res.get("nonplate_banner"):
                for cand_key in ("expanded_crop", "two_line_crop"):
                    if is_valid_structure:
                        break
                    alt_crop = det.get(cand_key)
                    if alt_crop is None or alt_crop.shape == crop.shape:
                        continue
                    alt_ocr = self.ocr.recognize(alt_crop)
                    alt_valid = bool(alt_ocr.get("success") and is_valid_indian_plate(alt_ocr.get("text") or ""))
                    if alt_valid:
                        ocr_res = alt_ocr
                        is_valid_structure = True
                        break
                    if not ocr_res.get("success") and alt_ocr.get("success"):
                        ocr_res = alt_ocr

            if ocr_res["success"]:
                final_plates.append({
                    "plate_index": len(final_plates),
                    "plate_text": ocr_res["text"],
                    "detection_confidence": det_conf,
                    "ocr_confidence": ocr_res["confidence"],
                    "bounding_box": bbox
                })

        processing_time = round(time.time() - start_time, 3)
        if final_plates:
            status_str = "success"
            message_str = f"Processed {len(detections)} detection(s). Recognized {len(final_plates)} plate(s)."
        else:
            status_str = "ocr_failed"
            message_str = f"Plate detected ({len(detections)} candidate(s)), but optical character recognition failed or is uncertain."

        return {
            "status": status_str,
            "message": message_str,
            "processing_time": processing_time,
            "plates": final_plates
        }

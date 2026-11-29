import threading
import easyocr
import numpy as np
from typing import List, Tuple, Optional
from .schemas import BoundingBox

class OcrEngine:
    _instance = None
    _init_lock = threading.Lock()

    def __new__(cls):
        if cls._instance is None:
            with cls._init_lock:
                if cls._instance is None:
                    instance = super(OcrEngine, cls).__new__(cls)
                    # Initialize Reader once across application lifetime
                    # gpu=False ensures reliable CPU inference
                    # Set model_storage_directory within workspace if possible to avoid sandbox permission errors
                    import os
                    from pathlib import Path
                    local_models_dir = Path(__file__).resolve().parent / "models"
                    try:
                        local_models_dir.mkdir(parents=True, exist_ok=True)
                        instance.reader = easyocr.Reader(
                            ['en'],
                            gpu=False,
                            model_storage_directory=str(local_models_dir),
                            download_enabled=False
                        )
                    except Exception as e:
                        try:
                            instance.reader = easyocr.Reader(['en'], gpu=False)
                        except Exception:
                            instance.reader = None
                    instance._inference_lock = threading.Lock()
                    cls._instance = instance
        return cls._instance

    def warmup(self) -> None:
        """
        Preheats the CRAFT and CRNN PyTorch models on startup with a lightweight image
        so that subsequent user requests avoid first-time JIT and weight loading penalties.
        """
        try:
            if hasattr(self, 'reader') and self.reader is not None:
                with self._inference_lock:
                    dummy = np.zeros((32, 128, 3), dtype=np.uint8)
                    self.reader.readtext(dummy)
        except Exception:
            pass

    def extract_detections(self, img: np.ndarray) -> List[Tuple[List, str, float]]:
        """
        Thread-safe inference: extracts all detected text segments from the image.
        Returns a list of tuples: (bbox_coordinates, detected_text, confidence_0_to_100).
        """
        if img is None or img.size == 0 or not hasattr(self, 'reader') or self.reader is None:
            return []

        with self._inference_lock:
            raw_results = self.reader.readtext(
                img,
                allowlist='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
            )

        if not raw_results:
            return []

        results = []
        for bbox_coords, text, conf in raw_results:
            results.append((bbox_coords, str(text), float(conf) * 100.0))
        return results

    def extract_text(self, img: np.ndarray) -> Tuple[str, float, Optional[BoundingBox]]:
        """
        Thread-safe inference: extracts text from the image and returns the most confident result.
        Maintained for backwards compatibility.
        """
        detections = self.extract_detections(img)
        if not detections:
            return "", 0.0, None

        # We take the result with the highest confidence
        best_result = max(detections, key=lambda x: x[2])
        bbox_coords, text, confidence = best_result

        # Calculate BoundingBox from EasyOCR coordinates
        # EasyOCR returns 4 corners: [top-left, top-right, bottom-right, bottom-left]
        top_left = bbox_coords[0]
        bottom_right = bbox_coords[2]

        bbox = BoundingBox(
            x=int(top_left[0]),
            y=int(top_left[1]),
            width=int(bottom_right[0] - top_left[0]),
            height=int(bottom_right[1] - top_left[1])
        )

        return text, confidence, bbox

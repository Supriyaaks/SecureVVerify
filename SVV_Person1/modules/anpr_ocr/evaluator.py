import json
import os
import numpy as np
import time
import logging
from modules.anpr_ocr.plate_detection import PlateDetector
from modules.anpr_ocr.text_recognition import PlateOCR
from modules.anpr_ocr.config import MODEL_PATH, CONF_THRESHOLD, PLATE_CLASS_ID

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ANPR_Eval")

def calculate_iou(boxA, boxB):
    xA = max(boxA[0], boxB[0])
    yA = max(boxA[1], boxB[1])
    xB = min(boxA[2], boxB[2])
    yB = min(boxA[3], boxB[3])
    interArea = max(0, xB - xA) * max(0, yB - yA)
    boxAArea = (boxA[2] - boxA[0]) * (boxA[3] - boxA[1])
    boxBArea = (boxB[2] - boxB[0]) * (boxB[3] - boxB[1])
    return interArea / float(boxAArea + boxBArea - interArea) if (boxAArea + boxBArea - interArea) > 0 else 0

def calculate_cer(s1, s2):
    if not s1 or not s2: return 1.0
    s1, s2 = s1.upper(), s2.upper()
    if s1 == s2: return 0.0
    rows, cols = len(s1) + 1, len(s2) + 1
    dist = np.zeros((rows, cols), dtype=int)
    for i in range(1, rows): dist[i, 0] = i
    for j in range(1, cols): dist[0, j] = j
    for col in range(1, cols):
        for row in range(1, rows):
            cost = 0 if s1[row-1] == s2[col-1] else 1
            dist[row, col] = min(dist[row-1, col] + 1, dist[row, col-1] + 1, dist[row-1, col-1] + cost)
    return dist[-1, -1] / len(s1)

class ANPREvaluator:
    def __init__(self, gt_path='modules/anpr_ocr/tests/ground_truth.json'):
        with open(gt_path, 'r') as f:
            self.gt = json.load(f)
        self.detector = PlateDetector()
        self.ocr = PlateOCR()

    def run_sweep(self, thresholds=[0.1, 0.2, 0.3, 0.4, 0.5, 0.6]):
        best_f1 = -1
        best_conf = 0.5
        print(f"{'Conf':<10} | {'Prec':<10} | {'Rec':<10} | {'F1':<10}")
        print("-" * 45)
        for conf in thresholds:
            self.detector.conf_threshold = conf
            tp, fp, fn = 0, 0, 0
            for img_name, data in self.gt.items():
                img_path = f'modules/anpr_ocr/tests/sample_images/{img_name}'
                if not os.path.exists(img_path): continue
                res = self.detector.detect(img_path)
                gt_bbox = data.get('bbox')
                if gt_bbox:
                    if any(calculate_iou(p['bbox'], gt_bbox) > 0.5 for p in res['detections']): tp += 1
                    else: fn += 1
                elif res['detections']: fp += 1
            prec = tp / (tp + fp) if (tp + fp) > 0 else 0
            rec = tp / (tp + fn) if (tp + fn) > 0 else 0
            f1 = 2 * (prec * rec) / (prec + rec) if (prec + rec) > 0 else 0
            print(f"{conf:<10.2f} | {prec:<10.3f} | {rec:<10.3f} | {f1:<10.3f}")
            if f1 > best_f1:
                best_f1, best_conf = f1, conf
        return best_conf

if __name__ == "__main__":
    try:
        evaluator = ANPREvaluator()
        best = evaluator.run_sweep()
        print(f"\nRecommended Confidence Threshold: {best}")
    except Exception as e:
        print(f"Eval failed: {e}")

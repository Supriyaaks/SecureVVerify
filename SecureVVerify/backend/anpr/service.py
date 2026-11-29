import numpy as np
from typing import List, Tuple, Optional, Dict, Any
from .image_preprocessing import validate_image, preprocess_for_ocr, check_blurriness, extract_candidate_plate_crops
from .ocr_engine import OcrEngine
from .text_normalization import normalize_text, score_and_disambiguate_plate, strip_noise_prefixes
from .validation import validate_indian_plate
from .schemas import OcrResult, BoundingBox
from .config import CONFIDENCE_THRESHOLD

NOISE_WORDS = {"IND", "INDIA", "BHARAT"}

def _get_box_info(bbox_coords: List, text: str, conf: float) -> Dict[str, Any]:
    xs = [p[0] for p in bbox_coords]
    ys = [p[1] for p in bbox_coords]
    min_x, max_x = float(min(xs)), float(max(xs))
    min_y, max_y = float(min(ys)), float(max(ys))
    return {
        'coords': bbox_coords,
        'text': str(text).strip(),
        'conf': float(conf) * 100.0 if conf <= 1.0 else float(conf),
        'min_x': min_x, 'max_x': max_x,
        'min_y': min_y, 'max_y': max_y,
        'cx': (min_x + max_x) / 2.0,
        'cy': (min_y + max_y) / 2.0,
        'w': max_x - min_x,
        'h': max_y - min_y
    }

def _enclosing_bbox_from_boxes(boxes: List[Dict[str, Any]]) -> Optional[BoundingBox]:
    if not boxes:
        return None
    min_x = min(b['min_x'] for b in boxes)
    min_y = min(b['min_y'] for b in boxes)
    max_x = max(b['max_x'] for b in boxes)
    max_y = max(b['max_y'] for b in boxes)
    return BoundingBox(
        x=int(min_x),
        y=int(min_y),
        width=int(max_x - min_x),
        height=int(max_y - min_y)
    )

def _cluster_and_assemble_boxes(detections: List[Tuple[List, str, float]]) -> List[Dict[str, Any]]:
    """
    Groups OCR bounding boxes into spatial clusters using connected component analysis.
    Distinguishes license plate text from other vehicle markings (windshield stickers,
    grille emblems, dealer frames) and accurately groups 1-row and 2-row plates.
    """
    if not detections:
        return []

    boxes = [_get_box_info(b[0], b[1], b[2]) for b in detections if str(b[1]).strip()]
    if not boxes:
        return []

    n = len(boxes)
    adj = {i: set() for i in range(n)}

    for i in range(n):
        for j in range(i + 1, n):
            b1 = boxes[i]
            b2 = boxes[j]

            med_h = (b1['h'] + b2['h']) / 2.0
            dy = abs(b1['cy'] - b2['cy'])

            # Condition 1: Same horizontal line
            # Centers vertically aligned, horizontal gap reasonable
            if dy <= med_h * 0.7:
                dx = max(0.0, max(b1['min_x'], b2['min_x']) - min(b1['max_x'], b2['max_x']))
                if dx <= med_h * 2.8:
                    adj[i].add(j)
                    adj[j].add(i)

            # Condition 2: 2-line stacked plate (e.g. motorcycles, commercial vehicles)
            # Center Y distance close, horizontal center alignment or overlap
            elif dy <= med_h * 1.8:
                overlap_x = max(0.0, min(b1['max_x'], b2['max_x']) - max(b1['min_x'], b2['min_x']))
                dist_cx = abs(b1['cx'] - b2['cx'])
                if overlap_x > 0 or dist_cx <= med_h * 3.0:
                    adj[i].add(j)
                    adj[j].add(i)

    # Connected components
    visited = set()
    clusters = []

    for i in range(n):
        if i not in visited:
            comp = []
            queue = [i]
            visited.add(i)
            while queue:
                curr = queue.pop(0)
                comp.append(boxes[curr])
                for neighbor in adj[curr]:
                    if neighbor not in visited:
                        visited.add(neighbor)
                        queue.append(neighbor)
            clusters.append(comp)

    # Sort each cluster in natural reading order (top-to-bottom, left-to-right)
    assembled = []
    for comp in clusters:
        comp.sort(key=lambda b: b['cy'])
        lines = []
        curr_line = []
        curr_cy = None
        for b in comp:
            if curr_cy is None:
                curr_line = [b]
                curr_cy = b['cy']
            elif abs(b['cy'] - curr_cy) <= max(15.0, b['h'] * 0.6):
                curr_line.append(b)
            else:
                curr_line.sort(key=lambda item: item['min_x'])
                lines.append(curr_line)
                curr_line = [b]
                curr_cy = b['cy']
        if curr_line:
            curr_line.sort(key=lambda item: item['min_x'])
            lines.append(curr_line)

        ordered_boxes = [b for line in lines for b in line]
        cat_text = "".join(b['text'] for b in ordered_boxes)
        avg_conf = sum(b['conf'] for b in ordered_boxes) / float(len(ordered_boxes))
        bbox = _enclosing_bbox_from_boxes(ordered_boxes)

        assembled.append({
            'text': cat_text,
            'conf': avg_conf,
            'boxes': ordered_boxes,
            'bbox': bbox
        })

    return assembled

def _evaluate_detections_and_clusters(detections: List[Tuple[List, str, float]]) -> List[Dict[str, Any]]:
    """
    Evaluates both spatial clusters and individual segments against Indian vehicle registration rules.
    """
    if not detections:
        return []

    candidates: List[Dict[str, Any]] = []
    clusters = _cluster_and_assemble_boxes(detections)

    for cl in clusters:
        # A. Full cluster text
        res_full = score_and_disambiguate_plate(cl['text'], cl['conf'])
        candidates.append({**res_full, 'raw_text': cl['text'], 'bbox': cl['bbox']})

        # B. Cluster text with noise words filtered
        filtered_boxes = [b for b in cl['boxes'] if normalize_text(b['text']) not in NOISE_WORDS]
        if filtered_boxes and len(filtered_boxes) < len(cl['boxes']):
            filt_text = "".join(b['text'] for b in filtered_boxes)
            filt_conf = sum(b['conf'] for b in filtered_boxes) / float(len(filtered_boxes))
            filt_bbox = _enclosing_bbox_from_boxes(filtered_boxes)
            res_filt = score_and_disambiguate_plate(filt_text, filt_conf)
            candidates.append({**res_filt, 'raw_text': filt_text, 'bbox': filt_bbox})

        # C. Contiguous sub-slices of boxes in multi-box cluster
        if len(cl['boxes']) >= 2:
            for i in range(len(cl['boxes']) - 1):
                sub_boxes = cl['boxes'][i:i+2]
                sub_text = "".join(b['text'] for b in sub_boxes)
                sub_conf = sum(b['conf'] for b in sub_boxes) / 2.0
                sub_bbox = _enclosing_bbox_from_boxes(sub_boxes)
                res_sub = score_and_disambiguate_plate(sub_text, sub_conf)
                candidates.append({**res_sub, 'raw_text': sub_text, 'bbox': sub_bbox})

    # D. Individual bounding boxes
    for bbox_coords, text, conf in detections:
        clean_item = normalize_text(text)
        if clean_item and clean_item not in NOISE_WORDS:
            item_conf = float(conf) * 100.0 if conf <= 1.0 else float(conf)
            res_ind = score_and_disambiguate_plate(text, item_conf)
            xs = [p[0] for p in bbox_coords]
            ys = [p[1] for p in bbox_coords]
            ind_bbox = BoundingBox(
                x=int(min(xs)),
                y=int(min(ys)),
                width=int(max(xs) - min(xs)),
                height=int(max(ys) - min(ys))
            )
            candidates.append({**res_ind, 'raw_text': text, 'bbox': ind_bbox})

    return candidates


class AnprService:
    def __init__(self):
        self.ocr_engine = OcrEngine()

    def process_image(self, content: bytes, content_type: str) -> OcrResult:
        # 1. Validate and Decode Image
        img = validate_image(content, content_type)

        # 2. Check for blurriness
        is_blurry = check_blurriness(img)

        # 3. Pass 1: Extraction & spatial clustering on safely dimensioned image
        raw_detections = self.ocr_engine.extract_detections(img)
        all_candidates = _evaluate_detections_and_clusters(raw_detections)

        best_cand: Optional[Dict[str, Any]] = None
        if all_candidates:
            best_cand = max(all_candidates, key=lambda c: c['score'])

        # 4. Pass 2: Plate crops (essential for full-vehicle photos with distant plates)
        if not best_cand or not best_cand['is_valid'] or best_cand['conf'] < CONFIDENCE_THRESHOLD:
            crops = extract_candidate_plate_crops(img)
            for crop in crops:
                if crop is not img:
                    crop_detections = self.ocr_engine.extract_detections(crop)
                    crop_cands = _evaluate_detections_and_clusters(crop_detections)
                    if crop_cands:
                        top_crop = max(crop_cands, key=lambda c: c['score'])
                        if top_crop['is_valid']:
                            if not best_cand or not best_cand['is_valid'] or top_crop['score'] > best_cand['score']:
                                best_cand = top_crop
                                all_candidates.extend(crop_cands)
                                break

        # 5. Pass 3: CLAHE & bilateral edge-enhancement preprocessing
        if not best_cand or not best_cand['is_valid'] or best_cand['conf'] < CONFIDENCE_THRESHOLD:
            preprocessed_img = preprocess_for_ocr(img)
            prep_detections = self.ocr_engine.extract_detections(preprocessed_img)
            prep_cands = _evaluate_detections_and_clusters(prep_detections)
            if prep_cands:
                top_prep = max(prep_cands, key=lambda c: c['score'])
                if best_cand is None:
                    best_cand = top_prep
                elif top_prep['is_valid'] and not best_cand['is_valid']:
                    best_cand = top_prep
                elif top_prep['score'] > best_cand['score'] + 10.0:
                    best_cand = top_prep
                all_candidates.extend(prep_cands)

        if not best_cand:
            return OcrResult(
                extractedText="",
                normalizedPlate="",
                confidence=0.0,
                isBlurryOrLowQuality=True,
                boundingBox=None
            )

        # 6. Uncertainty Analysis:
        # Check if multiple valid candidates with conflicting plate numbers are close in score
        competing_conflict = False
        valid_cands = [c for c in all_candidates if c['is_valid'] and c['candidate'] != best_cand['candidate']]
        for vc in valid_cands:
            if vc['score'] >= best_cand['score'] - 50.0:
                competing_conflict = True
                break

        quality_flag = bool(
            is_blurry or
            (best_cand['conf'] < CONFIDENCE_THRESHOLD) or
            (not best_cand['is_valid']) or
            best_cand.get('uncertain', False) or
            competing_conflict
        )

        return OcrResult(
            extractedText=best_cand['raw_text'],
            normalizedPlate=best_cand['candidate'],
            confidence=round(best_cand['conf'], 2),
            isBlurryOrLowQuality=quality_flag,
            boundingBox=best_cand['bbox']
        )

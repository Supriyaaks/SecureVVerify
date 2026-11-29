import logging
import os
from typing import List, Optional, Tuple

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from modules.anpr_ocr.config import HSRP_CHAR_MODEL_PATH

logger = logging.getLogger("HSRPCharModel")

HSRP_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
_DIGIT_SLICE = slice(0, 10)
_ALPHA_SLICE = slice(10, 36)


class HSRPCharNet(nn.Module):
    """Lightweight CPU CNN (~106K params, ~425 KB) for Indian HSRP & DIN-1451 character verification."""

    def __init__(self, num_classes: int = len(HSRP_CHARS)):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(1, 24, 3, padding=1),
            nn.BatchNorm2d(24),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2),
            nn.Conv2d(24, 48, 3, padding=1),
            nn.BatchNorm2d(48),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2),
            nn.Conv2d(48, 96, 3, padding=1),
            nn.BatchNorm2d(96),
            nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d(2),
        )
        self.head = nn.Sequential(
            nn.Flatten(),
            nn.Linear(96 * 4, 128),
            nn.ReLU(inplace=True),
            nn.Dropout(0.15),
            nn.Linear(128, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.head(self.net(x))


def normalize_glyph_to_32(fg_mask: np.ndarray) -> Optional[np.ndarray]:
    """Tightly crop foreground glyph and center aspect-safely onto a 32x32 float32 tensor."""
    if fg_mask is None or fg_mask.size == 0:
        return None
    if fg_mask.ndim == 3:
        fg_mask = cv2.cvtColor(fg_mask, cv2.COLOR_BGR2GRAY)
    ys, xs = np.where(fg_mask > 20)
    if len(xs) > 0:
        fg_mask = fg_mask[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    h, w = fg_mask.shape[:2]
    if h < 4 or w < 2:
        return None
    scale = min(26.0 / float(h), 26.0 / float(w))
    nw = max(2, int(round(w * scale)))
    nh = max(2, int(round(h * scale)))
    interp = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_CUBIC
    resized = cv2.resize(fg_mask, (nw, nh), interpolation=interp)
    canvas = np.zeros((32, 32), dtype=np.float32)
    y0 = (32 - nh) // 2
    x0 = (32 - nw) // 2
    canvas[y0 : y0 + nh, x0 : x0 + nw] = np.clip(resized.astype(np.float32) / 255.0, 0.0, 1.0)
    return canvas


class HSRPCharClassifier:
    """Offline CPU-only secondary character verifier for Indian plate disambiguation."""

    def __init__(self, model_path: str = HSRP_CHAR_MODEL_PATH):
        self.model: Optional[HSRPCharNet] = None
        if model_path and os.path.exists(model_path):
            try:
                net = HSRPCharNet()
                state = torch.load(model_path, map_location="cpu", weights_only=True)
                net.load_state_dict(state)
                net.eval()
                self.model = net
                logger.info(f"HSRPCharNet verifier loaded from {model_path}")
            except Exception as e:
                logger.warning(f"Failed to load HSRPCharNet weights ({model_path}): {e}")
                self.model = None
        else:
            logger.info(f"HSRPCharNet weights not present at {model_path}; running without secondary CNN verifier.")

    @property
    def is_available(self) -> bool:
        return self.model is not None

    def predict_batch(
        self,
        fg_patches: List[np.ndarray],
        mode: str = "alnum",
    ) -> List[Tuple[str, float, float]]:
        """
        Classify a list of foreground-bright glyph patches (white ink on black bg).
        Returns [(best_char, mode_prob, full36_prob)] per patch.
        """
        if self.model is None or not fg_patches:
            return []
        tiles = []
        valid_indices = []
        for idx, patch in enumerate(fg_patches):
            tile = normalize_glyph_to_32(patch)
            if tile is not None:
                tiles.append(tile)
                valid_indices.append(idx)

        results: List[Tuple[str, float, float]] = [("", 0.0, 0.0)] * len(fg_patches)
        if not tiles:
            return results

        batch = torch.tensor(np.asarray(tiles, dtype=np.float32)[:, None, :, :], dtype=torch.float32)
        with torch.no_grad():
            probs = F.softmax(self.model(batch), dim=1).cpu().numpy()

        for row_i, orig_idx in enumerate(valid_indices):
            p = probs[row_i]
            if mode == "digits":
                sub = p[_DIGIT_SLICE]
                sub_sum = float(sub.sum()) or 1.0
                best_sub = int(np.argmax(sub))
                ch = HSRP_CHARS[best_sub]
                results[orig_idx] = (ch, float(sub[best_sub] / sub_sum), float(p[best_sub]))
            elif mode == "alpha":
                sub = p[_ALPHA_SLICE]
                sub_sum = float(sub.sum()) or 1.0
                best_sub = int(np.argmax(sub))
                ch = HSRP_CHARS[10 + best_sub]
                results[orig_idx] = (ch, float(sub[best_sub] / sub_sum), float(p[10 + best_sub]))
            else:
                best_i = int(np.argmax(p))
                results[orig_idx] = (HSRP_CHARS[best_i], float(p[best_i]), float(p[best_i]))

        return results

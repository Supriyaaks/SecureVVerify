"""Reproducible offline trainer for HSRPCharNet using system DIN/sans fonts + procedural HSRP strokes."""

import os
import random
import time

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageDraw, ImageFont
from torch.utils.data import DataLoader, TensorDataset

from modules.anpr_ocr.config import HSRP_CHAR_MODEL_PATH
from modules.anpr_ocr.hsrp_char_model import HSRP_CHARS, HSRPCharNet, normalize_glyph_to_32

CANDIDATE_FONTS = [
    r"C:\Windows\Fonts\bahnschrift.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\ARIALNB.TTF",
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\tahomabd.ttf",
    r"C:\Windows\Fonts\verdanab.ttf",
    r"C:\Windows\Fonts\consolab.ttf",
]


def _draw_procedural_open_4(rng: random.Random) -> np.ndarray:
    canvas = np.zeros((64, 52), dtype=np.uint8)
    thick = rng.randint(5, 9)
    slant = rng.uniform(-3.0, 13.0)
    top_y = rng.randint(7, 12)
    bot_y = rng.randint(52, 57)
    # Indian HSRP / DIN open-top '4' places the crossbar lower (~68%-78% down) and often has a shorter right cross-stem
    mid_y = rng.randint(39, 47)
    left_x = rng.randint(8, 13)
    right_x = rng.randint(33, 41)
    p_top_diag = (int(min(46, max(left_x + 12, right_x - rng.uniform(-3.0, 8.0)))), top_y)
    p_mid_left = (left_x, mid_y)
    p_mid_right = (int(min(48, right_x + rng.uniform(3, 8))), mid_y)
    # Mix full-height open-top stems and short CMVR/HSRP lower-half cross-stems
    if rng.random() < 0.65:
        stem_top_y = int(mid_y - rng.randint(8, 17))
    else:
        stem_top_y = int(top_y + rng.randint(2, 10))
    p_stem_top = (int(right_x - 2 + slant * 0.15), max(top_y, stem_top_y))
    p_stem_bot = (int(right_x - 2), bot_y)
    cv2.line(canvas, p_top_diag, p_mid_left, 255, thick, cv2.LINE_AA)
    cv2.line(canvas, p_mid_left, p_mid_right, 255, thick, cv2.LINE_AA)
    cv2.line(canvas, p_stem_top, p_stem_bot, 255, thick, cv2.LINE_AA)
    return canvas


def _build_base_templates():
    fonts = [p for p in CANDIDATE_FONTS if os.path.exists(p)]
    if not fonts:
        raise RuntimeError("No TrueType fonts found for offline synthetic HSRP character generation.")
    cache = {(fp, sz): ImageFont.truetype(fp, sz) for fp in fonts for sz in (36, 44)}
    templates = {ch: [] for ch in HSRP_CHARS}
    for ch in HSRP_CHARS:
        for (_, _), fnt in cache.items():
            img = Image.new("L", (64, 64), 0)
            ImageDraw.Draw(img).text((12, 6), ch, fill=255, font=fnt)
            arr = np.array(img)
            ys, xs = np.where(arr > 25)
            if len(xs) > 0:
                crop = arr[
                    max(0, ys.min() - 3) : min(64, ys.max() + 4),
                    max(0, xs.min() - 3) : min(64, xs.max() + 4),
                ]
                templates[ch].append(crop)
    return templates


def _augment(fg: np.ndarray, rng: random.Random) -> np.ndarray:
    fg = fg.copy()
    h, w = fg.shape[:2]
    if rng.random() < 0.35:
        k = np.ones((2, 2), np.uint8)
        fg = cv2.dilate(fg, k) if rng.random() < 0.6 else cv2.erode(fg, k)

    ang = rng.uniform(-15.0, 15.0)
    shear = rng.uniform(-0.27, 0.27)
    mat = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), ang, 1.0)
    mat[0, 1] += shear
    fg = cv2.warpAffine(fg, mat, (w, h), flags=cv2.INTER_LINEAR, borderValue=0)

    # Diagonal HSRP security watermark lines
    if rng.random() < 0.42:
        overlay = np.ones_like(fg, dtype=np.float32)
        step = rng.randint(8, 13)
        offset = rng.randint(0, step)
        for d in range(-h, w + h, step):
            cv2.line(overlay, (d + offset, 0), (d + offset - h, h), float(rng.uniform(0.35, 0.72)), rng.randint(1, 2))
        fg = np.clip(fg.astype(np.float32) * overlay, 0, 255).astype(np.uint8)

    if rng.random() < 0.32:
        ksize = rng.choice([3, 5])
        fg = cv2.GaussianBlur(fg, (ksize, ksize), rng.uniform(0.4, 1.2))
    if rng.random() < 0.28:
        df = rng.uniform(0.38, 0.68)
        dw, dh = max(4, int(w * df)), max(6, int(h * df))
        fg = cv2.resize(cv2.resize(fg, (dw, dh), interpolation=cv2.INTER_AREA), (w, h), interpolation=cv2.INTER_CUBIC)

    # Mix crisp binary masks (~40%) and soft grayscale silhouettes (~60%) to match runtime extraction
    if rng.random() < 0.40:
        _, fg = cv2.threshold(fg, rng.randint(85, 135), 255, cv2.THRESH_BINARY)

    tile = normalize_glyph_to_32(fg)
    if tile is None:
        return np.zeros((32, 32), dtype=np.float32)
    return np.clip(tile * rng.uniform(0.80, 1.12), 0.0, 1.0).astype(np.float32)


def train_and_export(output_path: str = HSRP_CHAR_MODEL_PATH, samples_per_class: int = 300, epochs: int = 14) -> float:
    t0 = time.time()
    rng = random.Random(2026)
    templates = _build_base_templates()

    X_tr, y_tr, X_va, y_va = [], [], [], []
    split_idx = int(samples_per_class * 0.85)
    for c_idx, ch in enumerate(HSRP_CHARS):
        for i in range(samples_per_class):
            base = (
                _draw_procedural_open_4(rng)
                if (ch == "4" and rng.random() < 0.48)
                else rng.choice(templates[ch])
            )
            tile = _augment(base, rng)
            if i < split_idx:
                X_tr.append(tile)
                y_tr.append(c_idx)
            else:
                X_va.append(tile)
                y_va.append(c_idx)

    X_tr_t = torch.tensor(np.asarray(X_tr, dtype=np.float32)[:, None, :, :])
    y_tr_t = torch.tensor(y_tr, dtype=torch.long)
    X_va_t = torch.tensor(np.asarray(X_va, dtype=np.float32)[:, None, :, :])
    y_va_t = torch.tensor(y_va, dtype=torch.long)

    model = HSRPCharNet()
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    loader = DataLoader(TensorDataset(X_tr_t, y_tr_t), batch_size=256, shuffle=True)

    for ep in range(1, epochs + 1):
        model.train()
        for bx, by in loader:
            opt.zero_grad()
            loss = F.cross_entropy(model(bx), by)
            loss.backward()
            opt.step()
        sched.step()

    model.eval()
    with torch.no_grad():
        val_acc = float((model(X_va_t).argmax(dim=1) == y_va_t).float().mean().item())

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    torch.save(model.state_dict(), output_path)
    print(f"Trained HSRPCharNet in {time.time() - t0:.1f}s | val_acc={val_acc * 100:.2f}% | saved={output_path}", flush=True)
    return val_acc


if __name__ == "__main__":
    train_and_export()

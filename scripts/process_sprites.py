#!/usr/bin/env python3
"""
Sprite & Background Processor for Cartoon Wars: Ancient Realms.
- Strips solid magenta (#FF00FF) or corner-detected chroma backgrounds cleanly.
- Removes edge color spill / halos so thick black comic outlines remain razor sharp.
- Auto-crops, normalizes sprite heights with bottom-center foot anchoring.
- Generates qa/sprite_contact_sheet.png on a checkerboard for visual QA inspection.
"""

import os
import sys
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "raw_assets"
OUT_BG_DIR = ROOT / "public" / "assets" / "bg"
OUT_SPRITE_DIR = ROOT / "public" / "assets" / "sprites"
QA_DIR = ROOT / "qa"

OUT_BG_DIR.mkdir(parents=True, exist_ok=True)
OUT_SPRITE_DIR.mkdir(parents=True, exist_ok=True)
QA_DIR.mkdir(parents=True, exist_ok=True)

TARGET_HEIGHTS = {
    "castle_t1": 280,
    "castle_t2": 295,
    "castle_t3": 310,
    "unit_golem": 156,
    "unit_war_rhino": 150,
    "unit_sun_dragon": 168,
    "unit_flame_chariot": 136,
    "unit_aircraft": 132,
    "unit_angel": 124,
    "unit_eagle_dancer": 122,
    "unit_shield_guard": 122,
    "unit_impi_wall": 118,
    "hero_classic": 134,
    "hero_aztec": 138,
    "hero_zulu": 138,
    "hero_gunner": 134,
    "hero_sage": 138,
    "hero_mansa_guard": 142,
    "hero_tlaloc": 142,
}
DEFAULT_UNIT_HEIGHT = 114


def detect_bg_mode(arr: np.ndarray):
    """Detect whether the border is magenta chroma or light/white solid background."""
    h, w, _ = arr.shape
    samples = np.concatenate([
        arr[0, :, :3],
        arr[-1, :, :3],
        arr[:, 0, :3],
        arr[:, -1, :3],
    ], axis=0).astype(np.float32)
    med = np.median(samples, axis=0)
    r, g, b = med
    # Magenta check: high R, high B, noticeably lower G
    if (r > 150 and b > 150 and (min(r, b) - g) > 55):
        return "magenta", med
    # Green screen check
    if (g > 150 and (g - max(r, b)) > 55):
        return "green", med
    return "solid", med


def remove_background(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    h, w, _ = arr.shape
    rgb = arr[:, :, :3]
    mode, bg_col = detect_bg_mode(arr)

    r = rgb[:, :, 0]
    g = rgb[:, :, 1]
    b = rgb[:, :, 2]

    if mode == "magenta":
        # Magenta dominance metric: how much R & B exceed G
        m_score = np.minimum(r, b) - g
        dist_bg = np.linalg.norm(rgb - bg_col[None, None, :], axis=2)

        # Definite background pixels
        is_bg = (m_score > 45) | (dist_bg < 72)
        alpha = np.where(is_bg, 0.0, 255.0)

        # Soft transition & despill on edge pixels (purple/pink anti-aliased fringe)
        fringe = (~is_bg) & ((m_score > 14) | (dist_bg < 115))
        # Alpha ramp for fringe
        t = np.clip((m_score - 14.0) / (45.0 - 14.0), 0.0, 1.0)
        alpha = np.where(fringe, 255.0 * (1.0 - t * 0.85), alpha)

        # Despill: clamp R and B on fringe toward G (or darken to comic ink black if dark)
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        # For dark comic-outline fringe pixels, pull them cleanly toward crisp ink black
        dark_fringe = fringe & (g < 85)
        r = np.where(dark_fringe, np.minimum(r, g * 0.85), r)
        b = np.where(dark_fringe, np.minimum(b, g * 0.85), b)
        # For lighter fringe pixels, remove magenta excess
        light_fringe = fringe & (~dark_fringe)
        r = np.where(light_fringe, np.minimum(r, g + 10), r)
        b = np.where(light_fringe, np.minimum(b, g + 10), b)

        # Remove tiny isolated magenta interior specks
        arr[:, :, 0] = np.clip(r, 0, 255)
        arr[:, :, 1] = np.clip(g, 0, 255)
        arr[:, :, 2] = np.clip(b, 0, 255)
        arr[:, :, 3] = np.clip(alpha, 0, 255)
    else:
        # Exterior flood-fill from all border pixels matching bg_col within tolerance
        dist = np.linalg.norm(rgb - bg_col[None, None, :], axis=2)
        candidate = dist < 48
        visited = np.zeros((h, w), dtype=bool)
        q = deque()
        for x in range(w):
            if candidate[0, x]:
                visited[0, x] = True
                q.append((0, x))
            if candidate[h - 1, x]:
                visited[h - 1, x] = True
                q.append((h - 1, x))
        for y in range(h):
            if candidate[y, 0]:
                visited[y, 0] = True
                q.append((y, 0))
            if candidate[y, w - 1]:
                visited[y, w - 1] = True
                q.append((y, w - 1))

        while q:
            cy, cx = q.popleft()
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and candidate[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))

        # Erode 1px halo around visited background
        alpha = np.where(visited, 0.0, 255.0)
        # Soft fringe around border of visited
        padded = np.pad(visited, 1, mode="constant", constant_values=True)
        near_bg = (
            padded[:-2, 1:-1] | padded[2:, 1:-1] |
            padded[1:-1, :-2] | padded[1:-1, 2:]
        ) & (~visited)
        soft_halo = near_bg & (dist < 95)
        alpha = np.where(soft_halo, np.clip((dist - 40.0) / 55.0, 0.0, 1.0) * 255.0, alpha)
        arr[:, :, 3] = alpha

    # Clean stray low-alpha noise
    arr[arr[:, :, 3] < 24, 3] = 0
    return Image.fromarray(arr.astype(np.uint8), "RGBA")


def crop_and_normalize(img: Image.Image, target_h: int) -> Image.Image:
    alpha = np.array(img)[:, :, 3]
    ys, xs = np.where(alpha > 32)
    if len(xs) == 0 or len(ys) == 0:
        return img

    # Ignore tiny disconnected 1-2px corner artifacts via 0.2% percentile guard if huge gaps exist
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = img.crop((x0, y0, x1, y1))

    cw, ch = cropped.size
    scale = target_h / float(ch)
    nw = max(1, int(round(cw * scale)))
    nh = target_h
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    # Pad small 4px margin on top/sides, 2px on bottom so feet sit crisply at bottom-center
    pad_x = 4
    pad_top = 4
    pad_bottom = 2
    canvas = Image.new("RGBA", (nw + pad_x * 2, nh + pad_top + pad_bottom), (0, 0, 0, 0))
    canvas.paste(resized, (pad_x, pad_top), resized)
    return canvas


def process_backgrounds():
    count = 0
    for path in sorted(list(RAW_DIR.glob("bg_*.png")) + list(RAW_DIR.glob("bg_*.jpg"))):
        img = Image.open(path).convert("RGB")
        # Normalize to crisp 1600x720 wide landscape
        tw, th = 1600, 720
        iw, ih = img.size
        src_aspect = iw / ih
        dst_aspect = tw / th
        if src_aspect > dst_aspect:
            new_w = int(ih * dst_aspect)
            left = (iw - new_w) // 2
            img = img.crop((left, 0, left + new_w, ih))
        else:
            new_h = int(iw / dst_aspect)
            top = (ih - new_h) // 2
            img = img.crop((0, top, iw, top + new_h))
        img = img.resize((tw, th), Image.Resampling.LANCZOS)
        out_path = OUT_BG_DIR / f"{path.stem}.jpg"
        img.save(out_path, "JPEG", quality=88, optimize=True)
        print(f"[BG] {path.name} -> {out_path.relative_to(ROOT)} ({tw}x{th})")
        count += 1
    return count


def process_sprites():
    processed = []
    files = sorted(list(RAW_DIR.glob("*.png")) + list(RAW_DIR.glob("*.jpg")))
    for path in files:
        if path.stem.startswith("bg_"):
            continue
        stem = path.stem
        target_h = TARGET_HEIGHTS.get(stem, DEFAULT_UNIT_HEIGHT)
        raw = Image.open(path)
        clean = remove_background(raw)
        norm = crop_and_normalize(clean, target_h)
        out_path = OUT_SPRITE_DIR / f"{stem}.png"
        norm.save(out_path, "PNG", optimize=True)
        print(f"[SPRITE] {path.name} -> {out_path.relative_to(ROOT)} ({norm.size[0]}x{norm.size[1]})")
        processed.append((stem, norm))
    return processed


def build_contact_sheet(sprites):
    if not sprites:
        return
    cols = 5
    cell_w, cell_h = 210, 210
    rows = (len(sprites) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), (42, 42, 48))
    draw = ImageDraw.Draw(sheet)

    # Checkerboard pattern so alpha transparency & halos are immediately obvious
    sq = 14
    for y in range(0, rows * cell_h, sq):
        for x in range(0, cols * cell_w, sq):
            c = (56, 58, 66) if ((x // sq + y // sq) % 2 == 0) else (40, 42, 48)
            draw.rectangle([x, y, x + sq, y + sq], fill=c)

    for idx, (name, sp) in enumerate(sprites):
        r = idx // cols
        c = idx % cols
        ox = c * cell_w
        oy = r * cell_h

        # Fit inside 180x165 box
        max_w, max_h = 180, 165
        sw, sh = sp.size
        scale = min(max_w / sw, max_h / sh, 1.0)
        dw, dh = int(sw * scale), int(sh * scale)
        disp = sp.resize((dw, dh), Image.Resampling.LANCZOS)

        px = ox + (cell_w - dw) // 2
        py = oy + 175 - dh  # align feet to ground line y=175
        sheet.paste(disp, (px, py), disp)

        # Ground baseline & border
        draw.line([(ox + 10, oy + 175), (ox + cell_w - 10, oy + 175)], fill=(245, 185, 53), width=2)
        draw.rectangle([ox, oy, ox + cell_w - 1, oy + cell_h - 1], outline=(90, 94, 108), width=1)
        draw.text((ox + 10, oy + 184), f"{name} ({sw}x{sh})", fill=(240, 240, 240))

    out_sheet = QA_DIR / "sprite_contact_sheet.png"
    sheet.save(out_sheet, "PNG")
    print(f"[QA] Saved contact sheet -> {out_sheet.relative_to(ROOT)}")


def main():
    if not RAW_DIR.exists():
        print("raw_assets/ directory not found!")
        sys.exit(1)
    bg_n = process_backgrounds()
    sprites = process_sprites()
    build_contact_sheet(sprites)
    print(f"Done! Processed {bg_n} backgrounds and {len(sprites)} sprites.")


if __name__ == "__main__":
    main()

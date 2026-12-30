#!/usr/bin/env python3
"""Generate rotated isometric blood splatter sprite sheets and resize puddles for room 1369.

Usage:
  python tyokalut/tee-1369-roiskeet.py --lahde <dir-with-r1-to-r4-png>
"""

import argparse
import json
import math
import os
import sys
import numpy as np
from PIL import Image

# Same 8-color palette as kuvat/1369/lammikko1-6.png
PALETTE_HEX = [
    "220405",
    "4a0a0b",
    "6c0e0f",
    "881113",
    "a61618",
    "c61c1e",
    "e44448",
    "fab4b6",
]
PALETTE_RGB = np.array(
    [[int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)] for h in PALETTE_HEX],
    dtype=np.uint8,
)

ANGLES = list(range(0, 360, 15))  # 24 angles: 0, 15, ..., 345
TARGET_TIP_TILES = 2.15           # inside required 1.8-2.3 tile range
CLIP_ALONG_TILES = 0.35           # drop back-side puddle blob; keep streaks anchored inside puddle
SUPERSAMPLE = 5                   # 5x5 subpixels per output pixel -> median color & crisp edge
SHEET_COLS = 6
FRAME_PAD = 2

# Resized puddle target scale so all 6 widths fall cleanly in 66-86 px
PUDDLE_SCALE = 0.74
PUDDLE_MIN_W = 66
PUDDLE_MAX_W = 86


def green_key_mask(rgb: np.ndarray) -> np.ndarray:
    """Return boolean mask of opaque (non-green) pixels."""
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    # Strict green-screen removal including bright/dark anti-aliased green fringe
    is_green = ((g > 110) & (g - r > 45) & (g - b > 45)) | (
        (g > 60) & (g > r * 1.45) & (g > b * 1.45)
    )
    return ~is_green


def find_puddle_center(mask: np.ndarray) -> tuple[float, float]:
    """Find the center of the solid puddle body by iterative erosion on an 8x grid."""
    ds = 8
    h, w = mask.shape
    gh, gw = h // ds, w // ds
    coarse = (
        mask[: gh * ds, : gw * ds].reshape(gh, ds, gw, ds).mean(axis=(1, 3)) > 0.7
    )
    core = coarse.copy()
    for _ in range(45):
        p = np.pad(core, 1, constant_values=False)
        nxt = (
            p[:-2, :-2]
            & p[:-2, 1:-1]
            & p[:-2, 2:]
            & p[1:-1, :-2]
            & p[1:-1, 1:-1]
            & p[1:-1, 2:]
            & p[2:, :-2]
            & p[2:, 1:-1]
            & p[2:, 2:]
        )
        if nxt.sum() < 50:
            break
        core = nxt
    cys, cxs = np.where(core)
    if len(cxs) == 0:
        ys, xs = np.where(mask)
        return float(xs.mean()), float(ys.mean())
    return float((cxs.mean() + 0.5) * ds), float((cys.mean() + 0.5) * ds)


def screen_to_tile(sx, sy):
    """Inverse isometric projection: screen (X, Y) -> tile (dx, dy)."""
    return sx / 64.0 + sy / 32.0, sy / 32.0 - sx / 64.0


def tile_to_screen(dx, dy):
    """Forward isometric projection: tile (dx, dy) -> screen (X, Y)."""
    return (dx - dy) * 32.0, (dx + dy) * 16.0


def snap_to_palette(rgb_arr: np.ndarray) -> np.ndarray:
    """Snap Nx3 RGB array to nearest color in PALETTE_RGB."""
    if len(rgb_arr) == 0:
        return rgb_arr
    # Squared Euclidean distance in RGB
    diff = rgb_arr[:, None, :].astype(np.int32) - PALETTE_RGB[None, :, :].astype(
        np.int32
    )
    dist2 = (diff * diff).sum(axis=2)
    idx = np.argmin(dist2, axis=1)
    return PALETTE_RGB[idx]


def analyze_source(path: str):
    """Load source image, remove green, locate puddle center, spray angle, and scale."""
    rgb = np.array(Image.open(path).convert("RGB"), dtype=np.uint8)
    mask = green_key_mask(rgb)
    cx, cy = find_puddle_center(mask)

    ys, xs = np.where(mask)
    sx = xs - cx
    sy = ys - cy
    tx, ty = screen_to_tile(sx, sy)
    td = np.hypot(tx, ty)
    max_td = float(td.max())
    scale = TARGET_TIP_TILES / max_td

    # Spray angle measured from outer spray pixels (> 35% of max tile distance)
    sp = td > max_td * 0.35
    base_angle = float(math.atan2(ty[sp].mean(), tx[sp].mean()))
    ux, uy = math.cos(base_angle), math.sin(base_angle)

    # Keep only the spray side starting at CLIP_ALONG_TILES (anchored inside puddle)
    along_tiles = (tx * ux + ty * uy) * scale
    keep_mask = np.zeros_like(mask, dtype=bool)
    keep_mask[ys[along_tiles >= CLIP_ALONG_TILES], xs[along_tiles >= CLIP_ALONG_TILES]] = True

    return {
        "rgb": rgb,
        "mask": keep_mask,
        "cx": cx,
        "cy": cy,
        "scale": scale,
        "base_angle": base_angle,
        "max_td": max_td,
    }


def render_rotated_frame(src: dict, target_deg: int) -> tuple[Image.Image, int, int]:
    """Inverse-map output pixels to full-res source with 5x5 supersampled median color."""
    rgb = src["rgb"]
    mask = src["mask"]
    h, w = mask.shape
    cx, cy = src["cx"], src["cy"]
    scale = src["scale"]
    rot = math.radians(target_deg) - src["base_angle"]
    cos_r = math.cos(-rot)
    sin_r = math.sin(-rot)

    # Output canvas bounds covering TARGET_TIP_TILES + safety margin in screen space
    # Max screen extent of a circle of radius 2.5 tiles: X in [-160, 160], Y in [-80, 80]
    rad = 2.65
    rx = int(math.ceil(rad * 64))
    ry = int(math.ceil(rad * 32))
    out_w = 2 * rx + 1
    out_h = 2 * ry + 1

    # Subpixel offsets in [-0.4, +0.4]
    sub = (np.arange(SUPERSAMPLE, dtype=np.float32) + 0.5) / SUPERSAMPLE - 0.5
    n_sub = SUPERSAMPLE * SUPERSAMPLE
    sub_y, sub_x = np.meshgrid(sub, sub, indexing="ij")
    sub_x = sub_x.ravel()
    sub_y = sub_y.ravel()

    ox_grid = np.arange(-rx, rx + 1, dtype=np.float32)
    oy_grid = np.arange(-ry, ry + 1, dtype=np.float32)
    gy, gx = np.meshgrid(oy_grid, ox_grid, indexing="ij")

    # Accumulate opaque samples per output pixel
    opaque_count = np.zeros((out_h, out_w), dtype=np.int16)
    samples_r = np.full((n_sub, out_h, out_w), -1, dtype=np.int16)
    samples_g = np.full((n_sub, out_h, out_w), -1, dtype=np.int16)
    samples_b = np.full((n_sub, out_h, out_w), -1, dtype=np.int16)

    for k in range(n_sub):
        sx = gx + sub_x[k]
        sy = gy + sub_y[k]
        tdx, tdy = screen_to_tile(sx, sy)
        # Rotate back to source tile space
        sdx = tdx * cos_r - tdy * sin_r
        sdy = tdx * sin_r + tdy * cos_r
        # Project to source screen coords
        ssx, ssy = tile_to_screen(sdx, sdy)
        ix = np.rint(cx + ssx / scale).astype(np.int32)
        iy = np.rint(cy + ssy / scale).astype(np.int32)
        in_b = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
        hit = np.zeros((out_h, out_w), dtype=bool)
        hit[in_b] = mask[iy[in_b], ix[in_b]]
        if hit.any():
            opaque_count += hit
            hy, hx = np.where(hit)
            px = rgb[iy[hy, hx], ix[hy, hx]]
            samples_r[k, hy, hx] = px[:, 0]
            samples_g[k, hy, hx] = px[:, 1]
            samples_b[k, hy, hx] = px[:, 2]

    # Majority opaque -> hard edge alpha 255
    alpha = opaque_count >= (n_sub // 2 + 1)
    if not alpha.any():
        return Image.new("RGBA", (1, 1), (0, 0, 0, 0)), 0, 0

    ay, ax = np.where(alpha)
    # Compute median RGB across opaque subpixel samples only
    sr = samples_r[:, ay, ax]
    sg = samples_g[:, ay, ax]
    sb = samples_b[:, ay, ax]
    med_rgb = np.empty((len(ay), 3), dtype=np.uint8)
    for idx in range(len(ay)):
        v = sr[:, idx] >= 0
        med_rgb[idx, 0] = int(np.median(sr[v, idx]))
        med_rgb[idx, 1] = int(np.median(sg[v, idx]))
        med_rgb[idx, 2] = int(np.median(sb[v, idx]))

    snapped = snap_to_palette(med_rgb)

    out_rgba = np.zeros((out_h, out_w, 4), dtype=np.uint8)
    out_rgba[ay, ax, :3] = snapped
    out_rgba[ay, ax, 3] = 255

    # Tight crop around opaque pixels
    min_x, max_x = int(ax.min()), int(ax.max())
    min_y, max_y = int(ay.min()), int(ay.max())
    cropped = out_rgba[min_y : max_y + 1, min_x : max_x + 1]
    ox = min_x - rx
    oy = min_y - ry
    return Image.fromarray(cropped, mode="RGBA"), ox, oy


def resize_puddle(path: str) -> tuple[int, int]:
    """Resize puddle PNG to 66-86 px width using median/hard alpha and exact 8-color palette."""
    im = Image.open(path).convert("RGBA")
    w0, h0 = im.size
    if w0 <= PUDDLE_MAX_W and w0 >= PUDDLE_MIN_W:
        return w0, h0
    nw = max(PUDDLE_MIN_W, min(PUDDLE_MAX_W, round(w0 * PUDDLE_SCALE)))
    nh = max(1, round(h0 * (nw / w0)))

    # Hard-edge supersampled nearest/median resize
    arr = np.array(im, dtype=np.uint8)
    out = np.zeros((nh, nw, 4), dtype=np.uint8)
    for y in range(nh):
        y0 = int(math.floor(y * h0 / nh))
        y1 = max(y0 + 1, int(math.ceil((y + 1) * h0 / nh)))
        for x in range(nw):
            x0 = int(math.floor(x * w0 / nw))
            x1 = max(x0 + 1, int(math.ceil((x + 1) * w0 / nw)))
            patch = arr[y0:y1, x0:x1]
            op = patch[:, :, 3] >= 128
            if op.sum() * 2 >= patch.shape[0] * patch.shape[1]:
                rgb = patch[op][:, :3]
                med = np.median(rgb, axis=0).astype(np.uint8)[None, :]
                snapped = snap_to_palette(med)[0]
                out[y, x, :3] = snapped
                out[y, x, 3] = 255
    Image.fromarray(out, mode="RGBA").save(path, optimize=True)
    return nw, nh


def pack_sheet(frames: list[tuple[int, Image.Image, int, int]]):
    """Pack 24 frames into a 6x4 sprite sheet PNG with FRAME_PAD spacing."""
    rows = math.ceil(len(frames) / SHEET_COLS)
    col_w = [0] * SHEET_COLS
    row_h = [0] * rows
    for idx, (_deg, im, _ox, _oy) in enumerate(frames):
        r, c = divmod(idx, SHEET_COLS)
        col_w[c] = max(col_w[c], im.width)
        row_h[r] = max(row_h[r], im.height)

    col_x = []
    cur = 0
    for cw in col_w:
        col_x.append(cur)
        cur += cw + FRAME_PAD
    sheet_w = cur - FRAME_PAD

    row_y = []
    cur = 0
    for rh in row_h:
        row_y.append(cur)
        cur += rh + FRAME_PAD
    sheet_h = cur - FRAME_PAD

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))
    meta = {}
    for idx, (deg, im, ox, oy) in enumerate(frames):
        r, c = divmod(idx, SHEET_COLS)
        px, py = col_x[c], row_y[r]
        sheet.paste(im, (px, py))
        meta[str(deg)] = {
            "x": px,
            "y": py,
            "w": im.width,
            "h": im.height,
            "ox": ox,
            "oy": oy,
        }
    return sheet, meta


def main():
    parser = argparse.ArgumentParser(description="Generate room 1369 blood splatter sheets.")
    parser.add_argument("--lahde", required=True, help="Directory containing r1.png-r4.png")
    parser.add_argument(
        "--ulos",
        default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "kuvat", "1369"),
        help="Output directory (default: kuvat/1369)",
    )
    args = parser.parse_args()

    os.makedirs(args.ulos, exist_ok=True)

    # 1. Resize puddles if needed (idempotent when already 66-86 px)
    lammikot_meta = {}
    for i in range(1, 7):
        name = f"lammikko{i}"
        p = os.path.join(args.ulos, f"{name}.png")
        w, h = resize_puddle(p)
        lammikot_meta[name] = {"w": w, "h": h}
        print(f"{name}: {w}x{h}")

    # 2. Generate 4 rotated sprite sheets (24 angles each = 96 frames)
    roiskeet_meta = {}
    for i in range(1, 5):
        src_path = os.path.join(args.lahde, f"r{i}.png")
        if not os.path.exists(src_path):
            print(f"Missing source: {src_path}", file=sys.stderr)
            sys.exit(1)
        src = analyze_source(src_path)
        print(
            f"r{i}: center=({src['cx']:.1f},{src['cy']:.1f}) "
            f"base_angle={math.degrees(src['base_angle']) % 360:.1f}deg "
            f"scale={src['scale']:.4f} max_td={src['max_td']:.2f}"
        )
        frames = []
        for deg in ANGLES:
            im, ox, oy = render_rotated_frame(src, deg)
            frames.append((deg, im, ox, oy))
        sheet, fmeta = pack_sheet(frames)
        sheet_name = f"roiskeet{i}"
        out_path = os.path.join(args.ulos, f"{sheet_name}.png")
        sheet.save(out_path, optimize=True)
        size_kb = os.path.getsize(out_path) / 1024.0
        print(f"{sheet_name}.png: {sheet.width}x{sheet.height} ({size_kb:.1f} KB)")
        roiskeet_meta[sheet_name] = {
            "w": sheet.width,
            "h": sheet.height,
            "kulmat": fmeta,
        }

    veri_json = {
        "lammikot": lammikot_meta,
        "roiskeet": roiskeet_meta,
    }
    json_path = os.path.join(args.ulos, "veri.json")
    with open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(veri_json, f, indent=2)
        f.write("\n")
    print(f"Wrote {json_path}")


if __name__ == "__main__":
    main()

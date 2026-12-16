"""Clean the hero cut-out and export a responsive WebP set (alpha kept).

Colour and edge work only: no pixel of the face or body is moved, warped or generated.
  1. Teal-cast neutralisation: pixels whose green is lifted above red (teal/cyan) are pulled toward their own
     luminance-matched neutral. Navy (the real suit and tie colour) and warm pixels (skin) are left as they are.
  2. Edge decontamination: semi-transparent and outer-ring pixels take their colour from the nearby opaque
     interior (a blurred interior colour), which removes the old background bleeding through hair/shoulders.
  3. Matte: eroded by ~1 px and feathered by ~1 px for a natural edge.

Usage: python scripts/assets/refine-portrait.py  (reads assets/source/lohith-cinematic-original.webp, the untouched original)
Writes public/images/hero/lohith-hero-<width>.webp and public/images/lohith-cinematic.webp and prints a before/after teal measurement.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets/source/lohith-cinematic-original.webp"
OUT = ROOT / "public/images/hero"
WIDTHS = [480, 720, 960, 1254]


def teal_share(rgb: np.ndarray) -> float:
    t = (rgb[:, 1] - rgb[:, 0]) + (rgb[:, 2] - rgb[:, 0])
    return float((t > 30).mean())


def main() -> None:
    im = Image.open(SRC).convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    rgb, alpha = a[..., :3], a[..., 3]

    # 1. Neutralise cool casts (weight 0 for warm pixels, up to 0.85 for strongly cool ones).
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # Teal = green lifted above red. Navy (blue above green, green close to red) is the real suit colour: kept.
    cool = np.clip((g - r - 6) / 30.0, 0, 1) * np.clip((g - (b - 18)) / 20.0, 0, 1) * 0.9
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    # Neutral target slightly warm (cinematic key light), same luminance.
    neutral = np.stack([lum * 1.04, lum * 0.99, lum * 0.93], axis=-1)
    rgb = rgb * (1 - cool[..., None]) + neutral * cool[..., None]

    # 2. Edge decontamination from the interior.
    opaque = alpha >= 250
    core = np.asarray(Image.fromarray((opaque * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(25))) > 0  # ~12 px in: past the old rim-light band
    weight = core.astype(np.float32)
    # PIL blurs 8-bit images only; values here are 0..255 already (weight scaled by 255).
    blur = lambda x: np.asarray(Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(10)), dtype=np.float32)
    w_blur = blur(weight * 255) / 255 + 1e-4
    interior = np.stack([blur(rgb[..., c] * weight) / w_blur for c in range(3)], axis=-1)
    ring = (alpha > 0) & ~core
    # Semi-transparent pixels take the interior colour entirely; the opaque outer ring mostly.
    # Opaque outer-band pixels are recoloured only when cool (the blue/teal rim), never when warm (skin at ears/jaw).
    src = a[..., :3]
    cool_px = ((src[..., 2] - src[..., 0]) > 15) | ((src[..., 1] - src[..., 0]) > 10)
    k = np.where(ring, np.where(alpha < 250, 1.0, np.where(cool_px, 0.85, 0.0)), 0.0)[..., None]
    rgb = np.where(ring[..., None], rgb * (1 - k) + interior * k, rgb)

    # 3. Matte: erode ~1 px, feather ~1 px.
    m = Image.fromarray(alpha.astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.9))
    out = np.dstack([np.clip(rgb, 0, 255), np.asarray(m, dtype=np.float32)]).astype(np.uint8)
    img = Image.fromarray(out, "RGBA")

    edge_before = (a[..., 3] > 10) & (a[..., 3] < 245)
    edge_after = (out[..., 3] > 10) & (out[..., 3] < 245)
    print("teal share, edges:   before", round(teal_share(a[..., :3][edge_before]), 3), "after", round(teal_share(out[..., :3].astype(np.float32)[edge_after]), 3))
    inner = out[..., 3] >= 250
    print("teal share, interior: before", round(teal_share(a[..., :3][a[..., 3] >= 250]), 3), "after", round(teal_share(out[..., :3].astype(np.float32)[inner]), 3))

    OUT.mkdir(parents=True, exist_ok=True)
    for w in WIDTHS:
        dst = OUT / f"lohith-hero-{w}.webp"
        (img if w == img.width else img.resize((w, w), Image.LANCZOS)).save(dst, "WEBP", quality=80, method=6, exact=False)
        print(dst.relative_to(ROOT), dst.stat().st_size // 1024, "KB")
    # Same path as before, so /event and its offline cache use the cleaned portrait too.
    img.save(ROOT / "public/images/lohith-cinematic.webp", "WEBP", quality=82, method=6)


if __name__ == "__main__":
    main()

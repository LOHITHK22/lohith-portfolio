"""Builds the intro film from assets/source/lohith-intro.mp4 (runs in CI: .github/workflows/asset-build.yml).

1. Matte: a per-frame subject matte from BiRefNet-portrait (MIT) via rembg (MIT). Cached by CI.
2. Composite: the LOHITH wordmark (Anton, OFL) is drawn BEHIND the subject: background, then the
   wordmark, then the subject's own pixels on top through the matte. The subject's pixels are copied
   unchanged from the source frame (no warping, no retouching), so the face is never altered or covered.
3. Encode desktop (16:9) and mobile (9:16 crop) variants as H.264 MP4 + VP9 WebM, no audio, plus
   first-frame and last-frame posters (WebP).

The wordmark reveal is baked in at fixed timestamps measured from the footage (see TIMELINE below and
docs/INTRO_VIDEO.md); KOVURI and the roles stay as live page text, timed from the video clock.
"""
import argparse, io, json, os, subprocess, sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets/source/lohith-intro.mp4"
FONT_WOFF2 = ROOT / "app/fonts/anton-latin.woff2"

# Measured from the footage (motion analysis + frame review): he walks 0-8.4 s, touches his sunglasses
# at 3.0 s, lowers his hand by 4.2 s, settles at 8.7 s; the clip ends at 10.07 s.
TIMELINE = {"word_in": 0.35, "word_full": 1.65, "sweep_from": 1.1, "sweep_to": 2.6, "kovuri": 3.0, "settle": 8.7}

# Square crop for the matte model (input is 1024x1024): the subject stays inside x 420-1500 throughout.
MATTE_BOX = (420, 0, 1500, 1080)


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return 1 - (1 - t) ** 3


def load_font(size):
    from fontTools.ttLib import TTFont

    f = TTFont(str(FONT_WOFF2))
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    buf.seek(0)
    return ImageFont.truetype(buf, size)


def mattes(frames_dir: Path, n: int, cache: Path, shard=(0, 1)):
    """One 8-bit matte per frame (full 1920x1080 canvas), cached as PNGs. A shard (k, of) computes only
    frames with i % of == k, so CI can spread the ~23 s/frame model cost over parallel jobs."""
    cache.mkdir(parents=True, exist_ok=True)
    todo = [i for i in range(n) if i % shard[1] == shard[0] and not (cache / f"{i:04d}.png").exists()]
    if todo:
        from rembg import new_session, remove

        session = new_session("birefnet-portrait")
        for k, i in enumerate(todo):
            frame = Image.open(frames_dir / f"{i:04d}.png").convert("RGB")
            m = remove(frame.crop(MATTE_BOX), session=session, only_mask=True, post_process_mask=False)
            full = Image.new("L", frame.size, 0)
            full.paste(m.convert("L"), MATTE_BOX[:2])
            full.save(cache / f"{i:04d}.png")
            if k % 20 == 0:
                print(f"matte {k + 1}/{len(todo)}", flush=True)
    if shard[1] > 1:
        return None
    raw = [np.asarray(Image.open(cache / f"{i:04d}.png"), dtype=np.float32) / 255 for i in range(n)]
    # Temporal median of 3 removes single-frame flicker at the edges without lagging the motion.
    out = []
    for i in range(n):
        a, b, c = raw[max(i - 1, 0)], raw[i], raw[min(i + 1, n - 1)]
        out.append(np.median(np.stack([a, b, c]), axis=0))
    return out


def wordmark(canvas_w, canvas_h, width, top):
    """RGBA wordmark layer: warm ivory, lit from above, a restrained warm glow. No sunrise colours."""
    size = 400
    font = load_font(size)
    w = font.getbbox("LOHITH")[2]
    size = int(size * width / w)
    font = load_font(size)
    x0, y0, x1, y1 = font.getbbox("LOHITH")
    mask = Image.new("L", (canvas_w, canvas_h), 0)
    x = (canvas_w - (x1 - x0)) // 2 - x0
    ImageDraw.Draw(mask).text((x, top - y0), "LOHITH", font=font, fill=255)
    a = np.asarray(mask, dtype=np.float32) / 255
    ys = np.linspace(0, 1, canvas_h)[:, None]
    ty0, ty1 = top / canvas_h, (top + (y1 - y0)) / canvas_h
    g = np.clip((ys - ty0) / max(ty1 - ty0, 1e-3), 0, 1)
    top_c, bot_c = np.array([244, 238, 230.0]), np.array([176, 160, 146.0])
    rgb = (top_c * (1 - g) + bot_c * g)[..., None, :] * np.ones((1, canvas_w, 1))
    rgb = rgb.reshape(canvas_h, canvas_w, 3)
    glow = np.asarray(mask.filter(ImageFilter.GaussianBlur(size * 0.09)), dtype=np.float32) / 255
    return rgb, a, glow, (top, top + (y1 - y0))


def compose(frame, matte, layer, t):
    rgb, a, glow, (ty0, ty1) = layer
    k = ease((t - TIMELINE["word_in"]) / (TIMELINE["word_full"] - TIMELINE["word_in"]))
    if k <= 0:
        return frame
    h, w = a.shape
    dy = int(round((1 - k) * h * 0.02))
    if dy:
        a, glow = np.roll(a, dy, 0), np.roll(glow, dy, 0)
    # Light sweep: a soft diagonal band crossing the letters once.
    s = (t - TIMELINE["sweep_from"]) / (TIMELINE["sweep_to"] - TIMELINE["sweep_from"])
    lit = rgb
    if 0 <= s <= 1:
        cx = -0.2 * w + s * 1.4 * w
        xx = np.arange(w)[None, :] + (np.arange(h)[:, None] - ty0) * 0.35
        band = np.exp(-(((xx - cx) / (w * 0.06)) ** 2))[..., None]
        lit = np.clip(rgb * (1 + 0.22 * band), 0, 255)
    f = frame.astype(np.float32)
    warm = np.array([255, 110, 52.0])
    bg = f + (warm - f) * (glow * 0.16 * k)[..., None]  # restrained warm glow around the letters
    alpha = (a * k)[..., None]
    bg = bg * (1 - alpha) + lit * alpha
    m = matte[..., None]
    return np.clip(bg * (1 - m) + f * m, 0, 255).astype(np.uint8)


def encode(frames_dir: Path, out: Path, name: str, size: str, crf_h264: int, crf_vp9: int, fps: int):
    common = ["ffmpeg", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", str(frames_dir / "%04d.png"), "-an"]
    subprocess.run(common + ["-vf", f"scale={size}:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-preset", "slow",
                             "-crf", str(crf_h264), "-profile:v", "high", "-g", "60", "-movflags", "+faststart", str(out / f"{name}.mp4")], check=True)
    subprocess.run(common + ["-vf", f"scale={size}:flags=lanczos,format=yuv420p", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", str(crf_vp9),
                             "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-g", "60", str(out / f"{name}.webm")], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default="build/intro")
    ap.add_argument("--matte-cache", default="build/matte-cache")
    ap.add_argument("--shard", help="k/of: compute this share of the mattes and stop (no compositing)")
    args = ap.parse_args()
    work = ROOT / args.work
    frames_dir = work / "src"
    frames_dir.mkdir(parents=True, exist_ok=True)

    cap = cv2.VideoCapture(str(SRC))
    fps = round(cap.get(cv2.CAP_PROP_FPS))
    n = 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        cv2.imwrite(str(frames_dir / f"{n:04d}.png"), f)
        n += 1
    print(f"{n} frames at {fps} fps", flush=True)

    if args.shard:
        k, of = (int(v) for v in args.shard.split("/"))
        mattes(frames_dir, n, ROOT / args.matte_cache, (k, of))
        return
    missing = [i for i in range(n) if not (ROOT / args.matte_cache / f"{i:04d}.png").exists()]
    if missing:
        sys.exit(f"{len(missing)} mattes missing (first: {missing[:5]}); run the shards first")
    ms = mattes(frames_dir, n, ROOT / args.matte_cache)

    # Subject centre for the 9:16 crop: median matte centroid over the clip.
    cxs = [float((m.sum(0) * np.arange(m.shape[1])).sum() / max(m.sum(), 1)) for m in ms]
    cx = int(np.median(cxs))
    mw = 608
    mx0 = min(max(cx - mw // 2, 0), 1920 - mw)

    variants = {
        # name: (crop x0, crop width, wordmark width, wordmark top, output size, crf h264, crf vp9)
        "desktop": (0, 1920, 1180, 150, "1600:900", 23, 33),
        "mobile": (mx0, mw, 500, 150, "608:1080", 24, 34),
    }
    out_video = ROOT / "public/video"
    out_img = ROOT / "public/images/intro"
    out_video.mkdir(parents=True, exist_ok=True)
    out_img.mkdir(parents=True, exist_ok=True)
    report = {"frames": n, "fps": fps, "subject_cx": cx, "timeline": TIMELINE, "variants": {}}

    for name, (x0, cw, ww, wt, size, c264, cvp9) in variants.items():
        layer = wordmark(cw, 1080, ww, wt)
        vdir = work / name
        vdir.mkdir(parents=True, exist_ok=True)
        for i in range(n):
            frame = cv2.cvtColor(cv2.imread(str(frames_dir / f"{i:04d}.png")), cv2.COLOR_BGR2RGB)[:, x0:x0 + cw]
            comp = compose(frame, ms[i][:, x0:x0 + cw], layer, i / fps)
            Image.fromarray(comp).save(vdir / f"{i:04d}.png", compress_level=1)
        encode(vdir, out_video, f"intro-{name}", size, c264, cvp9, fps)
        ow, oh = (int(v) for v in size.split(":"))
        for label, idx in (("first", 0), ("end", n - 1)):
            im = Image.open(vdir / f"{idx:04d}.png").resize((ow, oh), Image.LANCZOS)
            im.save(out_img / f"intro-{name}-{label}.webp", quality=72, method=6)
        if name == "desktop":
            Image.open(out_img / "intro-desktop-end.webp").resize((960, 540), Image.LANCZOS).save(out_img / "intro-desktop-end-960.webp", quality=72, method=6)
        report["variants"][name] = {
            "crop_x0": x0, "crop_w": cw, "size": size, "wordmark_px": layer[3],
            "bytes": {p.name: p.stat().st_size for p in sorted(list(out_video.glob(f"intro-{name}.*")) + list(out_img.glob(f"intro-{name}-*")))},
        }
        # Review sheet: 2 frames a second.
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", str(vdir / "%04d.png"), "-vf",
                        "fps=2,scale=320:-1,tile=5x4:padding=4", "-frames:v", "1", str(work / f"sheet-{name}.png")], check=True)

    # Matte check: the matte drawn red over the end frame.
    end = cv2.cvtColor(cv2.imread(str(frames_dir / f"{n - 1:04d}.png")), cv2.COLOR_BGR2RGB).astype(np.float32)
    m = ms[n - 1][..., None]
    Image.fromarray(np.clip(end * (1 - 0.5 * m) + np.array([255, 0, 0.0]) * 0.5 * m, 0, 255).astype(np.uint8)).save(work / "matte-check.png")
    (work / "report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    sys.exit(main())

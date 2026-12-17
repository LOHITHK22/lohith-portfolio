"""Intro film quality lab. Runs in CI only (.github/workflows/intro-lab.yml); never on a laptop.

For one design (the current approved film, Design A "silver studio" or Design B "champagne studio") it:

1. composites every frame losslessly from the source footage and the existing per-frame mattes, at the
   native 1920x1080 (desktop) and a native 608x1080 crop (mobile). The subject's pixels come from the source;
   Designs A/B change only the environment behind him, add a thin rim light at his silhouette edge and apply
   one mild global colour grade (the change to face pixels is measured and reported, never hidden);
2. encodes an H.264 CRF ladder (17 / 19 / baseline) and a VP9 ladder from those lossless frames, so every
   candidate is exactly one generation away from the source (no re-encoding of encodes);
3. measures each encode against the lossless frames: VMAF (when the ffmpeg build has libvmaf), SSIM, PSNR,
   per-region SSIM and detail retained (face, hair, sunglasses, suit, hand, silhouette edge), size, startup
   bytes and single-thread decode speed;
4. for the current design also measures where softness comes from (source, masking, scaling, compression,
   browser scaling) and the matte's temporal stability under the current and a wider temporal filter.

Nothing here writes to public/: the shipped film changes only when the owner picks a design.
"""
import argparse, importlib.util, json, os, re, shutil, subprocess, sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("build_intro", ROOT / "scripts/assets/build-intro.py")
bi = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bi)

W, H = 1920, 1080
STAMPS = [0.5, 1.5, 3.2, 4.5, 9.5]  # walking, walking, sunglasses touch, hand lowered, settled
SUNGLASSES = 3.0  # measured from the footage (build-intro.py TIMELINE["kovuri"])

DESIGNS = {
    "a": {
        "title": "Design A: luxury monochrome studio, silver light",
        "base": (12, 13, 15), "floor": (20, 21, 24), "key": (205, 210, 218), "key_gain": 0.11,
        "rim": (226, 230, 236), "rim_gain": 0.15, "haze": 6.0, "glow": (200, 206, 214),
        "letters": [(0, (247, 247, 245)), (0.40, (214, 215, 216)), (0.50, (172, 174, 178)), (0.60, (230, 230, 228)), (1, (148, 150, 154))],
        "contrast": 0.12, "shadow_tint": (0.985, 1.0, 1.03), "highlight_tint": (1.0, 1.0, 1.01),
    },
    "b": {
        "title": "Design B: dark cinematic studio, champagne-gold light",
        "base": (13, 11, 10), "floor": (22, 19, 17), "key": (228, 206, 166), "key_gain": 0.11,
        "rim": (240, 222, 186), "rim_gain": 0.15, "haze": 6.0, "glow": (226, 204, 160),
        "letters": [(0, (249, 242, 226)), (0.40, (220, 204, 172)), (0.50, (178, 158, 124)), (0.60, (238, 226, 198)), (1, (150, 130, 98))],
        "contrast": 0.12, "shadow_tint": (1.0, 0.99, 0.975), "highlight_tint": (1.025, 1.008, 0.97),
    },
}

# Encode ladders. "baseline" repeats the settings the shipped film uses, at native resolution.
LADDER = {
    "desktop": [("h264-crf17", "h264", 17), ("h264-crf19", "h264", 19), ("h264-crf23-baseline", "h264", 23),
                ("vp9-crf24", "vp9", 24), ("vp9-crf28", "vp9", 28), ("vp9-crf33-baseline", "vp9", 33)],
    "mobile": [("h264-crf17", "h264", 17), ("h264-crf19", "h264", 19), ("h264-crf24-baseline", "h264", 24),
               ("vp9-crf26", "vp9", 26), ("vp9-crf30", "vp9", 30), ("vp9-crf34-baseline", "vp9", 34)],
}
# The candidates the comparison recordings use.
CANDIDATE = {"desktop": ("h264-crf19", "vp9-crf28"), "mobile": ("h264-crf19", "vp9-crf30")}
SHIPPED = {"desktop": ("public/video/intro-desktop.mp4", "public/video/intro-desktop.webm"),
           "mobile": ("public/video/intro-mobile.mp4", "public/video/intro-mobile.webm")}


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, text=True, **kw)


# ---------------------------------------------------------------- mattes

def load_mattes(dirpath: Path, n: int):
    """Raw mattes as uint8, cropped to the model's box (they are zero outside it) to keep memory small."""
    x0, y0, x1, y1 = bi.MATTE_BOX
    out = np.zeros((n, y1 - y0, x1 - x0), np.uint8)
    for i in range(n):
        out[i] = np.asarray(Image.open(dirpath / f"{i:04d}.png"))[y0:y1, x0:x1]
    return out


def filtered(raw, i, k):
    idx = [min(max(j, 0), len(raw) - 1) for j in range(i - k, i + k + 1)]
    return np.median(raw[idx], axis=0).astype(np.float32) / 255


def full(box_matte):
    x0, y0, x1, y1 = bi.MATTE_BOX
    m = np.zeros((H, W), np.float32)
    m[y0:y1, x0:x1] = box_matte
    return m


def stability(raw, k):
    """Temporal instability = mean |m[t+1] - 2 m[t] + m[t-1]| on the soft edge band: steady motion gives ~0,
    flicker does not. Fidelity cost = mean |filtered - raw| on the same band (lag / lost detail)."""
    n = len(raw)
    win = [filtered(raw, i, k)[::2, ::2] if k else raw[i, ::2, ::2].astype(np.float32) / 255 for i in range(3)]
    inst, cost = [], []
    for i in range(1, n - 1):
        a, b, c = win
        band = ((a > 0.02) & (a < 0.98)) | ((b > 0.02) & (b < 0.98)) | ((c > 0.02) & (c < 0.98))
        if band.any():
            inst.append(float(np.abs(c - 2 * b + a)[band].mean()))
            cost.append(float(np.abs(b - raw[i, ::2, ::2].astype(np.float32) / 255)[band].mean()))
        if i + 2 < n:
            win = [b, c, filtered(raw, i + 2, k)[::2, ::2] if k else raw[i + 2, ::2, ::2].astype(np.float32) / 255]
    return {"instability": round(float(np.mean(inst)), 5), "fidelity_cost": round(float(np.mean(cost)), 5)}


# ---------------------------------------------------------------- studio designs

def smooth_noise(seed, shape=(68, 120)):
    r = np.random.default_rng(seed).random(shape).astype(np.float32)
    return cv2.GaussianBlur(r, (0, 0), 3)


class Studio:
    """The environment for Designs A/B on the full 1920x1080 canvas; variants crop from it."""

    def __init__(self, d):
        self.d = d
        y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
        x = np.linspace(0, 1, W, dtype=np.float32)[None, :]
        base, floor = np.array(d["base"], np.float32), np.array(d["floor"], np.float32)
        # Seamless cyclorama: no horizon line (his feet are never pinned to a fake floor edge).
        g = np.clip((y - 0.35) / 0.65, 0, 1) ** 1.5
        self.static = (base * (1 - g[..., None]) + floor * g[..., None]) * np.ones((1, W, 1), np.float32)
        top = np.clip(1 - ((x - 0.22) ** 2 / 0.20 + y ** 2 / 0.45), 0, 1)  # soft directional top light
        self.static += (top ** 2)[..., None] * np.array(d["key"], np.float32) * 0.035
        vig = np.clip(1 - 0.55 * ((x - 0.5) ** 2 * 1.4 + (y - 0.45) ** 2 * 1.1), 0.55, 1)
        self.static *= vig[..., None]
        self.xs, self.ys = np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)
        self.haze = [smooth_noise(1), smooth_noise(2)]
        self.key = np.array(d["key"], np.float32)

    def env(self, t):
        d = self.d
        cx = W * (0.5 + 0.03 * np.sin(2 * np.pi * t / 10.0))  # delicate drift of the key pool
        accent = 1 + 0.35 * np.exp(-(((t - (SUNGLASSES + 0.3)) / 0.45) ** 2))  # swells as he touches the sunglasses
        pool = np.exp(-(((self.ys - H * 0.42) / (H * 0.42)) ** 2))[:, None] * np.exp(-(((self.xs - cx) / (W * 0.30)) ** 2))[None, :]
        e = self.static + pool[..., None] * self.key * d["key_gain"] * accent
        haze = 0
        for k, (nz, speed) in enumerate(zip(self.haze, (0.6, -0.4))):
            M = np.float32([[1, 0, speed * t], [0, 1, 0.15 * t * (k + 1)]])
            haze = haze + cv2.resize(cv2.warpAffine(nz, M, nz.shape[::-1], borderMode=cv2.BORDER_REFLECT), (W, H), interpolation=cv2.INTER_CUBIC)
        haze = haze / 2 * np.clip(1.2 - self.ys / H, 0, 1)[:, None]  # thinner near the floor
        return e + haze[..., None] * (self.key / 255) * d["haze"]


def letters(d, cw, width, top):
    """Ivory metallic LOHITH: banded vertical gradient plus a thin bevel highlight on the upper edges."""
    rgb0, a, glow, (ty0, ty1) = bi.wordmark(cw, H, width, top)
    ys = np.arange(H, dtype=np.float32)
    g = np.clip((ys - ty0) / max(ty1 - ty0, 1), 0, 1)
    stops_t = [s for s, _ in d["letters"]]
    col = np.stack([np.interp(g, stops_t, [c[ch] for _, c in d["letters"]]) for ch in range(3)], -1).astype(np.float32)
    bevel = np.clip(a - np.roll(a, 3, 0), 0, 1)
    rgb = col[:, None, :] + bevel[..., None] * 38
    return rgb, a, glow, (ty0, ty1)


def grade_luts(d):
    v = np.arange(256, dtype=np.float64) / 255
    c = v - d["contrast"] * np.sin(2 * np.pi * v) / (2 * np.pi)  # gentle S-curve
    ws, wh = (1 - v) ** 2, v ** 2
    return [np.clip(255 * c * (1 + (d["shadow_tint"][ch] - 1) * ws + (d["highlight_tint"][ch] - 1) * wh), 0, 255).astype(np.uint8) for ch in range(3)]


def ground(env, f, m, bgl):
    """Contact shadow and a faint floor reflection from his own pixels, placed at his feet."""
    rows = (m > 0.5).sum(1)
    ys = np.nonzero(rows > 3)[0]
    if not len(ys):
        return
    top_y, foot_y = int(ys.min()), int(ys.max())
    xs = np.nonzero((m[max(foot_y - 20, 0):foot_y + 1] > 0.5).any(0))[0]
    fx, half = float(xs.mean()), max(float(xs.max() - xs.min()) / 2, 40)
    rx, ry = half * 1.5, half * 1.5 * 0.14
    y0, y1 = max(int(foot_y - 3 * ry), 0), min(int(foot_y + 3 * ry), H)
    x0, x1 = max(int(fx - 3 * rx), 0), min(int(fx + 3 * rx), env.shape[1])
    if y1 > y0 and x1 > x0:
        Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        sh = np.exp(-((X - fx) / rx) ** 2 - ((Y - foot_y - ry * 0.3) / ry) ** 2)
        env[y0:y1, x0:x1] *= (1 - 0.5 * sh)[..., None]
    r = min(int(0.25 * (foot_y - top_y)), H - 1 - foot_y)
    if r > 4:
        seg = np.clip(f[foot_y - r:foot_y] - bgl, 0, None) * m[foot_y - r:foot_y, :, None]
        fade = np.linspace(0.14, 0, r, dtype=np.float32)[:, None, None]
        env[foot_y:foot_y + r] += cv2.GaussianBlur(seg[::-1] * fade, (0, 0), 2)


def rim_light(m, d=5):
    shifted = np.zeros_like(m)
    shifted[d:, d:] = m[:-d, :-d]  # light from the upper left: lit edges have background up-left of them
    return cv2.GaussianBlur(np.clip(m - shifted, 0, 1) * m, (0, 0), 1.5)


# ---------------------------------------------------------------- metrics

def gray(a):
    return cv2.cvtColor(a, cv2.COLOR_RGB2GRAY).astype(np.float64)


def ssim(a, b):
    C1, C2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    bl = lambda z: cv2.GaussianBlur(z, (11, 11), 1.5)
    m1, m2 = bl(a), bl(b)
    s1, s2, s12 = bl(a * a) - m1 * m1, bl(b * b) - m2 * m2, bl(a * b) - m1 * m2
    return float((((2 * m1 * m2 + C1) * (2 * s12 + C2)) / ((m1 * m1 + m2 * m2 + C1) * (s1 + s2 + C2))).mean())


def detail(a):
    return float(cv2.Laplacian(a, cv2.CV_64F).var())


def regions(m, t):
    """Boxes (y0, y1, x0, x1) from the subject's matte. Approximate by design; the crop sheets show them."""
    rows = (m > 0.5).sum(1)
    ys = np.nonzero(rows > 3)[0]
    if not len(ys):
        return {}
    y0, y1 = int(ys.min()), int(ys.max())
    h = y1 - y0
    head = m[y0:y0 + int(0.14 * h)] > 0.5
    hx = np.nonzero(head.any(0))[0]
    cx, hw = int(hx.mean()), max(int((hx.max() - hx.min()) * 0.55), 24)
    clamp = lambda a, b, c, d: (max(a, 0), min(b, m.shape[0]), max(c, 0), min(d, m.shape[1]))
    out = {
        "hair": clamp(y0, y0 + int(0.055 * h), cx - hw, cx + hw),
        "face": clamp(y0 + int(0.03 * h), y0 + int(0.14 * h), cx - hw, cx + hw),
        "sunglasses": clamp(y0 + int(0.055 * h), y0 + int(0.09 * h), cx - hw, cx + hw),
        "suit": clamp(y0 + int(0.24 * h), y0 + int(0.45 * h), cx - 2 * hw, cx + 2 * hw),
    }
    if 2.9 <= t <= 4.6:
        out["hand"] = clamp(y0, y0 + int(0.30 * h), cx - 2 * hw, cx + 2 * hw)
    return out


def decode_frames(path, idxs, size):
    cap, want, got, i = cv2.VideoCapture(str(path)), set(idxs), {}, 0
    while want - got.keys():
        ok, fr = cap.read()
        if not ok:
            break
        if i in want:
            fr = cv2.cvtColor(fr, cv2.COLOR_BGR2RGB)
            if (fr.shape[1], fr.shape[0]) != size:  # the shipped desktop film is 1600x900: scale as a browser would
                fr = cv2.resize(fr, size, interpolation=cv2.INTER_CUBIC)
            got[i] = fr
        i += 1
    return got


def ffmetrics(path, ref_dir, fps, size):
    w, h = size
    vm = os.environ.get("FFMPEG_VMAF")
    ff = vm or "ffmpeg"
    res = {}
    k = 3 if vm else 2
    log = Path(path).with_suffix(".vmaf.json")
    graph = (f"[0:v]scale={w}:{h}:flags=bicubic,format=yuv420p,setpts=PTS-STARTPTS,split={k}[d2][d3]{'[d1]' if vm else ''};"
             f"[1:v]format=yuv420p,setpts=PTS-STARTPTS,split={k}[r2][r3]{'[r1]' if vm else ''};[d2][r2]ssim[o2];[d3][r3]psnr[o3]")
    maps = ["-map", "[o2]", "-f", "null", "-", "-map", "[o3]", "-f", "null", "-"]
    if vm:
        graph += f";[d1][r1]libvmaf=n_threads=4:n_subsample=2:log_fmt=json:log_path={log}[o1]"
        maps += ["-map", "[o1]", "-f", "null", "-"]
    p = subprocess.run([ff, "-hide_banner", "-i", str(path), "-framerate", str(fps), "-i", str(ref_dir / "%04d.png"), "-lavfi", graph] + maps,
                       capture_output=True, text=True)
    if (s := re.search(r"SSIM .*All:([\d.]+)", p.stderr)):
        res["ssim"] = round(float(s.group(1)), 4)
    if (s := re.search(r"PSNR .*average:([\d.]+|inf)", p.stderr)):
        res["psnr_db"] = round(float(s.group(1)), 2) if s.group(1) != "inf" else 99.0
    if vm and log.exists():
        res["vmaf"] = round(json.loads(log.read_text())["pooled_metrics"]["vmaf"]["mean"], 2)
        log.unlink()
    if p.returncode:
        res["error"] = p.stderr[-400:]
    return res


def decode_speed(path, n):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-benchmark", "-threads", "1", "-i", str(path), "-f", "null", "-"], capture_output=True, text=True)
    s = re.search(r"utime=([\d.]+)s", p.stderr)
    return round(n / float(s.group(1)), 1) if s and float(s.group(1)) > 0 else None


def startup_bytes(path):
    """Bytes a browser must fetch before the first frame can be decoded (container header + first packet)."""
    p = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pos,size", "-read_intervals", "%+#1", "-of", "json", str(path)])
    pk = json.loads(p.stdout)["packets"][0]
    return int(pk["pos"]) + int(pk["size"])


def encode(frames_dir, out, codec, crf, fps):
    common = ["ffmpeg", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", str(frames_dir / "%04d.png"), "-an", "-vf", "format=yuv420p"]
    if codec == "h264":
        run(common + ["-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-profile:v", "high", "-g", "60", "-movflags", "+faststart", str(out)])
    else:
        run(common + ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", str(crf), "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-g", "60", str(out)])


def crop_sheet(path, t, entries, regs):
    """Rows: regions; columns: source / lossless / encodes. Each crop scaled x2 with nearest-neighbour so
    compression detail stays visible."""
    rows = []
    for name, (y0, y1, x0, x1) in regs.items():
        cells = []
        for label, img in entries:
            c = img[y0:y1, x0:x1]
            s = 200 / max(c.shape[0], 1)
            c = cv2.resize(c, (max(int(c.shape[1] * s), 1), 200), interpolation=cv2.INTER_NEAREST if s >= 1 else cv2.INTER_AREA)
            c = np.ascontiguousarray(c)
            cv2.putText(c, label, (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 0), 1, cv2.LINE_AA)
            cells.append(c)
        hmax = max(x.shape[1] for x in cells)
        cells = [np.pad(x, ((0, 0), (0, hmax - x.shape[1]), (0, 0))) for x in cells]
        row = np.hstack([np.pad(x, ((2, 2), (2, 2), (0, 0))) for x in cells])
        cv2.putText(row, f"{name} @ {t}s", (6, 196), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
        rows.append(row)
    if rows:
        wmax = max(r.shape[1] for r in rows)
        Image.fromarray(np.vstack([np.pad(r, ((0, 0), (0, wmax - r.shape[1]), (0, 0))) for r in rows])).save(path)


# ---------------------------------------------------------------- main lab

def lab(design, mattes_dir, out):
    work = ROOT / "build/lab-work"
    src_dir = work / "src"
    src_dir.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(bi.SRC))
    fps_exact = cap.get(cv2.CAP_PROP_FPS)
    fps, n = round(fps_exact), 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        cv2.imwrite(str(src_dir / f"{n:04d}.png"), f, [cv2.IMWRITE_PNG_COMPRESSION, 1])
        n += 1
    raw = load_mattes(mattes_dir, n)
    report = {"design": design, "title": DESIGNS[design]["title"] if design in DESIGNS else "Current approved film",
              "frames": n, "fps": fps_exact, "encodes": {}}

    # Matte temporal stability: current filter (median of 3) vs a wider median of 5.
    st = {"none": stability(raw, 0), "median3": stability(raw, 1)} if design == "current" else {}
    if design == "current":
        st["median5"] = stability(raw, 2)
    report["matte_stability"] = st
    k = 1  # median of 3, as shipped; see the report for whether a wider filter is warranted
    if design != "current":
        st5, st3 = stability(raw, 2), stability(raw, 1)
        report["matte_stability"] = {"median3": st3, "median5": st5}
        if st5["instability"] <= 0.8 * st3["instability"] and st5["fidelity_cost"] <= 1.5 * st3["fidelity_cost"]:
            k = 2
    report["matte_filter"] = "median5" if k == 2 else "median3"

    cxs = [float((raw[i].sum(0) * np.arange(raw.shape[2])).sum() / max(raw[i].sum(), 1)) + bi.MATTE_BOX[0] for i in range(n)]
    cx = int(np.median(cxs))
    variants = {"desktop": (0, W, 1180, 150), "mobile": (min(max(cx - 304, 0), W - 608), 608, 500, 150)}
    d = DESIGNS.get(design)
    studio = Studio(d) if d else None
    layers = {v: (letters(d, cw, ww, wt) if d else bi.wordmark(cw, H, ww, wt)) for v, (x0, cw, ww, wt) in variants.items()}
    luts = grade_luts(d) if d else None
    rimc = np.array(d["rim"], np.float32) * d["rim_gain"] if d else None
    glowc = np.array(d["glow"], np.float32) if d else None
    face_change = []
    for v in variants:
        (work / v).mkdir(parents=True, exist_ok=True)

    for i in range(n):
        t = i / fps
        f8 = cv2.cvtColor(cv2.imread(str(src_dir / f"{i:04d}.png")), cv2.COLOR_BGR2RGB)
        m = full(filtered(raw, i, k))
        if d:
            f = f8.astype(np.float32)
            s = (slice(None, None, 8), slice(None, None, 8))
            bgmask = m[s] < 0.01
            bgl = np.median(f[s][bgmask], axis=0) if bgmask.any() else np.zeros(3, np.float32)
            env = studio.env(t)
            rim = rim_light(m)[..., None] * rimc
        for v, (x0, cw, ww, wt) in variants.items():
            mv = m[:, x0:x0 + cw]
            if not d:
                comp = np.ascontiguousarray(bi.compose(f8[:, x0:x0 + cw], mv, layers[v], t))
            else:
                rgb, a, glow, (ty0, ty1) = layers[v]
                e = env[:, x0:x0 + cw].copy()
                kk = bi.ease((t - bi.TIMELINE["word_in"]) / (bi.TIMELINE["word_full"] - bi.TIMELINE["word_in"]))
                if kk > 0:
                    dy = int(round((1 - kk) * H * 0.02))
                    a_, g_ = (np.roll(a, dy, 0), np.roll(glow, dy, 0)) if dy else (a, glow)
                    sw = (t - (SUNGLASSES - 0.05)) / 0.8  # specular pass across the letters on the sunglasses touch
                    lit = rgb
                    if 0 <= sw <= 1:
                        cxs_ = -0.2 * cw + sw * 1.4 * cw
                        xx = np.arange(cw)[None, :] + (np.arange(H)[:, None] - ty0) * 0.35
                        lit = np.clip(rgb * (1 + 0.30 * np.exp(-(((xx - cxs_) / (cw * 0.06)) ** 2))[..., None]), 0, 255)
                    e += glowc * (g_ * 0.06 * kk)[..., None]
                    al = (a_ * kk)[..., None]
                    e = e * (1 - al) + lit * al
                fv = f[:, x0:x0 + cw]
                ground(e, fv, mv, bgl)
                o = fv + (e - bgl) * (1 - mv[..., None]) + rim[:, x0:x0 + cw]
                comp = np.clip(o, 0, 255).astype(np.uint8)
                comp = np.dstack([cv2.LUT(np.ascontiguousarray(comp[..., ch]), luts[ch]) for ch in range(3)])
            Image.fromarray(comp).save(work / v / f"{i:04d}.png", compress_level=1)
            if v == "desktop" and t in [round(s_ * fps) / fps for s_ in STAMPS]:
                r = regions(mv, t).get("face")
                if r:
                    y0, y1, a0, a1 = r
                    inside = mv[y0:y1, a0:a1] > 0.98
                    diff = np.abs(comp[y0:y1, a0:a1].astype(np.float32) - f8[y0:y1, x0 + a0:x0 + a1].astype(np.float32))
                    face_change.append(float(diff[inside].mean()) if inside.any() else 0.0)
    report["face_pixels_mean_abs_change_0_255"] = round(float(np.mean(face_change)), 2) if face_change else None
    report["mobile_crop_x0"] = variants["mobile"][0]

    idxs = [round(s_ * fps) for s_ in STAMPS]
    for v, (x0, cw, _, _) in variants.items():
        vdir, odir = work / v, out / v
        odir.mkdir(parents=True, exist_ok=True)
        size = (cw, H)
        refs = {i: np.asarray(Image.open(vdir / f"{i:04d}.png").convert("RGB")) for i in idxs}
        srcs = {i: cv2.cvtColor(cv2.imread(str(src_dir / f"{i:04d}.png")), cv2.COLOR_BGR2RGB)[:, x0:x0 + cw] for i in idxs}
        mts = {i: full(filtered(raw, i, k))[:, x0:x0 + cw] for i in idxs}
        files = []
        for name, codec, crf in LADDER[v]:
            p = odir / f"{name}.{'mp4' if codec == 'h264' else 'webm'}"
            encode(vdir, p, codec, crf, fps)
            files.append((name, p))
        if design == "current":
            for p in SHIPPED[v]:
                q = odir / f"shipped{Path(p).suffix}"
                shutil.copy(ROOT / p, q)
                files.append((f"shipped-{Path(p).suffix[1:]}", q))
        enc_report = {}
        decoded = {}
        for name, p in files:
            r = {"bytes": p.stat().st_size, "kbps": round(p.stat().st_size * 8 / (n / fps) / 1000)}
            r.update(ffmetrics(p, vdir, fps, size))
            r["startup_bytes"] = startup_bytes(p)
            r["decode_fps_1_thread"] = decode_speed(p, n)
            fr = decode_frames(p, idxs, size)
            decoded[name] = fr
            reg = {}
            for i in idxs:
                if i not in fr:
                    continue
                for rn, (y0, y1, a0, a1) in regions(mts[i], i / fps).items():
                    a_, b_ = gray(fr[i][y0:y1, a0:a1]), gray(refs[i][y0:y1, a0:a1])
                    reg.setdefault(rn, {"ssim": [], "detail_retained": []})
                    reg[rn]["ssim"].append(ssim(a_, b_))
                    reg[rn]["detail_retained"].append(detail(a_) / max(detail(b_), 1e-6))
                band = cv2.dilate(((mts[i] > 0.05) & (mts[i] < 0.95)).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
                if band.any():
                    reg.setdefault("edge", {"mean_abs_error": []})["mean_abs_error"].append(
                        float(np.abs(fr[i].astype(np.float32) - refs[i].astype(np.float32))[band].mean()))
            r["regions"] = {rn: {kk_: round(float(np.mean(vv)), 4) for kk_, vv in m_.items()} for rn, m_ in reg.items()}
            enc_report[name] = r
        report["encodes"][v] = enc_report
        os.makedirs(out / "crops", exist_ok=True)
        for t in (3.2, 4.5):
            i = round(t * fps)
            entries = [("source", srcs[i]), ("lossless", refs[i])]
            for name in [x for x in ("shipped-mp4", "h264-crf23-baseline", "h264-crf24-baseline", "h264-crf19", "h264-crf17",
                                     "vp9-crf28", "vp9-crf30") if x in decoded]:
                if i in decoded[name]:
                    entries.append((name, decoded[name][i]))
            crop_sheet(out / "crops" / f"{v}-{t}s.png", t, entries, regions(mts[i], t))
        # Posters with the production file names, from the lossless frames.
        pdir = out / "posters"
        pdir.mkdir(exist_ok=True)
        for label, i in (("first", 0), ("end", n - 1)):
            Image.open(vdir / f"{i:04d}.png").save(pdir / f"intro-{v}-{label}.webp", quality=72, method=6)
        if v == "desktop":
            Image.open(vdir / f"{n - 1:04d}.png").resize((960, 540), Image.LANCZOS).save(pdir / "intro-desktop-end-960.webp", quality=72, method=6)
        run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", str(vdir / "%04d.png"), "-vf",
             "fps=2,scale=320:-1,tile=5x4:padding=4", "-frames:v", "1", str(out / f"sheet-{v}.png")])

    if design == "current":
        report["softness"] = softness(src_dir, work / "desktop", raw, n, fps, report)
    (out / "metrics.json").write_text(json.dumps(report, indent=2))
    print(json.dumps({kk_: vv for kk_, vv in report.items() if kk_ != "encodes"}, indent=2))


def softness(src_dir, comp_dir, raw, n, fps, report):
    """Where does softness come from? Each stage measured on the same frames and face boxes."""
    p = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,profile,width,height,r_frame_rate,bit_rate,pix_fmt",
             "-of", "json", str(bi.SRC)])
    s = json.loads(p.stdout)["streams"][0]
    br = int(s.get("bit_rate") or 0)
    out = {"source": {**s, "bits_per_pixel": round(br / (W * H * fps), 4) if br else None}}
    down_up, faces, mask_ssim = [], [], []
    for t in STAMPS:
        i = round(t * fps)
        src = cv2.cvtColor(cv2.imread(str(src_dir / f"{i:04d}.png")), cv2.COLOR_BGR2RGB)
        comp = np.asarray(Image.open(comp_dir / f"{i:04d}.png").convert("RGB"))
        m = full(filtered(raw, i, 1))
        r = regions(m, t).get("face")
        if not r:
            continue
        y0, y1, x0, x1 = r
        g = gray(src[y0:y1, x0:x1])
        du = cv2.resize(cv2.resize(g, (g.shape[1] // 2, g.shape[0] // 2), interpolation=cv2.INTER_AREA), g.shape[::-1], interpolation=cv2.INTER_CUBIC)
        mse = float(np.mean((g - du) ** 2))
        down_up.append(10 * np.log10(255 ** 2 / max(mse, 1e-9)))
        faces.append(detail(g))
        inside = m[y0:y1, x0:x1] > 0.98
        mask_ssim.append(float(np.abs(comp[y0:y1, x0:x1].astype(np.float32) - src[y0:y1, x0:x1].astype(np.float32))[inside].mean()) if inside.any() else 0)
    out["source_face_half_res_roundtrip_psnr_db"] = round(float(np.mean(down_up)), 2)
    out["source_face_detail_laplacian_var"] = round(float(np.mean(faces)), 1)
    out["masking_face_mean_abs_change_0_255"] = round(float(np.mean(mask_ssim)), 3)
    enc = report["encodes"].get("desktop", {})
    out["scaling"] = {k: enc.get(k, {}).get("vmaf") for k in ("shipped-mp4", "h264-crf23-baseline")}
    # object-fit: cover: the film is scaled by max(viewport / encoded) times the device pixel ratio. > 1 = upscaled.
    cover = lambda w, h, dpr, ew, eh: round(max(w / ew, h / eh) * dpr, 2)
    out["browser_scale_factor"] = {
        **{f"desktop {w}x{h}@{dpr}x": {"shipped_1600x900": cover(w, h, dpr, 1600, 900), "native_1920x1080": cover(w, h, dpr, 1920, 1080)}
           for (w, h, dpr) in [(1280, 720, 1), (1440, 900, 1), (1920, 1080, 1), (2560, 1440, 1), (1440, 900, 2)]},
        **{f"phone {w}x{h}@{dpr}x": {"608x1080": cover(w, h, dpr, 608, 1080)} for (w, h, dpr) in [(390, 844, 3), (430, 932, 3)]},
    }
    return out


# ---------------------------------------------------------------- summary (compare job)

def summarize(lab_dir, browser_json):
    L = []
    reps = {}
    for p in sorted(lab_dir.glob("*/metrics.json")):
        r = json.loads(p.read_text())
        reps[r["design"]] = r
    br = json.loads(browser_json.read_text()) if browser_json and browser_json.exists() else {}
    cur = reps.get("current", {})
    if "softness" in cur:
        s = cur["softness"]
        L += ["### Where the softness comes from (current film)", "",
              f"- Source: {s['source'].get('codec_name')} {s['source'].get('profile')}, {s['source'].get('width')}x{s['source'].get('height')}, "
              f"{s['source'].get('r_frame_rate')}, {int(s['source'].get('bit_rate') or 0) // 1000} kbit/s = **{s['source'].get('bits_per_pixel')} bits/pixel**",
              f"- Face detail above half resolution: half-res round-trip PSNR **{s['source_face_half_res_roundtrip_psnr_db']} dB** (higher = less fine detail in the source)",
              f"- Masking: mean change of face pixels inside the matte, current film: **{s['masking_face_mean_abs_change_0_255']} / 255**",
              f"- Scaling: VMAF of shipped 1600x900 (scaled to 1920) **{s['scaling'].get('shipped-mp4')}** vs the same CRF at native 1920x1080 **{s['scaling'].get('h264-crf23-baseline')}**",
              f"- Browser scale factor (displayed device px / encoded px): {s['browser_scale_factor']}", ""]
        L += ["### Matte temporal stability (lower instability = less edge flicker)", "", f"```json\n{json.dumps(cur.get('matte_stability'), indent=1)}\n```", ""]
    for v in ("desktop", "mobile"):
        L += [f"### {v.capitalize()} encodes", "", "| Design | Encode | KB | kbit/s | VMAF | SSIM | PSNR | face SSIM | face detail | hair SSIM | glasses SSIM | suit SSIM | hand SSIM | edge err | startup KB | decode fps (1 thread) | first frame slow 4G (ms) | dropped |",
              "|" + "---|" * 18]
        for dname, r in reps.items():
            for name, e in r.get("encodes", {}).get(v, {}).items():
                rg = e.get("regions", {})
                g = lambda rn, k="ssim": rg.get(rn, {}).get(k, "")
                b = br.get(f"{dname}/{v}/{name}", {})
                L.append(f"| {dname} | {name} | {e['bytes'] // 1000} | {e['kbps']} | {e.get('vmaf', '')} | {e.get('ssim', '')} | {e.get('psnr_db', '')} | "
                         f"{g('face')} | {g('face', 'detail_retained')} | {g('hair')} | {g('sunglasses')} | {g('suit')} | {g('hand')} | {g('edge', 'mean_abs_error')} | "
                         f"{e.get('startup_bytes', 0) // 1000} | {e.get('decode_fps_1_thread', '')} | {b.get('firstFrameMs', '')} | {b.get('dropped', '')} |")
        L.append("")
    for dname, r in reps.items():
        L.append(f"- **{r.get('title')}**: matte filter {r.get('matte_filter')}; face pixels mean change {r.get('face_pixels_mean_abs_change_0_255')} / 255 (colour grade only)")
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--design", choices=["current", "a", "b"])
    ap.add_argument("--mattes", default="build/matte-cache")
    ap.add_argument("--out", default="build/lab")
    ap.add_argument("--summarize", help="lab directory holding <design>/metrics.json")
    ap.add_argument("--browser", help="browser metrics JSON for --summarize")
    a = ap.parse_args()
    if a.summarize:
        print(summarize(Path(a.summarize), Path(a.browser) if a.browser else None))
        return
    lab(a.design, ROOT / a.mattes, ROOT / a.out)


if __name__ == "__main__":
    sys.exit(main())

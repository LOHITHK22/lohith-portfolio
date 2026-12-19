"""Phase 4.7 intro film: Design A (silver studio), refined. Runs in CI only (.github/workflows/intro-v3.yml).

  enhance  conservative, non-generative clean-ups of the footage (deblocking, mild temporal denoise, local
           contrast, a little detail) and matte refinement, each measured against the untouched source:
           identity (SSIM), blockiness, frame-to-frame flicker, new extremes (halos) and detail. Crops for review.
  render   one cut (a 4.5 s, b ~5.6 s, c the full 10.07 s) at one rendition: lossless master, then AV1 / HEVC /
           H.264 encodes, first and last frames, and the cut's timeline (beats on the film's own clock).
  pack     copies the shipping cut's encodes and stills into public/ and writes components/cinematic/introFilm.json.

The cuts keep natural walking speed: nothing is sped up. Stationary footage is removed by one cut, at the
pair of frames (end of the hand-lowering, start of the final stance) where his pose matches best, joined by
an 8-frame dissolve of the subject layer. His pixels always come from the footage: the subject is upscaled
(spline) at 1440p/2160p and shown at 1.15x in the portrait composition; only the studio and LOHITH are native.
"""
import argparse, importlib.util, json, shutil, subprocess, time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("intro_4k", ROOT / "scripts/assets/intro_4k.py")
i4 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(i4)
il, bi = i4.il, i4.bi
SRC, FPS, N = bi.SRC, 30, 302
CONTACT = 90  # frame where his hand reaches the sunglasses (3.0 s, build-intro.py TIMELINE["kovuri"])
DISSOLVE = 8

# start frame; window for the cut-out frame (end of the hand-lowering) and the cut-in frame (final stance);
# allowed total length in frames. "c" is the untouched full take.
CUTS = {
    "a": {"start": 36, "out": (126, 141), "in": (250, 276), "length": (129, 141), "word": (0.10, 1.00)},
    "b": {"start": 15, "out": (129, 147), "in": (246, 272), "length": (160, 176), "word": (0.20, 1.30)},
    "c": {"start": 0, "word": (0.35, 1.65)},
}
# name: (canvas, subject scale over the 1080p source, layout)
RENDITIONS = {"2160": ((3840, 2160), 2.0, "desktop"), "1440": ((2560, 1440), 4 / 3, "desktop"),
              "1080": ((1920, 1080), 1.0, "desktop"), "portrait": ((1080, 1920), 1.15, "portrait")}
# Shipping encodes per rendition; "lite" ones are for slow connections only, "premium" for review downloads.
ENCODES = {
    "2160": [("av1", 30), ("hevc", 22), ("h264", 16, "premium")],
    "1440": [("av1", 30), ("hevc", 22)],
    "1080": [("av1", 30), ("hevc", 22), ("h264", 20), ("av1", 38, "lite"), ("hevc", 26, "lite"), ("h264", 24, "lite")],
    "portrait": [("av1", 30), ("hevc", 22), ("h264", 20), ("av1", 38, "lite"), ("hevc", 26, "lite"), ("h264", 24, "lite"), ("h264", 16, "premium")],
}

# Clean-ups tried on the footage. vf: an ffmpeg filter run while decoding; post: a numpy step after it.
METHODS = {
    "none": ("", None),
    "deblock": ("deblock=filter=weak:block=8", None),
    "denoise": ("hqdn3d=1.5:1.2:4:3", None),
    "deblock+denoise": ("deblock=filter=weak:block=8,hqdn3d=1.5:1.2:4:3", None),
    "local-contrast": ("", "clahe"),
    "detail": ("", "unsharp"),
    "clean+contrast": ("deblock=filter=weak:block=8,hqdn3d=1.5:1.2:4:3", "clahe"),
}


def decode(vf=""):
    """All source frames at 1080p (BT.709 limited range, as a browser decodes them), after an optional filter."""
    chain = (vf + "," if vf else "") + "scale=in_color_matrix=bt709:in_range=tv,format=rgb24"
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(SRC), "-vf", chain, "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    out, n = [], 1920 * 1080 * 3
    while (buf := p.stdout.read(n)) and len(buf) == n:
        out.append(np.frombuffer(buf, np.uint8).reshape(1080, 1920, 3))
    p.wait()
    return out


def post(frames, kind):
    if kind is None:
        return frames
    res = []
    clahe = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(16, 9))
    for f in frames:
        lab = cv2.cvtColor(f, cv2.COLOR_RGB2LAB)
        L = lab[..., 0].astype(np.float32)
        if kind == "clahe":
            L2 = L + 0.5 * (clahe.apply(lab[..., 0]).astype(np.float32) - L)  # half strength
        else:
            hi = L - cv2.GaussianBlur(L, (0, 0), 1.2)
            L2 = L + 0.35 * np.where(np.abs(hi) > 2, hi, 0)  # small amount, ignores noise-level detail
        lab[..., 0] = np.clip(L2, 0, 255).astype(np.uint8)
        res.append(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB))
    return res


def source(method):
    vf, kind = METHODS[method]
    return post(decode(vf), kind)


def full(raw, i):
    """Median-of-3 matte of source frame i on the 1080p canvas (float)."""
    m = np.zeros((1080, 1920), np.float32)
    x0, y0, x1, y1 = bi.MATTE_BOX
    m[y0:y1, x0:x1] = il.filtered(raw, i, 1)
    return m


# ---------------------------------------------------------------- cuts

def plan(cut, raw, frames):
    """Output frame list: each entry (source index, source index of the dissolve partner or None, weight)."""
    c = CUTS[cut]
    if "out" not in c:
        return [(i, None, 0.0) for i in range(c["start"], N)], None
    g = [cv2.resize(cv2.cvtColor(f[:, 420:1500], cv2.COLOR_RGB2GRAY), (216, 216), interpolation=cv2.INTER_AREA).astype(np.float32) for f in frames]
    mm = [cv2.resize(full(raw, i)[:, 420:1500], (216, 216), interpolation=cv2.INTER_AREA) for i in range(N)]
    best = None
    for o in range(*c["out"]):
        for j in range(*c["in"]):
            length = o - c["start"] + N - j
            if not (c["length"][0] <= length <= c["length"][1]) or j + DISSOLVE > N:
                continue
            # The dissolve mixes frames o..o+7 with j..j+7: compare those pairs (pose = matte, look = luma).
            d = np.mean([np.abs(mm[o + k] - mm[j + k]).mean() * 255 + np.abs(g[o + k] - g[j + k]).mean() for k in range(DISSOLVE)])
            if best is None or d < best[0]:
                best = (d, o, j)
    d, o, j = best
    seq = [(i, None, 0.0) for i in range(c["start"], o)]
    seq += [(o + k, j + k, (k + 0.5) / DISSOLVE) for k in range(DISSOLVE)]
    seq += [(i, None, 0.0) for i in range(j + DISSOLVE, N)]
    return seq, {"out_frame": o, "in_frame": j, "out_s": round(o / FPS, 3), "in_s": round(j / FPS, 3), "pose_difference": round(float(d), 2)}


def timeline(cut, seq, info):
    c = CUTS[cut]
    contact = (CONTACT - c["start"]) / FPS
    if cut == "c":  # the approved timing
        kovuri, roles = 3.0, 3.4
    else:
        kovuri, roles = contact + 0.5, contact + 0.9  # KOVURI as the hand comes down, the roles after it
    return {"cut": cut, "frames": len(seq), "duration_s": round(len(seq) / FPS, 3), "contact_s": round(contact, 3),
            "word_in_s": c["word"][0], "word_full_s": c["word"][1], "beats": {"kovuri": round(kovuri, 2), "roles": round(roles, 2)},
            "edit": info or "full take, no cut", "speed": "natural (no frames dropped or retimed inside a shot)"}


# ---------------------------------------------------------------- composition

def guided(I, p, r, eps=2e-3):
    box = lambda x: cv2.boxFilter(x, -1, (2 * r + 1, 2 * r + 1))
    mI, mp = box(I), box(p)
    a = (box(I * p) - mI * mp) / (box(I * I) - mI * mI + eps)
    return box(a) * I + box(mp - a * mI)


def refine(m, f, scale):
    """Edge-aware matte: a guided filter with his own image as the guide, applied only in the soft edge band."""
    I = cv2.cvtColor(f, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    band = cv2.dilate(((m > 0.02) & (m < 0.98)).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    g = np.clip(guided(I, m, max(int(round(3 * scale)), 2)), 0, 1)
    return np.where(band, g, m)


# Portrait: his feet at 77% of the height, so KOVURI and the roles fit below him on tall phones.
FEET = 0.77
# Desktop (Phase 4.8): head at 8%, feet at 74% of the height, so KOVURI and the roles sit below his shoes
# (at 100% the shoes reached the bottom edge and KOVURI covered them). The footage is scaled down, never up.
DESK_HEAD, DESK_FEET = 0.08, 0.74


class Ctx:
    def __init__(self, cut, name, tl, sep=True, matte="guided", raw=None):
        (self.W, self.H), self.scale, self.layout = RENDITIONS[name]
        il.W, il.H = self.W, self.H  # the studio, ground() and the letters draw at this size
        il.SUNGLASSES = tl["contact_s"]  # the studio's light accent follows this cut's contact frame
        self.d = d = il.DESIGNS["a"]
        self.tl, self.sep, self.matte = tl, sep, matte
        self.studio = il.Studio(d)
        self.luts = il.grade_luts(d)
        self.rimc = np.array(d["rim"], np.float32) * (0.10 if sep else d["rim_gain"])  # softer rim: no glowing outline
        self.glowc = np.array(d["glow"], np.float32)
        self.key = np.array(d["key"], np.float32)
        self.xs, self.ys = np.arange(self.W, dtype=np.float32), np.arange(self.H, dtype=np.float32)
        s = self.scale
        # Enhance-mode comparisons (no mattes given): the footage fills the frame, as in Phase 4.7.
        self.placed = raw is not None or self.layout != "desktop"
        if not self.placed:
            self.ox = self.oy = 0
            ww, wt = 1180 * s, 150 * s
        else:
            # The footage placed on a native studio, centred on him. Portrait: 1.15x, feet at 77% (headroom for
            # Skip, both shoulders in frame). Desktop: scaled so head and feet land at DESK_HEAD and DESK_FEET.
            cxs = [float((raw[i].sum(0) * np.arange(raw.shape[2])).sum() / max(raw[i].sum(), 1)) + bi.MATTE_BOX[0] for i in range(0, N, 6)]
            feet = [int(np.nonzero((raw[i] > 128).sum(1) > 3)[0].max()) for i in range(0, N, 6)]
            heads = [int(np.nonzero((raw[i] > 128).sum(1) > 3)[0].min()) for i in range(0, N, 6)]
            src_h = float(np.median(feet)) - float(np.median(heads))
            feet_at = FEET if self.layout == "portrait" else DESK_FEET
            if self.layout == "desktop":
                s = self.scale = round((DESK_FEET - DESK_HEAD) * self.H / src_h, 4)
                assert s <= self.W / 1920 + 1e-6, "the desktop subject would be upscaled beyond the rendition's own scale"
            self.ox = int(round(self.W / 2 - float(np.median(cxs)) * s))
            self.oy = int(round(feet_at * self.H - float(np.median(feet)) * s))
            head_top = float(np.median(heads)) * s + self.oy
            subj_h = src_h * s
            if self.layout == "portrait":
                # 780 px: phones taller than 9:16 crop the film's sides (cover); at 20:9 the letters still fit.
                ww = 780
                _, _, _, (t0, t1) = bi.wordmark(self.W, self.H, ww, 0)
                # LOHITH behind his head: only the narrow head and neck cross it, so the name stays readable.
                wt = int(head_top + 0.07 * subj_h - 0.55 * (t1 - t0))
            else:
                # Same letters as before (1180 px at 1080p), their top just below his hairline, as in Phase 4.7.
                ww, wt = 1180 * self.W / 1920, int(head_top + 0.07 * subj_h)
            self.layout_info = {"head_top_px": round(head_top), "feet_px": round(feet_at * self.H), "subject_height_px": round(subj_h),
                                "width": self.W, "height": self.H}
        self.rgb, self.a, self.glow, (self.ty0, self.ty1) = i4.letters(d, self.W, int(ww), int(wt), s)
        self.cen = None

    def place(self, f_scaled, m_scaled, bgl):
        """Paste the scaled footage and matte into the studio canvas, its own background faded out at the edges."""
        if not self.placed:
            return f_scaled.astype(np.float32), m_scaled
        f = np.empty((self.H, self.W, 3), np.float32)
        f[:] = bgl
        m = np.zeros((self.H, self.W), np.float32)
        h, w = m_scaled.shape
        x0, y0 = max(self.ox, 0), max(self.oy, 0)
        x1, y1 = min(self.ox + w, self.W), min(self.oy + h, self.H)
        f[y0:y1, x0:x1] = f_scaled[y0 - self.oy:y1 - self.oy, x0 - self.ox:x1 - self.ox]
        m[y0:y1, x0:x1] = m_scaled[y0 - self.oy:y1 - self.oy, x0 - self.ox:x1 - self.ox]
        # Fade the footage's own background into the studio over its top and bottom edges (no visible seam);
        # the matte keeps him untouched.
        # The footage block is slightly lighter than the studio: a short blend still shows a band (160 px at 1920).
        ramp = int(round(160 * max(self.W, self.H) / 1920))

        def edge(n, a, b):
            k = np.clip(np.arange(n, dtype=np.float32) - a, 0, ramp) / ramp
            k = np.minimum(k, np.clip(b - 1 - np.arange(n, dtype=np.float32), 0, ramp) / ramp)
            r = np.zeros(n, np.float32)
            r[a:b] = (k * k * (3 - 2 * k))[a:b]
            return r

        ry = edge(self.H, y0, y1)
        # Sides only where the footage is narrower than the canvas (desktop); portrait crops its sides.
        rx = edge(self.W, x0, x1) if (x0 > 0 or x1 < self.W) else np.ones(self.W, np.float32)
        w = (m + (1 - m) * (ry[:, None] * rx[None, :]))[..., None]
        f = f * w + bgl * (1 - w)
        return f, m

    def frame(self, f, m, t, bgl):
        W, H, tl = self.W, self.H, self.tl
        e = self.studio.env(t)
        if self.sep:
            # A soft light on the backdrop behind him (follows him smoothly): his black suit reads against it.
            ys = np.nonzero((m > 0.5).sum(1) > 3)[0]
            if len(ys):
                cx = float((m.sum(0) * self.xs).sum() / max(m.sum(), 1))
                cy = ys.min() + 0.42 * (ys.max() - ys.min())
                self.cen = (cx, cy) if self.cen is None else (0.85 * self.cen[0] + 0.15 * cx, 0.85 * self.cen[1] + 0.15 * cy)
            if self.cen:
                sx = (0.16 if self.layout == "desktop" else 0.34) * W
                sy = (0.40 if self.layout == "desktop" else 0.26) * H  # reaches his legs, not just the shoulders
                pool = np.exp(-(((self.ys - self.cen[1]) / sy) ** 2))[:, None] * np.exp(-(((self.xs - self.cen[0]) / sx) ** 2))[None, :]
                e += pool[..., None] * self.key * 0.10
        kk = bi.ease((t - tl["word_in_s"]) / (tl["word_full_s"] - tl["word_in_s"]))
        if kk > 0:
            dy = int(round((1 - kk) * H * 0.02))
            a_, g_ = (np.roll(self.a, dy, 0), np.roll(self.glow, dy, 0)) if dy else (self.a, self.glow)
            sw = (t - (tl["contact_s"] - 0.05)) / 0.8  # metallic light crossing LOHITH, from the frame of contact
            lit = self.rgb
            if 0 <= sw <= 1:
                cxs_ = -0.2 * W + sw * 1.4 * W
                xx = self.xs[None, :] + (self.ys[:, None] - self.ty0) * 0.35
                lit = np.clip(self.rgb * (1 + 0.22 * np.exp(-(((xx - cxs_) / (W * 0.06)) ** 2))[..., None]), 0, 255)
            e += self.glowc * (g_ * 0.05 * kk)[..., None]
            al = (a_ * kk)[..., None]
            e = e * (1 - al) + lit * al
        il.ground(e, f, m, bgl)
        rim = il.rim_light(m, max(int(round(5 * self.scale)), 1))[..., None] * self.rimc
        comp = np.clip(f + (e - bgl) * (1 - m[..., None]) + rim, 0, 255).astype(np.uint8)
        return np.dstack([cv2.LUT(np.ascontiguousarray(comp[..., ch]), self.luts[ch]) for ch in range(3)])


def bg_level(f, m):
    s = (slice(None, None, 8), slice(None, None, 8))
    bg = m[s] < 0.01
    return np.median(f[s][bg], axis=0).astype(np.float32) if bg.any() else np.zeros(3, np.float32)


def scaled_frames(path, size, scaler):
    return i4.frames_rgb(path, size, scaler)


# ---------------------------------------------------------------- enhance (evaluation)

def blockiness(L):
    """Mean step across 8-px block boundaries over the mean step inside blocks (1.0 = no visible blocking)."""
    dx, dy = np.abs(np.diff(L, axis=1)), np.abs(np.diff(L, axis=0))
    bx = (np.arange(dx.shape[1]) % 8) == 7
    by = (np.arange(dy.shape[0]) % 8) == 7
    inner = (dx[:, ~bx].mean() + dy[~by].mean()) / 2
    return float((dx[:, bx].mean() + dy[by].mean()) / 2 / max(inner, 1e-6))


def enhance(mattes, out):
    out.mkdir(parents=True, exist_ok=True)
    raw = il.load_mattes(mattes, N)
    base = decode()
    stamps = [15, 135, 285]  # 0.5 s walking, 4.5 s hand lowered, 9.5 s settled
    boxes = {}
    for i in range(0, N, 3):
        r = il.regions(full(raw, i), i / FPS)
        boxes[i] = {k: r[k] for k in ("face", "sunglasses", "hair") if k in r}
    report = {}
    for meth in METHODS:
        fr = base if meth == "none" else source(meth)
        res = {"filter": METHODS[meth][0] or "-", "post": METHODS[meth][1] or "-"}
        for reg in ("face", "sunglasses", "hair"):
            sim, blk, blk0, flick, flick0, halo, det = [], [], [], [], [], [], []
            for i, b in boxes.items():
                if reg not in b:
                    continue
                y0, y1, x0, x1 = b[reg]
                L = cv2.cvtColor(fr[i], cv2.COLOR_RGB2GRAY)[y0:y1, x0:x1].astype(np.float64)
                L0 = cv2.cvtColor(base[i], cv2.COLOR_RGB2GRAY)[y0:y1, x0:x1].astype(np.float64)
                if min(L.shape) < 16:
                    continue
                sim.append(il.ssim(L, L0))
                blk.append(blockiness(L)); blk0.append(blockiness(L0))
                det.append(il.detail(L) / max(il.detail(L0), 1e-6))
                k = np.ones((3, 3), np.uint8)
                halo.append(float(((L > cv2.dilate(L0, k) + 3) | (L < cv2.erode(L0, k) - 3)).mean()))
                if i + 1 < N:
                    Ln = cv2.cvtColor(fr[i + 1], cv2.COLOR_RGB2GRAY)[y0:y1, x0:x1].astype(np.float64)
                    L0n = cv2.cvtColor(base[i + 1], cv2.COLOR_RGB2GRAY)[y0:y1, x0:x1].astype(np.float64)
                    flick.append(np.abs(Ln - L).mean()); flick0.append(np.abs(L0n - L0).mean())
            res[reg] = {"ssim_to_untouched": round(float(np.mean(sim)), 4),
                        "blockiness": round(float(np.mean(blk)), 3), "blockiness_untouched": round(float(np.mean(blk0)), 3),
                        "frame_to_frame_change_vs_untouched": round(float(np.mean(flick) / max(np.mean(flick0), 1e-6)), 3),
                        "new_extremes_fraction": round(float(np.mean(halo)), 4),
                        "detail_ratio_not_proof": round(float(np.mean(det)), 3)}
        report[meth] = res
        for i in stamps:
            b = boxes.get(i) or boxes[min(boxes, key=lambda k: abs(k - i))]
            for reg in ("face", "hair"):
                if reg in b:
                    y0, y1, x0, x1 = b[reg]
                    crop = fr[i][y0:y1, x0:x1]
                    p = out / "crops" / f"{i / FPS:.1f}" / reg
                    p.mkdir(parents=True, exist_ok=True)
                    Image.fromarray(crop).resize((crop.shape[1] * 3, crop.shape[0] * 3), Image.NEAREST).save(p / f"{meth}.png")
        print(meth, json.dumps(res), flush=True)
        if meth != "none":
            del fr
    # Mattes and separation: Phase 4.5 composite (plain matte, previous rim, no backdrop light) against v3
    # (guided matte, softer rim, backdrop light), shoulder and hair edges at 2x, 100% pixels.
    tl = {"contact_s": 3.0, "word_in_s": 0.35, "word_full_s": 1.65}
    for label, sep, matte in (("phase-4.5", False, "plain"), ("v3-plain-matte", True, "plain"), ("v3", True, "guided")):
        ctx = Ctx("c", "2160", tl, sep=sep, matte=matte)
        for i in stamps:
            f8 = cv2.resize(base[i], (3840, 2160), interpolation=cv2.INTER_LANCZOS4)
            m = np.clip(cv2.resize(full(raw, i), (3840, 2160), interpolation=cv2.INTER_CUBIC), 0, 1)
            if matte == "guided":
                m = refine(m, f8, 2.0)
            ctx.cen = None
            img = ctx.frame(f8.astype(np.float32), m, i / FPS, bg_level(base[i], full(raw, i)))
            p = out / "separation" / f"{i / FPS:.1f}"
            p.mkdir(parents=True, exist_ok=True)
            Image.fromarray(img).resize((1920, 1080), Image.LANCZOS).save(p / f"{label}-frame.png")
            r = il.regions(full(raw, i), i / FPS)
            y0, y1, x0, x1 = [v * 2 for v in r["hair"]]
            Image.fromarray(img[max(y0 - 60, 0):y1 + 260, max(x0 - 200, 0):x1 + 200]).save(p / f"{label}-head.png")
        il.W, il.H = 1920, 1080
    (out / "enhance.json").write_text(json.dumps(report, indent=1))


# ---------------------------------------------------------------- render

def render(cut, name, mattes, out, scaler, method, matte):
    out.mkdir(parents=True, exist_ok=True)
    raw = il.load_mattes(mattes, N)
    frames = source(method)
    seq, info = plan(cut, raw, frames)
    tl = timeline(cut, seq, info)
    tl.update({"rendition": name, "enhancement": method, "matte": matte, "scaler": scaler})
    # The edited footage and mattes at the source's 1080p, losslessly; scaled once by ffmpeg's spline scaler.
    cutf = out / f"cut-{cut}.mkv"
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1920x1080", "-r", str(FPS), "-i", "-",
                            "-c:v", "ffv1", "-pix_fmt", "bgr0", str(cutf)], stdin=subprocess.PIPE)
    mats, bgls = [], []
    for i, j, w in seq:
        f, m = frames[i].astype(np.float32), full(raw, i)
        if j is not None:
            f, m = f * (1 - w) + frames[j].astype(np.float32) * w, m * (1 - w) + full(raw, j) * w
        enc.stdin.write(np.clip(f + 0.5, 0, 255).astype(np.uint8).tobytes())
        mats.append((m * 255 + 0.5).astype(np.uint8))
        bgls.append(bg_level(f, m))
    enc.stdin.close(); enc.wait()
    del frames
    ctx = Ctx(cut, name, tl, matte=matte, raw=raw)
    s = ctx.scale
    size = (ctx.W, ctx.H) if not ctx.placed else (int(round(1920 * s / 2) * 2), int(round(1080 * s / 2) * 2))
    master = out / f"{cut}-{name}.mkv"
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{ctx.W}x{ctx.H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "ffv1", "-level", "3", "-threads", "4", "-pix_fmt", "bgr0", str(master)], stdin=subprocess.PIPE)
    t0 = time.time()
    for k, f8 in enumerate(scaled_frames(cutf, size, scaler)):
        m = mats[k].astype(np.float32) / 255
        if s != 1.0:
            m = np.clip(cv2.resize(m, size, interpolation=cv2.INTER_CUBIC), 0, 1)
        if matte == "guided":
            m = refine(m, f8, s)
        f, m = ctx.place(f8, m, bgls[k])
        img = ctx.frame(f, m, k / FPS, bgls[k])
        enc.stdin.write(img.tobytes())
        if k == 0:
            Image.fromarray(img).save(out / f"{cut}-{name}-first.png")
        if k == len(seq) - 1:
            Image.fromarray(img).save(out / f"{cut}-{name}-end.png")
        if k in {round(x * FPS) for x in (0.5, tl["contact_s"], tl["beats"]["roles"] + 0.5)}:
            Image.fromarray(img).save(out / f"{cut}-{name}-{k / FPS:.2f}s.png")
        if k % 40 == 0:
            print(f"{cut}-{name} frame {k}/{len(seq)} ({time.time() - t0:.0f} s)", flush=True)
    enc.stdin.close(); enc.wait()
    cutf.unlink()
    if ctx.placed:
        tl["layout"] = ctx.layout_info
        if ctx.layout == "portrait":
            tl["portrait_layout"] = ctx.layout_info
    il.W, il.H = 1920, 1080
    tl["encodes"] = {}
    for e in ENCODES[name]:
        codec, crf, tag = (e + ("web",))[:3]
        path, secs = i4.encode(master, f"{codec}-crf{crf}", codec, crf, (ctx.W, ctx.H))
        b = path.stat().st_size
        tl["encodes"][path.name] = {"codec": codec, "crf": crf, "use": tag, "bytes": b, "mbps": round(b * 8 / tl["duration_s"] / 1e6, 2),
                                    "encode_s": secs, "startup_bytes": i4.startup_bytes(path), **i4.quality(path, master, (ctx.W, ctx.H))}
        print(path.name, tl["encodes"][path.name], flush=True)
    master.unlink()
    (out / f"{cut}-{name}.json").write_text(json.dumps(tl, indent=1))


# ---------------------------------------------------------------- pack (shipping cut into public/)

CODEC = {"av1": lambda w: f'video/webm; codecs="av01.0.{"12" if w >= 2560 else "08"}M.08"',
         "hevc": lambda w: 'video/mp4; codecs="hvc1.1.6.L{}.B0"'.format(153 if w >= 3840 else 150 if w >= 2560 else 120),
         "h264": lambda w: 'video/mp4; codecs="avc1.640028"'}


def pack(renders, cut):
    vid, img = ROOT / "public/video/intro-v3", ROOT / "public/images/intro/v3"
    vid.mkdir(parents=True, exist_ok=True); img.mkdir(parents=True, exist_ok=True)
    rends, tl = [], None
    order = {"av1": 0, "hevc": 1, "h264": 2}
    for name in ("2160", "1440", "1080", "portrait"):
        j = next(renders.glob(f"**/{cut}-{name}.json"))
        t = json.loads(j.read_text())
        tl = tl or t
        (w, h), _, layout = RENDITIONS[name]
        for fn, e in sorted(t["encodes"].items(), key=lambda kv: (kv[1]["use"] != "web", order[kv[1]["codec"]])):
            if e["use"] == "premium":
                continue
            shutil.copy(j.parent / fn, vid / fn)
            r = {"src": f"/video/intro-v3/{fn}", "type": CODEC[e["codec"]](max(w, h) if layout == "desktop" else w), "width": w, "height": h}
            if layout == "portrait":
                r["portrait"] = True
            if e["use"] == "lite":
                r["lite"] = True
            rends.append(r)
    first = Image.open(next(renders.glob(f"**/{cut}-2160-first.png")))
    end = Image.open(next(renders.glob(f"**/{cut}-2160-end.png")))
    pf = Image.open(next(renders.glob(f"**/{cut}-portrait-first.png")))
    pe = Image.open(next(renders.glob(f"**/{cut}-portrait-end.png")))
    posters = {"desktopFirst": [], "desktopEnd": [], "portraitFirst": [], "portraitEnd": []}
    for key, im, widths in (("desktopFirst", first, (1280, 1920, 2560)), ("desktopEnd", end, (960, 1600, 2560)),
                            ("portraitFirst", pf, (720, 1080)), ("portraitEnd", pe, (720, 1080))):
        for wdt in widths:
            fn = f"{key}-{wdt}.webp"
            im.resize((wdt, round(im.height * wdt / im.width)), Image.LANCZOS).save(img / fn, quality=85, method=6)
            posters[key].append({"src": f"/images/intro/v3/{fn}", "width": wdt})
    data = {"cut": cut, "durationS": tl["duration_s"], "beats": tl["beats"], "contactS": tl["contact_s"],
            "portraitLayout": json.loads(next(renders.glob(f"**/{cut}-portrait.json")).read_text()).get("portrait_layout"),
            # Same fractions at every desktop size (head and feet at DESK_HEAD / DESK_FEET of the height).
            "desktopLayout": json.loads(next(renders.glob(f"**/{cut}-1080.json")).read_text()).get("layout"),
            "renditions": rends, "posters": posters}
    (ROOT / "components/cinematic/introFilm.json").write_text(json.dumps(data, indent=1) + "\n")
    print(json.dumps(data, indent=1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["enhance", "render", "pack"])
    ap.add_argument("--cut", choices=list(CUTS), default="b")
    ap.add_argument("--rendition", choices=list(RENDITIONS), default="1080")
    ap.add_argument("--enhance", choices=list(METHODS), default="none")
    ap.add_argument("--matte", choices=["plain", "guided"], default="plain")
    ap.add_argument("--scaler", default="spline")
    ap.add_argument("--mattes", default="build/mattes")
    ap.add_argument("--renders", default="build/v3")
    ap.add_argument("--out", default="build/v3/out")
    a = ap.parse_args()
    if a.mode == "enhance":
        enhance(ROOT / a.mattes, ROOT / a.out)
    elif a.mode == "render":
        render(a.cut, a.rendition, ROOT / a.mattes, ROOT / a.out, a.scaler, a.enhance, a.matte)
    else:
        pack(ROOT / a.renders, a.cut)


if __name__ == "__main__":
    main()

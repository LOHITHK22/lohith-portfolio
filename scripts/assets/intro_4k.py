"""Premium intro renditions (review only: nothing is written to public/).

  audit    source footage: stream facts, compression, motion blur, effective resolution, subject mattes
  scalers  non-generative upscalers compared on the source itself (down to half size and back)
  render   one rendition: background and lettering drawn natively at the target size, his own pixels
           scaled only by the chosen scaler (scale 1 = untouched), lossless FFV1 master, then a codec ladder
           with VMAF/SSIM/PSNR against that master and region fidelity against the original footage.

Native vs upscaled: the source is 1920x1080, so at 1440p and 2160p the subject is upscaled (no detail is
added); only the studio background and LOHITH are native at those sizes. KOVURI and the roles are live HTML.
"""
import argparse, importlib.util, json, re, subprocess, time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("intro_lab", ROOT / "scripts/assets/intro_lab.py")
il = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(il)
bi = il.bi
SRC = bi.SRC
FPS = 30
N_FRAMES = 302
STAMPS = [0.5, 3.2, 4.5, 9.5]

# name: (scale over the 1080p source, variant). Portrait: the 608 px wide subject crop shown at 1080x1920.
RENDITIONS = {"2160": (2.0, "desktop"), "1440": (4 / 3, "desktop"), "1080": (1.0, "desktop"), "portrait": (1920 / 1080, "mobile")}

# Codec ladder per rendition: (label, encoder args). Every encode is tagged BT.709 limited range.
LADDER = {
    "h264": [16, 20, 24],
    "hevc": [18, 22, 26],
    "vp9": [24, 30, 36],
    "av1": [22, 30, 38],
}
TAGS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]


_vmaf = None


def has_vmaf():
    global _vmaf
    if _vmaf is None:
        _vmaf = "libvmaf" in subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True).stdout
    return _vmaf


def sh(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, text=True, **kw)


def probe(path):
    return json.loads(sh(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]).stdout)


def frames_rgb(path, size, scaler="lanczos"):
    """Decode as a browser would (BT.709 limited range) to RGB at `size`, scaling with `scaler`."""
    w, h = size
    vf = f"scale={w}:{h}:flags={scaler}+accurate_rnd+full_chroma_int:in_color_matrix=bt709:in_range=tv,format=rgb24"
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(path), "-vf", vf, "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    n = w * h * 3
    while (buf := p.stdout.read(n)) and len(buf) == n:
        yield np.frombuffer(buf, np.uint8).reshape(h, w, 3)
    p.wait()


def luma(a):
    return cv2.cvtColor(a, cv2.COLOR_RGB2GRAY).astype(np.float64)


# ---------------------------------------------------------------- audit

def audit(mattes, out):
    out.mkdir(parents=True, exist_ok=True)
    info = probe(SRC)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    fr = json.loads(sh(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pict_type,pkt_size", "-of", "json", str(SRC)]).stdout)["frames"]
    sizes = [int(f["pkt_size"]) for f in fr]
    w, h = int(v["width"]), int(v["height"])
    bitrate = sum(sizes) * 8 / (len(fr) / FPS)
    p = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(SRC), "-vf", "blockdetect,blurdetect", "-f", "null", "-"], capture_output=True, text=True)
    block = re.search(r"block mean: ([\d.]+)", p.stderr)
    blur = re.search(r"blur mean: ([\d.]+)", p.stderr)

    # Effective resolution: how much of each frame survives a round trip through a smaller size.
    # A frame that is ~identical after 1080 -> 540 -> 1080 holds almost no detail beyond 540p.
    roundtrip, face_detail = {k: [] for k in ("1280x720", "960x540")}, []
    raw = il.load_mattes(mattes, N_FRAMES)
    for i, f in enumerate(frames_rgb(SRC, (w, h))):
        if i % 10:
            continue
        g = luma(f)
        for k in roundtrip:
            sw, shh = map(int, k.split("x"))
            back = cv2.resize(cv2.resize(f, (sw, shh), interpolation=cv2.INTER_AREA), (w, h), interpolation=cv2.INTER_LANCZOS4)
            m = full_matte(raw, i, 1.0) > 0.5
            ys, xs = np.nonzero(m)
            if len(ys):
                box = (slice(ys.min(), ys.max()), slice(xs.min(), xs.max()))
                roundtrip[k].append(il.ssim(g[box], luma(back)[box]))
        r = il.regions(full_matte(raw, i, 1.0), i / FPS).get("face")
        if r:
            y0, y1, x0, x1 = r
            face_detail.append((round(i / FPS, 2), round(il.detail(g[y0:y1, x0:x1]), 1)))
    walking = [d for t, d in face_detail if t < 8.4]
    settled = [d for t, d in face_detail if t >= 8.7]
    stab = il.stability(raw, 1)
    m0 = full_matte(raw, 150, 1.0)
    report = {
        "file": str(SRC.relative_to(ROOT)), "bytes": SRC.stat().st_size,
        "codec": v["codec_name"], "profile": v.get("profile"), "level": v.get("level"),
        "width": w, "height": h, "frame_rate": v["r_frame_rate"], "frames": len(fr), "duration_s": round(len(fr) / FPS, 2),
        "pix_fmt": v["pix_fmt"], "bit_depth": int(v.get("bits_per_raw_sample") or 8),
        "color": {k: v.get(k, "unspecified") for k in ("color_range", "color_space", "color_transfer", "color_primaries")},
        "video_bitrate_mbps": round(bitrate / 1e6, 2), "bits_per_pixel": round(bitrate / (w * h * FPS), 4),
        "gop": {"I": sum(f["pict_type"] == "I" for f in fr), "P": sum(f["pict_type"] == "P" for f in fr), "B": sum(f["pict_type"] == "B" for f in fr)},
        "blockiness_mean": float(block.group(1)) if block else None, "blur_mean": float(blur.group(1)) if blur else None,
        "subject_roundtrip_ssim": {k: round(float(np.mean(x)), 4) for k, x in roundtrip.items()},
        "face_detail_walking_vs_settled": [round(float(np.mean(walking)), 1), round(float(np.mean(settled)), 1)] if walking and settled else None,
        "face_detail_by_time": face_detail,
        "mattes": {"count": int(len(raw)), "size": "1920x1080 (model box 1080x1080, BiRefNet-portrait via rembg)",
                   "edge_band_fraction": round(float(((m0 > 0.02) & (m0 < 0.98)).sum() / max((m0 > 0.5).sum(), 1)), 4), **stab},
        "native_4k_available": False,
    }
    (out / "audit.json").write_text(json.dumps(report, indent=1))
    print(json.dumps({k: v for k, v in report.items() if k != "face_detail_by_time"}, indent=1))


def full_matte(raw, i, scale, k=1):
    """Median-of-3 matte on the full 1080p canvas, scaled smoothly to the render size."""
    x0, y0, x1, y1 = bi.MATTE_BOX
    m = np.zeros((1080, 1920), np.float32)
    m[y0:y1, x0:x1] = il.filtered(raw, i, k)
    if scale != 1.0:
        m = np.clip(cv2.resize(m, (canvas(scale)[0], canvas(scale)[1]), interpolation=cv2.INTER_CUBIC), 0, 1)
    return m


def mobile_x0(raw):
    """Left edge of the 608 px portrait crop on the 1080p source, centred on him (as the shipped mobile cut)."""
    cxs = [float((raw[i].sum(0) * np.arange(raw.shape[2])).sum() / max(raw[i].sum(), 1)) + bi.MATTE_BOX[0] for i in range(len(raw))]
    return min(max(int(np.median(cxs)) - 304, 0), 1920 - 608)


def canvas(scale):
    return int(round(1920 * scale / 2) * 2), int(round(1080 * scale / 2) * 2)


# ---------------------------------------------------------------- scalers

SCALERS = ["bilinear", "bicubic", "spline", "lanczos"]


def scalers(out):
    """Each scaler restores a half-size copy of the source back to 1080p; the closest to the real 1080p frame
    is the most faithful upscaler for this footage. Non-generative only: nothing is invented."""
    out.mkdir(parents=True, exist_ok=True)
    half = out / "half.mkv"
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(SRC), "-vf", "scale=960:540:flags=area", "-c:v", "ffv1", str(half)])
    res = {}
    for s in SCALERS:
        k = 3 if has_vmaf() else 2
        graph = (f"[0:v]scale=1920:1080:flags={s}+accurate_rnd+full_chroma_int,format=yuv420p,setpts=N/(30*TB),split={k}[a1][a2]{'[a3]' if k == 3 else ''};"
                 f"[1:v]format=yuv420p,setpts=N/(30*TB),split={k}[b1][b2]{'[b3]' if k == 3 else ''};[a1][b1]ssim[o1];[a2][b2]psnr[o2]")
        maps = ["-map", "[o1]", "-f", "null", "-", "-map", "[o2]", "-f", "null", "-"]
        if k == 3:
            graph += f";[a3][b3]libvmaf=n_threads=4:log_fmt=json:log_path={out}/vmaf-{s}.json[o3]"
            maps += ["-map", "[o3]", "-f", "null", "-"]
        p = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(half), "-i", str(SRC), "-lavfi", graph] + maps, capture_output=True, text=True)
        r = {"ssim": float(re.search(r"SSIM .*All:([\d.]+)", p.stderr).group(1)),
             "psnr_db": float(re.search(r"PSNR .*average:([\d.]+)", p.stderr).group(1))}
        if k == 3:
            r["vmaf"] = round(json.loads((out / f"vmaf-{s}.json").read_text())["pooled_metrics"]["vmaf"]["mean"], 2)
        res[s] = r
        print(s, r, flush=True)
    best = max(res, key=lambda s: (res[s].get("vmaf", 0), res[s]["ssim"], res[s]["psnr_db"]))
    half.unlink()
    (out / "scalers.json").write_text(json.dumps({"best": best, "results": res}, indent=1))
    return best


# ---------------------------------------------------------------- render

def letters(d, cw, width, top, scale):
    rgb0, a, glow, (ty0, ty1) = bi.wordmark(cw, il.H, width, top)
    ys = np.arange(il.H, dtype=np.float32)
    g = np.clip((ys - ty0) / max(ty1 - ty0, 1), 0, 1)
    stops = [s for s, _ in d["letters"]]
    col = np.stack([np.interp(g, stops, [c[ch] for _, c in d["letters"]]) for ch in range(3)], -1).astype(np.float32)
    bevel = np.clip(a - np.roll(a, int(round(3 * scale)), 0), 0, 1)  # same bevel as the 1080p design, at this size
    return col[:, None, :] + bevel[..., None] * 38, a, glow, (ty0, ty1)


def render(design, name, mattes, out, scaler):
    """Writes out/<design>-<name>.mkv (FFV1, lossless RGB) and returns its size."""
    scale, variant = RENDITIONS[name]
    W, H = canvas(scale)
    il.W, il.H = W, H  # Studio, ground() and the letters draw at this size
    d = il.DESIGNS[design]
    raw = il.load_mattes(mattes, N_FRAMES)
    if variant == "desktop":
        x0, cw, ww, wt = 0, W, 1180 * scale, 150 * scale
    else:
        cw = 1080
        x0 = int(min(round(mobile_x0(raw) * scale), W - cw))
        ww, wt = 500 * scale, 150 * scale
    studio = il.Studio(d)
    rgb, a, glow, (ty0, ty1) = letters(d, cw, int(ww), int(wt), scale)
    luts = il.grade_luts(d)
    rimc = np.array(d["rim"], np.float32) * d["rim_gain"]
    glowc = np.array(d["glow"], np.float32)
    path = out / f"{design}-{name}.mkv"
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{cw}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "ffv1", "-level", "3", "-threads", "4", "-pix_fmt", "bgr0", str(path)], stdin=subprocess.PIPE)
    stills = {round(s * FPS): s for s in STAMPS}
    t0 = time.time()
    for i, f8 in enumerate(frames_rgb(SRC, (W, H), scaler)):
        t = i / FPS
        f = f8.astype(np.float32)
        m = full_matte(raw, i, scale)
        s = (slice(None, None, 8), slice(None, None, 8))
        bgmask = m[s] < 0.01
        bgl = np.median(f[s][bgmask], axis=0) if bgmask.any() else np.zeros(3, np.float32)
        env = studio.env(t)
        rim = il.rim_light(m, max(int(round(5 * scale)), 1))[..., None] * rimc
        mv, e, fv = m[:, x0:x0 + cw], env[:, x0:x0 + cw].copy(), f[:, x0:x0 + cw]
        kk = bi.ease((t - bi.TIMELINE["word_in"]) / (bi.TIMELINE["word_full"] - bi.TIMELINE["word_in"]))
        if kk > 0:
            dy = int(round((1 - kk) * H * 0.02))
            a_, g_ = (np.roll(a, dy, 0), np.roll(glow, dy, 0)) if dy else (a, glow)
            sw = (t - (il.SUNGLASSES - 0.05)) / 0.8  # the light sweep across LOHITH on the sunglasses touch
            lit = rgb
            if 0 <= sw <= 1:
                cxs_ = -0.2 * cw + sw * 1.4 * cw
                xx = np.arange(cw)[None, :] + (np.arange(H)[:, None] - ty0) * 0.35
                lit = np.clip(rgb * (1 + 0.30 * np.exp(-(((xx - cxs_) / (cw * 0.06)) ** 2))[..., None]), 0, 255)
            e += glowc * (g_ * 0.06 * kk)[..., None]
            al = (a_ * kk)[..., None]
            e = e * (1 - al) + lit * al
        il.ground(e, fv, mv, bgl)
        comp = np.clip(fv + (e - bgl) * (1 - mv[..., None]) + rim[:, x0:x0 + cw], 0, 255).astype(np.uint8)
        comp = np.dstack([cv2.LUT(np.ascontiguousarray(comp[..., ch]), luts[ch]) for ch in range(3)])
        enc.stdin.write(comp.tobytes())
        if i in stills:
            Image.fromarray(comp).save(out / f"{design}-{name}-{stills[i]}s.png")
        if i % 50 == 0:
            print(f"{design}-{name} frame {i} ({time.time() - t0:.0f} s)", flush=True)
    enc.stdin.close()
    enc.wait()
    il.W, il.H = 1920, 1080
    return path, (cw, H), x0


def encode(master, label, codec, crf, size):
    out = master.parent / f"{master.stem}-{label}.{'webm' if codec in ('vp9', 'av1') else 'mp4'}"
    vf = ["-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p"]
    g = ["-g", "60"]
    args = {
        "h264": ["-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-profile:v", "high", "-movflags", "+faststart"],
        "hevc": ["-c:v", "libx265", "-preset", "medium", "-crf", str(crf), "-tag:v", "hvc1", "-x265-params", "log-level=error", "-movflags", "+faststart"],
        "vp9": ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", str(crf), "-row-mt", "1", "-deadline", "good", "-cpu-used", "3"],
        "av1": ["-c:v", "libsvtav1", "-preset", "5", "-crf", str(crf), "-svtav1-params", "tune=0"],
    }[codec]
    t0 = time.time()
    sh(["ffmpeg", "-v", "error", "-y", "-i", str(master), "-an"] + vf + args + g + TAGS + [str(out)])
    return out, round(time.time() - t0, 1)


def quality(path, master, size):
    w, h = size
    model = "vmaf_4k_v0.6.1" if h >= 2000 or w >= 3000 else "vmaf_v0.6.1"
    log = path.with_suffix(".vmaf.json")
    k = 3 if has_vmaf() else 2
    # Pair frames by index: MP4 (1/15360 s) and MKV (1 ms) timestamps round differently, which pairs neighbours.
    graph = (f"[0:v]format=yuv420p,setpts=N/(30*TB),split={k}[a1][a2]{'[a3]' if k == 3 else ''};"
             f"[1:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setpts=N/(30*TB),split={k}[b1][b2]{'[b3]' if k == 3 else ''};"
             f"[a1][b1]ssim[o1];[a2][b2]psnr[o2]")
    maps = ["-map", "[o1]", "-f", "null", "-", "-map", "[o2]", "-f", "null", "-"]
    if k == 3:
        graph += f";[a3][b3]libvmaf=model=version={model}:n_threads=4:n_subsample=2:log_fmt=json:log_path={log}[o3]"
        maps += ["-map", "[o3]", "-f", "null", "-"]
    p = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-i", str(master), "-lavfi", graph] + maps, capture_output=True, text=True)
    r = {"vmaf_model": model if k == 3 else "unavailable (ffmpeg without libvmaf)"}
    if (s := re.search(r"SSIM .*All:([\d.]+)", p.stderr)):
        r["ssim"] = round(float(s.group(1)), 4)
    if (s := re.search(r"PSNR .*average:([\d.]+)", p.stderr)):
        r["psnr_db"] = round(float(s.group(1)), 2)
    if log.exists():
        r["vmaf"] = round(json.loads(log.read_text())["pooled_metrics"]["vmaf"]["mean"], 2)
        log.unlink()
    if p.returncode:
        r["error"] = p.stderr[-300:]
    return r


def fidelity(path, x0, scale, mattes):
    """Subject regions of a rendition, brought back to the source's 1080p grid (area average), against the
    original footage's own pixels: shows what was kept or lost, and that nothing about him was changed."""
    raw = il.load_mattes(mattes, N_FRAMES)
    want = {round(s * FPS) for s in STAMPS}
    src = {i: f for i, f in enumerate(frames_rgb(SRC, (1920, 1080))) if i in want}
    res = {}
    for i, f in enumerate(frames_rgb(path, probe_size(path))):
        if i not in want:
            continue
        sx0 = int(round(x0 / scale))
        cw_src = int(round(f.shape[1] / scale))
        back = cv2.resize(f, (cw_src, 1080), interpolation=cv2.INTER_AREA)
        m = full_matte(raw, i, 1.0)[:, sx0:sx0 + cw_src]
        # Only his own pixels count: the designs replace the background on purpose.
        inside = cv2.erode((m > 0.98).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
        smap = ssim_map(luma(back), luma(src[i][:, sx0:sx0 + cw_src]))
        for k, (y0, y1, a0, a1) in il.regions(m, i / FPS).items():
            sel = inside[y0:y1, a0:a1]
            if sel.any():
                res.setdefault(k, []).append(float(smap[y0:y1, a0:a1][sel].mean()))
        diff = np.abs(back.astype(np.float32) - src[i][:, sx0:sx0 + cw_src].astype(np.float32)).mean(2)
        res.setdefault("subject_mae", []).append(float(diff[inside].mean()))
    return {k: round(float(np.mean(v)), 4) for k, v in res.items()}


def ssim_map(a, b):
    C1, C2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    bl = lambda z: cv2.GaussianBlur(z, (11, 11), 1.5)
    m1, m2 = bl(a), bl(b)
    s1, s2, s12 = bl(a * a) - m1 * m1, bl(b * b) - m2 * m2, bl(a * b) - m1 * m2
    return ((2 * m1 * m2 + C1) * (2 * s12 + C2)) / ((m1 * m1 + m2 * m2 + C1) * (s1 + s2 + C2))


def probe_size(path):
    v = next(s for s in probe(path)["streams"] if s["codec_type"] == "video")
    return int(v["width"]), int(v["height"])


def startup_bytes(path):
    p = sh(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pos,size", "-read_intervals", "%+#1", "-of", "json", str(path)])
    pk = json.loads(p.stdout)["packets"][0]
    return int(pk["pos"]) + int(pk["size"])


def decode_fps(path):
    p = subprocess.run(["ffmpeg", "-hide_banner", "-benchmark", "-threads", "2", "-i", str(path), "-f", "null", "-"], capture_output=True, text=True)
    s = re.search(r"rtime=([\d.]+)s", p.stderr)
    return round(N_FRAMES / float(s.group(1)), 1) if s and float(s.group(1)) > 0 else None


def run_rendition(design, name, mattes, out, scaler, codecs):
    out.mkdir(parents=True, exist_ok=True)
    scale, _ = RENDITIONS[name]
    master, size, x0 = render(design, name, mattes, out, scaler)
    report = {"design": design, "rendition": name, "size": f"{size[0]}x{size[1]}", "scale_over_source": round(scale, 4),
              "subject": "source pixels" if scale == 1 else f"upscaled {scale:.2f}x with {scaler}",
              "background_and_lettering": "rendered natively at this size", "scaler": scaler,
              "master_fidelity_to_source": fidelity(master, x0, scale, mattes), "encodes": {}}
    have = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
    lib = {"h264": "libx264", "hevc": "libx265", "vp9": "libvpx-vp9", "av1": "libsvtav1"}
    for codec in codecs:
        if lib[codec] not in have:
            report["encodes"][codec] = {"skipped": f"{lib[codec]} not in this ffmpeg build"}
            continue
        for crf in LADDER[codec]:
            label = f"{codec}-crf{crf}"
            path, secs = encode(master, label, codec, crf, size)
            b = path.stat().st_size
            report["encodes"][label] = {"file": path.name, "bytes": b, "mbps": round(b * 8 / (N_FRAMES / FPS) / 1e6, 2), "encode_s": secs,
                                        "startup_bytes": startup_bytes(path), "decode_fps_2_threads": decode_fps(path),
                                        **quality(path, master, size), "fidelity_to_source": fidelity(path, x0, scale, mattes)}
            print(label, report["encodes"][label], flush=True)
    master.unlink()  # lossless masters are rebuilt on demand; only encodes and stills are kept
    (out / f"{design}-{name}.json").write_text(json.dumps(report, indent=1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["audit", "scalers", "render", "current"])
    ap.add_argument("--design", choices=["a", "b"], default="a")
    ap.add_argument("--rendition", choices=list(RENDITIONS), default="2160")
    ap.add_argument("--codecs", default="h264,hevc,vp9,av1")
    ap.add_argument("--scaler", default="lanczos")
    ap.add_argument("--mattes", default="build/mattes")
    ap.add_argument("--out", default="build/4k")
    a = ap.parse_args()
    out, mattes = ROOT / a.out, ROOT / a.mattes
    if a.mode == "audit":
        audit(mattes, out)
    elif a.mode == "scalers":
        scalers(out)
    elif a.mode == "current":
        # The approved film against the original footage, on the same fidelity scale as the candidates.
        out.mkdir(parents=True, exist_ok=True)
        x0m = mobile_x0(il.load_mattes(mattes, N_FRAMES))
        res = {}
        for name, x0, scale in (("intro-desktop", 0, 1600 / 1920), ("intro-mobile", x0m, 1.0)):
            for ext in ("webm", "mp4"):
                p = ROOT / f"public/video/{name}.{ext}"
                res[f"{name}.{ext}"] = {"bytes": p.stat().st_size, "fidelity_to_source": fidelity(p, x0, scale, mattes)}
        (out / "current.json").write_text(json.dumps(res, indent=1))
        print(json.dumps(res, indent=1))
    else:
        run_rendition(a.design, a.rendition, mattes, out, a.scaler, a.codecs.split(","))


if __name__ == "__main__":
    main()

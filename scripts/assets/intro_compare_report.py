"""Comparison report for the four intro variants (CI only, .github/workflows/intro-lab.yml, job "compare").

Reads out/page-metrics.json (intro-probe in the real page), out/browser.json (throttled first frame per encode),
out/accent.json (letter-band brightness peak near the sunglasses touch) and the lab metrics, and writes
out/report.md (also the job summary) and out/index.html (side-by-side films, stills and the table, for review
after unzipping the artifact). Numbers only; no encode or design is changed here.
"""
import html
import json
import sys
from pathlib import Path

out = Path(sys.argv[1])
VARIANTS = [
    ("current", "Current approved film (as shipped; Chrome plays the VP9 file)", "current", None),
    ("a-crf19", "Design A, 1920 H.264 CRF 19", "a", ("h264-crf19", "h264-crf19")),
    ("a-crf23", "Design A, 1920 H.264 CRF 23 (phone: CRF 24, the closest encode in the ladder)", "a", ("h264-crf23-baseline", "h264-crf24-baseline")),
    ("b-crf19", "Design B, 1920 H.264 CRF 19 (its quality-per-byte knee)", "b", ("h264-crf19", "h264-crf19")),
]
page = json.loads((out / "page-metrics.json").read_text())
browser = json.loads((out / "browser.json").read_text()) if (out / "browser.json").exists() else {}
accent = json.loads((out / "accent.json").read_text()) if (out / "accent.json").exists() else {}
lab = {d: json.loads((out / f"metrics-{d}.json").read_text()) for d in ("current", "a", "b") if (out / f"metrics-{d}.json").exists()}


def enc(design, form, name):
    return lab.get(design, {}).get("encodes", {}).get(form, {}).get(name)


def row(key, label, design, encs):
    cells = []
    for form, i in (("desktop", 0), ("mobile", 1)):
        m = page.get(f"{key}/{form}", {})
        name = encs[i] if encs else "shipped-webm"
        e = enc(design, form, name) or {}
        r = e.get("regions", {})
        b = browser.get(f"{design}/{form}/{name}", {})
        occ = m.get("occlusion") or {}
        tr = m.get("transition") or {}
        q = m.get("quality") or {}
        lf = m.get("longFrames") or {}
        md = m.get("media") or {}
        cells.append({
            "form": form, "file": md.get("src"), "size_mb": round(e["bytes"] / 1e6, 2) if e.get("bytes") else None,
            "dims": f"{md.get('width')}x{md.get('height')}" if md else None, "duration_s": md.get("duration"),
            "face_ssim": r.get("face", {}).get("ssim"), "face_detail": r.get("face", {}).get("detail_retained"),
            "hair_detail": r.get("hair", {}).get("detail_retained"), "glasses_ssim": r.get("sunglasses", {}).get("ssim"),
            "edge_err": r.get("edge", {}).get("mean_abs_error"),
            "skin_change": lab.get(design, {}).get("face_pixels_mean_abs_change_0_255"),
            "first_frame_page_ms": m.get("firstFrameMs"), "first_frame_slow4g_ms": b.get("firstFrameMs"),
            "poster_before_play": m.get("posterAtPlay"), "kovuri_at_s": m.get("beats", {}).get("kovuri"), "roles_at_s": m.get("beats", {}).get("roles"),
            "accent_peak_s": accent.get(f"{key}/{form}", {}).get("peak_s"), "accent_gain": accent.get(f"{key}/{form}", {}).get("gain"),
            "lohith_behind": occ.get("subjectInFront"), "dropped": f"{q.get('dropped')}/{q.get('total')}" if q else None,
            "stalls": m.get("stalls"), "worst_frame_gap_ms": m.get("worstFrameGapMs"), "long_frames_over_100": lf.get("over100"),
            "selector_after_end_ms": tr.get("endedToSelectorMs"), "blank_gap_ms": tr.get("maxBlankGapMs"),
            "reduced_motion_no_film": (m.get("reducedMotion") or {}).get("mediaRequests") == 0 and not (m.get("reducedMotion") or {}).get("introShown"),
            "errors": m.get("errors"),
        })
    return {"key": key, "label": label, "cells": cells}


rows = [row(*v) for v in VARIANTS if any(f"{v[0]}/{f}" in page for f in ("desktop", "mobile"))]
(out / "report.json").write_text(json.dumps(rows, indent=1))
cols = ["file", "size_mb", "dims", "duration_s", "face_ssim", "face_detail", "hair_detail", "glasses_ssim", "edge_err", "skin_change",
        "first_frame_page_ms", "first_frame_slow4g_ms", "poster_before_play", "kovuri_at_s", "roles_at_s", "accent_peak_s", "accent_gain",
        "lohith_behind", "dropped", "stalls", "worst_frame_gap_ms", "long_frames_over_100", "selector_after_end_ms", "blank_gap_ms", "reduced_motion_no_film"]
md = ["## Intro comparison (real page in Chrome; phone = 390x844 @3x, 4x CPU slowdown, 4G)", ""]
for form in ("desktop", "mobile"):
    md += [f"### {form}", "", "| metric | " + " | ".join(r["key"] for r in rows) + " |", "|---" * (len(rows) + 1) + "|"]
    for c in cols:
        md.append(f"| {c} | " + " | ".join(str(next(x for x in r["cells"] if x["form"] == form).get(c)) for r in rows) + " |")
    md.append("")
md.append("Expected: KOVURI 3.0 s and roles 3.4 s (video clock), accent peak shortly after the 3.0 s sunglasses touch, LOHITH behind him, no blank gap.")
(out / "report.md").write_text("\n".join(md))

films = [("compare-desktop-4up.mp4", "Desktop: current | A CRF 19 | A CRF 23 | B CRF 19"), ("compare-mobile-4up.mp4", "Phone: current | A CRF 19 | A CRF 24 | B CRF 19"),
         ("compare-a-crf19-vs-crf23.mp4", "Design A, 1:1 centre crop: CRF 19 | CRF 23"), ("compare-a-vs-b-crf19.mp4", "1:1 centre crop: A CRF 19 | B CRF 19")]
h = ["<!doctype html><meta charset=utf-8><title>Intro comparison</title><style>body{background:#111;color:#ddd;font:14px system-ui;margin:24px}video,img{max-width:100%;background:#000}"
     "table{border-collapse:collapse;font:12px ui-monospace,monospace}td,th{border:1px solid #333;padding:4px 6px;text-align:left}h2{margin-top:32px}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}</style>",
     "<h1>Intro comparison: current, Design A CRF 19, Design A CRF 23, Design B CRF 19</h1><p>Generated in CI from the real page and the real encodes. Nothing here is live.</p>"]
for f, t in films:
    if (out / f).exists():
        h.append(f"<h2>{html.escape(t)}</h2><video src='{f}' controls muted loop playsinline></video>")
for form in ("desktop", "mobile"):
    h.append(f"<h2>{form}: stills from the real page (lossless) at 3.2 s and 4.5 s</h2>")
    for t in ("3.2s", "4.5s"):
        h.append("<div class=g>" + "".join(f"<figure><img src='recordings/{r['key']}-{form}-{t}.png'><figcaption>{html.escape(r['key'])} {t}</figcaption></figure>" for r in rows) + "</div>")
    h.append("<div class=g>" + "".join(f"<figure><video src='recordings/{r['key']}-intro-to-selector-{form}.webm' controls muted></video><figcaption>{html.escape(r['key'])}: page recording (Playwright, re-encoded: judge timing, not detail)</figcaption></figure>" for r in rows) + "</div>")
for form in ("desktop", "mobile"):
    h.append(f"<h2>Measurements: {form}</h2><table><tr><th>metric</th>" + "".join(f"<th>{html.escape(r['label'])}</th>" for r in rows) + "</tr>")
    for c in cols:
        h.append(f"<tr><td>{c}</td>" + "".join(f"<td>{html.escape(str(next(x for x in r['cells'] if x['form'] == form).get(c)))}</td>" for r in rows) + "</tr>")
    h.append("</table>")
(out / "index.html").write_text("\n".join(h))
print("\n".join(md))

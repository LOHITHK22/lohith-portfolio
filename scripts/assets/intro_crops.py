"""100% crops of the same regions from every film (each at its own native pixels): face, eyes and sunglasses,
hair, clothing, subject edge, background, lettering. Regions come from the subject mattes on the 1080p source
grid and are scaled into each film. Writes <out>/<t>/<region>/<film>.png and <out>/crops.json.

  python scripts/assets/intro_crops.py --films films.json --mattes build/mattes --out out/crops
  films.json: [{"id": "a-2160-premium", "path": "...", "scale": 2.0, "portrait": false}, ...]
"""
import argparse, importlib.util, json, subprocess
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("intro_4k", ROOT / "scripts/assets/intro_4k.py")
k4 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(k4)
il = k4.il
TIMES = [3.2, 4.5]


def boxes(m, t, mobile_x0, portrait):
    """(x0, y0, x1, y1) on the source grid, in the film's own frame (portrait films start at mobile_x0)."""
    r = il.regions(m, t)
    out = {k: (x0, y0, x1, y1) for k, (y0, y1, x0, x1) in r.items() if k in ("face", "sunglasses", "hair", "suit")}
    out["eyes"] = out.pop("sunglasses")
    out["clothing"] = out.pop("suit")
    ys = np.nonzero((m > 0.5).sum(1) > 3)[0]
    y = int(ys.min() + 0.2 * (ys.max() - ys.min()))  # shoulder height
    xs = np.nonzero(m[y] > 0.5)[0]
    out["edge"] = (int(xs.min()) - 40, y - 40, int(xs.min()) + 40, y + 40)
    if portrait:
        out["background"] = (mobile_x0 + 12, 700, mobile_x0 + 132, 820)
        out["lettering"] = (mobile_x0 + 60, 160, mobile_x0 + 220, 330)
    else:
        out["background"] = (1560, 620, 1840, 800)
        out["lettering"] = (390, 180, 650, 420)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--films", required=True)
    ap.add_argument("--mattes", default="build/mattes")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    films = json.loads(Path(a.films).read_text())
    raw = il.load_mattes(ROOT / a.mattes, k4.N_FRAMES)
    mx0 = k4.mobile_x0(raw)
    out = Path(a.out)
    manifest = []
    for t in TIMES:
        i = round(t * k4.FPS)
        m = k4.full_matte(raw, i, 1.0)
        for f in films:
            png = out / "frame.png"
            out.mkdir(parents=True, exist_ok=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f["path"], "-vf", f"select=eq(n\\,{i})", "-frames:v", "1", str(png)], check=True)
            img = Image.open(png).convert("RGB")
            off = mx0 if f["portrait"] else 0
            for region, (x0, y0, x1, y1) in boxes(m, t, mx0, f["portrait"]).items():
                s = f["scale"]
                box = tuple(int(round(v)) for v in ((x0 - off) * s, y0 * s, (x1 - off) * s, y1 * s))
                if box[0] < 0 or box[2] > img.width:
                    continue
                dest = out / str(t) / region / f"{f['id']}.png"
                dest.parent.mkdir(parents=True, exist_ok=True)
                img.crop(box).save(dest)
                manifest.append({"t": t, "region": region, "film": f["id"], "file": str(dest.relative_to(out)).replace("\\", "/"), "w": box[2] - box[0], "h": box[3] - box[1]})
            png.unlink()
    (out / "crops.json").write_text(json.dumps(manifest, indent=1))
    print(len(manifest), "crops")


if __name__ == "__main__":
    main()

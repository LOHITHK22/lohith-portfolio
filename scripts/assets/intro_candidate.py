"""Turns a checkout into the candidate site ON A CI RUNNER ONLY: copies the chosen encodes into public/video/c/,
rewrites RENDITIONS and the poster srcsets in components/cinematic/introMedia.ts, and writes posters and end
stills from the candidate film. Never committed (the workflow builds and measures, then discards).

  python scripts/assets/intro_candidate.py --renders build/renders \
      --ladder "2160:av1-crf30,hevc-crf22,h264-crf20;1440:...;1080:...;portrait:..."
"""
import argparse, re, shutil, subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MEDIA = ROOT / "components/cinematic/introMedia.ts"
SIZE = {"2160": (3840, 2160), "1440": (2560, 1440), "1080": (1920, 1080), "portrait": (1080, 1920),
        # lite tiers reuse the 1080p and portrait renders at a lower quality, for slow connections only
        "lite": (1920, 1080), "lite-portrait": (1080, 1920)}
RENDER = {"lite": "1080", "lite-portrait": "portrait"}
# codecs strings for canPlayType, by size (levels: 1080p and portrait 4.0, 1440p 5.0, 2160p 5.1)
TYPE = {
    "av1": lambda h: f'video/webm; codecs="av01.0.{"12" if h in (1440, 2160) else "08"}M.08"',
    "hevc": lambda h: f'video/mp4; codecs="hvc1.1.6.L{153 if h == 2160 else 150 if h == 1440 else 120}.B0"',
    "h264": lambda h: f'video/mp4; codecs="avc1.6400{"33" if h == 2160 else "32" if h == 1440 else "28"}"',
    "vp9": lambda h: 'video/webm; codecs="vp9"',
}


def frame(video, t, out):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", str(video), "-frames:v", "1", str(out)], check=True)
    return Image.open(out).convert("RGB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--renders", required=True)
    ap.add_argument("--ladder", required=True)
    a = ap.parse_args()
    renders = Path(a.renders)
    dest = ROOT / "public/video/c"
    dest.mkdir(parents=True, exist_ok=True)
    lines, best = [], {}
    for part in a.ladder.split(";"):
        name, encs = part.split(":")
        w, h = SIZE[name]
        for enc in encs.split(","):
            src = next(renders.glob(f"**/a-{RENDER.get(name, name)}-{enc}.*"))
            shutil.copy(src, dest / src.name)
            codec = enc.split("-")[0]
            flags = (", portrait: true" if name.endswith("portrait") else "") + (", lite: true" if name.startswith("lite") else "")
            lines.append(f'  {{ src: "/video/c/{src.name}", type: \'{TYPE[codec](h)}\', width: {w}, height: {h}{flags} }},')
            if name in ("1080", "1440", "2160", "portrait"):
                best.setdefault(name, src)  # the first listed encode of each size feeds the posters
    text = MEDIA.read_text(encoding="utf-8")
    text = re.sub(r"(export const RENDITIONS: readonly Rendition\[\] = \[\n)(.*?)(\n\];)", lambda m: m.group(1) + "\n".join(lines) + m.group(3), text, flags=re.S)

    img = ROOT / "public/images/intro"
    tmp = ROOT / "build/poster.png"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    land = [n for n in ("1080", "1440", "2160") if n in best]
    first_set = []
    if land:
        # The poster shows for well under a second; above 2560 px it only competes with the film for bandwidth.
        p = frame(best[land[-1]], 0, tmp)
        for w in (1280, 1920, 2560):
            out = img / f"intro-desktop-first-{w}.webp"
            p.resize((w, w * 9 // 16), Image.LANCZOS).save(out, quality=85, method=6)
            first_set.append(f"/images/intro/{out.name} {w}w")
    if land:
        end = frame(best[land[-1]], 10.0, tmp)  # the end still for the fallback and the selector backdrop
        end.resize((1600, 900), Image.LANCZOS).save(img / "intro-desktop-end.webp", quality=88, method=6)
        end.resize((960, 540), Image.LANCZOS).save(img / "intro-desktop-end-960.webp", quality=88, method=6)
        text = text.replace('firstSrcSet: "/images/intro/intro-desktop-first.webp 1600w"', f'firstSrcSet: "{", ".join(first_set)}"')
    if "portrait" in best:
        p = frame(best["portrait"], 0, tmp)
        p.save(img / "intro-mobile-first-1080.webp", quality=88, method=6)
        text = text.replace('firstSrcSet: "/images/intro/intro-mobile-first.webp 608w"', 'firstSrcSet: "/images/intro/intro-mobile-first-1080.webp 1080w"')
        frame(best["portrait"], 10.0, tmp).resize((608, 1080), Image.LANCZOS).save(img / "intro-mobile-end.webp", quality=88, method=6)
    MEDIA.write_text(text, encoding="utf-8")
    print("\n".join(lines))
    print("posters:", first_set)


if __name__ == "__main__":
    main()

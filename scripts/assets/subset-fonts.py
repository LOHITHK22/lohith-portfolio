"""Subsets the self-hosted fonts (runs in CI: .github/workflows/asset-build.yml; needs fontTools + brotli).

Sources: assets/source/fonts/*.woff2 (the Google Fonts files, OFL; see app/fonts/README.md).
Output: app/fonts/<same name>.woff2, keeping only
  - the characters that appear anywhere in the site's source text (app, components, data, lib, content),
  - plus all of printable ASCII and Latin-1 and common punctuation, so text from the GitHub API or a
    visitor's question still renders in the face for any Western European language,
  - and, for variable faces, only the weight range the site uses (no 100-300 anywhere).
OpenType layout features are kept (kerning, ligatures, tabular figures). The subset is recomputed on
every run, so new copy with new characters is picked up.
"""
import io, json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets/source/fonts"
OUT = ROOT / "app/fonts"

# name: weight range kept (None for static fonts)
FONTS = {
    "anton-latin": None,
    "inter-latin-wght": (400, 900),
    "jetbrains-mono-latin-wght": (400, 700),
    "montserrat-latin-wght": (800, 900),
    "space-grotesk-latin-wght": (400, 700),
}


def site_chars():
    chars = set()
    for d in ("app", "components", "data", "lib", "content", "public/knowledge"):
        p = ROOT / d
        if not p.exists():
            continue
        for f in p.rglob("*"):
            if f.suffix in {".ts", ".tsx", ".md", ".mdx", ".json", ".css"} and f.is_file():
                chars |= set(f.read_text(encoding="utf-8", errors="ignore"))
    base = set(chr(c) for c in range(0x20, 0x7F)) | set(chr(c) for c in range(0xA0, 0x100))
    punct = set("‐‑‒–—‘’‚“”„†‡•…‰′″‹›€™←↑→↓−∕·")
    keep = {c for c in chars | base | punct if ord(c) >= 0x20}
    return sorted(ord(c) for c in keep)


def main():
    unicodes = site_chars()
    report = {"codepoints": len(unicodes), "fonts": {}}
    for name, wght in FONTS.items():
        src = SRC / f"{name}.woff2"
        font = TTFont(str(src))
        if wght and "fvar" in font:
            font = instancer.instantiateVariableFont(font, {"wght": wght})
            buf = io.BytesIO()  # reload: subsetting a freshly instanced font trips over lazily loaded tables
            font.save(buf)
            buf.seek(0)
            font = TTFont(buf)
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = ["*"]
        opts.name_IDs = ["*"]
        opts.notdef_outline = True
        # Hinting is kept: Windows at 100% scaling still uses it, so dropping it would change rendering there.
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=unicodes)
        sub.subset(font)
        out = OUT / f"{name}.woff2"
        font.flavor = "woff2"
        font.save(str(out))
        report["fonts"][name] = {"before": src.stat().st_size, "after": out.stat().st_size}
    print(json.dumps(report, indent=2))
    (ROOT / "build").mkdir(exist_ok=True)
    (ROOT / "build/font-report.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

"""Makes ios/Data/fonts/*.ttf from the website's own fonts/*.woff2, because iPhone apps can't read woff2.
Needs: pip install fonttools brotli. Run again only when the website's fonts change."""
from pathlib import Path
from fontTools.ttLib import TTFont

here = Path(__file__).resolve().parent
site, out = here.parent.parent / "fonts", here.parent / "Data" / "fonts"
NAMES = {"public-sans-latin-400-normal": ("Public Sans", "Regular"), "public-sans-latin-600-normal": ("Public Sans", "SemiBold"),
         "source-serif-4-latin-600-normal": ("Source Serif 4", "SemiBold"), "ibm-plex-mono-latin-500-normal": ("IBM Plex Mono", "Medium")}
out.mkdir(parents=True, exist_ok=True)
for file, (family, weight) in NAMES.items():
    f = TTFont(site / f"{file}.woff2"); f.flavor = None
    ps = f"{family.replace(' ', '')}-{weight}"
    # the names the app asks for, the same in every file; the license lines stay as they are
    for i, text in {1: f"{family} {weight}", 2: "Regular", 4: f"{family} {weight}", 6: ps, 16: family, 17: weight}.items():
        f["name"].setName(text, i, 3, 1, 0x409)
    f.save(out / f"{ps}.ttf"); print(ps, (out / f"{ps}.ttf").stat().st_size, [str(f["name"].getDebugName(i))[:60] for i in (0, 13)], f.sfntVersion.encode())

#!/usr/bin/env python3
"""Build the career-aid app icon (D.9).

Writes icon.svg (the master: the "ca" monogram as outlined paths, no font needed)
and the raster files electron-builder reads from apps/desktop/build/ (M0.11 copies them):

  build/icon.png         1024 px, macOS/Windows fallback and the README
  build/icon.ico         Windows: 16, 24, 32, 48, 64, 128, 256 px
  build/icon.icns        macOS: 16 … 1024 px
  build/icons/NxN.png    Linux: one PNG per size (the file name carries the size)

Needs: Python 3 with fontTools and Pillow, and the Typst CLI (decision 0006) to draw the SVG
at each size. Usage: python3 docs/design/icon/build.py
"""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

HERE = Path(__file__).resolve().parent
FONT = HERE.parent / "templates" / "fonts" / "Inter-Bold.ttf"
OUT = HERE / "build"

# Design tokens (docs/design/tokens.json): accent and its foreground in light mode.
ACCENT = "#4F5BD5"
ON_ACCENT = "#FFFFFF"

CANVAS = 1024
MARGIN = 64  # transparent edge, so the tile doesn't touch neighbours in docks and launchers
TILE = CANVAS - 2 * MARGIN
RADIUS = round(TILE * 6 / 26)  # same ratio as the sidebar mark: 26 px tile, radius-sm 6 px
TEXT = "ca"
TEXT_WIDTH = 0.62 * TILE  # monogram width as a share of the tile

LINUX_SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
ICNS_SIZES = [16, 32, 64, 128, 256, 512, 1024]


def monogram_path() -> str:
    """The TEXT glyphs as one SVG path, scaled and centred on the tile."""
    font = TTFont(FONT)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    names = [cmap[ord(ch)] for ch in TEXT]

    # Lay the glyphs out in font units (no kerning pair applies to "ca" in Inter) and measure them.
    bounds = BoundsPen(glyphs)
    x = 0
    for name in names:
        glyphs[name].draw(TransformPen(bounds, (1, 0, 0, 1, x, 0)))
        x += glyphs[name].width
    x_min, y_min, x_max, y_max = bounds.bounds

    # Scale to TEXT_WIDTH, flip y (fonts point up, SVG points down) and centre the ink box.
    scale = TEXT_WIDTH / (x_max - x_min)
    dx = CANVAS / 2 - scale * (x_min + x_max) / 2
    dy = CANVAS / 2 + scale * (y_min + y_max) / 2

    svg = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
    x = 0
    for name in names:
        glyphs[name].draw(TransformPen(svg, (scale, 0, 0, -scale, dx + scale * x, dy)))
        x += glyphs[name].width
    return svg.getCommands()


def write_svg() -> Path:
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {CANVAS} {CANVAS}" width="{CANVAS}" height="{CANVAS}">
  <title>career-aid</title>
  <rect x="{MARGIN}" y="{MARGIN}" width="{TILE}" height="{TILE}" rx="{RADIUS}" fill="{ACCENT}"/>
  <path fill="{ON_ACCENT}" d="{monogram_path()}"/>
</svg>
"""
    path = HERE / "icon.svg"
    path.write_text(svg)
    return path


def main() -> None:
    svg = write_svg()
    (OUT / "icons").mkdir(parents=True, exist_ok=True)

    pngs: dict[int, Path] = {}
    with tempfile.TemporaryDirectory() as tmp:
        # A 1 in page compiled at N ppi is N × N px. Typst reads the image next to the .typ file.
        work = Path(tmp)
        (work / svg.name).write_bytes(svg.read_bytes())
        doc = work / "icon.typ"
        doc.write_text(
            "#set page(width: 1in, height: 1in, margin: 0pt, fill: none)\n"
            f'#image("{svg.name}", width: 100%)\n'
        )
        for size in sorted(set(LINUX_SIZES + ICO_SIZES + ICNS_SIZES)):
            dest = OUT / "icons" / f"{size}x{size}.png"
            subprocess.run(["typst", "compile", "--ppi", str(size), str(doc), str(dest)], check=True)
            with Image.open(dest) as im:
                assert im.size == (size, size), f"{dest.name} is {im.size}"
            pngs[size] = dest

    (OUT / "icon.png").write_bytes(pngs[1024].read_bytes())

    images = {size: Image.open(pngs[size]).convert("RGBA") for size in pngs}
    images[256].save(
        OUT / "icon.ico",
        sizes=[(s, s) for s in ICO_SIZES],
        append_images=[images[s] for s in ICO_SIZES if s != 256],
    )
    images[1024].save(
        OUT / "icon.icns",
        append_images=[images[s] for s in ICNS_SIZES if s != 1024],
    )
    for name in ("icon.png", "icon.ico", "icon.icns"):
        print(f"{name:10} {(OUT / name).stat().st_size:>8} bytes")


if __name__ == "__main__":
    main()

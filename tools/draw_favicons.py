"""Regenerate the favicon and touch icon assets with Pillow and PyMuPDF."""

from io import BytesIO
from pathlib import Path
import re
from xml.etree import ElementTree as ET

from PIL import Image
import pymupdf


ROOT = Path(__file__).resolve().parents[1]
ICONS = ROOT / "res/icons"
SVG = "{http://www.w3.org/2000/svg}"
BLUE = "#597da3"
SQUARE = "M2.3 0H13.7C15.07 0 16 .93 16 2.3V13.7C16 15.07 15.07 16 13.7 16H2.3C.93 16 0 15.07 0 13.7V2.3C0 .93 .93 0 2.3 0Z"


def render(body, width, height, scale=1):
    source = f'<svg xmlns="{SVG[1:-1]}" width="{width}" height="{height}">{body}</svg>'
    with pymupdf.open("svg", source.encode()) as doc:
        pix = doc[0].get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=True)
        return Image.open(BytesIO(pix.tobytes("png"))).copy()


def main():
    head = ET.parse(ICONS / "head_icons.svg").getroot()
    vk = head.find(f"{SVG}path").get("d")
    logo = ET.parse(ROOT.parents[1] / "Web/static/img/logo.svg").getroot()
    # The first subpath is the original logo's tile, not part of the O.
    _, letter = re.split(r"(?<=z)\s+(?=M )", logo.find(f".//{SVG}path").get("d"), maxsplit=1)
    glyphs = {
        "default": (vk, "translate(3 -28.5) scale(.3125)"),
        "ovk": (letter, "translate(9.27 -1.6) scale(.0845)"),
    }

    def tile(name):
        glyph, transform = glyphs[name]
        return (
            f'<path fill="{BLUE}" d="{SQUARE}"/>'
            f'<path fill="#fff" fill-rule="evenodd" transform="{transform}" d="{glyph}"/>'
        )

    for name in glyphs:
        image = render(tile(name), 16, 16, scale=64)
        sizes = (16, 24, 32, 48, 64, 72, 96, 128, 256)
        frames = [image.resize((s, s), Image.Resampling.LANCZOS) for s in sizes]
        frames[-1].save(ICONS / f"{name}.ico", sizes=[frame.size for frame in frames], append_images=frames[:-1])
        image.resize((180, 180), Image.Resampling.LANCZOS).save(ICONS / f"{name}_touch.png", optimize=True)


if __name__ == "__main__":
    main()

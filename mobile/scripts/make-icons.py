"""Draws the Android icons from img/safri-icon-512.png. Run again only when the logo changes: python mobile/scripts/make-icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

SITE = Path(__file__).resolve().parents[2]
RES = SITE / "mobile/android/app/src/main/res"
BACK = (19, 58, 55)                      # the icon's own green, also in values/colors.xml
ART_DP = 62                              # the 512 px picture's width on Android's 108 dp canvas: all of the drawing stays in the round safe area
DENSITY = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

logo = Image.open(SITE / "img/safri-icon-512.png").convert("RGBA")
# the drawing without its dark ground: everything clearly brighter than the ground stays
green = logo.getchannel("G").point(lambda v: max(0, min(255, round((v - 85) * 255 / 50))))
art = logo.copy()
art.putalpha(Image.composite(green, Image.new("L", logo.size, 0), logo.getchannel("A")))
ImageDraw.Draw(edge := Image.new("L", logo.size, 0)).rounded_rectangle((12, 12, 499, 499), 90, fill=255)   # drop the bright rim
art.putalpha(Image.composite(art.getchannel("A"), Image.new("L", logo.size, 0), edge))


def canvas(px, picture, ground=None):
    out = Image.new("RGBA", (px, px), ground or (0, 0, 0, 0))
    w = round(px * ART_DP / 108)
    out.alpha_composite(picture.resize((w, w), Image.LANCZOS), ((px - w) // 2,) * 2)
    return out


mono = Image.new("RGBA", logo.size, (255, 255, 255, 0))
mono.putalpha(art.getchannel("A"))
for name, k in DENSITY.items():
    folder = RES / f"mipmap-{name}"
    canvas(round(108 * k), art).save(folder / "ic_launcher_foreground.png", optimize=True)
    canvas(round(108 * k), mono).save(folder / "ic_launcher_monochrome.png", optimize=True)

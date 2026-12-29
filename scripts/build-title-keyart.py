"""The title's pictures (docs/PLAN-AVANT-JEU-AAA.md) from the key art the game rendered (scripts/title-keyart.ts →
remote-results/keyart/<name>.png, 2560 x 1440, the subject in the middle): behind the pages, 1920 x 1080, the subject to the right of
the menu; the ways to play's cards, 720 x 960. All webp, in assets/title/.
usage: python3 scripts/build-title-keyart.py [name,name…]   (Pillow)"""
import glob
import os
import sys

from PIL import Image

SRC, OUT = "remote-results/keyart", "assets/title"
only = set(sys.argv[1].split(",")) if len(sys.argv) > 1 else None
# (a picture's file in assets/title: its name, or this one — whose card it is too)
CARDS = {
    "mode-plane": "mode-plane",
    "mode-airport": "mode-airport",
    "mode-drone": "mode-drone",
    "mode-ship": "mode-ship",
    "mode-free": "mode-free",
}
# (the nights, lifted a little: seen under the menu's shade)
GAIN = {"at-carrier-night": 0.7, "hour-night": 0.72}
# (the subject's middle in the render, when it is not the picture's own; and where the wide picture puts it)
# (mode-ship.png: a view of the Ranger's film — scripts/title-turntables.ts, view 160 —, scaled up)
# (mode-drone.png: scripts/title-art.ts at ART_W=2560 ART_H=1440; mode-free.png: __bh.captureScenes of the film's close pass, 2560 × 1440.
# On foot keeps October's: the same place taken again stood too close to the astronaut)
AT = {"mode-ship": (0.57, 0.66), "mode-drone": (0.56, 0.67), "mode-free": (0.34, 0.4)}


def crop(im, w, h, cx, tx, cy=0.5):
    """w x h of the picture, its point cx (a share of the width) put at tx of the crop"""
    W, H = im.size
    x = min(max(round(cx * W - tx * w), 0), W - w)
    y = min(max(round((H - h) * cy), 0), H - h)
    return im.crop((x, y, x + w, y + h))


# (a way to play's picture that is another's too)
SAME = {"mode-plane": "at-hyeres"}
total = 0
for name in sorted({os.path.basename(p)[:-4] for p in glob.glob(f"{SRC}/*.png")} | set(SAME)):
    path = f"{SRC}/{SAME.get(name, name)}.png"
    if not os.path.exists(path):
        continue
    if only and name not in only:
        continue
    im = Image.open(path).convert("RGB")
    if name in GAIN:
        im = im.point(lambda v: min(255, round(255 * (v / 255) ** GAIN[name])))
    if im.size != (2560, 1440):
        im = im.resize((2560, 1440), Image.LANCZOS)
    cx, tx = AT.get(name, (0.5, 0.64))
    # (2000 wide keeps the subject at 0.64 without leaving the picture)
    wide = crop(im, 2000, 1125, cx, tx, 0.5).resize((1920, 1080), Image.LANCZOS)
    # (the places and the airports: left out of the GitHub Pages site — src/ui/title/far.ts)
    folder = "assets/far/far-" if name.startswith(("at-", "field-")) else f"{OUT}/"
    out = f"{folder}{CARDS.get(name, name)}{'-wide' if name in CARDS else ''}.webp"
    wide.save(out, "WEBP", quality=73, method=6)
    total += os.path.getsize(out)
    print(out, os.path.getsize(out) // 1024, "KB")
    if name in CARDS:
        card = f"{OUT}/{CARDS[name]}-card.webp"
        crop(im, 1080, 1440, cx, 0.5).resize((720, 960), Image.LANCZOS).save(card, "WEBP", quality=73, method=6)
        total += os.path.getsize(card)
        print(card, os.path.getsize(card) // 1024, "KB")
print(f"{total / 1e6:.1f} MB")

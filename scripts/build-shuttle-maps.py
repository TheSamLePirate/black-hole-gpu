"""
The shuttle's texture layers (docs/PLAN-NAVETTE-HELICOPTERES.md, N1), from FlightGear's SpaceShuttle (see build-shuttle.py):

  python scripts/build-shuttle-maps.py [path/to/SpaceShuttle]      (Pillow, numpy, scipy; magick and basisu on the PATH)

Three layers of 4096²: 0 and 1 the orbiter's skin, 8192 × 4096 cut in two (spstob_1_hd.dds, 16384 × 8192, by Wolf — stored upside
down —, halved); 2 the atlas (scripts/shuttle/atlas.py: tank, booster, arm, antenna). Each a colour map (sRGB) and a normal map made from
it: the seams between the tiles and the blankets, darker than what they part, are the relief. KTX2 as the A320's (UASTC, RDO, Zstandard,
mip-mapped), the six made side by side.
"""
import os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT + "/scripts/shuttle")
from atlas import CELLS, SIZE  # noqa: E402

FG = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/SpaceShuttle")
MOD = FG + "/Models"
WORK = os.path.expanduser("~/Documents/DEV/fg-appareils/work/shuttle")
OUT = ROOT + "/assets/shuttle"
os.makedirs(WORK, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
SKIN = WORK + "/skin.png"
if not os.path.exists(SKIN):
    subprocess.run(["magick", MOD + "/spstob_1_hd.dds[0]", "-flip", "-resize", "8192x4096!", "-alpha", "off", "-define", "png:compression-level=1", SKIN], check=True)
skin = np.asarray(Image.open(SKIN).convert("RGB")).copy()
# (the OMS pods' front face reads the black gutter left of their patch: the patch's own edge carried over it)
skin[2290:2802, :26] = skin[2290:2802, 28:29]

at = Image.new("RGB", (SIZE, SIZE), (128, 128, 128))
for name, (x, y, w, h, n) in CELLS.items():
    im = next(Image.open(p).convert("RGB") for p in (f"{MOD}/{name}", f"{MOD}/PayloadBay/{name}", f"{MOD}/PayloadBay/KU-Antenna/{name}", f"{MOD}/PayloadBay/HST/{name}") if os.path.exists(p))
    row = Image.new("RGB", (int(np.ceil(im.width * n)), im.height))
    for k in range(int(np.ceil(n))):
        row.paste(im, (k * im.width, 0))
    at.paste(row.resize((w, h), Image.LANCZOS), (x, y))


def relief(a, gain):
    """A normal map from the dark seams of a colour map (+y up the image, as the A320's)."""
    lum = a.astype(np.float32) @ np.array([0.2126, 0.7152, 0.0722], np.float32) / 255
    h = np.clip(lum - ndimage.gaussian_filter(lum, 6), -0.12, 0.03)  # (seams, not the paint's own edges)
    h = ndimage.gaussian_filter(h, 0.7)
    gy, gx = np.gradient(h)
    n = np.stack([-gx * gain, gy * gain, np.ones_like(h)], 2)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return np.clip(n * 127.5 + 128, 0, 255).astype(np.uint8)


layers = [skin[:, :4096], skin[:, 4096:], np.asarray(at)]
rn = relief(skin, 6.0)
normals = [rn[:, :4096], rn[:, 4096:], relief(layers[2], 3.0)]


def ktx(job):
    kind, k, a = job
    png = f"{WORK}/{kind}-{k}.png"
    Image.fromarray(a).save(png, compress_level=1)
    out = f"{OUT}/shuttle-{kind}-{k}.ktx2"
    rdo = "2.0" if kind == "albedo" else "3.0"
    subprocess.run(["basisu", "-uastc", "-uastc_level", "1", "-uastc_rdo_l", rdo, "-ktx2", "-ktx2_zstandard_level", "18", "-mipmap", *(["-normal_map"] if kind == "normal" else []), "-output_file", out, png], check=True, stdout=subprocess.DEVNULL)
    return f"{out} {os.path.getsize(out) / 1e6:.1f} MB"


ONLY = [w for w in os.environ.get("ONLY", "").split(",") if w]  # (what to make again: albedo-0, normal-2…; all)
jobs = [("albedo", k, a) for k, a in enumerate(layers)] + [("normal", k, a) for k, a in enumerate(normals)]
with ThreadPoolExecutor(3) as ex:
    for line in ex.map(ktx, [j for j in jobs if not ONLY or f"{j[0]}-{j[1]}" in ONLY]):
        print(line, flush=True)

"""
The EC130's texture layers (docs/PLAN-NAVETTE-HELICOPTERES.md, H8) → assets/ec130/ec130-{albedo,normal}-{0,1}.ktx2, 4096² each:

  python scripts/build-ec130-maps.py [path/to/ec130]     (Pillow, numpy, scipy; basisu on the PATH; after build-ec130.py)

Layer 0 the whole craft's paint, 1 the inside (scripts/heli/ec130_layers.py). The house's livery is painted here in the craft's own space — each
texel's place on the hull read off assets/ec130/ec130.bin —: the sightseeing craft, a deep red under a pearl white, a gold edge between them that
rises from the nose to the fin, a gold ring round its Fenestron as on the H145. Of the source's liveries only the seams, the grilles and the
hatches are kept: what several of them have in common, whatever their paint. The normals from those seams.
"""
import gzip, json, os, sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT + "/scripts/heli", ROOT + "/scripts/h145"]
from ec130_layers import CELLS, SIZE  # noqa: E402
from layers import SWATCH  # noqa: E402
from paint import encode, lum, places, relief, rgb, smooth, stamp, up  # noqa: E402

MOD = (sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec130")) + "/Models"
WORK = os.path.expanduser("~/Documents/DEV/fg-appareils/work/ec130")
OUT = ROOT + "/assets/ec130"
os.makedirs(WORK, exist_ok=True)


def shade():
    """The seams and the black hatches over the paint: each livery's light over its own flat paint's nearby, the median of them."""
    out = []
    for f in ("FLIGHTGEAR.png", "Liveries_ec130t2/N11EQ.png", "Liveries_ec130t2/HB-ZAZ.png", "Liveries_ec130t2/N872MH.png", "Liveries_ec130t2/N832GC.png", "Liveries_ec130t2/N836GC.png", "Liveries_ec130t2/N127LG.png"):
        l = lum(rgb(f"{MOD}/{f}"))
        flat = ndimage.median_filter(l[::2, ::2], size=23)
        flat = np.asarray(Image.fromarray(flat).resize(l.shape[::-1], Image.BILINEAR))
        out.append(np.clip((l + 12) / (np.maximum(flat, 0) + 12), 0.05, 1.3))
    return np.median(np.stack(out), 0)


SHADE = shade()
raw = gzip.decompress(open(f"{OUT}/ec130.bin", "rb").read())
swatches = json.load(open(f"{OUT}/rig.json"))["swatches"]
at, nm = places(raw, 100, SIZE)

PEARL, RED, GOLD, DARK = (np.array(c, np.float32) for c in ((236, 235, 231), (124, 12, 22), (224, 164, 62), (22, 23, 26)))


def livery(at, nm):
    """The house's paint at each place (ship frame: z to the nose, y up)."""
    z, y = at[..., 2], at[..., 1]
    # the line: from under the nose, level along the doors, then up over the boom to the fin
    s = smooth(-z, -1.6, 3.4)
    line = 0.52 + 0.1 * smooth(-z, -3.2, -1.2) + 1.35 * s**2.2
    d = y - line
    red = 1 - smooth(d, -0.012, 0.012)
    # (the fin and the boom's end, red whole)
    red = np.maximum(red, smooth(-z, 4.9, 5.0))
    p = PEARL + (RED * (0.86 + 0.3 * smooth(y, 0.2, 3.0)[..., None]) - PEARL) * red[..., None]
    fore = 1 - smooth(-z, 4.85, 4.95)
    edge = np.exp(-(((d - 0.03) / 0.022) ** 10)) * fore
    thin = np.exp(-(((d - 0.09) / 0.007) ** 4)) * fore
    # the Fenestron's rings: round its duct, off (z, y) = (−6.396, 1.402)
    r = np.hypot(z + 6.396, y - 1.402)
    side = smooth(np.abs(nm[..., 0]), 0.08, 0.2)
    ring = np.exp(-(((r - 0.62) / 0.026) ** 12)) * side + 0.75 * np.exp(-(((r - 0.695) / 0.008) ** 4)) * side
    g = np.clip(edge + 0.9 * thin + ring, 0, 1)[..., None]
    return p * (1 - g) + GOLD * g


# ---- layer 0
known = np.isfinite(at[..., 0])
p = np.where(known[..., None], livery(np.nan_to_num(at), nm), PEARL)
# (the skids, their struts, their steps: a satin black)
x, y = np.abs(at[..., 0]), at[..., 1]
low = known & ((y < 0.02) | ((x > 0.75) & (y < 0.12)) | ((x > 1.055) & (y < 0.42)))
p[low & (at[..., 2] > -3)] = (30, 31, 33)
stamp(p, at, nm, "KERR TOUR", 0.19, 0.4, 0.34, PEARL)
stamp(p, at, nm, "F-HTOU", 0.15, -3.55, 1.12, PEARL, 0.03)
i = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
p = p[i[0], i[1]]
sh = np.asarray(Image.fromarray(SHADE.astype(np.float32)).resize((SIZE, SIZE), Image.BICUBIC))
# (what is left of the operators' names under the median is lighter than any seam: out)
sh = np.where(sh > 0.8, 1.0, sh)
hole = smooth(-sh, -0.42, -0.2)[..., None]
a0 = p * np.clip(sh, 0.3, 1.1)[..., None] * (1 - hole) + DARK * hole
n0 = relief(sh, 9.0)
# ---- layer 1
l1 = Image.new("RGB", (SIZE, SIZE), (110, 110, 112))
for name, (x, y, w, h) in CELLS.items():
    q = next(q for q in (f"{MOD}/{name}", f"{MOD}/People/{name}") if os.path.exists(q))
    l1.paste(Image.open(q).convert("RGB").resize((w, h), Image.LANCZOS), (x, y))
d = ImageDraw.Draw(l1)
for k, c in enumerate(swatches):
    x, y = (k % 128) * SWATCH, SIZE - (k // 128 + 1) * SWATCH
    d.rectangle((x, y, x + SWATCH - 1, y + SWATCH - 1), fill=tuple(c))
a1 = np.asarray(l1).astype(np.float32)
n1 = np.full((SIZE, SIZE, 3), (128, 128, 255), np.uint8)
encode([("albedo", 0, a0), ("albedo", 1, a1), ("normal", 0, n0), ("normal", 1, n1)], WORK, f"{OUT}/ec130")

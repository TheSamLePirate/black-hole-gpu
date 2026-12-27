"""
The H145's texture layers (docs/PLAN-NAVETTE-HELICOPTERES.md, H1) → assets/h145/h145-{albedo,normal}-{0,1,2}.ktx2, 4096² each:

  python scripts/build-h145-maps.py [path/to/ec145-archive]     (Pillow, numpy, scipy; basisu on the PATH; after build-h145.py)

Layer 0 the fuselage's paint, 1 the inside (scripts/h145/layers.py), 2 the tail boom's and the skids'. The house's livery is painted here in
the craft's own space — each texel's place on the hull read off assets/h145/h145.bin —, so its line runs from the nose to the fin across both
images: white over a deep-space blue, a gold edge between them, a gold ring round the Fenestron as an accretion disc round its hole. Of the
source's liveries only the seams, the rivets, the grilles and the soot are kept: what several of them have in common, whatever their paint
(their operators' colours, names and badges are left out). The normals from those seams.
"""
import gzip, json, os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT + "/scripts/h145")
from layers import CELLS, SIZE, SWATCH  # noqa: E402

MOD = (sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec145-archive")) + "/Models"
WORK = os.path.expanduser("~/Documents/DEV/fg-appareils/work/h145")
OUT = ROOT + "/assets/h145"
os.makedirs(WORK, exist_ok=True)
FONT = ROOT + "/assets/a320/fonts"
rgb = lambda p: np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
lum = lambda a: a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
up = lambda a, n: np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((n, n), Image.LANCZOS)).astype(np.float32)

# ---------------------------------------------------------------------------- what the liveries have in common, over their paint
def common(kind, names):
    """The shade over the paint: each livery's light over its own flat paint's (its most frequent colour nearby), the median of them."""
    out = []
    for n in names:
        im = rgb(f"{MOD}/liveriesH/{n}/{n}{kind}.png")
        l = lum(im)
        small = np.asarray(Image.fromarray(l.astype(np.uint8)).resize((256, 256), Image.NEAREST))
        flat = ndimage.percentile_filter(small, 50, size=17).astype(np.float32)
        flat = np.asarray(Image.fromarray(flat).resize((2048, 2048), Image.BILINEAR))
        out.append(np.clip(l / np.maximum(flat, 8), 0.05, 1.35))
    return np.median(np.stack(out), 0)


SHADE0 = common("", ("Airbus", "MMES", "SAS", "REGA", "RAF_DHFS"))
SHADE2 = common("Ht", ("Airbus", "MMES", "SAS", "REGA", "Qinetiq"))

# ---------------------------------------------------------------------------- where each texel is on the craft
raw = gzip.decompress(open(f"{OUT}/h145.bin", "rb").read())
_, nv, ni = struct.unpack("<3I", raw[4:16])
nj = struct.unpack("<I", raw[40:44])[0]
V = np.frombuffer(raw, np.float32, nv * 10, 44 + nj).reshape(-1, 10)
I = np.frombuffer(raw, np.uint32, ni, 44 + nj + nv * 40).reshape(-1, 3)
swatches = json.load(open(f"{OUT}/rig.json"))["swatches"]


def places(mat, n):
    """→ (n, n, 3) the ship-frame place under each texel (NaN: none), (n, n, 3) its normal."""
    at = np.full((n, n, 3), np.nan, np.float32)
    nm = np.zeros((n, n, 3), np.float32)
    for t in I[V[I[:, 0], 6].round() == mat]:
        q = V[t, 8:10] * n
        lo = np.maximum(np.floor(q.min(0) - 1.5), 0).astype(int)
        hi = np.minimum(np.ceil(q.max(0) + 1.5), n).astype(int)
        if (hi <= lo).any():
            continue
        d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[1, 1] - q[0, 1]) * (q[2, 0] - q[0, 0])
        if abs(d) < 1e-6:
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
        b = ((x - q[0, 0]) * (q[2, 1] - q[0, 1]) - (y - q[0, 1]) * (q[2, 0] - q[0, 0])) / d
        c = ((q[1, 0] - q[0, 0]) * (y - q[0, 1]) - (q[1, 1] - q[0, 1]) * (x - q[0, 0])) / d
        a = 1 - b - c
        e = 1.5 / max(np.sqrt(abs(d)), 1)
        ok = (a >= -e) & (b >= -e) & (c >= -e)
        yy, xx = (y[ok] - 0.5).astype(int), (x[ok] - 0.5).astype(int)
        w = np.stack([a[ok], b[ok], c[ok]], 1)
        at[yy, xx] = w @ V[t, :3]
        nm[yy, xx] = w @ V[t, 3:6]
    return at, nm


WHITE, NAVY, GOLD, DARK = (np.array(c, np.float32) for c in ((232, 234, 236), (14, 26, 62), (222, 158, 58), (22, 23, 26)))
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
font = lambda s: ImageFont.truetype(next(p for p in (f"{FONT}/Jost.ttf", "/System/Library/Fonts/Supplemental/Futura.ttc", "/System/Library/Fonts/Helvetica.ttc") if os.path.exists(p)), s)


def word(text, h, px=400):
    """A word's picture: its height `h` [m]; → (mask, metres a pixel)."""
    f = font(int(h * px * 1.38))
    b = f.getbbox(text)
    im = Image.new("L", (b[2] - b[0] + 8, b[3] - b[1] + 8), 0)
    ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), text, font=f, fill=255)
    return np.asarray(im).astype(np.float32) / 255, h / (b[3] - b[1])


def stamp(paint, at, nm, text, h, z0, y0, colour, slope=0.0):
    """A word on both sides, read from the nose to the tail on the left side, from the tail to the nose on the right: its middle at (y0, z0)."""
    m, k = word(text, h)
    for side in (1, -1):
        # (seen from the left the nose is on the left)
        u = (z0 - at[..., 2]) * side / k + m.shape[1] / 2
        v = (y0 + slope * (z0 - at[..., 2]) - at[..., 1]) / k + m.shape[0] / 2
        on = (nm[..., 0] * side > 0.25) & np.isfinite(at[..., 0])
        a = ndimage.map_coordinates(m, [np.where(on, v, -9), np.where(on, u, -9)], order=1, mode="constant")
        paint[:] = paint * (1 - a[..., None]) + colour * a[..., None]


def livery(at, nm):
    """The house's paint at each place (ship frame: z to the nose, y up)."""
    z, y, x = at[..., 2], at[..., 1], at[..., 0]
    # the line: low under the nose, up behind the doors, over the boom
    s = smooth(-z, -3.4, 2.6)
    line = 0.18 + 0.12 * smooth(-z, -3.6, -1.0) + 1.62 * s**2.6
    d = y - line  # (over it: white)
    w = 0.012
    blue = 1 - smooth(d, -w, w)
    blue = np.maximum(blue, smooth(-z, 2.45, 2.55))
    p = WHITE + (NAVY * (0.8 + 0.5 * smooth(y, 0.0, 3.4)[..., None]) - WHITE) * blue[..., None]
    edge = np.exp(-(((d - 0.028) / 0.02) ** 10)) * (1 - smooth(-z, 2.45, 2.55))
    thin = np.exp(-(((d - 0.085) / 0.007) ** 4)) * (1 - smooth(-z, 2.45, 2.55))
    # the Fenestron's rings: round its duct, off (z, y) = (−6.748, 1.858)
    r = np.hypot(z + 6.748, y - 1.858)
    side = smooth(np.abs(nm[..., 0]), 0.08, 0.2)
    ring = np.exp(-(((r - 0.68) / 0.028) ** 12)) * side + 0.75 * np.exp(-(((r - 0.76) / 0.008) ** 4)) * side
    g = np.clip(edge + 0.9 * thin + ring, 0, 1)[..., None]
    return p * (1 - g) + GOLD * g


def painted(shade, mat, n, words):
    at, nm = places(mat, n)
    known = np.isfinite(at[..., 0])
    p = np.where(known[..., None], livery(np.nan_to_num(at), nm), WHITE)
    for w in words:
        stamp(p, np.where(known[..., None], at, np.nan), nm, *w)
    # (its edges carried out over what no face shows, for the mip maps)
    i = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
    p = p[i[0], i[1]]
    sh = np.asarray(Image.fromarray(shade.astype(np.float32)).resize((n, n), Image.BICUBIC))
    return p, sh, known


def relief(shade, gain):
    h = np.clip(shade - ndimage.gaussian_filter(shade, 7), -0.25, 0.08)
    h = ndimage.gaussian_filter(h, 0.8)
    gy, gx = np.gradient(h)
    v = np.stack([-gx * gain, gy * gain, np.ones_like(h)], 2)
    v /= np.linalg.norm(v, axis=2, keepdims=True)
    return np.clip(v * 127.5 + 128, 0, 255).astype(np.uint8)


# ---- layer 0
p0, s0, k0 = painted(SHADE0, 100, SIZE, [("KERR", 0.27, 1.55, 0.6, NAVY, -0.03)])
# (what the source painted black — the grilles, the windows' panes, the exhausts — is black on every paint)
hole = smooth(-s0, -0.42, -0.2)[..., None]
a0 = p0 * np.clip(s0, 0.3, 1.12)[..., None] * (1 - hole) + DARK * hole
# (the images inside it that are no paint — its floor, the pedestal's panels —: the source's own, where the hull is not)
src = up(rgb(f"{MOD}/liveriesH/Airbus/Airbus.png"), SIZE)
n0 = relief(s0, 9.0)
# ---- layer 1
l1 = Image.new("RGB", (SIZE, SIZE), (110, 110, 112))
for name, (x, y, w, h) in CELLS.items():
    q = next(q for q in (f"{MOD}/{name}", f"{MOD}/Divers/Seats/{name}") if os.path.exists(q))
    im = Image.open(q).convert("RGB")
    if name == "seat.png":  # (the cabin's seats: a dark grey cloth, not the source's bright blue)
        im = Image.fromarray(np.clip(18 + 0.42 * lum(np.asarray(im).astype(np.float32))[..., None] * np.array([1, 1.02, 1.08]), 0, 255).astype(np.uint8))
    l1.paste(im.resize((w, h), Image.LANCZOS), (x, y))
d = ImageDraw.Draw(l1)
for k, c in enumerate(swatches):
    x, y = (k % 128) * SWATCH, SIZE - (k // 128 + 1) * SWATCH
    d.rectangle((x, y, x + SWATCH - 1, y + SWATCH - 1), fill=tuple(c))
a1 = np.asarray(l1).astype(np.float32)
n1 = np.full((SIZE, SIZE, 3), (128, 128, 255), np.uint8)
# ---- layer 2
H = SIZE // 2
p2, s2, k2 = painted(SHADE2, 103, SIZE, [("F-HKER", 0.125, -3.9, 1.735, WHITE, 0.0)])
half = lambda a: np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((H, H), Image.LANCZOS)).astype(np.float32)
a2 = np.full((SIZE, SIZE, 3), 40, np.float32)
a2[:H, :H] = half(p2 * np.clip(s2, 0.4, 1.12)[..., None])
a2[:H, H:] = (38, 40, 43)
n2 = np.zeros((SIZE, SIZE, 3), np.uint8)
n2[:] = (128, 128, 255)
n2[:H, :H] = relief(np.asarray(Image.fromarray(s2.astype(np.float32)).resize((H, H), Image.BILINEAR)), 7.0)


def ktx(job):
    kind, k, a = job
    png = f"{WORK}/{kind}-{k}.png"
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(png, compress_level=1)
    if os.environ.get("PNG"):
        return png
    out = f"{OUT}/h145-{kind}-{k}.ktx2"
    subprocess.run(["basisu", "-uastc", "-uastc_level", "1", "-uastc_rdo_l", "2.0" if kind == "albedo" else "3.0", "-ktx2", "-ktx2_zstandard_level", "18", "-mipmap", *(["-normal_map"] if kind == "normal" else []), "-output_file", out, png], check=True, stdout=subprocess.DEVNULL)
    return f"{out} {os.path.getsize(out) / 1e6:.1f} MB"


jobs = [("albedo", k, a) for k, a in enumerate((a0, a1, a2))] + [("normal", k, a) for k, a in enumerate((n0, n1, n2))]
with ThreadPoolExecutor(3) as ex:
    for line in ex.map(ktx, jobs):
        print(line, flush=True)

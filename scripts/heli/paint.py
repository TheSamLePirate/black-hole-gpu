"""
What the helicopters' painters share (docs/PLAN-NAVETTE-HELICOPTERES.md, H1, H8 — scripts/build-h145-maps.py, scripts/build-ec130-maps.py): each
texel's place on the hull, words stamped on both its sides, the relief of its seams, the layers written (basisu, KTX2).
"""
import os, struct, subprocess
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

FONT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))) + "/assets/a320/fonts"
rgb = lambda p: np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
lum = lambda a: a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
up = lambda a, n: np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((n, n), Image.LANCZOS)).astype(np.float32)


def places(raw, mat, n):
    """→ (n, n, 3) the ship-frame place under each texel (NaN: none), (n, n, 3) its normal, off the craft's own mesh (craft.py write)."""
    _, nv, ni = struct.unpack("<3I", raw[4:16])
    nj = struct.unpack("<I", raw[40:44])[0]
    V = np.frombuffer(raw, np.float32, nv * 10, 44 + nj).reshape(-1, 10)
    I = np.frombuffer(raw, np.uint32, ni, 44 + nj + nv * 40).reshape(-1, 3)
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


def relief(shade, gain):
    h = np.clip(shade - ndimage.gaussian_filter(shade, 7), -0.25, 0.08)
    h = ndimage.gaussian_filter(h, 0.8)
    gy, gx = np.gradient(h)
    v = np.stack([-gx * gain, gy * gain, np.ones_like(h)], 2)
    v /= np.linalg.norm(v, axis=2, keepdims=True)
    return np.clip(v * 127.5 + 128, 0, 255).astype(np.uint8)


def encode(jobs, work, name):
    """(kind, layer, picture)s → <name>-<kind>-<layer>.ktx2, by way of a PNG in `work` (PNG=1: that alone)."""

    def ktx(job):
        kind, k, a = job
        png = f"{work}/{kind}-{k}.png"
        Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(png, compress_level=1)
        if os.environ.get("PNG"):
            return png
        out = f"{name}-{kind}-{k}.ktx2"
        subprocess.run(["basisu", "-uastc", "-uastc_level", "1", "-uastc_rdo_l", "2.0" if kind == "albedo" else "3.0", "-ktx2", "-ktx2_zstandard_level", "18", "-mipmap", *(["-normal_map"] if kind == "normal" else []), "-output_file", out, png], check=True, stdout=subprocess.DEVNULL)
        return f"{out} {os.path.getsize(out) / 1e6:.1f} MB"

    with ThreadPoolExecutor(3) as ex:
        for line in ex.map(ktx, jobs):
            print(line, flush=True)

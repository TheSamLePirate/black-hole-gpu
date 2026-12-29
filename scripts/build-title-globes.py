"""On foot's globes (docs/PLAN-AVANT-JEU-AAA.md, src/ui/title/globe.ts): the Earth, the Moon and Mars from the game's own maps —
their colour, 4096 x 2048 (globe-<world>.webp; the Moon's 3072 x 1536); their relief's slopes, 2048 x 1024 (globe-<world>-n.webp: red eastwards, green
northwards, 128 flat; the Earth's blue: the sea); the Earth's night lights (red) and clouds (green), 2048 x 1024
(globe-earth-l.webp). Longitude -180° at the left, the north up.
usage: python3 scripts/build-title-globes.py   (Pillow, numpy)"""
import gzip
import itertools

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
OUT = "assets/title"
W, H = 4096, 2048


def grid(w, h):
    lon = ((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi
    lon, lat = np.meshgrid(lon, lat)
    return np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], -1)


def faces(folder):
    return {n: np.asarray(Image.open(f"{folder}/{n}.jpg").convert("RGB")) for n in ("rt", "lf", "up", "dn", "ft", "bk")}


def orient(im, k):
    im = np.rot90(im, k % 4)
    return im[:, ::-1] if k >= 4 else im


def cube(d, F, how):
    """the cube's faces read along directions d; how: axis+sign -> (face, orientation)"""
    out = np.zeros(d.shape[:-1] + (3,), np.float32)
    a = np.abs(d)
    ax = np.argmax(a, -1)
    for i, s in itertools.product(range(3), (1, -1)):
        m = (ax == i) & (np.sign(d[..., i]) == s)
        if not m.any():
            continue
        v = d[m] / a[m][:, i : i + 1]
        p, q = v[:, (i + 1) % 3], v[:, (i + 2) % 3]
        name, k = how[(i, s)]
        f = orient(F[name], k)
        n = f.shape[0]
        x = np.clip((p * 0.5 + 0.5) * n - 0.5, 0, n - 1.001)
        y = np.clip((q * 0.5 + 0.5) * n - 0.5, 0, n - 1.001)
        x0, y0 = x.astype(int), y.astype(int)
        fx, fy = (x - x0)[:, None], (y - y0)[:, None]
        out[m] = (f[y0, x0] * (1 - fx) + f[y0, x0 + 1] * fx) * (1 - fy) + (f[y0 + 1, x0] * (1 - fx) + f[y0 + 1, x0 + 1] * fx) * fy
    return out


def solve(F, ref, land):
    """how the cube is laid out, found against the same planet's planisphere"""
    h, w = ref.shape[:2]
    d = grid(w, h)
    how = {}
    for i, s in itertools.product(range(3), (1, -1)):
        best = (-2, None)
        a = np.abs(d)
        m = (np.argmax(a, -1) == i) & (np.sign(d[..., i]) == s)
        r = ref[m].mean(-1)
        # (the poles: the north's "up", the south's "dn", turned as the land lies — the sea's ice is not the same on both)
        if i == 2:
            r = land[m]
        for name in ({1: ["up"], -1: ["dn"]}[s] if i == 2 else F):
            for k in range(8):
                g = cube(d[m][None], F, {(i, s): (name, k), **{(j, t): (name, k) for j in range(3) for t in (1, -1)}})[0].mean(-1)
                if i == 2:
                    g = np.minimum(g, 40)
                c = np.corrcoef(r, g)[0, 1]
                if c > best[0]:
                    best = (c, (name, k))
        how[(i, s)] = best[1]
        print("  face", (i, s), best)
    return how


def heights(path):
    b = gzip.open(path, "rb").read()
    magic, w, h, _ = np.frombuffer(b, "<u4", 4)
    n = int(w) * int(h)
    lo = np.frombuffer(b, np.uint8, n, 16).astype(np.uint16)
    hi = np.frombuffer(b, np.uint8, n, 16 + n).astype(np.uint16)
    d = (lo | (hi << 8)).astype(np.int16).reshape(h, w)
    return np.cumsum(d.astype(np.int32), axis=1).astype(np.int16).astype(np.float32)


def slopes(z, gain, sea=None):
    """the relief's slopes over 2048 x 1024, gain: how steep reads as full"""
    im = Image.fromarray(z).resize((2048, 1024), Image.BOX)
    z = np.asarray(im)
    lat = (0.5 - (np.arange(1024) + 0.5) / 1024) * np.pi
    east = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / np.maximum(np.cos(lat), 0.15)[:, None]
    north = np.zeros_like(z)
    north[1:-1] = z[:-2] - z[2:]
    f = lambda v: np.clip(128 + 127 * np.tanh(v / gain), 0, 255)
    b = np.zeros_like(z) if sea is None else sea
    return Image.fromarray(np.stack([f(east), f(north), b], -1).astype(np.uint8))


def save(im, name, q):
    im.save(f"{OUT}/{name}.webp", "WEBP", quality=q, method=6)
    import os

    print(name, im.size, os.path.getsize(f"{OUT}/{name}.webp") // 1024, "KB")


# the Moon, Mars
for world, gain in (("moon", 1500), ("mars", 1300)):
    size = (3072, 1536) if world == "moon" else (W, H)
    save(Image.open(f"assets/planets-hd/{world}-color.jpg").convert("RGB").resize(size, Image.LANCZOS), f"globe-{world}", 46)
    save(slopes(heights(f"assets/planets-hd/{world}-dem.bin"), gain), f"globe-{world}-n", 50)

# the Earth: the cube's layout found on its small planisphere
ref = np.asarray(Image.open("assets/planets/earth.jpg").convert("RGB").resize((512, 256), Image.LANCZOS), np.float32)
small = {n: np.asarray(Image.fromarray(f).resize((256, 256), Image.LANCZOS)) for n, f in faces("assets/earth/day-high").items()}
land = 255 - np.asarray(Image.open("assets/earth/ocean-med.jpg").convert("L").resize((512, 256), Image.LANCZOS), np.float32)
how = solve(small, ref, land)
d = grid(W, H)
day = Image.fromarray(np.clip(cube(d, faces("assets/earth/day-high"), how), 0, 255).astype(np.uint8))
save(day, "globe-earth", 72)
d2 = grid(2048, 1024)
z = heights("assets/earth/relief-med.bin")
sea = np.asarray(Image.open("assets/earth/ocean-med.jpg").convert("L").resize((2048, 1024), Image.LANCZOS), np.float32)
save(slopes(np.maximum(z, 0), 900, sea), "globe-earth-n", 70)
night = cube(d2, faces("assets/earth/night"), how).max(-1)
cloud = cube(d2, faces("assets/earth/cloud-med"), how).mean(-1)
save(Image.fromarray(np.stack([night, cloud, np.zeros_like(night)], -1).clip(0, 255).astype(np.uint8)), "globe-earth-l", 62)

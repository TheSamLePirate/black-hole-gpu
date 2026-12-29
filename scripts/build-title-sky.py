"""The Milky Way behind the title's black hole (src/intro/hole.ts): the game's own map (assets/sky/milkyway.webp — Gaia DR2,
Deep Star Maps 2020, 8 bits over 16 stops) decoded to linear light, its grain of faint stars taken out (the shader draws its own,
sharp whatever the bend), 2048 x 1024, its square root in 8 bits → assets/title/milkyway-soft.webp (tens of KB: fetched after
the page's first picture).
usage: python3 scripts/build-title-sky.py   (Pillow, numpy)"""
import numpy as np
from PIL import Image, ImageFilter

im = Image.open("assets/sky/milkyway.webp").convert("RGB")
im = im.filter(ImageFilter.MedianFilter(5)).resize((2048, 1024), Image.LANCZOS)
c = np.asarray(im, np.float32) / 255.0
v = np.where(c <= 0, 0.0, 2.0 ** (16.0 * c - 16.0))
# (the sky's floor away from the galaxy taken off, its bright clouds at 1)
floor = np.percentile(v, 12, axis=(0, 1))
v = np.clip((v - floor) / np.percentile(v[..., 1], 99.85), 0, 1)
out = Image.fromarray(np.uint8(np.round(np.sqrt(v) * 255)))
out = out.filter(ImageFilter.GaussianBlur(0.8))
out.save("assets/title/milkyway-soft.webp", "WEBP", quality=74, method=6)
print(out.size, floor)

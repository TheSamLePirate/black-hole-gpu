"""The shuttle's atlas (layer 2 of its maps, 4096²): each source image's cell [px] and how many times it repeats across it — the
tank's and the booster's skins go round more than once (u to 1.5, 1.75) — read by build-shuttle.py (its UVs) and build-shuttle-maps.py."""
import numpy as np

SIZE = 4096
CELLS = {  # x, y, w, h, repeats
    "et all.png": (0, 0, 842, 4096, 1.5),
    "srb_all.png": (858, 0, 1558, 4096, 1.75),
    "spstob_2.png": (2432, 0, 1664, 832, 1.0),
    "ku-antenna.png": (2432, 850, 512, 512, 1.0),
    # (Hubble's: round it, a triangle over the image's edge goes on into its repeat — cell_uv)
    "hbltel_1.png": (2432, 1380, 896, 1024, 1.75),
    "hbltel_2.png": (3344, 1380, 736, 1024, 1.5),
    "hbltel_3.png": (2432, 2420, 640, 1024, 1.25),
    "hbltel_w.png": (3088, 2420, 640, 1024, 1.25),
    "hbltel_4.png": (2432, 3460, 512, 512, 1.0),
    "hbltel_5.png": (2960, 3460, 128, 256, 1.0),
}
PAD = 1.5


def cell_uv(name, uv):
    """The source's UV (v down) → the atlas's, half a texel and more inside its cell."""
    x, y, w, h, n = CELLS[name]
    if name.startswith("hbltel"):
        uv = uv - np.stack([np.floor(uv[..., 0].min(-1) + 0.01), np.zeros(len(uv))], -1)[:, None]
    lo, hi = uv.reshape(-1, 2).min(0), uv.reshape(-1, 2).max(0)
    if (lo < -0.02).any() or hi[0] > n + 0.02 or hi[1] > 1.02:
        print(f"## {name}: UV out of its image {lo.round(3)} {hi.round(3)} (clamped)", flush=True)
    u = np.clip(uv / np.array([n, 1.0]), 0, 1)
    return (np.array([x + PAD, y + PAD]) + u * np.array([w - 2 * PAD, h - 2 * PAD])) / SIZE

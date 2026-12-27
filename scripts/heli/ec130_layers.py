"""The EC130's map layers (docs/PLAN-NAVETTE-HELICOPTERES.md, H8), each 4096², read by scripts/build-ec130.py (its UVs) and
scripts/build-ec130-maps.py: layer 0 the whole craft's paint, layer 1 what is inside: the cells below, and the plain colours of
scripts/h145/layers.py."""
import numpy as np

SIZE, PAD = 4096, 1.5
CELLS = {  # x, y, w, h (layer 1)
    "general_pilot.png": (0, 0, 1024, 1024),
    "passenger_cp.png": (1024, 0, 1024, 1024),
    "passenger_rl.png": (2048, 0, 1024, 1024),
    "passenger_rr.png": (3072, 0, 1024, 1024),
    "panel.png": (0, 1024, 1024, 1024),
}


def cell_uv(name, uv):
    """The source's UV (v down) → layer 1's."""
    x, y, w, h = CELLS[name]
    return (np.array([x + PAD, y + PAD]) + np.clip(uv, 0, 1) * np.array([w - 2 * PAD, h - 2 * PAD])) / SIZE

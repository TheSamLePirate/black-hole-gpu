"""The H145's map layers (docs/PLAN-NAVETTE-HELICOPTERES.md, H1), each 4096², read by build-h145.py (its UVs) and build-h145-maps.py. They
sit in the places of the A320's (ship.wgsl a320Map), whose shading it flies with: layer 0 its fuselage's paint, layer 1 what is inside
(cells below, and swatches of plain colour), layer 2 the tail boom's paint (the top left 2048²) and the skids' (the top right)."""
import numpy as np

SIZE = 4096
CELLS = {  # x, y, w, h (layer 1)
    "center-spar.png": (0, 0, 2048, 2048),
    "bk117seat.png": (2048, 0, 1024, 1024),
    "pedal.png": (3072, 0, 1024, 1024),
    "bag-texture.png": (2048, 1024, 1024, 1024),
    "book-texture.png": (3072, 1024, 1024, 1024),
    "fireex.png": (0, 2048, 1024, 1024),
    "glaresh-texture.png": (1024, 2048, 1024, 1024),
    "seat.png": (2048, 2048, 1024, 512),
    # (its two pilots: FlightGear's EC130's — GPL v2 or later)
    "general_pilot.png": (3072, 2048, 1024, 1024),
}
PAD = 1.5
# (plain colours: 64 a row, 32 px each, from the bottom left up)
SWATCH, ROWS = 32, 8


def cell_uv(name, uv):
    """The source's UV (v down) → layer 1's."""
    x, y, w, h = CELLS[name]
    u = np.clip(uv, 0, 1)
    return (np.array([x + PAD, y + PAD]) + u * np.array([w - 2 * PAD, h - 2 * PAD])) / SIZE


def swatch_uv(k):
    """The middle of plain colour `k`."""
    return ((k % 128 + 0.5) * SWATCH / SIZE, 1 - (k // 128 + 0.5) * SWATCH / SIZE)

"""
A flight deck's vertices (« A32C »: scripts/build-a320-cockpit.py, build-shuttle-cockpit.py, build-h145-cockpit.py) rounded as finely as the eye tells
them: the normals to 1/256 (0.2°), the ambient occlusion to 1/64 — the places, the UVs untouched (the engravings lie a tenth of a millimetre
over their panels). The files a quarter lighter once gzipped, the site under its 900 MB (docs/ASSETS.md).

  python scripts/a320/compact.py assets/a320/a320-cockpit.bin …          (files already built, rewritten in place; twice changes nothing)
"""
import gzip, os, struct, sys

import numpy as np


def compact(V):
    """V: n × 10 floats (place, normal, material, part + occlusion, UV); rounded in place"""
    V[:, 3:6] = np.round(V[:, 3:6] * 256) / 256
    part = np.floor(V[:, 7])
    V[:, 7] = part + np.minimum(np.round((V[:, 7] - part) * 64), 63.5) / 64
    return V


if __name__ == "__main__":
    for path in sys.argv[1:]:
        was = os.path.getsize(path)
        raw = bytearray(gzip.open(path).read())
        assert raw[:4] == b"A32C", path
        nv = struct.unpack("<I", raw[8:12])[0]
        at = 44 + struct.unpack("<I", raw[40:44])[0]
        V = compact(np.frombuffer(bytes(raw[at : at + 40 * nv]), "<f4").reshape(-1, 10).copy())
        raw[at : at + 40 * nv] = V.astype("<f4").tobytes()
        with open(path, "wb") as f:
            f.write(gzip.compress(bytes(raw), 9, mtime=0))
        print(path, f"{was / 1e6:.2f} → {os.path.getsize(path) / 1e6:.2f} MB")

"""python scripts/shuttle/test_smooth.py — the smoothing's three promises: a coarse cylinder comes round, a cube stays a cube, no crack."""
import math, os, sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smooth import smooth_hull


def quad(a, b, c, d):
    return [[a, b, c], [a, c, d]]


def cracks(P):
    """Directed edges without their reverse."""
    k = lambda p: tuple(np.round(p, 5))
    E = {}
    for t in P:
        for i in range(3):
            e = (k(t[i]), k(t[(i + 1) % 3]))
            E[e] = E.get(e, 0) + 1
    return [e for e in E if (e[1], e[0]) not in E]


n = 12
ring = lambda z: [np.array([math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n), z]) for i in range(n)]
lo, hi = ring(0.0), ring(3.0)
T = []
for i in range(n):
    j = (i + 1) % n
    T += quad(lo[i], lo[j], hi[j], hi[i])
    T += [[np.zeros(3), lo[j], lo[i]], [np.array([0, 0, 3.0]), hi[i], hi[j]]]
T = np.array(T, float)
P, N, _, _ = smooth_hull(T, np.zeros((len(T), 3, 2)), np.zeros(len(T), int))
side = np.abs(N[:, :, 2]).max(1) < 0.5
r = np.hypot(P[side][:, :, 0], P[side][:, :, 1])
assert abs(r - 1).max() < 0.004, r.min()
assert not cracks(P), len(cracks(P))
before = 1 - math.cos(math.pi / n)
c = [np.array([x, y, z], float) for x in (0, 1) for y in (0, 1) for z in (0, 1)]
C = np.array(quad(c[0], c[1], c[3], c[2]) + quad(c[4], c[6], c[7], c[5]) + quad(c[0], c[4], c[5], c[1]) + quad(c[2], c[3], c[7], c[6]) + quad(c[0], c[2], c[6], c[4]) + quad(c[1], c[5], c[7], c[3]))
Q, _, _, _ = smooth_hull(C, np.zeros((12, 3, 2)), np.zeros(12, int))
assert len(Q) == 12 and not cracks(Q)
print(f"ok: a 12-sided cylinder within {abs(r - 1).max() * 1000:.1f} mm of round ({before * 1000:.0f} mm before), {len(T)} -> {len(P)} triangles; the cube whole")
# (a long thin tube, a flange 30° wide at each end: it stays a tube, not a cloth — the robot arm's booms, 26 Dec 2026)
def tube(L, r, rings):
    R = [[np.array([k * math.cos(2 * math.pi * i / n), k * math.sin(2 * math.pi * i / n), z]) for i in range(n)] for z, k in rings]
    return np.array([t for a, b in zip(R, R[1:]) for i in range(n) for t in quad(a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])], float)


L, r0 = 5.0, 0.165
W, _, _, _ = smooth_hull(tube(L, r0, [(-0.05, r0 - 0.027), (0.0, r0), (L, r0), (L + 0.05, r0 - 0.027)]), np.zeros((6 * n, 3, 2)), np.zeros(6 * n, int), wide=True)
z = W.reshape(-1, 3)
mid = z[(z[:, 2] > 0.01) & (z[:, 2] < L - 0.01)]
swell = max(np.hypot(mid[:, 0], mid[:, 1]).max() - r0, r0 * math.cos(math.pi / n) - np.hypot(mid[:, 0], mid[:, 1]).min()) if len(mid) else 0.0
assert swell < 0.012 and not [e for e in cracks(W) if 0.0 < e[0][2] < L], swell
print(f"ok: a five-metre tube swells by {swell * 1000:.1f} mm")

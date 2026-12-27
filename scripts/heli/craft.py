"""
What the helicopters' builders share (docs/PLAN-NAVETTE-HELICOPTERES.md, H1, H8 — scripts/build-h145.py, scripts/build-ec130.py): the rig's
nodes, the plain colours, the parts drawn here (blades, hubs, discs, lenses), and the file written: smoothed, its occlusion baked, in the
A320's binary format (« A320 », scripts/build-a320.py). Run in Blender, whose decimation thins the dense parts.
"""
import gzip, json, math, os, struct, sys, time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
for p in ("/scripts/h145", "/scripts/shuttle", "/scripts/a320", "/scripts"):
    sys.path.insert(0, ROOT + p)
from a320 import fgmesh  # noqa: E402
from layers import swatch_uv  # noqa: E402
from smooth import smooth_hull  # noqa: E402

try:
    import bpy
except ImportError:
    bpy = None
AO_RAYS = 32
t0 = time.time()


def log(*a):
    print("##", f"{time.time() - t0:6.1f}s", *a, flush=True)


# ---- FlightGear's model frame (x aft, y right, z up) → the ship's (x left, y up, z nose): where its origin goes
FG2SHIP = np.array([[0, -1.0, 0], [0, 0, 1.0], [-1.0, 0, 0]])
ORIGIN = np.zeros(3)


def origin(p):
    ORIGIN[:] = p


to_ship = lambda p: np.asarray(p, float) @ FG2SHIP.T + ORIGIN
dir_to_ship = lambda d: np.asarray(d, float) @ FG2SHIP.T
vec = lambda v: [round(float(x), 6) for x in v]
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)

# ---- the rig: its nodes, in FlightGear's frame
NODES = []
STILL = -1


def node(parent, kind, prop=None, axis=None, center=None, **k):
    o = {"type": kind, "parent": parent, "objects": [k.pop("name", "")]}
    if prop:
        o["prop"] = prop
    if kind != "select":
        o["factor"], o["offset"] = k.pop("factor", 1.0), k.pop("offset", 0.0)
        o["axis"] = vec(dir_to_ship(unit(axis)))
        if kind != "translate":
            o["center"] = vec(to_ship(center))
    if "table" in k:
        o["table"] = k["table"]
    if "cond" in k:
        o["cond"] = k["cond"]
    NODES.append(o)
    return len(NODES) - 1


over = lambda prop: ["greater-than", ["prop", prop], ["val", 0.5]]

# ---- the meshes: (part, whole hull or alone, pos, uv, mat, crease, nrm)
SWATCHES = []


def swatch(rgb):
    c = tuple(round(255 * min(max(x, 0), 1)) for x in rgb)
    if c not in SWATCHES:
        SWATCHES.append(c)
    return swatch_uv(SWATCHES.index(c))


def packed(rgb):
    return (round(255 * rgb[0]) + 256 * round(255 * rgb[1]), rgb[2])


OUTP = []


def put(part, pos, uv, mat, nrm, hull=False):
    OUTP.append((part, hull, np.asarray(pos, float), np.asarray(uv, float), np.asarray(mat), np.asarray(nrm, float)))


def thinned(pos, uv, target, mat):
    """A dense part thinned to about `target` triangles (Blender's collapse, its UVs kept)."""
    if bpy is None or len(pos) <= target:
        return pos, uv, normals(pos), mat
    key = np.round(pos.reshape(-1, 3) / 1e-5).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    F = inv.reshape(-1, 3)
    good = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    F, u = F[good], uv[good]
    me = bpy.data.meshes.new("t")
    me.from_pydata(pos.reshape(-1, 3)[first].tolist(), [], F.tolist())
    me.uv_layers.new(name="u").data.foreach_set("uv", u.reshape(-1).astype(np.float32))
    ob = bpy.data.objects.new("t", me)
    bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new("d", "DECIMATE")
    md.ratio = target / len(F)
    r = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    r.calc_loop_triangles()
    co = np.array([v.co[:] for v in r.vertices])
    ul = r.uv_layers["u"].data
    P = np.array([[co[v] for v in t.vertices] for t in r.loop_triangles])
    U = np.array([[ul[l].uv[:] for l in t.loops] for t in r.loop_triangles])
    bpy.data.objects.remove(ob)
    return P, U, normals(P), np.full(len(P), mat[0])


def normals(pos, crease=45.0):
    """Corner normals within a crease."""
    fn = np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0])
    fu = fn / np.maximum(np.linalg.norm(fn, axis=1), 1e-30)[:, None]
    key = np.round(pos.reshape(-1, 3) / 1e-4).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1, 3)
    by = {}
    for f in range(len(pos)):
        for c in range(3):
            by.setdefault(inv[f, c], []).append(f)
    out = np.repeat(fu[:, None], 3, 1)
    co = math.cos(math.radians(crease))
    for f in range(len(pos)):
        for c in range(3):
            fs = by[inv[f, c]]
            w = fn[fs][fu[fs] @ fu[f] > co].sum(0)
            l = np.linalg.norm(w)
            if l > 1e-12:
                out[f, c] = w / l
    return out


class Made:
    """A part drawn here: faces gathered, one material and colour each."""

    def __init__(self):
        self.P, self.U, self.M = [], [], []

    def quad(self, a, b, c, d, mat, uv):
        for t in ((a, b, c), (a, c, d)):
            if np.linalg.norm(np.cross(t[1] - t[0], t[2] - t[0])) > 1e-10:
                self.P.append(t)
                self.U.append([uv] * 3 if not isinstance(uv, list) else [uv["abcd".index(x)] for x in ("abc" if t[1] is b else "acd")])
                self.M.append(mat)

    def loft(self, rings, mat, uv, closed=True, ends=True):
        """Rings of the same count, each a (n, 3) array wound counter-clockwise seen from its end."""
        for A, B in zip(rings, rings[1:]):
            n = len(A)
            for j in range(n if closed else n - 1):
                self.quad(A[j], A[(j + 1) % n], B[(j + 1) % n], B[j], mat, uv)
        if ends:
            for ring, flip in ((rings[0], True), (rings[-1], False)):
                c = ring.mean(0)
                for j in range(len(ring)):
                    a, b = ring[j], ring[(j + 1) % len(ring)]
                    self.P.append((c, b, a) if flip else (c, a, b))
                    self.U.append([uv] * 3)
                    self.M.append(mat)

    def tube(self, a, b, r, mat, uv, n=12, r2=None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = unit(b - a)
        u = unit(np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0, 0]))
        w = np.cross(d, u)
        ring = lambda c, q: np.array([c + q * (math.cos(t) * u + math.sin(t) * w) for t in (2 * math.pi * j / n for j in range(n))])
        self.loft([ring(a, r), ring(b, r if r2 is None else r2)], mat, uv)

    def done(self, part, crease=40.0):
        P = np.array(self.P)
        put(part, P, np.array(self.U, float), np.array(self.M), normals(P, crease))


def section(chord, thick, n=9):
    """A NACA 230-like section about its quarter chord: (along the way it goes, up), wound for a loft outwards."""
    x = (1 - np.cos(np.linspace(0, math.pi, n))) / 2
    half = thick / 0.2 * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x**2 + 0.2843 * x**3 - 0.1036 * x**4)
    camber = 0.018 * np.sin(math.pi * np.minimum(x / 0.3, 1) / 2) * np.where(x > 0.3, (1 - x) / 0.7, 1.0)
    up, lo = camber + half, camber - half
    pts = [((0.25 - a) * chord, b * chord) for a, b in zip(x[::-1], up[::-1])] + [((0.25 - a) * chord, b * chord) for a, b in zip(x[1:-1], lo[1:-1])]
    return np.array(pts)


def disc(part, centre, e1, e2, r0, r1, cone, n=120, rows=7):
    """A turning rotor's blur: its radius's share in u, its azimuth's in v — both its faces."""
    D = Made()
    at = lambda r, t: np.asarray(centre) + r * (math.cos(t) * np.asarray(e1) + math.sin(t) * np.asarray(e2)) + np.cross(e1, e2) * cone * r
    for k in range(rows):
        a, b = (r0 + (r1 - r0) * q / rows for q in (k, k + 1))
        for j in range(n):
            s, t = 2 * math.pi * j / n, 2 * math.pi * (j + 1) / n
            D.quad(at(a, s), at(b, s), at(b, t), at(a, t), 116, [(a / r1, j / n), (b / r1, j / n), (b / r1, (j + 1) / n), (a / r1, (j + 1) / n)])
    D.done(part, 80)


def lens(p, r, mat, stretch=(1, 1, 1)):
    L = Made()
    p = np.array(p, float)
    rows = []
    for i in range(6):
        t = math.pi * i / 5
        rows.append(np.array([p + r * np.array(stretch) * np.array([math.sin(t) * math.cos(u), math.sin(t) * math.sin(u), -math.cos(t)]) for u in (2 * math.pi * j / 12 for j in range(12))]))
    L.loft(rows, mat, (0.0, 0.0), ends=False)
    L.done(STILL, 80)


def write(path, lamps, source, tail=None):
    """Everything put: the hull smoothed (its doors and its glass with it; a tail's own paint `tail`), joined, its occlusion baked, written."""
    P, N, U, M, T = [], [], [], [], []
    # (the hull with its doors and its glass; the boom, its fin and its shroud)
    for whole in ([o for o in OUTP if o[1]], [o for o in OUTP if not o[1] and o[4][0] == tail]):
        if not whole:
            continue
        code = np.concatenate([np.stack([np.full(len(o[2]), i), o[4]], 1) for i, o in enumerate(whole)])
        p, nn, u, c = smooth_hull(np.concatenate([o[2] for o in whole]), np.concatenate([o[3] for o in whole]), code[:, 0] * 1000 + code[:, 1], tol=0.0025, depth=3)
        P.append(p), N.append(nn), U.append(u), M.append(c % 1000)
        T.append(np.array([o[0] for o in whole])[c // 1000] + 1)
        log("smoothed", len(code), "→", len(p), "triangles")
    for part, hull, pos, uv, mat, nrm in OUTP:
        if not hull and mat[0] != tail:
            P.append(pos), N.append(nrm), U.append(uv), M.append(mat), T.append(np.full(len(pos), part + 1))
    P, N, U, M, T = (np.concatenate(x) for x in (P, N, U, M, T))
    # (the skids' tubes and the thin shells are one-sided in the source: their backs too)
    V, idx = fgmesh.dedupe(to_ship(P), dir_to_ship(N), U, M, T)
    tri = idx.reshape(-1, 3)
    solid = ~np.isin(V[tri[:, 0], 8], (107, 108, 109, 116, 127))
    ao, baked = fgmesh.bake_ao(V[:, :3], V[:, 3:6], tri[solid], rays=AO_RAYS)
    lo, hi = V[:, :3].min(0), V[:, :3].max(0)
    js = json.dumps({"nodes": NODES, "lamps": lamps, "source": source}, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    F = np.zeros((len(V), 10), np.float32)
    F[:, :6] = V[:, :6]
    F[:, 6] = V[:, 8]
    F[:, 7] = V[:, 9] + np.clip(ao, 0, 1) * 0.999
    F[:, 8:10] = V[:, 6:8]
    raw = b"A320" + struct.pack("<3I", 1, len(V), len(idx)) + struct.pack("<6f", *lo, *hi) + struct.pack("<I", len(js)) + js + F.tobytes() + idx.astype(np.uint32).tobytes()
    with open(path, "wb") as f:
        f.write(gzip.compress(raw, 9, mtime=0))
    with open(os.path.dirname(path) + "/rig.json", "w") as f:
        json.dump({"nodes": NODES, "lamps": lamps, "swatches": SWATCHES}, f, indent=1)
    log("written", os.path.getsize(path) // 1024, "kB,", len(tri), "triangles,", len(V), "vertices, AO", baked, "bounds", lo.round(2), hi.round(2))
    log("by material", {int(k): int(n) for k, n in zip(*np.unique(M, return_counts=True))})

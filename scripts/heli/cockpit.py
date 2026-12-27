"""
What the helicopters' cockpits' builders share (docs/PLAN-NAVETTE-HELICOPTERES.md, H4, H8 — scripts/build-h145-cockpit.py,
scripts/build-ec130-cockpit.py): the sheet of the source's textures, the controls' forms, the parts put, their rig, and the file written — the flight
decks' format (« A32C », scripts/build-a320-cockpit.py) —, what no eye inside sees left out, ambient occlusion per vertex.
"""
import gzip, json, math, multiprocessing, os, struct, sys, time

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path[:0] = [ROOT + "/scripts", ROOT + "/scripts/a320"]
import a320.fgmesh as fgmesh  # noqa: E402
from a320.compact import compact  # noqa: E402

t0 = time.time()


def log(*a):
    print("##", f"{time.time() - t0:6.1f}s", *a, flush=True)


def sheet(mod, cells, out, ground=(38, 40, 43), own={}):
    """One sheet of the source's textures — or of ours, by their names —, each in its cell; its picture."""
    from glob import glob

    S = Image.new("RGB", (4096, 4096), ground)
    for name, (x, y, w, h) in cells.items():
        f = own.get(name) or sorted(glob(f"{mod}/**/{name}", recursive=True), key=len)[0]
        # (what is seen through — a knob's surround, a screen's hole — is the panels' own dark grey)
        im = (f if isinstance(f, Image.Image) else Image.open(f)).convert("RGBA").resize((w, h), Image.LANCZOS)
        S.paste(im, (x, y), im)
    S.save(out)
    return np.asarray(S).astype(float)


def pitched(p):
    a = math.radians(p)
    return np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])


FG2SHIP = np.array([[0, -1.0, 0], [0, 0, 1.0], [-1.0, 0, 0]])
dir_to_ship = lambda d: np.asarray(d, float) @ FG2SHIP.T
vec = lambda v: [round(float(x), 6) for x in v]


# ---- what turns, what is clicked
def turn(objects, prop, axis, center, factor=1.0, offset=0.0, **k):
    return {"type": "rotate", "name": "", "objects": objects, "property": prop, "axis": np.array(axis, float), "center": None if center is None else np.array(center, float), "factor": factor, "offset": offset, **k}


def pick(objects, label, *bindings, states=None, prop=None, up=None):
    a = {"button": [0], "bindings": list(bindings)}
    if up:
        a["up"] = up
    c = {"type": "pick", "objects": objects, "actions": [a], "label": label + (": %s" if states else "")}
    if states:
        c["states"], c["labelProp"] = states, prop
    return c


def cycle(objects, label, prop, names, type="pick", first=0):
    v = [f"{first + k:g}" for k in range(len(names))]
    b = {"command": "property-cycle", "property": prop, "value": v}
    return {"type": type, "objects": objects, "actions": [{"button": [0, 3, 4], "bindings": [b]}], "label": label + ": %s", "labelProp": prop, "states": dict(zip(v, names))}


def knob(objects, label, prop, step, lo, hi, wrap=False, push=None):
    b = {"command": "property-adjust", "property": prop, "factor": f"{step:g}", "min": f"{lo:g}", "max": f"{hi:g}", "wrap": "true" if wrap else "false"}
    acts = [{"button": [], "bindings": [b]}]
    if push:
        acts.append({"button": [0], "bindings": [call(push)]})
    return {"type": "knob", "objects": objects, "actions": acts, "label": label, "labelProp": prop}


toggle = lambda prop: {"command": "property-toggle", "property": prop}
call = lambda s: {"command": "nasal", "script": s}
ONOFF = {"0": "OFF", "1": "ON"}


def pieces(n):
    """a node's connected pieces: lists of its surfaces' numbers"""
    key, ids = {}, []
    for q in np.round(n["verts"], 5):
        ids.append(key.setdefault(tuple(q), len(key)))
    par = list(range(len(key)))

    def f(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a

    for s in n["surfs"]:
        r = [f(ids[x[0]]) for x in s[2]]
        for a in r[1:]:
            par[f(a)] = f(r[0])
    g = {}
    for k, s in enumerate(n["surfs"]):
        g.setdefault(f(ids[s[2][0][0]]), []).append(k)
    return list(g.values())


def only(n, ks, name):
    return {**n, "name": name, "surfs": [n["surfs"][k] for k in ks], "kids": []}


def flat_uv(c, n):
    c = np.broadcast_to(np.asarray(c, float), (n, 3))
    uv = np.zeros((n, 3, 2))
    uv[:, :, 0] = (np.round(c[:, 0]) + 256 * np.round(c[:, 1]))[:, None]
    uv[:, :, 1] = (c[:, 2] / 255)[:, None]
    return uv


# ---- rays against the panels at rest (Embree)
SC = EYES = None


def scene(tris):
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh

    sc = rtcs.EmbreeScene()
    TriangleMesh(sc, tris.astype(np.float32))
    return sc


def seen_job(job):
    """Which triangles an eye in the cockpit sees: from the two seats, leant ahead, aside, back to the cabin."""
    tri, n, seed = job
    rng = np.random.default_rng(seed)
    eyes = EYES(rng)
    ok = np.zeros(len(tri), bool)
    W3 = np.array([[1 / 3, 1 / 3, 1 / 3], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8]])
    for e in eyes:
        for w in W3:
            i = np.where(~ok)[0]
            c = np.einsum("k,nkj->nj", w, tri[i]) + n[i] * 0.0004
            d = e - c
            L = np.linalg.norm(d, axis=1)
            f = np.einsum("nj,nj->n", d, n[i]) > 0
            i, c, d, L = i[f], c[f], d[f], L[f]
            if len(i):
                t = SC.run(c.astype(np.float32), (d / L[:, None]).astype(np.float32), query="DISTANCE")
                ok[i[t >= L - 0.01]] = True
    return ok


def open_job(job):
    """Per vertex, how open its hemisphere is: cosine-weighted rays, 25 cm long."""
    v, n, seed = job
    rng = np.random.default_rng(seed)
    hit = np.zeros(len(v))
    for _ in range(48):
        d = rng.normal(size=(len(v), 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        d = n + d * 0.999
        d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
        t = SC.run((v + n * 0.001).astype(np.float32), d.astype(np.float32), query="DISTANCE")
        hit += np.clip(1 - t / 0.25, 0, 1)
    return 1 - hit / 48


def spread(job, a, b):
    k = np.array_split(np.arange(len(a)), 24)
    with multiprocessing.get_context("fork").Pool(6) as pool:
        return np.concatenate(pool.map(job, [(a[i], b[i], s) for s, i in enumerate(k)], chunksize=1))


class Pit:
    """A cockpit's parts put where the source's XML files put them: its rig, its surfaces, their objects' names."""

    def __init__(self, sheet, cells, screen_of, origin, skip, flat, colour):
        """`sheet`, `cells`: the textures' and the displays' places [px of 4096]; `screen_of`: the objects that are displays; `flat`: the plain
        colour of a texture with no cell; `colour(object, material)`: a plain part's."""
        self.sheet, self.cells, self.screen_of, self.skip, self.flat, self.colour = sheet, cells, screen_of, skip, flat, colour
        self.origin = np.array(origin, float)
        self.rig, self.names, self.out, self.found = [], [], [], set()

    def to_ship(self, p):
        return np.asarray(p, float) @ FG2SHIP.T + self.origin

    def rig_walk(self, n, parent, place):
        me = parent
        if n.anim is not None and n.anim["type"] != "group":
            self.rig.append((n, parent, place))
            me = len(self.rig) - 1
        n.id = me
        for k in n.kids:
            self.rig_walk(k, me, place)

    def export_node(self, n, parent, place):
        a, (R, at, k) = n.anim, place
        t = a["type"]
        o = {"type": t, "parent": parent, "objects": a.get("objects", [])[:4]}
        if "property" in a:
            o["prop"] = a["property"]
        if t == "rotate":
            if a.get("table"):
                o["table"] = [[float(x), float(y)] for x, y in a["table"]]
            else:
                o["factor"], o["offset"] = a["factor"], a["offset"]
            ax = np.asarray(a["axis"], float)
            o["axis"] = vec(dir_to_ship(R @ (ax / (np.linalg.norm(ax) or 1))))
            c = a["center"] if a.get("center") is not None else np.zeros(3)
            o["center"] = vec(self.to_ship(R @ (np.asarray(c, float) * k) + at))
        if t == "translate":
            o["factor"], o["offset"] = a["factor"], a["offset"]
            ax = np.asarray(a["axis"], float)
            o["axis"] = vec(dir_to_ship(R @ (ax / np.linalg.norm(ax))))
        if t == "select":
            o["cond"] = a["condition"]
        return o

    def put(self, *a):
        """pos, nrm, uv, material, part, object"""
        self.out.append(tuple(np.full(len(a[0]), x) if np.isscalar(x) else x for x in a))

    def take(self, node, mats, place, tag):
        geo = node.geom
        if geo is None or not geo["surfs"] or self.skip.match(geo["name"]):
            return
        nm = geo["name"]
        own = f"{nm}{tag}" if tag else nm
        # (the backs left out: AC3D's two-sided flag off)
        g = {**geo, "surfs": [(f & ~0x20, m, r) for f, m, r in geo["surfs"]]}
        tri = fgmesh.triangles(g)
        if tri is None:
            return
        R, at, k = place
        pos = self.to_ship((tri["pos"] * k) @ R.T + at)
        nrm = tri["nrm"] / k
        nrm = dir_to_ship((nrm / np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-12)) @ R.T)
        obj = self.names.index(own) if own in self.names else len(self.names)
        if obj == len(self.names):
            self.names.append(own)
        part = node.id + 1
        n = len(pos)
        if own in self.screen_of:
            # (seen from before it: its width to the right, its height up)
            q = pos.reshape(-1, 3)
            f = nrm.reshape(-1, 3).mean(0)
            f /= np.linalg.norm(f)
            up = np.array([0, 1.0, 0]) - f * f[1]
            up /= np.linalg.norm(up)
            uv = np.stack([q @ np.cross(up, f), -(q @ up)], 1)
            lo, size = uv.min(0), np.ptp(uv, 0)
            uv = ((uv - lo) / size).reshape(-1, 3, 2)
            s = self.screen_of[own]
            self.found.add(s)
            x, y, wd, h = self.cells[s]
            self.put(pos, nrm, (np.array([x, y]) + (0.0005 + 0.999 * uv) * np.array([wd, h])) / 4096, 126, part, obj)
            log("screen", s, "size [mm]", (size * 1000).round(), "width/height", round(size[0] / size[1], 3))
            return
        alpha = np.array([getattr(mats[j], "trans", 0) or 0 for j in tri["mat"]])
        if alpha.max() > 0.3:
            self.put(pos, nrm, tri["uv"], 127, part, obj)
            return
        lit = geo.get("lit")
        tex = os.path.basename(geo["texture"]) if geo["texture"] else None
        if tex in self.sheet and not isinstance(lit, tuple):
            x, y, wd, h = self.sheet[tex]
            uv = tri["uv"].copy()
            uv -= np.floor(uv.mean(1, keepdims=True) - 0.0)
            uv = np.clip(uv, 0.0008, 0.9992)
            uv = np.stack([x + uv[..., 0] * wd, y + (1 - uv[..., 1]) * h], -1) / 4096
            self.put(pos, nrm, uv, 125 if lit else 120, part, obj)
            return
        if isinstance(lit, tuple):
            self.put(pos, nrm, flat_uv(lit, n), 124, part, obj)
            return
        if tex:
            col = self.flat.get(tex)
            if col is None:
                log("no cell for", tex, nm)
                col = (50, 50, 52)
            self.put(pos, nrm, flat_uv(col, n), 130, part, obj)
            return
        c = np.array([self.colour(nm, mats[j]) for j in tri["mat"]], float)
        self.put(pos, nrm, flat_uv(c, n), 130, part, obj)

    def take_all(self, worlds):
        for G, mats, place, tag in worlds:
            stack = [G]
            while stack:
                n = stack.pop()
                self.take(n, mats, place, tag)
                stack.extend(reversed(n.kids))

    def write(self, path, source, controls, start, eyes):
        """What was put: what no eye of `eyes` (a generator → places in FlightGear's frame) sees left out, its occlusion baked, the file written."""
        global SC, EYES
        assert self.found == set(self.cells), set(self.cells) - self.found
        EYES = lambda rng: self.to_ship(eyes(rng))
        nodes = [self.export_node(*n) for n in self.rig]
        P, N, UV, M, PT, OB = (np.concatenate(x) for x in zip(*self.out))
        area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
        P, N, UV, M, PT, OB = (x[area > 1e-12] for x in (P, N, UV, M, PT, OB))
        log("triangles", len(P), "materials", {int(k): int(v) for k, v in zip(*np.unique(M, return_counts=True))})
        objs = {o for c in controls for o in c["objects"]}
        gone = sorted(objs - set(self.names))
        assert not gone, gone
        SC = scene(P[(M != 127) & (PT == 0)])
        fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-20)
        keep = (PT > 0) | np.isin(M, (126, 127)) | spread(seen_job, P, fn)
        log("never seen from the seats", int((~keep).sum()), "left", int(keep.sum()))
        P, N, UV, M, PT, OB = (x[keep] for x in (P, N, UV, M, PT, OB))
        order = np.argsort(OB, kind="stable")
        P, N, UV, M, PT, OB = (x[order] for x in (P, N, UV, M, PT, OB))
        V, IDX = fgmesh.dedupe(P, N, UV, M, PT)
        AO = spread(open_job, V[:, :3], V[:, 3:6])
        log("vertices", len(V), "ambient occlusion, mean", round(float(AO.mean()), 3))

        lo, hi = V[:, :3].min(0), V[:, :3].max(0)
        meta = {
            "source": source,
            "frame": "ship: x left, y up, z nose (as h145.bin's)",
            "nodes": nodes,
            "controls": controls,
            "objects": self.names,
            "screens": {k: [x / 4096 for x in v] for k, v in self.cells.items()},
            "lags": [],
            "texts": [],
            "start": start,
        }
        js = json.dumps(meta, separators=(",", ":")).encode()
        js += b" " * ((4 - len(js) % 4) % 4)
        out = bytearray(b"A32C" + struct.pack("<3I", 1, len(V), len(IDX)) + struct.pack("<6f", *lo, *hi) + struct.pack("<I", len(js)) + js)
        F = np.zeros((len(V), 10), np.float32)
        F[:, :9] = V[:, [0, 1, 2, 3, 4, 5, 8, 9, 6]]
        F[:, 9] = V[:, 7]
        F[:, 7] = V[:, 9] + np.clip(AO, 0, 1) * 0.999
        F[:, :3] = np.round(F[:, :3], 5)
        F[:, 3:6] = np.round(F[:, 3:6], 3)
        out += compact(F).tobytes() + IDX.astype("<u4").tobytes()
        ob = OB.astype(np.uint16).tobytes()
        out += ob + b"\0" * ((4 - len(ob) % 4) % 4)
        with open(path, "wb") as f:
            f.write(gzip.compress(bytes(out), 9, mtime=0))
        log("written", os.path.getsize(path) // 1024, "kB; bounds", lo.round(2), hi.round(2), "rig", len(nodes), "controls", len(controls))

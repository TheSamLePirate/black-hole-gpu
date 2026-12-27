"""
The Space Shuttle for the game (docs/PLAN-NAVETTE-HELICOPTERES.md, N1): FlightGear's SpaceShuttle (FGAddon — its FDM GPL v3 or later,
see assets/shuttle/README.md —, ~/Documents/DEV/fg-appareils/sources/SpaceShuttle, not in the repository) →
  assets/shuttle/orbiter.bin   the orbiter with every part FlightGear animates: elevons, body flap, speed brakes, payload bay doors, gear
                               and its doors, air data probes, the three SSMEs, the arm, the Ku antenna — its rig read by src/a320/rig.ts;
  assets/shuttle/stack.bin     the external tank and one booster (the other: the same, mirrored by its place).

  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python scripts/build-shuttle.py [-- path/to/SpaceShuttle]
  python scripts/build-shuttle-maps.py       (the texture layers, KTX2)

(Blender for its ray casts — the ambient occlusion — and to thin the wheels: 32 536 triangles a pair in the source.)

 1. the AC3D files read (scripts/a320/fgac.py), FlightGear's animations installed over them (scripts/a320/fgrig.py); its « selects » left
    out — they show damage, the pad, the 747: the game's own — but for the arm's and the antenna's, fitted or not;
 2. the coarse hull made smooth (scripts/shuttle/smooth.py), the payload bay doors in their shut place, where they meet it;
 3. ambient occlusion per vertex, gear down, bay as the file has it;
 4. written in the ship's frame (x to its left, y up, z its nose; metres; the belly at y = 0): ship = (−y, z + 5.3, −x) of FlightGear's
    model frame (x aft, y right, z up).

Binary: as assets/a320/a320.bin (scripts/build-a320.py), its magic "SHTL". Materials (ship.wgsl, shuttleMat): 140 the skin (its map: two
layers of 4096², u over both), 141 the same under the entry's heating (the belly, its doors, the flap, the elevons), 142 metal painted by
the map (gear, bay), 143 an engine's bell, 144 a plain colour (its rgb in the UV, as 110), 145 the atlas (layer 2: tank, booster, arm,
antenna), 146 the foil (procedural), 147 the windows' glass, 148 Hubble's silvered blankets (the atlas), 149 its solar arrays.
"""
import gzip, json, math, os, struct, sys, time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT + "/scripts")
sys.path.insert(0, ROOT + "/scripts/a320")
sys.path.insert(0, ROOT + "/scripts/shuttle")
from a320 import fgmesh  # noqa: E402
from fgac import Material, read_ac  # noqa: E402
import fgrig  # noqa: E402
from atlas import cell_uv  # noqa: E402
from fss import berth  # noqa: E402
from smooth import smooth_hull  # noqa: E402

try:
    import bpy
except ImportError:
    bpy = None

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
FG = argv[0] if argv else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/SpaceShuttle")
MOD = FG + "/Models"
OUT = ROOT + "/assets/shuttle"
os.makedirs(OUT, exist_ok=True)
AO_RAYS = 24
t0 = time.time()


def log(*a):
    print("##", f"{time.time() - t0:6.1f}s", *a, flush=True)


FG2SHIP = np.array([[0, -1.0, 0], [0, 0, 1.0], [-1.0, 0, 0]])
BELLY = 5.3
to_ship = lambda p: np.asarray(p, float) @ FG2SHIP.T + np.array([0.0, BELLY, 0.0])
dir_to_ship = lambda d: np.asarray(d, float) @ FG2SHIP.T
vec = lambda v: [round(float(x), 6) for x in v]


def world(name, kids=()):
    return {"name": name, "kind": "group", "verts": np.zeros((0, 3)), "texture": None, "crease": 61.0, "surfs": [], "kids": list(kids)}


def heading(deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])


def move(node, R, d):
    if len(node["verts"]):
        node["verts"] = node["verts"] @ R.T + d
    for k in node["kids"]:
        move(k, R, d)


def tagged(node, mats):
    """Each node knows its file's materials."""
    node["mats"] = mats
    for k in node["kids"]:
        tagged(k, mats)
    return node


def load(ac, name, xml=None, R=np.eye(3), d=(0.0, 0.0, 0.0), only=None):
    """A model file under a named group, moved, with its animations (their centres and axes moved too)."""
    mats, root = read_ac(MOD + "/" + ac)
    d = np.asarray(d, float)
    move(root, R, d)
    if only:
        root["kids"] = [k for k in root["kids"] if only(k["name"])]
    g = tagged(world(name, [root]), mats)
    anims = []
    for a in fgrig.read_animations(MOD + "/" + xml) if xml else []:
        if a["type"] not in ("rotate", "translate", "spin"):
            continue
        a["center"] = R @ a["center"] + d if a.get("center") is not None else (d.copy() if a["type"] != "translate" else None)
        a["axis"] = R @ a["axis"]
        if not a["objects"]:
            a["objects"] = [name]
        anims.append(a)
    return g, anims


def select(name, prop):
    """The game's own: a part shown while its property holds."""
    return {"type": "select", "name": "", "objects": [name], "condition": ["greater-than", ["prop", prop], ["val", 0.5]]}


# ---------------------------------------------------------------------------- 1. the parts
hull, A = load("shuttle_o2.ac", "hull", "SpaceShuttle.xml", only=lambda n: n != "interior-shell")
gear, _ = load("LandingGears.ac", "gear")
pods, _ = load("OMSPods.ac", "pods")
parts, anims = [hull, gear, pods], A
for k, (y, z) in enumerate(((0.0, 0.0), (-1.5, -2.5), (1.5, -2.5))):
    # (SSME1.xml's own offset −0.1 m; engine 1 the upper one, 2 the left, 3 the right)
    g, a = load("SSME.ac", f"ssme{k + 1}", f"SSME{k + 1}.xml", d=(-0.1, y, z))
    parts.append(g)
    anims += a
arm, a = load("PayloadBay/rmsArm.ac", "arm", "PayloadBay/rmsArm.xml")
parts.append(arm)
# (its pedestals roll it out over the sill, 31.36°, 65 cm: the file has it laid in, but upright — src/shuttle/arm.ts shoulderAt)
OUT_M, ROLL = 0.6553, 31.36
SILL = np.array([-8.5865, -2.0877 - OUT_M / 2, -1.0928 - OUT_M / 2 / math.tan(math.radians(ROLL / 2))])
anims += [
    {"type": "rotate", "name": "", "objects": ["arm"], "property": "shuttle/arm-out", "factor": -ROLL, "offset": ROLL, "min": 0.0, "max": ROLL, "axis": np.array([-1.0, 0.0, 0.0]), "center": SILL},
    {"type": "translate", "name": "", "objects": ["arm"], "property": "shuttle/arm-out", "factor": 0.0, "offset": OUT_M, "axis": np.array([0.0, -1.0, 0.0]), "center": None},
]
anims += a + [select("arm", "shuttle/arm-fitted")]
ku, a = load("PayloadBay/KU-Antenna/Antenna-ku-Assembly.ac", "ku", "PayloadBay/KU-Antenna/Antenna-ku-Assembly.xml", heading(90), (-7.9, 2.3, -1.5))
parts.append(ku)
anims += a + [select("ku", "shuttle/ku-fitted")]
lock, _ = load("PayloadBay/Airlock-Module/airlock_module.ac", "airlock")
parts.append(lock)
anims.append(select("airlock", "shuttle/airlock-fitted"))


def docking_ring():
    """The docking system's guide ring (the model has its flange alone): a tube of 1.12 m, three petals leaning inward, its six struts —
    ours, after NASA's drawings of the androgynous system (Shuttle Crew Operations Manual, 2.19). Drawn in: its petals under the flange
    (4.72 m up); the property's 1: 30 cm out."""
    at = np.array([0.0, 4.4, 8.9])  # (its middle, ship frame, drawn in)
    mats = [Material("steel", (0.55, 0.56, 0.58), *[(0, 0, 0)] * 3, 0, 0), Material("petal", (0.72, 0.73, 0.74), *[(0, 0, 0)] * 3, 0, 0), Material("strut", (0.3, 0.31, 0.33), *[(0, 0, 0)] * 3, 0, 0)]
    verts, surfs = [], []

    def put(p):
        x, y, z = np.asarray(p, float) + at
        verts.append((-z, -x, y - BELLY))
        return len(verts) - 1

    def face(ids, mat):
        surfs.append((0x30, mat, [(i, 0.0, 0.0) for i in ids]))

    def tube(path, r, mat, closed=False, n=8):
        rings = []
        for k, p in enumerate(path):
            q = path[(k + 1) % len(path)] if closed or k + 1 < len(path) else p
            b = path[k - 1] if closed or k else p
            d = q - b
            d = d / np.linalg.norm(d)
            u = np.cross(d, [0, 1.0, 0] if abs(d[1]) < 0.9 else [1.0, 0, 0])
            u /= np.linalg.norm(u)
            w = np.cross(d, u)
            rings.append([put(p + r * (math.cos(a) * u + math.sin(a) * w)) for a in (2 * math.pi * j / n for j in range(n))])
        for k in range(len(rings) if closed else len(rings) - 1):
            A, B = rings[k], rings[(k + 1) % len(rings)]
            for j in range(n):
                face([A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]], mat)

    pol = lambda r, a, y=0.0: np.array([r * math.sin(a), y, r * math.cos(a)])
    tube([pol(0.56, 2 * math.pi * k / 48) for k in range(48)], 0.045, 0, True, 10)
    for k in range(3):
        a0 = 2 * math.pi * k / 3
        # (a petal: wide at the ring, leaning 40° inward, its tip narrower)
        rows = [[pol(0.575 - lean, a0 + s * half, h) for s in (-1, -0.5, 0, 0.5, 1)] for lean, half, h in ((0.0, 0.42, 0.02), (0.1, 0.36, 0.14), (0.2, 0.24, 0.26))]
        ids = [[put(p) for p in row] for row in rows]
        for r in range(2):
            for c in range(4):
                face([ids[r][c], ids[r][c + 1], ids[r + 1][c + 1], ids[r + 1][c]], 1)
        # (its two struts, crossed towards the next pair's)
        for s in (-1, 1):
            tube([pol(0.6, a0 + s * 0.95, -0.5), pol(0.56, a0 + s * 0.5, -0.02)], 0.02, 2, False, 8)
    n = {"name": "ods-ring", "kind": "poly", "verts": np.array(verts), "texture": None, "crease": 61.0, "surfs": surfs, "kids": [], "texrep": (1.0, 1.0), "texoff": (0.0, 0.0)}
    return tagged(world("ods", [n]), mats)


parts.append(docking_ring())
anims.append({"type": "translate", "name": "", "objects": ["ods-ring"], "property": "shuttle/ods-ring", "factor": 0.3, "offset": 0.0, "min": 0.0, "max": 0.3, "axis": np.array([0.0, 0.0, 1.0]), "center": None})
anims.append(select("ods", "shuttle/airlock-fitted"))


def rigged(parts, anims):
    G = fgrig.graph_from_ac(world("", parts))
    names = set()

    def collect(n):
        names.add(n.name)
        for k in n.kids:
            collect(k)

    collect(G)
    anims = [a for a in anims if any(o in names for o in a["objects"])]
    fgrig.install(G, anims)
    rig, index = [], {}

    def walk(n, parent):
        me = parent
        if n.anim is not None:
            index[id(n)] = me = len(rig)
            rig.append((n, parent))
        n.id = me
        for k in n.kids:
            walk(k, me)

    walk(G, -1)
    return G, rig


def export_node(n, parent):
    a = n.anim
    t = a["type"]
    o = {"type": t, "parent": parent, "objects": a.get("objects", [])[:4]}
    if "property" in a:
        o["prop"] = a["property"]
    if t in ("rotate", "translate", "spin"):
        if a.get("table"):
            o["table"] = sorted([float(x), float(y)] for x, y in a["table"])
        else:
            o["factor"], o["offset"] = a["factor"], a["offset"]
        for k in ("min", "max"):
            if k in a:
                o[k] = a[k]
        o["axis"] = vec(dir_to_ship(a["axis"] / (np.linalg.norm(a["axis"]) or 1)))
        if t != "translate":
            o["center"] = vec(to_ship(a["center"] if a["center"] is not None else np.zeros(3)))
    if t == "select":
        o["cond"] = a["condition"]
    return o


# ---------------------------------------------------------------------------- 2. the surfaces
HOT = {"heatshield", "GearDoorL", "GearDoorR", "NoseDoorL", "NoseDoorR", "BodyFlap"}
METAL = {"gearbays", "payload-bay", "handholds-left", "handholds-right", "footholds-left", "footholds-right"}


def surface(node, geo, m):
    """→ the triangles' material and their UV as the game reads it (v down)."""
    tex, name = geo["texture"], node.name
    uv = m["uv"].copy()
    uv[:, :, 1] = 1 - uv[:, :, 1]
    n = len(uv)
    if "glass" in name:
        return np.full(n, 147), uv
    if tex is None:
        mat = np.full(n, 144)
        for f in range(n):
            c = geo["mats"][m["mat"][f]].rgb
            uv[f, :, 0] = round(255 * c[0]) + 256 * round(255 * c[1])
            uv[f, :, 1] = c[2]
        return mat, uv
    if tex.startswith("hbltel"):
        # (Hubble's arrays: ship.wgsl draws their cells on the side its aperture looks to, the map's copper on their backs)
        return np.full(n, 149 if name == "hst-solar-cells" else 148), cell_uv(tex, uv)
    if name.startswith("SSME"):
        return np.full(n, 143), uv
    if tex.startswith("thermal_wrap"):
        return np.full(n, 146), uv
    if tex == "spstob_1.png":
        return np.full(n, 141 if name in HOT or "elevon" in name else 142 if name in METAL or id(geo) in GEAR_GEO else 140), uv
    return np.full(n, 145), cell_uv(tex, uv)


def thin(pos, uv, target):
    """A dense part thinned to about `target` triangles (Blender's collapse, its UVs kept)."""
    if bpy is None or len(pos) <= target:
        return pos, uv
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
    return P, U


def door_pose(name):
    """The payload bay doors' turn from the file's place (open) to their shut one."""
    a = next(a for a in anims if a["type"] == "rotate" and name in a["objects"])
    return fgrig.rot_about(a["center"], a["axis"], math.radians(fgrig.lookup(sorted(a["table"]), 1.0)))


def turned(P, M, w=1.0):
    return P @ M[:3, :3].T + w * M[:3, 3]


def build(G, shut, tol=0.003):
    """The graph's geometry → pos, nrm, uv, mat, part (triangles)."""
    whole, out = [], []  # (the hull's parts, smoothed together; the others, each alone)

    def take(n):
        if n.geom is not None and (m := fgmesh.triangles(n.geom)) is not None:
            mat, uv = surface(n, n.geom, m)
            pos = m["pos"]
            two = (m["flags"] & 0x20) != 0
            if two.any():  # (fgmesh's back faces: made again after the smoothing)
                k = len(pos) - int(two.sum()) // 2
                pos, uv, mat = pos[:k], uv[:k], mat[:k]
                two = two[:k]
            c = DENSE.get(n.name)
            if c:
                pos, uv = thin(pos, uv, c)
                mat, two = np.full(len(pos), mat[0]), np.zeros(len(pos), bool)
            if n.name in shut:
                pos = turned(pos, shut[n.name])
            rec = (n, pos, uv, mat, two)
            (whole if n.name in HULL else out).append(rec)
        for k in n.kids:
            take(k)

    take(G)
    groups = ([whole] if whole else []) + [[r] for r in out]
    P, N, U, M, T = [], [], [], [], []
    for g in groups:
        tag = np.concatenate([np.stack([np.full(len(r[1]), i), r[3], r[4]], 1) for i, r in enumerate(g)])
        code = tag[:, 0] * 100000 + tag[:, 1] * 10 + tag[:, 2]
        name = g[0][0].name
        p, nn, u, c = smooth_hull(np.concatenate([r[1] for r in g]), np.concatenate([r[2] for r in g]), code, tol=0.004 if len(g) > 1 else tol, depth=0 if name in FLAT or name in DENSE else 4, wide=len(g) == 1 and name.startswith(("RMS", "spaceshutt_spstob_2.005")))
        who, mat, two = c // 100000, c % 100000 // 10, c % 10 > 0
        for i, (n, *_r) in enumerate(g):
            s = who == i
            pp, qq = p[s], nn[s]
            if n.name in shut:
                B = np.linalg.inv(shut[n.name])
                pp, qq = turned(pp, B), turned(qq, B, 0.0)
            back = two[s]
            rev = [0, 2, 1]
            P += [pp, pp[back][:, rev]]
            N += [qq, -qq[back][:, rev]]
            U += [u[s], u[s][back][:, rev]]
            M += [mat[s], mat[s][back]]
            T.append(np.full(len(pp) + int(back.sum()), n.id + 1))
            COUNT[n.name] = COUNT.get(n.name, 0) + len(pp)
    return tuple(np.concatenate(x) for x in (P, N, U, M, T))


def write(path, geo, nodes, extra):
    P, N, U, M, T = geo
    V, idx = fgmesh.dedupe(to_ship(P), dir_to_ship(N), U, M, T)
    tri = idx.reshape(-1, 3)
    ao, baked = fgmesh.bake_ao(V[:, :3], V[:, 3:6], tri[V[tri[:, 0], 8] != 147], rays=AO_RAYS)
    lo, hi = V[:, :3].min(0), V[:, :3].max(0)
    js = json.dumps({"nodes": nodes, "lamps": [], **extra}, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    F = np.zeros((len(V), 10), np.float32)
    F[:, :6] = V[:, :6]
    F[:, 6] = V[:, 8]
    F[:, 7] = V[:, 9] + np.clip(ao, 0, 1) * 0.999
    F[:, 8:10] = V[:, 6:8]
    raw = b"SHTL" + struct.pack("<3I", 1, len(V), len(idx)) + struct.pack("<6f", *lo, *hi) + struct.pack("<I", len(js)) + js + F.tobytes() + idx.tobytes()
    with open(path, "wb") as f:
        f.write(gzip.compress(raw, 9, mtime=0))
    log("written", path, os.path.getsize(path) // 1024, "kB,", len(tri), "triangles,", len(V), "vertices, AO", baked, "bounds", lo.round(2), hi.round(2))


HULL = {"fuselage", "heatshield", "payload-bay-door-left", "payload-bay-door-right"}
FLAT = METAL | {"inboard-elevon-left", "inboard-elevon-right", "outboard-elevon-left", "outboard-elevon-right", "SpeedBrakeL", "SpeedBrakeR", "cockpit-front-glass-outside"}
DENSE = {"LRimL": 4800, "RRimL": 4800, "LRimR": 4800, "RRimR": 4800, "Rim": 700, "Tire": 1100, "LockBraceUpper.BarL": 300, "LockBraceUpper.BarR": 300, "StrutActuator.RodL": 260, "StrutActuator.RodR": 260, "AirDataProbeL": 500, "AirDataProbeR": 500, "omsLeft.001": 1260, "omsRight.001": 1260, "KuReflector": 600}
GEAR_GEO = set()


def geos(n):
    GEAR_GEO.add(id(n))
    for k in n["kids"]:
        geos(k)


geos(gear)
COUNT = {}
G, RIG = rigged(parts, anims)
nodes = [export_node(n, p) for n, p in RIG]
log("rig nodes", len(nodes))
geo = build(G, {n: door_pose(n) for n in ("payload-bay-door-left", "payload-bay-door-right")})
log("triangles by part", dict(sorted(COUNT.items(), key=lambda x: -x[1])[:16]))
SRC = "FlightGear SpaceShuttle (FGAddon): Thorsten Renk, Richard Harrison, Chris Kuhn, Wolf et al."
write(f"{OUT}/orbiter.bin", geo, nodes, {"source": SRC})
with open(f"{OUT}/rig.json", "w") as f:
    json.dump(nodes, f, indent=1)

# ---------------------------------------------------------------------------- the stack: the tank (part 0), a booster (part 1), each at its own centre
COUNT = {}
et, _ = load("et.ac", "tank")
srb, _ = load("srb.ac", "booster")
G, RIG = rigged([et, srb], [select("booster", "shuttle/booster")])
write(f"{OUT}/stack.bin", build(G, {}, 0.02), [export_node(n, p) for n, p in RIG], {"source": SRC})

# ---------------------------------------------------------------------------- the payload: Hubble (part 0, about its grapple pin: x into it is
# −z here, its aperture +y), its berth (part 1, the servicing missions' « Flight Support System », on the bay's sill, its middle at z = 0)
COUNT = {}
hst, _ = load("PayloadBay/HST/hst.ac", "hubble", d=(0.0, 0.0, -BELLY))
SILL_Z = 2.44 - BELLY  # (its trunnions on the sill, 3.8 m up)


def carrier():
    surfs, verts, mats = [], [], []
    for V, F, c in berth(os.path.expanduser("~/Documents/DEV/fg-appareils/sources/nasa-3d-hubble/fss.3ds"), bpy):
        k = len(verts)
        verts += [(y, x, z + SILL_Z) for x, y, z in V.tolist()]
        surfs += [(0x10, len(mats), [(int(i) + k, 0.0, 0.0) for i in f[::-1]]) for f in F]
        mats.append(Material("fss", c, *[(0, 0, 0)] * 3, 0, 0))
    n = {"name": "fss-frame", "kind": "poly", "verts": np.array(verts), "texture": None, "crease": 32.0, "surfs": surfs, "kids": [], "texrep": (1.0, 1.0), "texoff": (0.0, 0.0)}
    return tagged(world("fss", [n]), mats)


FLAT.add("fss-frame")
G, RIG = rigged([hst, carrier()], [select("fss", "shuttle/fss")])
write(f"{OUT}/hubble.bin", build(G, {}, 0.01), [export_node(n, p) for n, p in RIG], {"source": "Hubble: NASA, after FlightGear's SpaceShuttle; its berth: NASA 3D Resources (Hubble SM4 Carriers)"})

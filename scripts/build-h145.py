"""
The Airbus H145 for the game (docs/PLAN-NAVETTE-HELICOPTERES.md, H1): FlightGear's EC145/H145M (GPL v2 — see assets/h145/README.md;
~/Documents/DEV/fg-appareils/sources/ec145-archive, not in the repository) → assets/h145/h145.bin, its rotor made anew as the D-3's: five
bearingless blades of 10.80 m where the source has the older craft's four.

  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python scripts/build-h145.py [-- path/to/ec145-archive]
  python scripts/build-h145-maps.py          (the texture layers, KTX2)

 1. the AC3D files read (scripts/a320/fgac.py); the parts that move put under the rig's nodes written here (NODES), read by src/a320/rig.ts:
    the doors, the pedals, the landing light, the main rotor (its turn, each blade's flap and pitch, its swashplate), the Fenestron's fan;
 2. the coarse hull made smooth (scripts/shuttle/smooth.py), its doors and its glass with it;
 3. ambient occlusion per vertex, everything shut;
 4. written in the ship's frame (x to its left, y up, z its nose; metres; the belly at y = 0, the main rotor's mast at z = 0):
    ship = (−y, z + 0.85, −x) of FlightGear's model frame (x aft, y right, z up).

Binary: as assets/a320/a320.bin (scripts/build-a320.py), magic "A320", its materials (ship.wgsl a320Mat): 100 the fuselage's paint (layer 0), 102
the inside (layer 1: scripts/h145/layers.py), 103 the tail's paint (layer 2), 112 the skids, 110 bare metal, 107–109 the lenses, 127 clear
glass — and 116, a turning rotor's blur (its radius's share in u, its azimuth's in v).
"""
import gzip, json, math, os, struct, sys, time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for p in ("/scripts/h145", "/scripts/shuttle", "/scripts/a320", "/scripts"):
    sys.path.insert(0, ROOT + p)
from a320 import fgmesh  # noqa: E402
from fgac import read_ac, walk  # noqa: E402
from layers import cell_uv, swatch_uv  # noqa: E402
from smooth import smooth_hull  # noqa: E402

try:
    import bpy
except ImportError:
    bpy = None

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
MOD = (argv[0] if argv else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec145-archive")) + "/Models"
OUT = ROOT + "/assets/h145"
os.makedirs(OUT, exist_ok=True)
AO_RAYS = 32
t0 = time.time()


def log(*a):
    print("##", f"{time.time() - t0:6.1f}s", *a, flush=True)


FG2SHIP = np.array([[0, -1.0, 0], [0, 0, 1.0], [-1.0, 0, 0]])
BELLY = 0.85
to_ship = lambda p: np.asarray(p, float) @ FG2SHIP.T + np.array([0.0, BELLY, 0.0])
dir_to_ship = lambda d: np.asarray(d, float) @ FG2SHIP.T
vec = lambda v: [round(float(x), 6) for x in v]
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)

# ---------------------------------------------------------------------------- 1. the rig: its nodes, in FlightGear's frame
NODES = []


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
STILL = -1
MAST = (0.0, 0.0, 0.0)
UP = (0.0, 0.0, 1.0)
HUB_Z = 1.83  # (the blades' plane at the mast)
R, CHORD, BLADES = 5.4, 0.29, 5
TWIST = math.radians(-10)

# (the rotor turns from the nose to its left: counter-clockwise from above — + about the mast; each blade flaps about a line across it at
# a tenth of the radius, twists about itself)
SPIN = node(STILL, "spin", "h145/rotor", UP, MAST, name="rotor")
BLADED = node(SPIN, "select", cond=["not", over("h145/disc")], name="blades")
blade_nodes = []
for k in range(BLADES):
    a = 2 * math.pi * k / BLADES
    out, along = np.array([-math.cos(a), -math.sin(a), 0.0]), np.array([math.sin(a), -math.cos(a), 0.0])
    # (along: the way it goes; flapping up turns it about −along… the tip up: right-handed about `along` × … checked in tests/heli-pose.test.ts)
    f = node(BLADED, "rotate", f"h145/flap-{k}", np.cross(out, UP), out * 0.1 * R + np.array([0, 0, HUB_Z]), name=f"flap-{k}")
    blade_nodes.append((node(f, "rotate", f"h145/pitch-{k}", out, (0, 0, HUB_Z), name=f"pitch-{k}"), out, along))
# (the blur: the disc's tilt in the craft's frame, then its turn)
TILT = node(STILL, "rotate", "h145/tilt-fore", (0.0, 1.0, 0.0), (0, 0, HUB_Z), name="tilt-fore")
TILT = node(TILT, "rotate", "h145/tilt-left", (1.0, 0.0, 0.0), (0, 0, HUB_Z), name="tilt-left")
TILT = node(TILT, "spin", "h145/rotor", UP, MAST, name="disc")
DISC = node(TILT, "select", cond=over("h145/disc"), name="disc")
SWASH = node(STILL, "rotate", "h145/swash-fore", (0.0, 1.0, 0.0), (0, 0, 1.6), name="swash-fore")
SWASH = node(SWASH, "rotate", "h145/swash-left", (1.0, 0.0, 0.0), (0, 0, 1.6), name="swash-left")
SWASH = node(SWASH, "translate", "h145/swash-up", UP, name="swash-up")
SWASH_SPIN = node(SWASH, "spin", "h145/rotor", UP, MAST, name="swash-spin")
# (the fan, in its duct: seen from the left it turns its top forward; its blades' pitch)
FAN_AT = (6.748, 0.088, 1.008)
FAN = node(STILL, "spin", "h145/fan", (0.0, 1.0, 0.0), FAN_AT, name="fan")
FAN_BLADED = node(FAN, "select", cond=["not", over("h145/fan-disc")], name="fan-blades")
FAN_DISC = node(FAN, "select", cond=over("h145/fan-disc"), name="fan-disc")
DOOR = {}
# (the crew's doors on their front pillar, the sliding ones out 7 cm then back 1.2 m, the clamshells at the back)
for side, y in (("L", -1), ("R", 1)):
    a, b = np.array([-2.311, 0.866 * y, 0.688]), np.array([-2.86, 0.866 * y, -0.148])
    DOOR["front" + side] = node(STILL, "rotate", f"h145/door-front{side}", (a - b) * -y, a, factor=70.0, name="front" + side)
    s = node(STILL, "translate", f"h145/door-slide{side}", (0.0, y, 0.0), table=[[0, 0], [0.12, 0.07], [1, 0.07]], name="slide-out" + side)
    DOOR["slide" + side] = node(s, "translate", f"h145/door-slide{side}", (1.0, 0.0, -0.05), table=[[0, 0], [0.1, 0], [1, 1.2]], name="slide" + side)
    DOOR["rear" + side] = node(STILL, "rotate", f"h145/door-rear{side}", (0.273 * y, -0.033, 0.371 * y), (0.979, 0.827 * y, -0.148), factor=100.0, name="rear" + side)
PEDAL = {
    "L": node(STILL, "rotate", "h145/pedal", (0.0, 1.0, 0.0), (-3.017, 0, -0.234), factor=20.0, name="pedalsL"),
    "R": node(STILL, "rotate", "h145/pedal", (0.0, 1.0, 0.0), (-3.017, 0, -0.234), factor=-20.0, name="pedalsR"),
}
# (the search-and-landing light under the belly: turned down from its housing)
LAND_AT = np.array([-2.38, 0.26, -0.70])
LAMP = node(STILL, "rotate", "h145/landing-light", (0.0, 1.0, 0.0), LAND_AT + np.array([0.004, 0, -0.004]), factor=-80.0, name="landing-light")

# ---------------------------------------------------------------------------- 2. the meshes: (part, whole hull or alone, pos, uv, mat, crease, nrm)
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


SKIP = {
    "FixedGlassin", "WindowDBLin", "WindowDBRin", "WindowDFLin", "WindowDFRin", "WindowDRLin", "WindowDRRin", "headsetholder", "book",
    "DoorJettisonL", "DoorJettisonR", "rotor", "decals", "ExitSigns", "SunP", "strobes",
}
GLASS = {"FixedGlass", "WindowDBL", "WindowDBR", "WindowDFL", "WindowDFR", "WindowDRL", "WindowDRR"}
HULL = {"fuselage", "FrontdoorL", "FrontdoorR", "BackdoorL", "BackdoorR", "ReardoorL", "ReardoorR"} | GLASS


def part_of(name):
    for side in "LR":
        if name in (f"Frontdoor{side}", f"intFrontdoor{side}", f"SlideWindowDF{side}", f"WindowDF{side}", f"FrontdoorHandle{side}", f"FrontdoorHandleOut{side}", f"ManualInDoor{side}", f"FrontdoorPlacard{side}"):
            return DOOR["front" + side]
        if name in (f"Backdoor{side}", f"intBackdoor{side}", f"WindowDB{side}", f"BackdoorHandleOut{side}"):
            return DOOR["slide" + side]
        if name in (f"Reardoor{side}", f"intReardoor{side}", f"WindowDR{side}"):
            return DOOR["rear" + side]
        if name in (f"pedalCo{side}", f"pedalPlt{side}"):
            return PEDAL[side]
    return STILL


PAINT = "EC-145_Gendarmerie_tex1.png"
# (what stands on the inner faces: a pale grey lining, as the cabin's)
LINING = (0.42, 0.43, 0.44)


def take(path, part=None, d=(0, 0, 0), only=None, thin=None, metal=False, turn=None):
    mats, root = read_ac(MOD + "/" + path)
    for n, _ in walk(root):
        name = n["name"]
        if not n["surfs"] or name in SKIP or (only and not only(name)):
            continue
        m = fgmesh.triangles(n)
        if m is None:
            continue
        pos, nrm, uv = m["pos"], m["nrm"], m["uv"].copy()
        if turn is not None:
            pos, nrm = pos @ turn.T, nrm @ turn.T
        pos = pos + np.asarray(d, float)
        uv[:, :, 1] = 1 - uv[:, :, 1]
        tex = n["texture"]
        k = len(pos)
        if name in GLASS:
            mat = np.full(k, 127)
        elif tex == PAINT and name in ("floor", "footplate", "footplate.001"):
            mat = np.full(k, 102)
            uv[:] = swatch((0.15, 0.155, 0.165))
        elif tex == PAINT:
            uv -= np.floor(uv.min(1) + 1e-3)[:, None]
            mat = np.full(k, 100)
        elif tex == "TailM.png":
            mat = np.full(k, 103)
        elif tex == "blackskids.png":
            mat = np.full(k, 112)
        elif tex in ("center-spar.png", "bk117seat.png", "pedal.png", "bag-texture.png", "book-texture.png", "fireex.png", "glaresh-texture.png", "seat.png"):
            mat = np.full(k, 102)
            uv = cell_uv(tex, uv)
        else:
            mat = np.full(k, 110 if metal else 102)
            for f in range(k):
                c = mats[m["mat"][f]]
                rgb = LINING if name.startswith("int") else c.rgb
                uv[f] = packed(rgb) if metal else swatch(rgb)
                if c.trans > 0.2:
                    mat[f], uv[f] = 109, 0
        if thin:
            pos, uv, nrm, mat = thinned(pos, uv, thin, mat)
        put(part_of(name) if part is None else part, pos, uv, mat, nrm, name in HULL)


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


take("ec145.ac")
take("tail-m.ac", only=lambda n: not n.startswith(("Tblade", "bladehubs", "rotor_disc", "fuselage.002")))
take("tail-m.ac", FAN, only=lambda n: n == "bladehubs")
take("mainrotor/hub.ac", SWASH, metal=True, only=lambda n: n in ("swashplate", "swashplate_cap"))
take("mainrotor/hub.ac", SWASH_SPIN, metal=True, only=lambda n: n in ("swashplate_rotor", "swashplate_cap_up"))
take("mainrotor/hub.ac", STILL, metal=True, only=lambda n: n in ("coll_ctrl", "lat_ctrl_l", "long_ctrl", "mixlever21", "mixlever22", "mixleverro", "mixlever20", "mixlever_U"))
take("mainrotor/hub.ac", SPIN, metal=True, only=lambda n: n in ("rotoraxis", "scissorlink_low", "scissorlink_up"))
take("Divers/LandingLight/landinglight.ac", STILL, LAND_AT, only=lambda n: n == "pod")
take("Divers/LandingLight/landinglight.ac", LAMP, LAND_AT, only=lambda n: n != "pod")
# (the cabin: two rows of three, face to face — the « VIP » seat of the source, thinned)
for row, x, yaw in ((0, -1.35, 180), (1, 0.42, 0)):
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    for y in (-0.5, 0.0, 0.5):
        take("Divers/Seats/seat.ac", STILL, (x, y, -0.42), thin=900, turn=np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]]))
log("source parts", len(OUTP), "triangles", sum(len(o[2]) for o in OUTP))

# ---------------------------------------------------------------------------- the main rotor of the D-3
TITAN, STEEL, RUBBER, GREY, TIP, EDGE = (0.62, 0.62, 0.6), (0.72, 0.72, 0.74), (0.07, 0.07, 0.075), (0.2, 0.21, 0.23), (0.78, 0.1, 0.05), (0.5, 0.5, 0.52)


def section(chord, thick, n=9):
    """A NACA 230-like section about its quarter chord: (along the way it goes, up), wound for a loft outwards."""
    x = (1 - np.cos(np.linspace(0, math.pi, n))) / 2
    half = thick / 0.2 * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x**2 + 0.2843 * x**3 - 0.1036 * x**4)
    camber = 0.018 * np.sin(math.pi * np.minimum(x / 0.3, 1) / 2) * np.where(x > 0.3, (1 - x) / 0.7, 1.0)
    up, lo = camber + half, camber - half
    pts = [((0.25 - a) * chord, b * chord) for a, b in zip(x[::-1], up[::-1])] + [((0.25 - a) * chord, b * chord) for a, b in zip(x[1:-1], lo[1:-1])]
    return np.array(pts)


for part, out, along in blade_nodes:
    B = Made()
    at = lambda r, pts, tw, dx=0.0, dz=0.0: np.array([out * r + along * (dx + a * math.cos(tw) - b * math.sin(tw)) + np.array([0, 0, HUB_Z + dz + a * math.sin(tw) + b * math.cos(tw)]) for a, b in pts])
    oval = lambda w, h, n=16: np.array([(w * math.cos(t), h * math.sin(t)) for t in (2 * math.pi * j / n for j in range(n))])
    tw = lambda r: TWIST * (r / R - 0.7)
    # (the flexbeam's root bolted on the mast's plate, the pitch cuff round it, its damper, its horn)
    B.loft([at(r, oval(w, h), 0) for r, w, h in ((0.12, 0.075, 0.028), (0.27, 0.07, 0.022))], 110, packed(TITAN))
    B.loft([at(r, oval(w, h), tw(r) * k) for r, w, h, k in ((0.25, 0.085, 0.052, 0.2), (0.4, 0.105, 0.056, 0.4), (0.7, 0.095, 0.05, 0.7), (1.0, 0.09, 0.034, 1), (1.18, 0.1, 0.024, 1))], 102, swatch(GREY))
    B.loft([at(r, oval(0.045, 0.02), 0, 0.0, 0.058) for r in (0.29, 0.37)], 102, swatch(RUBBER))
    B.loft([at(r, oval(0.045, 0.02), 0, 0.0, -0.058) for r in (0.29, 0.37)], 102, swatch(RUBBER))
    B.tube(out * 0.31 + along * 0.08 + np.array([0, 0, HUB_Z]), out * 0.27 + along * 0.17 + np.array([0, 0, HUB_Z - 0.01]), 0.018, 110, packed(STEEL), 10)
    B.tube(out * 0.16 + along * 0.14 + np.array([0, 0, 1.63]), out * 0.27 + along * 0.17 + np.array([0, 0, HUB_Z - 0.02]), 0.011, 110, packed(STEEL), 8)
    # (the blade: straight to 92 %, its tip swept back and thinned; red tips, an erosion strip of steel on its nose)
    rs = [1.1, 1.35, 1.8, 2.4, 3.0, 3.6, 4.2, 4.72, 4.74, 4.97, 5.12, 5.25, 5.34, 5.39, R]
    rings = []
    for r in rs:
        s = max(0.0, (r - 0.92 * R) / (0.08 * R))
        grow = min(1.0, 0.62 + 0.38 * (r - 1.1) / 0.45)
        c = CHORD * grow * (1 - 0.42 * s**2)
        rings.append(at(r, section(c, (0.12 if r > 1.35 else 0.16) * (1 - 0.35 * s)), tw(r), -0.13 * s**2))
    n = len(rings[0])
    for (ra, A), (rb, Bb) in zip(zip(rs, rings), zip(rs[1:], rings[1:])):
        for j in range(n):
            nose = j in (7, 8, 9)
            paint = TIP if ra >= 4.74 else GREY
            B.quad(A[j], A[(j + 1) % n], Bb[(j + 1) % n], Bb[j], 110 if nose else 102, packed(EDGE) if nose else swatch(paint))
    c = rings[-1].mean(0)
    for j in range(n):
        B.P.append((c, rings[-1][j], rings[-1][(j + 1) % n]))
        B.U.append([swatch(TIP)] * 3)
        B.M.append(102)
    B.done(part, 50)

H = Made()
# (the mast, its plate of five lobes, its cap)
lobe = lambda z, k=1.0: np.array([[-(q := k * (0.17 + 0.05 * math.cos(5 * t))) * math.cos(t), -q * math.sin(t), z] for t in (2 * math.pi * j / 60 for j in range(60))])
ring = lambda q, z, n=40: np.array([[-q * math.cos(t), -q * math.sin(t), z] for t in (2 * math.pi * j / n for j in range(n))])
H.loft([ring(0.055, 1.12), ring(0.055, 1.79)], 110, packed(STEEL))
H.loft([lobe(1.785, 0.96), lobe(1.795), lobe(1.812), lobe(1.822, 0.97)], 110, packed(TITAN))
H.loft([lobe(1.842, 0.97), lobe(1.85), lobe(1.866), lobe(1.876, 0.96)], 110, packed(TITAN))
H.loft([ring(0.1, 1.875), ring(0.1, 1.9), ring(0.085, 1.925), ring(0.045, 1.945), ring(0.004, 1.95)], 102, swatch(GREY))
for j in range(10):
    a = 2 * math.pi * (j + 0.5) / 10
    p = np.array([-0.135 * math.cos(a), -0.135 * math.sin(a), 1.876])
    H.tube(p, p + np.array([0, 0, 0.018]), 0.014, 110, packed(STEEL), 6)
H.done(SPIN)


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


disc(DISC, (0, 0, HUB_Z), (-1.0, 0, 0), (0, -1.0, 0), 0.35, R, math.tan(math.radians(0.0)))

# ---------------------------------------------------------------------------- the Fenestron: ten blades unevenly spread (its note is a hiss)
SPREAD = [0, 36.9, 70.9, 109.0, 143.1, 180.0, 216.9, 250.9, 289.0, 323.1]
FR = 0.575
for deg in SPREAD:
    a = math.radians(deg)
    out, along = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
    B = Made()
    rings = []
    for q in (0.2, 0.3, 0.42, 0.52, FR - 0.004):
        tw = math.radians(34 - 32 * (q - 0.2) / 0.375)
        rings.append(np.array([np.array(FAN_AT) + out * q + along * (x * math.cos(tw) - z * math.sin(tw)) + np.array([0, 1.0, 0]) * (x * math.sin(tw) + z * math.cos(tw)) for x, z in section(0.078 if q > 0.25 else 0.06, 0.11, 7)][::-1]))
    B.loft(rings, 102, swatch((0.13, 0.13, 0.14)))
    B.done(FAN_BLADED, 50)
disc(FAN_DISC, FAN_AT, (0, 0, 1.0), (1.0, 0, 0), 0.2, FR - 0.004, 0.0, 60, 2)


# ---------------------------------------------------------------------------- the lamps: their lenses, their places
def lens(p, r, mat, stretch=(1, 1, 1)):
    L = Made()
    p = np.array(p, float)
    rows = []
    for i in range(6):
        t = math.pi * i / 5
        rows.append(np.array([p + r * np.array(stretch) * np.array([math.sin(t) * math.cos(u), math.sin(t) * math.sin(u), -math.cos(t)]) for u in (2 * math.pi * j / 12 for j in range(12))]))
    L.loft(rows, mat, (0.0, 0.0), ends=False)
    L.done(STILL, 80)


LAMPS = [
    ("nav", "green", (5.2, 1.325, 0.755), ""),
    ("nav", "red", (5.2, -1.325, 0.755), ""),
    ("nav", "white", (7.66, -0.026, 1.29), ""),
    ("beacon", "red", (7.07, -0.045, 2.81), ""),
    ("strobe", "white", (0.97, 0.87, 0.017), ""),
    ("strobe", "white", (0.97, -0.87, 0.017), ""),
    ("landing", "white", tuple(LAND_AT + np.array([0.13, 0, -0.03])), "lamp"),
    ("taxi", "white", (-3.2, 0.0, -0.5), ""),
]
lamps = []
for kind, colour, p, on in LAMPS:
    rec = {"kind": kind, "colour": colour, "p": vec(to_ship(p))}
    if on:
        rec["node"] = LAMP
    elif kind != "taxi":
        lens(p, 0.035, {"red": 107, "green": 108, "white": 109}[colour], (1.4, 1, 1) if kind != "beacon" else (1, 1, 1.5))
    lamps.append(rec)
log("with what is drawn here", sum(len(o[2]) for o in OUTP), "triangles; swatches", len(SWATCHES))

# ---------------------------------------------------------------------------- 3. smoothed, joined, its occlusion baked, written
P, N, U, M, T = [], [], [], [], []
# (the hull with its doors and its glass; the boom, its fin and its shroud)
for whole in ([o for o in OUTP if o[1]], [o for o in OUTP if not o[1] and o[4][0] == 103]):
    code = np.concatenate([np.stack([np.full(len(o[2]), i), o[4]], 1) for i, o in enumerate(whole)])
    p, nn, u, c = smooth_hull(np.concatenate([o[2] for o in whole]), np.concatenate([o[3] for o in whole]), code[:, 0] * 1000 + code[:, 1], tol=0.0025, depth=3)
    P.append(p), N.append(nn), U.append(u), M.append(c % 1000)
    T.append(np.array([o[0] for o in whole])[c // 1000] + 1)
    log("smoothed", len(code), "→", len(p), "triangles")
for part, hull, pos, uv, mat, nrm in OUTP:
    if not hull and mat[0] != 103:
        P.append(pos), N.append(nrm), U.append(uv), M.append(mat), T.append(np.full(len(pos), part + 1))
P, N, U, M, T = (np.concatenate(x) for x in (P, N, U, M, T))
# (the skids' tubes and the thin shells are one-sided in the source: their backs too)
V, idx = fgmesh.dedupe(to_ship(P), dir_to_ship(N), U, M, T)
tri = idx.reshape(-1, 3)
solid = ~np.isin(V[tri[:, 0], 8], (107, 108, 109, 116, 127))
ao, baked = fgmesh.bake_ao(V[:, :3], V[:, 3:6], tri[solid], rays=AO_RAYS)
lo, hi = V[:, :3].min(0), V[:, :3].max(0)
js = json.dumps({"nodes": NODES, "lamps": lamps, "source": "FlightGear EC145/H145M (GPL v2); its D-3 rotor and Fenestron blades: this game's"}, separators=(",", ":")).encode()
js += b" " * ((4 - len(js) % 4) % 4)
F = np.zeros((len(V), 10), np.float32)
F[:, :6] = V[:, :6]
F[:, 6] = V[:, 8]
F[:, 7] = V[:, 9] + np.clip(ao, 0, 1) * 0.999
F[:, 8:10] = V[:, 6:8]
raw = b"A320" + struct.pack("<3I", 1, len(V), len(idx)) + struct.pack("<6f", *lo, *hi) + struct.pack("<I", len(js)) + js + F.tobytes() + idx.astype(np.uint32).tobytes()
with open(f"{OUT}/h145.bin", "wb") as f:
    f.write(gzip.compress(raw, 9, mtime=0))
with open(f"{OUT}/rig.json", "w") as f:
    json.dump({"nodes": NODES, "lamps": lamps, "swatches": SWATCHES}, f, indent=1)
log("written", os.path.getsize(f"{OUT}/h145.bin") // 1024, "kB,", len(tri), "triangles,", len(V), "vertices, AO", baked, "bounds", lo.round(2), hi.round(2))
log("by material", {int(k): int(n) for k, n in zip(*np.unique(M, return_counts=True))})

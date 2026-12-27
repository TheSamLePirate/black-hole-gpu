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
sys.path.insert(0, ROOT + "/scripts/heli")
from craft import *  # noqa: E402, F403
from craft import fgmesh  # noqa: E402
from fgac import read_ac, walk  # noqa: E402
from layers import cell_uv  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
MOD = (argv[0] if argv else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec145-archive")) + "/Models"
OUT = ROOT + "/assets/h145"
os.makedirs(OUT, exist_ok=True)
# (the belly at y = 0, the mast at z = 0)
origin((0.0, 0.85, 0.0))

# ---------------------------------------------------------------------------- 1. the rig: its nodes, in FlightGear's frame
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
OUTSIDE = node(STILL, "select", cond=over("h145/crew"), name="crew")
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
SKIP = {
    "FixedGlassin", "WindowDBLin", "WindowDBRin", "WindowDFLin", "WindowDFRin", "WindowDRLin", "WindowDRRin", "headsetholder", "book",
    "DoorJettisonL", "DoorJettisonR", "rotor", "decals", "ExitSigns", "SunP", "strobes",
    # (two stops on the glass overhead: from the seat, with the glass unseen, they hang in the air)
    "GlassSpacer",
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


def islands(pos, most):
    """The triangles of what stands alone — joined by its corners to nothing else — and is no larger than `most` [m]."""
    q, inv = np.unique(np.round(pos.reshape(-1, 3), 4), axis=0, return_inverse=True)
    t = inv.reshape(-1, 3)
    lab = np.arange(len(q))
    while True:
        low = lab[t].min(1)
        new = lab.copy()
        for c in range(3):
            np.minimum.at(new, t[:, c], low)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    out = np.zeros(len(t), bool)
    at = lab[t[:, 0]]
    for k in np.unique(at):
        p = q[lab == k]
        if np.linalg.norm(np.ptp(p, axis=0)) < most:
            out |= at == k
    return out


def take(path, part=None, d=(0, 0, 0), only=None, thin=None, metal=False, turn=None):
    mats, root = read_ac(path if os.path.isabs(path) else MOD + "/" + path)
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
        elif tex in ("center-spar.png", "bk117seat.png", "pedal.png", "bag-texture.png", "book-texture.png", "fireex.png", "glaresh-texture.png", "seat.png", "general_pilot.png"):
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
        if name == "fuselage":
            # (its probes on the nose, seen from the seat with no hull under them — drawn from outside alone —: from there they hung in the air)
            small = islands(pos, 0.25) & (pos[:, :, 0].mean(1) < -2.8)
            log("probes of the nose:", int(small.sum()), "triangles")
            put(OUTSIDE, pos[small], uv[small], mat[small], nrm[small], False)
            pos, uv, mat, nrm = pos[~small], uv[~small], mat[~small], nrm[~small]
        put(part_of(name) if part is None else part, pos, uv, mat, nrm, name in HULL)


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
# (its two pilots, seen from outside only: FlightGear's EC130's one, put on each seat — its cushion's top, its back)
CREW = os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec130/Models/People/general_pilot.ac")
for y in (0.39, -0.425):
    take(CREW, OUTSIDE, (1.8, y + 0.675, 0.635), only=lambda n: True)
log("source parts", len(OUTP), "triangles", sum(len(o[2]) for o in OUTP))

# ---------------------------------------------------------------------------- the main rotor of the D-3
TITAN, STEEL, RUBBER, GREY, TIP, EDGE = (0.62, 0.62, 0.6), (0.72, 0.72, 0.74), (0.07, 0.07, 0.075), (0.2, 0.21, 0.23), (0.78, 0.1, 0.05), (0.5, 0.5, 0.52)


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

write(f"{OUT}/h145.bin", lamps, "FlightGear EC145/H145M (GPL v2); its D-3 rotor and Fenestron blades: this game's", 103)

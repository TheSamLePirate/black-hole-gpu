"""
The Airbus H130 (EC130 T2) for the game (docs/PLAN-NAVETTE-HELICOPTERES.md, H8): FlightGear's EC130 (GPL v2 or later — see assets/ec130/README.md;
~/Documents/DEV/fg-appareils/sources/ec130, not in the repository) → assets/ec130/ec130.bin, its three blades and its Fenestron's ten drawn here.

  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python scripts/build-ec130.py [-- path/to/ec130]
  python scripts/build-ec130-maps.py          (the texture layers, KTX2)

As scripts/build-h145.py, on the same tools (scripts/heli/craft.py): the parts that move put under the rig's nodes written here, the coarse hull
made smooth, ambient occlusion per vertex, written in the ship's frame (x to its left, y up, z its nose; metres; the skids at y = −0.49, the main
rotor's mast at z = 0): ship = (−y, z + 1.3, −x − 1.987) of FlightGear's model frame (x aft, y right, z up).

What the T2 does not carry is left in the source: the B4's doors and air intake, the wide holds, the baskets, the hoist, the floats, the snow
shoes, the stretcher, the searchlight, the second set of controls. Shown from outside only (« ec130/crew »): the pilot, three passengers, and
the panel, the stick and the lever, which the cockpit's own file draws from inside (scripts/build-ec130-cockpit.py).
"""
import math, os, re, sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT + "/scripts/heli")
from craft import *  # noqa: E402, F403
from craft import fgmesh  # noqa: E402
from ec130_layers import CELLS, cell_uv  # noqa: E402
from fgac import read_ac, walk  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
MOD = (argv[0] if argv else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec130")) + "/Models"
OUT = ROOT + "/assets/ec130"
os.makedirs(OUT, exist_ok=True)
origin((0.0, 1.3, -1.987))

# ---------------------------------------------------------------------------- 1. the rig: its nodes, in FlightGear's frame
HUB = np.array([-1.987, 0.0, 1.355])
# (its mast leans 3° ahead: what follows is written in the rotor's own frame — x aft, y right, z along the mast)
LEAN = math.radians(-3)
MAST = np.array([[math.cos(LEAN), 0, math.sin(LEAN)], [0, 1, 0], [-math.sin(LEAN), 0, math.cos(LEAN)]])
at_hub = lambda p: HUB + MAST @ np.asarray(p, float)
way = lambda d: MAST @ np.asarray(d, float)
UP = way((0, 0, 1.0))
R, CHORD, BLADES = 5.345, 0.35, 3
TWIST = math.radians(-12)

OUTSIDE = node(STILL, "select", cond=over("ec130/crew"), name="crew")
SPIN = node(STILL, "spin", "ec130/rotor", UP, HUB, name="rotor")
BLADED = node(SPIN, "select", cond=["not", over("ec130/disc")], name="blades")
blade_nodes = []
for k in range(BLADES):
    a = 2 * math.pi * k / BLADES
    # (it turns clockwise seen from above: the way each blade goes is the other one from the H145's; + of pitch raises its nose)
    out, along = np.array([-math.cos(a), -math.sin(a), 0.0]), np.array([-math.sin(a), math.cos(a), 0.0])
    f = node(BLADED, "rotate", f"ec130/flap-{k}", way(np.cross(out, (0, 0, 1.0))), at_hub(out * 0.22), name=f"flap-{k}")
    blade_nodes.append((node(f, "rotate", f"ec130/pitch-{k}", way(-out), HUB, name=f"pitch-{k}"), out, along))
TILT = node(STILL, "rotate", "ec130/tilt-fore", (0.0, 1.0, 0.0), HUB, name="tilt-fore")
TILT = node(TILT, "rotate", "ec130/tilt-left", way((1.0, 0.0, 0.0)), HUB, name="tilt-left")
TILT = node(TILT, "spin", "ec130/rotor", UP, HUB, name="disc")
DISC = node(TILT, "select", cond=over("ec130/disc"), name="disc")
PLATE = at_hub((0, 0, -0.43))
SWASH = node(STILL, "rotate", "ec130/swash-fore", (0.0, 1.0, 0.0), PLATE, name="swash-fore")
SWASH = node(SWASH, "rotate", "ec130/swash-left", way((1.0, 0.0, 0.0)), PLATE, name="swash-left")
SWASH = node(SWASH, "translate", "ec130/swash-up", UP, name="swash-up")
SWASH_SPIN = node(SWASH, "spin", "ec130/rotor", UP, HUB, name="swash-spin")
FAN_AT = np.array((4.409, -0.045, 0.102))
FAN = node(STILL, "spin", "ec130/fan", (0.0, 1.0, 0.0), FAN_AT, name="fan")
FAN_BLADED = node(FAN, "select", cond=["not", over("ec130/fan-disc")], name="fan-blades")
FAN_DISC = node(FAN, "select", cond=over("ec130/fan-disc"), name="fan-disc")
DOOR = {}
for side, y in (("L", -1.0), ("R", 1.0)):
    a, b = np.array([-4.42, 0.99 * y, -0.62]), np.array([-4.19, 0.95 * y, -0.08])
    DOOR["front" + side] = node(STILL, "rotate", f"ec130/door-front{side}", (b - a) * y, a, factor=75.0, name="front" + side)
    s = node(STILL, "translate", f"ec130/door-slide{side}", (0.0, y, 0.0), table=[[0, 0], [0.05, 0], [0.1, 0.03], [1, 0.07]], name="slide-out" + side)
    DOOR["slide" + side] = node(s, "translate", f"ec130/door-slide{side}", (1.0, 0.0, 0.0), table=[[0, 0], [1, 0.85]], name="slide" + side)
    a, b = np.array([-2.38, 0.99 * y, -0.19]), np.array([-1.59, 0.77 * y, -0.16])
    DOOR["rear" + side] = node(STILL, "rotate", f"ec130/door-rear{side}", (b - a) * y, a, factor=100.0, name="rear" + side)
PEDAL = {s: node(STILL, "rotate", "ec130/pedal", (0.0, 1.0, 0.0), (-4.61, -0.67, -1.01), factor=f, name="pedals" + s) for s, f in (("l", 18.0), ("r", -18.0))}

# ---------------------------------------------------------------------------- 2. the meshes
SKIP = re.compile(
    r"^(fuselage|fuselage_air_in|fuselage_luggage.w|frontdoorl|frontdoorr(\.001)?|windowr(\.00[12])?|backdoorl|backdoorr(\.001)?|windowbr(\.00[12])?|block|"
    r"basket.*|snowshoes|hoist.*|hook.*|FLIR|slight.*|floats.*|luggage.w.*|luggagebox.*|luggager_(in_)?slight|Plane\.005.*|navlight_(back|left|right)|taxilight.*|"
    r"landing_light.*|windscreen_inside.*|mirror.*|stretcher.*|bar_head|beltp.*|frame_(lower|upper)|belt_fl|seat_pass_front_l_frame|Seatback\.004|"
    r"seat_upholstery_(low|up)\.004|seat_gripr\.004|stickr.*|stickpipe\.001|grip(head)?\.001|pedalr[lr]|peadlr_cover|collectiver.*|basis\.001|collectivehead\.001|"
    r"knobs\.001|lever\.00[4-7]|vor_2_roof|adf.*|dme|dme_base|antenna_(flat|square|tail).*|antenna_roof_frontl|tail_filter_prot|gear_(strobe_)?light.*|vuhf_front|"
    r"doorbox|door_(cyl|rod|in)|luggage._(cyl|rod).|panel_shelf)$"
)
# (from outside alone: what the cockpit's own file draws)
SEEN_OUT = re.compile(r"^(panel_instr|panel_warn|grip|griphead|stickpipe|stickl_.*|collectivel_.*|basis|collectivehead|knobs|lever(\.00[123])?)$")
WHOLE = re.compile(r"^(fuselage(_air_in)?_t2|frontdoor[lr]_t2|backdoor[lr]_t2|luggage[lr]|windscreen(_frame)?|window.*|windows_roof|pilotw|top_expipes_t2)$")
GLASSY = {"colored_glas", "Windscreen", "windscreen", "Material.015", "mirror2"}


def part_of(name):
    for s, S in (("l", "L"), ("r", "R")):
        if re.match(rf"^(frontdoor{s}(_t2)?(\.00\d)?|window{s}(_t2)?(\.00\d)?{'|pilotw' if s == 'l' else ''})$", name):
            return DOOR["front" + S]
        if re.match(rf"^(backdoor{s}(_t2)?(\.00\d)?|windowb{s}(_t2)?|doorb{s}_(lever|hinge)(_t2)?)$", name):
            return DOOR["slide" + S]
        if re.match(rf"^luggage{s}(_in)?$", name):
            return DOOR["rear" + S]
        if name == f"pedall{s}":
            return PEDAL[s]
    return OUTSIDE if SEEN_OUT.match(name) else STILL


# (the inside's colours: a pale lining, a charcoal floor, tan leather over dark shells)
LINING, FLOOR, TAN, SHELL, BLACK, STEEL, ALU = (0.5, 0.5, 0.49), (0.075, 0.077, 0.083), (0.33, 0.18, 0.085), (0.12, 0.122, 0.13), (0.03, 0.03, 0.033), (0.55, 0.55, 0.56), (0.7, 0.7, 0.7)
COLOUR = [
    (r"interior_front|frontdoor.*|backdoor.*|luggage._in|Cylinder.*|Plane\.001", LINING),
    (r"floor|carpet|seatstand.*|collectiver_box|pedalr_coverbox", FLOOR),
    (r"seat_upholstery.*|Seatback.*", TAN),
    (r"seat_(frame|pass|gripr).*", SHELL),
    (r"belt.*", (0.05, 0.05, 0.055)),
    (r"instruments_box|panel_.*|switchpanel.*", (0.055, 0.057, 0.062)),
    (r"windscreen_frame|window.*|pilotw", BLACK),
    (r"grip.*|collectivehead|collectivel_(leather|grip).*", (0.05, 0.05, 0.053)),
    (r"antenna.*|vor.*|vuhf|dme.*|gps.*", (0.72, 0.73, 0.75)),
]


# (the source's seats and vents are as fine as its hull: thinned, in triangles)
COUNT = {}
THIN = [
    (r"seat_(frame|pass).*", 1100),
    (r"seat_upholstery_low.*", 420),
    (r"seat_upholstery_up.*", 480),
    (r"Seatback.*", 380),
    (r"seat_gripr.*", 90),
    (r"Cylinder.*", 260),
    (r"Plane\.001", 200),
    (r"grip|griphead", 420),
    (r"stickpipe", 300),
    (r"belt.*", 120),
    (r"handle_back", 160),
    (r"vor", 320),
    (r"swashcontrol_.|bladecontrol_.", 200),
    (r"lever[123]|bladearm_hold[123]", 380),
    (r"head", 700),
]


def take(path, part=None, d=(0, 0, 0), only=None, metal=False, turn=None):
    mats, root = read_ac(MOD + "/" + path)
    for n, _ in walk(root):
        name = n["name"]
        if not n["surfs"] or (only is None and SKIP.match(name)) or (only and not only(name)):
            continue
        m = fgmesh.triangles(n)
        if m is None:
            continue
        pos, nrm, uv = m["pos"], m["nrm"], m["uv"].copy()
        if turn is not None:
            pos, nrm = pos @ turn.T, nrm @ turn.T
        pos = pos + np.asarray(d, float)
        uv[:, :, 1] = 1 - uv[:, :, 1]
        tex = os.path.basename(n["texture"] or "")
        k = len(pos)
        glass = np.array([mats[j].name in GLASSY for j in m["mat"]])
        said = next((c for q, c in COLOUR if re.fullmatch(q, name)), None)
        thin = next((c for q, c in THIN if re.fullmatch(q, name)), None)
        if tex == "FLIGHTGEAR.png" and name == "exhaust":
            mat = np.full(k, 110)
            uv[:] = packed((0.42, 0.38, 0.34))
        elif tex == "FLIGHTGEAR.png":
            uv -= np.floor(uv.min(1) + 1e-3)[:, None]
            mat = np.full(k, 100)
            # (the hinges the source never unwrapped — half the image on a face of a square centimetre, where the hull has a hundredth of it
            # a square metre —: plain black)
            e, g = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
            face = np.linalg.norm(np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0]), axis=1)
            bare = np.abs(e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]) > 0.2 * face
            mat[bare], uv[bare] = 102, swatch(BLACK)
        elif tex in CELLS:
            mat = np.full(k, 102)
            uv = cell_uv(tex, uv)
        else:
            mat = np.full(k, 110 if metal else 102)
            for f in range(k):
                c = mats[m["mat"][f]]
                rgb = said or c.rgb
                shiny = metal or (not said and re.search("chrome|metal", c.name))
                mat[f] = 110 if shiny else 102
                uv[f] = packed(rgb) if shiny else swatch(rgb)
        mat[glass] = 127
        uv[glass] = 0
        for g in (False, True) if glass.any() and not glass.all() else (glass[0],):
            q = glass == g
            p, u, nn, mm = pos[q], uv[q], nrm[q], mat[q]
            if thin:
                p, u, nn, mm = thinned(p, u, thin, mm)
            COUNT[name] = COUNT.get(name, 0) + len(p)
            put(part_of(name) if part is None else part, p, u, mm, nn, bool(part is None and WHOLE.match(name)))


take("ec130b4_t2.v2.ac")
# (its pilot, and those they take over the mountains)
take("People/general_pilot.ac", OUTSIDE, (0.1, 0, 0), only=lambda n: True)
for who, at in (("cp", (-3.78, 0.0, -0.65)), ("rl", (-2.8, -0.7, -0.62)), ("rr", (-2.8, 0.72, -0.62))):
    take(f"People/passenger_{who}.ac", OUTSIDE, at, only=lambda n: n != "belt")
# ---- the Starflex: its star of glass fibre, its sleeves, its dampers, its swashplate
ROT = np.array([-1.987, 0.0, 1.371])
hub = lambda part, *names: take("Rotor/rotor.ac", part, ROT, turn=MAST, metal=True, only=lambda n: n in names)
hub(SPIN, "mast_tube", "mast_top", "flexbeam", "damper_top", "bladeholders", "rubber1", "swashlink_mastfix", "swashlinklow_mastfix", "swashlinklow_arm2")
hub(SWASH_SPIN, "plate1", "swashlink_arm1", "swashlink_arm2", "swashlinklow_arm1", "bladecontrol_r", "bladecontrol_g", "bladecontrol_y")
hub(SWASH, "plate2", "swashcontrol_l", "swashcontrol_r", "swashcontrol_b", "rubber2", "rubber3", "rubber4", "rubber5")
# (the source's blade 1 lies ahead, its 3 to the left, its 2 to the right)
for (part, _, _), k in zip(blade_nodes, (1, 3, 2)):
    hub(part, f"bladearm_hold{k}", f"damper{k}", f"lever{k}")
if os.environ.get("PARTS"):
    for k, v in sorted(COUNT.items(), key=lambda x: -x[1])[:40]:
        print("  ", k, v)
log("source parts", len(OUTP), "triangles", sum(len(o[2]) for o in OUTP))

# ---------------------------------------------------------------------------- the main rotor's blades
GREY, TIP, EDGE = (0.16, 0.165, 0.175), (0.82, 0.62, 0.05), (0.5, 0.5, 0.52)
for part, out, along in blade_nodes:
    B = Made()
    place = lambda r, pts, tw: np.array([at_hub(out * r + along * (a * math.cos(tw) - b * math.sin(tw)) + np.array([0, 0, a * math.sin(tw) + b * math.cos(tw)])) for a, b in pts[::-1]])
    tw = lambda r: TWIST * (r / R - 0.7)
    # (the root: thick, bolted between the two plates of its sleeve; then the blade, the same chord to its tip)
    rs = [0.56, 0.72, 0.95, 1.25, 1.7, 2.3, 2.9, 3.5, 4.1, 4.72, 4.74, 5.02, 5.2, 5.31, R]
    rings = []
    for r in rs:
        s = max(0.0, (r - 5.2) / (R - 5.2))
        grow = min(1.0, 0.36 + 0.64 * max(0.0, (r - 0.6) / 0.65))
        thick = 0.12 if r > 1.25 else 0.12 + 0.2 * (1.25 - r) / 0.69
        rings.append(place(r, section(CHORD * grow * (1 - 0.06 * s**2), thick * (1 - 0.4 * s**2)), tw(r)))
    n = len(rings[0])
    for (ra, A), (rb, Bb) in zip(zip(rs, rings), zip(rs[1:], rings[1:])):
        for j in range(n):
            nose = ra > 0.9 and j in (5, 6, 7)
            B.quad(A[j], A[(j + 1) % n], Bb[(j + 1) % n], Bb[j], 110 if nose else 102, packed(EDGE) if nose else swatch(TIP if ra >= 4.74 else GREY))
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        c = ring.mean(0)
        for j in range(n):
            a, b = ring[j], ring[(j + 1) % n]
            B.P.append((c, b, a) if flip else (c, a, b))
            B.U.append([swatch(GREY if flip else TIP)] * 3)
            B.M.append(102)
    for x in (-0.045, 0.045):
        B.tube(at_hub(out * 0.63 + along * x + np.array([0, 0, -0.075])), at_hub(out * 0.63 + along * x + np.array([0, 0, 0.075])), 0.012, 110, packed(STEEL), 8)
    B.done(part, 50)
disc(DISC, HUB, way((-1.0, 0, 0)), (0, -1.0, 0), 0.3, R, 0.0)

# ---------------------------------------------------------------------------- the Fenestron: ten blades unevenly spread
SPREAD = [0, 36.9, 70.9, 109.0, 143.1, 180.0, 216.9, 250.9, 289.0, 323.1]
FR = 0.497
for deg in SPREAD:
    a = math.radians(deg)
    out, along = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
    B = Made()
    rings = []
    for q in (0.19, 0.27, 0.36, 0.45, FR - 0.004):
        tw = math.radians(34 - 30 * (q - 0.19) / 0.3)
        rings.append(np.array([FAN_AT + out * q + along * (x * math.cos(tw) - z * math.sin(tw)) + np.array([0, 1.0, 0]) * (x * math.sin(tw) + z * math.cos(tw)) for x, z in section(0.07 if q > 0.22 else 0.05, 0.11, 7)][::-1]))
    B.loft(rings, 102, swatch((0.13, 0.13, 0.14)))
    B.done(FAN_BLADED, 50)
C = Made()
C.loft([np.array([FAN_AT + np.array([q * math.cos(t), y, q * math.sin(t)]) for t in (2 * math.pi * j / 40 for j in range(40))]) for y, q in ((0.04, 0.2), (0.0, 0.203), (-0.04, 0.2), (-0.07, 0.17), (-0.09, 0.1), (-0.095, 0.01))], 102, swatch((0.2, 0.2, 0.21)))
C.done(FAN, 40)
disc(FAN_DISC, FAN_AT, (0, 0, 1.0), (1.0, 0, 0), 0.2, FR - 0.004, 0.0, 60, 2)

# ---------------------------------------------------------------------------- the lamps: their lenses, their places
LAMPS = [
    ("nav", "green", (2.9, 1.385, -0.22)),
    ("nav", "red", (2.9, -1.385, -0.22)),
    ("nav", "white", (5.33, 0.075, 1.85)),
    ("beacon", "red", (4.665, 0.045, 1.875)),
    ("strobe", "white", (3.02, 1.385, -0.22)),
    ("strobe", "white", (3.02, -1.385, -0.22)),
    ("landing", "white", (-3.44, -0.486, -1.295)),
    ("taxi", "white", (-3.44, 0.395, -1.317)),
]
lamps = []
for kind, colour, p in LAMPS:
    lamps.append({"kind": kind, "colour": colour, "p": vec(to_ship(p))})
    big = kind in ("landing", "taxi")
    lens(p, 0.062 if big else 0.03, {"red": 107, "green": 108, "white": 109}[colour], (0.35, 1, 1) if big else (1.4, 1, 1) if kind != "beacon" else (1, 1, 1.5))
log("with what is drawn here", sum(len(o[2]) for o in OUTP), "triangles; swatches", len(SWATCHES))

write(f"{OUT}/ec130.bin", lamps, "FlightGear EC130 (GPL v2 or later); its blades and its Fenestron's: this game's")

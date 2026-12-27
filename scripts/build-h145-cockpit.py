"""
The H145's cockpit (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): FlightGear's (GPL v2 — assets/h145/README.md; ~/Documents/DEV/fg-appareils/sources/
ec145-archive, not in the repository) → assets/h145/h145-cockpit.bin (gzip), in the flight decks' own format (« A32C », scripts/build-a320-cockpit.py),
read by the same code (src/a320/deck.ts): the Helionix panel and its keys, the warning unit, the touch-screen navigators, the audio panels, the
autopilot's, the overhead, the sticks and the levers — their animations as a rig, their controls written here (CONTROLS), one name each.

  python scripts/build-h145-cockpit.py [path/to/ec145-archive] [sheet.png]      (numpy, scipy, Pillow, embreex)
  basisu -uastc -uastc_level 1 -uastc_rdo_l 1.5 -ktx2 -ktx2_zstandard_level 18 -mipmap -output_file assets/h145/h145-cockpit-0.ktx2 <sheet.png>

Made here: the source's panels put where its XML files put them; one sheet of their textures (SHEET); each bezel key a piece of its own (the
source gives a click to half of them); the lamps in two pieces, out and lit, one shown; the sticks black as the craft's are; ambient occlusion per
vertex; what no eye in the cockpit sees left out.

Materials (ship.wgsl deckMat): 120 the sheet, 125 the sheet lit, 124 a plain colour lit, 126 a display (its cell in the displays' atlas), 127 glass, 130
a plain colour (rgb in the UV).
"""
import gzip, json, math, multiprocessing, os, re, struct, sys, time

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT + "/scripts", ROOT + "/scripts/a320"]
from fgac import read_ac  # noqa: E402
import fgrig  # noqa: E402
import a320.fgmesh as fgmesh  # noqa: E402
from a320.compact import compact  # noqa: E402

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
MOD = (ARGS[0] if ARGS else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec145-archive")) + "/Models"
SHEET_OUT = ARGS[1] if len(ARGS) > 1 else "/tmp/h145-cockpit-0.png"
OUT = os.environ.get("OUT") or ROOT + "/assets/h145"
t0 = time.time()


def log(*a):
    print("##", f"{time.time() - t0:6.1f}s", *a, flush=True)


# ---------------------------------------------------------------------------- the sheet: 4096², each texture its cell (x, y, size) [px]
SHEET = {
    "h145-mainpanel-tex.png": (0, 0, 2048, 2048),
    "OverheadPanel.png": (2048, 0, 2048, 2048),
    "warn.png": (0, 2048, 1024, 1024),
    "mfd.png": (1024, 2048, 1024, 1024),
    "ap-m.png": (2048, 2048, 1024, 1024),
    "ccp.png": (3072, 2048, 1024, 1024),
    "audiopanel.png": (0, 3072, 1024, 1024),
    "gtn750.png": (1024, 3072, 1024, 1024),
    "h145-dtd-tex.png": (2048, 3072, 1024, 1024),
    "ec145ecp-texture.png": (3072, 3072, 512, 256),
    "h145-elt-tex.png": (3584, 3072, 512, 256),
    "collective-texture.png": (3072, 3328, 512, 512),
    "flightdeck.png": (3584, 3328, 512, 512),
    "compass.png": (3072, 3840, 256, 256),
    "callsgn.png": (3328, 3840, 256, 256),
}


def sheet():
    from glob import glob

    S = Image.new("RGB", (4096, 4096), (38, 40, 43))
    for name, (x, y, w, h) in SHEET.items():
        f = [p for p in glob(f"{MOD}/**/{name}", recursive=True)]
        # (what is seen through — a knob's surround, a screen's hole — is the panels' own dark grey)
        im = Image.open(sorted(f, key=len)[0]).convert("RGBA").resize((w, h), Image.LANCZOS)
        S.paste(im, (x, y), im)
    S.save(SHEET_OUT)
    return np.asarray(S).astype(float)


PIC = sheet()
log("the sheet", SHEET_OUT)

# ---------------------------------------------------------------------------- the parts, where FlightGear's XML files put them
# (file, its XML file, its place, its pitch, its scale, what its properties are called from a second one on)
PARTS = [
    ("mainpanel/ec145-main-panel", True, (0, 0, 0), 0, 1, ""),
    ("instruments/warn-D2/warn", True, (-2.778, -0.015, 0.487), -15, 1, ""),
    ("instruments/compass/compass", True, (-2.76, -0.005, 0.657), 0, 1, ""),
    ("instruments/GTN750/gtn750", False, (-2.6, -0.095, 0.08), -61, 1.095, "[0]"),
    ("instruments/GTN750/gtn750-1", False, (-2.6, -0.095, 0.08), -61, 1.095, "[0]"),
    ("instruments/GTN750/gtn750", False, (-2.6, 0.082, 0.08), -61, 1.095, "[1]"),
    ("instruments/GTN750/gtn750-1", False, (-2.6, 0.082, 0.08), -61, 1.095, "[1]"),
    ("instruments/audiopanel/audiopanel", False, (-2.42, -0.093, -0.02), -61, 1, "[0]"),
    ("instruments/audiopanel/audiopanel", False, (-2.42, 0.082, -0.02), -61, 1, "[1]"),
    ("instruments/ccp/ccp", False, (-2.315, -0.094, -0.042), -87, 1, ""),
    ("instruments/ap/ap-m", False, (-2.22, -0.093, -0.046), -87, 1, ""),
    ("instruments/overhead/overhead", True, (-3.32, 0, 0.155), 0, 1, ""),
    ("collective", False, (-1.81, 0.07, -0.3), 0, 1, "[0]"),
    ("collective", False, (-1.81, -0.69, -0.3), 0, 1, "[1]"),
    ("cyclic", False, (-2.462, 0.407, -0.26), 0, 1, "[0]"),
    ("cyclic", False, (-2.465, -0.394, -0.26), 0, 1, "[1]"),
]
SKIP = re.compile(r"^(mfd\d\.button\..*|xmfd\dbg|.*Key(Up|Down)\.btn|.*FlipFlop\.btn|screencom\.\d|floodlight\.btn)$")
# the displays, in the atlas (src/heli/du): three tall ones, the standby one, the two navigators
CELL = {"MFD0": (0, 0, 776, 1024), "MFD1": (1024, 0, 776, 1024), "MFD2": (2048, 0, 776, 1024), "STBY": (3072, 0, 1024, 1024), "GTN0": (0, 1024, 1024, 1024), "GTN1": (1024, 1024, 1024, 1024)}
SCREEN_OF = {"xmfd0screen": "MFD0", "xmfd1screen": "MFD1", "xmfd2screen": "MFD2", "xmfd3screen": "STBY", "Screen1[0]": "GTN0", "Screen1[1]": "GTN1"}


def pitched(p):
    a = math.radians(p)
    return np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])


FG2SHIP = np.array([[0, -1.0, 0], [0, 0, 1.0], [-1.0, 0, 0]])
to_ship = lambda p: np.asarray(p, float) @ FG2SHIP.T + np.array([0.0, 0.85, 0.0])
dir_to_ship = lambda d: np.asarray(d, float) @ FG2SHIP.T
vec = lambda v: [round(float(x), 6) for x in v]

# ---------------------------------------------------------------------------- the lamps: an object lit (its texture slid to its lit half, its colour)
# (name: the property that lights it, how far its texture slides, or its colour lit)
W = "heli/warn"
LAMPS = {
    **{f"fuel{k}": (f"{W}/fuel{k}", 0.5) for k in (1, 2)},
    **{f"fail{k}": (f"{W}/fail{k}", 0.5) for k in (1, 2)},
    **{f"active{k}": (f"{W}/active{k}", 0.5) for k in (1, 2)},
    **{f"ext{k}": (f"{W}/ext{k}", 0.5) for k in (1, 2)},
    **{f"firewarn{k}.pb": (f"{W}/fire{k}", 0.5) for k in (1, 2)},
    **{f"bot{k}.pb": (f"{W}/bot{k}", 0.5) for k in (1, 2)},
    **{k: (f"{W}/{k}", 0.5) for k in ("rpm", "oilp", "batt", "ap", "smoke")},
    **{f"{k}.light": (f"heli/ap/{k}-on", (60, 255, 70)) for k in ("hdg", "vs", "alta", "ias", "crht")},
    "train": ("heli/training", (255, 214, 20)),
    "elt.light": ("heli/elt-lamp", (255, 40, 24)),
    **{n: (f"heli/key/{k}", None) for n, k in (("Stby.003", "ftr"), ("Stby.002", "mkr"), ("Stby.001", "dme1"), ("Stby.005", "msg"), ("Stby.006", "hld"), ("Stby.007", "dme2"))},
}


def slid(xml, name):
    """how far its texture slides when lit, as its own file says"""
    for a in xml:
        if a["type"] == "textranslate" and name in a["objects"]:
            return a
    return None


# ---------------------------------------------------------------------------- what turns or slides that its file does not say in a way of ours
def turn(objects, prop, axis, center, factor=1.0, offset=0.0, **k):
    return {"type": "rotate", "name": "", "objects": objects, "property": prop, "axis": np.array(axis, float), "center": None if center is None else np.array(center, float), "factor": factor, "offset": offset, **k}


# (in the part's own frame; a centre None: the object's own)
UPX, UPZ = (1, 0, 0), (0, 0, 1)
RIGS = {
    "instruments/ap/ap-m": [turn([k], f"heli/ap/{k}-knob", UPX, None, -30) for k in ("hdg", "vs", "alta", "ias", "crht")],
    "instruments/ccp/ccp": [turn(["knob1"], "heli/ccp", UPX, None, -90)],
    "instruments/audiopanel/audiopanel": [
        turn(["knob1"], "heli/audio/tx", UPX, None, -30, 135),
        turn(["knob2"], "heli/audio/ic", UPX, None, -270, 135),
        *[turn([f"{k}.knob"], f"heli/audio/{k}", UPX, None, -270, 135) for k in ("vhf1", "vhf2", "nav1", "nav2", "adf")],
    ],
    "instruments/GTN750/gtn750": [
        turn(["ComVLOCkhz.knob"], "heli/gtn/khz", UPX, None, -20),
        turn(["ComVLOCmhz.knob"], "heli/gtn/mhz", UPX, None, -20),
        turn(["PwrComVol.knob"], "heli/gtn/vol", UPX, None, -270, 135),
    ],
    "collective": [turn(["collective.head", "collective.shaft", "collective.leather"], "heli/lever", (0, 1, 0), (0, 0, 0), -20, 10)],
    "cyclic": [
        turn(["stick_front", "stick_guard", "stick_head", "stick_R_glossy_gr_0"], "heli/stick-pitch", (0, 1, 0), (0, 0, 0), 8),
        turn(["stick_front", "stick_guard", "stick_head", "stick_R_glossy_gr_0"], "heli/stick-roll", (1, 0, 0), (0, 0, 0), -8),
    ],
}
ONCE = {"heli/lever", "heli/stick-pitch", "heli/stick-roll"}
MORE = {
    "mainpanel/ec145-main-panel": [
        turn(["fadec1", "fadecemer.0"], "heli/fadec-emer[0]", (0, 1, 0), (-2.69, 0, 0.158), -38),
        turn(["fadec2", "fadecemer.1"], "heli/fadec-emer[1]", (0, 1, 0), (-2.69, 0, 0.158), -38),
    ]
}

# ---------------------------------------------------------------------------- the controls: the objects, what a click does, its label
OVER = [
    # (object, its label; its property is its file's)
    ("acoll.sw", "Anti-collision light", None),
    ("posl.sw", "Position lights", None),
    ("strobe.sw", "Strobe lights", None),
    ("hisl.sw", "High-intensity strobe", ("OFF", "ARM")),
    ("instrl.sw", "Instrument lights", None),
    ("paxl.sw", "Cabin lights", None),
    ("xfer1.sw", "Fuel transfer pump, aft", None),
    ("xfer2.sw", "Fuel transfer pump, forward", None),
    ("prime1.sw", "Prime pump 1", None),
    ("prime2.sw", "Prime pump 2", None),
    ("dcrecept.sw", "Cabin sockets", None),
    ("gndpwr.sw", "Ground power", None),
    ("hook.sw", "Cargo hook", ("OFF", "ARM")),
    ("cablecut.sw", "Hoist cable cutter", ("OFF", "ON")),
    ("floats.sw", "Emergency floats", ("OFF", "ARM")),
    ("pitothtr1.sw", "Pitot heating, copilot", None),
    ("pitothtr2.sw", "Pitot heating, pilot", None),
    ("stbyhortest.sw", "Standby battery", None),
    ("avionicmst1.sw", "Avionics master 1", None),
    ("avionicmst2.sw", "Avionics master 2", None),
    ("battmstr.sw", "Battery master", None),
]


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


def controls(over_props):
    out = []
    for o, label, st in OVER:
        p = over_props[o]
        out.append(pick([o], label, toggle(p), states=dict(zip("01", st)) if st else ONOFF, prop=p))
    e = "controls/electric/engine"
    for k in (0, 1):
        out.append(pick([f"gen{k + 1}.sw"], f"Generator {k + 1}", toggle(f"{e}[{k}]/generator"), states=ONOFF, prop=f"{e}[{k}]/generator"))
        out.append(pick([f"bustie{k + 1}.sw"], f"Bus tie {k + 1}", toggle(f"{e}[{k}]/bus-tie"), states={"0": "OFF", "1": "NORM"}, prop=f"{e}[{k}]/bus-tie"))
        out.append(cycle([f"main{k + 1}", f"save{k + 1}"], f"Engine {k + 1} main switch", f"controls/switches/ecp/pos[{k}]", ["OFF", "IDLE", "FLIGHT"]))
        out.append(pick([f"engvent{k + 1}"], f"Engine {k + 1} ventilation (dry crank)", call(f"heli.vent({k})")))
        out.append(pick([f"fadec{k + 1}", f"fadecemer.{k}"], f"FADEC {k + 1} emergency", toggle(f"heli/fadec-emer[{k}]"), states={"0": "OFF", "1": "EMER"}, prop=f"heli/fadec-emer[{k}]"))
        out.append(pick([f"firewarn{k + 1}.pb", f"offsw{k + 1}"], f"Engine {k + 1} emergency off", call(f"heli.fire({k})")))
        out.append(pick([f"bot{k + 1}.pb", f"ext{k + 1}"], f"Fire bottle {k + 1}", call(f"heli.bottle({k})")))
        s = f"[{k}]"
        side = "left" if k == 0 else "right"
        out.append(pick([f"Screen1{s}"], f"Navigator {k + 1} (touch)", call(f"heli.touch({k})")))
        out.append(knob([f"ComVLOCmhz.knob{s}"], f"Navigator {k + 1}: MHz", f"heli/gtn{s}/mhz", 1, -1e6, 1e6))
        out.append(knob([f"ComVLOCkhz.knob{s}"], f"Navigator {k + 1}: kHz, push: swap", f"heli/gtn{s}/khz", 1, -1e6, 1e6, push=f"heli.swap({k})"))
        out.append(knob([f"PwrComVol.knob{s}"], f"Navigator {k + 1} volume", f"heli/gtn{s}/vol", 0.1, 0, 1))
        out.append(cycle([f"knob1{s}"], f"Transmit on, {side} seat", f"heli/audio/tx{s}", [str(i) for i in range(1, 9)] + ["D/S", "IC"], "knob"))
        out.append(knob([f"knob2{s}"], f"Intercom volume, {side} seat", f"heli/audio/ic{s}", 0.1, 0, 1))
        for q, n in (("vhf1", "VHF 1"), ("vhf2", "VHF 2"), ("nav1", "NAV 1"), ("nav2", "NAV 2"), ("adf", "ADF")):
            out.append(knob([f"{q}.knob{s}"], f"{n} volume, {side} seat", f"heli/audio/{q}{s}", 0.1, 0, 1))
        out.append(pick([f"collective.head{s}"], "Landing light", call("heli.light()")))
        out.append(pick([f"stick_front{s}", f"stick_head{s}"], "Autopilot disconnect", call("heli.apOff()")))
    out += [
        cycle(["wiper.sw"], "Wiper", "controls/special/wiper-switch", ["FAST", "OFF", "SLOW"], first=-1),
        cycle(["hydsys2.sw"], "Hydraulics test", "controls/test/hydraulic", ["SYS 1", "OFF", "SYS 2"], first=-1),
        cycle(["firewarn1.sw"], "Fire test 1", "controls/test/fire-warntest1", ["OFF", "EXT", "EXT WRN"]),
        cycle(["firewarn2.sw"], "Fire test 2", "controls/test/fire-warntest2", ["OFF", "EXT", "EXT WRN"]),
        cycle(["warntest.sw"], "Warning test", "controls/test/p-flight", ["P-FLT", "OFF", "LAMP"], first=-1),
        cycle(["auxtk.sw"], "Auxiliary tank", "heli/aux-tank", ["OFF", "NORM"]),
        pick(["shedbus.sw"], "Shed buses", toggle("heli/shed-bus"), states={"0": "NORM", "1": "EMER ON"}, prop="heli/shed-bus"),
        pick(["bldhtg.sw"], "Cabin ventilation", toggle("heli/pax-vent"), states=ONOFF, prop="heli/pax-vent"),
        knob(["instrlight.knob"], "Instrument lights' brightness", "controls/lighting/instrument-lights-norm", 0.1, 0, 1),
        knob(["vent.knob"], "Cockpit ventilation", "controls/heating/vent", 0.1, 0, 1),
        knob(["bldhtg.knob"], "Bleed air heating", "controls/heating/bldhtg", 0.1, 0, 1),
        pick(["OverheadFloodlight"], "Floodlight", toggle("controls/electric/floodlight-switch"), states=ONOFF, prop="controls/electric/floodlight-switch"),
        pick(["train"], "Training: one engine held back", toggle("heli/training"), states=ONOFF, prop="heli/training"),
        knob(["StbyAIknob"], "Altimeter setting [hPa]", "heli/baro", 1, 940, 1060),
        pick(["StbyAIbtn.std"], "Altimeter: standard, 1013 hPa", call("heli.std()")),
        cycle(["knob1"], "Copilot's display", "heli/ccp", ["NORM", "FND", "OFF", "VMD"], "knob"),
        pick(["ap1"], "Autopilot 1", call("heli.ap(1)"), states=ONOFF, prop="heli/ap/ap1"),
        pick(["ap2"], "Autopilot 2", call("heli.ap(2)"), states=ONOFF, prop="heli/ap/ap2"),
        pick(["atrim"], "Automatic trim", call("heli.atrim()"), states=ONOFF, prop="heli/ap/atrim"),
        pick(["alt"], "Hold this height", call('heli.hold("alt")')),
        pick(["knob"], "Every upper mode off", call('heli.hold("off")')),
        pick(["elt", "elt.light"], "Emergency locator transmitter", toggle("heli/elt"), states={"0": "ARMED", "1": "ON"}, prop="heli/elt"),
        pick(["euronav"], "Map on the middle display", call("heli.map()")),
    ]
    for k, label in (("hdg", "Heading"), ("vs", "Climb rate"), ("alta", "Altitude to reach"), ("ias", "Airspeed"), ("crht", "Height over the ground")):
        out.append(knob([k, f"{k}.light"], f"{label}: turned, set; pushed, held", f"heli/ap/{k}-knob", 1, -1e6, 1e6, push=f'heli.hold("{k}")'))
    for n, k, label in (("Stby.003", "ftr", "Force trim release"), ("Stby.002", "mkr", "Marker beacon heard"), ("Stby.001", "dme1", "Distance to the first station heard"), ("Stby.005", "msg", "Messages acknowledged"), ("Stby.006", "hld", "Hover held here"), ("Stby.007", "dme2", "Distance to the second station heard")):
        out.append(pick([n], label, call(f'heli.key("{k}")')))
    who = ["pilot's", "middle", "copilot's"]
    for m in range(3):
        for k in [f"{s}{i}" for s in "TBLR" for i in range(1, 7)]:
            out.append(pick([f"mfd{m}.{k}"], f"Key {k}, the {who[m]} display", call(f'heli.mfd({m}, "{k}")')))
        for k, n in (("PWR", "On, off"), ("LUM", "Brightness"), ("CTRS", "Contrast"), ("BRT", "Brighter")):
            out.append(pick([f"mfd{m}.{k}"], f"{n}, the {who[m]} display", call(f'heli.mfd({m}, "{k}")')))
        out.append(knob([f"mfd{m}.knob"], f"Course, range: the {who[m]} display", f"heli/mfd[{m}]/knob", 1, -1e6, 1e6, push=f'heli.mfd({m}, "KNOB")'))
    return out


# ---------------------------------------------------------------------------- the parts read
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


def bezel(n, m):
    """a display's bezel: its keys, each a piece of its own, named by its side and its rank — left to right, top to bottom"""
    keys, rest = [], []
    for ks in pieces(n):
        if len(ks) > 20:
            rest += ks
            continue
        uv = np.array([r[1:] for k in ks for r in n["surfs"][k][2]]).mean(0)
        keys.append((uv, ks))
    # (its texture: 0.75 of its width the bezel, its top up)
    out, sides = [], {"T": [], "B": [], "L": [], "R": []}
    for (u, v), ks in keys:
        s = "T" if v > 0.94 else "B" if v < 0.06 else "L" if u < 0.1 else "R"
        sides[s].append((u if s in "TB" else -v, v, ks))
    for s, l in sides.items():
        l.sort(key=lambda x: x[0])
        i = 0
        for at, v, ks in l:
            if s == "L" and v > 0.84:
                out.append(only(n, ks, f"mfd{m}.PWR"))
                continue
            i += 1
            out.append(only(n, ks, f"mfd{m}.{s}{i}"))
        assert i <= 6, (m, s, i)
    # (LUM, CTRS and BRT are flat, in the bezel's own faces: the faces there)
    flat = {"LUM": ((0.0, 0.10), (0.05, 0.20)), "BRT": ((0.68, 0.77), (0.05, 0.20)), "CTRS": ((0.68, 0.77), (0.84, 0.94))}
    by = {k: [] for k in flat}
    left = []
    for k in rest:
        uv = np.array([r[1:] for r in n["surfs"][k][2]])
        c = uv.mean(0)
        for name, ((a, b), (lo, hi)) in flat.items():
            if a <= c[0] <= b and lo <= c[1] <= hi and np.ptp(uv, 0).max() < 0.14:
                by[name].append(k)
                break
        else:
            left.append(k)
    out += [only(n, ks, f"mfd{m}.{k}") for k, ks in by.items() if ks]
    return only(n, left, n["name"]), out


def split(w):
    """the pieces with names of their own: the bezels' keys, the two emergency switches"""
    kids = []
    for n in w["kids"]:
        split(n)
        m = re.match(r"xmfd([012])bezel$", n["name"])
        if m:
            body, keys = bezel(n, int(m.group(1)))
            kids += [body, *keys]
        elif n["name"] == "fadecemer":
            two = sorted(pieces(n), key=lambda ks: np.mean([n["verts"][r[0]][1] for k in ks for r in n["surfs"][k][2]]))
            kids += [only(n, ks, f"fadecemer.{k}") for k, ks in enumerate(two)]
        else:
            kids.append(n)
    w["kids"] = kids


def lamps(root, xml, anims):
    for name, (prop, lit) in LAMPS.items():
        for n in fgrig.find(root, name):
            if n.geom is None or not n.geom["surfs"]:
                continue
            geo, n.geom = n.geom, None
            for on in (0, 1):
                g = {**geo, "name": name}
                if on:
                    g["lit"] = lit if isinstance(lit, tuple) else True
                    if lit == 0.5:
                        g["surfs"] = [(f, m, [(r[0], r[1] + 0.5, r[2]) for r in refs]) for f, m, refs in geo["surfs"]]
                n.add(fgrig.Node(f"{name}#{on}", geom=g))
                c = ["greater-than" if on else "less-than", ["prop", prop], ["val", 0.5]]
                anims.append({"type": "select", "name": "", "objects": [f"{name}#{on}"], "condition": c, "factor": 1.0, "offset": 0.0})


# (the autopilot's push-buttons: ON or OFF, said by their own light — ap-m.png)
AP_LAMPS = {"ap1": "heli/ap/ap1", "ap2": "heli/ap/ap2", "atrim": "heli/ap/atrim", "alt": "heli/ap/alt-on"}


def ap_lamps(root, xml, anims):
    for name, prop in AP_LAMPS.items():
        a = slid(xml, name)
        for n in fgrig.find(root, name):
            geo, n.geom = n.geom, None
            for on in (0, 1):
                d = fgrig.lookup(a["table"], on) if "table" in a else on * a["factor"] + a["offset"]
                ax = a["axis"]
                g = {**geo, "name": name, "lit": True}
                g["surfs"] = [(f, m, [(r[0], r[1] + d * ax[0], r[2] + d * ax[1]) for r in refs]) for f, m, refs in geo["surfs"]]
                n.add(fgrig.Node(f"{name}#{on}", geom=g))
                c = ["greater-than" if on else "less-than", ["prop", prop], ["val", 0.5]]
                anims.append({"type": "select", "name": "", "objects": [f"{name}#{on}"], "condition": c, "factor": 1.0, "offset": 0.0})


RIG, worlds, over_props = [], [], {}


def rig_walk(n, parent, place):
    me = parent
    if n.anim is not None and n.anim["type"] != "group":
        RIG.append((n, parent, place))
        me = len(RIG) - 1
    n.id = me
    for k in n.kids:
        rig_walk(k, me, place)


for path, own, at, pitch, k, tag in PARTS:
    mats, w = read_ac(f"{MOD}/{path}.ac")
    split(w)
    w["kind"] = "group"
    G = fgrig.graph_from_ac({"name": "", "kind": "world", "verts": np.zeros((0, 3)), "texture": None, "crease": 61.0, "surfs": [], "kids": [w]})
    xml = fgrig.read_animations(f"{MOD}/{path}.xml") if os.path.exists(f"{MOD}/{path}.xml") else []
    axes = fgrig.resolve_axes(G, xml)
    A = [a for a in xml if own and a["type"] == "rotate" and a.get("axis") is not None and "property" in a]
    for a in A:
        a["property"] = re.sub(r"\[0\]$", "", a["property"]) if "ecp" not in a["property"] else a["property"]
        if "overhead" in path:
            for o in a["objects"]:
                over_props[o] = a["property"]
        # (the standby altimeter's knob in hectopascals, the displays' by their own names)
        if a["objects"] == ["StbyAIknob"]:
            a |= {"property": "heli/baro", "factor": 12.0, "offset": 0.0}
        m = re.match(r"mfd(\d)\.knob", a["objects"][0])
        if m:
            a["property"] = f"heli/mfd[{m.group(1)}]/knob"
    for r in RIGS.get(path, []) + MORE.get(path, []):
        r = dict(r)
        if tag and r["property"] not in ONCE:
            r["property"] += tag
        if r["center"] is None:
            g = fgrig.find(G, r["objects"][0])[0].geom
            v = g["verts"][sorted({x[0] for s in g["surfs"] for x in s[2]})]
            r["center"] = (v.min(0) + v.max(0)) / 2
        A.append(r)
    # (the middle display's knob, with no turn of its own in the source)
    if own and "main-panel" in path:
        g = fgrig.find(G, "mfd1.knob")[0].geom
        v = g["verts"][sorted({x[0] for s in g["surfs"] for x in s[2]})]
        A.append(turn(["mfd1.knob"], "heli/mfd[1]/knob", (1, 0, 0.249), (v.min(0) + v.max(0)) / 2, 3))
    lamps(G, xml, A)
    if "ap-m" in path:
        ap_lamps(G, xml, A)
    fgrig.install(G, A)
    R = pitched(pitch)
    place = (R, np.array(at, float), np.array([1.0, k, k]))
    rig_walk(G, -1, place)
    for nm in axes:
        for n in fgrig.find(G, nm):
            n.geom = None
    worlds.append((G, mats, place, tag))
log("parts", len(worlds), "rig", len(RIG))

# (the emergency hydraulics': two switches the source leaves still)
for o, p in (("shedbus.sw", "heli/shed-bus"), ("bldhtg.sw", "heli/pax-vent"), ("auxtk.sw", "heli/aux-tank")):
    over_props.setdefault(o, p)
CONTROLS = controls(over_props)


def export_node(n, parent, place):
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
        o["center"] = vec(to_ship(R @ (np.asarray(c, float) * k) + at))
    if t == "select":
        o["cond"] = a["condition"]
    return o


nodes = [export_node(*n) for n in RIG]

# ---------------------------------------------------------------------------- the surfaces
P, N, UV, M, PT, OB, names = [], [], [], [], [], [], []


def flat_uv(c, n):
    c = np.broadcast_to(np.asarray(c, float), (n, 3))
    uv = np.zeros((n, 3, 2))
    uv[:, :, 0] = (np.round(c[:, 0]) + 256 * np.round(c[:, 1]))[:, None]
    uv[:, :, 1] = (c[:, 2] / 255)[:, None]
    return uv


# (the materials' colours, as paint: the sticks' red grips black as the craft's, the console's rail its own aluminium, the bare white levers' tubes black)
PAINT = {"DefaultWhite.001": (26, 27, 29), "MaterialMetallRing": (92, 96, 100), "Metal": (150, 152, 155), "chrome": (172, 174, 178), "Bright": (94, 95, 97), "White": (200, 200, 198)}
STICK = {"stick_head": (22, 23, 25), "stick_guard": (22, 23, 25)}


def put(pos, nrm, uv, mat, part, obj):
    P.append(pos)
    N.append(nrm)
    UV.append(uv)
    M.append(np.full(len(pos), mat))
    PT.append(np.full(len(pos), part))
    OB.append(np.full(len(pos), obj))


found = set()


def take(node, mats, place, tag):
    geo = node.geom
    if geo is None or not geo["surfs"] or SKIP.match(geo["name"]):
        return
    nm = geo["name"]
    own = f"{nm}{tag}" if tag else nm
    # (the backs left out: AC3D's two-sided flag off)
    g = {**geo, "surfs": [(f & ~0x20, m, r) for f, m, r in geo["surfs"]]}
    tri = fgmesh.triangles(g)
    if tri is None:
        return
    R, at, k = place
    pos = to_ship((tri["pos"] * k) @ R.T + at)
    nrm = tri["nrm"] / k
    nrm = dir_to_ship((nrm / np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-12)) @ R.T)
    obj = names.index(own) if own in names else len(names)
    if obj == len(names):
        names.append(own)
    part = node.id + 1
    n = len(pos)
    if own in SCREEN_OF:
        # (seen from before it: its width to the right, its height up)
        q = pos.reshape(-1, 3)
        f = nrm.reshape(-1, 3).mean(0)
        f /= np.linalg.norm(f)
        up = np.array([0, 1.0, 0]) - f * f[1]
        up /= np.linalg.norm(up)
        uv = np.stack([q @ np.cross(up, f), -(q @ up)], 1)
        lo, size = uv.min(0), np.ptp(uv, 0)
        uv = ((uv - lo) / size).reshape(-1, 3, 2)
        s = SCREEN_OF[own]
        found.add(s)
        x, y, wd, h = CELL[s]
        put(pos, nrm, (np.array([x, y]) + (0.0005 + 0.999 * uv) * np.array([wd, h])) / 4096, 126, part, obj)
        log("screen", s, "size [mm]", (size * 1000).round(), "width/height", round(size[0] / size[1], 3))
        return
    alpha = np.array([getattr(mats[j], "trans", 0) or 0 for j in tri["mat"]])
    if alpha.max() > 0.3:
        put(pos, nrm, tri["uv"], 127, part, obj)
        return
    lit = geo.get("lit")
    tex = os.path.basename(geo["texture"]) if geo["texture"] else None
    if tex in SHEET and not isinstance(lit, tuple):
        x, y, wd, h = SHEET[tex]
        uv = tri["uv"].copy()
        uv -= np.floor(uv.mean(1, keepdims=True) - 0.0)
        uv = np.clip(uv, 0.0008, 0.9992)
        uv = np.stack([x + uv[..., 0] * wd, y + (1 - uv[..., 1]) * h], -1) / 4096
        put(pos, nrm, uv, 125 if lit else 120, part, obj)
        return
    if isinstance(lit, tuple):
        put(pos, nrm, flat_uv(lit, n), 124, part, obj)
        return
    if tex:
        col = {"gray.png": (46, 48, 51), "glaresh-texture.png": (24, 24, 26), "AnalogPanel.png": (30, 31, 33)}.get(tex)
        if col is None:
            log("no cell for", tex, nm)
            col = (50, 50, 52)
        put(pos, nrm, flat_uv(col, n), 130, part, obj)
        return
    c = np.array([STICK.get(nm) or PAINT.get(mats[j].name) or tuple(np.array(mats[j].rgb) * 255) for j in tri["mat"]], float)
    put(pos, nrm, flat_uv(c, n), 130, part, obj)


for G, mats, place, tag in worlds:
    stack = [G]
    while stack:
        n = stack.pop()
        take(n, mats, place, tag)
        stack.extend(reversed(n.kids))
assert found == set(CELL), set(CELL) - found
P, N, UV, M, PT, OB = (np.concatenate(x) for x in (P, N, UV, M, PT, OB))
area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
P, N, UV, M, PT, OB = (x[area > 1e-12] for x in (P, N, UV, M, PT, OB))
log("triangles", len(P), "materials", {int(k): int(v) for k, v in zip(*np.unique(M, return_counts=True))})
objs = {o for c in CONTROLS for o in c["objects"]}
gone = sorted(objs - set(names))
assert not gone, gone


# ---- rays against the panels at rest (Embree)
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
    eyes = to_ship(np.stack([rng.uniform(-2.45, -0.9, 40), rng.uniform(-0.75, 0.75, 40), rng.uniform(0.2, 0.9, 40)], 1))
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
START = {
    **{over_props[o]: 1.0 for o in ("acoll.sw", "posl.sw", "strobe.sw", "xfer1.sw", "xfer2.sw", "pitothtr1.sw", "pitothtr2.sw", "stbyhortest.sw", "avionicmst1.sw", "avionicmst2.sw", "battmstr.sw", "instrl.sw")},
    **{f"controls/electric/engine[{k}]/{n}": 1.0 for k in (0, 1) for n in ("generator", "bus-tie")},
    **{f"controls/switches/ecp/pos[{k}]": 2.0 for k in (0, 1)},
    **{f"heli/audio/{n}[{k}]": v for k in (0, 1) for n, v in (("tx", 0.0), ("ic", 0.7), ("vhf1", 0.7), ("vhf2", 0.3), ("nav1", 0.0), ("nav2", 0.0), ("adf", 0.0))},
    **{f"heli/gtn[{k}]/vol": 0.7 for k in (0, 1)},
    **{"heli/aux-tank": 1.0, "heli/baro": 1013.0, "heli/ccp": 0.0, "controls/lighting/instrument-lights-norm": 0.7, "controls/heating/vent": 0.3},
}
meta = {
    "source": "FlightGear EC145/H145M (GPL v2): Models/mainpanel, instruments/{warn-D2,compass,GTN750,audiopanel,ccp,ap,overhead}, collective.ac, cyclic.ac",
    "frame": "ship: x left, y up, z nose (as h145.bin's)",
    "nodes": nodes,
    "controls": CONTROLS,
    "objects": names,
    "screens": {k: [x / 4096 for x in v] for k, v in CELL.items()},
    "lags": [],
    "texts": [],
    "start": START,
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
with open(f"{OUT}/h145-cockpit.bin", "wb") as f:
    f.write(gzip.compress(bytes(out), 9, mtime=0))
log("written", os.path.getsize(f"{OUT}/h145-cockpit.bin") // 1024, "kB; bounds", lo.round(2), hi.round(2), "rig", len(nodes), "controls", len(CONTROLS))

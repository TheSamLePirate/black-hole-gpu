"""
The Space Shuttle's flight deck (docs/PLAN-NAVETTE-HELICO.md, N7): FlightGear's cockpit (~/Documents/DEV/fg-appareils/sources/SpaceShuttle, not
in the repository: Models/cockpit.ac and cockpit-detailed.ac — Chris Kuhn's mesh, CC BY 3.0, adapted by Richard Harrison and Wayne Bragg,
GPL) → assets/shuttle/shuttle-cockpit.bin (gzip), in the A320's flight deck's own format (scripts/build-a320-cockpit.py, « A32C »), read by the
same code (src/a320/deck.ts): its panels, its switches, knobs, guards, talkbacks, its displays, its two seats, its hand controllers — their
animations as a rig, their clicks as controls.

  python scripts/build-shuttle-cockpit.py [path/to/SpaceShuttle]         (numpy, scipy, Pillow, embreex; bun)
  python scripts/shuttle/panels.py <Jost[wght].ttf> <out dir>            (its two sheets, drawn — not FlightGear's, photographs)
  basisu -uastc -uastc_level 1 -uastc_rdo_l 1.0 -ktx2 -ktx2_zstandard_level 18 -mipmap -output_file assets/shuttle/shuttle-cockpit-1.ktx2 <out dir>/cockpit-1.png

What is changed on the way: the faces' backs left out (never seen from inside); what carries no engraving given a plain colour (the sheets
hold the engraved panels alone); the guards, the screws, the frames, the seats simplified within half a millimetre
(scripts/shuttle/thin-deck.ts); the digits that slide on their sheet (textranslate) one piece a digit, shown by its value; ambient
occlusion baked per vertex.

Materials (ship.wgsl deckMat): 120 the forward sheet (cockpit.ac's), 121 the aft one (cockpit-detailed.ac's), 126 a display's screen (its cell
in the displays' atlas), 127 the windows' glass, 130 a plain colour (rgb in the UV); the lamps, glowing by themselves: 124 a plain colour's,
125 the forward sheet's, 131 the aft one's.
"""
import copy, gzip, json, multiprocessing, os, re, struct, subprocess, sys, tempfile, time
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT + "/scripts", ROOT + "/scripts/a320"]
from fgac import read_ac  # noqa: E402
import fgrig  # noqa: E402
import a320.fgmesh as fgmesh  # noqa: E402
from a320.compact import compact  # noqa: E402

FG = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/SpaceShuttle")
MOD = FG + "/Models"
OUT = os.environ.get("OUT") or ROOT + "/assets/shuttle"
t0 = time.time()


def log(*a):
    print("##", f"{time.time() - t0:6.1f}s", *a, flush=True)


# (a few polygons of the model cross themselves: a fan then, as FlightGear draws them)
_tri = fgmesh.triangulate


def _fan(p):
    try:
        return _tri(p)
    except ValueError:
        return [(0, i, i + 1) for i in range(1, len(p) - 1)]


fgmesh.triangulate = _fan

FG2SHIP = np.array([[0, -1.0, 0], [0, 0, 1.0], [-1.0, 0, 0]])


def to_ship(p):
    return np.asarray(p, float) @ FG2SHIP.T + np.array([0.0, 5.3, 0.0])


def dir_to_ship(d):
    return np.asarray(d, float) @ FG2SHIP.T


# ---------------------------------------------------------------------------- the sheets: where they are engraved, their colours elsewhere
class Sheet:
    def __init__(self, side):
        a = np.asarray(Image.open(f"{MOD}/{side}-cockpit-text-map-x.png").convert("RGB")).astype(np.int32)
        lum = a.mean(2)
        g = np.abs(np.diff(lum, axis=1, prepend=lum[:, :1])) + np.abs(np.diff(lum, axis=0, prepend=lum[:1]))
        self.edges = np.pad(g > 26, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        self.sum = np.pad(a, ((1, 0), (1, 0), (0, 0))).cumsum(0).cumsum(1)

    def box(self, uv):
        p = np.clip(np.stack([uv[..., 0], 1 - uv[..., 1]], -1) * 4096, 0, 4095.99)
        lo = np.floor(p.min(1)).astype(int)
        hi = np.maximum(np.ceil(p.max(1)).astype(int), lo + 1)
        return lo, hi

    def rect(self, S, lo, hi):
        return S[hi[:, 1], hi[:, 0]] - S[lo[:, 1], hi[:, 0]] - S[hi[:, 1], lo[:, 0]] + S[lo[:, 1], lo[:, 0]]

    def engraved(self, uv):
        return self.rect(self.edges, *self.box(uv)) > 3

    def colour(self, uv):
        lo, hi = self.box(uv)
        c = self.rect(self.sum, lo, hi) / np.maximum((hi - lo).prod(1), 1)[:, None]
        # (a plain colour, by steps of 6: the shades of a photograph are not its paint)
        return np.clip(np.round(c / 6) * 6, 0, 255)


class Paint:
    """A piece painted from a picture of its own (the sight's): each face the picture's colour under it, none engraved."""

    def __init__(self, path):
        self.a = np.asarray(Image.open(path).convert("RGB")).astype(float)

    def engraved(self, uv):
        return np.zeros(len(uv), bool)

    def colour(self, uv):
        h, w = self.a.shape[:2]
        c = uv.mean(1) % 1.0
        x = np.clip((c[:, 0] * w).astype(int), 0, w - 1)
        y = np.clip(((1 - c[:, 1]) * h).astype(int), 0, h - 1)
        return np.clip(np.round(self.a[y, x] / 6) * 6, 0, 255)


# ---------------------------------------------------------------------------- the two models, their rigs
# (left out: the sheet itself laid on a plane, the hidden helper of the thrust switches; the head-up displays' picture planes — the
# game's is focused at infinity, seen in their glass: ship.wgsl fsHud)
SKIP = re.compile(r"^(plasma_screen|man-sb-thrust-sel-.*|velcro|HUDImage[12])$")
# the displays, in the atlas's cells: 11 of 1 024², four a row (src/shuttle/du)
SCREENS = ["L1", "L2", "C1", "C2", "C3", "C4", "C5", "R1", "R2", "A6", "R11"]
CELL = {s: (1024 * (i % 4), 1024 * (i // 4), 1024, 1024) for i, s in enumerate(SCREENS)}
# (R11's object's name in the detailed model)
SCREEN_OF = {f"Display{s}": s for s in SCREENS}
# (panel A3's two television monitors: a cell each, drawn by the game's cameras — src/shuttle/cctv.ts)
TV = {f"A3-ctvm{i}-display": f"TV{i}" for i in (1, 2)}
CELL |= {f"TV{i}": (1024 * i, 3072, 1024, 1024) for i in (1, 2)}
# the counters' windows, a strip each in one cell more (src/shuttle/du/counters.ts), as wide as their glass is to its height
WIN = (0, 3072, 1024, 1024)
COUNTERS = {
    **{"range-elev": "range", "rate-azimuth": "rate", "A4-event-time-glass": "eventAft", "event-time-glass": "eventFwd"},
    **{"A4-mission-time-glass": "missionAft", "O3-event-time-glass": "missionFwd"},
    **{"pos-att-ind1-glass": "arm1", "pos-att-ind2-glass": "arm2", "pos-att-ind3-glass": "arm3"},
    **{"display-qty-left": "qtyLeft", "display-qty-fwd": "qtyFwd", "display-qty-right": "qtyRight"},
}
ROW = WIN[3] // len(COUNTERS)
STRIPS = {}


def num(e, *tags):
    for t in tags:
        v = e.findtext(t)
        if v and v.strip():
            return float("".join(v.split()))
    return 0.0


def digits(root, xml, anims):
    """The textures that slide (textranslate: a digit, a flag, a lamp's face): one piece a step, each shown by its value."""
    made = 0
    for a in ET.parse(xml).getroot().findall("animation"):
        if (a.findtext("type") or "").strip() != "textranslate":
            continue
        prop = a.findtext("property").strip()
        step, factor, bias = num(a, "step") or 1.0, num(a, "factor"), num(a, "bias")
        ax = a.find("axis")
        d = np.array([num(ax, "x"), num(ax, "y")])
        d = d / (np.linalg.norm(d) or 1)
        for name in [o.text.strip() for o in a.findall("object-name") if o.text]:
            n_steps = 10 if re.search(r"pos\d|digit|thumb|ind\d", name) else 2
            for n in fgrig.find(root, name):
                if n.geom is None or not n.geom["surfs"]:
                    continue
                geo, n.geom = n.geom, None
                for k in range(n_steps):
                    g = copy.copy(geo)
                    du = d * (k * step * factor + bias)
                    g["surfs"] = [(f, m, [(r[0], r[1] + du[0], r[2] + du[1]) for r in refs]) for f, m, refs in geo["surfs"]]
                    g["name"] = name
                    n.add(fgrig.Node(f"{name}#{k}", geom=g))
                    lo = ["greater-than", ["prop", prop.lstrip("/")], ["val", (k - 0.5) * step]]
                    hi = ["less-than", ["prop", prop.lstrip("/")], ["val", (k + 0.5) * step]]
                    c = hi if k == 0 else lo if k == n_steps - 1 else ["and", lo, hi]
                    anims.append({"type": "select", "name": "", "objects": [f"{name}#{k}"], "condition": c, "factor": 1.0, "offset": 0.0})
                    made += 1
    return made


# (its labels' slips)
FIXED = {
    "LefOMS": "Left OMS",
    "Rightt": "Right",
    "Searche": "Search",
    "SBand": "S-Band Antenna",
    "SDetect": "Smoke Detection",
    "Encription": "Encryption",
    "Cyro": "Cryo",
    "Propellent": "Propellant",
    "AV 2 Bay": "AV Bay 2",
    "AV 3 Bay": "AV Bay 3",
    "Hud": "HUD",
    "Supresser": "Suppressor",
    "DUMMY": "",
}


def binding(b):
    out = {"command": (b.findtext("command") or "").strip()}
    for k in ("property", "step", "min", "max", "wrap", "factor", "offset", "value"):
        vs = [x.text.strip() for x in b.findall(k) if x.text and x.text.strip()]
        if vs:
            out[k] = vs[0]
    s = b.findtext("script")
    if s:
        out["script"] = re.sub(r"\s+", " ", s).strip()
    c = b.find("condition")
    if c is not None:
        out["condition"] = fgrig._condition(c)
    return out


def controls_of(xml):
    out = []
    for a in ET.parse(xml).getroot().findall("animation"):
        t = (a.findtext("type") or "").strip()
        if t not in ("pick", "knob", "slider"):
            continue
        c = {"type": t, "objects": [o.text.strip() for o in a.findall("object-name") if o.text]}
        if a.findtext("property"):
            c["prop"] = a.findtext("property").strip()
        if a.findtext("drag-direction"):
            c["drag"] = a.findtext("drag-direction").strip()
        acts = []
        rel = [binding(b) for b in a.findall("release/binding")]
        for act in a.findall("action"):
            x = {
                "button": [int(b.text) for b in act.findall("button") if b.text],
                "repeatable": (act.findtext("repeatable") or "false").strip() in ("true", "1"),
                "bindings": [binding(b) for b in act.findall("binding")],
            }
            up = [binding(b) for b in act.findall("mod-up/binding")] + rel
            if up:
                x["up"] = up
            acts.append(x)
        for k in ("increase", "decrease"):
            e = a.find(k)
            if e is not None:
                acts.append({"button": [], "kind": k, "bindings": [binding(b) for b in e.findall("binding")]})
        c["actions"] = acts
        lab = a.findtext("hovered/binding/label")
        if lab:
            lab = lab.strip()
            for wrong, right in FIXED.items():
                lab = re.sub(rf"(?<!\w){wrong}(?!\w)", right, lab)
            c["label"] = lab
        lp = a.findtext("hovered/binding/property")
        if lp:
            c["labelProp"] = lp.strip()
        # (the positions' names: its tooltip's own script, « if (arg[0] == 1) return "GPC" »)
        sc = a.findtext("hovered/binding/script") or ""
        names = {float(v): n for v, n in re.findall(r"==\s*(-?[\d.]+)\s*\)\s*\{?\s*(?:return)?\s*\"([^\"]*)\"", sc)}
        last = re.search(r"else\s*\{?\s*(?:return)?\s*\"([^\"]*)\"[^\"]*$", sc)
        if (a.findtext("hovered/binding/mapping") or "").strip() == "on-off":
            names = {0.0: "OFF", 1.0: "ON"}
            last = None
        modes = re.search(r"var modes = \[(.*?)\]", sc, re.S)
        if modes and not names:
            # (« modes[arg[0]] »: −1 the last, as Nasal's lists)
            mo = re.findall(r"'([^']*)'|\"([^\"]*)\"", modes.group(1))
            mo = [p or q for p, q in mo]
            names = {float(k): mo[k] for k in range(-1, len(mo)) if mo}
        plain(c, names, last and last.group(1))
        out.append(c)
    return out


def plain(c, names, other):
    """A control's FlightGear scripts as what the crew does with it: a switch from one place to the next (property-cycle: the click goes
    round, the wheel stops at its ends), a cover or a breaker (property-toggle), a push-button held then let go; of the scripts only the
    calls that do something of their own, named (« SpaceShuttle.gear_down »)."""
    every = [b for a in c["actions"] for b in a["bindings"]]
    calls = []
    for b in every:
        for m in re.finditer(r"SpaceShuttle\.([\w.]+)\s*\(([^()]*)\)", b.get("script", "")):
            if m.group(1) != "click" and m.group(0) not in calls:
                calls.append(m.group(0))
    then = [{"command": "nasal", "script": s} for s in calls]
    adj = next((b for b in every if b["command"] == "property-adjust" and "min" in b and "max" in b), None)
    tog = next((b for b in every if b["command"] == "property-toggle"), None)
    ass = next((b for b in every if b["command"] == "property-assign"), None)
    if adj:
        lo, hi = float(adj["min"]), float(adj["max"])
        st = abs(float(adj.get("step") or adj.get("factor") or 1)) or 1.0
        n = int(round((hi - lo) / st)) + 1
        vals = [round(lo + k * st, 3) for k in range(max(n, 2))]
        c["actions"] = [{"button": [0, 3, 4], "bindings": [{"command": "property-cycle", "property": adj["property"], "value": [f"{v:g}" for v in vals]}] + then}]
        if names or other:
            c["states"] = {f"{v:g}": (names.get(v) or other or f"{v:g}").strip().upper() for v in vals}
        return
    if tog and not c["prop" if "prop" in c else "type"].endswith("-ss"):
        c["type"] = "pick"
        c["actions"] = [{"button": [0], "bindings": [{"command": "property-toggle", "property": tog["property"]}] + then}]
        c["states"] = {f"{k:g}": (names.get(k) or ("ON" if k else "OFF")).strip().upper() for k in (0.0, 1.0)}
        return
    # (a push-button: held in while pressed)
    held = c.get("prop") or (ass and ass["property"]) or (tog and tog["property"])
    c["type"] = "pick"
    down = [{"command": "property-assign", "property": held, "value": "1"}] if held else []
    up = [{"command": "property-assign", "property": held, "value": "0"}] if held else []
    c["actions"] = [{"button": [0], "bindings": down + then, "up": up}]


def monitors():
    """Panel A3's monitors' own buttons (none in FlightGear's file): the picture and SELECT, its next camera; PWR, FUNCTION its cross-hairs;
    its brightness, its contrast. And panel O3's mission time: Greenwich's, or since lift-off."""
    p = "kerr/mission-timer"
    out = [{"type": "pick", "objects": ["mission-time-mode"], "actions": [{"button": [0], "bindings": [{"command": "property-toggle", "property": p}]}], "label": "Mission Timer: %s", "labelProp": p, "states": {"0": "GMT", "1": "MET"}}]
    cams = ["AUTO", "CAMERA A", "CAMERA B", "CAMERA C", "CAMERA D", "RMS ELBOW", "RMS WRIST", "CENTERLINE"]
    for i in (1, 2):
        p = f"kerr/cctv/monitor[{i}]"
        cycle = lambda prop, vals: [{"button": [0, 3, 4], "bindings": [{"command": "property-cycle", "property": prop, "value": vals}]}]
        out.append({"type": "knob", "objects": [f"A3-ctvm{i}-display", f"A3-ctvm{i}-sel"], "actions": cycle(f"{p}/source", [str(k) for k in range(8)]), "label": f"Monitor {i} Camera: %s", "labelProp": f"{p}/source", "states": {str(k): n for k, n in enumerate(cams)}})
        for part, prop, name in (("pwr", "power", "Power"), ("funct", "cross-hairs", "Cross-hairs")):
            out.append({"type": "pick", "objects": [f"A3-ctvm{i}-{part}", f"A3-ctvm{i}{part}"], "actions": [{"button": [0], "bindings": [{"command": "property-toggle", "property": f"{p}/{prop}"}]}], "label": f"Monitor {i} {name}: %s", "labelProp": f"{p}/{prop}", "states": {"0": "OFF", "1": "ON"}})
        for part, name in (("brt", "Brightness"), ("cont", "Contrast")):
            out.append({"type": "knob", "objects": [f"A3-ctvm{i}-{part}", f"A3-ctvm{i}-{part}-mode"], "actions": cycle(f"{p}/{name.lower()}", ["0.25", "0.5", "0.75", "1"]), "label": f"Monitor {i} {name}: %s", "labelProp": f"{p}/{name.lower()}", "states": {"0.25": "25 %", "0.5": "50 %", "0.75": "75 %", "1": "100 %"}})
    return out


MONITOR_START = {"source": 0.0, "power": 1.0, "cross-hairs": 0.0, "brightness": 0.75, "contrast": 0.5}

# the crew optical alignment sight (coas.ac — N26): one instrument, on its mount by the commander's window or under the aft overhead one; its
# glass's faces say which by their UV (ship.wgsl fsHud: 2, 3); a click on it brings the eye to it
SIGHT = {"coasglassfor": 2.0, "coasglassaft": 3.0}


def sight():
    return [
        {"type": "pick", "objects": [f"coas{at}"], "actions": [{"button": [0], "bindings": [{"command": "nasal", "script": f'SpaceShuttle.coas_look("{at}")'}]}], "label": "Optical Alignment Sight (COAS)"}
        for at in ("for", "aft")
    ]


def backup():
    """the button on top of each hand controller: the backup computer engaged (N27)"""
    engage = {"button": [0], "bindings": [{"command": "nasal", "script": "SpaceShuttle.bfs_engage()"}]}
    return [{"type": "pick", "objects": [f"seat-{s}-joystick-button"], "actions": [engage], "label": "BFS Engage"} for s in ("cmd", "plt")]


RIG, controls, worlds = [], [], []


def rig_walk(n, parent):
    me = parent
    if n.anim is not None and n.anim["type"] != "group":
        RIG.append((n, parent))
        me = len(RIG) - 1
    n.id = me
    for k in n.kids:
        rig_walk(k, me)


for side, f, mat in (("fwd", "cockpit", 120), ("aft", "cockpit-detailed", 121), ("sight", "coas", 130)):
    mats, r = read_ac(f"{MOD}/{f}.ac")
    r["kind"] = "group"
    G = fgrig.graph_from_ac({"name": "", "kind": "world", "verts": np.zeros((0, 3)), "texture": None, "crease": 61.0, "surfs": [], "kids": [r]})
    xml = f"{MOD}/{f}.xml"
    A = fgrig.read_animations(xml)
    fgrig.resolve_axes(G, A)
    for a in A:
        # (a knob turns, a slider slides: their property's value by their factor, about or along their axis)
        if a["type"] in ("knob", "slider"):
            ok = a.get("axis") is not None and "property" in a
            a["type"] = ("rotate" if a["type"] == "knob" else "translate") if ok else "group"
    k = digits(G, xml, A)
    kept = [a for a in A if a["type"] in ("rotate", "translate", "select", "group")]
    fgrig.install(G, kept)
    # (a node with nothing under it: none to move)
    rig_walk(G, -1)
    controls += controls_of(xml)
    worlds.append((G, mats, Paint(f"{MOD}/coas.png") if side == "sight" else Sheet(side), mat))
    log(f, "animations", len(A), "sliding textures' pieces", k, "rig", len(RIG), "controls", len(controls))


def vec(v):
    return [round(float(x), 6) for x in v]


def export_node(n, parent):
    a = n.anim
    t = a["type"]
    o = {"type": t, "parent": parent, "objects": a.get("objects", [])[:4]}
    if a.get("name"):
        o["name"] = a["name"]
    if "property" in a:
        o["prop"] = a["property"]
    if t in ("rotate", "translate"):
        if a.get("table"):
            o["table"] = [[float(x), float(y)] for x, y in a["table"]]
        else:
            o["factor"], o["offset"] = a["factor"], a["offset"]
        for k in ("min", "max"):
            if k in a:
                o[k] = a[k]
        ax = a["axis"] if a.get("axis") is not None else np.array([1.0, 0, 0])
        o["axis"] = vec(dir_to_ship(ax / (np.linalg.norm(ax) or 1)))
        if t != "translate":
            o["center"] = vec(to_ship(a["center"] if a.get("center") is not None else np.zeros(3)))
    if t == "select" or "condition" in a:
        o["cond"] = a.get("condition")
    return o


controls += monitors() + sight() + backup()
nodes = [export_node(n, p) for n, p in RIG]

# ---------------------------------------------------------------------------- the surfaces
P, N, UV, M, PT, OB, names = [], [], [], [], [], [], []
THIN = re.compile(r"guards|fast[ea]ners|base|framing|egress|frame|seal|braking|breakers|shell|rhc|thc|joystick|buckle|connectors|assembly|fixture|ctvm|switch|knob|latch|covers|toggles")
thin = []  # (what is to be simplified: positions, indices, error, then its place)


def put(pos, nrm, uv, mat, part, obj):
    P.append(to_ship(pos))
    N.append(dir_to_ship(nrm))
    UV.append(uv)
    M.append(np.full(len(pos), mat))
    PT.append(np.full(len(pos), part))
    OB.append(np.full(len(pos), obj))


def flat_uv(c, n):
    uv = np.zeros((n, 3, 2))
    uv[:, :, 0] = (c[:, 0] + 256 * c[:, 1])[:, None]
    uv[:, :, 1] = (c[:, 2] / 255)[:, None]
    return uv


# the push-buttons', the annunciators', the caution and warning panel's lamps
LAMP = re.compile(r"(button|indicator)_light_|cw-light-|rms-master-alarm|sd-.*light")
# the status matrix's diagonal (panel O1): a computer that knows itself lost, in yellow
YELLOW = re.compile(r"button_light_gpc_fail_(\d)_\1$")


def take(node, mats, sheet, mat):
    geo = node.geom
    if geo is None or not geo["surfs"]:
        return
    nm = geo["name"]
    if SKIP.match(nm):
        return
    # (the backs left out: AC3D's two-sided flag off)
    geo = dict(geo)
    geo["surfs"] = [(f & ~0x20, m, r) for f, m, r in geo["surfs"]]
    tri = fgmesh.triangles(geo)
    if tri is None:
        return
    obj = len(names)
    names.append(nm)
    part = node.id + 1
    if nm in SCREEN_OF:
        x, y, w, h = CELL[SCREEN_OF[nm]]
        uv = tri["uv"].copy()
        lo, hi = uv.reshape(-1, 2).min(0), uv.reshape(-1, 2).max(0)
        uv = (uv - lo) / np.maximum(hi - lo, 1e-9)
        uv[..., 1] = 1 - uv[..., 1]
        put(tri["pos"], tri["nrm"], (np.array([x, y]) + (0.0005 + 0.999 * uv) * np.array([w, h])) / 4096, 126, part, obj)
        screens_found.add(SCREEN_OF[nm])
        return
    if nm in TV or nm in COUNTERS:
        # (its glass seen from before it: its width to the right, its height up)
        q = to_ship(tri["pos"].reshape(-1, 3))
        n = dir_to_ship(tri["nrm"].reshape(-1, 3)).mean(0)
        n /= np.linalg.norm(n)
        up = np.array([0, 1.0, 0]) - n * n[1]
        up /= np.linalg.norm(up)
        uv = np.stack([q @ np.cross(up, n), -(q @ up)], 1)
        lo, size = uv.min(0), np.ptp(uv, 0)
        uv = ((uv - lo) / size).reshape(-1, 3, 2)
        if nm in TV:
            cell = CELL[TV[nm]]
            screens_found.add(TV[nm])
        else:
            # (a margin of four pixels round each: the mips')
            k = list(COUNTERS).index(nm)
            h = ROW - 8
            cell = (WIN[0] + 4, WIN[1] + ROW * k + 4, min(round(h * size[0] / size[1]), WIN[2] - 8), h)
            STRIPS[COUNTERS[nm]] = cell
        put(tri["pos"], tri["nrm"], (np.array(cell[:2]) + (0.0005 + 0.999 * uv) * np.array(cell[2:])) / 4096, 126, part, obj)
        return
    if nm in SIGHT:
        glasses.append((nm, len(tri["pos"])))
        put(tri["pos"], tri["nrm"], np.full((len(tri["pos"]), 3, 2), SIGHT[nm]), 127, part, obj)
        return
    if YELLOW.match(nm):
        put(tri["pos"], tri["nrm"], flat_uv(np.repeat([[255, 205, 13]], len(tri["pos"]), 0), len(tri["pos"])), 124, part, obj)
        return
    alpha = np.array([getattr(mats[k], "trans", 0) or 0 for k in tri["mat"]])
    glass = alpha > 0.3
    if glass.any():
        glasses.append((nm, int(glass.sum())))
        put(tri["pos"][glass], tri["nrm"][glass], tri["uv"][glass], 127, part, obj)
    tex = geo["texture"] is not None and "text-map" in geo["texture"]
    en = sheet.engraved(tri["uv"]) & ~glass if tex else np.zeros(len(glass), bool)
    # (a lamp: shown while lit)
    lamp = LAMP.match(nm)
    if lamp:
        mat = {120: 125, 121: 131}[mat]
    if en.any():
        uv = tri["uv"][en].copy()
        uv[..., 1] = 1 - uv[..., 1]
        put(tri["pos"][en], tri["nrm"][en], uv, mat, part, obj)
    fl = ~en & ~glass
    if not fl.any():
        return
    col = sheet.colour(tri["uv"]) if tex or isinstance(sheet, Paint) and geo["texture"] else np.array([np.round(np.array(mats[k].rgb) * 255) for k in tri["mat"]])
    if fl.sum() > 60 and THIN.search(nm):
        # (one colour a piece where it is thinned: the one most of its area has)
        ar = np.linalg.norm(np.cross(tri["pos"][:, 1] - tri["pos"][:, 0], tri["pos"][:, 2] - tri["pos"][:, 0]), axis=1)
        u, inv = np.unique(col[fl], axis=0, return_inverse=True)
        c = u[np.argmax(np.bincount(inv.reshape(-1), ar[fl]))]
        near = np.abs(col - c).max(1) < 40
        t = fl & near
        if t.sum() > 60:
            v, ix = np.unique(np.round(tri["pos"][t].reshape(-1, 3), 4), axis=0, return_inverse=True)
            err = 0.002 if re.search("egress|braking|shell|frame|framing|seal", nm) else 0.0012 if re.search("fast[ea]ners|connectors", nm) else 0.0007
            thin.append((v, ix.reshape(-1).astype(np.uint32), err, part, obj, c, geo["crease"], nm))
            fl = fl & ~near
    if fl.any():
        put(tri["pos"][fl], tri["nrm"][fl], flat_uv(col[fl], int(fl.sum())), 124 if lamp else 130, part, obj)


screens_found, glasses = set(), []
for G, mats, sheet, mat in worlds:
    stack = [G]
    while stack:
        n = stack.pop()
        take(n, mats, sheet, mat)
        stack.extend(reversed(n.kids))
log("screens", sorted(screens_found), "counters", STRIPS, "glass", glasses[:12])
assert set(STRIPS) == set(COUNTERS.values()), set(COUNTERS.values()) - set(STRIPS)

# the simplified pieces: their normals smoothed again within their crease
with tempfile.TemporaryDirectory() as tmp:
    with open(tmp + "/in", "wb") as f:
        f.write(struct.pack("<I", len(thin)))
        for v, ix, err, *_ in thin:
            f.write(struct.pack("<IIf", len(v), len(ix), err) + v.astype("<f4").tobytes() + ix.astype("<u4").tobytes())
    print(subprocess.run(["bun", ROOT + "/scripts/shuttle/thin-deck.ts", tmp + "/in", tmp + "/out"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip())
    raw = np.fromfile(tmp + "/out", "<u4")
o = 1
big = []
for v, ix, err, part, obj, c, crease, nm in thin:
    k = int(raw[o])
    q = raw[o + 1 : o + 1 + k].reshape(-1, 3)
    o += 1 + k
    if not len(q):
        continue
    big.append((len(q), len(ix) // 3, nm))
    t = fgmesh.triangles({"surfs": [(0x10, 0, [(int(a), 0.0, 0.0) for a in f]) for f in q], "verts": v, "crease": min(crease, 50.0)})
    put(t["pos"], t["nrm"], flat_uv(np.repeat(c[None], len(t["pos"]), 0), len(t["pos"])), 130, part, obj)
big.sort(reverse=True)
log("the largest thinned", big[:10])

P, N, UV, M, PT, OB = (np.concatenate(x) for x in (P, N, UV, M, PT, OB))
# (what stays together stays near: the triangles by object, as they came)
order = np.argsort(OB, kind="stable")
P, N, UV, M, PT, OB = (x[order] for x in (P, N, UV, M, PT, OB))
log("triangles", len(P), "materials", {int(k): int(v) for k, v in zip(*np.unique(M, return_counts=True))})


# ---- rays against the deck at rest (Embree), a share of them in each of six processes
def scene(tris):
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh

    sc = rtcs.EmbreeScene()
    TriangleMesh(sc, tris.astype(np.float32))
    return sc


def seen_job(job):
    """Which triangles an eye in the cabin sees: a clear way from three points of each to one of the eyes, on its own side."""
    tri, n, seed = job
    rng = np.random.default_rng(seed)
    # (where a head goes in the cabin: from the panels to the aft station, between the walls, floor to ceiling)
    eyes = to_ship(np.stack([rng.uniform(-12.25, -10.75, 40), rng.uniform(-1.05, 1.05, 40), rng.uniform(-0.95, 0.3, 40)], 1))
    ok = np.zeros(len(tri), bool)
    W3 = np.array([[1 / 3, 1 / 3, 1 / 3], [0.8, 0.1, 0.1], [0.1, 0.8, 0.1], [0.1, 0.1, 0.8]])
    for e in eyes:
        for w in W3:
            i = np.where(~ok)[0]
            c = np.einsum("k,nkj->nj", w, tri[i]) + n[i] * 0.0006
            d = e - c
            L = np.linalg.norm(d, axis=1)
            f = np.einsum("nj,nj->n", d, n[i]) > 0
            i, c, d, L = i[f], c[f], d[f], L[f]
            if len(i):
                t = SC.run(c.astype(np.float32), (d / L[:, None]).astype(np.float32), query="DISTANCE")
                ok[i[t >= L - 0.01]] = True
    return ok


def open_job(job):
    """Per vertex, how open its hemisphere is: cosine-weighted rays, half a metre long."""
    v, n, seed = job
    rng = np.random.default_rng(seed)
    hit = np.zeros(len(v))
    for _ in range(32):
        d = rng.normal(size=(len(v), 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        d = n + d * 0.999
        d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
        t = SC.run((v + n * 0.0015).astype(np.float32), d.astype(np.float32), query="DISTANCE")
        hit += np.clip(1 - t / 0.5, 0, 1)
    return 1 - hit / 32


def spread(job, a, b):
    k = np.array_split(np.arange(len(a)), 24)
    with multiprocessing.get_context("fork").Pool(6) as pool:
        return np.concatenate(pool.map(job, [(a[i], b[i], s) for s, i in enumerate(k)], chunksize=1))


# (behind what the rig moves or hides — a lamp out, a cover open —, seen: until N27 the caps under the lamps were left out)
SC = scene(P[(M != 127) & (PT == 0)])
fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-20)
# (what the rig moves is kept whole: a cover open shows what was hidden)
keep = (PT > 0) | np.isin(M, (126, 127)) | spread(seen_job, P, fn)
log("never seen from the cabin", int((~keep).sum()), "left", int(keep.sum()))
P, N, UV, M, PT, OB = (x[keep] for x in (P, N, UV, M, PT, OB))


# ---- the cabin's lining (26 Dec 2026): the model leaves days between its panels, over the aft windows, along the floor — the outside was seen
# through them. What an eye in the cabin meets there is the orbiter's own hull from within (assets/shuttle/orbiter.bin — build it first): its
# faces turned inwards, a dark insulation; its panes (material 147) left open, so the windows stay as they are.
def hull_from_within():
    raw = gzip.open(f"{OUT}/orbiter.bin").read()
    _, nv, ni = struct.unpack("<3I", raw[4:16])
    o = 44 + struct.unpack("<I", raw[40:44])[0]
    F = np.frombuffer(raw, np.float32, nv * 10, o).reshape(-1, 10)
    I = np.frombuffer(raw, np.uint32, ni, o + nv * 40).reshape(-1, 3)
    T, mat, part = F[I][:, :, :3].astype(float), F[I[:, 0], 6].round().astype(int), np.floor(F[I[:, 0], 7]).astype(int)
    near = T[:, :, 2].mean(1) > 9.0
    T, mat, part = T[near], mat[near], part[near]
    HS = scene(T)
    rng = np.random.default_rng(7)
    eyes = to_ship(np.stack([rng.uniform(-12.25, -10.75, 60), rng.uniform(-1.05, 1.05, 60), rng.uniform(-0.95, 0.3, 60)], 1))
    hit = np.zeros(len(T), bool)
    front = fn[keep][M != 127]
    deck = scene(P[M != 127])
    for e in eyes:
        d = rng.normal(size=(300_000, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        at, left = np.repeat(e[None], len(d), 0), np.arange(len(d))
        out = []
        # (through the faces' backs, not drawn)
        for _ in range(12):
            r = deck.run(at[left].astype(np.float32), d[left].astype(np.float32), query="INTERSECT", output=1)
            g = r["geomID"] != -1
            out.append(left[~g])
            i, p, t = left[g], r["primID"][g], r["tfar"][g]
            back = np.einsum("ij,ij->i", front[p], d[i]) >= 0
            left = i[back]
            at[left] += d[left] * (t[back][:, None] + 1e-4)
            if not len(left):
                break
        i = np.concatenate(out)
        r = HS.run(at[i].astype(np.float32), d[i].astype(np.float32), query="INTERSECT", output=1)
        hit[r["primID"][r["geomID"] != -1]] = True
    # (what moves is no wall; and each face's neighbours with it: an eye elsewhere sees a little further)
    key = {k: j for j, k in enumerate(map(tuple, np.unique(T.reshape(-1, 3).round(4), axis=0)))}
    vid = np.array([key[tuple(q)] for q in T.reshape(-1, 3).round(4)]).reshape(-1, 3)
    on = np.zeros(len(key), bool)
    on[vid[hit].ravel()] = True
    c = T.mean(1)
    hit |= on[vid].any(1) & (c[:, 1] > 1.6) & (c[:, 2] > 9.9) & (c[:, 2] < 14.4)
    hit &= (mat != 147) & (part == 0)
    T = T[hit]
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-20)
    # (turned towards the cabin's middle, whichever way the hull has it)
    flip = np.einsum("ij,ij->i", n, np.array([0.0, 5.0, 11.4]) - T.mean(1)) < 0
    T[flip] = T[flip][:, [0, 2, 1]]
    n[flip] *= -1
    # (3 cm within the skin, along its corners' mean normals: the hull's own rings, brass, stay behind it)
    _, at = np.unique(T.reshape(-1, 3).round(3), axis=0, return_inverse=True)
    at = at.ravel()
    m = np.zeros((at.max() + 1, 3))
    np.add.at(m, at, np.repeat(n, 3, 0))
    m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
    p = T.reshape(-1, 3) + 0.03 * m[at]
    # (what is seen through a gap far away, the nose's inside, brought within the deck's own box, on the line from its middle)
    o, lo, hi = np.array([0.0, 5.0, 11.8]), np.array([-2.5, 0.5, 10.05]), np.array([2.5, 6.6, 13.95])
    d = p - o
    k = np.min(np.where(d > 0, hi - o, o - lo) / np.maximum(np.abs(d), 1e-6), axis=1)
    T = (o + d * np.minimum(k, 1.0)[:, None]).reshape(-1, 3, 3)
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    size = np.linalg.norm(n, axis=1)
    T, n, size = T[size > 1e-7], n[size > 1e-7], size[size > 1e-7]
    return T, n / size[:, None]


# (in a process of its own: once this one has cast rays, the occlusion's forked workers hang on Embree's threads)
with multiprocessing.get_context("fork").Pool(1) as pool:
    T, n = pool.apply(hull_from_within)
log("the lining", len(T), "triangles")
P = np.concatenate([P, T])
N = np.concatenate([N, np.repeat(n[:, None], 3, 1)])
UV = np.concatenate([UV, flat_uv(np.repeat(np.array([[52.0, 50.0, 46.0]]), len(T), 0), len(T))])
M, PT = np.concatenate([M, np.full(len(T), 130)]), np.concatenate([PT, np.zeros(len(T), PT.dtype)])
OB = np.concatenate([OB, np.full(len(T), len(names), OB.dtype)])
names.append("cabin-lining")
SC = scene(P[M != 127])
V, IDX = fgmesh.dedupe(P, N, UV, M, PT)
log("vertices", len(V))
AO = spread(open_job, V[:, :3], V[:, 3:6])
log("ambient occlusion, mean", round(float(AO.mean()), 3))


# ---------------------------------------------------------------------------- the paths, the values at rest
def norm_path(q):
    return re.sub(r"\[0\]", "", q.lstrip("/"))


def norm(x, key=None):
    if isinstance(x, dict):
        return {k: norm(v, k) for k, v in x.items()}
    if isinstance(x, list):
        if len(x) == 2 and x[0] == "prop" and isinstance(x[1], str):
            return ["prop", norm_path(x[1])]
        return [norm(v, key) for v in x]
    if isinstance(x, str) and key in ("prop", "property", "labelProp"):
        return norm_path(x)
    if isinstance(x, str) and key == "script":
        return re.sub(r'(setprop|getprop)\s*\("([^"]*)"', lambda m: f'{m.group(1)}("{norm_path(m.group(2))}"', x)
    return x


nodes, controls = norm(nodes), norm(controls)
used = set()


def refs(x, key=None):
    if isinstance(x, dict):
        for k, v in x.items():
            refs(v, k)
    elif isinstance(x, list):
        if len(x) == 2 and x[0] == "prop":
            used.add(x[1])
        else:
            for v in x:
                refs(v, key)
    elif isinstance(x, str) and key in ("prop", "property", "labelProp"):
        used.add(x)


refs(nodes)
refs(controls)
start = {}


def values(e, path):
    seen = {}
    for c in e:
        k = int(c.get("n", seen.get(c.tag, 0)))
        seen[c.tag] = k + 1
        q = f"{path}/{c.tag}" + (f"[{k}]" if k else "")
        if len(c):
            values(c, q)
        elif c.text and c.text.strip():
            p = norm_path(q)
            if p in used:
                try:
                    start[p] = float(c.text)
                except ValueError:
                    start[p] = {"true": 1.0, "false": 0.0}.get(c.text.strip(), c.text.strip())


values(ET.parse(f"{FG}/SpaceShuttle-common.xml").getroot(), "")
start |= {f"sim/config/shuttle/show-coas-{at}": v for at, v in (("for", 1.0), ("aft", 0.0))} | {"kerr/mission-timer": 1.0} | {f"kerr/cctv/monitor[{i}]/{k}": v for i in (1, 2) for k, v in MONITOR_START.items()}
log("properties", len(used), "with a value at the start", len(start))

lo, hi = V[:, :3].min(0), V[:, :3].max(0)
meta = {
    "source": "FlightGear SpaceShuttle (FGAddon r19798): Models/cockpit.ac, cockpit-detailed.ac (Chris Kuhn, CC BY 3.0; Richard Harrison, Wayne Bragg, GPL), cockpit.xml, cockpit-detailed.xml",
    "frame": "ship: x left, y up, z nose (as orbiter.bin's)",
    "nodes": nodes,
    "controls": controls,
    "objects": names,
    "screens": {k: [x / 4096 for x in v] for k, v in CELL.items() if k in screens_found} | {"WIN": [x / 4096 for x in WIN]},
    "strips": STRIPS,
    "lags": [],
    "texts": [],
    "start": start,
}
js = json.dumps(meta, separators=(",", ":")).encode()
js += b" " * ((4 - len(js) % 4) % 4)
out = bytearray(b"A32C" + struct.pack("<3I", 1, len(V), len(IDX)) + struct.pack("<6f", *lo, *hi) + struct.pack("<I", len(js)) + js)
W = np.zeros((len(V), 10), np.float32)
W[:, :9] = V[:, [0, 1, 2, 3, 4, 5, 8, 9, 6]]
W[:, 9] = V[:, 7]
W[:, 7] = V[:, 9] + np.clip(AO, 0, 1) * 0.999
W[:, :3] = np.round(W[:, :3], 5)
W[:, 3:6] = np.round(W[:, 3:6], 3)
out += compact(W).tobytes() + IDX.astype("<u4").tobytes()
ob = OB.astype(np.uint16).tobytes()
out += ob + b"\0" * ((4 - len(ob) % 4) % 4)
with open(f"{OUT}/shuttle-cockpit.bin", "wb") as f:
    f.write(gzip.compress(bytes(out), 9, mtime=0))
log("written", os.path.getsize(f"{OUT}/shuttle-cockpit.bin") // 1024, "kB; bounds", lo.round(2), hi.round(2), "rig", len(nodes), "controls", len(controls))

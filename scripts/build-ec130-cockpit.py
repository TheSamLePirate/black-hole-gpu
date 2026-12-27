"""
The EC130's cockpit (docs/PLAN-NAVETTE-HELICOPTERES.md, H8): FlightGear's (GPL v2 or later — assets/ec130/README.md;
~/Documents/DEV/fg-appareils/sources/ec130, not in the repository) → assets/ec130/ec130-cockpit.bin (gzip), in the flight decks' own format, on the
H145's tools (scripts/heli/cockpit.py): the panel, its round instruments and their needles, the VEMD's two screens, the warning panel, the
navigator, the radio, the transponder, the switches' unit, the breakers, the levers overhead, the pilot's stick, pedals and lever.

  python scripts/build-ec130-cockpit.py [path/to/ec130] [sheet.png]      (numpy, scipy, Pillow, embreex)
  basisu -uastc -uastc_level 1 -uastc_rdo_l 1.5 -ktx2 -ktx2_zstandard_level 18 -mipmap -output_file assets/ec130/ec130-cockpit-0.ktx2 <sheet.png>

Made here: the instruments' faces, the horizon's picture, the warning panel's legends (scripts/heli/dials.py); the rotor's two needles; every
needle's, knob's and breaker's node and the controls (CONTROLS), one name each.
"""
import math, os, re, sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [ROOT + "/scripts/heli", ROOT + "/scripts", ROOT + "/scripts/a320"]
import dials  # noqa: E402
from cockpit import ONOFF, Pit, call, cycle, knob, log, pick, pitched, sheet, toggle, turn  # noqa: E402
from fgac import read_ac  # noqa: E402
import fgrig  # noqa: E402

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
MOD = (ARGS[0] if ARGS else os.path.expanduser("~/Documents/DEV/fg-appareils/sources/ec130")) + "/Models"
SHEET_OUT = ARGS[1] if len(ARGS) > 1 else "/tmp/ec130-cockpit-0.png"
OUT = os.environ.get("OUT") or ROOT + "/assets/ec130"

# ---------------------------------------------------------------------------- the parts, where the source's XML file puts them (the T2's)
I = "Instruments/"
PARTS = [
    ("interior_b4_t2", (0, 0, 0), 0, ""),
    (I + "MagCompass/magcompass", (-4.291, -0.26, 0.183), 0, ""),
    (I + "AI/AI_t2", (-4.556, -0.531, -0.284), -10, ""),
    (I + "ASI/asi", (-4.571, -0.629, -0.285), -10, ""),
    (I + "ALT/alt2", (-4.57, -0.436, -0.281), -10, ""),
    (I + "kcs55/ki525a", (-4.547, -0.53251, -0.394), -10, ""),
    (I + "VSI/VSI", (-4.556, -0.433, -0.37), -10, ""),
    (I + "Turn/Turn_empty", (-4.555, -0.629, -0.369), -10, ""),
    (I + "Clock/clock", (-4.532, -0.62933, -0.449), -10, ""),
    (I + "CWS/panel_t2", (-4.567, -0.558, -0.2), -10, ""),
    (I + "Lighting/panel", (-4.522, -0.465, -0.451), -10, ""),
    (I + "VEMD/vemd", (-4.575, -0.3, -0.269), -10, ""),
    (I + "Enginepanel/enginepanel", (-4.5, -0.335, -0.52), -21, ""),
    (I + "kx165/kx165", (-4.435, -0.321, -0.591), -80, ""),
    (I + "GTX328/gtx328", (-4.4, -0.321, -0.6), -80, ""),
    (I + "GNS430/GNS430", (-4.538, -0.296, -0.405), -10, ""),
    (I + "Tach/tach", (-4.57, -0.435, -0.192), -10, ""),
    (I + "Breakers/eltswitch_t2", (-4.588, -0.148, -0.191), -10, ""),
    (I + "kcs55/ka51b_t2", (-4.588, -0.091, -0.193), -10, ""),
    (I + "SCU/scu2", (-4.298, -0.322, -0.764), 9, ""),
    (I + "Breakers/breakerspanel", (-4.194, -0.322, -0.777), 9, "[0]"),
    (I + "Breakers/breakers2", (-4.127, -0.322, -0.789), 9, "[1]"),
    (I + "Levers/levers", (-4.018, -0.178, 0.3), 0, ""),
]
# (the inside's file: what the hull's own does not draw from the seat — scripts/build-ec130.py SEEN_OUT)
FRONT = re.compile(r"^(panel_instr|panel_warn|grip|griphead|stickpipe|stickl_.*|collectivel_.*|basis|collectivehead|knobs|lever(\.00[123])?)$")
SKIP = re.compile(
    r"^(needle|fill|Comm(Use|Stby).*|Nav(Use|Stby).*|KX165Line|gtx328\.screen\.(day|night)|.*\.ind|.*_led_off|NR|NF|digit[123]|FROM|GSMarker|GSLabel|GS|CagedIndicator|RollReference_1|"
    r"Plane\.00[12]_0|poly|empty|direction\.pick.*|auto\.pick|man\.pick|base_eltswitch\[1\]|light\[1\])$"
)

# ---------------------------------------------------------------------------- the sheet: 4096²; ours, then the source's, named by its folder
R = {"asi": 0.0386, "alt": 0.0392, "vsi": 0.038, "rose": 0.0309, "clock": 0.026, "tach": 0.0282, "ra": 0.038}
OURS = {
    "own-asi.png": dials.airspeed(),
    "own-alt.png": dials.altimeter(),
    "own-vsi.png": dials.climb(),
    "own-rose.png": dials.rose(),
    "own-tach.png": dials.rotor(),
    "own-clock.png": dials.clock(),
    "own-ra.png": dials.ground(),
    "own-horizon.png": dials.attitude(0.0007 / 0.0795),
    "own-bank.png": dials.bank(),
}
SHEET = {
    **{f"own-{k}.png": (1024 * (i % 4), 1024 * (i // 4), 1024, 1024) for i, k in enumerate(("asi", "alt", "vsi", "rose", "tach", "horizon", "bank"))},
    "SCU-scu2.png": (3072, 1024, 1024, 1024),
    "SCU-scu_text.png": (0, 2048, 1024, 1024),
    "kx165-kx165.png": (1024, 2048, 1024, 1024),
    "Models-panel.png": (2048, 2048, 1024, 1024),
    "GTX328-gtx328.png": (3072, 2048, 1024, 512),
    "GNS430-GNS430Textur.png": (3072, 2560, 1024, 512),
    "own-cws.png": (0, 3072, 1024, 512),
    "Breakers-breakerspanel.png": (0, 3584, 1024, 512),
    "VEMD-vemd.png": (1024, 3072, 512, 1024),
    "own-clock.png": (1536, 3072, 512, 512),
    "Breakers-breakers2.png": (1536, 3584, 512, 512),
    "Lighting-panel.png": (2048, 3072, 1024, 256),
    "CWS-panel_t2.png": (2048, 3328, 1024, 256),
    "MagCompass-compass.png": (2048, 3584, 512, 256),
    "own-ra.png": (2560, 3584, 512, 512),
    "Enginepanel-panel.png": (3072, 3072, 512, 512),
    "kcs55-kingindicator2.rgb": (3584, 3072, 512, 512),
    "ALT-altimeter.rgb": (3072, 3584, 512, 512),
    "AI-AI1_t2.png": (3584, 3584, 256, 256),
    "AI-AI1.rgb": (3840, 3584, 256, 256),
    "SCU-scubutton.png": (3584, 3840, 128, 128),
    "kcs55-ka51b_t2.png": (3712, 3840, 96, 256),
    "kcs55-ka51b.png": (3808, 3840, 128, 128),
    "Tach-knob.png": (3936, 3840, 128, 128),
    "Enginepanel-test_text.png": (3808, 3968, 64, 128),
    "Enginepanel-test_text_active.png": (3872, 3968, 64, 128),
    "Levers-levers.png": (3936, 3968, 128, 128),
}
# (the warning panel's legends: the source's objects, their words, their colour)
AMBER, RED, GREEN = (255, 196, 20), (255, 44, 30), (60, 235, 90)
LEGENDS = {
    "LIGHT": ("LIGHT", GREEN),
    **{k: (w, AMBER) for k, w in {
        **{"fuel": "FUEL", "GEN": "GENE", "pitot": "PITOT", "mgbtemp": "MGB\nTEMP", "engchip": "ENG\nCHIP", "servo": "SERVO"},
        **{"fuelp": "FUEL\nP", "batt": "BATT", "horn": "HORN", "p2ovht": "P2\nOVHT", "mgbchip": "MGB\nCHIP", "hydr": "HYDR"},
        **{"fuelf": "FUEL\nFILT", "door": "DOOR", "gov": "GOV", "tgbchip": "TGB\nCHIP", "LIMITwarn": "LIMIT", "instlight": "INST\nLIGHT"},
    }.items()},
    **{k: (w, RED) for k, w in {"engp": "ENG\nP", "engfire": "ENG\nFIRE", "mgbp": "MGB\nP", "batttemp": "BATT\nTEMP", "gov.001": "GOV", "twtgrip": "TWT\nGRIP"}.items()},
}
CWS = {n: (4 + 170 * (i % 6), 4 + 101 * (i // 6), 162, 93) for i, n in enumerate(LEGENDS)}
OURS["own-cws.png"] = dials.plate(CWS.values(), (1024, 512), LEGENDS.values())


def anthracite(im):
    """The panel's paint: the source's blue-grey as the T2's own dark grey, its shades and its screws kept."""
    a = np.asarray(im.convert("RGB")).astype(float) @ np.array([0.2126, 0.7152, 0.0722])
    return Image.fromarray(np.clip((a[..., None] - 30) * 0.42 * np.array([0.98, 1.0, 1.05]), 0, 255).astype(np.uint8)).convert("RGBA")


def sources():
    """the source's textures by folder and name (its .rgb: read by Pillow)"""
    out = {}
    for name in SHEET:
        if name.startswith("own-"):
            continue
        d, f = name.split("-", 1)
        out[name] = Image.open(f"{MOD}/{f}" if d == "Models" else f"{MOD}/{I}{d}/{f}").convert("RGBA")
    out["Models-panel.png"] = anthracite(out["Models-panel.png"])
    return out


sheet(MOD, SHEET, SHEET_OUT, (44, 45, 48), {**OURS, **sources()})
log("the sheet", SHEET_OUT)

# the displays, in the atlas (src/heli/du/ec130.ts)
CELL = {"VEMD1": (0, 0, 1024, 780), "VEMD2": (1024, 0, 1024, 780), "GPS": (2048, 0, 1024, 560), "RADIO": (3072, 0, 1024, 130), "XPDR": (3072, 136, 1024, 226), "NR": (3072, 384, 260, 120), "BARO": (3344, 384, 256, 318)}
SCREEN_OF = {"vemd.screen1": "VEMD1", "vemd.screen2": "VEMD2", "gps.screen": "GPS", "Screen": "RADIO", "gtx328.screen.off": "XPDR", "nr.digits": "NR", "inhg": "BARO"}

# ---------------------------------------------------------------------------- the faces of ours on the source's objects: their UVs from their places
ROUND = {"ASI/asi:face": "asi", "ALT/alt2:ALTface": "alt", "VSI/VSI:Face": "vsi", "ki525a:CompassRose": "rose", "Clock/clock:Face": "clock", "Tach/tach:face.002": "tach"}


def dress(path, w):
    """Each node's texture by its folder's name; ours where we drew one; what we add."""
    folder = os.path.basename(os.path.dirname(MOD + "/" + path))
    for n in w["kids"]:
        dress(path, n)
        n["name"] = n["name"] or "poly"
        if n["texture"]:
            n["texture"] = f"{folder}-{os.path.basename(n['texture'])}"
        v = n["verts"]
        uv = None
        key = next((k for q, k in ROUND.items() if f"{path}:{n['name']}".endswith(q)), None)
        if key:
            uv, n["texture"] = (lambda p: (0.5 + p[1] / (2 * R[key]), 0.5 + p[2] / (2 * R[key]))), f"own-{key}.png"
        elif path.endswith("AI_t2") and n["name"] in ("Pitch", "Roll"):
            q = 0.0795 if n["name"] == "Pitch" else 0.0708
            uv, n["texture"] = (lambda p: (0.5 + p[1] / q, 0.5 + p[2] / q)), "own-horizon.png" if n["name"] == "Pitch" else "own-bank.png"
        elif n["name"] in CWS and folder == "CWS":
            ids = sorted({r[0] for s in n["surfs"] for r in s[2]})
            lo, hi = v[ids].min(0), v[ids].max(0)
            x, y, wd, h = CWS[n["name"]]
            uv, n["texture"] = (lambda p: ((x + wd * (p[1] - lo[1]) / (hi[1] - lo[1])) / 1024, 1 - (y + h * (hi[2] - p[2]) / (hi[2] - lo[2])) / 512)), "own-cws.png"
        if uv:
            n["surfs"] = [(f, m, [(r[0], *uv(v[r[0]])) for r in refs]) for f, m, refs in n["surfs"]]
    if path.endswith("breakers2") or path.endswith("breakerspanel"):
        for n in w["kids"]:
            if n["name"].startswith("breaker"):
                n["name"] = "breaker" + (n["name"][7:] or ".000")


def quad(name, x, y0, y1, z0, z1):
    v = np.array([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], float)
    return {"name": name, "kind": "poly", "verts": v, "texture": None, "crease": 61.0, "surfs": [(0, 0, [(0, 0, 0), (1, 1, 0), (2, 1, 1), (3, 0, 1)])], "kids": []}


def disc(name, x, r, tex, n=48):
    """a round face"""
    v = np.array([[x, r * math.sin(a), r * math.cos(a)] for a in (2 * math.pi * k / n for k in range(n))])
    return {"name": name, "kind": "poly", "verts": v, "texture": tex, "crease": 61.0, "surfs": [(0, 0, [(k, 0.5 + p[1] / (2 * r), 0.5 + p[2] / (2 * r)) for k, p in reversed(list(enumerate(v)))])], "kids": []}


def needle(name, x, length, w, tail):
    """a pointer standing at the top: its body, its tip, its tail"""
    v = np.array([[x, -w, -tail], [x, w, -tail], [x, w, length * 0.8], [x, 0, length], [x, -w, length * 0.8]], float)
    return {"name": name, "kind": "poly", "verts": v, "texture": None, "crease": 61.0, "surfs": [(0, 0, [(k, 0, 0) for k in range(5)])], "kids": []}


MORE = {
    # (behind the panel, its holes shut: the box about it is seen from its back)
    "interior_b4_t2": [{**quad("panel.back", 0, -0.66, -0.01, 0, 1), "verts": np.array([[-4.565, -0.65, -0.465], [-4.565, -0.01, -0.465], [-4.622, -0.01, -0.21], [-4.622, -0.65, -0.21]])}],
    "ASI/asi": [needle("ias.needle", 0.0034, 0.0315, 0.0013, 0.008)],
    "Turn/Turn_empty": [disc("ra.face", 0.019, 0.038, "own-ra.png"), needle("ra.needle", 0.0205, 0.03, 0.0013, 0.007)],
    "GNS430/GNS430": [quad("gps.screen", 0.0086, -0.0402, 0.0464, -0.0227, 0.0247)],
    "Tach/tach": [needle("nr.needle", -0.0048, 0.0232, 0.0011, 0.006), needle("nf.needle", -0.0056, 0.0185, 0.0006, 0.0), quad("nr.digits", -0.006, 0.0075, 0.0205, -0.0125, -0.0065)],
}

# ---------------------------------------------------------------------------- what turns, slides, shows (each in its part's own frame)
FACE = (-1, 0, 0)  # (clockwise for who looks at it)
HERE = (0, 0, 0)
table = lambda objects, prop, tab, axis=FACE, center=HERE: turn(objects, prop, axis, center, table=[(float(a), float(b)) for a, b in tab])
slide = lambda objects, prop, axis, k: {"type": "translate", "name": "", "objects": objects, "property": prop, "axis": np.array(axis, float), "factor": k, "offset": 0.0}
HSI = ["CDIPlate", "ArrowHead", "ArrowTail", "ArrowBody", "TO"]
RIGS = {
    "interior_b4_t2": [
        *[turn(["grip", "griphead", "stickpipe", "stickl_elast"], p, ax, (-4.2115, -0.63175, -1.1396), k) for p, ax, k in (("heli/stick-pitch", (0, 1, 0), 10), ("heli/stick-roll", (1, 0, 0), -10))],
        turn(["collectivel_grip_low", "collectivel_grip_high", "collectivel_shaft", "collectivel_leather", "basis", "collectivehead", "knobs", "lever", "lever.001", "lever.002", "lever.003"], "heli/lever", (0, 1, 0), (-3.829, -0.91, -0.983), 20),
        # (the twist grip, about its tube: the idle notch a sixth of a turn back)
        turn(["collectivel_grip_low", "collectivel_grip_high"], "heli/grip", (-0.76, 0, 0.65), (-4.065, -0.905, -0.77), 60),
    ],
    "MagCompass/magcompass": [turn(["Compass.ball"], "instrumentation/magnetic-compass/indicated-heading-deg", (0, 0, 1), HERE)],
    "AI/AI_t2": [
        turn(["Roll", "Pitch"], "heli/ind/roll", (1, 0, 0), HERE),
        slide(["Pitch"], "heli/ind/pitch", (0, 0, 1), -0.0007),
        turn(["Ball_t2"], "heli/ind/slip", (1, 0, 0), HERE, 2.5),
        slide(["Aircraft"], "heli/ind/horizon-set", (0, 0, 1), 0.0007),
        turn(["AdjustKnob"], "heli/ind/horizon-set", FACE, None, 30),
    ],
    "ASI/asi": [table(["ias.needle"], "heli/ind/ias", dials.ASI)],
    "ALT/alt2": [*[turn([f"needle{10**k}"], "heli/ind/alt", FACE, HERE, 0.36 * 10 ** (2 - k)) for k in (2, 3, 4)], turn(["InhgKnob"], "heli/baro", FACE, None, 12)],
    "kcs55/ki525a": [
        turn(["CompassRose"], "heli/ind/card", (1, 0, 0), HERE),
        turn(["HDGBug"], "heli/ind/bug", (1, 0, 0), HERE),
        turn(HSI, "heli/ind/course", (1, 0, 0), HERE),
        slide(["ArrowBody"], "heli/ind/dev", (0, 1, 0), 0.0118),
        turn(["HDGSelector"], "heli/ap/hdg-knob", FACE, None, 10),
        turn(["OBSSelector"], "heli/obs-knob", FACE, None, 10),
        turn(["NAV"], "heli/ind/nav-ok", (1, 0, 0), (0, -0.022, 0.021), 40),
        turn(["HDG"], "heli/ind/gyro-ok", (1, 0, 0), (0, 0.022, 0.021), -40),
    ],
    "Turn/Turn_empty": [table(["ra.needle"], "heli/ind/ra", dials.RA)],
    "VSI/VSI": [table(["PointerCentre", "PointerTip"], "heli/ind/vs", dials.VSI)],
    "Clock/clock": [turn([f"{h}Hand"], f"heli/ind/{p}", FACE, HERE) for h, p in (("Hour", "hour"), ("Minute", "minute"), ("Second", "second"))],
    "Tach/tach": [table(["nr.needle"], "heli/ind/nr", dials.NR), table(["nf.needle"], "heli/ind/nf", dials.NR), turn(["Knob"], "heli/tach-light", FACE, None, 180)],
    "Lighting/panel": [
        turn(["selection", "cylinders"], "heli/day-night", FACE, (0.024, -0.04, -0.004), 30),
        turn(["inst1", "cylinder1"], "controls/lighting/instrument-lights-norm", FACE, (0.024, 0.006, -0.006), 270),
        turn(["inst2", "cylinder2"], "heli/flood-level", FACE, (0.024, 0.051, -0.006), 270),
    ],
    "Enginepanel/enginepanel": [
        turn(["switchguard"], "heli/start-guard", (0, 0, 1), (0.014, 0.041, 0.032), 105, -105),
        turn(["startselector"], "controls/switches/ecp/pos[0]", (0, -1, 0), (0.009, 0.059, 0.001), table=[(0.0, -10.0), (1.0, 30.0), (2.0, 30.0)]),
        turn(["ebcauguard"], "heli/ebcau-guard", (0, 1, 0), (0.011, 0.041, 0.015), 105, -105),
    ],
    "kx165/kx165": [turn([k], p, FACE, None, a, o) for k, p, a, o in (("COMknobMHZ", "heli/gtn/mhz", 15, 0), ("COMknobKHZ", "heli/gtn/khz", 15, 0), ("NAVknobMHZ", "heli/nav/mhz", 15, 0), ("NAVknobKHZ", "heli/nav/khz", 15, 0), ("COMvol", "heli/audio/vhf1", 270, -135), ("NAVvol", "heli/audio/nav1", 270, -135))],
    "GNS430/GNS430": [turn([k], p, FACE, None, a, o) for k, p, a, o in (("ComVLOCmhz.knob", "heli/gtn/mhz", 15, 0), ("ComVLOCkhz.knob", "heli/gtn/khz", 15, 0), ("large.knob", "heli/gps/large", 20, 0), ("cursor.knob", "heli/gps/small", 20, 0), ("PwrComVol.knob", "heli/audio/vhf2", 270, -135), ("NavVolume.knob", "heli/audio/nav2", 270, -135))],
    "Breakers/eltswitch_t2": [turn(["eltswitch"], "heli/elt", (0, -1, 0), HERE, 30, -15)],
    "kcs55/ka51b_t2": [turn(["auto.lever"], "heli/slaved", (0, 0, 1), HERE, -60, 60), slide(["indicator"], "heli/ind/slaving", (0, -1, 0), 0.0021579)],
    "Breakers/breakerspanel": [slide([f"breaker.{k:03d}"], f"heli/cb/{k}", (0, 0, 1), 0.006) for k in range(18)],
    "Breakers/breakers2": [
        *[slide([f"breaker.{k:03d}"], f"heli/cb/{18 + i}", (0, 0, 1), 0.006) for i, k in enumerate((0, 1, 2, 3, 14, 15, 16, 17))],
        turn(["eltswitch"], "heli/elt", (0, -1, 0), None, 0),
    ],
    "Levers/levers": [
        turn(["cutofflever"], "heli/fuel-cut", (0, 1, 0), (0.0, -0.031, -0.035), -30),
        turn(["cutoff_guard"], "heli/cut-guard", (0, 1, 0), (0.0, -0.031, -0.035), 30, -30),
        turn(["rotorbrakelever", "rotorbrake_lock"], "heli/rotor-brake", (0, 1, 0), (0.0, -0.031, -0.035), -30),
    ],
}
W = "heli/warn"
# ---- what is lit: (the objects, what lights them, their colour — None: their own picture's)
LIT = {
    "CWS/panel_t2": [([n], f"{W}/{n}", None) for n in LEGENDS],
    "SCU/scu2": [
        ([f"{n}_led"], f"heli/scu/{n}", GREEN)
        for n in ("batepu", "directbat", "gene", "horn", "domelt", "avionic", "acollt", "poslt", "fuelp", "instl1", "instl2", "pitot", "horizon", "gyro", "taxilt", "landinglight", "floatarm")
    ]
    + [(["taxilt_led2"], "heli/scu/taxilt", GREEN), (["landinglight_led2"], "heli/scu/landinglight", GREEN), (["directbat_led2"], "heli/scu/directbat", GREEN), (["fuelp_led2"], "heli/scu/fuelp", (60, 110, 255))],
    "Breakers/eltswitch_t2": [(["light"], "heli/elt-lamp", RED)],
    "Enginepanel/enginepanel": [(["ebcautext_active"], "heli/fadec-emer[0]", None)],
}


def lamps(G, items, anims):
    for objects, prop, colour in items:
        for name in objects:
            for n in fgrig.find(G, name):
                if n.geom is None or not n.geom["surfs"]:
                    continue
                geo, n.geom = n.geom, None
                n.add(fgrig.Node(f"{name}#1", geom={**geo, "name": name, "lit": colour or True}))
                anims.append({"type": "select", "name": "", "objects": [f"{name}#1"], "condition": ["greater-than", ["prop", prop], ["val", 0.5]], "factor": 1.0, "offset": 0.0})


# ---------------------------------------------------------------------------- the controls
SW = {
    # the switches' unit: its key, its label, its property
    "batepu": ("Battery master", "controls/electric/battery-switch"),
    "directbat": ("Direct battery", "heli/shed-bus"),
    "gene": ("Generator", "controls/electric/engine[0]/generator"),
    "horn": ("Rotor speed horn", "heli/horn"),
    "domelt": ("Cabin lights", "controls/lighting/pax-lights"),
    "avionic": ("Avionics master", "controls/electric/avionics-switch1"),
    "acollt": ("Anti-collision light", "controls/switches/beacon-switch"),
    "poslt": ("Position lights", "controls/switches/nav-lights-switch"),
    "fuelp": ("Fuel pump", "controls/fuel/tank[1]/prime-pump"),
    "instl1": ("Instrument lights", "controls/lighting/instrument-lights"),
    "instl2": ("Floodlight", "controls/electric/floodlight-switch"),
    "pitot12": ("Pitot heating", "controls/anti-ice/pitot-heat1"),
    "horizon": ("Artificial horizon", "heli/horizon"),
    "gyro": ("Gyrocompass", "heli/gyro"),
    "floatarm": ("Emergency floats", "controls/gear/floats-armed"),
    "crank": ("Dry crank", "heli/crank"),
}
CB = ["Fuel level", "Engine oil pressure", "Warning panel", "Navigation switch", "Horizon", "VOR 1, GPS", "Engine relays", "Backup engine control", "Generator reset", "Governor signal", "Air supply", "Intercom", "Landing light", "Governor", "VEMD", "VHF 1", "Pitot heating", "Instrument lights"]
CB2 = ["Cabin signs", "Altitude coder", "Spare", "Transponder", "Instrument lights 2", "Cabin lights", "Reading lights", "Navigation lights"]
OPEN = {"0": "SHUT", "1": "OPEN"}
controls = [pick([k], label, toggle(p), states=ONOFF, prop=p) for k, (label, p) in SW.items()]
controls += [
    pick(["generst"], "Generator reset", call("heli.genReset()")),
    pick(["taxilt"], "Searchlight", call("heli.search()"), states=ONOFF, prop="heli/scu/taxilt"),
    pick(["landinglight"], "Landing light", call("heli.light()"), states=ONOFF, prop="heli/scu/landinglight"),
    pick(["wlttest"], "Warning lights test", call('heli.test("lamps")')),
    pick(["firettest"], "Fire test", call('heli.test("fire")')),
    pick(["servotest"], "Servo test: one hydraulic circuit cut off, on the ground", call('heli.test("servo")')),
    # the engine
    pick(["switchguard"], "Start selector's guard", toggle("heli/start-guard"), states=OPEN, prop="heli/start-guard"),
    cycle(["startselector"], "Engine start selector", "controls/switches/ecp/pos[0]", ["OFF", "IDLE", "FLIGHT"]),
    pick(["collectivel_grip_low", "collectivel_grip_high"], "Twist grip", call("heli.grip()"), states={"0": "FLIGHT", "1": "IDLE"}, prop="heli/grip"),
    pick(["ebcauguard"], "Backup engine control's guard", toggle("heli/ebcau-guard"), states=OPEN, prop="heli/ebcau-guard"),
    pick(["ebcaubutton", "ebcautext", "ebcautext_active"], "Backup engine control", toggle("heli/fadec-emer[0]"), states=ONOFF, prop="heli/fadec-emer[0]"),
    pick(["cutoff_guard"], "Fuel shut-off lever's guard", toggle("heli/cut-guard"), states=OPEN, prop="heli/cut-guard"),
    pick(["cutofflever"], "Fuel shut-off lever", call("heli.fire(0)"), states={"0": "OPEN", "1": "CUT"}, prop="heli/fuel-cut"),
    pick(["rotorbrakelever"], "Rotor brake", toggle("heli/rotor-brake"), states=ONOFF, prop="heli/rotor-brake"),
    # the instruments
    knob(["AdjustKnob"], "Horizon's aircraft, up and down", "heli/ind/horizon-set", 1, -5, 5),
    knob(["InhgKnob"], "Altimeter setting [hPa]", "heli/baro", 1, 940, 1060),
    knob(["HDGSelector"], "Heading: turned, set; pushed, held", "heli/ap/hdg-knob", 1, -1e6, 1e6, push='heli.hold("hdg")'),
    knob(["OBSSelector"], "Course", "heli/obs-knob", 1, -1e6, 1e6),
    knob(["Knob"], "Rotor indicator's brightness", "heli/tach-light", 0.1, 0, 1),
    cycle(["selection"], "Warning lights", "heli/day-night", ["DAY", "NIGHT 1", "NIGHT 2"], "knob"),
    knob(["inst1"], "Instrument lights' brightness", "controls/lighting/instrument-lights-norm", 0.1, 0, 1),
    knob(["inst2"], "Floodlight's brightness", "heli/flood-level", 0.1, 0, 1),
    pick(["eltswitch"], "Emergency locator transmitter", toggle("heli/elt"), states={"0": "ARMED", "1": "ON"}, prop="heli/elt"),
    pick(["auto.lever"], "Compass slaved to its flux valve", toggle("heli/slaved"), states=ONOFF, prop="heli/slaved"),
    # the radio, the transponder
    knob(["COMknobMHZ"], "Radio: MHz", "heli/gtn/mhz", 1, -1e6, 1e6),
    knob(["COMknobKHZ"], "Radio: kHz", "heli/gtn/khz", 1, -1e6, 1e6),
    pick(["COMxfer"], "Radio: swap", call('heli.swap("com")')),
    knob(["COMvol"], "Radio volume", "heli/audio/vhf1", 0.1, 0, 1),
    knob(["NAVknobMHZ"], "VOR: MHz", "heli/nav/mhz", 1, -1e6, 1e6),
    knob(["NAVknobKHZ"], "VOR: kHz", "heli/nav/khz", 1, -1e6, 1e6),
    pick(["NAVxfer"], "VOR: swap", call('heli.swap("nav")')),
    knob(["NAVvol"], "VOR volume", "heli/audio/nav1", 0.1, 0, 1),
    *[pick([f"gtx328.btn.{k}"], f"Transponder: {k}", call(f'heli.xpdr("{k}")')) for k in [*map(str, range(10)), "on", "off", "stby", "alt", "vfr", "ident", "clr"]],
    # the navigator
    pick(["gps.screen"], "Navigator (touch)", call("heli.touch()")),
    pick(["ComFlipFlop.btn"], "Navigator: radio swap", call('heli.swap("com")')),
    pick(["NavFlipFlop.btn"], "Navigator: VOR swap", call('heli.swap("nav")')),
    knob(["ComVLOCmhz.knob"], "Navigator: MHz", "heli/gtn/mhz", 1, -1e6, 1e6),
    knob(["ComVLOCkhz.knob"], "Navigator: kHz", "heli/gtn/khz", 1, -1e6, 1e6),
    knob(["PwrComVol.knob"], "Navigator's radio volume", "heli/audio/vhf2", 0.1, 0, 1),
    knob(["NavVolume.knob"], "Navigator's VOR volume", "heli/audio/nav2", 0.1, 0, 1),
    knob(["large.knob"], "Navigator's page", "heli/gps/large", 1, -1e6, 1e6),
    knob(["cursor.knob"], "Map range", "heli/gps/small", 1, -1e6, 1e6),
    *[pick([o], label, call(f'heli.gps("{k}")')) for o, k, label in (("RangeKeys.btn", "range", "Map range"), ("directto.btn", "direct", "Fly this plan"), ("menu.btn", "menu", "Navigator: next page"), ("clear.btn.001", "clr", "Navigator: map"), ("enter.btn", "ent", "Fly this plan"), ("cdi.btn", "cdi", "Course needle: GPS, VOR"), ("obs.btn", "obs", "Course to the next point"), ("msg.btn", "msg", "Messages acknowledged"), ("fpl.btn", "fpl", "Flight plan"), ("proc.btn", "proc", "Automatic landing"))],
    # the VEMD
    *[pick([f"button_{o}"], label, call(f'heli.vemd("{o}")')) for o, label in (("off1", "Upper screen on or off"), ("off2", "Lower screen on or off"), ("scroll", "Lower screen: next page"), ("reset", "Limits exceeded, forgotten"), ("select", "Upper and lower screens swapped"), ("plus", "Fuel units: next"), ("minus", "Fuel units: previous"), ("enter", "Lower screen: first page"), ("brtplus", "Screens brighter"), ("brtmin", "Screens dimmer"))],
    # the hands' own
    pick(["collectivehead"], "Landing light", call("heli.light()")),
    pick(["griphead"], "Autopilot disconnect", call("heli.apOff()")),
    *[pick([f"breaker.{k:03d}[0]"], f"Breaker: {n}", toggle(f"heli/cb/{k}"), states={"0": "IN", "1": "PULLED"}, prop=f"heli/cb/{k}") for k, n in enumerate(CB)],
    *[pick([f"breaker.{k:03d}[1]"], f"Breaker: {CB2[i]}", toggle(f"heli/cb/{18 + i}"), states={"0": "IN", "1": "PULLED"}, prop=f"heli/cb/{18 + i}") for i, k in enumerate((0, 1, 2, 3, 14, 15, 16, 17))],
]

# ---------------------------------------------------------------------------- the plain parts' colours
PAINT = {
    **{"InstrumentBezel": (24, 25, 27), "BlackPlastic": (12, 12, 13), "BlackPaint": (14, 14, 15), "WhitePaint": (228, 230, 230), "bare-metal": (60, 62, 65)},
    **{"stick_grip": (24, 25, 27), "red_button": (176, 22, 18), "stickmetal": (122, 126, 130), "breakers": (30, 31, 34), "face.001": (24, 25, 27)},
    **{"switchguard": (170, 20, 16), "coverred": (170, 20, 16), "rotorbrakelver": (150, 30, 24), "eltswitch": (190, 28, 22), "Black": (5, 5, 5), "led": (16, 46, 24)},
    **{"Material.001": (226, 228, 228), "grau": (120, 122, 125), "ac3dmat5": (238, 214, 40), "screws": (90, 92, 96)},
}
PART = [(r"^(collectivel_shaft|stickpipe)$", (112, 116, 120)), (r"^collective|^(basis|knobs|lever.*)$", (26, 27, 29)), (r"^((nr|ias|ra)\.needle|needle.*|.*Hand)$", (238, 240, 240)), (r"^nf\.needle$", (250, 200, 40)), (r"^panel\.back$", (14, 14, 16)), (r"^Marker$", (238, 240, 240)), (r"^TO$", (238, 240, 240))]


def colour(name, m):
    return next((c for q, c in PART if re.match(q, name)), None) or PAINT.get(m.name) or tuple(np.array(m.rgb) * 255)


FLAT = {"CWS-text2_t2.png": (5, 5, 5)}
pit = Pit(SHEET, CELL, SCREEN_OF, (0.0, 1.3, -1.987), SKIP, FLAT, colour)
worlds = []
for path, at, pitch, tag in PARTS:
    mats, w = read_ac(f"{MOD}/{path}.ac")
    dress(path, w)

    def kept(n):
        n["kids"] = [k for k in (kept(k) for k in n["kids"]) if k]
        if n["surfs"] and path == "interior_b4_t2" and not FRONT.match(n["name"]):
            n["surfs"] = []
        return n

    kept(w)
    name = path.replace(I, "")
    w["kids"] += MORE.get(name, [])
    w["kind"] = "group"
    G = fgrig.graph_from_ac({"name": "", "kind": "world", "verts": np.zeros((0, 3)), "texture": None, "crease": 61.0, "surfs": [], "kids": [w]})
    A = []
    for r in RIGS.get(name, []):
        r = dict(r)
        if r["type"] == "rotate" and r["center"] is None:
            g = fgrig.find(G, r["objects"][0])[0].geom
            v = g["verts"][sorted({x[0] for s in g["surfs"] for x in s[2]})]
            r["center"] = (v.min(0) + v.max(0)) / 2
        A.append(r)
    lamps(G, LIT.get(name, []), A)
    fgrig.install(G, A)
    place = (pitched(pitch), np.array(at, float), np.array([1.0, 1, 1]))
    pit.rig_walk(G, -1, place)
    worlds.append((G, mats, place, tag))
log("parts", len(worlds), "rig", len(pit.rig))
pit.take_all(worlds)

START = {
    **{SW[k][1]: 1.0 for k in ("batepu", "gene", "horn", "avionic", "acollt", "poslt", "instl1", "pitot12", "horizon", "gyro")},
    **{"controls/switches/ecp/pos[0]": 2.0, "controls/lighting/instrument-lights-norm": 0.7, "heli/baro": 1013.0, "heli/slaved": 1.0, "heli/ind/nav-ok": 1.0, "heli/ind/gyro-ok": 1.0},
    **{f"heli/audio/{k}": v for k, v in (("vhf1", 0.7), ("vhf2", 0.4), ("nav1", 0.0), ("nav2", 0.0))},
    **{"heli/flood-level": 0.6, "heli/tach-light": 0.8, "heli/start-guard": 0.0, "heli/ebcau-guard": 0.0, "heli/cut-guard": 0.0},
}
SOURCE = "FlightGear EC130 (GPL v2 or later): Models/interior_b4_t2.ac, Instruments/{MagCompass,AI,ASI,ALT,kcs55,VSI,Turn,Clock,CWS,Lighting,VEMD,Enginepanel,kx165,GTX328,GNS430,Tach,Breakers,SCU,Levers}; its instruments' faces: this game's"
pit.write(f"{OUT}/ec130-cockpit.bin", SOURCE, controls, START, lambda rng: np.stack([rng.uniform(-4.15, -2.7, 40), rng.uniform(-0.95, 0.95, 40), rng.uniform(-0.35, 0.22, 40)], 1))

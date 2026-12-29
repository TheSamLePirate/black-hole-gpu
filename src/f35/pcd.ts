// The F-35's panoramic cockpit display (docs/PLAN-F35.md, F5): its one 50 × 20 cm touch screen, drawn on a canvas
// (ship.ts uploads it onto the dashboard's display, material 36). Four portals under a strip of warnings and
// above a strip of the flight's state; each portal a page the pilot chooses by touching its title (the next) or
// its arrows: the tactical situation (a moving map, heading up: the airfields, the route, the range rings), the
// flight controls (the surfaces as they stand), the engine, the fuel, the STOVL, the navigation, the standby
// attitude, the checklists. Pure drawing from a PcdData — no state of the flight read here.

import { f35Variant } from "./variant";
import { drawApproach, type MapApproach } from "../world/approach-draw";
import { drawFields } from "../world/runwaydraw";
import { type Airfield, fieldShown } from "../world/runways";
import { drawSym, PAL, type SymSide, symColour } from "../radar/symbols";
import { PCD_H, PCD_W } from "./pcd-size";
import { approachSpeed } from "../game/trap";
import { VESSELS } from "../vessels";
import * as K from "./pcd-kit";
import { identified, sourcesOf, trackQuality } from "./fusion";
import { defenseCue } from "../game/defense";
import { type Units, type UnitSys, unitsOf } from "../ui/unitsys";
import { drawObcSurface } from "../obc/fb-renderer";
import { obc } from "../obc/runtime";

type V3 = [number, number, number];

export type PcdPage =
  | "TSD"
  | "FCR"
  | "SMS"
  | "EOTS"
  | "ATK"
  | "RWR"
  | "DAS"
  | "LINK"
  | "TEAM"
  | "TRK"
  | "SYS"
  | "AP"
  | "MSN"
  | "FCS"
  | "ENG"
  | "FUEL"
  | "STOVL"
  | "CNI"
  | "ADI"
  | "CKL"
  | "ICAWS"
  | "OBC";
export const PCD_PAGES: PcdPage[] = [
  "TSD",
  "FCR",
  "SMS",
  "EOTS",
  "ATK",
  "RWR",
  "DAS",
  "LINK",
  "TEAM",
  "TRK",
  "SYS",
  "AP",
  "MSN",
  "FCS",
  "ENG",
  "FUEL",
  "STOVL",
  "CNI",
  "ADI",
  "CKL",
  "ICAWS",
  "OBC",
];
/** What a touch asks of the craft (main.ts carries it out through the controller): a weapon chosen, the radar's
 *  mode, the radar's next lock, the countermeasures — never a shot. */
export type PcdAction =
  | { kind: "weapon"; w: "aim120" | "aim9x" | "jdam" | "jsm" }
  /** (W13a) the EOTS's point designated on the ground (WGS84; its height over the sea): the JDAM's aim when nothing is locked */
  | { kind: "eotsPoint"; lat: number; lon: number; h: number }
  /** (W13d) the EOTS's point let go (the JDAM back on the lock or the fall point) */
  | { kind: "eotsClear" }
  /** (W13e) a target given to a member of the team (« wng:2 », « net:3 »; the track's id — undefined: the one selected, else the lock; null:
   *  let go), the fight's targets shared out among the team, every target let go */
  | { kind: "assign"; member: string; target?: string | null }
  | { kind: "assignAuto" }
  /** (W14f) our SPI shared with the team (`clear`: let go); the EOTS slaved to the last SPI heard */
  | { kind: "spi"; clear?: boolean }
  | { kind: "spiSlave" }
  /** (W14e) the team's time on target planned (`clear`: let go) */
  | { kind: "tot"; clear?: boolean }
  /** (W14d) the extinguisher on the burning engine */
  | { kind: "extinguish" }
  | { kind: "assignClear" }
  | { kind: "radar"; mode: "RWS" | "TWS" | "STT" }
  | { kind: "lock" }
  /** a track touched on the TSD or the FCR: selected (a second touch locks it — PLAN-RADAR-AAA RD9) */
  | { kind: "select"; id: string }
  | { kind: "cm" }
  /** the autopilot: its selectors (SI, radians), AP and A/THR engaged or let go */
  | { kind: "ap"; set: { alt?: number; hdg?: number; spd?: number; ap?: boolean; athr?: boolean } }
  /** the flight plan's guidance: LNAV, VNAV */
  | { kind: "nav"; l?: boolean; v?: boolean }
  /** a mode: the ILS (to the nearest field) or its cancel, an orbit here, a holding pattern, the terrain following,
   *  the modes off, the go-around */
  | { kind: "apMode"; mode: "ils" | "ilsOff" | "orbit" | "hold" | "tf" | "off" | "goAround" }
  /** an airfield, an approach's axis or a runway's threshold touched on the TSD: the approach chosen there (PLAN-APPROCHES
   *  AP5 — the same action as the tactical map's, the MCDU's, TARS's) */
  | { kind: "approach"; field: string; approach?: string; rwy?: string };

/** An airfield on the map (lat, lon [°], its runway's heading [°], its name and ICAO code). */
export interface PcdField {
  name: string;
  icao?: string;
  lat: number;
  lon: number;
  rwy?: number;
}

/** What the display shows (SI, radians; null: not known). */
export interface PcdData {
  time: Date;
  /** the units shown (settings.units: metric unless imperial) */
  units?: UnitSys;
  /** where: latitude, longitude [°], altitude over the sea and the ground [m] */
  lat: number;
  lon: number;
  alt: number;
  agl: number;
  /** the attitude: heading, pitch, bank [rad]; the ground track [rad] */
  heading: number;
  pitch: number;
  bank: number;
  track: number;
  /** speeds: through the air (true), over the ground, vertical [m/s]; Mach; the load [g], its peak; the angle of attack [rad] */
  tas: number;
  gs: number;
  vs: number;
  mach: number;
  g: number;
  gPeak: number;
  alpha: number;
  /** the Sun's height over the horizon there [°] (the display's automatic brightness) */
  sunAlt?: number;
  /** the wind: its speed [m/s], where from [°] */
  wind: { speed: number; from: number } | null;
  /** the engine: the throttle and the spool (0…1), the afterburner lit (0…1), its thrust [N], the fuel flow [kg/s] */
  throttle: number;
  spool: number;
  ab: number;
  thrust: number;
  flow: number;
  /** the fuel [kg], full [kg]; the mass [kg] */
  fuel: number;
  fuelFull: number;
  mass: number;
  /** the surfaces (rad: stabilators, flaperons, leading-edge flaps, rudders — left, right) */
  surfaces: { stab: [number, number]; flaperon: [number, number]; lef: [number, number]; rudder: [number, number] } | null;
  /** the gear out (0…1), the flaps, the air brake (0…1), on its wheels */
  gear: number;
  flaps: number;
  brake: number;
  onGround: boolean;
  /** the STOVL mode (controller/stovl.ts) */
  stovl: { on: boolean; conv: number; swivel: number; hover: boolean; vz: number; heavy: boolean; clutch: number } | null;
  /** the vertical thrust it can give [N] (the hover's margin) */
  liftMax: number;
  /** the autopilot's modes: altitude, heading, speed held (null: off) */
  ap: { alt: number | null; hdg: number | null; spd: number | null };
  /** the airfields near, the alerts the HUD gives (their texts, their levels) */
  fields: PcdField[];
  /** the flight plan (game/flightplan.ts): its points, the active one, NAV engaged, to the active: distance [m],
   *  time [s], cross-track [m]; the bingo [kg] (null: none planned) */
  route: {
    wps: { name: string; lat: number; lon: number }[];
    active: number;
    l: boolean;
    v: boolean;
    dist: number;
    ete: number;
    xtk: number;
  } | null;
  bingo: number | null;
  alerts: { text: string; level: "warning" | "caution" | "advisory" }[];
  /** the radar's and the datalink's tracks (controller/radar.ts): east, north of the craft [m], their way [rad, from
   *  north] (null: unknown), their IFF, the lock, the datalink's alone */
  tracks?: {
    e: number;
    n: number;
    hdg: number | null;
    iff: string;
    air: boolean;
    locked: boolean;
    datalink: boolean;
    name: string;
    colour?: string;
    /** selected on the pilot's screens (RD9); carried on since its last measure (RD2); its picture's id */
    selected?: boolean;
    state?: string;
    id?: string;
    /** its history (RD7): east, north of us [m], its freshness (1 new … 0 the span's end) */
    hist?: { e: number; n: number; f: number }[];
    /** the TCAS's grading (RD4); the civil traffic */
    tcas?: "other" | "proximate" | "TA" | "RA";
    traffic?: boolean;
  }[];
  /** a mission's places (controller/mission.ts missionMarks — P2): its zones to reach (amber), the SAMs' reach (red) */
  marks?: { kind: "zone" | "threat"; lat: number; lon: number; r: number; label: string; active: boolean }[];
  /** in a fight, the damage taken (0…1) */
  damage?: number;
  /** the autopilot's mode flown beyond the holds (ORBIT, HOLD, TF, ICPT, FORM…; "" none), the ILS flown */
  apMode?: { order: string; ils: boolean };
  /** a mission flown (controller/mission.ts): its title, its clock and limit [s], its state, why it ended, its
   *  objectives (shown ones: their text, state, optional, ours), its last words */
  msn?: {
    title: string;
    t: number;
    limit: number | null;
    status: "flying" | "won" | "failed";
    why: string;
    objectives: { text: string; state: "waiting" | "active" | "done" | "failed"; optional: boolean; mine: boolean }[];
    said: string;
  } | null;
  /** a lesson flown (controller/course.ts): its id, how, its steps (whose), the step now, the instructor's last words */
  lesson?: { id: string; mode: string; steps: { name: string; who: "tars" | "you" }[]; i: number; said: string } | null;
  /** what the DAS holds of the aircraft about (RD4 — their heat, all round): heading up as the radar's contacts [m] */
  das?: { x: number; y: number; dz: number; iff: string }[];
  /** the missiles in flight (a fight's — the DAS sees their motors): heading up as the radar's contacts (x right, y
   *  ahead, dz above [m]), the ones at us */
  missiles?: { x: number; y: number; dz: number; atUs: boolean; trk?: number | null }[];
  /** the picture's missiles (RD8 — the TSD's): heading up [m], their way, target's place and time to go, decoyed, end */
  msls?: {
    x: number;
    y: number;
    trk: number | null;
    red: boolean;
    atUs: boolean;
    decoyed: boolean;
    /** (W14c) its seeker (the defence: break and flares against an infrared one, the beam and chaff against a radar one) */
    seeker?: "ir" | "radar";
    end?: "splash" | "miss";
    tti: number | null;
    tx: number | null;
    ty: number | null;
    pitbull?: boolean;
    apole?: number | null;
    fpole?: number | null;
  }[];
  /** the world's airfields about the craft (src/world/runways.ts — PLAN-RADAR-AAA RD11), the nearest first */
  world?: Airfield[];
  /** the approach engaged or chosen (PLAN-APPROCHES AP5: controller/approach.ts approachMapData) */
  appr?: MapApproach | null;
  /** the craft's trace and the path ahead (controller/owntrack.ts — PLAN-RADAR-AAA RD15) */
  trail?: { lat: number; lon: number }[];
  pred?: { lat: number; lon: number; t: number }[];
  /** the decoys in the air (a fight's flares and chaff — PLAN-RADAR-AAA RD8a): heading up as the missiles, their age [s] */
  decoys?: { x: number; y: number; dz: number; kind: "flare" | "chaff"; age: number }[];
  /** the ground's height at a place [m over the ellipsoid; the sea 0] (the TSD's relief; none: not drawn) */
  ground?: (lat: number, lon: number) => number;
  /** the radar (controller/radar.ts radarHud): its mode, its beam's azimuth off the nose [rad], its contacts heading
   *  up — x right, y ahead, dz above [m], their way off the nose [rad] (null: not measured) —, the lock's figures
   *  (range [m], closure [m/s], altitude [m], heading [rad], ground speed [m/s]); null: no radar (not flying) */
  fcr?: {
    mode: "RWS" | "TWS" | "STT";
    beam: number;
    contacts: {
      x: number;
      y: number;
      dz: number;
      trk: number | null;
      iff: string;
      air: boolean;
      locked: boolean;
      datalink: boolean;
      name: string;
      selected?: boolean;
      id?: string;
    }[];
    lock: { name: string; iff: string; range: number; closure: number; alt: number; hdg: number; gs: number } | null;
  } | null;
  /** (W13d) the radar warning receiver (game/rwr.ts): the radars lighting us, the gravest first — a launch, a track, a search —,
   *  heading up as the radar's contacts [m]; null: no fight (nothing heard) */
  rwr?: PcdEmitter[] | null;
  /** (W13d) the air-to-ground attack (f35/attack-data.ts): asked only while the ATK page is drawn (its falls cost a millisecond or two) */
  attack?: () => PcdAttack | null;
  /** (W13d) the datalink's picture (Link 16, the flight's MADL): what it carries — the flight's members and the other players (their own
   *  places), the tracks they share —, east, north of us [m]; their way [rad, true] (null: unknown), speed over the ground [m/s] */
  link?: {
    id: string;
    name: string;
    type: string;
    iff: string;
    side: string;
    kind: string;
    e: number;
    n: number;
    dz: number;
    hdg: number | null;
    gs: number;
    /** our radar holds it too (fused) */
    fused: boolean;
    /** a member's own place (wng:, rwg:, net:): it reports itself */
    own: boolean;
    colour?: string;
  }[];
  /** (W13e) the team (controller/assign.ts): each member — id, name, AI or player, type, alive, what it does, its place east, north of us
   *  [m] (null: not on our picture), its colour (a player's) — and the target it is given (its track id, name, kind, place WGS84) */
  team?: {
    id: string;
    name: string;
    kind: "ai" | "net";
    type: string;
    alive: boolean;
    mode: string;
    e: number | null;
    n: number | null;
    colour?: string;
    target: { id: string; name: string; kind: string; lat: number; lon: number } | null;
    /** (W14e) its time to its target now, its slot (the TOT's place in the sequence) — seconds from now; null: none */
    eta?: number | null;
    slot?: number | null;
  }[];
  /** (W14f) the sensor points of interest: ours shared (`own`), the room's players' (by whom), WGS84 */
  spis?: { name: string; by: string; lat: number; lon: number; own: boolean }[];
  /** (W14e) the team's time on target, seconds from now (negative: passed); null: none planned */
  tot?: number | null;
  /** (W14b) the fused tracks (radar/picture.ts — one by object, every sensor's knowledge merged): what it is, what knows it (SENSOR bits),
   *  how fresh (its state, the age of its last measure [s]; null: never measured — a datalink's, a brief's), from us (east, north, up [m]),
   *  its velocity [m/s] */
  fused?: {
    id: string;
    name: string;
    type: string;
    kind: string;
    iff: string;
    side: string;
    sensors: number;
    state: string;
    age: number | null;
    r: [number, number, number];
    v: [number, number, number];
    selected: boolean;
    locked: boolean;
  }[];
  /** (W14d) the craft's damage by zones (game/damage.ts — 0 untouched … 1 destroyed), its engine on fire or shut down, the extinguisher's
   *  bottles, what the damage leaves (thrust, the surfaces' authority on pitch/yaw/roll, the load's share, the lift lost each side, the
   *  drag added, the fuel leaking [kg/s], the gear jammed), the last hits (zone, share, by what, how long ago [s]); null: untouched */
  sys?: {
    hp: Record<string, number>;
    fire: boolean;
    out: boolean;
    bottles: number;
    thrust: number;
    auth: [number, number, number];
    gScale: number;
    liftL: number;
    liftR: number;
    drag: number;
    leak: number;
    gearJammed: boolean;
    log: { zone: string; amount: number; by: string; ago: number }[];
  } | null;
  /** (W13e) the target a leader of the room gave us (his name), null: none */
  tasked?: { name: string; by: string; lat: number; lon: number } | null;
  /** the weapons (controller/combat.ts): a fight running, the weapon chosen, the stores left (null: no fight yet) */
  arms?: {
    live: boolean;
    sel: string;
    stores: { aim120: number; aim9x: number; jdam: number; jsm: number; gun: number; flares: number };
    /** the gun's rounds when full */
    gunFull: number;
  } | null;
}

/** (W13d) An emitter on the RWR (game/rwr.ts RwrEmitter). */
export interface PcdEmitter {
  sym: string;
  name: string;
  cls: "air" | "sam" | "ship" | "aaa";
  mode: "search" | "track" | "launch";
  x: number;
  y: number;
  range: number;
  brg: number;
  lethal: number;
}

/** (W13d) The ATK page's attack (f35/attack-data.ts): heading up (x right, y ahead [m]). */
export interface PcdAttack {
  weapon: string;
  live: boolean;
  stores: { jdam: number; jsm: number };
  /** the aim: the lock (a ground unit, a ship), the EOTS's point, none (the fall point's: ccip); its range [m], true bearing [rad], height
   *  against ours [m] */
  aim: {
    src: "lock" | "eots" | "ccip";
    name: string;
    x: number;
    y: number;
    lat: number;
    lon: number;
    range: number;
    brg: number;
    dz: number;
  } | null;
  /** where a bomb released now would fall unguided */
  fall: { x: number; y: number; lat: number; lon: number; range: number } | null;
  /** a GBU-32 released now on the aim: its time of fall [s], how far from the aim it lands [m], in reach */
  sol: { tof: number; miss: number; inReach: boolean } | null;
  /** its reach along the line to the aim [m] (null: none) */
  reach: { rMin: number | null; rMax: number | null } | null;
  /** the fight's ground units and ships (alive, or wrecks of the last 30 s), what they can shoot us from [m] (0: nothing) */
  targets: {
    id?: string;
    x: number;
    y: number;
    lat: number;
    lon: number;
    name: string;
    kind: string;
    alive: boolean;
    locked: boolean;
    reach: number;
  }[];
  /** the bombs falling: where, their aim, their time to go [s] */
  bombs: { x: number; y: number; lat: number; lon: number; ax: number; ay: number; tti: number }[];
  craters: { x: number; y: number; lat: number; lon: number; age: number }[];
  /** the convoys' roads (WGS84) */
  roads: { lat: number; lon: number }[][];
}

const C = {
  bg: "#000000",
  frame: "#33454c",
  title: "#0b1a1e",
  white: "#e8f2f4",
  cyan: "#5fe7ff",
  green: "#4dff7a",
  magenta: "#ff5cf4",
  yellow: "#ffd23f",
  red: "#ff4a3a",
  grey: "#7d8b90",
  dim: "#24343a",
  amber: "#ffb03a",
  brown: "#5a3b1c",
  sky: "#1d5fa8",
};

const TOP = 58;
/** (the dashboard's face is notched at its bottom corners — the centre console's: the portals end at 83 % of the
 *  height, the flight's state below them in the notch's middle, seen from 32.5 % to 67.5 % across — read on the mesh, tests/pcd-figures.test.ts;
 *  drawn from 29 to 62 % until 29 Dec 2026, its first column cut) */
const PORTAL_END = Math.round(PCD_H * 0.83);
export const NOTCH = [Math.round(PCD_W * 0.33), Math.round(PCD_W * 0.67)] as const;
const GAP = 8;
/** (the portals kept off the display's outer edge: its bezel's lip hides it) */
const SIDE = 28;
/** the portals' slots: four across, two each side of the centre — a side shown as its two portals or as one twice as
 *  wide (its first slot's page), as a real PCD's halves */
const SLOTS = 4;
const PW = (PCD_W - 2 * SIDE - GAP * (SLOTS + 1)) / SLOTS;
const PH = PORTAL_END - TOP - GAP * 2;
/** a portal's title bar, its keys' bar at its foot (its page's keys) */
const HEAD = 46;
const FOOT = 50;
const D = Math.PI / 180;

/** A part of the display [px]. */
export interface PcdRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A portal shown: its slot, its frame, its part of the display (its gaps with it: what is redrawn), its key. */
interface Portal {
  slot: number;
  full: boolean;
  frame: PcdRect;
  region: PcdRect;
  key: string;
}
/** A page's key at its portal's foot: its label, lit, what it does (what to say; null: nothing). */
interface PcdKey {
  label: string;
  on?: boolean;
  act?: () => string | null;
}
/** the pages drawn over a whole wide portal (maps); the others keep a portal's width, centred */
const WIDE: ReadonlySet<PcdPage> = new Set(["TSD", "FCR", "EOTS", "ATK", "RWR", "DAS", "LINK", "TEAM", "TRK", "SYS", "OBC"]);
const TOP_STRIP: PcdRect = { x: 0, y: 0, w: PCD_W, h: TOP };
const BOTTOM_STRIP: PcdRect = { x: NOTCH[0], y: PORTAL_END, w: NOTCH[1] - NOTCH[0], h: PCD_H - PORTAL_END };
/** the data read every PERIOD [ms]; each part redrawn at its own pace (what moves fast often, the rest less) — in
 *  turn, one a frame: no frame pays for the whole display */
const PERIOD = 100;
/** the display's brightness at night (its NIGHT knob, the automatic one in the dark) */
const PCD_NIGHT = 0.4;
const PAGE_PERIOD: Record<PcdPage, number> = {
  TSD: 100,
  FCR: 100,
  SMS: 250,
  EOTS: 100,
  ATK: 250,
  RWR: 100,
  DAS: 100,
  LINK: 250,
  TEAM: 250,
  TRK: 250,
  SYS: 250,
  AP: 200,
  MSN: 500,
  FCS: 100,
  ENG: 200,
  FUEL: 500,
  STOVL: 100,
  CNI: 250,
  ADI: 100,
  CKL: 500,
  ICAWS: 250,
  OBC: 100,
};
/** (W13d) The ATK page's layers, each shown or hidden by its button (Sam: « avec des toggles pour ce qu'on veut voir »). */
export const ATK_LAYERS = ["RELIEF", "FIELDS", "ROADS", "UNITS", "AIR", "THREAT", "WPN", "EOTS", "TRAIL", "NAMES"] as const;
export type AtkLayer = (typeof ATK_LAYERS)[number];
/** (W14e) A duration [s] as m:ss (a sign before when negative). */
const mmss = (t: number) => `${t < 0 ? "-" : ""}${Math.floor(Math.abs(t) / 60)}:${String(Math.floor(Math.abs(t) % 60)).padStart(2, "0")}`;
const FONT = `"Eurostile", "DIN Alternate", "Arial Narrow", sans-serif`;
const RANGES = [5, 10, 20, 40, 80, 160];
/** the TSD's relief: its cells across, the time it may take a frame [ms] (built a few rows at a time) */
const RELIEF_N = 64;
const RELIEF_BUDGET = 0.15;
const EARTH_R = 6.371e6;
/** the EOTS's horizon: the terrain's highest elevation seen along each bearing (a bin a half degree, all round),
 *  sampled at these distances [m] (the Earth's curve in) */
const RIDGE_BINS = 720;
const RIDGE_D = Array.from({ length: 22 }, (_, i) => 200 * 1.3 ** i);
/** its fields of view [°]: wide, narrow */
const EOTS_FOV = { W: 30, N: 6 } as const;
/** the radar's page's ranges [km, or NM] */
const FCR_RANGES = [10, 20, 40, 80, 160];
const STORE_NAME = { aim120: "AIM-120", aim9x: "AIM-9X", jdam: "GBU-32", jsm: "JSM" } as const;

export class Pcd {
  readonly canvas = new OffscreenCanvas(PCD_W, PCD_H);
  private g = this.canvas.getContext("2d")!;
  /** each slot's page */
  pages: PcdPage[] = ["TSD", "FCR", "SMS", "FUEL"];
  /** what a touch asks of the craft (main.ts: the controller's weapons and radar): what to say */
  act: ((a: PcdAction) => string | null) | null = null;
  /** the radar page's range [km, or NM] */
  fcrRange = 80;
  /** (W13d) the RWR's search radars shown (off: the tracks and launches alone); the DAS page's aircraft shown; the LINK page's range [km, or
   *  NM], only the members' own places */
  rwrSearch = true;
  dasAir = true;
  /** (W14b) the TRK page's filter and order */
  trkFilter: "ALL" | "HOSTILE" | "AIR" | "SURFACE" = "ALL";
  trkSort: "THREAT" | "RANGE" = "THREAT";
  linkRange = 80;
  linkOwn = false;
  /** the autopilot's values just selected and when [ms]: the next − or + steps from them, they are shown, while the
   *  craft's own catch up (1.5 s — as the crew's MCP) */
  private sel: { spd?: number; hdg?: number; alt?: number; at: number } = { at: -Infinity };
  /** the EOTS: its field of view, white or black hot, slaved to the lock or looking along the nose */
  eots = {
    fov: "W" as "W" | "N",
    whot: true,
    /** (W13c) the TV channel: the main view's picture cropped along the line of sight (visible, grey), not the thermal; WHOT → BHOT → TV */
    tv: false,
    /** (W13c) the video also in the helmet (a corner of the view) */
    hmd: false,
    slave: true,
    /** (W13a) its field, continuous [°] (0.5 … 30; WFOV/NFOV its presets), the ground point it tracks (point track: fixed on the Earth —
     *  WGS84 latitude and longitude, its height over the sea), the line of sight slewed by hand (true heading, elevation [rad]) */
    zoom: 30,
    point: null as { lat: number; lon: number; h: number } | null,
    slew: null as { hdg: number; el: number } | null,
    /** (W14h) its line of sight on the pilot's gaze (the view's axis, each frame — main.ts), our own craft seen through (the view's X-ray) and
     *  the video in the helmet */
    gaze: false,
  };
  /** (W13c) the EOTS's channel and palette: WHOT, BHOT (the thermal) or TV (the main view's picture) */
  eotsMode(): "WHOT" | "BHOT" | "TV" {
    return this.eots.tv ? "TV" : this.eots.whot ? "WHOT" : "BHOT";
  }
  /** (W13c) the next channel: WHOT → BHOT → TV → WHOT */
  eotsCycle(): "WHOT" | "BHOT" | "TV" {
    const E = this.eots;
    if (E.tv) Object.assign(E, { tv: false, whot: true });
    else if (E.whot) E.whot = false;
    else E.tv = true;
    return this.eotsMode();
  }
  /** (W13a) whether the hand is on the EOTS's video (its drag's moves and release are its) */
  get eotsPressed() {
    return !!this.eotsPress;
  }
  /** (W13a) a press in the video: where, whether it is dragging (the line of sight slewed by hand) */
  private eotsPress: { x: number; y: number; dragged: boolean; hdg: number; el: number } | null = null;
  /** (W13b) what the EOTS page last asked of the thermal view (null: never drawn), and whether that view runs (set each frame by main.ts
   *  from the renderer: the page then leaves its video area to it) */
  eotsView: {
    rect: { x: number; y: number; w: number; h: number };
    hdg: number;
    el: number;
    fov: number;
    whot: boolean;
    tv: boolean;
    hmd: boolean;
    at: number;
    /** the jet's place it was drawn from (its line of sight's origin) */
    from: { lat: number; lon: number; alt: number };
  } | null = null;
  eotsVideo = false;
  /** the horizon's terrain all round [rad above the level] (NaN: not sampled yet), the bins' cursor, where it was
   *  sampled from (moved 500 m or 100 m up: sampled again) */
  private ridge = new Float32Array(RIDGE_BINS).fill(Number.NaN);
  private ridgeAt = { i: 0, lat: Number.NaN, lon: 0, alt: 0 };
  /** the IR picture's grain (made once) */
  private grain: OffscreenCanvas | null = null;
  /** each slot's buttons inside its page (the AP's), as last drawn: where, what they do */
  private hits = new Map<number, { r: PcdRect; act: () => string | null; low?: boolean }[]>();
  /** the portal being drawn (its symbols' touch targets go to its hits) */
  private drawSlot = 0;
  /** A place a touch asks an action of (an airfield, an approach's part — PLAN-APPROCHES AP5), `h` its half size [px]. */
  private touchAt(x: number, y: number, h: number, a: PcdAction) {
    this.hits.get(this.drawSlot)?.push({ r: { x: x - h, y: y - h, w: 2 * h, h: 2 * h }, act: () => this.act?.(a) ?? null, low: true });
  }
  /** A track's symbol a touch selects (PLAN-RADAR-AAA RD9). */
  private symHit(x: number, y: number, id: string | undefined) {
    if (!id) return;
    this.hits
      .get(this.drawSlot)
      ?.push({ r: { x: x - 20, y: y - 20, w: 40, h: 40 }, act: () => this.act?.({ kind: "select", id }) ?? null });
  }
  /** the TSD's relief shown (north up, centred at lat, lon, ±half [m]) and the one being built (its rows so far) */
  private relief: { canvas: OffscreenCanvas; lat: number; lon: number; half: number; key: string } | null = null;
  private reliefJob: { im: ImageData; row: number; lat: number; lon: number; half: number; alt: number; key: string } | null = null;
  /** (W13d) the ATK page's own relief (its range is its own), built the same way */
  private atkRelief: { canvas: OffscreenCanvas; lat: number; lon: number; half: number; key: string } | null = null;
  private atkReliefJob: { im: ImageData; row: number; lat: number; lon: number; half: number; alt: number; key: string } | null = null;
  /** (W13d) the ATK page's range [km, or NM; 0: automatic — the aim and the fall point in it], the last automatic one */
  atkRange = 0;
  private atkAuto = 20;
  /** (W13d) the ATK map's layers shown */
  atkShow: Record<AtkLayer, boolean> = Object.fromEntries(ATK_LAYERS.map((k) => [k, true])) as Record<AtkLayer, boolean>;
  /** (W13d) an ATK layer shown or hidden (`on` undefined: turned over); what to say. Its portals drawn at once. */
  atkToggle(layer: AtkLayer, on?: boolean): string {
    this.atkShow[layer] = on ?? !this.atkShow[layer];
    this.redrawPage("ATK");
    return `${layer} ${this.atkShow[layer] ? "ON" : "OFF"}`;
  }
  /** (W13d) the ATK's range a step out (+1) or in (−1), from the automatic one; 0: automatic again */
  atkZoom(s: number): string {
    if (s === 0) this.atkRange = 0;
    else {
      const j = Math.max(0, RANGES.indexOf(this.atkRange || this.atkAuto));
      this.atkRange = RANGES[Math.min(Math.max(j + Math.sign(s), 0), RANGES.length - 1)]!;
    }
    this.redrawPage("ATK");
    return this.atkRange ? `ATK ${this.atkRange}` : "ATK AUTO";
  }
  /** the portals showing a page drawn at once */
  private redrawPage(page: PcdPage) {
    const now = performance.now();
    for (const P of this.portals())
      if (this.pages[P.slot] === page) {
        this.forced.add(P.key);
        this.lastChange = { rect: P.region, at: now };
      }
  }
  /** each side (left, right) shown as two portals or as one */
  halves: ("split" | "full")[] = ["split", "split"];
  /** the slot whose page menu is open (null: none) */
  menu: number | null = null;
  /** the TSD's range [the distance's unit: km, or NM]; its names and labels hidden */
  range = 20;
  declutter = false;
  /** the units shown (each draw's) */
  private u: Units = unitsOf("metric");
  /** the data drawn (read again every PERIOD, or at once after a touch), when */
  private data: PcdData | null = null;
  /** (W13a) the readings it last drew from (TARS's EOTS actions read the ground and the jet's place there) */
  get pcdData() {
    return this.data;
  }
  private dataAt = -Infinity;
  /** when each part was drawn (by its key); the parts to draw at once (a touch) */
  private drawn = new Map<string, number>();
  private forced = new Set<string>();
  /** the last touch on the display (u, v; when [ms]) and the last page changed (its part [px]; when [ms]) — the
   *  shader's ring and sweep (ship.wgsl pcdLight) */
  lastTouch: { u: number; v: number; at: number } | null = null;
  /** the designation cursor on the display (u, v — PLAN-RADAR-AAA constat 29: input/tdc.ts), null: none; its portal
   *  drawn each frame while it is */
  tdc: { u: number; v: number } | null = null;
  private tdcKey: string | null = null;
  lastChange: { rect: PcdRect; at: number } | null = null;
  /** the touch's and the page change's age held [s] (a capture, a test: the ring and the sweep caught mid-way) */
  ageHeld: number | null = null;

  /** What the pilot chose on the display — its pages, its halves, its menu, its ranges and filters, the EOTS's settings, the designation
   *  cursor —: a recording keeps it each frame, a film sets it back (PLAN-RENDU-VIDEO-AAA RV7, studio/rec-session.ts). */
  viewState(): Record<string, unknown> {
    return {
      pages: this.pages,
      halves: this.halves,
      menu: this.menu,
      range: this.range,
      declutter: this.declutter,
      fcrRange: this.fcrRange,
      rwrSearch: this.rwrSearch,
      dasAir: this.dasAir,
      trkFilter: this.trkFilter,
      trkSort: this.trkSort,
      linkRange: this.linkRange,
      linkOwn: this.linkOwn,
      atkRange: this.atkRange,
      atkShow: this.atkShow,
      eots: this.eots,
      tdc: this.tdc,
    };
  }
  setViewState(v: Record<string, unknown>) {
    Object.assign(this, structuredClone(v));
  }
  /** Every part drawn at the next frame, the data read again (a film's frame: its recorded data new). */
  forceAll() {
    for (const R of this.regions()) this.forced.add(R.key);
  }

  /** The portals shown: each side's two, or its one twice as wide. */
  portals(): Portal[] {
    const out: Portal[] = [];
    const y = TOP + GAP;
    for (let h = 0; h < 2; h++) {
      const k0 = 2 * h;
      if (this.halves[h] === "full")
        out.push({
          slot: k0,
          full: true,
          frame: { x: SIDE + GAP + k0 * (PW + GAP), y, w: 2 * PW + GAP, h: PH },
          region: { x: SIDE + GAP / 2 + k0 * (PW + GAP), y: TOP, w: 2 * (PW + GAP), h: PORTAL_END - TOP },
          key: `p${k0}F`,
        });
      else
        for (const k of [k0, k0 + 1])
          out.push({
            slot: k,
            full: false,
            frame: { x: SIDE + GAP + k * (PW + GAP), y, w: PW, h: PH },
            region: { x: SIDE + GAP / 2 + k * (PW + GAP), y: TOP, w: PW + GAP, h: PORTAL_END - TOP },
            key: `p${k}`,
          });
    }
    return out;
  }

  /** The display's parts, each redrawn on its own: the warnings' strip, the portals, the flight's state. */
  private regions(): { key: string; rect: PcdRect; portal?: Portal }[] {
    return [
      { key: "top", rect: TOP_STRIP },
      ...this.portals().map((P) => ({ key: P.key, rect: P.region, portal: P })),
      { key: "bottom", rect: BOTTOM_STRIP },
    ];
  }

  /** A touch at (u, v) on the display (0…1 across, down) — in a portal: its title's arrows (the page before, the
   *  next), its title (the pages' menu, then a page chosen in it), its corner (the side shown as one portal, or two),
   *  its page's keys at its foot. What it did (null: nothing). */
  /** A page shown in a portal (0–3, left to right) — as its menu's touch does; TARS's `pcd` tool (audit TA-17). */
  show(slot: number, page: PcdPage): string {
    const now = performance.now();
    this.pages[slot] = page;
    if (page === "OBC" && obc.status().phase === "off") void obc.boot();
    this.menu = null;
    for (const P of this.portals())
      if (P.slot === slot || (P.full && P.slot === (slot & ~1))) {
        this.forced.add(P.key);
        this.lastChange = { rect: P.region, at: now };
      }
    return page;
  }

  /** A side (0 left, 1 right) shown as one portal or as two — as its corner's touch does. */
  full(side: 0 | 1, on: boolean): string {
    const now = performance.now();
    this.halves[side] = on ? "full" : "split";
    this.menu = null;
    for (const Q of this.portals())
      if (Q.slot >> 1 === side) {
        this.forced.add(Q.key);
        this.lastChange = { rect: Q.region, at: now };
      }
    return on ? `${this.pages[2 * side]} FULL` : "SPLIT";
  }

  touch(u: number, v: number): string | null {
    const x = u * PCD_W,
      y = v * PCD_H;
    const now = performance.now();
    this.lastTouch = { u, v, at: now };
    for (const P of this.portals()) {
      const f = P.frame;
      if (x < f.x || x > f.x + f.w || y < f.y || y > f.y + f.h) continue;
      const k = P.slot;
      const redraw = (changed: boolean) => {
        this.forced.add(P.key);
        if (changed) this.lastChange = { rect: P.region, at: now };
      };
      if (y < f.y + HEAD) {
        if (x < f.x + 112) {
          // (the arrows: the page before, the next)
          const i = PCD_PAGES.indexOf(this.pages[k]!);
          this.pages[k] = PCD_PAGES[(i + (x < f.x + 56 ? -1 : 1) + PCD_PAGES.length) % PCD_PAGES.length]!;
          if (this.pages[k] === "OBC" && obc.status().phase === "off") void obc.boot();
          this.menu = null;
          redraw(true);
          return this.pages[k]!;
        }
        if (x > f.x + f.w - 64) {
          // (the corner: this side as one portal, or two — the parts it covers drawn at once)
          const h = k >> 1;
          this.halves[h] = this.halves[h] === "full" ? "split" : "full";
          this.menu = null;
          for (const Q of this.portals())
            if (Q.slot >> 1 === h) {
              this.forced.add(Q.key);
              this.lastChange = { rect: Q.region, at: now };
            }
          return this.halves[h] === "full" ? `${this.pages[2 * h]} FULL` : "SPLIT";
        }
        this.menu = this.menu === k ? null : k;
        redraw(false);
        return this.menu === k ? "MENU" : null;
      }
      if (this.menu === k) {
        const hit = this.menuItems(this.content(P)).find((m) => x >= m.r.x && x <= m.r.x + m.r.w && y >= m.r.y && y <= m.r.y + m.r.h);
        this.menu = null;
        if (hit) {
          this.pages[k] = hit.page;
          if (hit.page === "OBC" && obc.status().phase === "off") void obc.boot();
        }
        redraw(!!hit);
        return hit ? hit.page : null;
      }
      // (a track's or a key's spot before an airfield's or an approach's — `low`, PLAN-APPROCHES AP5)
      const inside = (b: { r: PcdRect }) => x >= b.r.x && x <= b.r.x + b.r.w && y >= b.r.y && y <= b.r.y + b.r.h;
      const list = this.hits.get(k) ?? [];
      const hit = list.find((b) => !b.low && inside(b)) ?? list.find((b) => b.low && inside(b));
      if (hit) {
        const said = hit.act();
        redraw(false);
        return said;
      }
      const keys = this.keys(this.pages[k]!);
      if (keys.length && y > f.y + f.h - FOOT) {
        const key = keys[Math.min(Math.floor(((x - f.x) / f.w) * keys.length), keys.length - 1)]!;
        const said = key.act?.() ?? null;
        if (said !== null) redraw(false);
        return said;
      }
      return null;
    }
    return null;
  }

  /** The page shown at (u, v) on the display and its body's place there (u, v from its corners — the TDC's room). */
  pageRect(u: number, v: number): { page: PcdPage; rect: { u0: number; v0: number; u1: number; v1: number } } | null {
    const x = u * PCD_W,
      y = v * PCD_H;
    for (const P of this.portals()) {
      const f = P.frame;
      if (x < f.x || x > f.x + f.w || y < f.y || y > f.y + f.h || this.menu === P.slot) continue;
      return {
        page: this.pages[P.slot]!,
        rect: { u0: f.x / PCD_W, v0: (f.y + HEAD) / PCD_H, u1: (f.x + f.w) / PCD_W, v1: (f.y + f.h - FOOT) / PCD_H },
      };
    }
    return null;
  }

  /** (W14h) the pilot's gaze, set each frame by main.ts (true heading, elevation [rad]) */
  gazeDir: { hdg: number; el: number } | null = null;
  /** (W14g) the portal picked without a mouse (its slot; null: none) — F16 in turn, framed; the TDC stands on it */
  focus: number | null = null;
  /** (W14g) The next portal picked (after the last: none). What to say. */
  focusNext(): string {
    const P = this.portals();
    const i = this.focus === null ? -1 : P.findIndex((q) => q.slot === this.focus);
    const now = performance.now();
    for (const q of P) this.forced.add(q.key);
    const nx = P[i + 1];
    this.focus = nx ? nx.slot : null;
    if (nx) this.lastChange = { rect: nx.region, at: now };
    return nx ? `PORTAL ${P.indexOf(nx) + 1} · ${this.pages[nx.slot]}` : "PORTAL OFF";
  }
  /** (W14g) The picked portal's page stepped (+1 the next, −1 the one before) — the first portal if none is picked. What to say. */
  focusPage(dir: number): string {
    const P = this.portals();
    const q = P.find((x) => x.slot === this.focus) ?? P[0]!;
    const i = PCD_PAGES.indexOf(this.pages[q.slot]!);
    return this.show(q.slot, PCD_PAGES[(i + dir + PCD_PAGES.length) % PCD_PAGES.length]!);
  }
  /** (W14g) The picked portal's page and its body on the display (u, v from its corners) — the TDC's room; null: none picked. */
  focusRect(): { page: PcdPage; rect: { u0: number; v0: number; u1: number; v1: number } } | null {
    const q = this.portals().find((x) => x.slot === this.focus);
    if (!q) return null;
    const f = q.frame;
    return {
      page: this.pages[q.slot]!,
      rect: { u0: f.x / PCD_W, v0: (f.y + HEAD) / PCD_H, u1: (f.x + f.w) / PCD_W, v1: (f.y + f.h - FOOT) / PCD_H },
    };
  }

  /** The page shown at (u, v) on the display (its body, under its title; null: none) — the tests' and the wheel's. */
  pageAt(u: number, v: number): PcdPage | null {
    const x = u * PCD_W,
      y = v * PCD_H;
    for (const P of this.portals()) {
      const f = P.frame;
      if (x >= f.x && x <= f.x + f.w && y >= f.y + HEAD && y <= f.y + f.h - FOOT) return this.pages[P.slot]!;
    }
    return null;
  }

  /** The wheel at (u, v) on the display (PLAN-RADAR-AAA P11): over a TSD or an FCR, its range a step out (dir > 0)
   *  or in; what it did (null: no range there — the wheel left to the rest). */
  wheel(u: number, v: number, dir: number): string | null {
    const x = u * PCD_W,
      y = v * PCD_H;
    for (const P of this.portals()) {
      const f = P.frame;
      if (x < f.x || x > f.x + f.w || y < f.y || y > f.y + f.h) continue;
      const page = this.pages[P.slot]!;
      const s = Math.sign(dir);
      let said: string | null = null;
      if (page === "TSD") {
        const j = Math.max(0, RANGES.indexOf(this.range));
        this.range = RANGES[Math.min(Math.max(j + s, 0), RANGES.length - 1)]!;
        said = `RNG ${this.range}`;
      } else if (page === "EOTS") {
        // (a notch up: closer — as the TSD's range shrinks; 0 only asks whether the wheel is over a page that takes it)
        said = s === 0 ? "EOTS" : this.eotsZoom(-s);
      } else if (page === "ATK") {
        said = s === 0 ? "ATK" : this.atkZoom(s);
      } else if (page === "LINK") {
        const j = Math.max(0, RANGES.indexOf(this.linkRange));
        this.linkRange = RANGES[Math.min(Math.max(j + s, 0), RANGES.length - 1)]!;
        said = `LINK ${this.linkRange}`;
      } else if (page === "FCR") {
        const j = Math.max(0, FCR_RANGES.indexOf(this.fcrRange));
        this.fcrRange = FCR_RANGES[Math.min(Math.max(j + s, 0), FCR_RANGES.length - 1)]!;
        said = `FCR ${this.fcrRange}`;
      }
      if (said) {
        this.forced.add(P.key);
        this.lastChange = { rect: P.region, at: performance.now() };
      }
      return said;
    }
    return null;
  }

  /** (W13d) A page's keys (their labels as drawn, whether they do anything, lit) — TARS's, the crew's. */
  keyList(page: PcdPage): { label: string; on: boolean; active: boolean }[] {
    return this.keys(page).map((K) => ({ label: K.label, on: !!K.on, active: !!K.act }));
  }

  /** (W13d) A page's key pressed by its label (TARS, the crew — the same act as a touch on it): what it did. Its portals drawn at once. */
  press(page: PcdPage, label: string): string | null {
    const keys = this.keys(page);
    const norm = (t: string) => t.toUpperCase().replace(/[−-]/g, "-").replace(/\s+/g, " ").trim();
    const want = norm(label);
    // (the ATK map's layers: by their names too)
    const ly = page === "ATK" ? ATK_LAYERS.find((k) => k === want) : undefined;
    if (ly) return this.atkToggle(ly);
    const K = keys.find((k) => norm(k.label) === want) ?? keys.find((k) => k.act && norm(k.label).startsWith(want));
    if (!K?.act)
      throw new Error(
        `no key "${label}" on ${page} — its keys: ${
          keys
            .filter((k) => k.act)
            .map((k) => k.label)
            .join(", ") || "none"
        }`,
      );
    const said = K.act();
    const now = performance.now();
    for (const P of this.portals())
      if (this.pages[P.slot] === page) {
        this.forced.add(P.key);
        this.lastChange = { rect: P.region, at: now };
      }
    return said;
  }

  /** (W13d) What a page shows, as data (TARS, the crew: « what does the RWR say? ») — SI units named, bearings true [°]; from the readings
   *  last drawn (null: none yet — the cockpit never seen). */
  read(page: PcdPage): unknown {
    const d = this.data;
    if (!d) return null;
    const deg = (rad: number) => Math.round((((rad / D) % 360) + 360) % 360) % 360;
    const km = (m: number) => Math.round(m / 100) / 10;
    const rel = (x: number, y: number) => ({ bearingDeg: deg(d.heading + Math.atan2(x, y)), rangeKm: km(Math.hypot(x, y)) });
    switch (page) {
      case "RWR": {
        const E = d.rwr;
        if (!E) return { state: "no fight", emitters: [] };
        return {
          state: E[0]?.mode === "launch" ? "LAUNCH" : E[0]?.mode === "track" ? "LOCK" : E.length ? "SEARCH" : "CLEAR",
          emitters: E.map((e) => ({
            symbol: e.sym,
            name: e.name,
            kind: e.cls,
            mode: e.mode,
            ...rel(e.x, e.y),
            insideItsReach: e.range < e.lethal,
          })),
        };
      }
      case "DAS": {
        const at = (d.msls ?? []).filter((m) => m.atUs && !m.end);
        return {
          missilesAtUs: at.map((m) => {
            const az = Math.atan2(m.x, m.y);
            return {
              clock: ((Math.round(((az / (2 * Math.PI)) * 12 + 12) % 12) + 11) % 12) + 1,
              ...rel(m.x, m.y),
              ttiS: m.tti === null ? null : Math.ceil(m.tti),
              decoyed: m.decoyed,
              defend: defenseCue(d.heading + az, m.seeker ?? "radar", d.heading).text,
              seeker: m.seeker ?? "radar",
            };
          }),
          missilesInFlight: (d.msls ?? []).filter((m) => !m.end).length,
          aircraftHeld: (d.das ?? []).length,
          flares: (d.decoys ?? []).filter((q) => q.kind === "flare").length,
        };
      }
      case "ATK": {
        const A = d.attack?.() ?? null;
        if (!A) return { state: "no fight" };
        return {
          weapon: A.weapon,
          left: A.weapon === "jsm" ? A.stores.jsm : A.stores.jdam,
          armed: A.live,
          aim: A.aim
            ? { source: A.aim.src, name: A.aim.name, ...rel(A.aim.x, A.aim.y), offNoseDeg: Math.round(Math.atan2(A.aim.x, A.aim.y) / D) }
            : null,
          inRange: !!A.sol?.inReach,
          timeOfFallS: A.sol ? Math.round(A.sol.tof) : null,
          missM: A.sol ? Math.round(A.sol.miss) : null,
          reachKm: A.reach
            ? { min: A.reach.rMin === null ? null : km(A.reach.rMin), max: A.reach.rMax === null ? null : km(A.reach.rMax) }
            : null,
          fallPoint: A.fall ? rel(A.fall.x, A.fall.y) : null,
          bombsFalling: A.bombs.map((b) => ({ ttiS: Math.ceil(b.tti) })),
          groundUnits: A.targets.filter((t) => t.alive).map((t) => ({ name: t.name, kind: t.kind, locked: t.locked, ...rel(t.x, t.y) })),
          craters: A.craters.length,
          layers: { ...this.atkShow },
          rangeUnits: this.atkRange || this.atkAuto,
          rangeAuto: !this.atkRange,
        };
      }
      case "LINK":
        return {
          tracks: (d.link ?? []).map((T) => ({
            id: T.id,
            name: T.name,
            type: T.type,
            iff: T.iff,
            source: T.own ? "own report" : T.fused ? "datalink + our radar" : "datalink",
            bearingDeg: deg(Math.atan2(T.e, T.n)),
            rangeKm: km(Math.hypot(T.e, T.n)),
            altM: Math.round(d.alt + T.dz),
            headingDeg: T.hdg === null ? null : deg(T.hdg),
            groundSpeedMs: Math.round(T.gs),
          })),
        };
      case "TSD":
      case "FCR":
        return {
          radar: d.fcr ? { mode: d.fcr.mode, lock: d.fcr.lock?.name ?? null } : null,
          rangeUnits: page === "TSD" ? this.range : this.fcrRange,
          tracks: (d.tracks ?? []).slice(0, 40).map((T) => ({
            id: T.id,
            name: T.name,
            iff: T.iff,
            air: T.air,
            locked: T.locked,
            selected: !!T.selected,
            source: T.datalink ? "datalink" : "radar",
            bearingDeg: deg(Math.atan2(T.e, T.n)),
            rangeKm: km(Math.hypot(T.e, T.n)),
          })),
        };
      case "TEAM":
        return {
          members: (d.team ?? []).map((m) => ({
            id: m.id,
            name: m.name,
            kind: m.kind === "net" ? "player" : "AI",
            type: m.type,
            alive: m.alive,
            doing: m.mode,
            target: m.target ? { id: m.target.id, name: m.target.name, kind: m.target.kind } : null,
          })),
          selected: (d.tracks ?? []).find((T) => T.selected)?.name ?? null,
          taskedToUs: d.tasked ?? null,
        };
      case "TRK":
        return {
          tracks: (d.fused ?? []).map((T) => ({
            id: T.id,
            name: T.name,
            type: T.type,
            iff: T.iff,
            sources: sourcesOf(T.sensors),
            state: T.state,
            ageS: T.age === null ? null : Math.round(T.age),
            quality: trackQuality(T.sensors, T.state, T.age),
            ...rel(
              T.r[0] * Math.cos(d.heading) - T.r[1] * Math.sin(d.heading),
              T.r[0] * Math.sin(d.heading) + T.r[1] * Math.cos(d.heading),
            ),
          })),
        };
      case "SYS":
        return d.sys ?? { state: "nominal" };
      case "SMS":
        return d.arms ?? { state: "no fight" };
      case "EOTS":
        return { ...this.eots, mode: this.eotsMode() };
      case "ICAWS":
        return { alerts: d.alerts, damagePct: d.damage === undefined ? null : Math.round(d.damage * 100) };
      case "MSN":
        return d.msn ?? { state: "no mission" };
      case "FUEL":
        return { fuelKg: Math.round(d.fuel), fullKg: d.fuelFull, bingoKg: d.bingo };
      case "AP":
        return { ap: d.ap, mode: d.apMode ?? null, route: d.route ? { active: d.route.active, lnav: d.route.l, vnav: d.route.v } : null };
      default:
        return { page, shown: this.pages.includes(page) };
    }
  }

  /** A page's keys at its portal's foot. */
  private keys(page: PcdPage): PcdKey[] {
    const step = (s: number) => () => {
      const j = Math.max(0, RANGES.indexOf(this.range));
      this.range = RANGES[Math.min(Math.max(j + s, 0), RANGES.length - 1)]!;
      return `RNG ${this.range}`;
    };
    switch (page) {
      case "TSD":
        return [
          { label: "RNG −", act: step(-1) },
          { label: `${this.range} ${this.u.distName}` },
          { label: "RNG +", act: step(1) },
          {
            label: "DCLT",
            on: this.declutter,
            act: () => ((this.declutter = !this.declutter), this.declutter ? "DCLT ON" : "DCLT OFF"),
          },
        ];
      case "FCR": {
        const mode = this.data?.fcr?.mode;
        const fstep = (s: number) => () => {
          const j = Math.max(0, FCR_RANGES.indexOf(this.fcrRange));
          this.fcrRange = FCR_RANGES[Math.min(Math.max(j + s, 0), FCR_RANGES.length - 1)]!;
          return `FCR ${this.fcrRange}`;
        };
        return [
          ...(["RWS", "TWS", "STT"] as const).map((m) => ({
            label: m,
            on: mode === m,
            act: () => this.act?.({ kind: "radar", mode: m }) ?? null,
          })),
          { label: "LOCK", act: () => this.act?.({ kind: "lock" }) ?? null },
          { label: "RNG −", act: fstep(-1) },
          { label: "RNG +", act: fstep(1) },
        ];
      }
      case "EOTS": {
        const E = this.eots;
        return [
          {
            label: E.fov === "W" ? "WFOV" : "NFOV",
            on: E.fov === "N",
            act: () => {
              E.fov = E.fov === "W" ? "N" : "W";
              E.zoom = EOTS_FOV[E.fov];
              return E.fov === "W" ? "WFOV" : "NFOV";
            },
          },
          { label: "ZOOM −", act: () => this.eotsZoom(-1) },
          { label: "ZOOM +", act: () => this.eotsZoom(1) },
          { label: this.eotsMode(), act: () => this.eotsCycle() },
          { label: "HMD", on: E.hmd, act: () => ((E.hmd = !E.hmd), E.hmd ? "HMD ON" : "HMD OFF") },
          // (W14h — the line of sight on the gaze, our own craft seen through)
          {
            label: "GAZE",
            on: E.gaze,
            act: () => {
              E.gaze = !E.gaze;
              if (E.gaze) Object.assign(E, { point: null, slew: null });
              return E.gaze ? "GAZE ON" : "GAZE OFF";
            },
          },
          // (W14f — the EOTS on the last SPI a team-mate shared)
          {
            label: "SPI",
            on: (this.data?.spis ?? []).some((x) => !x.own),
            act: (this.data?.spis ?? []).some((x) => !x.own) ? () => this.act?.({ kind: "spiSlave" }) ?? null : undefined,
          },
          {
            label: E.point ? "PT TRK" : E.slave ? "SLAVE" : "BORE",
            on: !!E.point || E.slave,
            // (point track, slaved to the lock, the boresight: in turn — a point dropped back to the lock)
            act: () => {
              if (E.point) {
                E.point = null;
                E.slave = true;
                // (the JDAM's aim let go with it — W13d: it stayed on the old point)
                this.act?.({ kind: "eotsClear" });
              } else E.slave = !E.slave;
              return E.slave ? "SLAVE" : "BORE";
            },
          },
        ];
      }
      case "ATK": {
        const A = this.data?.arms;
        const E = this.eots;
        return [
          ...(["jdam", "jsm"] as const).map((w) => ({
            label: STORE_NAME[w],
            on: A?.sel === w,
            act: () => this.act?.({ kind: "weapon", w }) ?? null,
          })),
          { label: "LOCK", act: () => this.act?.({ kind: "lock" }) ?? null },
          { label: "RNG −", act: () => this.atkZoom(-1) },
          { label: "RNG +", act: () => this.atkZoom(1) },
          { label: "AUTO", on: !this.atkRange, act: () => this.atkZoom(0) },
          {
            label: "PT CLR",
            on: !!E.point,
            act: E.point
              ? () => {
                  E.point = null;
                  E.slave = true;
                  this.act?.({ kind: "eotsClear" });
                  return "PT CLR";
                }
              : undefined,
          },
        ];
      }
      case "TRK": {
        const order = ["ALL", "HOSTILE", "AIR", "SURFACE"] as const;
        return [
          ...order.map((f) => ({
            label: f,
            on: this.trkFilter === f,
            act: () => ((this.trkFilter = f), `TRK ${f}`),
          })),
          {
            label: this.trkSort,
            act: () => ((this.trkSort = this.trkSort === "THREAT" ? "RANGE" : "THREAT"), `TRK ${this.trkSort}`),
          },
          { label: "LOCK", act: () => this.act?.({ kind: "lock" }) ?? null },
        ];
      }
      case "SYS":
        return [
          {
            label: "EXT",
            on: !!this.data?.sys?.fire,
            act: this.data?.sys && this.data.sys.bottles > 0 ? () => this.act?.({ kind: "extinguish" }) ?? null : undefined,
          },
        ];
      case "TEAM":
        return [
          { label: "AUTO", act: () => this.act?.({ kind: "assignAuto" }) ?? null },
          { label: "CLR ALL", act: () => this.act?.({ kind: "assignClear" }) ?? null },
          { label: "TOT", on: this.data?.tot != null, act: () => this.act?.({ kind: "tot" }) ?? null },
          { label: "TOT CLR", act: this.data?.tot != null ? () => this.act?.({ kind: "tot", clear: true }) ?? null : undefined },
          { label: "SPI SHR", on: (this.data?.spis ?? []).some((x) => x.own), act: () => this.act?.({ kind: "spi" }) ?? null },
          { label: "LOCK", act: () => this.act?.({ kind: "lock" }) ?? null },
        ];
      case "RWR":
        return [
          { label: "SRCH", on: this.rwrSearch, act: () => ((this.rwrSearch = !this.rwrSearch), this.rwrSearch ? "SRCH ON" : "SRCH OFF") },
          { label: "CM", act: () => this.act?.({ kind: "cm" }) ?? null },
        ];
      case "DAS":
        return [
          { label: "AIR", on: this.dasAir, act: () => ((this.dasAir = !this.dasAir), this.dasAir ? "AIR ON" : "AIR OFF") },
          { label: "CM", act: () => this.act?.({ kind: "cm" }) ?? null },
        ];
      case "LINK": {
        const lstep = (s: number) => () => {
          const j = Math.max(0, RANGES.indexOf(this.linkRange));
          this.linkRange = RANGES[Math.min(Math.max(j + s, 0), RANGES.length - 1)]!;
          return `LINK ${this.linkRange}`;
        };
        return [
          { label: "RNG −", act: lstep(-1) },
          { label: `${this.linkRange} ${this.u.distName}` },
          { label: "RNG +", act: lstep(1) },
          { label: "OWN", on: this.linkOwn, act: () => ((this.linkOwn = !this.linkOwn), this.linkOwn ? "OWN ON" : "OWN OFF") },
        ];
      }
      case "SMS": {
        const A = this.data?.arms;
        return [
          ...(["aim120", "aim9x", "jdam", "jsm"] as const).map((w) => ({
            label: STORE_NAME[w],
            on: A?.sel === w,
            act: () => this.act?.({ kind: "weapon", w }) ?? null,
          })),
          { label: "CM", act: () => this.act?.({ kind: "cm" }) ?? null },
        ];
      }
      case "OBC": {
        const st = obc.status();
        return [
          {
            label: st.phase === "off" ? "BOOT" : st.phase === "suspended" ? "RESUME" : "DIAG",
            on: st.phase === "ready",
            act: () => {
              const cur = obc.status();
              if (cur.phase === "off") void obc.boot();
              else if (cur.phase === "suspended" || cur.hasSnapshot) void obc.resume();
              else void obc.runScript("diag", "pilot");
              return "OBC DIAG";
            },
          },
          {
            label: "ORB",
            act: () => {
              void obc.runScript("orbit", "pilot");
              return "OBC ORBIT";
            },
          },
          {
            label: "ILS",
            act: () => {
              void obc.runScript("ils", "pilot");
              return "OBC ILS";
            },
          },
          {
            label: "FB0",
            on: st.fbActive,
            act: () => {
              void obc.runScript("fb-demo", "pilot");
              return "OBC FB0";
            },
          },
          {
            label: "HUD",
            on: st.consoleOpen,
            act: () => {
              obc.toggleConsole();
              return "OBC HUD";
            },
          },
        ];
      }
      default:
        return [];
    }
  }

  /** A portal's page area: under its title, over its keys; a narrow page centred in a wide portal. */
  private content(P: Portal): PcdRect {
    const f = P.frame;
    const page = this.pages[P.slot]!;
    const foot = this.keys(page).length && this.menu !== P.slot ? FOOT : 0;
    const w = P.full && !WIDE.has(page) && this.menu !== P.slot ? PW : f.w;
    return { x: f.x + (f.w - w) / 2, y: f.y + HEAD, w, h: f.h - HEAD - foot };
  }

  /** The pages' menu: a button a page, four across. */
  private menuItems(r: PcdRect) {
    const cols = 4,
      bw = (r.w - 40) / cols,
      bh = 64;
    return PCD_PAGES.map((page, i) => ({
      page,
      r: { x: r.x + 20 + (i % cols) * bw + 6, y: r.y + 30 + Math.floor(i / cols) * (bh + 18), w: bw - 12, h: bh },
    }));
  }

  /** A frame: the data read when due (every PERIOD, or at once after a touch), the part waiting longest drawn when
   *  due (two when the frames are slow; at its first look the display fills in six frames), a touched portal at once.
   *  The parts drawn (to upload). */
  frame(now: number, read: () => PcdData | null): PcdRect[] {
    if (!this.data || this.forced.size || now - this.dataAt >= PERIOD) {
      const d = read();
      if (!d) return [];
      this.data = d;
      this.dataAt = now;
    }
    const d = this.data;
    this.u = unitsOf(d.units);
    const shown = (pg: PcdPage) => this.portals().some((P) => this.pages[P.slot] === pg && this.menu !== P.slot);
    if (d.ground && shown("TSD")) this.reliefStep(d, d.ground);
    if (d.ground && shown("ATK")) this.reliefStep(d, d.ground, "atk");
    if (d.ground && shown("EOTS")) this.ridgeStep(d, d.ground);
    const regions = this.regions();
    // (the designation cursor: its portal drawn each frame — and the one it left, once)
    const tk = this.tdc ? (this.portals().find((P) => this.inFrame(P, this.tdc!.u, this.tdc!.v))?.key ?? null) : null;
    if (this.tdcKey && this.tdcKey !== tk) this.forced.add(this.tdcKey);
    if (tk) this.forced.add(tk);
    this.tdcKey = tk;
    const when = (key: string) => this.drawn.get(key) ?? -Infinity;
    let out = regions.filter((R) => this.forced.has(R.key));
    this.forced.clear();
    if (!out.length) {
      // (how late each part is, against its pace: the latest first)
      const late = (R: (typeof regions)[number]) => (now - when(R.key)) / this.period(R.key, R.portal);
      const order = [...regions].sort((a, b) => late(b) - late(a));
      out = [];
      for (const R of order.slice(0, 2)) if (late(R) >= 1 && !(out.length && (!Number.isFinite(when(R.key)) || late(R) < 2))) out.push(R);
    }
    for (const R of out) {
      this.region(R.rect, d, R.key, R.portal);
      this.drawn.set(R.key, now);
    }
    return out.map((R) => R.rect);
  }

  /** Draws the whole display at once (the tests, a capture). */
  draw(d: PcdData, now: number) {
    this.u = unitsOf(d.units);
    this.data = d;
    for (const R of this.regions()) {
      this.region(R.rect, d, R.key, R.portal);
      this.drawn.set(R.key, now);
    }
  }

  /** Readies the fonts and the canvas (the F-35 chosen, before its cockpit is seen: no stall at the first drawing):
   *  the glyphs at every size and weight, the black under the parts. */
  warm() {
    const g = this.g;
    // (a size a task — 24 at once held an image ~47 ms at a craft change, PLAN-J7 J7-7 —; the canvas cleared after the last)
    const sizes = ["500", "700"].flatMap((w) => [16, 18, 20, 22, 24, 26, 28, 30, 34, 40, 48, 56].map((size) => `${w} ${size}px ${FONT}`));
    const step = (k: number) => {
      if (k < sizes.length) {
        g.font = sizes[k]!;
        g.fillStyle = C.white;
        g.fillText("0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ ◀▶°·%:/+−.,", 0, 40);
        setTimeout(() => step(k + 1), 0);
        return;
      }
      g.fillStyle = C.bg;
      g.fillRect(0, 0, PCD_W, PCD_H);
    };
    step(0);
  }

  /** The look the shader needs (ship.wgsl pcdLight): the brightness — its knob's (DAY, NIGHT, NVG) or, automatic,
   *  the Sun's (dimmed from +5° down to civil twilight's −6°, as a pilot would) —, the style, the touch and the page
   *  change, their ages [s] (null: none lately), the change's part on the display (u0, v0, u1, v1). */
  look(now: number, knob: "auto" | "day" | "night" | "nvg", cinematic: boolean) {
    const T = this.lastTouch,
      C = this.lastChange;
    const sun = this.data?.sunAlt ?? 90;
    const day = Math.min(Math.max((sun + 6) / 11, 0), 1);
    const level = { day: 1, night: PCD_NIGHT, nvg: 0.2, auto: PCD_NIGHT + (1 - PCD_NIGHT) * day * day * (3 - 2 * day) }[knob];
    return {
      level,
      style: cinematic ? 1 : 0,
      touch: T && (now - T.at < 1000 || this.ageHeld !== null) ? { u: T.u, v: T.v, age: this.ageHeld ?? (now - T.at) / 1000 } : null,
      change:
        C && (now - C.at < 1000 || this.ageHeld !== null)
          ? {
              rect: [C.rect.x / PCD_W, C.rect.y / PCD_H, (C.rect.x + C.rect.w) / PCD_W, (C.rect.y + C.rect.h) / PCD_H] as [
                number,
                number,
                number,
                number,
              ],
              age: this.ageHeld ?? (now - C.at) / 1000,
            }
          : null,
    };
  }

  /**
   * The TSD's relief (north up, ±2 ranges about where it was asked): the sea dark blue, the land dim by its height —
   * dark amber within 300 m under us, dark red above us —, dark enough for the symbols over it. Asked again when we
   * have moved an eighth of its half-width, the range or our altitude changed; built a few rows a frame within
   * RELIEF_BUDGET, the old one shown meanwhile.
   */
  private reliefStep(d: PcdData, ground: (lat: number, lon: number) => number, which: "tsd" | "atk" = "tsd") {
    const atk = which === "atk";
    if (atk)
      [this.relief, this.atkRelief, this.reliefJob, this.atkReliefJob] = [this.atkRelief, this.relief, this.atkReliefJob, this.reliefJob];
    try {
      this.reliefBuild(d, ground, (atk ? 1.7 * (this.atkRange || this.atkAuto) : 2 * this.range) * this.u.distM);
    } finally {
      if (atk)
        [this.relief, this.atkRelief, this.reliefJob, this.atkReliefJob] = [this.atkRelief, this.relief, this.atkReliefJob, this.reliefJob];
    }
  }

  private reliefBuild(d: PcdData, ground: (lat: number, lon: number) => number, half: number) {
    const step = half / 8;
    const kLat = Math.round((d.lat * D * EARTH_R) / step) * step;
    const kLon = Math.round((d.lon * D * EARTH_R * Math.cos(d.lat * D)) / step) * step;
    const key = `${half}|${kLat}|${kLon}|${Math.round(d.alt / 150)}`;
    if (this.relief?.key === key && !this.reliefJob) return;
    if (this.reliefJob?.key !== key) {
      const lat = kLat / (D * EARTH_R);
      this.reliefJob = {
        im: new ImageData(RELIEF_N, RELIEF_N),
        row: 0,
        lat,
        lon: kLon / (D * EARTH_R * Math.cos(lat * D)),
        half,
        alt: d.alt,
        key,
      };
    }
    const J = this.reliefJob;
    const t0 = performance.now();
    const cl = Math.cos(J.lat * D);
    while (J.row < RELIEF_N && performance.now() - t0 < RELIEF_BUDGET) {
      const j = J.row++;
      const n = J.half - ((j + 0.5) / RELIEF_N) * 2 * J.half;
      for (let i = 0; i < RELIEF_N; i++) {
        const e = ((i + 0.5) / RELIEF_N) * 2 * J.half - J.half;
        const h = ground(J.lat + n / (D * EARTH_R), J.lon + e / (D * EARTH_R * cl));
        const dz = h - J.alt;
        let c: [number, number, number];
        if (h <= 0.5) c = [4, 15, 32];
        else if (dz > 0) c = [56, 15, 12];
        else if (dz > -300) c = [50, 34, 10];
        else {
          const k = Math.min(1, h / 3000);
          c = [11 + 24 * k, 21 + 12 * k, 15 + 7 * k];
        }
        const o = (j * RELIEF_N + i) * 4;
        J.im.data[o] = c[0];
        J.im.data[o + 1] = c[1];
        J.im.data[o + 2] = c[2];
        J.im.data[o + 3] = 255;
      }
    }
    if (J.row < RELIEF_N) return;
    const canvas = this.relief?.canvas ?? new OffscreenCanvas(RELIEF_N, RELIEF_N);
    canvas.getContext("2d")!.putImageData(J.im, 0, 0);
    this.relief = { canvas, lat: J.lat, lon: J.lon, half: J.half, key: J.key };
    this.reliefJob = null;
  }

  /** The horizon's terrain, a few bearings a frame within RELIEF_BUDGET — in turn one of the EOTS's view, one of the
   *  whole round —, from where we were last moved 500 m or 100 m up (the old horizon kept meanwhile: it moves little). */
  private ridgeStep(d: PcdData, ground: (lat: number, lon: number) => number) {
    const A = this.ridgeAt;
    const cl = Math.cos(d.lat * D);
    const moved = Math.hypot((d.lat - A.lat) * D * EARTH_R, (d.lon - A.lon) * D * EARTH_R * cl);
    if (!(moved < 500) || Math.abs(d.alt - A.alt) > 100) Object.assign(A, { lat: d.lat, lon: d.lon, alt: d.alt });
    const bin = (2 * Math.PI) / RIDGE_BINS;
    const half = (this.eots.zoom / 2 + 2) * D;
    const v0 = Math.round((d.heading + this.eotsLos(d).az - half) / bin),
      vn = Math.max(1, Math.round((2 * half) / bin));
    const t0 = performance.now();
    for (let k = 0; performance.now() - t0 < RELIEF_BUDGET; k++) {
      const i = (((k % 2 === 0 ? v0 + (A.i % vn) : A.i * 7) % RIDGE_BINS) + RIDGE_BINS) % RIDGE_BINS;
      if (k % 2) A.i++;
      const se = Math.sin(i * bin),
        cn = Math.cos(i * bin);
      // (beyond the samples the ground goes on to the horizon: the sea's, at its dip, at least)
      let best = -Math.acos(EARTH_R / (EARTH_R + Math.max(A.alt, 1)));
      for (const r of RIDGE_D) {
        const h = ground(A.lat + (r * cn) / (D * EARTH_R), A.lon + (r * se) / (D * EARTH_R * cl));
        best = Math.max(best, Math.atan2(h - A.alt - (r * r) / (2 * EARTH_R), r));
      }
      this.ridge[i] = best;
    }
  }

  /** (W13a) its field zoomed in (+1) or out (−1) by a quarter, 0.5° … 30°: what to say */
  eotsZoom(s: number): string {
    const E = this.eots;
    E.zoom = Math.min(30, Math.max(0.5, E.zoom * (s > 0 ? 1 / 1.25 : 1.25)));
    E.fov = E.zoom <= 12 ? "N" : "W";
    return `ZOOM ${E.zoom.toFixed(E.zoom < 2 ? 1 : 0)}°`;
  }

  /** (W13a) the ground where a line of sight from the jet meets it (true heading, elevation [rad]) — marched out to 60 km over the relief
   *  sampled (its curve with the distance) —, or null (the sky) */
  eotsGround(d: PcdData, hdg: number, el: number): { lat: number; lon: number; h: number } | null {
    const G = d.ground;
    if (!G || el >= 0.002) return null;
    let prev = 0;
    for (let r = 100; r <= 60_000; r *= 1.06) {
      const lat = d.lat + (r * Math.cos(hdg)) / (D * EARTH_R),
        lon = d.lon + (r * Math.sin(hdg)) / (D * EARTH_R * Math.cos(d.lat * D));
      const z = d.alt + r * Math.tan(el) - (r * r) / (2 * EARTH_R);
      const h = Math.max(G(lat, lon), 0);
      if (z <= h) {
        // (between the last step and this one: the crossing's place, halved twice)
        let a = prev,
          b = r;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          const la = d.lat + (m * Math.cos(hdg)) / (D * EARTH_R),
            lo = d.lon + (m * Math.sin(hdg)) / (D * EARTH_R * Math.cos(d.lat * D));
          if (d.alt + m * Math.tan(el) - (m * m) / (2 * EARTH_R) <= Math.max(G(la, lo), 0)) b = m;
          else a = m;
        }
        const la = d.lat + (b * Math.cos(hdg)) / (D * EARTH_R),
          lo = d.lon + (b * Math.sin(hdg)) / (D * EARTH_R * Math.cos(d.lat * D));
        return { lat: la, lon: lo, h: Math.max(G(la, lo), 0) };
      }
      prev = r;
    }
    return null;
  }

  /**
   * (W13a) The hand on the EOTS's video (the display's u, v): pressed, dragged — the line of sight slewed, at the field's scale —, released —
   * not dragged: the ground under the point touched tracked (point track); dragged: the ground at the new centre. What to say (null: not
   * the video).
   */
  eotsPointer(phase: "down" | "move" | "up", u: number, v: number): string | null {
    const V = this.eotsView;
    const d = this.data;
    if (!V || !d) return null;
    const x = u * PCD_W,
      y = v * PCD_H;
    const r = V.rect;
    const E = this.eots;
    const k = r.w / (E.zoom * D);
    if (phase === "down") {
      if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) return null;
      this.eotsPress = { x, y, dragged: false, hdg: V.hdg, el: V.el };
      return "";
    }
    const P = this.eotsPress;
    if (!P) return null;
    if (phase === "move") {
      if (Math.hypot(x - P.x, y - P.y) > 6) P.dragged = true;
      if (P.dragged) E.slew = { hdg: P.hdg - (x - P.x) / k, el: P.el + (y - P.y) / k };
      return "";
    }
    this.eotsPress = null;
    // (the point touched, or the slewed centre)
    const hdg = P.dragged ? (E.slew?.hdg ?? P.hdg) : P.hdg + (x - (r.x + r.w / 2)) / k;
    const el = P.dragged ? (E.slew?.el ?? P.el) : P.el - (y - (r.y + r.h / 2)) / k;
    E.slew = null;
    const g = this.eotsGround(d, hdg, el);
    if (!g) return "EOTS · SKY";
    E.point = g;
    const n = (g.lat - d.lat) * D * EARTH_R,
      e = (g.lon - d.lon) * D * EARTH_R * Math.cos(d.lat * D);
    this.act?.({ kind: "eotsPoint", lat: g.lat, lon: g.lon, h: g.h });
    return `PT TRK · R ${this.u.dist(Math.hypot(e, n)).toFixed(1)} ${this.u.distName}`;
  }

  /** The EOTS's line of sight off the nose's heading [rad] (az right, el up): the lock's when slaved, else the nose's. */
  private eotsLos(d: PcdData) {
    const E = this.eots;
    // (W14h — on the gaze: the view's axis — main.ts sets the asked line each frame; the page's drawing follows at its pace)
    if (E.gaze && this.gazeDir) return { az: this.gazeDir.hdg - d.heading, el: this.gazeDir.el, lock: false };
    // (slewed by hand: where the hand holds it; tracking a ground point: towards it from where the jet is now — its range and the Earth's
    // curve)
    if (E.slew) return { az: E.slew.hdg - d.heading, el: E.slew.el, lock: false };
    if (E.point) {
      const P = E.point;
      const n = (P.lat - d.lat) * D * EARTH_R,
        e = (P.lon - d.lon) * D * EARTH_R * Math.cos(d.lat * D);
      const r = Math.hypot(e, n);
      return { az: Math.atan2(e, n) - d.heading, el: Math.atan2(P.h - d.alt - (r * r) / (2 * EARTH_R), Math.max(r, 1)), lock: true };
    }
    const lk = this.eots.slave ? d.fcr?.contacts.find((K) => K.locked) : undefined;
    const now = performance.now();
    if (lk) {
      const los = { az: Math.atan2(lk.x, lk.y), el: Math.atan2(lk.dz, Math.hypot(lk.x, lk.y)), lock: true };
      this.eotsHeld = { hdg: d.heading + los.az, el: los.el, at: now };
      return los;
    }
    // (the lock lost — its target destroyed, its track dropped —: the line of sight held where it was six seconds, as the pod holds its
    // point; the explosion seen there — Sam: « quand une cible explose, on doit le voir »)
    const H = this.eotsHeld;
    if (this.eots.slave && H && now - H.at < 6000) return { az: H.hdg - d.heading, el: H.el, lock: false };
    return { az: 0, el: d.pitch, lock: false };
  }
  private eotsHeld: { hdg: number; el: number; at: number } | null = null;

  /** A part's pace [ms]: the warnings' strip (its clock in seconds) 250, the flight's state 100, a portal its page's
   *  (its menu open: 1 s). */
  private period(key: string, P?: Portal) {
    if (!P) return key === "top" ? 250 : PERIOD;
    return this.menu === P.slot ? 1000 : PAGE_PERIOD[this.pages[P.slot]!];
  }

  /** A part drawn over its own black. */
  private region(r: PcdRect, d: PcdData, key: string, P?: Portal) {
    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(r.x, r.y, r.w, r.h);
    g.clip();
    g.fillStyle = C.bg;
    g.fillRect(r.x, r.y, r.w, r.h);
    if (P) this.portal(P, d);
    else if (key === "top") this.topStrip(d);
    else this.bottomStrip(d);
    if (P && this.tdc && this.inFrame(P, this.tdc.u, this.tdc.v)) this.tdcCursor(this.tdc.u * PCD_W, this.tdc.v * PCD_H);
    g.restore();
  }

  private inFrame(P: Portal, u: number, v: number) {
    const f = P.frame,
      x = u * PCD_W,
      y = v * PCD_H;
    return x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h;
  }

  /** The designation cursor: the F-35's two bars, a dot between (PLAN-RADAR-AAA constat 29). */
  private tdcCursor(x: number, y: number) {
    const g = this.g;
    g.strokeStyle = C.white;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x - 14, y - 18);
    g.lineTo(x - 14, y + 18);
    g.moveTo(x + 14, y - 18);
    g.lineTo(x + 14, y + 18);
    g.stroke();
    g.fillStyle = C.white;
    g.fillRect(x - 2, y - 2, 4, 4);
  }

  // ---- the frame

  private text(s: string, x: number, y: number, colour = C.white, size = 26, align: CanvasTextAlign = "left", bold = false) {
    const g = this.g;
    g.font = `${bold ? "700 " : "500 "}${size}px ${FONT}`;
    g.fillStyle = colour;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillText(s, x, y);
  }

  private topStrip(d: PcdData) {
    const g = this.g;
    g.fillStyle = "#061014";
    g.fillRect(0, 0, PCD_W, TOP);
    const hh = String(d.time.getUTCHours()).padStart(2, "0"),
      mm = String(d.time.getUTCMinutes()).padStart(2, "0"),
      ss = String(d.time.getUTCSeconds()).padStart(2, "0");
    this.text(`F-35${f35Variant()}`, 48, TOP / 2, C.cyan, 28, "left", true);
    this.text(`${hh}:${mm}:${ss}Z`, 180, TOP / 2, C.white, 26);
    // (the warnings and cautions, the gravest first — a missile at us before all, whatever the pages: its clock, its time to go — W14a)
    const at = (d.msls ?? []).filter((m) => m.atUs && !m.end).sort((a, b) => (a.tti ?? 99) - (b.tti ?? 99));
    const msl = at.map((m) => {
      const az = Math.atan2(m.x, m.y);
      const clock = ((Math.round(((az / (2 * Math.PI)) * 12 + 12) % 12) + 11) % 12) + 1;
      const cue = defenseCue(d.heading + az, m.seeker ?? "radar", d.heading);
      return {
        text: `MSL ${clock} O'CLK${m.tti !== null ? ` ${Math.ceil(m.tti)}S` : ""} · ${cue.kind === "break" ? "BRK" : "BEAM"} ${cue.turn} ${cue.text.split(" ")[2]}`,
        level: "warning" as const,
      };
    });
    const w = [...msl.slice(0, 1), ...d.alerts.filter((a) => a.level !== "advisory")].slice(0, 3);
    const x = 420;
    if (!w.length) this.text("ICAWS · NO FAULTS", x, TOP / 2, C.green, 24);
    w.forEach((a, i) => {
      const c = a.level === "warning" ? C.red : C.yellow;
      g.fillStyle = c;
      g.fillRect(x + i * 440, 10, 430, TOP - 20);
      this.text(a.text.slice(0, 36), x + i * 440 + 215, TOP / 2, "#000", a.text.length > 30 ? 19 : 22, "center", true);
    });
    this.text(
      `FUEL ${Math.round(d.fuel).toLocaleString("en")} KG`,
      PCD_W - 48,
      TOP / 2,
      d.fuel < 0.2 * d.fuelFull ? C.yellow : C.green,
      28,
      "right",
      true,
    );
  }

  private bottomStrip(d: PcdData) {
    const g = this.g;
    const [x0, x1] = NOTCH;
    const y0 = PORTAL_END;
    g.fillStyle = "#061014";
    g.fillRect(x0, y0, x1 - x0, PCD_H - y0);
    const ap = d.ap;
    const on = (b: boolean, s: string) => [s, b ? C.green : C.dim] as const;
    // (the flight plan's guidance: LNAV, VNAV in magenta — the route's colour)
    const nl = !!d.route?.l && ap.hdg !== null,
      nv = !!d.route?.v && ap.alt !== null;
    const row1: (readonly [string, string])[] = [
      nv
        ? [`VNAV ${Math.round(this.u.alt(ap.alt!))}`, C.magenta]
        : on(ap.alt !== null, ap.alt !== null ? `ALT ${Math.round(this.u.alt(ap.alt))}` : "ALT"),
      nl
        ? ["LNAV", C.magenta]
        : on(ap.hdg !== null, ap.hdg !== null ? `HDG ${String(Math.round((((ap.hdg / D) % 360) + 360) % 360)).padStart(3, "0")}` : "HDG"),
      on(ap.spd !== null, ap.spd !== null ? `A/T ${Math.round(this.u.spd(ap.spd))}` : "A/T"),
      [d.stovl?.on ? (d.stovl.hover ? "HOVER" : "STOVL") : "CTOL", d.stovl?.on ? C.cyan : C.white],
    ];
    const row2: (readonly [string, string])[] = [
      [`THR ${Math.round(d.throttle * 100)}%${d.ab > 0.05 ? " AB" : ""}`, d.ab > 0.05 ? C.amber : C.white],
      [d.gear > 0.99 ? "GEAR DN" : d.gear < 0.01 ? "GEAR UP" : "GEAR ↕", d.gear > 0.99 ? C.green : d.gear < 0.01 ? C.white : C.yellow],
      [`FLAPS ${Math.round(d.flaps * 100)}`, d.flaps > 0 ? C.cyan : C.white],
      [d.brake > 0.05 ? "SPD BRK" : "BRK IN", d.brake > 0.05 ? C.yellow : C.dim],
    ];
    const w = (x1 - x0) / 4;
    const h = (PCD_H - y0) / 2;
    row1.forEach(([s, c], i) => this.text(s, x0 + w * (i + 0.5), y0 + h * 0.55, c, 24, "center", true));
    row2.forEach(([s, c], i) => this.text(s, x0 + w * (i + 0.5), y0 + h * 1.45, c, 24, "center", true));
  }

  /** A portal: its frame, its title bar (the arrows, the page's name, the corner's one-or-two), its page — or the
   *  pages' menu —, its keys. */
  private portal(P: Portal, d: PcdData) {
    const g = this.g;
    const f = P.frame;
    const page = this.pages[P.slot]!;
    const menu = this.menu === P.slot;
    g.strokeStyle = C.frame;
    g.lineWidth = 3;
    g.strokeRect(f.x, f.y, f.w, f.h);
    g.fillStyle = C.title;
    g.fillRect(f.x, f.y, f.w, HEAD);
    // (W14g — the portal picked without a mouse: framed in cyan, its corner brackets, « HOTAS » in its title)
    const picked = this.focus === P.slot || (P.full && this.focus === P.slot + 1);
    if (picked) {
      K.frame(g, f.x - 1, f.y - 1, f.w + 2, f.h + 2, C.cyan, 34);
      g.strokeStyle = C.cyan;
      g.lineWidth = 3;
      g.strokeRect(f.x + 1.5, f.y + 1.5, f.w - 3, f.h - 3);
    }
    const my = f.y + HEAD / 2;
    this.text("◀", f.x + 28, my, C.grey, 24, "center");
    this.text("▶", f.x + 84, my, C.grey, 24, "center");
    g.strokeStyle = C.grey;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(f.x + 56, f.y + 8);
    g.lineTo(f.x + 56, f.y + HEAD - 8);
    g.moveTo(f.x + 112, f.y + 8);
    g.lineTo(f.x + 112, f.y + HEAD - 8);
    g.moveTo(f.x + f.w - 64, f.y + 8);
    g.lineTo(f.x + f.w - 64, f.y + HEAD - 8);
    g.stroke();
    // (the corner: one portal drawn as two, or two as one)
    const cx = f.x + f.w - 32;
    g.strokeStyle = C.grey;
    g.lineWidth = 2;
    if (P.full) {
      g.strokeRect(cx - 14, my - 9, 12, 18);
      g.strokeRect(cx + 2, my - 9, 12, 18);
    } else g.strokeRect(cx - 14, my - 9, 28, 18);
    this.text(menu ? "MENU" : page, f.x + f.w / 2 + 24, my, menu ? C.white : C.cyan, 30, "center", true);
    if (menu) g.fillRect(f.x + f.w / 2 - 40, f.y + HEAD - 4, 128, 3);
    const r = this.content(P);
    this.hits.set(P.slot, []);
    this.drawSlot = P.slot;
    g.save();
    g.beginPath();
    g.rect(f.x + 2, r.y, f.w - 4, r.h);
    g.clip();
    // (W14i — the older pages under the common head: their name, their states; their body below it)
    const rr = menu ? r : this.legacyHead(page, r, d);
    // (its body kept under its head: a map's symbols never over it)
    if (rr !== r) {
      g.beginPath();
      g.rect(f.x + 2, rr.y, f.w - 4, rr.h);
      g.clip();
    }
    if (menu) this.pageMenu(r, page);
    else
      switch (page) {
        case "TSD":
          this.tsd(rr, d);
          break;
        case "FCR":
          this.fcr(rr, d);
          break;
        case "SMS":
          this.sms(rr, d);
          break;
        case "EOTS":
          this.eotsPage(rr, d);
          break;
        case "ATK":
          this.atk(rr, d);
          break;
        case "RWR":
          this.rwr(rr, d);
          break;
        case "DAS":
          this.das(rr, d);
          break;
        case "LINK":
          this.link(rr, d);
          break;
        case "TEAM":
          this.teamPage(rr, d);
          break;
        case "TRK":
          this.trk(rr, d);
          break;
        case "SYS":
          this.sys(rr, d);
          break;
        case "AP":
          this.ap(rr, d, P.slot);
          break;
        case "MSN":
          this.msn(rr, d);
          break;
        case "FCS":
          this.fcs(rr, d);
          break;
        case "ENG":
          this.eng(rr, d);
          break;
        case "FUEL":
          this.fuel(rr, d);
          break;
        case "STOVL":
          this.stovlPage(rr, d);
          break;
        case "CNI":
          this.cni(rr, d);
          break;
        case "ADI":
          this.adi(rr, d);
          break;
        case "CKL":
          this.ckl(rr, d);
          break;
        case "ICAWS":
          this.icaws(rr, d);
          break;
        case "OBC":
          drawObcSurface(this.g, obc.drawSource(), rr.x, rr.y, rr.w, rr.h, "f35", {
            footer: true,
            hint: "TOUCH BOOT · CTRL+\\ / F11",
          });
          break;
      }
    g.restore();
    // its page's keys: lit when on
    const keys = menu ? [] : this.keys(page);
    if (keys.length) {
      const y0 = f.y + f.h - FOOT;
      g.fillStyle = C.title;
      g.fillRect(f.x + 2, y0, f.w - 4, FOOT - 2);
      const kw = f.w / keys.length;
      keys.forEach((K, i) => {
        const x = f.x + i * kw;
        if (K.act) {
          g.strokeStyle = K.on ? C.cyan : C.frame;
          g.lineWidth = 2;
          g.strokeRect(x + 6, y0 + 6, kw - 12, FOOT - 14);
        }
        // (seven keys and more in a portal: a smaller face — the ATK's in a half)
        this.text(
          K.label,
          x + kw / 2,
          y0 + FOOT / 2 - 1,
          K.on ? C.cyan : K.act ? C.white : C.grey,
          keys.length > 6 && !P.full ? 17 : 22,
          "center",
          true,
        );
      });
    }
  }

  /** The pages' menu: the page shown lit. */
  private pageMenu(r: PcdRect, page: PcdPage) {
    const g = this.g;
    for (const m of this.menuItems(r)) {
      const on = m.page === page;
      g.fillStyle = on ? "#103a44" : "#0a171b";
      g.fillRect(m.r.x, m.r.y, m.r.w, m.r.h);
      g.strokeStyle = on ? C.cyan : C.frame;
      g.lineWidth = 2;
      g.strokeRect(m.r.x, m.r.y, m.r.w, m.r.h);
      this.text(m.page, m.r.x + m.r.w / 2, m.r.y + m.r.h / 2, on ? C.cyan : C.white, 24, "center", true);
    }
  }

  // ---- the pages

  /** The tactical situation: heading up, the ownship low in the portal, the airfields and their runways, the
   *  range rings, the track. */
  private tsd(r: PcdRect, d: PcdData) {
    const g = this.g;
    const cx = r.x + r.w / 2,
      cy = r.y + r.h * 0.68;
    const px = (r.h * 0.6) / (this.range * this.u.distM);
    // (a point's place: east and north of the ownship [m] → turned heading up)
    const R = EARTH_R;
    // the relief under it all (north up, turned heading up about the ownship)
    const RF = this.relief;
    if (RF && d.ground) {
      const e0 = (RF.lon - d.lon) * D * R * Math.cos(d.lat * D),
        n0 = (RF.lat - d.lat) * D * R;
      g.save();
      g.translate(cx, cy);
      g.rotate(-d.heading);
      g.imageSmoothingEnabled = true;
      g.drawImage(RF.canvas, (e0 - RF.half) * px, -(n0 + RF.half) * px, 2 * RF.half * px, 2 * RF.half * px);
      g.restore();
    }
    const where = (lat: number, lon: number): [number, number] => {
      const e = (lon - d.lon) * D * R * Math.cos(d.lat * D),
        n = (lat - d.lat) * D * R;
      const c = Math.cos(d.heading),
        s = Math.sin(d.heading);
      return [cx + (e * c - n * s) * px, cy - (e * s + n * c) * px];
    };
    // the craft's trace (the last minutes) and the path ahead, its minutes ticked (PLAN-RADAR-AAA RD15)
    if (d.trail && d.trail.length > 1) {
      g.strokeStyle = "rgba(95, 210, 255, 0.55)";
      g.lineWidth = 3;
      g.beginPath();
      d.trail.forEach((p, k) => {
        const [x, y] = where(p.lat, p.lon);
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
    }
    if (d.pred && d.pred.length > 1) {
      g.strokeStyle = "rgba(255, 255, 255, 0.8)";
      g.lineWidth = 2.5;
      g.setLineDash([12, 8]);
      g.beginPath();
      d.pred.forEach((p, k) => {
        const [x, y] = where(p.lat, p.lon);
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "#ffffff";
      for (const p of d.pred)
        if (p.t > 0 && p.t % 60 === 0) {
          const [x, y] = where(p.lat, p.lon);
          g.beginPath();
          g.arc(x, y, 4, 0, 2 * Math.PI);
          g.fill();
        }
    }
    // range rings and the compass
    g.strokeStyle = C.dim;
    g.lineWidth = 2;
    for (const f of [0.5, 1]) {
      g.beginPath();
      g.arc(cx, cy, r.h * 0.6 * f, 0, 2 * Math.PI);
      g.stroke();
    }
    for (let a = 0; a < 360; a += 10) {
      const t = a * D - d.heading;
      const rr = r.h * 0.6;
      const L = a % 30 === 0 ? 18 : 9;
      g.beginPath();
      g.moveTo(cx + Math.sin(t) * rr, cy - Math.cos(t) * rr);
      g.lineTo(cx + Math.sin(t) * (rr - L), cy - Math.cos(t) * (rr - L));
      g.strokeStyle = C.grey;
      g.stroke();
      if (a % 30 === 0)
        this.text(
          a === 0 ? "N" : a === 90 ? "E" : a === 180 ? "S" : a === 270 ? "W" : String(a / 10),
          cx + Math.sin(t) * (rr - 36),
          cy - Math.cos(t) * (rr - 36),
          C.grey,
          22,
          "center",
        );
    }
    // the world's airfields (src/world/runways.ts — PLAN-RADAR-AAA RD11): by the range's level of detail — their
    // runways at scale where they show, a dot farther —, the codes but decluttered
    const R0 = this.range * this.u.distM;
    drawFields(
      g,
      (d.world ?? []).filter((f) => fieldShown(f, R0)),
      {
        at: (la, lo) => where(la, lo),
        mpp: 1 / px,
        k: 2,
        labels: !this.declutter,
        box: { x: r.x, y: r.y, w: r.w, h: r.h },
        // (each a place to touch: its approach chosen — PLAN-APPROCHES AP5)
        hit: (f, x, y) => this.touchAt(x, y, 22, { kind: "approach", field: f.icao || f.ident }),
      },
    );
    // the approach engaged (magenta) or chosen (cyan): its axis and cone, fixes, join, missed approach — its parts to touch
    if (d.appr) {
      const A = d.appr;
      g.save();
      g.beginPath();
      g.rect(r.x, r.y, r.w, r.h);
      g.clip();
      drawApproach(g, A, {
        at: (la, lo) => where(la, lo),
        k: 2,
        from: A.engaged ? [d.lat, d.lon] : undefined,
        alt: (m) => `${Math.round(this.u.alt(m))}`,
        hit: (w, x, y) =>
          // (36 px: a track's are 40 — the tests tell them apart by their size)
          this.touchAt(x, y, 18, {
            kind: "approach",
            field: A.field,
            ...(w.approach ? { approach: w.approach } : {}),
            ...(w.rwy ? { rwy: w.rwy } : {}),
          }),
      });
      g.restore();
    }
    // a mission's places: the zones to reach (amber, the waiting dashed), the SAMs' reach (red, dashed)
    for (const m of d.marks ?? []) {
      const [x, y] = where(m.lat, m.lon);
      const rr = Math.max(m.r * px, 6);
      if (Math.abs(x - cx) - rr > r.w || Math.abs(y - cy) - rr > r.h * 1.4) continue;
      const col = m.kind === "threat" ? C.red : C.amber;
      g.strokeStyle = col;
      g.lineWidth = 3;
      g.setLineDash(m.kind === "threat" || !m.active ? [10, 8] : []);
      g.beginPath();
      g.arc(x, y, rr, 0, 2 * Math.PI);
      g.stroke();
      g.setLineDash([]);
      if (m.kind === "zone" || rr > 20) this.text(m.label.slice(0, 22), x + rr * 0.72 + 6, y - rr * 0.72, col, 20);
    }
    // (W14f — the SPIs: ours shared, the team's)
    this.spiMarks(d, where);
    // the route: its legs (the active magenta), its points (diamonds, their names); the active's bearing,
    // distance and time
    const rt = d.route;
    if (rt && rt.wps.length) {
      const P = rt.wps.map((w) => where(w.lat, w.lon));
      g.lineWidth = 3;
      for (let i = 1; i < P.length; i++) {
        g.strokeStyle = i === rt.active ? C.magenta : i < rt.active ? C.grey : C.white;
        g.setLineDash(i < rt.active ? [8, 8] : []);
        g.beginPath();
        g.moveTo(P[i - 1]![0], P[i - 1]![1]);
        g.lineTo(P[i]![0], P[i]![1]);
        g.stroke();
      }
      g.setLineDash([]);
      P.forEach(([x, y], i) => {
        if (Math.abs(x - cx) > r.w || Math.abs(y - cy) > r.h * 1.4) return;
        const col = i === rt.active ? C.magenta : C.white;
        g.strokeStyle = col;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x, y - 11);
        g.lineTo(x + 11, y);
        g.lineTo(x, y + 11);
        g.lineTo(x - 11, y);
        g.closePath();
        g.stroke();
        if (!this.declutter || i === rt.active) this.text(rt.wps[i]!.name, x + 16, y - 14, col, 22);
      });
      const w = rt.wps[rt.active];
      if (w) {
        const brg =
          (Math.atan2(
            Math.sin((w.lon - d.lon) * D) * Math.cos(w.lat * D),
            Math.cos(d.lat * D) * Math.sin(w.lat * D) - Math.sin(d.lat * D) * Math.cos(w.lat * D) * Math.cos((w.lon - d.lon) * D),
          ) /
            D +
            360) %
          360;
        const ete = Number.isFinite(rt.ete) ? `${Math.floor(rt.ete / 60)}:${String(Math.floor(rt.ete % 60)).padStart(2, "0")}` : "--:--";
        this.text(
          `${rt.l ? "LNAV" : "RTE"}${rt.v ? "/VNAV" : ""} ▸ ${w.name}  ${String(Math.round(brg)).padStart(3, "0")}°  ${Number.isFinite(rt.dist) ? this.u.dist(rt.dist).toFixed(1) : "--"} ${this.u.distName}  ${ete}`,
          r.x + 16,
          r.y + 58,
          C.magenta,
          24,
        );
        if (rt.l)
          this.text(
            `XTK ${this.u.dist(Math.abs(rt.xtk)).toFixed(1)}${rt.xtk > 0 ? "R" : "L"}`,
            r.x + r.w - 16,
            r.y + 88,
            C.magenta,
            22,
            "right",
          );
      }
    }
    // the tracks (the radar's, the datalink's): the NATO shapes — an aircraft's open below (a friend's arc, a
    // hostile's chevron, a neutral's or an unknown's open box), a ship's whole (circle, diamond, square) —, a
    // friend blue, a hostile red, a neutral white, an unknown yellow; their way a stick, the lock ringed and joined
    for (const T of d.tracks ?? []) {
      const c0 = Math.cos(d.heading),
        s0 = Math.sin(d.heading);
      const x = cx + (T.e * c0 - T.n * s0) * px,
        y = cy - (T.e * s0 + T.n * c0) * px;
      if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
      const side: SymSide = T.traffic && T.iff !== "hostile" ? "traffic" : T.colour && T.iff !== "hostile" ? "player" : (T.iff as SymSide);
      const col = symColour({ kind: T.air ? "air" : "sea", side, colour: side === "player" ? T.colour : undefined });
      // (its trail — RD7 —: its past places, dots fading)
      if (T.hist?.length) {
        g.fillStyle = col;
        for (const q of T.hist) {
          g.globalAlpha = 0.15 + 0.6 * q.f;
          g.fillRect(cx + (q.e * c0 - q.n * s0) * px - 2.5, cy - (q.e * s0 + q.n * c0) * px - 2.5, 5, 5);
        }
        g.globalAlpha = 1;
      }
      if (T.locked) {
        g.strokeStyle = col;
        g.setLineDash([6, 6]);
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(x, y);
        g.stroke();
        g.setLineDash([]);
      }
      // (the common symbology — radar/symbols.ts, PLAN-RADAR-AAA RD3)
      drawSym(
        g,
        x,
        y,
        {
          kind: T.air ? "air" : "sea",
          side,
          colour: side === "player" ? T.colour : undefined,
          state: T.datalink ? "datalink" : T.state === "coast" ? "coast" : "firm",
          trk: T.hdg !== null ? T.hdg - d.heading : null,
          locked: T.locked,
          selected: T.selected,
          tcas: T.tcas,
        },
        13,
        3,
      );
      this.symHit(x, y, T.id);
      if (!this.declutter || T.locked || T.selected) this.text(T.name.slice(0, 10), x + 18, y - 14, col, 20);
      // (W13e — a target given to members of the team: their names under it)
      const tag = this.tagOf(d, T.id);
      if (tag) this.text(`→ ${tag}`, x + 18, y + 12, C.cyan, 16, "left", true);
    }
    // the missiles in flight (red: at us) and the decoys (PLAN-RADAR-AAA RD8a): heading up already
    // (the picture's — RD8 —: their line to their target, the time to go, DECOYED, SPLASH or MISS where they ended)
    for (const M of d.msls ?? []) {
      const x = cx + M.x * px,
        y = cy - M.y * px;
      if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
      const col = symColour({ kind: "missile", side: M.red ? "hostile" : "friend" });
      if (M.end) {
        this.text(M.end === "splash" ? "SPLASH" : "MISS", x, y, col, 20, "center", true);
        if (M.fpole !== null && M.fpole !== undefined) this.text(`F-POLE ${this.u.dist(M.fpole).toFixed(1)}`, x, y + 22, col, 15, "center");
        continue;
      }
      if (M.tx !== null && M.ty !== null) {
        const tx = cx + M.tx * px,
          ty = cy - M.ty * px;
        g.strokeStyle = col;
        g.lineWidth = 1.5;
        g.setLineDash([5, 6]);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(tx, ty);
        g.stroke();
        g.setLineDash([]);
        if (M.tti !== null && M.tti < 600) this.text(`${Math.round(M.tti)}s`, (x + tx) / 2 + 10, (y + ty) / 2, col, 18);
      }
      drawSym(g, x, y, { kind: "missile", side: M.red ? "hostile" : "friend", trk: M.trk, atUs: M.atUs }, 12, 3);
      if (M.decoyed) this.text("DECOYED", x, y + 26, col, 16, "center", true);
      else if (M.pitbull)
        this.text(
          `PITBULL${M.apole !== null && M.apole !== undefined ? ` A ${this.u.dist(M.apole).toFixed(1)}` : ""}`,
          x,
          y + 26,
          col,
          15,
          "center",
        );
    }
    for (const q of d.decoys ?? []) {
      const x = cx + q.x * px,
        y = cy - q.y * px;
      if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
      this.decoyMark(x, y, q.kind, q.age, 1.6);
    }
    // the bingo's reach: how far we fly before the fuel left is the bingo (at this flow and ground speed)
    if (d.flow > 1e-3 && d.gs > 20) {
      const bingo = d.bingo ?? 0.2 * d.fuelFull;
      const reach = (Math.max(d.fuel - bingo, 0) / d.flow) * d.gs * px;
      if (reach > 20 && reach < r.h * 1.4) {
        g.strokeStyle = C.amber;
        g.lineWidth = 2;
        g.setLineDash([3, 9]);
        g.beginPath();
        g.arc(cx, cy, reach, 0, 2 * Math.PI);
        g.stroke();
        g.setLineDash([]);
        if (cy - reach > r.y + 70) this.text("BINGO", cx, cy - reach - 12, C.amber, 18, "center", true);
      }
    }
    // the ground track's line, the ownship
    g.strokeStyle = C.white;
    g.lineWidth = 2;
    g.setLineDash([10, 10]);
    const tk = d.track - d.heading;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.sin(tk) * r.h * 0.6, cy - Math.cos(tk) * r.h * 0.6);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = C.green;
    g.beginPath();
    g.moveTo(cx, cy - 22);
    g.lineTo(cx + 14, cy + 14);
    g.lineTo(cx, cy + 6);
    g.lineTo(cx - 14, cy + 14);
    g.closePath();
    g.fill();
    // the approach chosen — its field, its id, the bearing and distance to its threshold (PLAN-APPROCHES AP5) —, else the
    // nearest field's
    const near = d.appr ? null : nearest(d);
    if (d.appr) {
      const A = d.appr;
      const p1 = (d.lat * Math.PI) / 180,
        p2 = (A.thr.lat * Math.PI) / 180,
        dl = ((A.thr.lon - d.lon) * Math.PI) / 180;
      const brg =
        ((Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * 180) /
          Math.PI +
          360) %
        360;
      const dist = 6_371_008.8 * Math.acos(Math.min(1, Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl)));
      this.text(
        `${A.field} ${A.id}  ${String(Math.round(brg)).padStart(3, "0")}°  ${this.u.dist(dist).toFixed(1)} ${this.u.distName}`,
        r.x + 16,
        r.y + 26,
        A.engaged ? C.magenta : C.cyan,
        24,
      );
    }
    if (near) {
      this.text(
        `${near.f.icao ?? near.f.name.slice(0, 8)}  ${String(Math.round(near.brg)).padStart(3, "0")}°  ${this.u.dist(near.dist).toFixed(1)} ${this.u.distName}`,
        r.x + 16,
        r.y + 26,
        C.cyan,
        24,
      );
    }
    this.text(
      `HDG ${String(Math.round((((d.heading / D) % 360) + 360) % 360)).padStart(3, "0")}`,
      r.x + r.w - 16,
      r.y + 26,
      C.white,
      24,
      "right",
    );
  }

  /** The radar (FCR): a B-scope — the azimuth across (±60°), the range up —, its beam sweeping, its contacts: hits
   *  in RWS (no way known), tracks in TWS (their IFF's shape, their way a stick, their altitude), the lock alone bright
   *  in STT; the lock's figures. */
  private fcr(r: PcdRect, d: PcdData) {
    const g = this.g;
    const F = d.fcr;
    const L = r.x + 56,
      R = r.x + r.w - 24,
      T = r.y + 58,
      B = r.y + r.h - 34;
    const cx = (L + R) / 2;
    const AZ = 60 * D;
    const range = this.fcrRange * this.u.distM;
    const X = (az: number) => cx + (az / AZ) * ((R - L) / 2);
    const Y = (rg: number) => B - (rg / range) * (B - T);
    // the grid: the azimuths (±30°, the nose), the ranges' quarters
    g.strokeStyle = C.dim;
    g.lineWidth = 1.5;
    g.strokeRect(L, T, R - L, B - T);
    g.beginPath();
    for (const a of [-30, 0, 30]) {
      g.moveTo(X(a * D), T);
      g.lineTo(X(a * D), B);
    }
    for (const f of [0.25, 0.5, 0.75]) {
      g.moveTo(L, Y(f * range));
      g.lineTo(R, Y(f * range));
    }
    g.stroke();
    for (const f of [0.25, 0.5, 0.75, 1]) this.text(String(Math.round(f * this.fcrRange)), L - 8, Y(f * range), C.grey, 20, "right");
    for (const a of [-60, -30, 0, 30, 60]) this.text(String(Math.abs(a)), X(a * D), B + 18, C.grey, 18, "center");
    if (!F) {
      this.text("RADAR STBY", cx, (T + B) / 2, C.grey, 30, "center", true);
      return;
    }
    // the beam (the mode and the range: in the page's head — W14i)
    g.strokeStyle = "rgba(95, 231, 255, 0.45)";
    g.lineWidth = 2;
    const bx = X(Math.max(-AZ, Math.min(AZ, F.beam)));
    g.beginPath();
    g.moveTo(bx, T);
    g.lineTo(bx, B);
    g.stroke();
    // (chaff: a bright echo blooming where it was cut — PLAN-RADAR-AAA RD8a —; a flare is no echo)
    for (const q of d.decoys ?? []) {
      if (q.kind !== "chaff") continue;
      const rg = Math.hypot(q.x, q.y),
        az = Math.atan2(q.x, q.y);
      if (Math.abs(az) > AZ || rg > range || q.y < 0) continue;
      this.decoyMark(X(az), Y(rg), "chaff", q.age, 1.8);
    }
    // the contacts
    for (const K of F.contacts) {
      const rg = Math.hypot(K.x, K.y);
      const az = Math.atan2(K.x, K.y);
      if (Math.abs(az) > AZ || rg > range || K.y < 0) continue;
      const x = X(az),
        y = Y(rg);
      const col = symColour({ kind: "air", side: K.iff as SymSide });
      const dim = F.mode === "STT" && !K.locked;
      g.globalAlpha = dim ? 0.35 : 1;
      g.fillStyle = col;
      // (RWS: the raw hits, bricks — no way known; else the common symbology — radar/symbols.ts, RD3)
      if (F.mode === "RWS" && !K.locked && !K.datalink) g.fillRect(x - 9, y - 5, 18, 10);
      else {
        drawSym(
          g,
          x,
          y,
          {
            kind: "air",
            side: K.iff as SymSide,
            state: K.datalink ? "datalink" : "firm",
            trk: K.trk,
            locked: K.locked,
            selected: K.selected,
          },
          12,
          3,
        );
        this.symHit(x, y, K.id);
        // (its altitude, in thousands of the altitude's unit — as a real scope)
        this.text(`${(this.u.alt(d.alt + K.dz) / 1000).toFixed(0)}`, x, y + 24, col, 18, "center");
      }
      if (!this.declutter && (K.locked || F.mode !== "RWS")) this.text(K.name.slice(0, 10), x + 18, y - 16, col, 18);
      g.globalAlpha = 1;
    }
    // the lock's figures
    const lk = F.lock;
    if (lk) {
      const vc = this.u.spd(lk.closure);
      const rows = [
        lk.name.slice(0, 14),
        `${this.u.dist(lk.range).toFixed(1)} ${this.u.distName}  VC ${Math.round(vc)}`,
        `${Math.round(this.u.alt(lk.alt)).toLocaleString("en")} ${this.u.altName}  ${String(Math.round(lk.hdg / D)).padStart(3, "0")}°  ${Math.round(this.u.spd(lk.gs))}`,
      ];
      this.text(rows[0]!, r.x + r.w - 20, r.y + 20, symColour({ kind: "air", side: lk.iff as SymSide }), 24, "right", true);
      this.text(`${rows[1]}  ·  ${rows[2]}`, r.x + r.w - 20, r.y + 44, C.white, 18, "right");
    }
  }

  /** The weapons (SMS): the craft from below and its stations — the AIM-9Xs at the wingtips, the AIM-120s and the
   *  GBU-32s (or the JSMs) in the bays —, each lit when loaded, the chosen one ringed; the master arm, the
   *  gun's rounds, the flares. */
  private sms(r: PcdRect, d: PcdData) {
    const g = this.g;
    const A = d.arms;
    if (!A) {
      this.text("NO STORES DATA", r.x + r.w / 2, r.y + r.h / 2, C.grey, 26, "center", true);
      this.text("A FIGHT OR A MISSION ARMS THEM", r.x + r.w / 2, r.y + r.h / 2 + 36, C.grey, 18, "center");
      return;
    }
    const S = A.stores;
    // the craft from below (the planform), its stations
    const k = Math.min(r.w / 11.5, (r.h - 170) / 14.6);
    const cx = r.x + r.w / 2,
      cy = r.y + 50 + 7.8 * k;
    const P: [number, number][] = [
      [0, 7.7],
      [0.75, 4],
      [1.6, 0.4],
      [5.35, -2.2],
      [5.35, -3.2],
      [2.3, -3.3],
      [2.6, -5.2],
      [3.4, -6.3],
      [3.4, -7.2],
      [1.0, -6.5],
      [0, -6.6],
    ];
    g.strokeStyle = C.frame;
    g.lineWidth = 2.5;
    g.beginPath();
    P.forEach(([x, y], i) => (i ? g.lineTo(cx + x * k, cy - y * k) : g.moveTo(cx + x * k, cy - y * k)));
    for (let i = P.length - 1; i >= 0; i--) g.lineTo(cx - P[i]![0] * k, cy - P[i]![1] * k);
    g.closePath();
    g.stroke();
    // (a station: its store's short name, lit when loaded, ringed when chosen)
    const station = (x: number, y: number, kind: keyof typeof STORE_NAME, loaded: boolean) => {
      const w = 1.8 * k,
        h = 1.05 * k;
      const chosen = A.sel === kind;
      g.fillStyle = loaded ? (chosen ? "#0f4a2a" : "#0d2a1c") : "#0a0f12";
      g.fillRect(cx + x * k - w / 2, cy - y * k - h / 2, w, h);
      g.strokeStyle = chosen ? C.cyan : loaded ? C.green : C.dim;
      g.lineWidth = chosen ? 3 : 2;
      g.strokeRect(cx + x * k - w / 2, cy - y * k - h / 2, w, h);
      this.text(
        kind === "jdam" ? "32" : kind === "aim9x" ? "9X" : kind === "aim120" ? "120" : "JSM",
        cx + x * k,
        cy - y * k,
        loaded ? C.white : C.grey,
        Math.max(16, k * 0.6),
        "center",
        true,
      );
    };
    // (each kind's stores, the left station first: a count shared left and right)
    const lr = (n: number) => [Math.ceil(n / 2), Math.floor(n / 2)] as const;
    const [l9, r9] = lr(S.aim9x),
      [lj, rj] = lr(S.jsm),
      [l32, r32] = lr(S.jdam);
    station(-5.0, -2.7, "aim9x", l9 > 0);
    station(5.0, -2.7, "aim9x", r9 > 0);
    // (the bays' outer stations: the GBU-32s, or the JSMs of the anti-ship load)
    const bay = S.jsm > 0 ? "jsm" : "jdam";
    station(-1.0, 1.2, bay, (bay === "jsm" ? lj : l32) > 0);
    station(1.0, 1.2, bay, (bay === "jsm" ? rj : r32) > 0);
    for (let i = 0; i < 4; i++) station(i < 2 ? -1.0 : 1.0, -0.6 - (i % 2) * 1.2, "aim120", S.aim120 > i);
    // the stores left: the chosen one, then each kind; the gun, the flares
    const y0 = r.y + r.h - 118;
    const sel = A.sel as keyof typeof STORE_NAME;
    const left = S[sel] ?? 0;
    this.text(`${STORE_NAME[sel] ?? sel.toUpperCase()} · ${left}`, r.x + 20, y0, left > 0 ? C.cyan : C.yellow, 30, "left", true);
    if (sel === "aim120" && !d.fcr?.lock) this.text("LOCK REQUIRED", r.x + r.w - 20, y0, C.yellow, 20, "right", true);
    const kinds = ["aim120", "aim9x", "jdam", "jsm"] as const;
    kinds.forEach((w, i) =>
      this.text(`${STORE_NAME[w]} ${S[w]}`, r.x + 20 + i * ((r.w - 40) / 4), y0 + 40, S[w] > 0 ? C.white : C.grey, 18),
    );
    this.text(`GUN ${S.gun}`, r.x + 20, y0 + 76, S.gun > 0 ? C.white : C.yellow, 22, "left", true);
    const gw = r.w * 0.36;
    g.strokeStyle = C.frame;
    g.lineWidth = 2;
    g.strokeRect(r.x + 130, y0 + 66, gw, 20);
    g.fillStyle = C.green;
    g.fillRect(r.x + 132, y0 + 68, (gw - 4) * Math.min(S.gun / Math.max(A.gunFull, 1), 1), 16);
    this.text(`FLARE ${S.flares}`, r.x + r.w - 20, y0 + 76, S.flares > 0 ? C.white : C.yellow, 22, "right", true);
  }

  /**
   * The EOTS (the targeting camera, infrared): its picture made here, not rendered — the sky cold, the ground warm
   * under the horizon's terrain (its ridge sampled all round), the tracks as hot spots (an aircraft small and bright, a
   * ship long), the lock in its tracking gates; white or black hot, wide or narrow; slaved to the lock or along the
   * nose. Under it the DAS's band, all round: the horizon, the tracks, the missiles in flight (red: at us).
   */
  private eotsPage(r: PcdRect, d: PcdData) {
    const g = this.g;
    const E = this.eots;
    const band = 78;
    const v = { x: r.x + 10, y: r.y + 10, w: r.w - 20, h: r.h - band - 26 };
    const los = this.eotsLos(d);
    const fov = E.zoom * D;
    // (what it looks at, for the thermal view — PLAN-GUERRE-AAA W13b, system/thermal-view.ts: its video rectangle, its line of sight, its
    // field, its palette; the renderer draws the picture there while it runs — `eotsVideo` —, this page its symbology alone)
    this.eotsView = {
      rect: { x: Math.round(v.x), y: Math.round(v.y), w: Math.round(v.w), h: Math.round(v.h) },
      hdg: d.heading + los.az,
      el: los.el,
      fov: E.zoom,
      whot: E.whot,
      tv: E.tv,
      hmd: E.hmd,
      at: performance.now(),
      from: { lat: d.lat, lon: d.lon, alt: d.alt },
    };
    const video = this.eotsVideo;
    const k = v.w / fov;
    const cx = v.x + v.w / 2,
      cy = v.y + v.h / 2;
    const hot = (t: number) => {
      const c = Math.round(255 * (E.whot ? t : 1 - t));
      return `rgb(${c}, ${c}, ${c})`;
    };
    g.save();
    g.beginPath();
    g.rect(v.x, v.y, v.w, v.h);
    g.clip();
    // (the thermal view's picture under it: the video area left transparent — the composite puts the picture under these pixels)
    if (video) g.clearRect(v.x, v.y, v.w, v.h);
    // the sky, cold (a little warmer down to the horizon)
    const sky = g.createLinearGradient(0, v.y, 0, v.y + v.h);
    sky.addColorStop(0, hot(0.03));
    sky.addColorStop(1, hot(0.14));
    g.fillStyle = sky;
    if (!video) g.fillRect(v.x, v.y, v.w, v.h);
    // the ground under the terrain's ridge (or the level horizon where not sampled yet), warmer nearer
    const cols = 96;
    g.beginPath();
    g.moveTo(v.x, v.y + v.h);
    for (let i = 0; i <= cols; i++) {
      const az = los.az + (i / cols - 0.5) * (v.w / k);
      const b = (((((d.heading + az) / (2 * Math.PI)) * RIDGE_BINS) % RIDGE_BINS) + RIDGE_BINS) % RIDGE_BINS;
      const el = this.ridge[Math.floor(b)]!;
      const e = Number.isFinite(el) ? el : -Math.acos(EARTH_R / (EARTH_R + Math.max(d.alt, 1)));
      g.lineTo(v.x + (i / cols) * v.w, cy - (e - los.el) * k);
    }
    g.lineTo(v.x + v.w, v.y + v.h);
    g.closePath();
    const gr = g.createLinearGradient(0, cy - 0.05 * k, 0, v.y + v.h);
    gr.addColorStop(0, hot(0.36));
    gr.addColorStop(1, hot(0.56));
    g.fillStyle = gr;
    if (!video) g.fill();
    // the tracks: hot spots (the thermal view draws its own: their gates alone here)
    for (const K of d.fcr?.contacts ?? []) {
      const rg = Math.hypot(K.x, K.y, K.dz);
      const az = Math.atan2(K.x, K.y) - los.az,
        el = Math.atan2(K.dz, Math.hypot(K.x, K.y)) - los.el;
      const x = cx + az * k,
        y = cy - el * k;
      if (x < v.x - 40 || x > v.x + v.w + 40 || y < v.y - 40 || y > v.y + v.h + 40 || rg < 1) continue;
      const size = Math.max((K.air ? 14 : 120) / rg, 0.0006) * k;
      g.fillStyle = hot(0.97);
      if (video) {
      } else if (K.air) {
        g.beginPath();
        g.ellipse(x, y, Math.max(size, 2.5), Math.max(size * 0.4, 1.5), 0, 0, 2 * Math.PI);
        g.fill();
        // (its exhaust's glow)
        g.globalAlpha = 0.35;
        g.beginPath();
        g.arc(x, y, Math.max(size, 2.5) * 2.4, 0, 2 * Math.PI);
        g.fill();
        g.globalAlpha = 1;
      } else g.fillRect(x - Math.max(size, 4), y - Math.max(size * 0.18, 1.5), 2 * Math.max(size, 4), Math.max(size * 0.36, 3));
      if (K.locked) {
        // (the tracking gates: four corners)
        const q = Math.max(size * 2.6, 16),
          L = q * 0.45;
        g.strokeStyle = C.white;
        g.lineWidth = 2.5;
        g.beginPath();
        for (const [sx, sy] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const) {
          g.moveTo(x + sx * q, y + sy * (q - L));
          g.lineTo(x + sx * q, y + sy * q);
          g.lineTo(x + sx * (q - L), y + sy * q);
        }
        g.stroke();
      }
    }
    // the grain of a real sensor (a pattern made once)
    if (!this.grain) {
      this.grain = new OffscreenCanvas(64, 64);
      const q = this.grain.getContext("2d")!;
      const im = q.createImageData(64, 64);
      for (let i = 0; i < im.data.length; i += 4) {
        const c = Math.floor(Math.random() * 255);
        im.data[i] = im.data[i + 1] = im.data[i + 2] = c;
        im.data[i + 3] = 22;
      }
      q.putImageData(im, 0, 0);
    }
    const pat = g.createPattern(this.grain, "repeat");
    if (pat && !video) {
      g.fillStyle = pat;
      g.fillRect(v.x, v.y, v.w, v.h);
    }
    g.restore();
    // the frame, the reticle (open in its centre), the figures
    g.strokeStyle = C.frame;
    g.lineWidth = 2;
    g.strokeRect(v.x, v.y, v.w, v.h);
    g.strokeStyle = C.green;
    g.lineWidth = 2;
    g.beginPath();
    for (const [a, b] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      g.moveTo(cx + a * 14, cy + b * 14);
      g.lineTo(cx + a * 46, cy + b * 46);
    }
    g.stroke();
    const sgn = (a: number, p: string, n: string) => `${String(Math.round(Math.abs(a / D))).padStart(3, "0")}${a >= 0 ? p : n}`;
    this.text(
      `EOTS  ${E.zoom.toFixed(E.zoom < 2 ? 1 : 0)}°  ${this.eotsMode()}  ${E.gaze ? "GAZE" : E.slew ? "SLEW" : E.point ? "PT TRK" : E.slave ? "SLAVE" : "BORE"}`,
      v.x + 12,
      v.y + 20,
      C.green,
      20,
      "left",
      true,
    );
    this.text(`AZ ${sgn(los.az, "R", "L")}  EL ${sgn(los.el, "U", "D")}`, v.x + v.w - 12, v.y + 20, C.green, 20, "right", true);
    // (the view's angles — Sam, 2 Dec 2026: « rajouter l'angle de vue, la distance, le nom de l'objet, les données techniques »: the line of
    // sight's true bearing and depression, the field and its magnification against the widest)
    const brg = ((((d.heading + los.az) / D) % 360) + 360) % 360;
    this.text(
      `BRG ${String(Math.round(brg)).padStart(3, "0")}°  FOV ${E.zoom.toFixed(E.zoom < 2 ? 1 : 0)}°  ×${(30 / E.zoom).toFixed(1)}`,
      v.x + v.w - 12,
      v.y + 44,
      C.green,
      18,
      "right",
      true,
    );
    // (what it looks at: the lock's name, its identity, its range, its height, heading, speed and closure — or the ground point tracked: its
    // range, its height, its place)
    const lk = d.fcr?.lock;
    const U = this.u;
    const lines: string[] = [];
    if (lk && !E.point && !E.slew) {
      lines.push(`${E.slave ? "PT TRK" : "BORE"}  ${lk.name.slice(0, 18)}  ${lk.iff.toUpperCase()}`);
      lines.push(
        `R ${U.dist(lk.range).toFixed(1)} ${U.distName}  ALT ${U.fAlt(lk.alt)}  HDG ${String(Math.round((((lk.hdg / D) % 360) + 360) % 360)).padStart(3, "0")}°  GS ${U.fSpd(lk.gs)}  VC ${U.fSpd(lk.closure)}`,
      );
    } else if (E.point) {
      const P = E.point;
      const n = (P.lat - d.lat) * D * EARTH_R,
        e = (P.lon - d.lon) * D * EARTH_R * Math.cos(d.lat * D);
      lines.push(`PT TRK  GROUND`);
      lines.push(
        `R ${U.dist(Math.hypot(e, n)).toFixed(1)} ${U.distName}  ELEV ${U.fAlt(P.h)}  ${Math.abs(P.lat).toFixed(4)}°${P.lat >= 0 ? "N" : "S"} ${Math.abs(P.lon).toFixed(4)}°${P.lon >= 0 ? "E" : "W"}`,
      );
    } else lines.push(E.gaze ? "GAZE · SEE-THROUGH" : E.slew ? "SLEW" : los.lock ? "PT TRK" : "BORESIGHT");
    lines.forEach((t, i) => this.text(t, v.x + 12, v.y + v.h - 18 - (lines.length - 1 - i) * 24, C.green, i === 0 ? 20 : 17, "left", true));
    // the DAS's band: all round, the nose in its middle
    const b = { x: r.x + 10, y: r.y + r.h - band - 8, w: r.w - 20, h: band };
    g.fillStyle = "#04080a";
    g.fillRect(b.x, b.y, b.w, b.h);
    g.strokeStyle = C.frame;
    g.strokeRect(b.x, b.y, b.w, b.h);
    const bk = b.w / (2 * Math.PI);
    const by = b.y + b.h * 0.58;
    const elK = b.h / (50 * D);
    g.strokeStyle = "#3a4a40";
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i <= 180; i++) {
      const az = (i / 180 - 0.5) * 2 * Math.PI;
      const bin = (((((d.heading + az) / (2 * Math.PI)) * RIDGE_BINS) % RIDGE_BINS) + RIDGE_BINS) % RIDGE_BINS;
      const el = this.ridge[Math.floor(bin)]!;
      const y = by - (Number.isFinite(el) ? el : 0) * elK;
      if (i) g.lineTo(b.x + az * bk + b.w / 2, y);
      else g.moveTo(b.x, y);
    }
    g.stroke();
    for (let a = -180; a <= 180; a += 30) {
      const x = b.x + b.w / 2 + a * D * bk;
      g.strokeStyle = a === 0 ? C.green : C.dim;
      g.beginPath();
      g.moveTo(x, b.y + b.h - 10);
      g.lineTo(x, b.y + b.h);
      g.stroke();
    }
    // (the EOTS's field in the band)
    g.strokeStyle = C.green;
    g.strokeRect(b.x + b.w / 2 + (los.az - fov / 2) * bk, b.y + 4, Math.max(fov * bk, 3), b.h - 8);
    const dot = (x: number, y: number, dz: number, col: string, size: number) => {
      const az = Math.atan2(x, y),
        el = Math.atan2(dz, Math.hypot(x, y));
      g.fillStyle = col;
      g.beginPath();
      g.arc(b.x + b.w / 2 + az * bk, Math.max(b.y + 6, Math.min(b.y + b.h - 6, by - el * elK)), size, 0, 2 * Math.PI);
      g.fill();
    };
    for (const K of d.das ?? []) dot(K.x, K.y, K.dz, symColour({ kind: "air", side: K.iff as SymSide }), 3);
    for (const M of d.missiles ?? []) {
      dot(M.x, M.y, M.dz, M.atUs ? C.red : C.amber, M.atUs ? 6 : 4);
      if (M.atUs) {
        const az = Math.atan2(M.x, M.y);
        this.text("MSL", b.x + b.w / 2 + az * bk, b.y + 12, C.red, 16, "center", true);
      }
    }
    // (the flares: hot points the DAS sees all round — PLAN-RADAR-AAA RD8a)
    for (const q of d.decoys ?? []) if (q.kind === "flare" && q.age < 5) dot(q.x, q.y, q.dz, PAL.flare, 3.5);
    this.text("DAS", b.x + 8, b.y + 14, C.grey, 16, "left", true);
  }

  // ---- W13d: the attack, the radar warning, the DAS, the datalink

  /** A plan view's scope heading up (W13d): its rings, the nose's tick; x right, y ahead [m] to the screen. */
  private planScope(cx: number, cy: number, R: number, range: number, rings: number[], label: (f: number) => string) {
    const g = this.g;
    g.strokeStyle = C.dim;
    g.lineWidth = 1.5;
    for (const f of rings) {
      g.beginPath();
      g.arc(cx, cy, R * f, 0, 2 * Math.PI);
      g.stroke();
      this.text(label(f), cx + R * f * Math.SQRT1_2 + 4, cy + R * f * Math.SQRT1_2 + 4, C.grey, 16);
    }
    g.beginPath();
    for (let a = 0; a < 360; a += 30) {
      const s = Math.sin(a * D),
        c = Math.cos(a * D);
      g.moveTo(cx + s * R * 0.94, cy - c * R * 0.94);
      g.lineTo(cx + s * R, cy - c * R);
    }
    g.stroke();
    // (the craft at the centre, its nose up)
    g.strokeStyle = C.white;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx, cy - 12);
    g.lineTo(cx, cy + 10);
    g.moveTo(cx - 10, cy);
    g.lineTo(cx + 10, cy);
    g.moveTo(cx - 5, cy + 9);
    g.lineTo(cx + 5, cy + 9);
    g.stroke();
    return (x: number, y: number) => ({ px: cx + (x / range) * R, py: cy - (y / range) * R });
  }

  /** (W13d) the labels drawn on the page being drawn: a new one over another is left out (a group of units, a formation) */
  private labels: PcdRect[] = [];
  /** A label beside a symbol: moved down a line or three when it would overlap one already drawn (a group of units, a formation —
   *  everything seen, Sam), left out past that unless `force` (the lock's, always drawn where it belongs). */
  private label(t: string, x: number, y: number, colour: string, size: number, force = false) {
    const w = t.length * size * 0.55;
    const free = (by: number) =>
      !this.labels.some((b) => b.x < x + w && x < b.x + b.w && b.y < by - size / 2 + size && by - size / 2 < b.y + b.h);
    let at: number | null = null;
    for (let k = 0; k < 4 && at === null; k++) if (free(y + k * size * 1.05)) at = y + k * size * 1.05;
    if (at === null && !force) return;
    at ??= y;
    this.labels.push({ x, y: at - size / 2, w, h: size });
    this.text(t, x, at, colour, size);
  }

  /** (W14f) The SPIs on a map: a square with a cross, ours green, the team's magenta, « SPI » and whose. `at` its place on the screen. */
  private spiMarks(d: PcdData, at: (lat: number, lon: number) => [number, number]) {
    const g = this.g;
    for (const S of d.spis ?? []) {
      const [x, y] = at(S.lat, S.lon);
      const col = S.own ? K.TONE.ok : K.TONE.team;
      g.strokeStyle = col;
      g.lineWidth = 2.5;
      g.strokeRect(x - 10, y - 10, 20, 20);
      g.beginPath();
      g.moveTo(x - 17, y);
      g.lineTo(x + 17, y);
      g.moveTo(x, y - 17);
      g.lineTo(x, y + 17);
      g.stroke();
      this.text(`SPI ${S.own ? "" : S.by.toUpperCase().slice(0, 8)}`.trim(), x + 14, y + 18, col, 14, "left", true);
    }
  }

  /** (W14i) The pages that draw their own head (pcd-kit's): ATK, RWR, DAS, LINK, TEAM, TRK, SYS; the EOTS (its video) and the OBC keep theirs. */
  private static readonly OWN_HEAD: ReadonlySet<PcdPage> = new Set(["ATK", "RWR", "DAS", "LINK", "TEAM", "TRK", "SYS", "EOTS", "OBC"]);

  /** (W14i) An older page's common head (its name, its states in chips, its data on the right): the rect left for its body. */
  private legacyHead(page: PcdPage, r: PcdRect, d: PcdData): PcdRect {
    if (Pcd.OWN_HEAD.has(page)) return r;
    const U = this.u;
    type St = { text: string; tone: K.Tone; filled?: boolean };
    let st: St[] = [];
    let right = "";
    let rightTone: K.Tone = "data";
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    switch (page) {
      case "TSD":
        st = [
          { text: `${this.range} ${U.distName}`, tone: "info", filled: false },
          ...(this.declutter ? [{ text: "DCLT", tone: "caution" as const, filled: false }] : []),
        ];
        right = `${(d.tracks ?? []).filter((t) => t.iff === "hostile").length} HOSTILE · ${(d.tracks ?? []).length} TRK`;
        rightTone = "idle";
        break;
      case "FCR": {
        const F = d.fcr;
        st = F
          ? [
              { text: F.mode, tone: "info" },
              { text: `${this.fcrRange} ${U.distName}`, tone: "info", filled: false },
            ]
          : [{ text: "STBY", tone: "idle", filled: false }];
        break;
      }
      case "SMS": {
        const A = d.arms;
        st = [A?.live ? { text: "MASTER ARM", tone: "ok" } : { text: "SAFE", tone: "idle", filled: false }];
        right = A ? (STORE_NAME[A.sel as keyof typeof STORE_NAME] ?? A.sel.toUpperCase()) : "";
        rightTone = "info";
        break;
      }
      case "AP": {
        const A = d.ap;
        const on = A.alt !== null || A.hdg !== null;
        st = [
          on ? { text: "AP", tone: "ok" } : { text: "AP OFF", tone: "idle", filled: false },
          ...(A.spd !== null ? [{ text: "A/THR", tone: "ok" as const }] : []),
          ...(d.apMode?.order ? [{ text: d.apMode.order, tone: "info" as const, filled: false }] : []),
          ...(d.route?.l ? [{ text: "LNAV", tone: "team" as const, filled: false }] : []),
        ];
        break;
      }
      case "MSN": {
        const M = d.msn;
        st = M
          ? [
              {
                text: M.status === "won" ? "WON" : M.status === "failed" ? "FAILED" : "FLYING",
                tone: M.status === "won" ? "ok" : M.status === "failed" ? "warning" : "info",
              },
            ]
          : [{ text: d.lesson ? "LESSON" : "NO MISSION", tone: d.lesson ? "info" : "idle", filled: !!d.lesson }];
        if (M)
          right = `${Math.floor(M.t / 60)}:${String(Math.floor(M.t % 60)).padStart(2, "0")}${M.limit ? ` / ${Math.floor(M.limit / 60)}:${String(Math.floor(M.limit % 60)).padStart(2, "0")}` : ""}`;
        break;
      }
      case "FCS":
        st = [
          { text: `${d.g.toFixed(1)} G`, tone: d.g > 7 ? "caution" : "data", filled: false },
          { text: `α ${((d.alpha * 180) / Math.PI).toFixed(1)}°`, tone: "data", filled: false },
        ];
        break;
      case "ENG":
        st = [
          { text: `THR ${pct(d.throttle)}`, tone: "data", filled: false },
          ...(d.ab > 0.05 ? [{ text: "AB", tone: "caution" as const }] : []),
        ];
        right = `${Math.round(d.thrust / 1000)} KN`;
        break;
      case "FUEL": {
        const low = d.fuel < 0.2 * d.fuelFull;
        st = [low ? { text: "LOW FUEL", tone: "caution" } : { text: pct(d.fuel / Math.max(d.fuelFull, 1)), tone: "ok", filled: false }];
        right = `${Math.round(d.fuel).toLocaleString("en")} KG`;
        break;
      }
      case "STOVL":
        st = [d.stovl?.on ? { text: d.stovl.hover ? "HOVER" : "STOVL", tone: "info" } : { text: "CTOL", tone: "idle", filled: false }];
        break;
      case "ICAWS": {
        const n = (l: string) => d.alerts.filter((a) => a.level === l).length;
        st = [
          { text: `WARN ${n("warning")}`, tone: n("warning") ? "warning" : "idle", filled: !!n("warning") },
          { text: `CAUT ${n("caution")}`, tone: n("caution") ? "caution" : "idle", filled: !!n("caution") },
          { text: `ADV ${n("advisory")}`, tone: n("advisory") ? "data" : "idle", filled: false },
        ];
        break;
      }
      case "CNI":
      case "ADI":
      case "CKL":
        break;
    }
    const top = K.head(this.g, r, page, st, right, rightTone);
    return { x: r.x, y: top - 4, w: r.w, h: r.y + r.h - (top - 4) };
  }

  /** A blink at 2 Hz (a launch's symbol, a missile at us). */
  private blink() {
    return Math.floor(performance.now() / 250) % 2 === 0;
  }

  /** (W13d) The air-to-ground attack (ATK) — Sam: « il faut tout voir sur l'ATK, les pistes, les objets… tout », « avec des toggles pour ce
   *  qu'on veut voir » —: a map of the ground ahead heading up, each layer shown or hidden by its button (ATK_LAYERS): the relief, the
   *  airfields and their runways at scale, the convoys' roads, the ground units and ships (the lock ringed, wrecks dim), the aircraft, the
   *  threats' reach (a site's missile, a gun's rounds), the weapons (the aim and the bomb's reach along the line to it, the fall point, the
   *  bombs falling to their aim, the missiles, the craters), the EOTS's line of sight and point, the craft's trace and path, the names; its
   *  range automatic (the aim and the fall point in it) or chosen (RNG −/+, the wheel). Beside: the weapon, the solution released now — in
   *  range or not, its time of fall, how much closer, where to steer. */
  private atk(r: PcdRect, d: PcdData) {
    const g = this.g;
    const A = d.attack?.() ?? null;
    const U = this.u;
    const L = this.atkShow;
    const jsm = A?.weapon === "jsm";
    const left = A ? (jsm ? A.stores.jsm : A.stores.jdam) : 0;
    const aim = A?.aim ?? null;
    K.head(
      g,
      r,
      "ATK",
      A
        ? [
            { text: `${jsm ? "JSM" : "GBU-32"} ×${left}`, tone: left > 0 ? "info" : "caution", filled: false },
            { text: A.live ? "ARM" : "SAFE", tone: A.live ? "ok" : "idle" },
          ]
        : [{ text: "NO FIGHT", tone: "idle", filled: false }],
      `${d.tot != null ? `TOT ${mmss(d.tot)} · ` : ""}${aim ? `${aim.src === "lock" ? "TGT" : "EOTS PT"} ${aim.name.slice(0, 16)}` : A ? "CCIP · NO TARGET" : ""}`,
      aim ? (aim.src === "lock" ? "warning" : "ok") : "idle",
    );
    // the map's frame: the layers' buttons over it, two rows; the craft low in it, heading up
    const wide = r.w > 700;
    const pw = wide ? r.w * 0.62 : r.w;
    const mx = r.x + 6,
      mw = pw - 12;
    const bh = 28;
    const by = r.y + 52;
    const top = by + 2 * bh + 6,
      foot = r.y + r.h - (wide ? 8 : 104);
    const want = Math.max(aim?.range ?? 0, A?.fall?.range ?? 0, 4000) * 1.08;
    this.atkAuto = RANGES.find((k) => k * U.distM >= want) ?? RANGES.at(-1)!;
    const rngU = this.atkRange || this.atkAuto;
    const cx = mx + mw / 2,
      cy = top + (foot - top) * 0.8;
    const px = ((cy - top) * 0.96) / (rngU * U.distM);
    const where = (lat: number, lon: number): [number, number] => {
      const e = (lon - d.lon) * D * EARTH_R * Math.cos(d.lat * D),
        n = (lat - d.lat) * D * EARTH_R;
      const c = Math.cos(d.heading),
        s = Math.sin(d.heading);
      return [cx + (e * c - n * s) * px, cy - (e * s + n * c) * px];
    };
    g.save();
    g.beginPath();
    g.rect(mx, top, mw, foot - top);
    g.clip();
    g.fillStyle = "#030709";
    g.fillRect(mx, top, mw, foot - top);
    // (the relief, north up, turned heading up about the craft)
    const RF = this.atkRelief;
    if (L.RELIEF && RF && d.ground) {
      const e0 = (RF.lon - d.lon) * D * EARTH_R * Math.cos(d.lat * D),
        n0 = (RF.lat - d.lat) * D * EARTH_R;
      g.save();
      g.translate(cx, cy);
      g.rotate(-d.heading);
      g.imageSmoothingEnabled = true;
      g.drawImage(RF.canvas, (e0 - RF.half) * px, -(n0 + RF.half) * px, 2 * RF.half * px, 2 * RF.half * px);
      g.restore();
    }
    // (the range's rings, its figures)
    g.strokeStyle = C.dim;
    g.lineWidth = 1.5;
    for (const f of [0.25, 0.5, 0.75, 1]) {
      g.beginPath();
      g.arc(cx, cy, (cy - top) * 0.96 * f, 0, 2 * Math.PI);
      g.stroke();
      this.text(
        String(+(f * rngU).toFixed(2)),
        cx + (cy - top) * 0.96 * f * Math.SQRT1_2 + 4,
        cy - (cy - top) * 0.96 * f * Math.SQRT1_2,
        C.grey,
        15,
      );
    }
    const line = (pts: { lat: number; lon: number }[], colour: string, w: number, dash: number[] = []) => {
      if (pts.length < 2) return;
      g.strokeStyle = colour;
      g.lineWidth = w;
      g.setLineDash(dash);
      g.beginPath();
      pts.forEach((p, k) => {
        const [x, y] = where(p.lat, p.lon);
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
      g.setLineDash([]);
    };
    // (the convoys' roads)
    if (L.ROADS) for (const road of A?.roads ?? []) line(road, "rgba(200, 170, 110, 0.75)", 3);
    // (the airfields: their runways at scale, their codes)
    if (L.FIELDS)
      drawFields(
        g,
        (d.world ?? []).filter((f) => fieldShown(f, rngU * U.distM)),
        { at: (la, lo) => where(la, lo), mpp: 1 / px, k: 2, labels: L.NAMES, box: { x: mx, y: top, w: mw, h: foot - top } },
      );
    // (the craft's trace and the path ahead)
    if (L.TRAIL) {
      line(d.trail ?? [], "rgba(95, 210, 255, 0.55)", 3);
      line(d.pred ?? [], "rgba(255, 255, 255, 0.75)", 2, [10, 8]);
    }
    this.labels = [];
    // (the threats' reach: a site's missile, a gun's rounds — red, dashed; a mission's SAM circles too)
    if (L.THREAT) {
      for (const t of A?.targets ?? [])
        if (t.reach > 0) {
          const [x, y] = where(t.lat, t.lon);
          g.strokeStyle = "rgba(255, 74, 58, 0.8)";
          g.lineWidth = 2.5;
          g.setLineDash([10, 8]);
          g.beginPath();
          g.arc(x, y, Math.max(t.reach * px, 5), 0, 2 * Math.PI);
          g.stroke();
          g.setLineDash([]);
        }
      for (const m of d.marks ?? [])
        if (m.kind === "threat") {
          const [x, y] = where(m.lat, m.lon);
          g.strokeStyle = "rgba(255, 74, 58, 0.6)";
          g.lineWidth = 2;
          g.setLineDash([6, 8]);
          g.beginPath();
          g.arc(x, y, Math.max(m.r * px, 5), 0, 2 * Math.PI);
          g.stroke();
          g.setLineDash([]);
        }
    }
    // (the craters)
    if (L.WPN) {
      g.strokeStyle = "rgba(170, 170, 170, 0.7)";
      g.lineWidth = 1.5;
      for (const k of A?.craters ?? []) {
        const [x, y] = where(k.lat, k.lon);
        g.beginPath();
        g.arc(x, y, Math.max(4, 8 * px), 0, 2 * Math.PI);
        g.stroke();
      }
    }
    // (the ground units and ships: hostile, the lock ringed, a wreck dim — the lock's name first, each other where it fits)
    if (L.UNITS)
      for (const t of [...(A?.targets ?? [])].sort((a, b) => Number(b.locked) - Number(a.locked))) {
        const [x, y] = where(t.lat, t.lon);
        g.globalAlpha = t.alive ? 1 : 0.4;
        drawSym(g, x, y, { kind: t.kind === "ship" ? "sea" : "ground", side: t.alive ? "hostile" : "dead", locked: t.locked }, 9, 2.5);
        // (a touch selects it — the one selection of every screen, the wheel's, TARS's; a second locks it)
        if (t.alive) this.symHit(x, y, t.id);
        if (L.NAMES && t.alive) this.label(t.name.slice(0, 14), x + 12, y - 11, C.red, 15, t.locked);
        const tag = t.alive ? this.tagOf(d, t.id) : "";
        if (tag) this.text(`→ ${tag}`, x + 12, y + 12, C.cyan, 14, "left", true);
        g.globalAlpha = 1;
      }
    // (the aircraft about: the radar's and the datalink's — friends, the flight's members, bandits)
    if (L.AIR) {
      const c = Math.cos(d.heading),
        s = Math.sin(d.heading);
      for (const T of d.tracks ?? []) {
        if (!T.air) continue;
        const x = cx + (T.e * c - T.n * s) * px,
          y = cy - (T.e * s + T.n * c) * px;
        const side = T.iff as SymSide;
        drawSym(
          g,
          x,
          y,
          {
            kind: "air",
            side,
            state: T.datalink ? "datalink" : "firm",
            colour: T.colour,
            trk: T.hdg === null ? null : T.hdg - d.heading,
            locked: T.locked,
          },
          10,
          2.5,
        );
        this.symHit(x, y, T.id);
        if (L.NAMES) this.label(T.name.slice(0, 10), x + 13, y - 12, T.colour ?? symColour({ kind: "air", side }), 15);
      }
    }
    if (L.EOTS) this.spiMarks(d, where);
    // (the EOTS's line of sight from the craft, and the point it tracks)
    const V = this.eotsView;
    if (L.EOTS && V && performance.now() - V.at < 3000) {
      const k = (cy - top) * 2;
      g.strokeStyle = "rgba(77, 255, 122, 0.7)";
      g.lineWidth = 1.5;
      g.setLineDash([4, 6]);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.sin(V.hdg - d.heading) * k, cy - Math.cos(V.hdg - d.heading) * k);
      g.stroke();
      g.setLineDash([]);
    }
    if (L.EOTS && this.eots.point) {
      const [x, y] = where(this.eots.point.lat, this.eots.point.lon);
      g.strokeStyle = C.green;
      g.lineWidth = 2;
      g.strokeRect(x - 9, y - 9, 18, 18);
      g.beginPath();
      g.moveTo(x - 16, y);
      g.lineTo(x + 16, y);
      g.moveTo(x, y - 16);
      g.lineTo(x, y + 16);
      g.stroke();
    }
    if (L.WPN && A) {
      // (the line to the aim, the bomb's reach along it — green —, the aim's diamond)
      if (aim) {
        const [ax, ay] = where(aim.lat, aim.lon);
        g.strokeStyle = C.white;
        g.lineWidth = 1.5;
        g.setLineDash([8, 8]);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(ax, ay);
        g.stroke();
        g.setLineDash([]);
        const Rc = A.reach;
        if (Rc?.rMin != null && Rc.rMax != null && !jsm) {
          const ux = (ax - cx) / Math.max(aim.range * px, 1e-6),
            uy = (ay - cy) / Math.max(aim.range * px, 1e-6);
          const far = Math.min(Rc.rMax, rngU * U.distM * 2) * px;
          g.strokeStyle = "rgba(77, 255, 122, 0.55)";
          g.lineWidth = 10;
          g.beginPath();
          g.moveTo(cx + ux * Rc.rMin * px, cy + uy * Rc.rMin * px);
          g.lineTo(cx + ux * far, cy + uy * far);
          g.stroke();
        }
        // (W14e — the release point: where the reach begins on the line — a bar across it)
        if (Rc?.rMax != null && aim.range > Rc.rMax && !jsm) {
          const ux = (ax - cx) / Math.max(aim.range * px, 1e-6),
            uy = (ay - cy) / Math.max(aim.range * px, 1e-6);
          const rx = cx + ux * Rc.rMax * px,
            ry = cy + uy * Rc.rMax * px;
          g.strokeStyle = C.green;
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(rx - uy * 14, ry + ux * 14);
          g.lineTo(rx + uy * 14, ry - ux * 14);
          g.stroke();
          this.text("REL", rx + 16, ry, C.green, 14, "left", true);
        }
        g.strokeStyle = aim.src === "lock" ? C.red : C.green;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(ax, ay - 14);
        g.lineTo(ax + 14, ay);
        g.lineTo(ax, ay + 14);
        g.lineTo(ax - 14, ay);
        g.closePath();
        g.stroke();
      }
      // (the fall point: where it would fall unguided — a ringed cross)
      if (A.fall) {
        const [x, y] = where(A.fall.lat, A.fall.lon);
        g.strokeStyle = C.yellow;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 8, 0, 2 * Math.PI);
        g.moveTo(x - 14, y);
        g.lineTo(x + 14, y);
        g.moveTo(x, y - 14);
        g.lineTo(x, y + 14);
        g.stroke();
      }
      // (the bombs falling: a dot, a line to their aim, their time to go)
      for (const b of A.bombs) {
        const [x, y] = where(b.lat, b.lon);
        const tx = x + (b.ax - b.x) * px,
          ty = y - (b.ay - b.y) * px;
        g.strokeStyle = C.cyan;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(tx, ty);
        g.stroke();
        g.fillStyle = C.cyan;
        g.beginPath();
        g.arc(x, y, 5, 0, 2 * Math.PI);
        g.fill();
        this.text(`${Math.ceil(b.tti)}`, x + 10, y + 12, C.cyan, 18, "left", true);
      }
    }
    // (the missiles in flight: ours with their time to go, theirs red)
    if (L.WPN)
      for (const m of d.msls ?? []) {
        if (m.end) continue;
        const x = cx + m.x * px,
          y = cy - m.y * px;
        drawSym(g, x, y, { kind: "missile", side: m.red ? "hostile" : "friend", trk: m.trk, atUs: m.atUs }, 9, 2);
        if (!m.red && m.tti !== null) this.text(`${Math.ceil(m.tti)}`, x + 10, y + 12, C.cyan, 18, "left", true);
      }
    // (the craft, its nose up)
    g.strokeStyle = C.white;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx, cy - 12);
    g.lineTo(cx, cy + 10);
    g.moveTo(cx - 10, cy);
    g.lineTo(cx + 10, cy);
    g.moveTo(cx - 5, cy + 9);
    g.lineTo(cx + 5, cy + 9);
    g.stroke();
    this.text(`RNG ${rngU} ${U.distName}${this.atkRange ? "" : " AUTO"}`, mx + mw - 8, foot - 14, C.grey, 16, "right", true);
    g.restore();
    g.strokeStyle = C.frame;
    g.lineWidth = 1.5;
    g.strokeRect(mx, top, mw, foot - top);
    // the layers' buttons: lit when shown, a touch each
    const per = Math.ceil(ATK_LAYERS.length / 2);
    const bw = mw / per;
    ATK_LAYERS.forEach((ly, i) => {
      const b = { x: mx + (i % per) * bw + 2, y: by + Math.floor(i / per) * bh + 1, w: bw - 4, h: bh - 4 };
      this.button(this.drawSlot, b, ly, L[ly] ? C.cyan : null, () => this.atkToggle(ly), 15);
    });
    if (!A) {
      this.text("A MISSION OR A FIGHT ARMS THE BOMBS", wide ? r.x + pw + 16 : r.x + 20, wide ? r.y + 80 : foot + 30, C.grey, 18, "left");
      return;
    }
    // the solution: in reach or not, its time of fall, what to do
    const sx = wide ? r.x + pw + 16 : r.x + 20,
      sy = wide ? r.y + 70 : foot + 16,
      sw = wide ? r.w - pw - 32 : r.w - 40;
    const rows: [string, string, number][] = [];
    if (jsm) {
      rows.push([aim?.src === "lock" ? "JSM · SHIP LOCKED" : "JSM · LOCK A SHIP", aim?.src === "lock" ? C.green : C.yellow, 22]);
      if (aim)
        rows.push([
          `R ${U.dist(aim.range).toFixed(1)} ${U.distName}  BRG ${String(Math.round(aim.brg / D) % 360).padStart(3, "0")}°`,
          C.white,
          20,
        ]);
    } else if (!aim) {
      rows.push(["NO AIM — LOCK A UNIT", C.yellow, 22]);
      rows.push(["OR DESIGNATE WITH THE EOTS", C.grey, 18]);
      if (A.fall) rows.push([`CCIP ${U.dist(A.fall.range).toFixed(1)} ${U.distName}`, C.yellow, 20]);
    } else {
      const S = A.sol,
        Rc = A.reach;
      const inR = !!S?.inReach;
      rows.push([inR ? "IN RNG" : left > 0 ? "OUT RNG" : "NO STORES", inR ? C.green : C.amber, 34]);
      rows.push([
        `R ${U.dist(aim.range).toFixed(1)} ${U.distName}  BRG ${String(Math.round(aim.brg / D) % 360).padStart(3, "0")}°`,
        C.white,
        20,
      ]);
      if (S) rows.push([`TOF ${Math.round(S.tof)} S${inR ? "" : `  MISS ${U.fLen(S.miss, 0)}`}`, inR ? C.white : C.amber, 20]);
      if (Rc?.rMax != null && Rc.rMin != null) {
        rows.push([`RMAX ${U.dist(Rc.rMax).toFixed(1)}  RMIN ${U.dist(Rc.rMin).toFixed(1)} ${U.distName}`, C.grey, 18]);
        if (aim.range > Rc.rMax) rows.push([`CLOSE ${U.dist(aim.range - Rc.rMax).toFixed(1)} ${U.distName}`, C.amber, 22]);
        else if (aim.range < Rc.rMin) rows.push([`TOO CLOSE · OPEN ${U.dist(Rc.rMin - aim.range).toFixed(1)}`, C.amber, 22]);
      } else if (left > 0) rows.push(["OUT OF REACH (BEHIND)", C.amber, 20]);
      const off = Math.atan2(aim.x, aim.y) / D;
      if (Math.abs(off) > 2) rows.push([`STEER ${off > 0 ? "R" : "L"} ${Math.round(Math.abs(off))}°`, C.cyan, 20]);
      // (W14e — the time to release: the farthest point of reach met at our ground speed)
      if (Rc?.rMax != null && aim.range > Rc.rMax && d.gs > 30)
        rows.push([`REL IN ${Math.round((aim.range - Rc.rMax) / d.gs)} S`, C.green, 22]);
    }
    if (A.bombs.length) rows.push([`${A.bombs.length} FALLING · ${Math.ceil(Math.min(...A.bombs.map((b) => b.tti)))} S`, C.cyan, 20]);
    const alive = A.targets.filter((t) => t.alive).length;
    rows.push([`UNITS ${alive} · DOWN ${A.targets.length - alive} · CRATERS ${A.craters.length}`, C.grey, 16]);
    let y = sy;
    for (const [t, c, size] of rows) {
      this.text(t, sx, y, c, size, "left", true);
      y += size + (wide ? 12 : 6);
    }
    // (the reach's bar — the dynamic zone: the range now against the nearest and the farthest)
    const Rc = A.reach;
    if (wide && aim && Rc?.rMax != null && Rc.rMin != null && !jsm) {
      const bx = sx + sw - 20,
        bt = y + 16,
        bb = r.y + r.h - 30;
      const top2 = Math.max(Rc.rMax, aim.range) * 1.15;
      const Y = (m: number) => bb - (m / top2) * (bb - bt);
      g.strokeStyle = C.frame;
      g.lineWidth = 2;
      g.strokeRect(bx - 8, bt, 16, bb - bt);
      g.fillStyle = "rgba(77, 255, 122, 0.5)";
      g.fillRect(bx - 8, Y(Rc.rMax), 16, Y(Rc.rMin) - Y(Rc.rMax));
      g.fillStyle = C.white;
      g.beginPath();
      g.moveTo(bx - 10, Y(aim.range));
      g.lineTo(bx - 26, Y(aim.range) - 8);
      g.lineTo(bx - 26, Y(aim.range) + 8);
      g.closePath();
      g.fill();
      this.text("RMAX", bx - 30, Y(Rc.rMax) - 12, C.grey, 14, "right");
      this.text("RMIN", bx - 30, Y(Rc.rMin) + 12, C.grey, 14, "right");
    }
  }

  /** (W13d) The radar warning (RWR, the ASQ-239's): the radars lighting us on a scope heading up — by gravity, not range: a launch on the
   *  inner ring (blinking), a track on the middle, a search outside —, each by its symbol (a site's type, F a fighter, SH a frigate, A a
   *  gun), the gravest in a diamond; beside, the list: what, its mode, its bearing, its range (fused), inside its weapon's reach. */
  private rwr(r: PcdRect, d: PcdData) {
    const g = this.g;
    const all = d.rwr ?? null;
    const list = (all ?? []).filter((e) => this.rwrSearch || e.mode !== "search");
    const worst = all?.[0]?.mode;
    const state = !all ? "NO FIGHT" : worst === "launch" ? "LAUNCH" : worst === "track" ? "LOCK" : worst === "search" ? "SEARCH" : "CLEAR";
    K.head(
      g,
      r,
      "RWR",
      [
        {
          text: state,
          tone: worst === "launch" ? "warning" : worst === "track" ? "caution" : worst === "search" ? "data" : all ? "ok" : "idle",
          filled: worst === "launch" ? this.blink() : !!worst,
        },
      ],
      `${all?.length ?? 0} EMITTER${(all?.length ?? 0) === 1 ? "" : "S"}`,
      "idle",
    );
    const wide = r.w > 700;
    const S = Math.min(wide ? r.w * 0.52 : r.w, r.h - 60);
    const cx = r.x + (wide ? S / 2 + 20 : r.w / 2),
      cy = r.y + 50 + S / 2;
    const R = S / 2 - 18;
    g.strokeStyle = C.dim;
    g.lineWidth = 1.5;
    for (const f of [0.33, 0.66, 1]) {
      g.beginPath();
      g.arc(cx, cy, R * f, 0, 2 * Math.PI);
      g.stroke();
    }
    g.beginPath();
    for (let a = 0; a < 360; a += 30) {
      g.moveTo(cx + Math.sin(a * D) * R * 0.92, cy - Math.cos(a * D) * R * 0.92);
      g.lineTo(cx + Math.sin(a * D) * R, cy - Math.cos(a * D) * R);
    }
    g.stroke();
    this.text("12", cx, cy - R - 10, C.grey, 16, "center");
    // (the craft at the centre)
    g.strokeStyle = C.white;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, cy - 8);
    g.lineTo(cx, cy + 8);
    g.moveTo(cx - 8, cy);
    g.lineTo(cx + 8, cy);
    g.stroke();
    const ring = { launch: 0.2, track: 0.5, search: 0.83 } as const;
    list.forEach((e, i) => {
      const k = ring[e.mode];
      const x = cx + Math.sin(e.brg) * R * k,
        y = cy - Math.cos(e.brg) * R * k;
      const col = e.mode === "launch" ? C.red : e.mode === "track" ? C.amber : C.yellow;
      if (e.mode === "launch" && !this.blink()) return;
      this.text(e.sym, x, y, col, 26, "center", true);
      // (a launch: its circle; the gravest: its diamond)
      g.strokeStyle = col;
      g.lineWidth = 2.5;
      if (e.mode === "launch") {
        g.beginPath();
        g.arc(x, y, 22, 0, 2 * Math.PI);
        g.stroke();
      }
      if (i === 0 && all?.[0] === e) {
        g.beginPath();
        g.moveTo(x, y - 28);
        g.lineTo(x + 28, y);
        g.lineTo(x, y + 28);
        g.lineTo(x - 28, y);
        g.closePath();
        g.stroke();
      }
    });
    if (!all) this.text("NOTHING HEARD", cx, cy + R * 0.66, C.grey, 18, "center");
    // the list
    if (!wide) return;
    const lx = r.x + S + 50,
      lw = r.x + r.w - 20 - lx;
    this.text("SYM  EMITTER          MODE     BRG    RNG", lx, r.y + 70, C.grey, 17, "left", true);
    const U = this.u;
    list.slice(0, Math.floor((r.h - 110) / 34)).forEach((e, i) => {
      const y = r.y + 104 + i * 34;
      const col = e.mode === "launch" ? C.red : e.mode === "track" ? C.amber : C.yellow;
      const brg = String(Math.round(((((d.heading + e.brg) / D) % 360) + 360) % 360) % 360).padStart(3, "0");
      this.text(e.sym, lx, y, col, 20, "left", true);
      this.text(e.name.slice(0, 16), lx + 60, y, C.white, 18);
      this.text(e.mode === "launch" ? "LAUNCH" : e.mode === "track" ? "TRACK" : "SEARCH", lx + lw * 0.52, y, col, 18, "left", true);
      this.text(`${brg}°`, lx + lw * 0.72, y, C.white, 18);
      this.text(`${U.dist(e.range).toFixed(0)}`, lx + lw - 40, y, e.range < e.lethal ? C.red : C.white, 18, "right", true);
      if (e.range < e.lethal) this.text("IN", lx + lw, y, C.red, 16, "right", true);
    });
    if (!list.length && all)
      this.text(all.length ? "SEARCH RADARS HIDDEN (SRCH)" : "NO RADAR ON US", lx, r.y + 104, C.green, 20, "left", true);
    // (W14c — a radar guiding a missile at us: the beam to fly and the chaff, its arrow on the scope)
    const m0 = (d.msls ?? [])
      .filter((m) => m.atUs && !m.end && (m.seeker ?? "radar") === "radar")
      .sort((a, b) => (a.tti ?? 99) - (b.tti ?? 99))[0];
    if (m0) {
      const cue = defenseCue(d.heading + Math.atan2(m0.x, m0.y), "radar", d.heading);
      K.arrow(g, cx, cy, cue.hdg - d.heading, R * 0.55, K.TONE.caution, 5);
      const by = r.y + r.h - 70;
      K.frame(g, lx - 8, by - 22, lw + 8, 56, K.TONE.caution);
      K.text(g, cue.text, lx, by, K.TONE.caution, 26, "left", true);
      if (m0.tti !== null)
        K.text(g, `TTI ${Math.ceil(m0.tti)} S`, lx + lw - 6, by, m0.tti < 8 ? K.TONE.warning : K.TONE.caution, 22, "right", true);
    }
  }

  /** (W13d) The DAS (the distributed aperture's six infrared eyes, all round): a plan heading up — the aircraft held by their heat, the
   *  missiles' motors (red: at us, blinking; their way), the flares —; beside, the missile warning: each one at us, its clock, its range,
   *  its time to go, decoyed or not, and the way to defend. */
  private das(r: PcdRect, d: PcdData) {
    const g = this.g;
    const U = this.u;
    const at = (d.msls ?? []).filter((m) => m.atUs && !m.end);
    K.head(
      g,
      r,
      "DAS",
      [
        at.length
          ? { text: `MISSILE ×${at.length}`, tone: "warning", filled: this.blink() }
          : { text: "MAWS CLEAR", tone: "ok", filled: false },
      ],
      `AIR ${(d.das ?? []).length} · FLARES ${(d.decoys ?? []).filter((q) => q.kind === "flare").length}`,
      "idle",
    );
    const wide = r.w > 700;
    const S = Math.min(wide ? r.w * 0.55 : r.w, r.h - 50);
    const cx = r.x + (wide ? S / 2 + 20 : r.w / 2),
      cy = r.y + 46 + S / 2;
    const R = S / 2 - 16;
    const range = 20_000;
    const P = this.planScope(cx, cy, R, range, [0.25, 0.5, 1], (f) => `${Math.round(U.dist(f * range))}`);
    // (the aircraft by their heat — no IFF of its own, the picture's)
    if (this.dasAir)
      for (const K of d.das ?? []) {
        if (Math.hypot(K.x, K.y) > range) continue;
        const q = P(K.x, K.y);
        g.fillStyle = symColour({ kind: "air", side: K.iff as SymSide });
        g.beginPath();
        g.arc(q.px, q.py, 5, 0, 2 * Math.PI);
        g.fill();
      }
    for (const q of d.decoys ?? []) {
      if (q.kind !== "flare" || Math.hypot(q.x, q.y) > range) continue;
      const p = P(q.x, q.y);
      this.decoyMark(p.px, p.py, "flare", q.age, 1);
    }
    // (the missiles the DAS holds: their way; at us blinking)
    for (const m of d.msls ?? []) {
      if (m.end || Math.hypot(m.x, m.y) > range * 1.2) continue;
      if (m.atUs && !this.blink()) continue;
      const q = P(m.x, m.y);
      drawSym(g, q.px, q.py, { kind: "missile", side: m.red ? "hostile" : "friend", trk: m.trk, atUs: m.atUs }, m.atUs ? 13 : 9, 2.5);
      if (m.atUs) {
        g.strokeStyle = C.red;
        g.lineWidth = 1.5;
        g.setLineDash([6, 6]);
        g.beginPath();
        g.moveTo(q.px, q.py);
        g.lineTo(cx, cy);
        g.stroke();
        g.setLineDash([]);
      }
    }
    if (!wide) return;
    // the missile warning
    const lx = r.x + S + 50;
    let y = r.y + 76;
    if (!at.length) {
      this.text("NO MISSILE AT US", lx, y, C.green, 22, "left", true);
      y += 40;
    }
    for (const m of at.slice(0, 5)) {
      const az = Math.atan2(m.x, m.y);
      const clock = ((Math.round(((az / (2 * Math.PI)) * 12 + 12) % 12) + 11) % 12) + 1;
      const rng = Math.hypot(m.x, m.y);
      this.text(`${clock} O'CLOCK  ${U.dist(rng).toFixed(1)} ${U.distName}`, lx, y, C.red, 24, "left", true);
      this.text(
        `${m.tti !== null ? `TTI ${Math.ceil(m.tti)} S` : "TTI —"}${m.decoyed ? "  DECOYED" : ""}`,
        lx,
        y + 28,
        m.decoyed ? C.green : C.white,
        20,
        "left",
        true,
      );
      y += 66;
    }
    // (the way to defend the first: break towards it, its line across our tail — threats.ts's —; flares)
    // (the way to defend the first — W14c, game/defense.ts: break into an infrared one and flares, the beam and chaff against a radar one —:
    // said in a box, its heading's arrow on the scope)
    const m0 = [...at].sort((a, b) => (a.tti ?? 99) - (b.tti ?? 99))[0];
    if (m0) {
      const cue = defenseCue(d.heading + Math.atan2(m0.x, m0.y), m0.seeker ?? "radar", d.heading);
      K.arrow(g, cx, cy, cue.hdg - d.heading, R * 0.62, K.TONE.caution, 5);
      K.frame(g, lx - 8, y - 14, r.x + r.w - lx - 12, 56, K.TONE.caution);
      K.text(g, cue.text, lx, y + 8, K.TONE.caution, 26, "left", true);
      if (m0.tti !== null)
        K.bar(
          g,
          lx,
          y + 52,
          r.x + r.w - lx - 20,
          14,
          Math.min(1, m0.tti / 30),
          m0.tti < 8 ? "warning" : "caution",
          [],
          "TTI",
          `${Math.ceil(m0.tti)} S`,
        );
    }
    const nAir = (d.das ?? []).length,
      nFl = (d.decoys ?? []).filter((q) => q.kind === "flare").length;
    this.text(`AIR ${nAir}   FLARES ${nFl}`, lx, r.y + r.h - 24, C.grey, 18, "left", true);
  }

  /** (W13d) The datalink (Link 16 and the flight's MADL): what it carries on a plan heading up — the flight's members and the other
   *  players at the places they report, the tracks they share (a datalink's symbol; fused when our radar holds it too) —; beside, the list:
   *  who, what, where, how high, its way and speed, its source. */
  private link(r: PcdRect, d: PcdData) {
    const g = this.g;
    const U = this.u;
    const L = (d.link ?? []).filter((T) => !this.linkOwn || T.own);
    const own = L.filter((T) => T.own).length;
    K.head(
      g,
      r,
      "LINK 16",
      [{ text: L.length ? "NET ACTIVE" : "NO NET", tone: L.length ? "ok" : "idle", filled: false }],
      `${own} MEMBERS · ${L.length - own} SHARED`,
      L.length ? "data" : "idle",
    );
    const wide = r.w > 700;
    const S = Math.min(wide ? r.w * 0.5 : r.w, r.h - 50);
    const cx = r.x + (wide ? S / 2 + 20 : r.w / 2),
      cy = r.y + 46 + S / 2;
    const R = S / 2 - 16;
    const range = this.linkRange * U.distM;
    const P = this.planScope(cx, cy, R, range, [0.5, 1], (f) => String(Math.round(f * this.linkRange)));
    const cs = Math.cos(d.heading),
      sn = Math.sin(d.heading);
    const hu = (e: number, n: number) => ({ x: e * cs - n * sn, y: e * sn + n * cs });
    this.labels = [];
    for (const T of L) {
      const h = hu(T.e, T.n);
      if (Math.hypot(h.x, h.y) > range) continue;
      const q = P(h.x, h.y);
      const side = (T.side === "player" ? "player" : T.iff) as SymSide;
      drawSym(
        g,
        q.px,
        q.py,
        {
          kind: (T.kind === "sea" ? "sea" : T.kind === "ground" ? "ground" : "air") as "air",
          side,
          state: T.fused ? "firm" : "datalink",
          colour: T.colour,
          trk: T.hdg === null ? null : T.hdg - d.heading,
        },
        11,
        2.5,
      );
      this.symHit(q.px, q.py, T.id);
      if (!this.declutter && (T.own || L.length < 12))
        this.label(T.name.slice(0, 10), q.px + 15, q.py - 14, T.colour ?? symColour({ kind: "air", side }), 16);
    }
    if (!L.length) this.text("NO DATALINK", cx, cy + R * 0.5, C.grey, 20, "center", true);
    if (!wide) return;
    const lx = r.x + S + 46,
      lw = r.x + r.w - 20 - lx;
    this.text("NAME        TYPE     BRG/RNG     ALT      HDG/GS     SRC", lx, r.y + 70, C.grey, 16, "left", true);
    const rows = [...L].sort((a, b) => Number(b.own) - Number(a.own) || Math.hypot(a.e, a.n) - Math.hypot(b.e, b.n));
    rows.slice(0, Math.floor((r.h - 110) / 32)).forEach((T, i) => {
      const y = r.y + 102 + i * 32;
      const col = T.colour ?? symColour({ kind: "air", side: (T.side === "player" ? "player" : T.iff) as SymSide });
      const brg = String(Math.round((((Math.atan2(T.e, T.n) / D) % 360) + 360) % 360) % 360).padStart(3, "0");
      const hdg = T.hdg === null ? "---" : String(Math.round((((T.hdg / D) % 360) + 360) % 360) % 360).padStart(3, "0");
      this.text(T.name.slice(0, 10), lx, y, col, 17, "left", true);
      this.text(T.type.slice(0, 8), lx + lw * 0.2, y, C.white, 16);
      this.text(`${brg}/${U.dist(Math.hypot(T.e, T.n)).toFixed(0)}`, lx + lw * 0.36, y, C.white, 16);
      this.text(`${Math.round(U.alt(d.alt + T.dz))}`, lx + lw * 0.55, y, C.white, 16);
      this.text(`${hdg}/${Math.round(U.spd(T.gs))}`, lx + lw * 0.7, y, C.white, 16);
      this.text(T.own ? "OWN" : T.fused ? "DL+R" : "DL", lx + lw, y, T.own ? C.green : T.fused ? C.cyan : C.grey, 16, "right", true);
    });
  }

  /** (W13e) The members a target is given to (their names, « DEUX·TROIS »), or "". */
  private tagOf(d: PcdData, id: string | undefined): string {
    if (!id) return "";
    return (d.team ?? [])
      .filter((m) => m.target?.id === id)
      .map((m) => m.name.toUpperCase())
      .join("·");
  }

  /**
   * (W13e) The team (Sam: « sélectionner des cibles et les assigner aux membres de l'équipe, IA ou réseau »): a map heading up — the
   * members (our AI F-35s, the room's players), the target each is given, a line from one to the other —; beside, a row a member: its
   * name, type, what it does, its target and how far it is from it, ASSIGN (the target selected — a touch on the TSD, the FCR, here —, else
   * the lock) and CLR. Above, the target that would be given; the target a leader gave us. Keys: AUTO (the fight's targets shared out),
   * CLR ALL, LOCK.
   */
  private teamPage(r: PcdRect, d: PcdData) {
    const g = this.g;
    const U = this.u;
    const team = d.team ?? [];
    const sel = (d.tracks ?? []).find((T) => T.selected) ?? (d.tracks ?? []).find((T) => T.locked) ?? null;
    const T0 = d.tasked;
    const tn = T0 ? (T0.lat - d.lat) * D * EARTH_R : 0,
      te = T0 ? (T0.lon - d.lon) * D * EARTH_R * Math.cos(d.lat * D) : 0;
    K.head(
      g,
      r,
      "TEAM",
      [
        sel
          ? { text: `SEL ${sel.name.slice(0, 16)}`, tone: sel.iff === "hostile" ? "warning" : "caution", filled: false }
          : { text: "SEL —", tone: "idle", filled: false },
        ...(d.tot != null ? [{ text: `TOT ${mmss(d.tot)}`, tone: (d.tot < 0 ? "idle" : "info") as K.Tone, filled: true }] : []),
      ],
      T0
        ? `TASKED BY ${T0.by.toUpperCase().slice(0, 10)}: ${T0.name.slice(0, 14)} · ${U.dist(Math.hypot(te, tn)).toFixed(1)} ${U.distName}`
        : "",
      "caution",
    );
    const wide = r.w > 700;
    // (in half a side: the map above, its rows under)
    const S = wide ? Math.min(r.w * 0.38, r.h - 60) : Math.min(r.w, r.h * 0.42);
    const cx = r.x + (wide ? S / 2 + 16 : r.w / 2),
      cy = r.y + 50 + S / 2;
    const R = S / 2 - 14;
    // (the range: every member and its target in)
    let far = 5000;
    const c0 = Math.cos(d.heading),
      s0 = Math.sin(d.heading);
    const hu = (e: number, n: number) => ({ x: e * c0 - n * s0, y: e * s0 + n * c0 });
    const tgtEN = (t: { lat: number; lon: number }) => ({
      e: (t.lon - d.lon) * D * EARTH_R * Math.cos(d.lat * D),
      n: (t.lat - d.lat) * D * EARTH_R,
    });
    for (const m of team) {
      if (m.e !== null && m.n !== null) far = Math.max(far, Math.hypot(m.e, m.n));
      if (m.target) {
        const q = tgtEN(m.target);
        far = Math.max(far, Math.hypot(q.e, q.n));
      }
    }
    const rngU = RANGES.find((k) => k * U.distM >= far * 1.1) ?? RANGES.at(-1)!;
    const range = rngU * U.distM;
    const P = this.planScope(cx, cy, R, range, [0.5, 1], (f) => String(Math.round(f * rngU)));
    this.labels = [];
    for (const m of team) {
      if (m.e === null || m.n === null) continue;
      const a = hu(m.e, m.n);
      const q = P(a.x, a.y);
      if (m.target) {
        const t = tgtEN(m.target);
        const b = hu(t.e, t.n);
        const p2 = P(b.x, b.y);
        g.strokeStyle = m.kind === "net" ? "rgba(255, 92, 244, 0.8)" : "rgba(95, 231, 255, 0.8)";
        g.lineWidth = 2;
        g.setLineDash([8, 6]);
        g.beginPath();
        g.moveTo(q.px, q.py);
        g.lineTo(p2.px, p2.py);
        g.stroke();
        g.setLineDash([]);
        drawSym(
          g,
          p2.px,
          p2.py,
          { kind: m.target.kind === "air" ? "air" : m.target.kind === "sea" ? "sea" : "ground", side: "hostile" },
          10,
          2.5,
        );
        this.symHit(p2.px, p2.py, m.target.id);
        this.label(m.target.name.slice(0, 12), p2.px + 12, p2.py - 12, C.red, 15);
      }
      drawSym(g, q.px, q.py, { kind: "air", side: m.kind === "net" ? "player" : "friend", colour: m.colour }, 10, 2.5);
      this.label(m.name.slice(0, 10), q.px + 12, q.py + 14, m.colour ?? C.cyan, 15);
    }
    this.spiMarks(d, (la, lo) => {
      const t = tgtEN({ lat: la, lon: lo });
      const b = hu(t.e, t.n);
      const q = P(b.x, b.y);
      return [q.px, q.py];
    });
    if (!team.length) this.text("NO TEAM — WINGMEN OR A ROOM", cx, cy + R * 0.5, C.grey, 18, "center", true);
    // the rows: a member each, its target, its buttons
    const lx = wide ? r.x + S + 36 : r.x + 16,
      lw = r.x + r.w - 16 - lx;
    const top = wide ? r.y + 58 : r.y + 50 + S + 8;
    // (the columns: member, type, doing, target — its slot under it —, range from the member to it, the buttons)
    const X = { name: 0, type: 0.15, doing: 0.25, target: 0.37, rng: 0.66, btn: 0.74 };
    for (const [k, h] of [
      ["name", "MEMBER"],
      ["type", "TYPE"],
      ["doing", "DOING"],
      ["target", "TARGET · SLOT / ETA"],
      ["rng", "RNG"],
    ] as const)
      this.text(h, lx + lw * X[k], top, C.grey, 14, "left", true);
    const rowH = 46;
    team.slice(0, Math.max(0, Math.floor((r.y + r.h - top - 20) / rowH))).forEach((m, i) => {
      const y = top + 26 + i * rowH;
      const col = m.colour ?? (m.kind === "net" ? C.magenta : C.cyan);
      if (i % 2) {
        g.fillStyle = "rgba(95, 231, 255, 0.05)";
        g.fillRect(lx - 4, y - 18, lw + 8, rowH - 2);
      }
      this.text(m.name.slice(0, 9), lx + lw * X.name, y, m.alive ? col : C.grey, 18, "left", true);
      this.text(m.type.slice(0, 6), lx + lw * X.type, y, C.white, 15);
      this.text(m.kind === "net" ? "PLAYER" : m.mode.toUpperCase().slice(0, 7), lx + lw * X.doing, y, C.white, 15);
      if (m.target) {
        const t = tgtEN(m.target);
        const me = m.e !== null && m.n !== null ? Math.hypot(t.e - m.e, t.n - m.n) : null;
        this.text(m.target.name.slice(0, 14), lx + lw * X.target, y, C.red, 16, "left", true);
        if (me !== null) this.text(`${U.dist(me).toFixed(1)}`, lx + lw * X.rng, y, C.white, 15);
      } else this.text("—", lx + lw * X.target, y, C.grey, 16);
      // (W14e — its slot and its time to the target: early, on time, late)
      if (m.slot != null && m.eta != null) {
        const dt = m.slot - m.eta;
        const tone = Math.abs(dt) <= 10 ? C.green : dt > 0 ? C.amber : C.red;
        this.text(
          `${mmss(m.slot)} / ${mmss(m.eta)} · ${Math.abs(dt) <= 10 ? "ON TIME" : dt > 0 ? `EARLY ${Math.round(dt)}` : `LATE ${Math.round(-dt)}`}`,
          lx + lw * X.target,
          y + 17,
          tone,
          13,
          "left",
          true,
        );
      }
      const bw = lw * 0.15;
      this.button(
        this.drawSlot,
        { x: lx + lw * X.btn, y: y - 15, w: bw, h: 30 },
        "ASSIGN",
        null,
        sel && m.alive ? () => this.act?.({ kind: "assign", member: m.id, target: sel.id }) ?? null : null,
        14,
      );
      this.button(
        this.drawSlot,
        { x: lx + lw * X.btn + bw + 6, y: y - 15, w: lw * (1 - X.btn) - bw - 6, h: 30 },
        "CLR",
        null,
        m.target ? () => this.act?.({ kind: "assign", member: m.id, target: null }) ?? null : null,
        14,
      );
    });
  }

  /**
   * (W14b) The fused tracks (TRK — the fusion's own page): a row an object, the gravest first (hostiles, then by range) or by range — its
   * name and type, its identity, its sources (R the radar, EO the EOTS, DAS, DL the datalink, TC a transponder, AIS, BR the brief), its
   * state and the age of its last measure, its quality (a bar), its bearing and range, height, way and speed. A touch on a row selects it
   * (the one selection of every screen; a second locks). Keys: the filter (ALL, HOSTILE, AIR, SURFACE), the order.
   */
  private trk(r: PcdRect, d: PcdData) {
    const g = this.g;
    const U = this.u;
    const all = d.fused ?? [];
    const F = this.trkFilter;
    const list = all.filter((T) =>
      F === "HOSTILE" ? T.iff === "hostile" : F === "AIR" ? T.kind === "air" : F === "SURFACE" ? T.kind !== "air" : true,
    );
    const rank = (T: (typeof all)[number]) => (T.locked ? 0 : T.selected ? 1 : T.iff === "hostile" ? 2 : T.iff === "unknown" ? 3 : 4);
    const rng = (T: (typeof all)[number]) => Math.hypot(T.r[0], T.r[1]);
    list.sort((a, b) => (this.trkSort === "THREAT" ? rank(a) - rank(b) : 0) || rng(a) - rng(b));
    const hostile = all.filter((T) => T.iff === "hostile").length;
    const top = K.head(
      g,
      r,
      "TRK",
      [
        { text: `${all.length} TRACKS`, tone: "info", filled: false },
        ...(hostile ? [{ text: `${hostile} HOSTILE`, tone: "warning" as const, filled: false }] : []),
      ],
      `${F} · ${this.trkSort}`,
      "idle",
    );
    const wide = r.w > 700;
    const cols: K.Col[] = wide
      ? [
          { head: "NAME", w: 0.16 },
          { head: "TYPE", w: 0.1 },
          { head: "ID", w: 0.08 },
          { head: "SOURCES", w: 0.17 },
          { head: "STATE", w: 0.1 },
          { head: "QUAL", w: 0.1 },
          { head: "BRG/RNG", w: 0.11, align: "right" },
          { head: "ALT", w: 0.08, align: "right" },
          { head: "HDG/GS", w: 0.1, align: "right" },
        ]
      : [
          { head: "NAME", w: 0.3 },
          { head: "ID", w: 0.14 },
          { head: "SRC", w: 0.3 },
          { head: "RNG", w: 0.26, align: "right" },
        ];
    const tone = (iff: string): K.Tone =>
      iff === "hostile" ? "warning" : iff === "friend" ? "info" : iff === "neutral" ? "data" : "caution";
    const rows: K.Cell[][] = list.map((T) => {
      const brg = String(Math.round((((Math.atan2(T.r[0], T.r[1]) / D) % 360) + 360) % 360) % 360).padStart(3, "0");
      const src = sourcesOf(T.sensors).join(" ");
      const q = trackQuality(T.sensors, T.state, T.age);
      const gs = Math.hypot(T.v[0], T.v[1]);
      const hdg = gs > 3 ? String(Math.round((((Math.atan2(T.v[0], T.v[1]) / D) % 360) + 360) % 360) % 360).padStart(3, "0") : "---";
      const st = T.state === "coast" ? `COAST ${Math.round(T.age ?? 0)}S` : T.state.toUpperCase();
      return wide
        ? [
            { t: T.name.slice(0, 14), tone: tone(T.iff), bold: true },
            T.type.slice(0, 9) || T.kind.toUpperCase(),
            { t: identified(T.iff) ? T.iff.slice(0, 4).toUpperCase() : "UNK", tone: tone(T.iff) },
            { t: src, tone: "info" },
            { t: st, tone: T.state === "coast" ? "caution" : T.state === "datalink" ? "idle" : "ok" },
            {
              t: `${"▮".repeat(Math.round(q / 20))}${"▯".repeat(5 - Math.round(q / 20))} ${q}`,
              tone: q >= 60 ? "ok" : q >= 30 ? "caution" : "warning",
            },
            { t: `${brg}/${U.dist(rng(T)).toFixed(rng(T) < 10_000 ? 1 : 0)}` },
            { t: `${Math.round(U.alt(d.alt + T.r[2]))}` },
            { t: `${hdg}/${Math.round(U.spd(gs))}` },
          ]
        : [
            { t: T.name.slice(0, 12), tone: tone(T.iff), bold: true },
            { t: identified(T.iff) ? T.iff.slice(0, 4).toUpperCase() : "UNK", tone: tone(T.iff) },
            { t: src, tone: "info" },
            { t: `${U.dist(rng(T)).toFixed(1)}` },
          ];
    });
    const sel = list.findIndex((T) => T.selected || T.locked);
    const boxes = K.table(g, r.x + 12, top + 4, r.w - 24, cols, rows, {
      rowH: 30,
      maxH: r.y + r.h - top - 8,
      selected: sel >= 0 ? sel : undefined,
    });
    boxes.forEach((b, k) => {
      const id = list[k]!.id;
      this.hits.get(this.drawSlot)?.push({ r: b, act: () => this.act?.({ kind: "select", id }) ?? null });
    });
    if (!list.length) K.text(g, "NO TRACK", r.x + r.w / 2, r.y + r.h / 2, K.TONE.idle, 24, "center", true);
  }

  /**
   * (W14d) The systems (SYS): the craft from above by its damage's zones (game/damage.ts — the engine, each half wing, the stabilators, the
   * fins, the fuselage, the gear), each in the tone of what it lost (intact green, touched amber, badly red, destroyed black and crossed),
   * the engine on fire blinking; beside, what the damage leaves — the thrust, the surfaces' authority on each axis, the load the structure
   * bears, the lift lost each side, the drag, the fuel leaking, the gear —, the extinguisher, the last hits.
   */
  private sys(r: PcdRect, d: PcdData) {
    const g = this.g;
    const S = d.sys ?? null;
    const hp = (z: string) => S?.hp[z] ?? 0;
    const worst = Math.max(0, ...Object.values(S?.hp ?? {}));
    const top = K.head(
      g,
      r,
      "SYS",
      [
        S?.fire
          ? { text: "ENGINE FIRE", tone: "warning", filled: this.blink() }
          : worst >= 0.7
            ? { text: "DAMAGE", tone: "warning", filled: true }
            : worst > 0
              ? { text: "DAMAGED", tone: "caution", filled: true }
              : { text: "NOMINAL", tone: "ok", filled: false },
        ...(S?.out ? [{ text: "ENG OUT", tone: "warning" as const, filled: false }] : []),
      ],
      S ? `EXT ×${S.bottles}` : "",
      S && S.bottles > 0 ? "data" : "idle",
    );
    const wide = r.w > 700;
    const pw = wide ? r.w * 0.46 : r.w;
    const ph = wide ? r.h - (top - r.y) - 10 : (r.h - (top - r.y)) * 0.55;
    const k = Math.min((pw - 40) / 11.5, (ph - 20) / 15.2);
    const cx = r.x + pw / 2,
      cy = top + 10 + 7.9 * k;
    const tone = (z: string) => {
      const v = hp(z);
      return v >= 1 ? "#000000" : v >= 0.6 ? K.TONE.warning : v > 0.05 ? K.TONE.caution : "rgba(77, 255, 122, 0.3)";
    };
    // (each zone a shape in the planform's metres — x right, y ahead —, filled by its state, its outline the display's)
    const shape = (pts: [number, number][], z: string) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x * k, cy - y * k) : g.moveTo(cx + x * k, cy - y * k)));
      g.closePath();
      g.fillStyle = tone(z);
      g.globalAlpha = z === "eng1" && S?.fire && !this.blink() ? 0.35 : 0.85;
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = K.TONE.data;
      g.lineWidth = 1.5;
      g.stroke();
      if (hp(z) >= 1) {
        const xs = pts.map((p) => p[0]),
          ys = pts.map((p) => p[1]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        g.strokeStyle = K.TONE.warning;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(cx + x0 * k, cy - y1 * k);
        g.lineTo(cx + x1 * k, cy - y0 * k);
        g.moveTo(cx + x1 * k, cy - y1 * k);
        g.lineTo(cx + x0 * k, cy - y0 * k);
        g.stroke();
      }
    };
    // (the wings: the left drawn on the screen's left)
    shape(
      [
        [-1.6, 0.4],
        [-5.35, -2.2],
        [-5.35, -3.2],
        [-2.3, -3.3],
        [-1.6, -2.4],
      ],
      "wingL",
    );
    shape(
      [
        [1.6, 0.4],
        [5.35, -2.2],
        [5.35, -3.2],
        [2.3, -3.3],
        [1.6, -2.4],
      ],
      "wingR",
    );
    shape(
      [
        [-1.1, -5.2],
        [-3.4, -6.3],
        [-3.4, -7.2],
        [-1.0, -6.6],
      ],
      "tail",
    );
    shape(
      [
        [1.1, -5.2],
        [3.4, -6.3],
        [3.4, -7.2],
        [1.0, -6.6],
      ],
      "tail",
    );
    shape(
      [
        [0, 7.7],
        [0.75, 4],
        [1.6, 0.4],
        [1.6, -1.5],
        [-1.6, -1.5],
        [-1.6, 0.4],
        [-0.75, 4],
      ],
      "body",
    );
    shape(
      [
        [-1.3, -1.5],
        [1.3, -1.5],
        [1.0, -6.6],
        [-1.0, -6.6],
      ],
      "eng1",
    );
    // (the fins, canted: two narrow shapes over the tail)
    shape(
      [
        [-1.4, -4.4],
        [-1.1, -4.4],
        [-1.6, -6.9],
        [-1.9, -6.9],
      ],
      "fin",
    );
    shape(
      [
        [1.4, -4.4],
        [1.1, -4.4],
        [1.6, -6.9],
        [1.9, -6.9],
      ],
      "fin",
    );
    // (the gear: three wheels' places)
    for (const [x, y] of [
      [0, 5.2],
      [-1.4, -1.0],
      [1.4, -1.0],
    ] as [number, number][]) {
      g.fillStyle = S?.gearJammed ? K.TONE.caution : tone("gear");
      g.beginPath();
      g.arc(cx + x * k, cy - y * k, Math.max(4, 0.35 * k), 0, 2 * Math.PI);
      g.fill();
    }
    if (S?.fire) {
      if (this.blink()) K.chip(g, "FIRE", cx - 32, cy + 4.2 * k, "warning", true, 20);
    }
    // what it leaves
    const lx = wide ? r.x + pw + 16 : r.x + 16,
      lw = wide ? r.w - pw - 32 : r.w - 32;
    let y = wide ? top + 8 : top + ph + 8;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const t = (v: number): K.Tone => (v >= 0.95 ? "ok" : v >= 0.6 ? "caution" : "warning");
    const rows: [string, number, string][] = [
      ["THRUST", S?.thrust ?? 1, pct(S?.thrust ?? 1)],
      ["PITCH", S?.auth[0] ?? 1, pct(S?.auth[0] ?? 1)],
      ["YAW", S?.auth[1] ?? 1, pct(S?.auth[1] ?? 1)],
      ["ROLL", S?.auth[2] ?? 1, pct(S?.auth[2] ?? 1)],
      ["G LIMIT", S?.gScale ?? 1, pct(S?.gScale ?? 1)],
      ["LIFT L", 1 - (S?.liftL ?? 0), pct(1 - (S?.liftL ?? 0))],
      ["LIFT R", 1 - (S?.liftR ?? 0), pct(1 - (S?.liftR ?? 0))],
    ];
    const bh = wide ? 22 : 16;
    for (const [label, v, txt] of rows) {
      K.bar(g, lx, y, lw, bh, v, t(v), [], label, txt);
      y += bh + (wide ? 10 : 5);
    }
    const leak = S?.leak ?? 0;
    const facts: { text: string; tone: K.Tone }[] = [
      { text: leak > 0 ? `FUEL LEAK ${Math.round(leak * 60)} KG/MIN` : "NO LEAK", tone: leak > 0 ? "warning" : "ok" },
      { text: S?.gearJammed ? "GEAR JAMMED" : "GEAR OK", tone: S?.gearJammed ? "caution" : "ok" },
      {
        text: (S?.drag ?? 0) > 0.001 ? `DRAG +${Math.round((S?.drag ?? 0) * 1000) / 10}%` : "DRAG NOMINAL",
        tone: (S?.drag ?? 0) > 0.001 ? "caution" : "ok",
      },
    ];
    let x = lx;
    y += 6;
    for (const f of facts) {
      const nx = K.chip(g, f.text, x, y + 10, f.tone, false, 16) + 8;
      if (nx > lx + lw) {
        x = lx;
        y += 30;
        K.chip(g, f.text, x, y + 10, f.tone, false, 16);
        x = lx + K.width(g, f.text, 16) + 24;
      } else x = nx;
    }
    // (the last hits)
    if (wide && S?.log.length) {
      y += 40;
      K.table(
        g,
        lx,
        y,
        lw,
        [
          { head: "HIT", w: 0.3 },
          { head: "BY", w: 0.3 },
          { head: "SHARE", w: 0.2, align: "right" },
          { head: "AGO", w: 0.2, align: "right" },
        ],
        S.log.map((h) => [
          { t: h.zone.toUpperCase(), tone: "caution" as const },
          h.by.toUpperCase(),
          `${Math.round(h.amount * 100)}%`,
          `${Math.round(h.ago)} S`,
        ]),
        { rowH: 24, maxH: r.y + r.h - y - 6 },
      );
    }
  }

  /** A decoy's mark (PLAN-RADAR-AAA RD8a): a flare an orange star dying in its last two seconds, chaff a cloud of grey
   *  dots spreading as it blooms. */
  private decoyMark(x: number, y: number, kind: "flare" | "chaff", age: number, k: number) {
    drawSym(this.g, x, y, { kind, side: "friend", age }, 7 * k, 1.4 * k);
  }

  /** A button inside a page (lit: its colour; dim: nothing to do now), kept for the touch. */
  private button(slot: number, r: PcdRect, label: string, lit: string | null, act: (() => string | null) | null, size = 24) {
    const g = this.g;
    g.fillStyle = lit ? "#0d2a30" : "#0a1417";
    g.fillRect(r.x, r.y, r.w, r.h);
    g.strokeStyle = lit ?? (act ? C.frame : C.dim);
    g.lineWidth = lit ? 3 : 2;
    g.strokeRect(r.x, r.y, r.w, r.h);
    this.text(label, r.x + r.w / 2, r.y + r.h / 2, lit ?? (act ? C.white : C.grey), size, "center", true);
    if (act) this.hits.get(slot)?.push({ r, act });
  }

  /** The autopilot (as the crew's MCP): AP and A/THR; the speed, heading and altitude selected (− and +: engaging
   *  them), held in cyan; LNAV, VNAV (the flight plan's, magenta); the ILS, an orbit, a holding pattern, the terrain
   *  following, the modes off; the go-around. */
  private ap(r: PcdRect, d: PcdData, slot: number) {
    const A = d.ap;
    const ask = (a: PcdAction) => () => this.act?.(a) ?? null;
    const apOn = A.alt !== null || A.hdg !== null;
    const bw = (r.w - 48) / 2;
    this.button(slot, { x: r.x + 16, y: r.y + 14, w: bw, h: 56 }, "AP", apOn ? C.green : null, ask({ kind: "ap", set: { ap: !apOn } }), 30);
    this.button(
      slot,
      { x: r.x + 32 + bw, y: r.y + 14, w: bw, h: 56 },
      "A/THR",
      A.spd !== null ? C.green : null,
      ask({ kind: "ap", set: { athr: A.spd === null } }),
      30,
    );
    // the selectors: the value held (cyan) or the one it would take (dim), − and +
    const spdStep = 5 / this.u.spd(1),
      altStep = (this.u.altName === "FT" ? 500 : 100) / this.u.alt(1),
      hdgStep = 5 * D;
    const fresh = performance.now() - this.sel.at < 1500;
    const pick = (k: "spd" | "hdg" | "alt", held: number | null, now: number) => (fresh ? this.sel[k] : undefined) ?? held ?? now;
    const spd = pick("spd", A.spd, d.tas),
      hdg = pick("hdg", A.hdg, d.heading),
      alt = pick("alt", A.alt, d.alt);
    // (a selector stepped: from the value just chosen, kept a moment)
    const choose = (k: "spd" | "hdg" | "alt", v: number): PcdAction => {
      this.sel = { ...(performance.now() - this.sel.at < 1500 ? this.sel : {}), [k]: v, at: performance.now() };
      return { kind: "ap", set: { [k]: v } };
    };
    const now = (k: "spd" | "hdg" | "alt") =>
      (performance.now() - this.sel.at < 1500 ? this.sel[k] : undefined) ??
      (k === "spd" ? (A.spd ?? d.tas) : k === "hdg" ? (A.hdg ?? d.heading) : (A.alt ?? d.alt));
    const deg = (a: number) => String(Math.round((((a / D) % 360) + 360) % 360) % 360).padStart(3, "0");
    const rows: [string, string, boolean, (s: number) => PcdAction][] = [
      ["SPD", `${Math.round(this.u.spd(spd))} ${this.u.spdName}`, A.spd !== null, (k) => choose("spd", now("spd") + k * spdStep)],
      ["HDG", `${deg(hdg)}°`, A.hdg !== null && !d.route?.l, (k) => choose("hdg", now("hdg") + k * hdgStep)],
      [
        "ALT",
        `${Math.round(this.u.alt(alt)).toLocaleString("en")} ${this.u.altName}`,
        A.alt !== null && !d.route?.v,
        (k) => choose("alt", now("alt") + k * altStep),
      ],
    ];
    rows.forEach(([name, value, held, step], i) => {
      const y = r.y + 92 + i * 70;
      this.text(name, r.x + 22, y + 28, C.grey, 22, "left", true);
      this.text(value, r.x + r.w * 0.44, y + 28, held ? C.cyan : C.grey, 32, "center", true);
      this.button(slot, { x: r.x + r.w - 152, y, w: 64, h: 56 }, "−", null, () => this.act?.(step(-1)) ?? null, 34);
      this.button(slot, { x: r.x + r.w - 80, y, w: 64, h: 56 }, "+", null, () => this.act?.(step(1)) ?? null, 34);
    });
    // the flight plan's guidance
    const routed = !!d.route?.wps.length;
    const y1 = r.y + 310;
    this.button(
      slot,
      { x: r.x + 16, y: y1, w: bw, h: 48 },
      "LNAV",
      d.route?.l ? C.magenta : null,
      routed ? ask({ kind: "nav", l: !d.route?.l }) : null,
    );
    this.button(
      slot,
      { x: r.x + 32 + bw, y: y1, w: bw, h: 48 },
      "VNAV",
      d.route?.v ? C.magenta : null,
      routed ? ask({ kind: "nav", v: !d.route?.v }) : null,
    );
    // the modes
    const M = d.apMode ?? { order: "", ils: false };
    const modes: [string, boolean, PcdAction][] = [
      ["ILS", M.ils, { kind: "apMode", mode: M.ils ? "ilsOff" : "ils" }],
      ["ORBIT", M.order === "ORBIT", { kind: "apMode", mode: M.order === "ORBIT" ? "off" : "orbit" }],
      ["HOLD", M.order === "HOLD", { kind: "apMode", mode: M.order === "HOLD" ? "off" : "hold" }],
      ["TF", M.order === "TF", { kind: "apMode", mode: M.order === "TF" ? "off" : "tf" }],
    ];
    const mw = (r.w - 32 - 3 * 10) / 4;
    const y2 = r.y + 372;
    modes.forEach(([name, on, a], i) =>
      this.button(slot, { x: r.x + 16 + i * (mw + 10), y: y2, w: mw, h: 48 }, name, on ? C.green : null, ask(a), 22),
    );
    if (r.h > 480)
      this.button(
        slot,
        { x: r.x + 16, y: r.y + 432, w: r.w - 32, h: 44 },
        "GO AROUND",
        null,
        d.onGround ? null : ask({ kind: "apMode", mode: "goAround" }),
        22,
      );
    if (M.order && !["ORBIT", "HOLD", "TF"].includes(M.order)) this.text(M.order, r.x + r.w / 2, y2 - 14, C.green, 18, "center", true);
  }

  /** Text cut into lines no wider than w. */
  private wrap(t: string, w: number, size: number, bold = false): string[] {
    const g = this.g;
    g.font = `${bold ? "700 " : "500 "}${size}px ${FONT}`;
    const out: string[] = [];
    let line = "";
    for (const word of t.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > w && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  }

  /** The mission flown (its title, its clock, its objectives — ◇ to do, ✓ done, ✗ failed —, its last words), else the
   *  lesson flown (its steps, the one now, the instructor's words). */
  private msn(r: PcdRect, d: PcdData) {
    const g = this.g;
    const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
    const M = d.msn;
    if (M) {
      const lines = this.wrap(M.title.toUpperCase(), r.w - 40, 26, true).slice(0, 2);
      lines.forEach((l, i) => this.text(l, r.x + 20, r.y + 28 + i * 30, C.cyan, 26, "left", true));
      let y = r.y + 34 + lines.length * 30;
      const st = M.status === "won" ? ["COMPLETE", C.green] : M.status === "failed" ? ["FAILED", C.red] : ["IN PROGRESS", C.white];
      this.text(st[0]!, r.x + 20, y, st[1]!, 22, "left", true);
      this.text(
        M.limit ? `${clock(M.t)} / ${clock(M.limit)}` : clock(M.t),
        r.x + r.w - 20,
        y,
        M.limit && M.t > 0.85 * M.limit ? C.yellow : C.white,
        24,
        "right",
        true,
      );
      y += 40;
      g.strokeStyle = C.dim;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(r.x + 16, y - 16);
      g.lineTo(r.x + r.w - 16, y - 16);
      g.stroke();
      for (const o of M.objectives) {
        if (o.state === "waiting") continue;
        const [mark, col] = o.state === "done" ? ["✓", C.green] : o.state === "failed" ? ["✗", C.red] : ["◇", o.mine ? C.white : C.grey];
        const L = this.wrap(o.text, r.w - 80, 22).slice(0, 2);
        if (y + L.length * 26 > r.y + r.h - 70) break;
        this.text(mark, r.x + 24, y, col, 24, "left", true);
        L.forEach((l, i) => this.text(l, r.x + 56, y + i * 26, o.optional || !o.mine ? C.grey : col, 22));
        y += L.length * 26 + 14;
      }
      const why = M.status !== "flying" ? M.why : M.said;
      this.wrap(why, r.w - 40, 20)
        .slice(-2)
        .forEach((l, i, a) => this.text(l, r.x + 20, r.y + r.h - 24 - (a.length - 1 - i) * 24, C.grey, 20));
      return;
    }
    const L = d.lesson;
    if (L) {
      this.text(L.id.toUpperCase(), r.x + 20, r.y + 28, C.cyan, 26, "left", true);
      this.text(L.mode.toUpperCase(), r.x + r.w - 20, r.y + 28, C.white, 22, "right", true);
      let y = r.y + 72;
      const from = Math.max(0, Math.min(L.i - 2, L.steps.length - 7));
      L.steps.slice(from, from + 7).forEach((S, k) => {
        const i = from + k;
        const col = i < L.i ? C.green : i === L.i ? C.white : C.grey;
        this.text(i < L.i ? "✓" : i === L.i ? "▶" : "·", r.x + 24, y, col, 22, "left", true);
        this.text(`${S.who === "tars" ? "TARS" : "YOU"} · ${S.name}`.slice(0, 34), r.x + 56, y, col, 22, "left", i === L.i);
        y += 34;
      });
      this.wrap(L.said, r.w - 40, 20)
        .slice(-4)
        .forEach((l, i, a) => this.text(l, r.x + 20, r.y + r.h - 24 - (a.length - 1 - i) * 24, C.white, 20));
      return;
    }
    this.text("NO MISSION", r.x + r.w / 2, r.y + r.h / 2 - 20, C.grey, 30, "center", true);
    this.text("MISSIONS AND LESSONS SHOW HERE", r.x + r.w / 2, r.y + r.h / 2 + 18, C.grey, 18, "center");
  }

  /** The flight controls: the craft from above (its surfaces' bars coloured by their travel used), their
   *  deflections in a table beside it (left, right), the load, the incidence, the Mach, the law below. */
  private fcs(r: PcdRect, d: PcdData) {
    const g = this.g;
    const k = Math.min((r.w * 0.56) / 11.4, (r.h - 140) / 16.2);
    const cx = r.x + r.w * 0.3,
      cy = r.y + 14 + 8 * k;
    // (the planform, nose up: metres from the centre)
    const P: [number, number][] = [
      [0, 7.7],
      [0.75, 4],
      [1.6, 0.4],
      [5.35, -2.2],
      [5.35, -3.2],
      [2.3, -3.3],
      [2.6, -5.2],
      [3.4, -6.3],
      [3.4, -7.2],
      [1.0, -6.5],
      [0, -6.6],
    ];
    g.strokeStyle = C.grey;
    g.lineWidth = 2.5;
    g.beginPath();
    P.forEach(([x, y], i) => (i ? g.lineTo(cx + x * k, cy - y * k) : g.moveTo(cx + x * k, cy - y * k)));
    for (let i = P.length - 1; i >= 0; i--) g.lineTo(cx - P[i]![0] * k, cy - P[i]![1] * k);
    g.closePath();
    g.stroke();
    const s = d.surfaces;
    const col = (a: number, max: number) => (Math.abs(a) / max > 0.85 ? C.yellow : C.green);
    if (s) {
      const bar = (x0: number, y0: number, x1: number, y1: number, a: number, max: number) => {
        g.strokeStyle = col(a, max);
        g.lineWidth = Math.max(4, k * 0.38);
        g.beginPath();
        g.moveTo(cx + x0 * k, cy - y0 * k);
        g.lineTo(cx + x1 * k, cy - y1 * k);
        g.stroke();
      };
      // (the pilot's left: the screen's left — the craft seen from above, its nose up)
      bar(-1.0, -4.0, -4.9, -3.0, s.flaperon[0], 25 * D);
      bar(1.0, -4.0, 4.9, -3.0, s.flaperon[1], 25 * D);
      bar(-1.7, 0.5, -5.0, -1.9, s.lef[0], 30 * D);
      bar(1.7, 0.5, 5.0, -1.9, s.lef[1], 30 * D);
      bar(-1.1, -6.6, -3.3, -6.9, s.stab[0], 20 * D);
      bar(1.1, -6.6, 3.3, -6.9, s.stab[1], 20 * D);
      bar(-1.5, -5.6, -1.9, -6.2, s.rudder[0], 25 * D);
      bar(1.5, -5.6, 1.9, -6.2, s.rudder[1], 25 * D);
      // (the table: each surface's left and right, in degrees)
      const tx = r.x + r.w * 0.6,
        cl = r.x + r.w * 0.79,
        cr = r.x + r.w * 0.95;
      const deg = (a: number) => `${a >= 0 ? "+" : "−"}${Math.abs(a / D).toFixed(0)}`;
      this.text("L", cl, r.y + 30, C.grey, 20, "right");
      this.text("R", cr, r.y + 30, C.grey, 20, "right");
      (
        [
          ["LEF", s.lef, 30],
          ["FLPRN", s.flaperon, 25],
          ["STAB", s.stab, 20],
          ["RUD", s.rudder, 25],
        ] as const
      ).forEach(([name, lr, max], i) => {
        const y = r.y + 72 + i * 46;
        this.text(name, tx, y, C.grey, 22);
        this.text(deg(lr[0]), cl, y, col(lr[0], max * D), 26, "right", true);
        this.text(deg(lr[1]), cr, y, col(lr[1], max * D), 26, "right", true);
      });
    }
    // the load, the incidence, the Mach; the peak and the law
    const y = r.y + r.h - 82;
    g.strokeStyle = C.dim;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(r.x + 16, y - 32);
    g.lineTo(r.x + r.w - 16, y - 32);
    g.stroke();
    this.text(`G ${d.g.toFixed(1)}`, r.x + 24, y, d.g > 6.5 ? C.yellow : C.white, 30, "left", true);
    this.text(`AOA ${(d.alpha / D).toFixed(1)}°`, r.x + r.w * 0.36, y, d.alpha > 24 * D ? C.yellow : C.white, 30, "left", true);
    this.text(`M ${d.mach.toFixed(2)}`, r.x + r.w - 24, y, C.white, 30, "right", true);
    this.text(`PEAK ${d.gPeak.toFixed(1)} G`, r.x + 24, y + 44, C.grey, 22);
    this.text(d.stovl?.on ? "LAW STOVL" : "LAW CTOL · 7G", r.x + r.w - 24, y + 44, C.cyan, 22, "right", true);
  }

  /** The engine: the core's speed (N2) and the exhaust's temperature as dials, the thrust, the flow. */
  private eng(r: PcdRect, d: PcdData) {
    const n2 = d.thrust > 0 || d.spool > 0 ? 63 + 37 * d.spool + 2 * d.ab : 0;
    const egt = 420 + 430 * d.spool + 180 * d.ab;
    // (W14i — under the common head: the dials a little smaller, the figures as labelled fields in two columns)
    const R = Math.min(100, r.h * 0.22);
    this.dial(r.x + r.w * 0.28, r.y + R + 30, R, n2 / 110, `${n2.toFixed(0)}`, "N2 %", n2 > 103 ? C.yellow : C.green);
    this.dial(r.x + r.w * 0.72, r.y + R + 30, R, egt / 1100, `${egt.toFixed(0)}`, "EGT °C", egt > 1000 ? C.yellow : C.green);
    const y = r.y + 2 * R + 70;
    const x0 = r.x + 30,
      x1 = r.x + r.w / 2 + 10;
    K.field(this.g, "THRUST", `${(d.thrust / 1000).toFixed(0)} KN`, x0, y, "data", 28);
    K.field(this.g, "FUEL FLOW", `${Math.round(d.flow * 3600).toLocaleString("en")} KG/H`, x1, y, "data", 28);
    K.field(this.g, "THROTTLE", `${Math.round(d.throttle * 100)}%`, x0, y + 68, "data", 28);
    K.field(this.g, "AFTERBURNER", d.ab > 0.05 ? `${Math.round(d.ab * 100)}%` : "OFF", x1, y + 68, d.ab > 0.05 ? "caution" : "idle", 28);
    if (d.stovl && d.stovl.clutch > 0) K.field(this.g, "LIFT FAN", `${Math.round(d.stovl.clutch * 100)}%`, x0, y + 136, "info", 28);
  }

  private dial(cx: number, cy: number, R: number, f: number, value: string, label: string, colour: string) {
    const g = this.g;
    const a0 = 0.75 * Math.PI,
      a1 = 2.25 * Math.PI;
    g.lineWidth = 8;
    g.strokeStyle = C.dim;
    g.beginPath();
    g.arc(cx, cy, R, a0, a1);
    g.stroke();
    g.strokeStyle = colour;
    g.beginPath();
    g.arc(cx, cy, R, a0, a0 + (a1 - a0) * Math.min(Math.max(f, 0), 1));
    g.stroke();
    this.text(value, cx, cy, C.white, 40, "center", true);
    this.text(label, cx, cy + R * 0.62, C.grey, 22, "center");
  }

  /** The fuel: the total, its gauge and its marks (joker, bingo), the flow, the endurance at it. */
  private fuel(r: PcdRect, d: PcdData) {
    const g = this.g;
    const f = d.fuelFull > 0 ? d.fuel / d.fuelFull : 0;
    const x = r.x + 40,
      y = r.y + 60,
      w = 90,
      h = r.h - 180;
    g.strokeStyle = C.frame;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = f < (d.bingo !== null && d.fuelFull > 0 ? d.bingo / d.fuelFull : 0.2) ? C.yellow : C.green;
    g.fillRect(x + 4, y + 4 + (h - 8) * (1 - f), w - 8, (h - 8) * f);
    // (the bingo: the flight plan's when there is one — the fuel home with its reserve —, the joker 1 500 kg above it)
    const bg = d.bingo !== null && d.fuelFull > 0 ? Math.min(d.bingo / d.fuelFull, 0.95) : 0.2;
    for (const [m, s] of [
      [Math.min(bg + (d.bingo !== null ? 1500 / Math.max(d.fuelFull, 1) : 0.15), 0.98), "JOKER"],
      [bg, "BINGO"],
    ] as const) {
      const yy = y + h * (1 - m);
      g.strokeStyle = C.magenta;
      g.beginPath();
      g.moveTo(x - 10, yy);
      g.lineTo(x + w + 10, yy);
      g.stroke();
      this.text(s, x + w + 20, yy, C.magenta, 20);
    }
    const tx = r.x + 230;
    this.text(`${Math.round(d.fuel).toLocaleString("en")}`, tx, r.y + 90, C.white, 52, "left", true);
    this.text("KG TOTAL", tx, r.y + 135, C.grey, 22);
    const min = d.flow > 1e-3 ? d.fuel / d.flow / 60 : Infinity;
    this.text(`FLOW ${(d.flow * 60).toFixed(0)} KG/MIN`, tx, r.y + 210, C.white, 26);
    this.text(
      `ENDUR ${Number.isFinite(min) ? `${Math.floor(min)}:${String(Math.floor((min % 1) * 60)).padStart(2, "0")}` : "--:--"}`,
      tx,
      r.y + 255,
      C.white,
      26,
    );
    const rng = Number.isFinite(min) ? this.u.dist(d.gs * min * 60) : 0;
    this.text(`RANGE ${rng.toFixed(0)} ${this.u.distName}`, tx, r.y + 300, C.white, 26);
    this.text(`GW ${(d.mass / 1000).toFixed(1)} T`, tx, r.y + 360, C.cyan, 26, "left", true);
  }

  /** The STOVL: the craft from the side, its lift fan's door, its nozzle's angle; the hover's margin. */
  private stovlPage(r: PcdRect, d: PcdData) {
    const g = this.g;
    const S = d.stovl;
    const cx = r.x + r.w / 2,
      cy = r.y + 150;
    const k = r.w / 17;
    // (the side view, nose left)
    g.strokeStyle = C.grey;
    g.lineWidth = 3;
    g.beginPath();
    const side: [number, number][] = [
      [-7.7, 0.7],
      [-4.5, 1.6],
      [-2.8, 2.1],
      [0, 1.9],
      [3.6, 1.8],
      [5.0, 3.2],
      [6.4, 3.2],
      [6.2, 1.4],
      [7.2, 1.0],
      [6.0, 0.4],
      [-3, 0.1],
      [-7.7, 0.7],
    ];
    side.forEach(([x, y], i) => (i ? g.lineTo(cx + x * k, cy - y * k) : g.moveTo(cx + x * k, cy - y * k)));
    g.stroke();
    const conv = S?.conv ?? 0;
    // the fan's door, raised with the conversion
    g.strokeStyle = conv > 0.98 ? C.green : conv > 0 ? C.yellow : C.grey;
    g.lineWidth = 6;
    const da = conv * 68 * D;
    g.beginPath();
    g.moveTo(cx - 1.9 * k, cy - 2.05 * k);
    g.lineTo(cx - 1.9 * k - Math.cos(da) * 1.4 * k, cy - 2.05 * k - Math.sin(da) * 1.4 * k);
    g.stroke();
    // the fan's thrust down, the nozzle's along its angle
    const sw = S?.swivel ?? 0;
    const na = sw * 95 * D;
    g.strokeStyle = C.cyan;
    g.beginPath();
    g.moveTo(cx + 6.6 * k, cy - 1.0 * k);
    g.lineTo(cx + 6.6 * k + Math.cos(na) * 1.6 * k, cy - 1.0 * k + Math.sin(na) * 1.6 * k);
    g.stroke();
    if ((S?.clutch ?? 0) > 0) {
      g.strokeStyle = C.cyan;
      g.beginPath();
      g.moveTo(cx - 2.6 * k, cy);
      g.lineTo(cx - 2.6 * k, cy + 1.6 * k * (S?.clutch ?? 0));
      g.stroke();
    }
    const y = r.y + 270;
    this.text(
      S?.on ? (conv < 1 ? `CONVERTING ${Math.round(conv * 100)}%` : "STOVL MODE") : "CTOL — ⇧B CONVERT",
      r.x + 30,
      y,
      S?.on ? C.cyan : C.grey,
      28,
      "left",
      true,
    );
    this.text(`NOZZLE ${Math.round(sw * 95)}°`, r.x + 30, y + 40, C.white, 26);
    this.text(`DOORS ${conv > 0.98 ? "OPEN" : conv > 0 ? "TRANSIT" : "CLOSED"}`, r.x + 30, y + 78, C.white, 26);
    const margin = d.liftMax > 0 ? d.liftMax / (d.mass * 9.80665) : 0;
    this.text(
      `HOVER MARGIN ${margin > 0 ? `${((margin - 1) * 100).toFixed(0)}%` : "--"}`,
      r.x + 30,
      y + 116,
      margin < 1.02 ? C.yellow : C.green,
      26,
      "left",
      true,
    );
    if (S?.hover) this.text(`HOVER · VZ ${S.vz.toFixed(1)} M/S`, r.x + 30, y + 154, C.green, 26, "left", true);
  }

  /** The navigation: where, how fast, the wind, the nearest field. */
  private cni(r: PcdRect, d: PcdData) {
    const lat = `${d.lat >= 0 ? "N" : "S"} ${Math.abs(d.lat).toFixed(4)}°`,
      lon = `${d.lon >= 0 ? "E" : "W"} ${Math.abs(d.lon).toFixed(4)}°`;
    const rows: [string, string][] = [
      ["POS", `${lat}  ${lon}`],
      ["ALT", `${Math.round(this.u.alt(d.alt)).toLocaleString("en")} ${this.u.altName}`],
      ["RALT", `${Math.round(this.u.alt(d.agl)).toLocaleString("en")} ${this.u.altName}`],
      ["GS", `${Math.round(this.u.spd(d.gs))} ${this.u.spdName}`],
      ["TAS", `${Math.round(this.u.spd(d.tas))} ${this.u.spdName}  M${d.mach.toFixed(2)}`],
      ["VS", `${Math.round(this.u.vs(d.vs))} ${this.u.vsName}`],
      ["TRK", `${String(Math.round((((d.track / D) % 360) + 360) % 360)).padStart(3, "0")}°`],
      [
        "WIND",
        d.wind ? `${String(Math.round(d.wind.from)).padStart(3, "0")}° / ${Math.round(this.u.spd(d.wind.speed))} ${this.u.spdName}` : "--",
      ],
    ];
    // (W14i — the rows' pitch fitted to the body under the common head)
    const step = Math.min(46, (r.h - 110) / rows.length);
    rows.forEach(([a, b], i) => {
      this.text(a, r.x + 26, r.y + 30 + i * step, C.grey, 24);
      this.text(b, r.x + 130, r.y + 30 + i * step, C.white, 26, "left", true);
    });
    const ny = r.y + 30 + rows.length * step + 6;
    const near = nearest(d);
    if (near) {
      const eta = d.gs > 5 ? near.dist / d.gs / 60 : Infinity;
      this.text(`→ ${near.f.icao ?? ""} ${near.f.name.slice(0, 22)}`, r.x + 26, ny, C.cyan, 24, "left", true);
      this.text(
        `${String(Math.round(near.brg)).padStart(3, "0")}°  ${this.u.dist(near.dist).toFixed(1)} ${this.u.distName}  ETA ${Number.isFinite(eta) ? `${eta.toFixed(0)} MIN` : "--"}`,
        r.x + 26,
        ny + 36,
        C.white,
        24,
      );
    }
  }

  /** The standby attitude: the horizon, the pitch's lines, the bank. */
  private adi(r: PcdRect, d: PcdData) {
    const g = this.g;
    const cx = r.x + r.w / 2,
      cy = r.y + r.h / 2 - 20;
    const R = Math.min(r.w, r.h) * 0.4;
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, 2 * Math.PI);
    g.clip();
    g.translate(cx, cy);
    g.rotate(-d.bank);
    const ppd = R / 30;
    const off = (d.pitch / D) * ppd;
    g.fillStyle = C.sky;
    g.fillRect(-2 * R, -3 * R + off, 4 * R, 3 * R);
    g.fillStyle = C.brown;
    g.fillRect(-2 * R, off, 4 * R, 3 * R);
    g.strokeStyle = C.white;
    g.lineWidth = 2;
    for (let p = -30; p <= 30; p += 10) {
      if (!p) continue;
      const y = off - p * ppd;
      g.beginPath();
      g.moveTo(-R * 0.25, y);
      g.lineTo(R * 0.25, y);
      g.stroke();
      this.text(String(Math.abs(p)), R * 0.35, y, C.white, 18, "center");
    }
    g.restore();
    g.strokeStyle = C.yellow;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(cx - R * 0.5, cy);
    g.lineTo(cx - R * 0.15, cy);
    g.lineTo(cx - R * 0.08, cy + 14);
    g.moveTo(cx + R * 0.5, cy);
    g.lineTo(cx + R * 0.15, cy);
    g.lineTo(cx + R * 0.08, cy + 14);
    g.stroke();
    this.text(`${Math.round(this.u.spd(d.tas))} ${this.u.spdName}`, r.x + 30, r.y + r.h - 40, C.white, 28, "left", true);
    this.text(`${Math.round(this.u.alt(d.alt))} ${this.u.altName}`, r.x + r.w - 30, r.y + r.h - 40, C.white, 28, "right", true);
  }

  /** The integrated cautions and warnings: each alert in its colour, the gravest first (warnings red, cautions
   *  amber, advisories white); in a fight, the damage. */
  private icaws(r: PcdRect, d: PcdData) {
    const g = this.g;
    const rank = { warning: 0, caution: 1, advisory: 2 } as const;
    const list = [...d.alerts].sort((a, b) => rank[a.level] - rank[b.level]);
    // (the counts in the page's head — W14i)
    let y = r.y + 30;
    if (!list.length) this.text("NO FAULTS", r.x + r.w / 2, r.y + r.h / 2 - 20, C.green, 34, "center", true);
    for (const a of list.slice(0, Math.floor((r.h - 150) / 48))) {
      const c = a.level === "warning" ? C.red : a.level === "caution" ? C.amber : C.white;
      if (a.level === "warning") {
        g.fillStyle = c;
        g.fillRect(r.x + 16, y - 20, r.w - 32, 40);
      } else {
        g.strokeStyle = c;
        g.lineWidth = 2;
        g.strokeRect(r.x + 16, y - 20, r.w - 32, 40);
      }
      this.text(a.text.toUpperCase().slice(0, 34), r.x + 30, y, a.level === "warning" ? "#000" : c, 22, "left", true);
      y += 48;
    }
    // (in a fight: the damage taken)
    if (d.damage !== undefined && d.damage > 0) {
      const yb = r.y + r.h - 50,
        w = r.w - 200;
      this.text("DAMAGE", r.x + 24, yb, C.grey, 22);
      g.strokeStyle = C.frame;
      g.lineWidth = 2;
      g.strokeRect(r.x + 130, yb - 14, w, 28);
      g.fillStyle = d.damage > 0.6 ? C.red : d.damage > 0.3 ? C.amber : C.yellow;
      g.fillRect(r.x + 133, yb - 11, (w - 6) * Math.min(d.damage, 1), 22);
      this.text(`${Math.round(d.damage * 100)}%`, r.x + r.w - 24, yb, C.white, 24, "right", true);
    }
  }

  /** The checklists: each item checked from the flight's state. */
  private ckl(r: PcdRect, d: PcdData) {
    // (the approach's speed at this weight, the automatic landing's own — controller/ils.ts —, and a margin: 82.3 m/s for every
    //  weight until 29 Dec 2026, under the C's approach, its item never checked)
    const vMax = approachSpeed(d.mass, VESSELS.f35.aero!.wing!.S) + 8;
    const lists: { title: string; items: [string, boolean][] }[] = d.onGround
      ? [
          {
            title: "BEFORE TAKEOFF",
            items: [
              ["CANOPY CLOSED", true],
              ["FLAPS ½ (P)", d.flaps >= 0.5],
              ["SPD BRK IN", d.brake < 0.05],
              ["FUEL > JOKER", d.fuel > 0.35 * d.fuelFull],
              ["THROTTLE MIL / AB (W, ⇧W)", d.throttle > 0.95],
            ],
          },
        ]
      : d.stovl?.on
        ? [
            {
              title: "VERTICAL LANDING",
              items: [
                ["CONVERSION COMPLETE", (d.stovl?.conv ?? 0) >= 1],
                ["GEAR DOWN (G)", d.gear > 0.99],
                ["HOVER MARGIN > 2%", d.liftMax > 1.02 * d.mass * 9.80665],
                ["BELOW 65 M/S: HOVER", !!d.stovl?.hover],
                ["DESCEND: ALT (HELD)", !!d.stovl?.hover && d.stovl.vz < 0],
              ],
            },
          ]
        : [
            {
              title: "APPROACH",
              items: [
                ["GEAR DOWN (G)", d.gear > 0.99],
                ["FLAPS FULL (P)", d.flaps >= 1],
                [`SPEED < ${Math.round(this.u.spd(vMax))} ${this.u.spdName}`, d.tas < vMax],
                ["AOA 10–14°", d.alpha > 10 * D && d.alpha < 14 * D],
                ["FUEL > BINGO", d.fuel > 0.2 * d.fuelFull],
              ],
            },
          ];
    let y = r.y + 40;
    for (const L of lists) {
      this.text(L.title, r.x + 26, y, C.cyan, 28, "left", true);
      y += 54;
      for (const [s, ok] of L.items) {
        this.text(ok ? "■" : "□", r.x + 30, y, ok ? C.green : C.yellow, 26);
        this.text(s, r.x + 70, y, ok ? C.green : C.white, 25);
        y += 46;
      }
    }
  }
}

/** The nearest airfield: its distance [m] and bearing [°]. */
function nearest(d: PcdData): { f: PcdField; dist: number; brg: number } | null {
  let best: { f: PcdField; dist: number; brg: number } | null = null;
  // (the game's sites and the world's airfields a jet lands on — a paved runway of 1 200 m: PLAN-RADAR-AAA RD13)
  const world: PcdField[] = (d.world ?? [])
    .map((f) => ({ f, w: f.runways.filter((x) => x.surface === "paved" && x.len >= 1200).sort((a, b) => b.len - a.len)[0] }))
    .filter((x) => x.w)
    .map(({ f, w }) => ({ name: f.name, icao: f.icao || f.ident, lat: f.lat, lon: f.lon, rwy: w!.hdg }));
  for (const f of [...d.fields, ...world]) {
    const p1 = d.lat * D,
      p2 = f.lat * D,
      dl = (f.lon - d.lon) * D;
    const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    const dist = 2 * 6.371e6 * Math.asin(Math.min(1, Math.sqrt(a)));
    const brg =
      (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / D + 360) % 360;
    if (!best || dist < best.dist) best = { f, dist, brg };
  }
  return best;
}

export type { V3 as PcdV3 };

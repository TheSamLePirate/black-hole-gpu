// A display-only snapshot for the independent crew page. SI, degrees for geographic coordinates,
// radians for angles (heading, attitude, track); radar offsets east/north/up in metres. No dependency on the simulator.
// Version 1 grows only by optional blocks: an older console ignores them, a newer one shows what an older pilot sends.
import type { MapApproach } from "../world/approach-draw";
import type { ObcCrewSnapshot } from "../obc/types";
import { type InstrumentDrx, type InstrumentFoot, readDrx, readFoot } from "./instruments-drone";
import { type InstrumentGuide, readGuide } from "./instruments-guide";
import { type InstrumentExo, readExo } from "./instruments-school";
import { type InstrumentA320, readA320 } from "./instruments-a320";
import { type InstrumentHeli, readHeli } from "./instruments-heli";
import { type InstrumentShuttle, readShuttle } from "./instruments-shuttle";
import { list, obj, one, str } from "./instruments-shape";
import { type InstrumentSpace, readSpace } from "./instruments-space";
import { type PicBlock, readPicBlock } from "./picture";
export const INSTRUMENT_KEYS = ["alt", "speed", "vz", "g", "q", "mach", "heat", "throttle", "fuel", "tau"] as const;
export type InstrumentKey = (typeof INSTRUMENT_KEYS)[number];
export interface InstrumentContact {
  id: string;
  name: string;
  e: number;
  n: number;
  dz: number;
  iff: string;
  locked: boolean;
}
/** The flight's state: attitude and path [rad], speeds [m/s], heights [m], loads [g]. */
export interface InstrumentFlight {
  pitch: number;
  bank: number;
  hdg: number;
  track?: number;
  fpa?: number;
  aoa?: number;
  beta?: number;
  tas?: number;
  eas?: number;
  gs?: number;
  /** height over the ground [m] (the radio altimeter's) */
  agl?: number;
  nz?: number;
  gMax?: number;
  buffet?: number;
  stallAoa?: number;
  /** the wind: its speed [m/s], where it blows from [rad] */
  wind?: { spd: number; from: number };
  /** the straight path's seconds to the ground (the GPWS's) */
  terrain?: number;
}
/** The autopilot, its targets (null: not held: the altitude [m], the heading [rad], the speed [m/s]) and the assistance flown. */
export interface InstrumentAuto {
  mode: string;
  assist: string;
  alt: number | null;
  hdg: number | null;
  spd: number | null;
  ab: boolean;
  lnav: boolean;
  vnav: boolean;
  auto: string;
  hold: string;
  sas: boolean;
  order: string;
  hub: { title: string; phase: string; next: string; bar: number | null } | null;
  /** the jet's holds (AP: its altitude or heading held) and autothrottle (its speed held) engaged — the game's own
   *  lamps, its PCD's; absent from an older pilot (the console then reads them off the selectors) */
  ap?: boolean;
  athr?: boolean;
}
/** The flight plan's guidance: to the active waypoint and the vertical profile. */
export interface InstrumentNav {
  active: number;
  dist: number;
  brg: number;
  ete: number | null;
  xtk: number;
  dtk: number;
  phase: string;
  tod: number | null;
  altT: number | null;
  spdT: number | null;
  cruiseAlt: number;
  cruiseSpd: number;
  bingo: number | null;
  /** the plan's remaining fuel burn [kg] and time [s] from the active point to its end */
  fuelToGo: number | null;
  timeToGo: number | null;
}
/** The craft's systems; fractions 0…1, the fuel [kg], its flow [kg/s], the thrust [kN]. */
export interface InstrumentSystems {
  engine: string;
  spool: number | null;
  thrust: number | null;
  ab: number | null;
  flow: number | null;
  fuelKg: number | null;
  fuelFull: number | null;
  gear: number;
  gearDown: boolean;
  flaps: number;
  brake: number;
  stovl: string;
  hull: number | null;
  shield: number | null;
  damage: number | null;
  mass: number | null;
}
/** Everything else about: the real traffic, a mission's or a fight's units, the ships. Heights [m over the
 *  WGS84 ellipsoid], heading [rad], speed [m/s]; side "traffic" (real, ADS-B), hostile, friend, neutral, dead. */
export interface InstrumentTraffic {
  id: string;
  name: string;
  /** a missile, a decoy (a flare, chaff — PLAN-RADAR-AAA RD8's first step: on the crew's screens) */
  kind: "air" | "sea" | "ground" | "missile" | "decoy";
  side: string;
  lat: number;
  lon: number;
  alt: number | null;
  hdg: number | null;
  spd: number | null;
  type: string;
  /** the pilot's TCAS's grading of it (PLAN-RADAR-AAA RD4): proximate, a traffic or resolution advisory */
  adv?: "proximate" | "TA" | "RA";
}
/** The air-to-air refuelling (game/aar.ts, controller/aar.ts): the stage (the rendezvous `join`, behind the `hose`),
 *  the HUD's word (JOIN, PRE-CONTACT, CLEARED, CONTACT, FUEL FLOW, FULL, BREAKAWAY, DEPART), the way it is flown (auto,
 *  assisted, manual), the tanker's callsign and the hose's side; the fuel given and asked [kg], a practice's (the tanks
 *  not taking it); the probe's gap to the basket along the hose and off it [m], the closing speed [m/s], the hose
 *  pushed in [m] (locked) and its flow range and breakaway [m]; the pod's lights; the contacts and the misses; the
 *  tanker's distance [m]. */
/** (PLAN-DRONE-SIM-AAA DS11) The flown drone for the crew (its OSD's — ui/drone-osd.ts DroneOsdState): its airframe, armed, its mode
 *  (Betaflight's word: ACRO, ANGL, HOR — a photo drone's own), why it will not arm, its pack (voltage, cells, drawn, a photo drone's
 *  %), its throttle, its height over its take-off and its speed, its time armed, its props, its way home, its race. */
export interface InstrumentDrone {
  airframe: string;
  armed: boolean;
  mode: string;
  why: string[];
  voltage: number;
  cells: number;
  usedMah: number;
  pct: number | null;
  throttle: number;
  heightM: number;
  groundMs: number;
  armedS: number;
  props: number[];
  homeM: number | null;
  race: { status: "wait" | "run" | "done"; lap: number; laps: number; clock: number; gate: number; gates: number } | null;
}

export interface InstrumentAar {
  stage: "join" | "hose";
  phase: string;
  mode: "auto" | "assisted" | "manual";
  tanker: string;
  side: "left" | "right";
  given: number;
  want: number;
  practice: boolean;
  along: number | null;
  off: number | null;
  closure: number | null;
  takeup: number | null;
  flow: [number, number];
  whip: number;
  lights: "off" | "amber" | "green" | "red";
  contacts: number;
  misses: number;
  dist: number | null;
}
/** A mission's places: the zones to reach, a SAM's reach [m]. */
export interface InstrumentZone {
  lat: number;
  lon: number;
  r: number;
  name: string;
  kind: "zone" | "threat";
  waiting: boolean;
}
export interface InstrumentSnapshot extends InstrumentSpace {
  v: 1;
  t: number;
  body: string;
  metrics: Partial<Record<InstrumentKey, number>>;
  geo: { lat: number; lon: number; heading: number } | null;
  /** the radar: its mode, its contacts; the track the pilot selected (its picture's id — PLAN-RADAR-AAA RD9) */
  radar: { mode: string; contacts: InstrumentContact[]; selected?: string | null } | null;
  route: { lat: number; lon: number; name: string; alt?: number; spd?: number }[];
  /** the predicted path; t its seconds from now, h its height [m] when sent */
  ahead: { lat: number; lon: number; t?: number; h?: number }[];
  flight?: InstrumentFlight | null;
  auto?: InstrumentAuto | null;
  nav?: InstrumentNav | null;
  sys?: InstrumentSystems | null;
  ils?: { id: string; loc: number | null; gs: number | null; dme: number; phase: string } | null;
  /** the flight director (PLAN-APPROCHES AP7b): the path's angle and the bank still to take [°] (> 0: up, right), whose guidance —
   *  the F-35's approach (« ils ») or the A320's FMGC (« fmgc ») */
  fd?: { pitch: number; roll: number; src: string } | null;
  /** the approach chosen (PLAN-APPROCHES AP6): the selection — each part « auto » or named — and its generation; what was last
   *  flown (the airfield, the approach, its kind and source, why) */
  /** the approach drawn (PLAN-APPROCHES AP6: world/approach-draw.ts MapApproach — the crew's radar, ND, Approach view) */
  apprMap?: MapApproach | null;
  appr?: {
    sel: { field: string; rwy: string; approach: string; via: string };
    gen: number;
    flown: { field: string; id: string; kind: string; source: string; why: string } | null;
  } | null;
  /** the orbit: apsides' heights [km], inclination [°], eccentricity, period and times to the apsides [s]; the body's
   *  radius and the semi-major axis [km], the apsides' true anomalies [rad] (PLAN-VAISSEAUX K1: the ORBIT card's
   *  figure was the Earth's) */
  orbit?: {
    pe: number;
    ap: number;
    inc: number;
    ecc: number;
    period: number | null;
    tPe: number | null;
    tAp: number | null;
    radius?: number;
    a?: number;
  } | null;
  /** the next event on the free-fall path, and the mission's objective */
  next?: { kind: string; name: string; in: number; body?: string } | null;
  msn?: { name: string; brg: number; dist: number; dz: number } | null;
  /** the alerts lit (STALL, GEAR, PULL UP, BINGO…) */
  warn?: string[];
  /** the alerts the pilot's HUD lights (ui/hud/alerts.ts), the gravest first, in both languages: absent from an older pilot */
  alerts?: InstrumentAlert[];
  /** the flown helicopter's (absent: another craft) */
  heli?: InstrumentHeli | null;
  /** the flown Space Shuttle's (absent: another craft) */
  sts?: InstrumentShuttle | null;
  /** the flown drone beyond its OSD (absent: another craft) */
  drx?: InstrumentDrx | null;
  /** the pilot follows another player: his craft is flown by its autopilot, its orders refused (absent: he flies it, or an older pilot) */
  held?: boolean;
  /** the pilot on foot, out of his craft (absent: aboard) */
  foot?: InstrumentFoot | null;
  /** the autopilot at work as the pilot's own card shows it — its phase, its figures, its graph (null: none; absent: an older pilot) */
  guide?: InstrumentGuide | null;
  /** the exercise under way — a lesson, a challenge, a mission, a rescue, a race (null: none; absent: an older pilot) */
  exo?: InstrumentExo | null;
  /** the A320's pedestal: its levers (absent: another craft) */
  a32?: InstrumentA320 | null;
  /** the F-35's weapons (the crew's backseater — PLAN-CREW-ACTIONS A5): a fight running, the weapon chosen, the stores
   *  left, the radar's mode, its lock's name */
  arms?: { live: boolean; sel: string; stores: Record<string, number>; mode: string; lock: string } | null;
  /** the Sun seen from the body flown about: the point under it [°] on the body's own axes (the globe's day and night) */
  sun?: { lat: number; lon: number } | null;
  /** the air-to-air refuelling engaged (absent: none, or an older pilot) */
  aar?: InstrumentAar | null;
  /** (DS11) the flown drone (absent: another craft, or an older pilot) */
  drone?: InstrumentDrone | null;
  /** the A320's FCU and FMA (PLAN-CREW-COCKPIT CK2 — controller/fcu-acts.ts): its windows, lamps and modes; absent: not the A320 */
  fcu?: FcuState | null;
  /** an aircraft's systems (PLAN-CREW-COCKPIT CK3): the A320's ECAM — its E/WD's warnings and procedures, its memos, the STATUS page,
   *  the master lights, the failures active —, the damage by zones (F-35, A320 — game/damage.ts); absent: none (another craft) */
  jsys?: InstrumentJsys | null;
  /** the crew's orders (net/crewcmd.ts): the pilot's lock open, the families that can be done now */
  caps?: {
    on: boolean;
    fam: string[];
    /** the pilot holds the ground stations' orders and messages the light's time himself (AUDIT-CREW priority 6): a
     *  console sends them at once — absent (an older pilot): the console delays them */
    hold?: boolean;
    /** the crew screens the pilot has accepted aboard (their slots): live; the others are on the ground */
    aboard?: number[];
  } | null;
  /** sent once a second at most: absent, the last list stands */
  traffic?: InstrumentTraffic[];
  /** the fight about the pilot every snapshot (RD1): its targets, its missiles, its decoys — newer than `traffic` */
  tracks?: InstrumentTraffic[];
  /** the pilot's tactical picture, compact (PLAN-RADAR-AAA RD5 — net/picture.ts): every track, the truth and what his
   *  sensors hold, four times a second */
  pic?: PicBlock;
  zones?: InstrumentZone[];
  /** embedded Linux OBC state mirror (lightweight terminal tail & status) */
  obc?: ObcCrewSnapshot | null;
}

export interface InstrumentAlert {
  id: string;
  lv: "caution" | "warning";
  fr: string;
  en: string;
}
const readAlerts = list(obj({ id: str(24), lv: one("caution", "warning"), fr: str(72), en: str(72) }), 8);

/** What the FCU shows and the FMA says (the crew's FCU, its PFD's head): the windows (dashed: managed), the lamps, the modes. */
export interface FcuState {
  spd: number;
  mach: number;
  machMode: boolean;
  spdManaged: boolean;
  hdg: number;
  hdgManaged: boolean;
  alt: number;
  altStep: number;
  vs: number;
  fpa: number;
  trkFpa: boolean;
  ap1: boolean;
  ap2: boolean;
  athr: boolean;
  athrActive: boolean;
  fd1: boolean;
  fd2: boolean;
  loc: boolean;
  appr: boolean;
  exped: boolean;
  /** the FMA's columns: the thrust, the vertical (engaged, armed), the lateral (engaged, armed) */
  thrust: string;
  vert: string;
  vertArmed: string;
  lat: string;
  latArmed: string;
  phase: string;
}

const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const label = (x: unknown, n = 64) => (typeof x === "string" ? x.slice(0, n) : "");
const num = (x: unknown) => (finite(x) ? x : undefined);
const opt = (x: unknown) => (finite(x) ? x : null);
const place = (x: unknown): x is { lat: number; lon: number } =>
  record(x) && finite(x.lat) && finite(x.lon) && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180;
/** keep only the finite optional numbers (an object of them) */
function numbers<T>(x: Record<string, unknown>, keys: readonly string[]): Partial<T> {
  const out: Record<string, number> = {};
  for (const k of keys) if (finite(x[k])) out[k] = x[k];
  return out as Partial<T>;
}

function readFlight(x: unknown): InstrumentFlight | null {
  if (!record(x) || !finite(x.pitch) || !finite(x.bank) || !finite(x.hdg)) return null;
  const f: InstrumentFlight = {
    pitch: x.pitch,
    bank: x.bank,
    hdg: x.hdg,
    ...numbers<InstrumentFlight>(x, [
      "track",
      "fpa",
      "aoa",
      "beta",
      "tas",
      "eas",
      "gs",
      "agl",
      "nz",
      "gMax",
      "buffet",
      "stallAoa",
      "terrain",
    ]),
  };
  if (record(x.wind) && finite(x.wind.spd) && finite(x.wind.from)) f.wind = { spd: x.wind.spd, from: x.wind.from };
  return f;
}
function readAuto(x: unknown): InstrumentAuto | null {
  if (!record(x)) return null;
  const h = record(x.hub) ? x.hub : null;
  return {
    mode: label(x.mode, 16),
    assist: label(x.assist, 16),
    alt: opt(x.alt),
    hdg: opt(x.hdg),
    spd: opt(x.spd),
    ab: x.ab === true,
    lnav: x.lnav === true,
    vnav: x.vnav === true,
    auto: label(x.auto, 16),
    hold: label(x.hold, 16),
    sas: x.sas === true,
    order: label(x.order, 16),
    hub: h ? { title: label(h.title), phase: label(h.phase), next: label(h.next, 96), bar: opt(h.bar) } : null,
    ...(typeof x.ap === "boolean" ? { ap: x.ap } : {}),
    ...(typeof x.athr === "boolean" ? { athr: x.athr } : {}),
  };
}
function readNav(x: unknown): InstrumentNav | null {
  if (!record(x) || !finite(x.active) || !finite(x.dist) || !finite(x.brg)) return null;
  return {
    active: Math.max(0, Math.min(63, Math.round(x.active))),
    dist: x.dist,
    brg: x.brg,
    ete: opt(x.ete),
    xtk: num(x.xtk) ?? 0,
    dtk: num(x.dtk) ?? x.brg,
    phase: label(x.phase, 16),
    tod: opt(x.tod),
    altT: opt(x.altT),
    spdT: opt(x.spdT),
    cruiseAlt: num(x.cruiseAlt) ?? 0,
    cruiseSpd: num(x.cruiseSpd) ?? 0,
    bingo: opt(x.bingo),
    fuelToGo: opt(x.fuelToGo),
    timeToGo: opt(x.timeToGo),
  };
}
function readSystems(x: unknown): InstrumentSystems | null {
  if (!record(x)) return null;
  return {
    engine: label(x.engine, 24),
    spool: opt(x.spool),
    thrust: opt(x.thrust),
    ab: opt(x.ab),
    flow: opt(x.flow),
    fuelKg: opt(x.fuelKg),
    fuelFull: opt(x.fuelFull),
    gear: num(x.gear) ?? 0,
    gearDown: x.gearDown === true,
    flaps: num(x.flaps) ?? 0,
    brake: num(x.brake) ?? 0,
    stovl: label(x.stovl, 16),
    hull: opt(x.hull),
    shield: opt(x.shield),
    damage: opt(x.damage),
    mass: opt(x.mass),
  };
}

const AAR_MODES = new Set(["auto", "assisted", "manual"]);
const LIGHTS = new Set(["off", "amber", "green", "red"]);
function readAar(x: unknown): InstrumentAar | null {
  if (!record(x) || !finite(x.given) || !finite(x.want)) return null;
  const fl =
    Array.isArray(x.flow) && finite(x.flow[0]) && finite(x.flow[1]) ? (x.flow as [number, number]) : ([0.9, 4.6] as [number, number]);
  return {
    stage: x.stage === "join" ? "join" : "hose",
    phase: label(x.phase, 16),
    mode: AAR_MODES.has(x.mode as string) ? (x.mode as InstrumentAar["mode"]) : "manual",
    tanker: label(x.tanker, 24),
    side: x.side === "left" ? "left" : "right",
    given: Math.max(0, x.given),
    want: Math.max(0, x.want),
    practice: x.practice === true,
    along: opt(x.along),
    off: opt(x.off),
    closure: opt(x.closure),
    takeup: opt(x.takeup),
    flow: [fl[0], fl[1]],
    whip: num(x.whip) ?? 6.5,
    lights: LIGHTS.has(x.lights as string) ? (x.lights as InstrumentAar["lights"]) : "off",
    contacts: Math.max(0, Math.round(num(x.contacts) ?? 0)),
    misses: Math.max(0, Math.round(num(x.misses) ?? 0)),
    dist: opt(x.dist),
  };
}

const RACE_STATUS = new Set(["wait", "run", "done"]);
/** (DS11) The drone's block read: its numbers finite and bounded, its words capped. */
function readDroneBlock(x: unknown): InstrumentDrone | null {
  if (!record(x) || !finite(x.voltage) || !finite(x.heightM)) return null;
  const box = (v: unknown, lo: number, hi: number, d = 0) => Math.min(hi, Math.max(lo, num(v) ?? d));
  const r = record(x.race) && RACE_STATUS.has(x.race.status as string) ? x.race : null;
  return {
    airframe: label(x.airframe, 24),
    armed: x.armed === true,
    mode: label(x.mode, 12),
    why: Array.isArray(x.why) ? x.why.slice(0, 4).map((w) => label(w, 24)) : [],
    voltage: box(x.voltage, 0, 60),
    cells: Math.round(box(x.cells, 1, 12, 4)),
    usedMah: box(x.usedMah, 0, 1e5),
    pct: finite(x.pct) ? box(x.pct, 0, 100) : null,
    throttle: box(x.throttle, 0, 1),
    heightM: box(x.heightM, -1e4, 1e5),
    groundMs: box(x.groundMs, 0, 500),
    armedS: box(x.armedS, 0, 1e6),
    props: Array.isArray(x.props) ? x.props.slice(0, 8).map((h) => box(h, 0, 1, 1)) : [],
    homeM: finite(x.homeM) ? box(x.homeM, 0, 1e7) : null,
    race: r
      ? {
          status: r.status as "wait" | "run" | "done",
          lap: Math.round(box(r.lap, 0, 99)),
          laps: Math.round(box(r.laps, 1, 99, 1)),
          clock: box(r.clock, 0, 1e5),
          gate: Math.round(box(r.gate, 0, 99)),
          gates: Math.round(box(r.gates, 1, 99, 1)),
        }
      : null,
  };
}

/** An aircraft's systems (CK3): the ECAM (the A320's) and the damage. */
export interface InstrumentJsys {
  ecam: {
    ew: { t: string; c: string }[];
    memo: { t: string; c: string }[];
    sts: { left: { t: string; c: string }[]; right: { t: string; c: string }[] };
    mw: boolean;
    mc: boolean;
    page: string | null;
    fails: { id: string; name: string; cat: string }[];
  } | null;
  /** the A320's own figures (its SD's): each engine's N1, N2 [%], EGT [°C], fuel flow [kg/h], running; the tanks [kg] — left outer,
   *  left inner, centre, right inner, right outer —; the hydraulic systems' pressures [psi] — green, blue, yellow —; the buses [V] */
  a320?: {
    eng: { n1: number; n2: number; egt: number; ff: number; on: boolean }[];
    tanks: number[];
    hyd: number[];
    bus: Record<string, number>;
  } | null;
  dmg: {
    hp: Record<string, number>;
    fire: boolean[];
    out: boolean[];
    bottles: number;
    leak: number;
    gearJammed: boolean;
  } | null;
}
const rows = (x: unknown, n = 24) =>
  Array.isArray(x)
    ? x
        .slice(0, n)
        .filter(record)
        .map((r) => ({ t: label(r.t, 32), c: label(r.c, 1) }))
    : [];
/** An aircraft's systems read back (every line short, every figure finite; null: none or malformed). */
export function readJsys(x: unknown): InstrumentJsys | null {
  if (!record(x)) return null;
  const e = record(x.ecam) ? x.ecam : null;
  const d = record(x.dmg) && record(x.dmg.hp) ? x.dmg : null;
  const bools = (v: unknown) => (Array.isArray(v) ? v.slice(0, 2).map((b) => b === true) : []);
  const A = record(x.a320) ? x.a320 : null;
  const nums = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n).map((k) => (finite(k) ? k : 0)) : []);
  return {
    a320: A
      ? {
          eng: Array.isArray(A.eng)
            ? A.eng
                .slice(0, 2)
                .filter(record)
                .map((g) => ({ n1: num(g.n1) ?? 0, n2: num(g.n2) ?? 0, egt: num(g.egt) ?? 0, ff: num(g.ff) ?? 0, on: g.on === true }))
            : [],
          tanks: nums(A.tanks, 5),
          hyd: nums(A.hyd, 3),
          bus: record(A.bus)
            ? (numbers<Record<string, number>>(A.bus as Record<string, unknown>, [
                "ac-1",
                "ac-2",
                "ac-ess",
                "dc-1",
                "dc-2",
                "dc-ess",
              ]) as Record<string, number>)
            : {},
        }
      : null,
    ecam: e
      ? {
          ew: rows(e.ew),
          memo: rows(e.memo),
          sts: { left: rows(record(e.sts) ? e.sts.left : null), right: rows(record(e.sts) ? e.sts.right : null) },
          mw: e.mw === true,
          mc: e.mc === true,
          page: typeof e.page === "string" ? e.page.slice(0, 24) : null,
          fails: Array.isArray(e.fails)
            ? e.fails
                .slice(0, 16)
                .filter(record)
                .map((f) => ({ id: label(f.id, 24), name: label(f.name, 48), cat: label(f.cat, 24) }))
            : [],
        }
      : null,
    dmg: d
      ? {
          hp: numbers<Record<string, number>>(d.hp as Record<string, unknown>, [
            "eng1",
            "eng2",
            "wingL",
            "wingR",
            "tail",
            "fin",
            "body",
            "gear",
          ]) as Record<string, number>,
          fire: bools(d.fire),
          out: bools(d.out),
          bottles: Math.max(0, Math.round(num(d.bottles) ?? 0)),
          leak: Math.max(0, num(d.leak) ?? 0),
          gearJammed: d.gearJammed === true,
        }
      : null,
  };
}

const FCU_NUMS = ["spd", "mach", "hdg", "alt", "altStep", "vs", "fpa"] as const;
const FCU_FLAGS = [
  "machMode",
  "spdManaged",
  "hdgManaged",
  "trkFpa",
  "ap1",
  "ap2",
  "athr",
  "athrActive",
  "fd1",
  "fd2",
  "loc",
  "appr",
  "exped",
] as const;
const FCU_WORDS = ["thrust", "vert", "vertArmed", "lat", "latArmed", "phase"] as const;
/** The A320's FCU read back (every figure finite, every word short; null: none or malformed). */
export function readFcu(x: unknown): FcuState | null {
  if (!record(x) || !FCU_NUMS.every((k) => finite(x[k]))) return null;
  const out: Record<string, unknown> = {};
  for (const k of FCU_NUMS) out[k] = x[k];
  for (const k of FCU_FLAGS) out[k] = x[k] === true;
  for (const k of FCU_WORDS) out[k] = label(x[k], 24);
  return out as unknown as FcuState;
}

const KINDS = new Set(["air", "sea", "ground", "missile", "decoy"]);
function readTraffic(list: unknown[]): InstrumentTraffic[] {
  const out: InstrumentTraffic[] = [];
  for (const t of list.slice(0, 128)) {
    if (!place(t)) continue;
    const r = t as Record<string, unknown>;
    out.push({
      id: label(r.id, 32),
      name: label(r.name, 32),
      kind: KINDS.has(r.kind as string) ? (r.kind as InstrumentTraffic["kind"]) : "air",
      side: label(r.side, 12),
      lat: t.lat,
      lon: t.lon,
      alt: opt(r.alt),
      hdg: opt(r.hdg),
      spd: opt(r.spd),
      type: label(r.type, 16),
      ...(r.adv === "proximate" || r.adv === "TA" || r.adv === "RA" ? { adv: r.adv } : {}),
    });
  }
  return out;
}

/** Parse untrusted room events, bound all collections, discard unavailable/non-finite readings. */
export function readInstruments(x: unknown): InstrumentSnapshot | null {
  if (!record(x) || x.v !== 1 || !finite(x.t) || !record(x.metrics)) return null;
  const metrics: InstrumentSnapshot["metrics"] = {};
  for (const key of INSTRUMENT_KEYS) if (finite(x.metrics[key])) metrics[key] = x.metrics[key];
  const rawGeo = record(x.geo) ? x.geo : null;
  const heading = rawGeo?.heading;
  const geo = place(rawGeo) && finite(heading) ? { lat: rawGeo.lat, lon: rawGeo.lon, heading } : null;
  let radar: InstrumentSnapshot["radar"] = null;
  if (record(x.radar) && Array.isArray(x.radar.contacts)) {
    radar = { mode: label(x.radar.mode), contacts: [], selected: typeof x.radar.selected === "string" ? label(x.radar.selected) : null };
    for (const c of x.radar.contacts.slice(0, 48)) {
      if (!record(c) || !finite(c.e) || !finite(c.n) || !finite(c.dz)) continue;
      radar.contacts.push({ id: label(c.id), name: label(c.name), e: c.e, n: c.n, dz: c.dz, iff: label(c.iff), locked: c.locked === true });
    }
  }
  const ils = record(x.ils) && finite(x.ils.dme) ? x.ils : null;
  const fd = record(x.fd) && finite(x.fd.pitch) && finite(x.fd.roll) ? x.fd : null;
  const ap = record(x.appr) && record(x.appr.sel) && finite(x.appr.gen) ? x.appr : null;
  const apSel = ap ? (ap.sel as Record<string, unknown>) : null;
  const apFlown = ap && record(ap.flown) ? (ap.flown as Record<string, unknown>) : null;
  const orbit = record(x.orbit) && finite(x.orbit.pe) && finite(x.orbit.ap) ? x.orbit : null;
  const next = record(x.next) && finite(x.next.in) ? x.next : null;
  const msn = record(x.msn) && finite(x.msn.brg) && finite(x.msn.dist) ? x.msn : null;
  return {
    ...readSpace(x),
    ...(x.held === true ? { held: true } : {}),
    v: 1,
    t: x.t,
    body: label(x.body),
    metrics,
    geo,
    radar,
    route: Array.isArray(x.route)
      ? x.route
          .slice(0, 64)
          .filter(place)
          .map((p) => {
            const r = p as Record<string, unknown>;
            return { lat: p.lat, lon: p.lon, name: label(r.name), ...numbers<{ alt: number; spd: number }>(r, ["alt", "spd"]) };
          })
      : [],
    ahead: Array.isArray(x.ahead)
      ? x.ahead
          .slice(0, 96)
          .filter(place)
          .map((p) => ({ lat: p.lat, lon: p.lon, ...numbers<{ t: number; h: number }>(p as Record<string, unknown>, ["t", "h"]) }))
      : [],
    flight: readFlight(x.flight),
    auto: readAuto(x.auto),
    nav: readNav(x.nav),
    sys: readSystems(x.sys),
    ils: ils ? { id: label(ils.id, 32), loc: opt(ils.loc), gs: opt(ils.gs), dme: ils.dme as number, phase: label(ils.phase, 16) } : null,
    fd: fd
      ? {
          pitch: Math.max(-30, Math.min(30, fd.pitch as number)),
          roll: Math.max(-90, Math.min(90, fd.roll as number)),
          src: label(fd.src, 8),
        }
      : null,
    apprMap: readMapApproach(x.apprMap),
    ...(x.fcu !== undefined ? { fcu: readFcu(x.fcu) } : {}),
    ...(x.jsys !== undefined ? { jsys: readJsys(x.jsys) } : {}),
    appr:
      ap && apSel
        ? {
            sel: {
              field: label(apSel.field, 12),
              rwy: label(apSel.rwy, 8),
              approach: label(apSel.approach, 12),
              via: label(apSel.via, 12),
            },
            gen: ap.gen as number,
            flown: apFlown
              ? {
                  field: label(apFlown.field, 12),
                  id: label(apFlown.id, 12),
                  kind: label(apFlown.kind, 8),
                  source: label(apFlown.source, 8),
                  why: label(apFlown.why, 120),
                }
              : null,
          }
        : null,
    orbit: orbit
      ? {
          pe: orbit.pe as number,
          ap: orbit.ap as number,
          inc: num(orbit.inc) ?? 0,
          ecc: num(orbit.ecc) ?? 0,
          period: opt(orbit.period),
          tPe: opt(orbit.tPe),
          tAp: opt(orbit.tAp),
          ...numbers<{ radius: number; a: number }>(orbit, ["radius", "a"]),
        }
      : null,
    next: next
      ? {
          kind: label(next.kind, 16),
          name: label(next.name),
          in: next.in as number,
          ...(typeof next.body === "string" ? { body: label(next.body, 24) } : {}),
        }
      : null,
    msn: msn ? { name: label(msn.name), brg: msn.brg as number, dist: msn.dist as number, dz: num(msn.dz) ?? 0 } : null,
    arms: record(x.arms)
      ? {
          live: x.arms.live === true,
          sel: label(x.arms.sel, 12),
          stores: record(x.arms.stores)
            ? Object.fromEntries(
                Object.entries(x.arms.stores)
                  .slice(0, 8)
                  .filter((e): e is [string, number] => finite(e[1]))
                  .map(([k, v]) => [k.slice(0, 12), v]),
              )
            : {},
          mode: label(x.arms.mode, 8),
          lock: label(x.arms.lock, 32),
        }
      : null,
    ...(x.aar !== undefined ? { aar: readAar(x.aar) } : {}),
    ...(x.drone !== undefined ? { drone: readDroneBlock(x.drone) } : {}),
    sun: place(x.sun) ? { lat: (x.sun as { lat: number }).lat, lon: (x.sun as { lon: number }).lon } : null,
    caps:
      record(x.caps) && Array.isArray(x.caps.fam)
        ? {
            on: x.caps.on === true,
            fam: x.caps.fam
              .slice(0, 8)
              .filter((f): f is string => typeof f === "string")
              .map((f) => f.slice(0, 12)),
            ...(x.caps.hold === true ? { hold: true } : {}),
            ...(Array.isArray(x.caps.aboard)
              ? { aboard: x.caps.aboard.slice(0, 8).filter((k): k is number => Number.isInteger(k) && k >= 0 && k < 64) }
              : {}),
          }
        : null,
    ...(Array.isArray(x.traffic) ? { traffic: readTraffic(x.traffic) } : {}),
    ...(Array.isArray(x.tracks) ? { tracks: readTraffic(x.tracks.slice(0, 64)) } : {}),
    ...(() => {
      const pic = readPicBlock(x.pic);
      return pic ? { pic } : {};
    })(),
    ...(Array.isArray(x.zones)
      ? {
          zones: x.zones
            .slice(0, 48)
            .filter((z) => place(z) && finite((z as Record<string, unknown>).r))
            .map((z) => {
              const r = z as Record<string, unknown>;
              return {
                lat: r.lat as number,
                lon: r.lon as number,
                r: Math.min(Math.abs(r.r as number), 2e6),
                name: label(r.name),
                kind: r.kind === "threat" ? ("threat" as const) : ("zone" as const),
                waiting: r.waiting === true,
              };
            }),
        }
      : {}),
    warn: Array.isArray(x.warn)
      ? x.warn
          .slice(0, 12)
          .map((w) => label(w, 16))
          .filter(Boolean)
      : [],
    ...(Array.isArray(x.alerts) ? { alerts: readAlerts(x.alerts) } : {}),
    ...(x.heli !== undefined ? { heli: readHeli(x.heli) } : {}),
    ...(x.sts !== undefined ? { sts: readShuttle(x.sts) } : {}),
    ...(x.drx !== undefined ? { drx: readDrx(x.drx) } : {}),
    ...(x.foot !== undefined ? { foot: readFoot(x.foot) } : {}),
    ...(x.guide !== undefined ? { guide: x.guide === null ? null : readGuide(x.guide) } : {}),
    ...(x.exo !== undefined ? { exo: readExo(x.exo) } : {}),
    ...(x.a32 !== undefined ? { a32: readA320(x.a32) } : {}),
    ...(record(x.obc)
      ? {
          obc: {
            phase:
              x.obc.phase === "booting" || x.obc.phase === "ready" || x.obc.phase === "suspended" || x.obc.phase === "error"
                ? x.obc.phase
                : "off",
            distro: label(x.obc.distro, 24) || "alpine-3.24",
            fbActive: x.obc.fbActive === true,
            dtauDt: finite(x.obc.dtauDt) ? x.obc.dtauDt : 1,
            activeScript: typeof x.obc.activeScript === "string" ? x.obc.activeScript.slice(0, 32) : null,
            lines: Array.isArray(x.obc.lines) ? x.obc.lines.slice(0, 20).map((s) => label(s, 96)) : [],
            cursorRow: finite(x.obc.cursorRow) ? Math.max(0, Math.min(23, Math.round(x.obc.cursorRow))) : 0,
            cursorCol: finite(x.obc.cursorCol) ? Math.max(0, Math.min(63, Math.round(x.obc.cursorCol))) : 0,
            seq: finite(x.obc.seq) ? Math.max(0, Math.round(x.obc.seq)) : 0,
          },
        }
      : {}),
  };
}

/** The approach drawn, read from a pilot's instruments (PLAN-APPROCHES AP6): its numbers finite, its lists bounded, its words cut. */
export function readMapApproach(x: unknown): MapApproach | null {
  if (!record(x) || !record(x.thr) || !finite(x.thr.lat) || !finite(x.thr.lon) || !finite(x.crs)) return null;
  const ll = (p: unknown): [number, number] | null =>
    Array.isArray(p) && finite(p[0]) && finite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? [p[0], p[1]] : null;
  const lls = (a: unknown, n: number) =>
    Array.isArray(a)
      ? a
          .slice(0, n)
          .map(ll)
          .filter((p): p is [number, number] => !!p)
      : [];
  const alt = (a: unknown): [number | null, number | null] | undefined =>
    Array.isArray(a) ? [finite(a[0]) ? a[0] : null, finite(a[1]) ? a[1] : null] : undefined;
  const roles = ["IAF", "IF", "FAF", "MAP", "fix"] as const;
  const fixes = (Array.isArray(x.fixes) ? x.fixes : []).slice(0, 24).flatMap((f: unknown) => {
    if (!record(f) || !finite(f.lat) || !finite(f.lon)) return [];
    const role = roles.includes(f.role as (typeof roles)[number]) ? (f.role as (typeof roles)[number]) : "fix";
    const a = alt(f.alt);
    return [{ name: label(f.name, 8), lat: f.lat, lon: f.lon, ...(a ? { alt: a } : {}), role }];
  });
  const others = (Array.isArray(x.others) ? x.others : []).slice(0, 16).flatMap((o: unknown) => {
    if (!record(o) || !record(o.thr) || !finite(o.thr.lat) || !finite(o.thr.lon) || !finite(o.crs)) return [];
    return [{ id: label(o.id, 12), rwy: label(o.rwy, 4), label: label(o.label, 48), thr: { lat: o.thr.lat, lon: o.thr.lon }, crs: o.crs }];
  });
  const H = record(x.hold) && finite(x.hold.lat) && finite(x.hold.lon) && finite(x.hold.crs) ? x.hold : null;
  const P = record(x.profile) && finite(x.profile.elev) && Array.isArray(x.profile.ground) ? x.profile : null;
  return {
    id: label(x.id, 12),
    field: label(x.field, 12),
    rwy: label(x.rwy, 4),
    label: label(x.label, 48),
    thr: { lat: x.thr.lat, lon: x.thr.lon },
    crs: x.crs,
    cone: x.cone === true,
    fixes,
    missed: lls(x.missed, 16),
    hold: H ? { lat: H.lat as number, lon: H.lon as number, crs: H.crs as number, right: H.right !== false } : null,
    join: lls(x.join, 8),
    engaged: x.engaged === true,
    profile: P ? { elev: P.elev as number, ground: (P.ground as unknown[]).slice(0, 26).map((z) => (finite(z) ? z : 0)) } : null,
    others,
  };
}

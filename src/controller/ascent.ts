// The CameraController — the Space Shuttle's ascent flown (docs/PLAN-NAVETTE-HELICOPTERES.md, N6b; src/shuttle/ascent.ts: what pushes it and
// its guidance; src/shuttle/stack.ts: what it carries): from the hold-down posts to the orbit — the boosters, the roll, the engines throttled
// about the greatest dynamic pressure, the boosters let go, the guidance to the cut-off, 3 g at most, the tank let go, then the orbital
// engines round the orbit off (the « circularize » autopilot). « Take-off » (U) flies it; let go (⌫), the pilot steers and the engines keep
// their own schedule, as the real one's « CSS ». The countdown (controller/launchpad.ts) lights it and lets it go.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { airAt, airPressure } from "../aero";
import { cameraFrame } from "../camera";
import { secondsPerM } from "../clock";
import type { CameraController, HubInfo, HubRow } from "../controls";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import { STACK } from "../launch/parts";
import { cross, dot, sub, unit, type Vec3 } from "../math/vec3";
import type { Renderer } from "../renderer";
import {
  BOOST_S,
  cutoffFor,
  ENGINE,
  firstStage,
  flyAhead,
  highPoint,
  MASS,
  type State,
  type Steer,
  steer,
  throttle,
} from "../shuttle/ascent";
import { type AbortMode, ATO, backSpeed, CONTINGENCY, cutLow, lostOf, round, RTLS } from "../shuttle/aborts";
import { fullStack, type Push, type Stack, stackPush } from "../shuttle/stack";
import { airLevelOver, groundVelocity } from "../system/our-surface";
import { issOrbit } from "../system/iss";
import { M_METRES, solarBody } from "../system/solar";
import { unitsFor } from "../ui/unitsys";
import { C_MPS } from "../units";
import {
  type Able,
  type Abort,
  ABORT_NAMES,
  abortRefused,
  beginAbort,
  bestOf,
  enginesOf,
  gliding,
  homeNow,
  isAbort,
  loftStep,
  lookAhead,
  lookAlone,
  openSea,
  returnStep,
  talCut,
} from "./aborts";
import { elements, orbitExtreme } from "../game/orbit";
import { equatorAxes } from "../game/place";
import { siteNamed } from "../game/sites";
import { WGS84_F } from "../system/ellipsoid";
import { fmtDur, spinAxis } from "./util";
import { handPower } from "./shuttle";
import { at } from "../shuttle/systems";
import { launchBang } from "./launchcine";
import { engineLevels } from "./launchfx";
import { padAround } from "./launchpad";
import { lent } from "./padroom";
import { bodyView } from "./netcraft";

/** the Earth's equatorial radius: the heights an orbit is told by [m]; its μ */
const RE = 6_378_137;
const MU = 3.986004418e14;
/** the cut-off's height over the ground's figure [m]; the orbit's low point there [km] */
const CUTOFF_H = 110e3;
const PERIGEE_KM = 60;

/** the usual power [%]; the main engines lit this long before the boosters, one after another [s] */
export const POWER = 104.5;
export const IGNITION = -6.6;
const STAGGER = 0.12;
/** the boosters held until they burn out for good, the tank after the cut-off [s] */
const BOOSTERS_OFF = BOOST_S + 3;
const TANK_OFF = 18;
/** the roll off the pad's heading [s]; the roll to heads up [s] */
const ROLL_AT = 8;
const HEADS_UP = 345;
export const GOAL = { altKm: 300, incDeg: 51.6 };

/** A piece let go, coasting on its own: its place and velocity from the Earth's centre, inertial [m, m/s], its axes, its turn. */
export interface Loose {
  id: (typeof STACK)[number]["id"];
  x: Vec3;
  v: Vec3;
  axes: [Vec3, Vec3, Vec3];
  w: Vec3;
  /** its mass over its drag area [kg/m²] */
  ballistic: number;
  t: number;
  /** another player's Shuttle's: its slot (controller/padroom.ts) */
  by?: number;
  fresh?: boolean;
  /** its separation motors: where they are and which way they burn, on its own axes */
  kick?: { at: Vec3[]; dir: Vec3 };
}

export interface Ascent {
  /** seconds since the boosters' ignition */
  t: number;
  /** the orbit wanted: its high point [km], its tilt [deg]; its plane's normal (home axes), the first stage's way over the ground [rad from the north] */
  altKm: number;
  incDeg: number;
  N: Vec3;
  az: number;
  /** bound for the station: its plane, then the rendezvous once in orbit */
  to: "iss" | null;
  /** the fin's side on the pad (home axes): kept until the roll */
  top: Vec3;
  steer: Steer;
  /** the two-body high point aimed this much over the one wanted [m]: what the Earth's flattening takes from it on the way there */
  lift: number;
  /** when the guidance is next corrected [s] */
  next: number;
  /** the orbit's low point at the cut-off [km] */
  periKm: number;
  /** the engines cut at [s]; the power now [%] */
  cut: number | null;
  power: number;
  /** what the computers ask of the engines that answer [%]; what each one that has lost its hydraulics is held at (0 the upper one, 1 the
   *  left, 2 the right): its valves stay where they were (the « hydraulic lock-up ») */
  asked: number;
  held: [number | null, number | null, number | null];
  /** the engine lost (0 the upper one, 1 the left, 2 the right) and when [s]; the abort under way (controller/aborts.ts) */
  out: { engine: number; t: number } | null;
  /** the second one */
  out2: { engine: number; t: number } | null;
  abort: Abort | null;
  /** what the crew's button has asked let go (« SRB SEP », « ET SEP », panel C3) */
  sep: "boosters" | "tank" | null;
  /** what two engines still allow, by the last look; the steering that look found, for the next one; the guidance has chosen */
  able: Able | null;
  ways: { rtls?: Steer };
  chosen: boolean;
  /** the push's slope over the horizon flown now [rad] (over 90°: back the way it came) */
  th: number;
  /** what has been said */
  said: Set<string>;
  /** the west, the south and the up on the craft's axes, the last frame's: the view about it stands on the horizon (ascentAround) */
  level: [Vec3, Vec3, Vec3];
  /** the last frame's figures, for the displays (`path`: the way it goes over the horizon [rad]; `q`: the greatest dynamic pressure [Pa]) */
  now: { h: number; v: number; apo: number; peri: number; path: number };
  /** its orbit's highest and lowest heights over the ellipsoid [m], as the flight's own status says them (game/status.ts). `now`'s are the
   *  guidance's, over the equator's radius: 4.9 km under them at Kennedy — « 0 km » at 3 km up on the crew's card, 29 Dec 2026 */
  over: { apo: number; peri: number };
  q: number;
  /** flown over the ground from the pad [m]; the way so far and the one the guidance sees ahead, for the card's graph [km, km] */
  down: number;
  flown: [number, number][];
  ahead: [number, number][];
  /** the same way ahead for its displays: the inertial speed [m/s], the height over the ground [m] */
  seen: [number, number][];
}
export interface AscentSave {
  t: number;
  altKm: number;
  incDeg: number;
  N: Vec3;
  az: number;
  top: Vec3;
  cut: number | null;
  down?: number;
  to?: "iss";
  /** the engine lost and when; the abort under way, its runway by its name */
  out?: { engine: number; t: number };
  out2?: { engine: number; t: number };
  abort?: { mode: AbortMode; leg: Abort["leg"]; site: string | null };
  /** the engines held by their lost hydraulics, at what power [%] */
  held?: Ascent["held"];
  stack: Stack;
}
/** The mean power of the engines running, those that answer at `free` [%]. */
const meanPower = (A: Ascent, free: number): number => {
  const run = RUNNING(A);
  return run.length ? run.reduce((s, k) => s + (A.held[k] ?? free), 0) / run.length : 0;
};
const RUNNING = (A: Ascent) => [0, 1, 2].filter((k) => !lostOf(A).includes(k));

/** What a frame of the ascent gives the flight computer. */
interface AscentFrame {
  att: { nose: Vec3; up: Vec3; throttle: number; burn: boolean } | null;
  push: Push;
  /** the share of the push this frame (the last one: what is left of the speed) */
  level: number;
  rate: number;
}

declare module "../controls" {
  interface CameraController {
    ascentStart: typeof ascentStart;
    ascentStep: typeof ascentStep;
    ascentBurnt: typeof ascentBurnt;
    ascentLevels: typeof ascentLevels;
    ascentLoose: typeof ascentLoose;
    ascentShips: typeof ascentShips;
    ascentFly: typeof ascentFly;
    ascentTurned: typeof ascentTurned;
    ascentOut: typeof ascentOut;
    ascentAbort: typeof ascentAbort;
    ascentSeparate: typeof ascentSeparate;
    ascentNow: typeof ascentNow;
    ascentHome: typeof ascentHome;
    ascentHub: typeof ascentHub;
    ascentSave: typeof ascentSave;
    ascentRestore: typeof ascentRestore;
    ascentEnd: typeof ascentEnd;
  }
}

const D = Math.PI / 180;
const mul = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** The three engines' levels `t` seconds from the boosters' ignition (0…1 of 100 %): lit one after another, 3 s to their power. */
export function ignition(time: number): [number, number, number] {
  return [2, 1, 0].map((k) => {
    const s = time - IGNITION - k * STAGGER;
    return s <= 0 ? 0 : Math.min(1, s / 3) ** 1.5;
  }) as [number, number, number];
}

/** Where the craft is about the Earth: from its centre, inertial, on the home axes. */
export function place(c: CameraController) {
  const nav = c.ourNav(cameraFrame(c.s));
  if (!nav || nav.ref !== "earth") return null;
  const x = mul(sub(nav.X, nav.refPos), M_METRES),
    v = mul(sub(nav.V, nav.refVel), C_MPS),
    g = mul(sub(groundVelocity("earth", nav.X, nav.t), nav.refVel), C_MPS);
  const r = Math.hypot(...x);
  const up = mul(x, 1 / r);
  // (its axis: spinAxis is the turn's vector, as long as it is fast)
  const pole = unit(spinAxis("earth", nav.t) as Vec3);
  const north = unit(plus(pole, up, -dot(pole, up)));
  return { nav, x, v, g, r, up, pole, north, east: cross(north, up), h: airLevelOver("earth", nav.X, nav.t) };
}
type Place = NonNullable<ReturnType<typeof place>>;

/** The plane of an orbit of this tilt through a place, flown north-east [°]: its normal; its way there (from the north, over the ground's
 *  own motion, at the orbit's speed). A tilt under the place's latitude: due east, the least there is. */
export function planeOf(
  p: Pick<Place, "up" | "north" | "east" | "g">,
  pole: Vec3,
  incDeg: number,
): { N: Vec3; az: number; incDeg: number } {
  const c = Math.hypot(...plus(pole, p.up, -dot(pole, p.up)));
  const k = Math.min(1, Math.max(-1, Math.cos(incDeg * D) / c));
  const N = unit(plus(mul(p.north, k), p.east, -Math.sqrt(1 - k * k)));
  const way = plus(mul(cross(N, p.up), 7870), p.g, -1);
  return { N, az: Math.atan2(dot(way, p.east), dot(way, p.north)), incDeg: Math.acos(k * c) / D };
}

/** standing on its pad: x west, y south, z up */
const UPRIGHT: [Vec3, Vec3, Vec3] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
/** The pad's view about the craft (launchpad.ts padAround) kept on the horizon as it climbs and turns under it. */
export function ascentAround(A: Ascent, o: { yaw: number; pitch: number; dist: number }): { eye: Vec3; aim: Vec3; up: Vec3 } {
  const p = padAround(o);
  const on = (v: Vec3) => plus(plus(mul(A.level[0], v[0]), A.level[1], v[1]), A.level[2], v[2]);
  const c: Vec3 = [0, -3, 2];
  return { eye: plus(on(sub(p.eye, c)), c), aim: c, up: A.level[2] };
}

/** What a climb has not known yet: no engine lost, no abort. */
const fresh = (): Pick<Ascent, "th" | "periKm" | "asked" | "held" | "out" | "out2" | "abort" | "sep" | "able" | "ways" | "chosen"> => ({
  periKm: PERIGEE_KM,
  asked: POWER,
  held: [null, null, null],
  out: null,
  out2: null,
  abort: null,
  sep: null,
  able: null,
  ways: {},
  chosen: false,
  th: Math.PI / 2,
});

/** How far under the station's orbit to fly [km], the station `ahead` degrees off at the lift-off: caught up in some nine turns — 0.08° a turn
 *  for each kilometre —, the pad's climb and the way round having let it gain fifteen more. */
export const underStation = (ahead: number) => Math.min(Math.max((ahead + 15) / (0.08 * 9), 50), 200);
/** The station's plane as its orbit is now, for a launch into it: planeOf's figures, the height to catch it from. */
export function stationPlane(
  p: Pick<Place, "up" | "north" | "east" | "g" | "pole" | "nav">,
): (ReturnType<typeof planeOf> & { altKm: number }) | null {
  const st = issOrbit(p.nav.t);
  if (!st) return null;
  const x = mul(sub(st.X, p.nav.refPos), M_METRES),
    v = mul(sub(st.V, p.nav.refVel), C_MPS);
  const N = unit(cross(x, v));
  const way = plus(mul(cross(N, p.up), 7870), p.g, -1);
  // (its mean height: half its long axis; how far ahead it is)
  const a = 1 / (2 / Math.hypot(...x) - dot(v, v) / MU);
  const ahead = (Math.atan2(dot(x, cross(N, p.up)), dot(x, p.up)) / D + 360) % 360;
  return {
    N,
    az: Math.atan2(dot(way, p.east), dot(way, p.north)),
    incDeg: Math.acos(dot(N, p.pole)) / D,
    altKm: (a - RE) / 1e3 - underStation(ahead),
  };
}

/** The hold-down bolts gone, the boosters lit: the ascent begins from where the Shuttle stands. `to`: bound for the station. */
function ascentStart(this: CameraController, to: "iss" | null = null): string {
  const p = place(this);
  const pose = this.activePoseNow();
  if (!p || !pose) return t("Ascent: from the Earth");
  const G = this.launchGoal;
  const station = to ? stationPlane(p) : null;
  const altKm = Math.min(Math.max(station?.altKm ?? G.altKm ?? GOAL.altKm, 185), 600);
  const P = station ?? planeOf(p, p.pole, G.incDeg ?? GOAL.incDeg);
  fleet.stack ??= fullStack();
  // (the bolts go as the thrust passes the weight: three tenths of a second in — NASA's reference ascent's own first instant)
  fleet.stack.boost = 0.3;
  this.orbiter.liftoff = this.time * secondsPerM(this.s) - 0.3;
  this.ascent = {
    ...fresh(),
    t: 0.3,
    altKm,
    incDeg: P.incDeg,
    N: P.N,
    az: P.az,
    to: station ? to : null,
    top: pose.ax[1] as Vec3,
    level: UPRIGHT,
    lift: 0,
    steer: { a: 0.5, b: -0.001, left: 0 },
    next: 0,
    cut: null,
    power: POWER,
    said: new Set(),
    now: { h: p.h, v: 0, apo: 0, peri: 0, path: Math.PI / 2 },
    over: { apo: 0, peri: 0 },
    q: 0,
    down: 0,
    flown: [[0, p.h / 1e3]],
    ahead: [],
    seen: [],
  };
  this.loose = [];
  this.setOurLanded(null);
  this.gearDown = false;
  this.gearExt = 0;
  this.pilot.throttle = 0;
  // (asked again while on, an autopilot is let go)
  this.pilot.auto = "none";
  this.pilot.setAuto("takeoff");
  return t("Lift-off");
}

/** The ascent over — reached its orbit, the craft lost, another flight —: what still hangs is let go with it. */
function ascentEnd(this: CameraController) {
  this.ascent = null;
  this.ascentPush = null;
  fleet.stack = null;
}

const say = (c: CameraController, A: Ascent, id: string, text: string) => {
  if (A.said.has(id)) return;
  A.said.add(id);
  c.onRadio?.(`${text[0]!.toUpperCase()}${text.slice(1)}.`, "mission");
};

/** What the autopilot asks and what pushes, this frame: null with nothing under way. `sec`: the frame's flight time. */
function ascentStep(this: CameraController, sec: number): AscentFrame | null {
  const A = this.ascent;
  const S = fleet.stack;
  if (!A) return null;
  const p = fleet.active === "shuttle" ? place(this) : null;
  if (!p || !S || this.ourLanded) {
    this.ascentEnd();
    return null;
  }
  const mp = fleet.massProps();
  const ax = this.activePoseNow()?.ax as [Vec3, Vec3, Vec3] | undefined;
  if (ax) A.level = [mul(p.east, -1), mul(p.north, -1), p.up].map((d) => ax.map((q) => dot(d, q)) as Vec3) as Ascent["level"];
  const rel = sub(p.v, p.g);
  const v = Math.hypot(...rel);
  const s: State = { r: p.r, vr: dot(p.v, p.up), vt: dot(p.v, unit(cross(A.N, p.up))), m: mp.mass };
  // (the engines that run; a decision taken once the boosters are gone: what they still allow looked at with the guidance's cycle)
  // (the crew's lever: the power the guidance counts on is the one it has)
  const usual = enginesOf(A, POWER);
  const hand = handPower(this.shuttle, usual.power);
  lockUps(this, A);
  const e3 = { ...usual, power: meanPower(A, hand ?? usual.power) };
  if (S.boost === null && A.cut === null && A.t >= A.next) ascentLook(this, A, p, s, S.tank ?? 0);
  const back = A.abort?.mode === "rtls" && S.boost === null;
  const loft = A.abort?.mode === "contingency" && S.boost === null;
  const to =
    A.abort?.mode === "tal"
      ? talCut(A, p, s, e3)
      : round(A.abort?.mode)
        ? cutLow(p.r - p.h + CUTOFF_H, RE + A.lift)
        : cutoffFor(p.r - p.h + CUTOFF_H, RE + A.altKm * 1e3 + A.lift, RE + A.periKm * 1e3);
  // the orbit it is on
  const v2 = dot(p.v, p.v),
    a = 1 / (2 / p.r - v2 / MU),
    hh = Math.hypot(...cross(p.x, p.v)),
    e = Math.sqrt(Math.max(0, 1 - (hh * hh) / (MU * a)));
  const auto = this.pilot.auto === "takeoff";

  // ---- the way to point
  const vg = Math.hypot(...plus(rel, p.up, -dot(rel, p.up)));
  const th0 = Math.atan2(dot(rel, p.up), vg);
  A.now = { h: p.h, v, apo: a > 0 ? a * (1 + e) - RE : Infinity, peri: a * (1 - e) - RE, path: th0 };
  const el = elements(MU, p.x, p.v, equatorAxes("earth", p.nav.t));
  A.over = { apo: orbitExtreme(el, RE, WGS84_F, true).h, peri: orbitExtreme(el, RE, WGS84_F).h };
  A.q = Math.max(A.q, this.airFlight.last?.out.q ?? 0);
  // (on the way back, back)
  A.down = Math.max(0, A.down + (((dot(rel, cross(A.N, p.up)) < 0 ? -vg : vg) * RE) / p.r) * sec);
  const last = A.flown[A.flown.length - 1]!,
    here: [number, number] = [A.down / 1e3, p.h / 1e3];
  // (a point where it has moved by a hundredth of the way done: some two hundred of them to the orbit)
  if (Math.hypot(here[0] - last[0], here[1] - last[1]) > 0.1 + 0.01 * (here[0] + here[1])) A.flown.push(here);
  let ahead = unit(plus(mul(p.north, Math.cos(A.az)), p.east, Math.sin(A.az)));
  let th: number;
  let side = 0;
  // (what is still wanted of speed, on the way back)
  let short = Number.POSITIVE_INFINITY;
  if (S.boost !== null) th = v < 25 ? Math.PI / 2 : firstStage(v, th0);
  else if (loft) {
    A.ahead = [];
    A.seen = [];
    if (A.cut === null) {
      const L = loftStep(A, p, sec);
      ({ th, out: ahead } = L);
      short = L.over ? 0 : Number.POSITIVE_INFINITY;
    } else {
      ahead = unit(plus(rel, p.up, -dot(rel, p.up)));
      th = th0 - 2 * D;
    }
  } else if (back) {
    if (A.cut === null) {
      const acc = (e3.n * ENGINE.thrust * throttle(A.t, mp.mass, e3.power, e3.n)) / 100 / mp.mass;
      const R = returnStep(A, p, mp.mass, S.tank ?? 0, e3, acc, sec, backSpeed);
      A.steer = A.abort!.steer;
      A.ahead = [];
      A.seen = [];
      ({ th, side, short } = R);
      ahead = R.out;
    } else {
      // (the engines cut: the nose brought to the way it goes, a little under it — the tank leaves cleanly —, its top up)
      ahead = unit(plus(rel, p.up, -dot(rel, p.up)));
      th = th0 - 2 * D;
    }
  } else {
    ahead = unit(cross(A.N, p.up));
    if (A.cut === null && A.t >= A.next) {
      A.steer = steer(s, to, A.steer, e3);
      A.next = A.t + 2;
      // (the way it sees ahead, over the ground: less the ground's own motion along it)
      const turnV = dot(p.g, cross(A.N, p.up));
      let x = A.down;
      A.ahead = [here];
      A.seen = [];
      flyAhead(s, A.steer.a, A.steer.b, to.vt, e3, (q, dt) => {
        x += ((q.vt - turnV) * dt * RE) / q.r;
        A.ahead.push([x / 1e3, (q.r - p.r + p.h) / 1e3]);
        A.seen.push([Math.hypot(q.vt, q.vr), q.r - p.r + p.h]);
      });
      if (A.steer.left > 5 && A.abort?.mode !== "tal") {
        // (where the engines will be cut, on its plane: the coast from there flown about the flattened Earth)
        const on = ((s.vt + to.vt) / 2 / p.r) * A.steer.left;
        const flatUp = unit(plus(p.up, A.N, -dot(p.up, A.N)));
        const u = plus(mul(flatUp, Math.cos(on)), cross(A.N, flatUp), Math.sin(on));
        const aim = RE + A.altKm * 1e3 + A.lift;
        A.lift += Math.max(
          -20e3,
          Math.min(20e3, aim - A.lift - highPoint(mul(u, to.r), plus(mul(u, to.vr), cross(A.N, u), to.vt), p.pole)),
        );
      }
    }
    th = Math.atan(A.steer.a);
    // (off the orbit's plane: brought back into it, at rest across it, by the end)
    const T = Math.max(A.steer.left, 20),
      y = dot(p.x, A.N),
      vy = dot(p.v, A.N);
    const acc = e3.n * ((ENGINE.thrust * A.power) / 100 / mp.mass);
    side = Math.max(-0.5, Math.min(0.5, (-(6 * y) / T ** 2 - (4 * vy) / T) / acc));
  }
  if (!back && !loft) A.th = th;
  // (on the way back the side is the push's own, whatever its slope: it goes through the vertical)
  const flat = back ? ahead : unit(plus(ahead, A.N, S.boost === null ? Math.tan(Math.asin(side)) : 0));
  let dir = unit(plus(mul(flat, Math.cos(th)), p.up, Math.sin(th)));
  if (back && side) dir = unit(plus(dir, unit(cross(flat, p.up)), side));
  // (its top: south as it stood, then down the way it flies — the crew heads down —, up again late in the climb; turned about with its
  // engines running, the same top is up on the way back)
  const down = unit(plus(mul(flat, Math.sin(th)), p.up, -Math.cos(th)));
  // (turned about the push at 5°/s: the nose, off the push by the engines' cant, goes round it — turned at once, the push swung off its way)
  // (a contingency: heads up at once — the last engine cut, nothing turns the stack any more)
  const turn = back ? (A.cut === null ? 0 : Math.PI) : Math.min(Math.PI, Math.max(0, A.t - (loft ? A.abort!.from : HEADS_UP)) * 5 * D);
  const top = A.t < ROLL_AT ? A.top : plus(mul(down, Math.cos(turn)), cross(dir, down), Math.sin(turn));

  // ---- what pushes (no computer left to command them: the engines stay where they were, until the tank is dry)
  const blind = !this.orbiter.effects.fly;
  if (A.cut === null && !blind) {
    const free = RUNNING(A).filter((k) => A.held[k] === null).length;
    const want = hand ?? throttle(A.t, mp.mass, S.boost === null ? e3.power : usual.power, e3.n);
    // (past the boosters, those that answer give way for those that do not: the three g are the stack's)
    const rest = free ? (want * e3.n - meanPower(A, 0) * e3.n) / free : want;
    A.asked = hand !== null || S.boost !== null || !free ? want : Math.min(usual.power, Math.max(ENGINE.min, rest));
  }
  A.power = A.cut !== null ? 0 : meanPower(A, A.asked);
  // (by hand nobody else holds the three g)
  if (hand !== null && A.cut === null && S.boost === null && (e3.n * ENGINE.thrust * hand) / 100 > mp.mass * 9.80665 * 3.1)
    say(this, A, "3ghand", t("over three g: throttle back"));
  const air = airAt(solarBody("earth")!.atmosphere, Math.max(p.h, 0));
  const push = stackPush(S, A.cut === null ? e3.n : 0, A.power, airPressure(air), mp.com as Vec3);
  let level = push.F > 0 ? 1 : 0;
  // the cut-off: the speed wanted met within the frame; by hand, the orbit's energy; or the tank dry
  if (A.cut === null && S.boost === null && sec > 0) {
    const want = Math.hypot(to.vr, to.vt),
      now = Math.sqrt(v2);
    const left = back || loft ? short : auto && Math.abs(side) < 0.4 ? to.vt - s.vt : want - now;
    const gain = (push.F / mp.mass) * (auto || back ? Math.abs(Math.cos(th)) : 1) * sec;
    const dry = (S.tank ?? 0) <= MASS.left;
    if ((left <= gain && !blind) || dry) {
      level = dry ? 0 : Math.max(0, Math.min(1, left / gain));
      A.cut = A.t;
      say(this, A, "meco", dry ? t("main engine cut-off: the tank is dry") : t("MECO: main engine cut-off"));
    }
  }
  // (the steering's angle goes on by itself between two corrections)
  if (S.boost === null && A.cut === null && !back && !loft)
    A.steer = { ...A.steer, a: A.steer.a + A.steer.b * sec, left: A.steer.left - sec };
  ascentCalls(this, A, S, p);
  // (its engines' nozzles steer it once the boosters are gone: their three hydraulic valves shut, nothing does)
  const steers = S.boost !== null || A.cut !== null || this.orbiter.effects.gimbals;
  const att =
    auto && steers ? { nose: unit(p.nav.toRep(dir) as Vec3), up: unit(p.nav.toRep(top) as Vec3), throttle: 0, burn: push.F > 0 } : null;
  return { att, push, level, rate: (S.boost !== null || A.abort?.leg === "turn" || A.abort?.down ? 10 : 5) * D };
}

/** Each engine that has lost its hydraulic system held at the power it had, until the system is back. */
function lockUps(c: CameraController, A: Ascent) {
  for (const k of [0, 1, 2] as const) {
    if (A.cut !== null || lostOf(A).includes(k) || c.orbiter.effects.valves[k]) A.held[k] = null;
    else if (A.held[k] === null) {
      A.held[k] = A.asked;
      const name = [t("Upper main engine"), t("Left main engine"), t("Right main engine")][k]!;
      c.onPilotMessage?.(tf("{0}: no hydraulics, its power stays at {1} %", name, A.asked.toFixed(0)));
    }
  }
}

/** The guidance's look at what two engines still allow; with one lost, the boosters gone, the best of it taken — what the crew has not. */
function ascentLook(c: CameraController, A: Ascent, p: Place, s: State, prop: number) {
  if (A.abort?.mode === "contingency") {
    // (still climbing on its last engine: across the ocean after all, if the speed comes)
    A.able = lookAhead(A, p, s, prop);
    A.next = A.t + 2;
    const on = (["ato", "tal"] as const).find((m) => A.able![m]);
    if (on) c.onPilotMessage?.(c.ascentAbort(on));
    return;
  }
  if (A.abort?.mode === "rtls" && A.abort.leg !== "out" && A.chosen) return;
  const was = A.able;
  const able = lookAhead(A, p, s, prop);
  A.able = able;
  if (!A.out) {
    // (the windows as Houston opens and shuts them)
    if (able.tal) say(c, A, "tal", t("two-engine Atlantic abort: from now on"));
    if (was?.rtls && !able.rtls) say(c, A, "negative", t("negative return: too far to come back to Kennedy"));
    if (able.ato) say(c, A, "ato", t("press to a low orbit: two engines would do"));
    if (able.meco) {
      say(c, A, "press", t("press to MECO: two engines would do"));
      // (and one alone, late in the climb)
      if (!A.said.has("press1")) {
        const one = lookAlone(A, p, s, prop);
        if (one.tal) say(c, A, "tal1", t("single engine across the Atlantic: one alone would do"));
        if (one.meco) say(c, A, "press1", t("single engine press to MECO: one alone would do"));
      }
    }
  } else if (A.out2 && !A.chosen) {
    A.chosen = true;
    const now = A.abort?.mode ?? "meco";
    const fixed = A.abort?.mode === "rtls" && A.abort.leg !== "out";
    const best = able[now as keyof Able] ? now : fixed ? null : bestOf(able);
    if (best === now)
      say(c, A, "alone", now === "meco" ? t("the last engine takes you to your orbit") : t("the last engine takes you there"));
    else c.onPilotMessage?.(c.ascentAbort((best as AbortMode | null) ?? "contingency"));
  } else if (!A.chosen && !A.abort) {
    A.chosen = true;
    const best = bestOf(able);
    if (best === "meco") say(c, A, "abort", t("press to MECO: the two others take you to your orbit"));
    else if (best) c.onPilotMessage?.(c.ascentAbort(best));
    else say(c, A, "abort", t("no abort reaches a runway from here"));
  }
}

/** Every engine gone short of an orbit, whatever it was on its way to: the glide is all that is left. */
function fallShort(A: Ascent) {
  if (A.now.peri < 0) A.abort = { mode: "contingency", site: null, leg: "out", steer: A.steer, from: A.t };
}
const LOST = () => [t("Upper main engine lost"), t("Left main engine lost"), t("Right main engine lost")];
/** An engine lost: the upper one, the left, the right (none said: the left one, then the right); the second leaves one, the third none. */
function ascentOut(this: CameraController, engine?: number): string {
  const A = this.ascent;
  if (!A || A.cut !== null) return t("Engine out: the main engines are not running");
  const gone = lostOf(A);
  const k = Math.min(Math.max(Math.round(engine ?? [1, 2, 0].find((x) => !gone.includes(x))!), 0), 2);
  if (gone.includes(k)) return t("Engine out: this one is lost already");
  A.next = 0;
  if (A.out2) {
    // (none left: cut, whatever it was on its way to)
    A.cut = A.t;
    say(this, A, "meco", t("the last engine lost"));
    if (fleet.stack?.boost === null) fallShort(A);
    return LOST()[k]!;
  }
  if (A.out) {
    A.out2 = { engine: k, t: A.t };
    // (its way chosen again, with one)
    A.chosen = false;
    say(this, A, "out2", t("a second engine out: one left, at 109 percent"));
    return LOST()[k]!;
  }
  A.out = { engine: k, t: A.t };
  say(
    this,
    A,
    "out",
    fleet.stack?.boost !== null
      ? t("engine out: the two others to 109 percent. Return to the launch site once the boosters are gone")
      : t("engine out: the two others to 109 percent"),
  );
  return LOST()[k]!;
}

/** The launch abandoned one way or another: back to Kennedy, across the Atlantic, on a low orbit. What to say. */
function ascentAbort(this: CameraController, mode: AbortMode): string {
  const A = this.ascent;
  const boosters = fleet.stack?.boost != null;
  const no = abortRefused(A, mode, boosters);
  const p = no ? null : place(this);
  if (no || !p || !A) return no ?? t("Abort: the Shuttle is not climbing");
  beginAbort(this, A, p, mode);
  A.chosen = true;
  const where = A.abort!.site?.name ?? "";
  say(
    this,
    A,
    `abort-${mode}`,
    mode === "rtls"
      ? t("abort R T L S: back to Kennedy")
      : mode === "tal"
        ? tf("abort T A L: across the Atlantic to {0}", where)
        : mode === "aoa"
          ? tf("abort once around: one turn of the Earth, then {0}", where)
          : mode === "ato"
            ? t("abort to orbit: a low one")
            : t("contingency abort: up on the last engine, then the glide"),
  );
  return where ? `${ABORT_NAMES[mode]()} — ${where}` : ABORT_NAMES[mode]();
}

/** the boosters' thrust has faded from here: their crew may let them go [s] */
const FADED = BOOST_S - 3;
/** « SRB SEP », « ET SEP » (panel C3), its switch on MAN: the boosters let go once they have burnt out, the tank once the engines are cut.
 *  What to say. */
function ascentSeparate(this: CameraController, what: "boosters" | "tank"): string {
  const A = this.ascent,
    S = fleet.stack;
  const X = this.orbiter.state;
  if (fleet.active !== "shuttle" || !A || !S) return t("Separation: nothing left to let go");
  if (what === "boosters") {
    if (S.boost === null) return t("Booster separation: gone already");
    if (!at(X, "sep/srb-mode")) return t("Booster separation: its switch to MAN/AUTO first (panel C3)");
    if (A.t < FADED) return t("Booster separation: held, they still burn");
  } else {
    if (S.boost !== null) return t("Tank separation: the boosters first");
    if (S.tank === null) return t("Tank separation: gone already");
    if (!at(X, "sep/et-mode")) return t("Tank separation: its switch to MAN first (panel C3)");
    if (A.cut === null) return t("Tank separation: held, the main engines burn");
  }
  A.sep = what;
  return what === "boosters" ? t("Booster separation") : t("Tank separation");
}

/** What Houston says on the way. */
function ascentCalls(c: CameraController, A: Ascent, S: Stack, p: Place) {
  const T = A.t;
  if (T > 6.5 && p.h > 0) say(c, A, "tower", t("the tower is cleared"));
  if (T > ROLL_AT) say(c, A, "roll", t("roll programme"));
  if (T > 39) say(c, A, "down", t("throttling down"));
  if (T > 69) say(c, A, "up", t("go at throttle up"));
  const B = A.abort;
  if (B?.mode === "rtls") {
    if (B.leg !== "out") say(c, A, "turn", t("pitch around: turning back with the engines running"));
    if (B.down) say(c, A, "pitchdown", t("powered pitch-down: the nose to the way it goes before the cut-off"));
  } else if (T > HEADS_UP) say(c, A, "heads", t("roll to heads up"));
  if (S.boost === null && A.cut === null && A.power < POWER - 0.5) say(c, A, "3g", t("three g: the engines throttle back"));
}
/** the tank let go this long after the cut-off [s] */
const tankOff = (A: Ascent) => (A.abort?.mode === "rtls" ? RTLS.tank : A.abort?.mode === "contingency" ? CONTINGENCY.tank : TANK_OFF);

/** After the flight computer's step: the propellant burnt, the clock, what is let go when its time comes. */
function ascentBurnt(this: CameraController, f: AscentFrame, sec: number) {
  const A = this.ascent;
  const S = fleet.stack;
  if (!A || !S || sec <= 0) return;
  A.t += sec;
  if (S.tank !== null) S.tank = Math.max(0, S.tank - f.push.flow * f.level * sec);
  if (S.boost !== null) {
    S.boost = A.t;
    // (by its computers; without one, by nobody)
    if ((A.t >= BOOSTERS_OFF && this.orbiter.effects.fly) || A.sep === "boosters") {
      A.sep = null;
      this.ascentDrop("shuttle-srb");
      S.boost = null;
      say(this, A, "boosters", t("booster separation"));
      if (A.cut !== null) {
        fallShort(A);
        A.cut = A.t;
      }
    }
  }
  // (« ET SEP » on MAN: it waits for the button)
  const drops = A.cut !== null && A.t >= A.cut + tankOff(A) && this.orbiter.effects.fly && !at(this.orbiter.state, "sep/et-mode");
  if (A.cut !== null && S.boost === null && S.tank !== null && (drops || A.sep === "tank")) {
    A.sep = null;
    this.ascentDrop("shuttle-tank");
    say(this, A, "tank", t("external tank separation"));
    const auto = this.pilot.auto === "takeoff";
    const { altKm } = A;
    let site = A.abort?.site ?? null;
    // (two engines lost, no way left: the runway its glide reaches, or the sea ahead)
    if (A.abort?.mode === "contingency") {
      const p = place(this);
      const near = p && gliding(p);
      site = near ? this.runwayInUse(near) : p && openSea(p);
      say(
        this,
        A,
        "glide",
        near ? tf("you are gliding to {0}", near.name.split(",")[0]!) : t("no runway within your glide: prepare to bail out over the sea"),
      );
    }
    // (its orbit round: the rendezvous follows — controller/lowthrust.ts ourCircWant)
    const on = A.to && !A.abort && auto;
    this.ascentEnd();
    // (the view about it stood on the horizon: from here it rides with the orbiter, from the same place)
    if (this.outsideView() === "around") this.aroundFromHere();
    this.pilot.throttle = 0;
    // (once around: its orbit made round first, then home — controller/lowthrust.ts ourCircWant)
    if (site && A.abort?.mode === "aoa") {
      this.onceHome = auto ? site : null;
      this.entrySite = site;
      if (auto) {
        this.heightGoal = { body: "earth", altKm };
        this.pilot.setAuto("circularize");
      }
    }
    // (an abort that lands: its runway given to the entry's autopilot, which flies the rest)
    else if (site) {
      this.entrySite = site;
      if (auto) this.pilot.setAuto("entry");
    } else if (auto) {
      this.heightGoal = { body: "earth", altKm };
      this.pilot.setAuto("circularize");
      this.toStation = !!on;
    }
  }
}

/** Where a booster's eight small motors are, by fours, from its middle (ship frame [m]): in its nose, on its skirt. */
const KICKS: readonly Vec3[] = [
  [0, 0, 18.5],
  [0, 0, -20.5],
];

/** Lets a part of the stack go: pushed clear by its own small motors. */
function ascentDrop(this: CameraController, id: Loose["id"]) {
  launchBang(this, id === "shuttle-srb" ? "separation" : "tank");
  const p = place(this);
  const pose = this.activePoseNow();
  if (!p || !pose) return;
  dropParts(this, id, p.x, p.v, pose.ax as [Vec3, Vec3, Vec3]);
}
/** A part let go from a Shuttle at `x`, `v` about the Earth's centre (inertial [m, m/s]), its axes `ax`; `by`: another player's, by slot. */
function dropParts(c: CameraController, id: Loose["id"], x: Vec3, v: Vec3, ax: [Vec3, Vec3, Vec3], by?: number) {
  const home = (l: readonly number[]): Vec3 => plus(plus(mul(ax[0], l[0]!), ax[1], l[1]!), ax[2], l[2]!);
  for (const q of STACK) {
    if (q.id !== id) continue;
    const own = (l: Vec3) => q.axes.map((a) => dot(l, a as Vec3)) as Vec3;
    // (a booster: out to its side, under and behind; the tank: down, turning slowly)
    const away = id === "shuttle-srb" ? home([Math.sign(q.at[0]) * 9, -7, -4]) : home([0, -1.5, 0]);
    c.loose.push({
      id,
      ...(by === undefined ? {} : { by }),
      x: plus(x, home(q.at)),
      v: plus(v, away),
      axes: q.axes.map(home) as Loose["axes"],
      w: id === "shuttle-srb" ? home([0.06, 0.02 * Math.sign(q.at[0]), 0]) : home([-0.03, 0, 0.004]),
      ballistic: id === "shuttle-srb" ? 9000 : 700,
      t: 0,
      fresh: true,
      // (its motors burn towards the vehicle, a little ahead of it: they push the booster out, under and back)
      ...(id === "shuttle-srb" ? { kick: { at: KICKS.map(own), dir: own(unit([-Math.sign(q.at[0]) * 9, 7, 4])) } } : {}),
    });
  }
}

lent.parts = dropParts;
lent.bang = launchBang;

/** The pieces let go, on their way: gravity, the air. `dt`: the scene's seconds. */
function ascentLoose(this: CameraController, dt: number) {
  if (!this.loose.length || dt <= 0) return;
  const atm = solarBody("earth")!.atmosphere;
  this.loose = this.loose.filter((q) => {
    // (let go this very frame, where the craft is at its end: it moves from the next — stepped at once, it stood a frame ahead of the
    // craft for good, 44 m at 1.3 km/s)
    if (q.fresh) {
      q.fresh = false;
      return true;
    }
    // (they are only looked at: gone once under the sea, or out of sight)
    q.t += dt;
    for (let left = Math.min(dt, 60); left > 0; left -= 0.25) {
      const h = Math.min(left, 0.25);
      const r = Math.hypot(...q.x);
      const rho = airAt(atm, Math.max(r - 6_371_000, 0)).rho;
      const v = Math.hypot(...q.v);
      q.v = plus(plus(q.v, q.x, (-MU / r ** 3) * h), q.v, -Math.min(0.5, ((0.5 * rho * v) / q.ballistic) * h));
      q.x = plus(q.x, q.v, h);
    }
    const a = Math.hypot(...q.w) * dt;
    if (a > 0) {
      const k = unit(q.w),
        [co, si] = [Math.cos(a), Math.sin(a)];
      q.axes = q.axes.map((u) => plus(plus(mul(u, co), cross(k, u), si), k, dot(k, u) * (1 - co))) as Loose["axes"];
    }
    return q.t < 900 && Math.hypot(...q.x) > 6_357_000;
  });
}

/** The clock set to another hour, the craft kept over its ground (game/tools.ts overGround): the climb's own directions turned with the
 *  Earth — its orbit's plane, the fin's side —, and the pieces let go. */
function ascentTurned(this: CameraController, turn: (v: Vec3) => Vec3) {
  const A = this.ascent;
  if (A) {
    A.N = turn(A.N);
    A.top = turn(A.top);
    A.next = 0;
  }
  for (const q of this.loose) {
    q.x = turn(q.x);
    q.v = turn(q.v);
    q.w = turn(q.w);
    q.axes = q.axes.map(turn) as Loose["axes"];
  }
}

type Shown = Renderer["combatOthers"][number];
/** The stack under the flown Shuttle and the pieces let go, about the view (sim.ts → renderer.combatOthers). */
function ascentShips(this: CameraController, view: CameraController = this): Shown[] {
  const S = this.ascent ? fleet.stack : null;
  if (!S && !this.loose.length) return [];
  const E = bodyView(view, "earth");
  if (!E) return [];
  const out: Shown[] = [];
  const put = (id: Shown["id"], at: Vec3, axes: readonly Vec3[]) =>
    out.push({ id, rel: E.toCam(at), axes: [E.toCam(axes[0]!), E.toCam(axes[1]!), E.toCam(axes[2]!)], hidden: false, far: true });
  const pose = S ? this.activePoseNow() : null;
  if (S && pose) {
    const ax = pose.ax as [Vec3, Vec3, Vec3];
    const home = (l: readonly number[]): Vec3 => plus(plus(mul(ax[0], l[0]!), ax[1], l[1]!), ax[2], l[2]!);
    // (seen from the craft's own view: its place exactly, no difference of two places an astronomical unit away)
    const o: Vec3 = view === this ? [0, 0, 0] : mul(sub(pose.X as Vec3, E.nav.X), M_METRES);
    for (const q of STACK) {
      if (q.id === "shuttle-srb" ? S.boost === null : S.tank === null) continue;
      put(q.id, plus(o, home(q.at)), q.axes.map(home));
    }
  }
  const eye = mul(sub(E.nav.X, E.nav.refPos), M_METRES);
  for (const q of this.loose) {
    const d = sub(q.x, eye);
    if (Math.hypot(...d) < 60_000) put(q.id, d, q.axes);
  }
  return out;
}

/** The flames: the three engines', the two boosters' levels, after the craft's own jets (vessels.ts: SHUTTLE_JETS' last five). */
function ascentLevels(this: CameraController, out: Float32Array) {
  out.set(engineLevels(this), out.length - 5);
}

/** The guidance given the climb, or let go: the pilot then steers, the engines on their own schedule — the cut-off with them. What to say. */
function ascentFly(this: CameraController, auto: boolean): string {
  if (!this.ascent) return t("Ascent: the Shuttle is not climbing");
  const P = this.pilot;
  if (auto !== (P.auto === "takeoff")) P.setAuto("takeoff");
  // (taken up again: corrected at once from where the pilot left it)
  this.ascent.next = 0;
  return auto ? t("Ascent: the guidance flies it") : t("Ascent: by hand — the engines keep their schedule");
}

/** The ascent as the card, __bh and TARS read it. */
function ascentNow(this: CameraController) {
  const A = this.ascent;
  const S = fleet.stack;
  if (!A || !S) return null;
  return {
    t: A.t,
    stage: S.boost !== null ? ("boosters" as const) : A.cut === null ? ("engines" as const) : ("coast" as const),
    auto: this.pilot.auto === "takeoff",
    power: A.power,
    tank: S.tank === null ? 0 : Math.max(0, S.tank - MASS.left) / (MASS.propellant - MASS.left),
    left: S.boost !== null ? BOOST_S - A.t : A.cut === null ? A.steer.left : A.cut + tankOff(A) - A.t,
    engineOut: A.out?.engine ?? null,
    enginesOut: lostOf(A),
    enginesHeld: A.held,
    abort: A.abort ? { mode: A.abort.mode, leg: A.abort.leg, site: A.abort.site?.name ?? null } : null,
    able: A.able,
    altKm: A.altKm,
    incDeg: A.incDeg,
    to: A.to,
    height: A.now.h,
    speed: A.now.v,
    apoapsis: A.over.apo,
    periapsis: A.over.peri,
    g: this.airFlight.g,
    q: this.airFlight.last?.out.q ?? 0,
  };
}

/** On the way back to the launch site: its distance and its speed towards it (aborts.ts), for its displays. */
function ascentHome(this: CameraController) {
  const p = this.ascent?.abort?.mode === "rtls" ? place(this) : null;
  return p && this.ascent ? homeNow(this.ascent, p) : null;
}

/** The autopilot's card while it climbs: its own figures — another craft's gravity turn is not the way it flies. */
function ascentHub(this: CameraController): Pick<HubInfo, "phase" | "rows" | "next" | "graph" | "say"> | null {
  const A = this.ascent;
  const n = this.ascentNow();
  if (!A || !n) return null;
  const u = unitsFor(this.s);
  const clock = (x: number) => fmtDur(Math.max(0, x));
  const q = this.airFlight.last?.out.q ?? 0;
  const rows: HubRow[] = [
    [t("Height"), u.fDist(n.height)],
    [t("Apoapsis"), n.apoapsis > n.height && Number.isFinite(n.apoapsis) ? u.fDist(n.apoapsis) : "—"],
    [t("Speed"), u.fSpd(n.speed)],
    [t("Path angle"), `${(A.now.path / D).toFixed(0)}°`],
    [t("q · max"), `${(q / 1e3).toFixed(1)} · ${(A.q / 1e3).toFixed(1)} kPa`],
    [t("Load"), `${n.g.toFixed(1)} g`],
    n.stage === "boosters"
      ? [t("Boosters off in"), clock(BOOSTERS_OFF - A.t)]
      : A.abort?.mode === "contingency" && n.stage === "engines"
        ? [t("Main engines"), `1 · ${n.power.toFixed(0)} %`]
        : n.stage === "engines"
          ? [t("MECO in"), clock(n.left)]
          : [t("Tank off in"), clock(n.left)],
  ];
  const top = (A.abort?.mode === "rtls" ? RTLS.h : CUTOFF_H) / 1e3;
  const end = A.ahead[A.ahead.length - 1];
  const [x, h] = [A.down / 1e3, n.height / 1e3];
  const out = A.flown.reduce((a, q) => Math.max(a, q[0]), x);
  const far = n.stage === "boosters" ? Math.max(4, x * 2) : Math.max(out * 1.15, (end?.[0] ?? 0) * 1.05);
  return {
    phase:
      n.stage === "boosters"
        ? t("on the boosters, through the thick air")
        : n.stage === "engines"
          ? A.abort?.mode === "contingency"
            ? t("on its last engine: up, heads up, until it falls back")
            : A.abort?.leg === "turn"
              ? t("turning about, the engines running")
              : A.abort?.leg === "back"
                ? t("on the way back to Kennedy, its engines ahead of it")
                : A.out2
                  ? t("on one engine, guided to the cut-off")
                  : A.out
                    ? t("on two engines, guided to the cut-off")
                    : t("on its three engines, guided to the cut-off")
          : t("engines cut: the tank about to go"),
    rows,
    next: `→ ${
      A.abort?.site && A.abort.mode === "aoa"
        ? tf("cut-off, one turn of the Earth, then {0}", A.abort.site.name)
        : A.abort?.site
          ? tf("{0}: cut-off, the tank let go, then the glide to {1}", ABORT_NAMES[A.abort.mode](), A.abort.site.name)
          : A.abort?.mode === "contingency"
            ? t("cut-off, the tank let go, then the glide: a runway of the coast, or the sea")
            : A.to
              ? tf("cut-off at {0}, round at {1}, then on to the ISS", u.fDist(CUTOFF_H, 0), u.fDist(A.altKm * 1000, 0))
              : tf("cut-off at {0}, then the orbital engines round it at {1}", u.fDist(CUTOFF_H, 0), u.fDist(A.altKm * 1000, 0))
    }`,
    graph: {
      kind: "climb",
      title: t("Ascent"),
      x: { label: t("Downrange"), unit: "km", min: 0, max: far },
      y: { label: t("Height"), unit: "km", min: 0, max: n.stage === "boosters" ? Math.max(8, h * 1.6) : Math.max(140, h * 1.2) },
      ideal: n.stage === "engines" ? A.ahead : [],
      lo: null,
      hi: null,
      flown: A.flown,
      now: [x, h],
      marks: [],
      levels: A.abort?.mode === "contingency" ? [] : [{ y: top, label: "MECO" }],
      state: "on",
      about: t("The height against the downrange: the way flown, the way the guidance sees to the cut-off"),
    },
    say: [
      ...(q > 1000 && q > 0.9 * A.q && n.stage === "boosters" && A.t > 30 ? [tf("MAX-Q {0} kPa", (q / 1e3).toFixed(0))] : []),
      ...(n.stage === "engines" && A.abort?.mode !== "contingency" ? [tf("MECO IN ~{0}", clock(n.left))] : []),
    ],
  };
}

function ascentSave(this: CameraController): AscentSave | null {
  const A = this.ascent;
  const S = fleet.stack;
  return A && S
    ? {
        t: A.t,
        altKm: A.altKm,
        incDeg: A.incDeg,
        N: [...A.N],
        az: A.az,
        top: [...A.top],
        cut: A.cut,
        down: A.down,
        ...(A.to ? { to: A.to } : {}),
        ...(A.held.some((x) => x !== null) ? { held: [...A.held] as Ascent["held"] } : {}),
        ...(A.out ? { out: { ...A.out } } : {}),
        ...(A.out2 ? { out2: { ...A.out2 } } : {}),
        ...(A.abort ? { abort: { mode: A.abort.mode, leg: A.abort.leg, site: A.abort.site?.name ?? null } } : {}),
        stack: { ...S },
      }
    : null;
}
export function checkAscent(x: unknown): x is AscentSave {
  const s = x as AscentSave;
  const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && v >= lo && v <= hi;
  const way = (v: unknown) =>
    Array.isArray(v) && v.length === 3 && v.every((q) => num(q, -1.001, 1.001)) && Math.abs(Math.hypot(...v) - 1) < 1e-3;
  return (
    !!s &&
    num(s.t, 0, 2000) &&
    num(s.altKm, 185, 600) &&
    num(s.incDeg, 0, 180) &&
    num(s.az, -Math.PI, Math.PI) &&
    way(s.N) &&
    way(s.top) &&
    (s.cut === null || num(s.cut, 0, 2000)) &&
    (s.down === undefined || num(s.down, 0, 4e7)) &&
    (s.to === undefined || s.to === "iss") &&
    (s.held === undefined || (Array.isArray(s.held) && s.held.length === 3 && s.held.every((x) => x === null || num(x, 0, ENGINE.max)))) &&
    [s.out, s.out2].every((o) => o === undefined || (num(o.engine, 0, 2) && num(o.t, 0, 2000))) &&
    (s.out2 === undefined || (s.out !== undefined && s.out2.engine !== s.out.engine)) &&
    (s.abort === undefined ||
      (isAbort(s.abort.mode) &&
        ["out", "turn", "back"].includes(s.abort.leg) &&
        (s.abort.mode === "ato" || s.abort.mode === "contingency"
          ? s.abort.site === null
          : typeof s.abort.site === "string" && !!siteNamed(s.abort.site)))) &&
    !!s.stack &&
    num(s.stack.tank, 0, MASS.propellant) &&
    (s.stack.boost === null || (num(s.stack.boost, 0, BOOSTERS_OFF) && Math.abs(s.stack.boost - s.t) < 0.5))
  );
}
/** The ascent taken up where a save left it: the craft already placed. */
function ascentRestore(this: CameraController, s: AscentSave) {
  fleet.stack = { ...s.stack };
  this.loose = [];
  const { abort, out, out2, ...rest } = s;
  const site = abort?.site ? siteNamed(abort.site) : null;
  this.ascent = {
    ...fresh(),
    ...rest,
    to: s.to ?? null,
    out: out ? { ...out } : null,
    out2: out2 ? { ...out2 } : null,
    abort: abort
      ? {
          mode: abort.mode,
          leg: abort.leg,
          site: site && this.runwayInUse(site),
          steer: { a: 0.6, b: -0.001, left: 0 },
          // (its half roll done, had it to do one)
          from: s.t - 60,
        }
      : null,
    chosen: !!abort,
    ...(round(abort?.mode) ? { periKm: ATO.periKm } : {}),
    // (on the way back: the push where its steering has it, found again at once)
    th: abort?.mode === "rtls" && abort.leg !== "out" ? 2 : 1,
    N: [...s.N],
    top: [...s.top],
    level: UPRIGHT,
    lift: 0,
    steer: { a: 0.3, b: -0.001, left: 0 },
    next: 0,
    power: POWER,
    held: s.held ? [...s.held] : [null, null, null],
    // (what was said before is not said again)
    said: new Set(
      ["tower", "roll", "down", "up", "press", "heads", "3g"].filter((_, i) => s.t > [6.5, ROLL_AT, 39, 69, 330, HEADS_UP, 440][i]!),
    ),
    now: { h: 0, v: 0, apo: 0, peri: 0, path: 0 },
    over: { apo: 0, peri: 0 },
    q: 0,
    down: s.down ?? 0,
    flown: [[0, 0]],
    ahead: [],
    seen: [],
  };
}

export function installAscent(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    ascentStart,
    ascentStep,
    ascentBurnt,
    ascentLevels,
    ascentLoose,
    ascentShips,
    ascentFly,
    ascentTurned,
    ascentOut,
    ascentAbort,
    ascentSeparate,
    ascentNow,
    ascentHome,
    ascentHub,
    ascentSave,
    ascentRestore,
    ascentEnd,
    ascentDrop,
  });
}
declare module "../controls" {
  interface CameraController {
    ascentDrop: typeof ascentDrop;
  }
}

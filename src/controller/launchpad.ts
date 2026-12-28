// The CameraController — the launch pads (docs/PLAN-NAVETTE-HELICOPTERES.md N5; src/launch: their plan, their parts, their count): drawn
// about the view — Launch Complex 39's two, the Shuttle's stack standing on 39A —, their ground a platform the gear, a walker and the
// camera meet (system/our-surface.ts), their floodlights by night; the Shuttle set on its hold-down posts, held there whatever its engines
// do; the towers and arms sent, the countdown run, held, resumed, recycled — the same for the menu, the wheel, __bh and TARS.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { azAltAt } from "../eclipse/earth-moon";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import { FLOODS, VEHICLE } from "../launch/layout";
import { leaned, PAD_CLEAR, PAD_CLOSED, padParts, type PadPose, STACK, stackLean, VEHICLE_AXES } from "../launch/parts";
import {
  type Count,
  countClock,
  holdCount,
  movePad,
  PAD_TIMES,
  type PadCue,
  padStill,
  resumeCount,
  SHUTTLE_COUNT,
  startCount,
  stepCount,
} from "../launch/sequence";
import {
  dirToEarth,
  dirToPad,
  LAUNCH_SITES,
  launchSite,
  type LaunchSiteId,
  type PadFrame,
  padFrame,
  toEarth,
  toPad,
} from "../launch/sites";
import { padGround } from "../launch/surface";
import { launchWindow, WINDOW_OPEN, waitRate } from "../launch/window";
import type { AbortMode } from "../shuttle/aborts";
import { mainEngines } from "../shuttle/ascent";
import { fullStack } from "../shuttle/stack";
import { IGNITION, ignition } from "./ascent";
import { LAUNCH_CAM_NAMES, LaunchAir, launchBang, launchCamNow, stepLaunchAir } from "./launchcine";
import { type PadFx, stepLaunchFx } from "./launchfx";
import type { Vec3 } from "../math/vec3";
import type { Renderer } from "../renderer";
import { fromBodyFixed, groundVelocity, type Platform } from "../system/our-surface";
import { geoidDeg, geoidMap } from "../system/geoid-grid";
import { issOrbit } from "../system/iss";
import { ourState } from "../system/our-side";
import { bodyAxes, M_METRES, solarBody, utcOf } from "../system/solar";
import { M_SECONDS } from "../units";
import { shipPose } from "./carriers";
import { earthView } from "./netcraft";
import { padFree, RoomPads, standsAt } from "./padroom";

declare module "../controls" {
  interface CameraController {
    padShips: typeof padShips;
    padFlood: typeof padFlood;
    padGlares: typeof padGlares;
    padPlatforms: typeof padPlatforms;
    padStep: typeof padStep;
    padPlace: typeof padPlace;
    padSend: typeof padSend;
    padCount: typeof padCount;
    padNow: typeof padNow;
    padDo: typeof padDo;
    padSave: typeof padSave;
    padRestore: typeof padRestore;
    padBack: typeof padBack;
  }
}

export interface PadState {
  pose: PadPose;
  goal: PadPose;
}
export interface PadWindow {
  t: number;
  ahead: number;
  /** the count held for it this long before the lift-off [s] */
  from: number;
}
export class Pads {
  at: Record<LaunchSiteId, PadState> = {
    lc39a: { pose: { ...PAD_CLEAR, oaa: 0, hood: 0, gox: 0 }, goal: { ...PAD_CLEAR, oaa: 0, hood: 0, gox: 0 } },
    lc39b: { pose: { ...PAD_CLEAR }, goal: { ...PAD_CLEAR } },
  };
  /** what a launch sounds like where the view is (controller/launchcine.ts) */
  air = new LaunchAir();
  /** how far the stack leans on its posts [rad] (padLeanNow) */
  lean = 0;
  /** the pad the flown Shuttle is held on */
  on: LaunchSiteId | null = null;
  count: Count | null = null;
  /** the launch bound for the station: its window — the lift-off's time [M], the station ahead then [°] —, the count held for it (held
   *  « window »), then run to it */
  window: PadWindow | null = null;
  /** its floodlights: by the Sun, or as asked */
  lights: "auto" | "on" | "off" = "auto";
  /** an eye standing at the pad — its place, what it looks at, in the pad's frame [m]: the launch's cameras (the outside view « free ») */
  eye: {
    from: Vec3;
    at: Vec3 /** once it climbs, the eye follows it: this far along its axis from its middle [m] */;
    track?: number;
  } | null = null;
  /** the Shuttle left standing on a pad while another craft is flown: found there again (padBack) */
  parked: PadSave | null = null;
  /** the pad a Shuttle has just left for good: empty until another flight */
  flown: LaunchSiteId | null = null;
  /** the other players' Shuttles on the pads (controller/padroom.ts) */
  room = new RoomPads();
  /** the flames, the smoke, the water of the launch about its pad (controller/launchfx.ts) */
  fx: PadFx | null = null;
  /** The flown craft no longer the pad's: no count, no eye there; `parked`: the Shuttle left standing on it. */
  leave(parked: PadSave | null) {
    // (left with its engines lit: they are shut down with the count — the release alone keeps the stack: padStep)
    if (this.on) fleet.stack = null;
    this.on = null;
    this.count = null;
    this.window = null;
    this.eye = null;
    this.parked = parked;
  }
}

/** the parts sent by name (padSend): what the panel, the wheel and TARS ask */
export const PAD_ORDERS = {
  "rss-open": { rss: 1 },
  "rss-close": { rss: 0 },
  "arm-retract": { oaa: 1 },
  "arm-extend": { oaa: 0 },
  "hood-retract": { hood: 1, gox: 1 },
  "hood-extend": { hood: 0, gox: 0 },
  "all-clear": { rss: 1, oaa: 1, hood: 1, gox: 1 },
  "all-close": { rss: 0, oaa: 0, hood: 0, gox: 0 },
} as const satisfies Record<string, Partial<PadPose>>;
export type PadOrder = keyof typeof PAD_ORDERS;

/** the latest a count may be started from [s]: the orbiter's computers have it from there */
export const COUNT_LATEST = -31;
/** drawn within this of the view; its small parts within that [m] */
const REACH = 40_000,
  SMALL = 9_000;

let frames: PadFrame[] | null = null;
let framesGeoid: unknown;
/** the pads' frames on the Earth (their levels over the sea: the geoid's height there — reckoned again when its map comes in: before it, the
 *  pads stood 30 m up in the air) */
export function padFrames(): PadFrame[] {
  const g = geoidMap();
  if (!frames || framesGeoid !== g) {
    framesGeoid = g;
    frames = LAUNCH_SITES.map((s) => padFrame(s, geoidDeg(s.lat, s.lon)));
  }
  return frames;
}
const frameOf = (id: LaunchSiteId) => padFrames().find((f) => f.site.id === id)!;

type Shown = Renderer["combatOthers"][number];

/** How far the lit main engines bend the flown Shuttle on its posts now [rad] (launch/parts.ts stackLean): for the drawing and the eye. */
export const padLeanNow = (c: CameraController): number => (c.pads.on ? c.pads.lean : 0);
/** `dt` seconds of it: while the count runs, its engines' push; shut down, it comes back upright. */
function leanStep(P: Pads, dt: number) {
  const n = P.on ? P.count : null;
  if (n?.running) P.lean = stackLean(n.t - IGNITION, -IGNITION);
  else P.lean = n && P.lean > 1e-5 ? P.lean * Math.exp(-Math.max(dt, 0) / 0.35) : 0;
}

/** The pads' parts about the view (sim.ts → renderer.combatOthers), and the Shuttle's stack: under the flown one held on its pad — its own
 *  orbiter drawn as the flown craft —, else a whole one standing on 39A. */
function padShips(this: CameraController, view: CameraController = this): Shown[] {
  const E = earthView(view);
  if (!E) return [];
  const out: Shown[] = [];
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  padFrames().forEach((F, id) => {
    const d = Math.hypot(F.o[0] - E.p0[0], F.o[1] - E.p0[1], F.o[2] - E.p0[2]);
    if (d > REACH) return;
    const rel = (p: readonly number[]) => {
      const q = toEarth(F, p);
      return cam([q[0] - E.p0[0], q[1] - E.p0[1], q[2] - E.p0[2]]);
    };
    const dir = (v: readonly number[]) => cam(dirToEarth(F, v));
    const pad = { id, rel: rel([-14, -6, 42]), r: 74 };
    const put = (mesh: Shown["id"], at: readonly number[], axes: readonly (readonly number[])[], own?: Partial<Shown>) =>
      out.push({ id: mesh, rel: rel(at), axes: [dir(axes[0]!), dir(axes[1]!), dir(axes[2]!)], hidden: false, far: true, pad, ...own });
    const S = this.pads.at[F.site.id];
    // (the orbiter flown, or left there by its pilot: the fleet's own drawing)
    const at = this.pads.on ?? this.pads.parked?.id ?? null;
    const mine = at === F.site.id;
    // (another player's: its towers as its page has them; its Shuttle drawn as the room's craft are, its stack with it)
    const R = mine ? null : this.pads.room.at(F.site.id);
    for (const p of padParts(R?.v.pose ?? S.pose)) {
      if (d > SMALL && (p.id === "lc39-line" || p.id === "lc39-vent" || p.id === "lc39-hood")) continue;
      put(p.id, p.at, p.axes);
    }
    if (R ? R.v.who !== "parked" : !mine && (at || F.site.id !== "lc39a" || this.pads.flown)) return;
    // (an older page's, which tells nothing of its pad nor of its stack: the stack stands, its own orbiter on it)
    const theirs = mine ? null : standsAt(F);
    const v = (l: readonly number[]) =>
      [0, 1, 2].map((i) => VEHICLE_AXES[0][i]! * l[0]! + VEHICLE_AXES[1][i]! * l[1]! + VEHICLE_AXES[2][i]! * l[2]!);
    if (!mine && !theirs) put("shuttle", VEHICLE, VEHICLE_AXES);
    if (theirs?.state.vis.shuttle?.tank) return;
    const lean = mine ? padLeanNow(this) : 0;
    for (const p of STACK) {
      const o = v(leaned(p.at, lean));
      put(
        p.id,
        [VEHICLE[0] + o[0]!, VEHICLE[1] + o[1]!, VEHICLE[2] + o[2]!],
        p.axes.map((x) => v(leaned(x, lean, true))),
      );
    }
  });
  return out;
}

/** how lit a place's floodlights are — a pad's, a runway's — by the Sun's height there: from 3° up to 2° under the horizon */
export function sunLevel(c: CameraController, site: { lat: number; lon: number }): number {
  const D = Math.PI / 180;
  const alt = azAltAt("sun", site.lat * D, site.lon * D, 0, utcOf(c.nowTime())).alt;
  return Math.min(Math.max((3 - alt) / 5, 0), 1);
}
/** The nearest pad's floodlights about the view: how lit — by the Sun's height there, or as asked —, their clusters from the view. */
function padFlood(this: CameraController, view: CameraController = this): Renderer["padFlood"] {
  const E = earthView(view);
  if (!E) return null;
  let best: { F: PadFrame; d: number } | null = null;
  for (const F of padFrames()) {
    const d = Math.hypot(F.o[0] - E.p0[0], F.o[1] - E.p0[1], F.o[2] - E.p0[2]);
    if (d < REACH && (!best || d < best.d)) best = { F, d };
  }
  if (!best || this.pads.lights === "off") return null;
  const { F } = best;
  const level = this.pads.lights === "on" ? 1 : sunLevel(this, F.site);
  if (level <= 0) return null;
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  const at = (p: Vec3) => {
    const q = toEarth(F, p);
    return cam([q[0] - E.p0[0], q[1] - E.p0[1], q[2] - E.p0[2]]);
  };
  return {
    level,
    rel: FLOODS.map(([e, n, h]) => at([e, n, h + 2.2])),
    about: {
      at: at([0, 0, 0]),
      east: cam(dirToEarth(F, [1, 0, 0])),
      north: cam(dirToEarth(F, [0, 1, 0])),
      up: cam(dirToEarth(F, [0, 0, 1])),
      land: F.site.ground - F.site.deck,
    },
  };
}
/** The floodlights' glares (renderer.combatGlares): each cluster's, brighter from where it is aimed. */
function padGlares(this: CameraController, flood: { level: number; rel: Vec3[] } | null): Renderer["combatGlares"] {
  if (!flood) return [];
  const k = flood.level;
  return flood.rel.map((rel) => ({ rel, r: 5, rgb: [2.6 * k, 2.4 * k, 2.1 * k] as Vec3 }));
}

/** (seen first from the south-east, over the crawlerway: the orbiter, its tank, the tower behind) */
export const PAD_VIEW = { yaw: 38, pitch: 4, dist: 190 };
/** The view about the vehicle on its pad, on the world's horizon (piloting.ts mountTarget, on the craft's axes): the drag's yaw from the
 *  south — the crawlerway's side — round by the east, its pitch over the horizon. */
export function padAround(o: { yaw: number; pitch: number; dist: number }): { eye: Vec3; aim: Vec3; up: Vec3 } {
  const D = Math.PI / 180;
  const p = Math.min(Math.max(o.pitch, -14), 88) * D,
    y = o.yaw * D;
  const c: Vec3 = [0, -3, 2];
  const k = [-Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
  return { eye: [0, 1, 2].map((i) => c[i]! + o.dist * k[i]!) as Vec3, aim: c, up: [0, 0, 1] };
}

/** An eye standing at the pad (Pads.eye), on the craft's axes: the vehicle's place in the pad's frame, x west, y south, z up. */
export function padEye(e: { from: readonly number[]; at: readonly number[] }): { eye: Vec3; aim: Vec3; up: Vec3 } {
  const L = (p: readonly number[]): Vec3 => [VEHICLE[0] - p[0]!, VEHICLE[1] - p[1]!, p[2]! - VEHICLE[2]];
  return { eye: L(e.from), aim: L(e.at), up: [0, 0, 1] };
}

/** Today's buildings on the pads' mounds and ramps left out (system/building-masks.ts): their outlines [lon, lat] [°] — the towers, the
 *  hangar of 39A as the maps have it now, where the Shuttle's stand —, while a pad is within reach of the view. */
export function padMaskRings(view: CameraController): [number, number][][] {
  const E = earthView(view);
  if (!E) return [];
  return padFrames()
    .filter((F) => Math.hypot(F.o[0] - E.p0[0], F.o[1] - E.p0[1], F.o[2] - E.p0[2]) < REACH)
    .flatMap(({ site }) =>
      [...PAD_MASKS, ...(PAD_SINCE[site.id] ?? [])].map((m) =>
        m.map(([e, n]): [number, number] => [site.lon + e / (111_320 * Math.cos((site.lat * Math.PI) / 180)), site.lat + n / 110_840]),
      ),
    );
}
type Outline = readonly (readonly [number, number])[];
/** what has been built since about each pad, as the maps have it: 39A's Starship tower, 39B's three lightning towers */
const PAD_SINCE: Record<LaunchSiteId, readonly Outline[]> = {
  lc39a: [
    [
      [130, -400],
      [340, -400],
      [340, -150],
      [130, -150],
    ],
    [
      [200, -60],
      [360, -60],
      [360, 130],
      [200, 130],
    ],
  ],
  lc39b: [
    [
      [-250, -250],
      [250, -250],
      [250, 250],
      [-250, 250],
    ],
  ],
};
const PAD_MASKS: readonly Outline[] = [
  [
    [-96, -140],
    [78, -140],
    [78, 92],
    [-96, 92],
  ],
  [
    [-60, -560],
    [80, -560],
    [80, -140],
    [-60, -140],
  ],
];

/** The pads as platforms (system/our-surface.ts): the hardstand, its slopes and ramps, the trench's floor, the launcher's deck — their own
 *  frame x west, y up, z north, as their meshes. */
let platforms: Platform[] | null = null;
export function padPlatformsOf(): Platform[] {
  return (platforms ??= LAUNCH_SITES.map(({ id }): Platform => {
    const L = (d: readonly number[]): Vec3 => [-d[0]!, d[2]!, d[1]!];
    const P = (l: readonly number[]): Vec3 => [-l[0]!, l[2]!, l[1]!];
    return {
      key: `pad:${id}`,
      under: (q) => {
        const F = frameOf(id);
        const p = toPad(F, q);
        if (Math.abs(p[0]) > 320 || Math.abs(p[1]) > 480 || p[2] < -40) return null;
        // (the surface met from a little under it too: a gear pressed into it)
        const g = padGround(p[0], p[1], p[2] + 2.5);
        return g ? { h: (p[2] - g.u) * g.n[2], n: dirToEarth(F, g.n), v: [0, 0, 0] } : null;
      },
      toLocal: (q) => L(toPad(frameOf(id), q)),
      toFixed: (l) => toEarth(frameOf(id), P(l)),
      dirToLocal: (d) => L(dirToPad(frameOf(id), d)),
      dirToFixed: (l) => dirToEarth(frameOf(id), P(l)),
    };
  }));
}
/** The pads' platforms while the craft or the eye is within reach of them. */
function padPlatforms(this: CameraController): Platform[] {
  const E = earthView(this);
  if (!E) return [];
  return padPlatformsOf().filter((_, i) => {
    const o = padFrames()[i]!.o;
    return Math.hypot(o[0] - E.p0[0], o[1] - E.p0[1], o[2] - E.p0[2]) < 60_000;
  });
}

/** A frame of the pads, `dt` seconds of the scene's clock: the pads', then the launch's effects. */
function padStep(this: CameraController, dt: number) {
  countStep.call(this, dt);
  leanStep(this.pads, dt);
  this.pads.room.step(this, dt);
  stepLaunchFx(this, dt);
  stepLaunchAir(this, dt);
}
/** Their parts on their way, the count, the flown Shuttle still held or gone. */
function countStep(this: CameraController, dt: number) {
  const P = this.pads;
  if (P.on && !(fleet.active === "shuttle" && this.ourLanded?.deck?.pl.key === `pad:${P.on}`)) P.leave(null);
  if (P.on) padPin(this);
  for (const id of Object.keys(P.at) as LaunchSiteId[]) {
    const S = P.at[id];
    if (dt > 0 && !padStill(S.pose, S.goal)) S.pose = movePad(S.pose, S.goal, dt);
  }
  if (!P.count || !P.on || dt <= 0) return;
  if (P.count.held === "window") return windowStep(this);
  // (the count off its window — the clock set elsewhere —: the next one waited for)
  if (P.window && P.count.running && Math.abs((P.window.t - this.nowTime()) * M_SECONDS + P.count.t) > WINDOW_OPEN)
    return void this.onPilotMessage?.(this.padCount("station", P.window.from));
  const ran = P.count.running;
  const { count, passed } = stepCount(P.count, dt);
  P.count = count;
  // (the main engines lit: they drink from the tank on the pad already — a count stopped after it has shut them down)
  if (ran && count.t > IGNITION) {
    fleet.stack ??= fullStack();
    const flow = ignition(count.t).reduce((a, l) => a + mainEngines(100 * l, 101_325, 1).flow, 0);
    fleet.stack.tank = Math.max(0, fleet.stack.tank! - flow * dt);
  }
  for (const e of passed) {
    if (e.pad) P.at[P.on].goal = { ...P.at[P.on].goal, ...e.pad };
    if (e.say) this.onRadio?.(`${t(e.say)}.`, "launch");
  }
  // (the bolts: the ascent begins — controller/ascent.ts)
  if (passed.some((e) => e.cue === "release")) {
    const left = P.on;
    const { stack } = fleet;
    const { eye, window } = P;
    P.leave(null);
    fleet.stack = stack;
    P.eye = eye;
    P.flown = left;
    this.ascentStart(window ? "iss" : null);
    launchBang(this, "release");
    launchBang(this, "boosters");
  }
}

/** the count's start, where it waits for a window [s] */
const WAITS_AT = SHUTTLE_COUNT[0]!.at;
/** The next window to the station from the pad the Shuttle stands on, its lift-off `lead` seconds from now at the least: its count held there. */
export function padWindow(c: CameraController, lead = -WAITS_AT): PadWindow | null {
  if (!c.pads.on) return null;
  const F = frameOf(c.pads.on);
  const now = c.nowTime();
  const q = toEarth(F, VEHICLE).map((x) => x / M_METRES) as Vec3;
  const at = (s: number) => now + s / M_SECONDS;
  const about = (X: readonly number[], O: readonly number[]) => [X[0]! - O[0]!, X[1]! - O[1]!, X[2]! - O[2]!] as Vec3;
  const w = launchWindow(
    {
      pad: (s) => about(fromBodyFixed("earth", q, at(s)), ourState("earth", at(s)).pos),
      station: (s) => {
        const st = issOrbit(at(s));
        const E = ourState("earth", at(s));
        return st && { x: about(st.X, E.pos), v: about(st.V, E.vel) };
      },
      pole: bodyAxes(solarBody("earth")!, now)[2] as Vec3,
    },
    lead,
  );
  return w && { t: at(w.in), ahead: w.ahead, from: lead };
}
/** The count held for its window: the time run on to it — by the hub, unless the pilot has the warp —, then the count on by itself, its
 *  lift-off on the window. A clock set elsewhere: the window looked for again. */
function windowStep(c: CameraController) {
  const P = c.pads;
  const toLift = P.window ? (P.window.t - c.nowTime()) * M_SECONDS : Number.NaN;
  const left = toLift - (P.window?.from ?? 0);
  const S = P.at[P.on!];
  // (the rotating tower closed about it meanwhile: rolled back in time, or waited for)
  if (left < 2 * PAD_TIMES.rss) S.goal = { ...S.goal, rss: 1 };
  const go = left <= 0 && toLift > -COUNT_LATEST;
  if ((left > 0 && left < 8 * 86_400) || (go && S.pose.rss < 1)) return void (c.s.autoWarp && c.setHubWarp(waitRate(left) / M_SECONDS));
  if (go) {
    // (a frame of the fast clock past its start: what it had sent clear by then goes clear)
    const { count, goal } = startCount(SHUTTLE_COUNT, -toLift);
    P.count = count;
    S.goal = { ...S.goal, ...goal };
    if (c.s.autoWarp) c.giveBackWarp(1 / M_SECONDS);
    // (« T minus nine minutes and counting »: a count taken up later has its own words, each at its time)
    if (toLift > -WAITS_AT - 30) c.onRadio?.(`${t(SHUTTLE_COUNT[0]!.say!)}.`, "launch");
    return;
  }
  P.window = padWindow(c, P.window?.from);
  if (!P.window) P.count = holdCount(P.count!);
}

/** How far the vehicle's axes are from its posts' [rad] (the view's clock: the pose drawn), and those they have, its nose, its top, home. */
export function padLean(c: CameraController): { off: number; nose: Vec3; top: Vec3; at: { X: Vec3; V: Vec3 } } | null {
  const P = c.pads.on ? c.activePoseNow() : null;
  if (!P) return null;
  const F = frameOf(c.pads.on!);
  const A = bodyAxes(solarBody("earth")!, P.t);
  const home = (v: readonly number[]): Vec3 => [0, 1, 2].map((i) => v[0]! * A[0]![i]! + v[1]! * A[1]![i]! + v[2]! * A[2]![i]!) as Vec3;
  const nose = home(dirToEarth(F, VEHICLE_AXES[2])),
    top = home(dirToEarth(F, VEHICLE_AXES[1]));
  const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  return { off: Math.max(apart(P.ax[2]!, nose), apart(P.ax[1]!, top)), nose, top, at: { X: P.X as Vec3, V: P.V as Vec3 } };
}
/** Bolted to its posts: its attitude the pad's, whatever the clock did — the flight's step carries it with the turning Earth, but a clock set
 *  elsewhere (a date, a scene's hour) left it turned by the hours between: the orbiter lay 45° off its tank, the view with it. */
function padPin(c: CameraController) {
  const L = padLean(c);
  if (!L || L.off < 1e-4) return;
  shipPose(c, L.at.X, L.nose, L.top, L.at.V);
  c.sync();
}

/** The Shuttle set on a pad: standing on the launcher's posts, its nose up, its fin south, held there. What to say. */
function padPlace(this: CameraController, id: string = "lc39a", o: { closed?: boolean } = {}): string {
  const asked = launchSite(id);
  if (!asked) return tf("No such launch pad: {0}", id);
  if (fleet.active !== "shuttle") return t("Launch pad: the Space Shuttle's — choose it first");
  // (one Shuttle a pad: another player's there, the other pad — or neither)
  const free = padFree(this, asked.id);
  if (!free.id) return free.say;
  const site = launchSite(free.id)!;
  const F = frameOf(site.id);
  const pl = padPlatformsOf()[padFrames().indexOf(F)]!;
  const time = this.nowTime();
  const l = pl.toLocal(toEarth(F, VEHICLE), time);
  const qm = pl.toFixed(l, time);
  const q: Vec3 = [qm[0] / M_METRES, qm[1] / M_METRES, qm[2] / M_METRES];
  const X = fromBodyFixed("earth", q, time);
  const A = bodyAxes(solarBody("earth")!, time);
  const home = (v: readonly number[]): Vec3 => [0, 1, 2].map((i) => v[0]! * A[0]![i]! + v[1]! * A[1]![i]! + v[2]! * A[2]![i]!) as Vec3;
  const V = groundVelocity("earth", X, time);
  this.viewCarry = null;
  this.camFollow.reset();
  this.setCinematic(null);
  this.setPilot(true);
  this.newFlight();
  // (another launch: nothing left of the last one's smoke — a date set may have passed since)
  this.pads.fx = null;
  this.pads.lean = 0;
  shipPose(this, X, home(dirToEarth(F, VEHICLE_AXES[2])), home(dirToEarth(F, VEHICLE_AXES[1])), V);
  this.setOurLanded({
    body: "earth",
    q,
    // (its hold-down posts: as a catapult's shuttle, never fired — the engines at full do not lift it)
    deck: { pl, l, cat: { dirL: [0, 1, 0], l0: [...l] as Vec3, s: 0, v: 0, a: 0, len: 1, fired: false } },
  });
  this.gearInit = true;
  this.gearDown = false;
  this.gearExt = 0;
  if (this.pilot.auto !== "none") this.pilot.setAuto(this.pilot.auto);
  this.pilot.auto = "none";
  this.pilot.throttle = 0;
  Object.assign(this.outside, PAD_VIEW);
  const P = this.pads;
  P.on = site.id;
  P.count = null;
  // (ready for its count: the rotating structure rolled back, the crew's arm and the oxygen vent against it — or all closed about it)
  const pose = o.closed ? { ...PAD_CLOSED } : { ...PAD_CLOSED, rss: 1 };
  P.at[site.id] = { pose, goal: { ...pose } };
  this.sync();
  return free.say ?? tf("The Space Shuttle stands on its pad: {0}", t(site.name));
}

/** The pad's towers and arms sent (PAD_ORDERS) — of the pad the Shuttle stands on, else of `id`'s. What to say. */
function padSend(this: CameraController, order: string, id?: string): string {
  const to = PAD_ORDERS[order as PadOrder] as Partial<PadPose> | undefined;
  if (!to) return tf("Launch pad: unknown order {0}", order);
  const site = launchSite(id ?? this.pads.on ?? "lc39a");
  if (!site) return tf("No such launch pad: {0}", id ?? "");
  // (the count has the arms)
  if (this.pads.count?.running && this.pads.on === site.id) return t("Launch pad: the count is running — hold it first");
  const S = this.pads.at[site.id];
  S.goal = { ...S.goal, ...to };
  return t(PAD_SAY[order as PadOrder]);
}
const PAD_SAY: Record<PadOrder, string> = {
  "rss-open": "Rotating service structure rolling back",
  "rss-close": "Rotating service structure closing on the orbiter",
  "arm-retract": "Orbiter access arm retracting",
  "arm-extend": "Orbiter access arm coming to the hatch",
  "hood-retract": "Oxygen vent hood raised, its arm retracting",
  "hood-extend": "Oxygen vent hood coming over the tank",
  "all-clear": "The pad's towers and arms moving clear of the vehicle",
  "all-close": "The pad's towers and arms closing on the vehicle",
};

/** The countdown: started from `from` seconds before the lift-off (540: T−9 min), held, resumed, recycled (back to its start, its arms
 *  too). What to say. */
function padCount(this: CameraController, action: string, from = 540): string {
  const P = this.pads;
  if (!P.on) return t("Countdown: the Shuttle is not on a launch pad");
  const S = P.at[P.on];
  if (action === "start") {
    const at = -Math.min(Math.max(from, 0), 540);
    if (at > COUNT_LATEST) return tf("Countdown: from {0} at the latest", countClock(COUNT_LATEST));
    if (S.pose.rss < 1) return t("Countdown: the rotating tower must be rolled back first");
    const { count, goal } = startCount(SHUTTLE_COUNT, at);
    P.count = count;
    P.window = null;
    // (a count begun again over lit engines: they are shut down, the tank filled again)
    fleet.stack = null;
    // (the crew's arm and the vent hood against the vehicle until their time; the count begun late: what it had sent clear is clear)
    S.pose = { ...PAD_CLOSED, rss: 1, ...goal };
    S.goal = { ...S.pose };
    return tf("The count is running from {0}", countClock(at));
  }
  // (to the station: the count held at its start until the pad comes into its orbit's plane)
  if (action === "station") {
    if (S.pose.rss < 1) return t("Countdown: the rotating tower must be rolled back first");
    const lead = Math.min(Math.max(from, -COUNT_LATEST), -WAITS_AT);
    const w = padWindow(this, lead);
    if (!w) return t("Launch window: the ISS's orbit does not pass over this pad");
    P.count = holdCount(startCount(SHUTTLE_COUNT, -lead).count, "window");
    P.window = w;
    P.lean = 0;
    fleet.stack = null;
    S.pose = { ...PAD_CLOSED, rss: 1 };
    S.goal = { ...S.pose };
    return tf(
      "Launch window to the ISS: lift-off in {0}, the count held at {1} until then",
      lapseOf((w.t - this.nowTime()) * M_SECONDS),
      countClock(-lead),
    );
  }
  if (!P.count) return t("Countdown: none under way");
  if (action === "hold") {
    if (!P.count.running) return tf("The count is already held at {0}", countClock(P.count.t));
    // (the engines lit: they are shut down, and the count cannot go on from there)
    if (P.count.t > IGNITION) {
      P.count = holdCount(P.count, "cutoff");
      fleet.stack = null;
      return t("Launch abort: the main engines are shut down on the pad");
    }
    P.count = holdCount(P.count);
    return tf("The count is held at {0}", countClock(P.count.t));
  }
  if (action === "resume") {
    if (P.count.running) return tf("The count is running: {0}", countClock(P.count.t));
    if (P.count.held === "cutoff") return t("Countdown: the engines were shut down — recycle it");
    if (P.count.held === "window") return t("Countdown: held for the window to the ISS — it goes on by itself");
    // (bound for the station, held past its window: the plane has gone from over the pad)
    if (P.window && Math.abs((P.window.t - this.nowTime()) * M_SECONDS + P.count.t) > WINDOW_OPEN)
      return t("Countdown: the window to the ISS has closed — recycle the count, or ask for the next one");
    if (S.pose.rss < 1) return t("Countdown: the rotating tower must be rolled back first");
    // (an arm brought back during the hold: sent clear again if its time has passed)
    S.goal = { ...S.goal, ...startCount(P.count.events, P.count.t).goal };
    P.count = resumeCount(P.count);
    return tf("The count resumes at {0}", countClock(P.count.t));
  }
  if (action === "recycle") {
    // (the time run on for its window: given back)
    if (P.count.held === "window" && this.s.autoWarp) this.giveBackWarp(1 / M_SECONDS);
    P.count = null;
    P.window = null;
    fleet.stack = null;
    S.goal = { ...PAD_CLOSED, rss: 1 };
    return t("The count is recycled: the arms come back to the vehicle");
  }
  return tf("Countdown: unknown action {0}", action);
}

/** « 2 d 03 h », « 14 h 22 », « 9 min », « 40 s » */
export function lapseOf(s: number): string {
  const m = Math.floor(s / 60);
  const two = (x: number) => String(x).padStart(2, "0");
  if (m >= 1440) return tf("{0} d {1} h", Math.floor(m / 1440), two(Math.floor((m % 1440) / 60)));
  if (m >= 60) return `${Math.floor(m / 60)} h ${two(m % 60)}`;
  return m >= 1 ? `${m} min` : `${Math.max(0, Math.ceil(s))} s`;
}

export interface PadNow {
  /** the ascent under way (controller/ascent.ts): off its pad */
  ascent: ReturnType<CameraController["ascentNow"]>;
  on: LaunchSiteId | null;
  name: string | null;
  clock: string | null;
  t: number | null;
  running: boolean;
  held: string | null;
  /** bound for the station: seconds to the window's lift-off, the station ahead then [°] */
  window: { in: number; ahead: number } | null;
  cues: PadCue[];
  lights: Pads["lights"];
  /** the floodlights lit now (by the Sun, or as asked) */
  lit: boolean;
  pose: PadPose | null;
  moving: boolean;
  /** the launch's cameras have the view: which one is on, its name */
  camera: { id: string; name: string } | null;
  /** the event to come: what, in how many seconds */
  next: { id: string; say: string; in: number } | null;
}
/** The pads as the panel, __bh and TARS read them. */
function padNow(this: CameraController): PadNow {
  const P = this.pads;
  const S = P.on ? P.at[P.on] : null;
  const c = P.count;
  const e = c?.events.find((x) => x.at > c.t && x.say);
  const cam = launchCamNow(this);
  return {
    camera: cam ? { id: cam, name: LAUNCH_CAM_NAMES[cam]() } : null,
    ascent: this.ascentNow(),
    on: P.on,
    name: P.on ? t(launchSite(P.on)!.name) : null,
    clock: c ? countClock(c.t) : null,
    t: c?.t ?? null,
    running: !!c?.running,
    held: c?.held ?? null,
    window: P.window && { in: (P.window.t - this.nowTime()) * M_SECONDS, ahead: P.window.ahead },
    cues: c ? [...c.cues] : [],
    lights: P.lights,
    lit: P.lights === "on" || (P.lights === "auto" && !!P.on && sunLevel(this, frameOf(P.on).site) > 0),
    pose: S ? { ...S.pose } : null,
    moving: !!S && !padStill(S.pose, S.goal),
    next: c && e ? { id: e.id, say: t(e.say!), in: e.at - c.t } : null,
  };
}

/** The Shuttle on its pad as a save keeps it (controller/craftsave.ts). */
export interface PadSave {
  id: LaunchSiteId;
  pose: PadPose;
  /** the count's clock [s] (null: none) */
  t: number | null;
  /** bound for the station: its window looked for again when it is taken up */
  to?: "iss";
}
function padSave(this: CameraController): PadSave | null {
  const P = this.pads;
  // (the engines lit: taken up again just before)
  if (!P.on) return null;
  const to = P.window ? ({ to: "iss" } as const) : {};
  return { id: P.on, pose: { ...P.at[P.on].pose }, t: P.count ? Math.min(P.count.t, IGNITION - 0.4) : null, ...to };
}
export function checkPad(x: unknown): x is PadSave {
  const s = x as PadSave;
  const part = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;
  return (
    !!s &&
    !!launchSite(String(s.id)) &&
    !!s.pose &&
    (Object.keys(PAD_CLEAR) as (keyof PadPose)[]).every((k) => part(s.pose[k])) &&
    // (the vent's arm out under its hood: no pad's state)
    !(s.pose.gox > 0 && s.pose.hood < 1) &&
    (s.to === undefined || (s.to === "iss" && s.t !== null)) &&
    (s.t === null || (typeof s.t === "number" && s.t >= -540 && s.t < IGNITION))
  );
}
/** The Shuttle taken again where it was left standing on its pad (controller/fleet.ts switchVessel): on its posts, its count held. */
function padBack(this: CameraController) {
  const s = this.pads.parked;
  if (!s) return;
  this.pads.parked = null;
  this.padRestore(s);
}
/** The Shuttle back on its pad from a save: its towers and arms as they were, its count held where it was. */
function padRestore(this: CameraController, s: PadSave) {
  this.padPlace(s.id);
  const P = this.pads;
  if (P.on !== s.id) return;
  P.at[s.id] = { pose: { ...s.pose }, goal: { ...s.pose } };
  // (for the station: its next window waited for from the count's start — the one it had is another hour's)
  if (s.to) this.padCount("station");
  else if (s.t !== null) P.count = holdCount(startCount(SHUTTLE_COUNT, s.t).count);
}

export type PadDo =
  | "place"
  | "start"
  | "station"
  | "hold"
  | "resume"
  | "recycle"
  | "lights-on"
  | "lights-off"
  | "lights-auto"
  | "fly-auto"
  | "fly-hand"
  | "cameras"
  | "engine-out"
  | "abort-rtls"
  | "abort-tal"
  | "abort-aoa"
  | "abort-ato"
  | PadOrder;
export const PAD_DOS: readonly PadDo[] = [
  "place",
  "start",
  "station",
  "hold",
  "resume",
  "recycle",
  "lights-on",
  "lights-off",
  "lights-auto",
  "cameras",
  "engine-out",
  "abort-rtls",
  "abort-tal",
  "abort-aoa",
  "abort-ato",
  "fly-auto",
  "fly-hand",
  ...(Object.keys(PAD_ORDERS) as PadOrder[]),
];
/** One order to the pad — the card's keys, the wheel's, __bh.game.pad's, TARS's —: what to say. */
function padDo(this: CameraController, what: PadDo, o: { pad?: string; from?: number } = {}): string {
  switch (what) {
    case "place":
      return this.padPlace(o.pad);
    case "start":
    case "station":
    case "hold":
    case "resume":
    case "recycle":
      return this.padCount(what, o.from);
    case "fly-auto":
    case "fly-hand":
      return this.ascentFly(what === "fly-auto");
    case "engine-out":
      return this.ascentOut();
    case "abort-rtls":
    case "abort-tal":
    case "abort-aoa":
    case "abort-ato":
      return this.ascentAbort(what.slice(6) as AbortMode);
    case "cameras": {
      if (!this.pads.on && !this.ascent) return t("Launch cameras: the Shuttle is not on a launch pad");
      // (the launch's director in the view, or out of it: about the vehicle again)
      const on = !launchCamNow(this);
      if (on) this.s.cineShot = "auto";
      this.s.shipMount = on ? "director" : "around";
      return on ? t("The launch's cameras: cut on the count, then on the climb") : t("The launch's cameras off");
    }
    case "lights-on":
    case "lights-off":
    case "lights-auto":
      this.pads.lights = what.slice(7) as Pads["lights"];
      return t(
        {
          "lights-on": "The pad's floodlights on",
          "lights-off": "The pad's floodlights off",
          "lights-auto": "The pad's floodlights by the Sun",
        }[what],
      );
    default:
      return this.padSend(what, o.pad);
  }
}

export function installLaunchpad(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    padShips,
    padFlood,
    padGlares,
    padPlatforms,
    padStep,
    padPlace,
    padSend,
    padCount,
    padNow,
    padDo,
    padSave,
    padRestore,
    padBack,
  });
}

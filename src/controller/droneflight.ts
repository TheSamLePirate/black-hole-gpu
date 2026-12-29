// The CameraController — the piloted drone (PLAN-DRONE-SIM-AAA DS2b): its flight (drone/flight.ts: Betaflight's
// controller, the quad's physics in fixed steps, on the WGS84 Earth) stepped each frame by the player's sticks, the
// camera set on it — the craft is the camera's pose, its mounts the views, as every craft's. A craft of the Earth's
// raster (DS-S14), never the walker's traced ground.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { timeRate } from "../clock";
import { frameNow } from "../frameclock";
import { weatherHere } from "../weather";
import type { GamepadInput } from "../gamepad";
import { AIR_WARP } from "../flightair";
import { t, tf } from "../i18n";
import type { Vec3 } from "../math/vec3";
import type { PilotInput } from "../pilot";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { bodyFixedOf, fromBodyFixed, groundRelief, groundVelocity, reliefKnown, toBodyFixed } from "../system/our-surface";
import { bodyAxes, daysOf, M_METRES, solarBody } from "../system/solar";
import { C_MPS } from "../units";
import { idleRadio, type Radio } from "../drone/fc/controller";
import {
  airframeOf,
  camTiltTaken,
  clampTuning,
  type DroneTuning,
  fcConfigOf,
  TUNING_NUMBERS,
  tuningChanges,
  tuningFrom,
} from "../drone/tuning";
import { PHOTO_LAWS, PHOTO_MODES, type PhotoMode, PhotoPilot } from "../drone/photo";
import { droneMesh } from "../drone/model";
import { type Airframe, hasGps } from "../drone/airframe";
import type { MountPose } from "../mounts";
import { anchorAt, DroneFlight, gentlePlace, type GroundProbe, type Placement, tooSteep } from "../drone/flight";
import { droneVoice, type RotorVoice } from "../audio/drone-voice";
import { staticKt } from "../drone/prop";
import { type WorldSources, worldColliders } from "../drone/world-colliders";
import type { DroneAction } from "../input/dronepad";
import { nearBuildingsSolids, sceneryContact } from "../system/scenery-contact";
import { cameraFrame } from "../camera";
import { fleet } from "../fleet";
import { ourLook } from "../targeting";
import type { DroneOsdState } from "../ui/drone-osd";
import { addTracePoint, type DroneMapData, type DroneTracePoint, TRACE_EVERY_S } from "../ui/drone-map";
import { ARMING_DISABLED_NAMES } from "../drone/fc/arming";
import { altHoldStickThrottle } from "../drone/fc/althold";
import { AIRFRAME_PRESETS } from "../drone/presets";
import type { DroneVisual } from "../net/proto";
import { freshBattery } from "../drone/battery";
import { shipPose } from "./carriers";
import { clamp } from "./util";
import { droneLessonReset, droneLessonStep } from "./dronelesson";
import { droneRaceFly, droneRaceReset, droneRaceStep } from "./dronerace";
import { type Collider, newContact, sphereContact } from "../drone/colliders";
import type { CameraController } from "../controls";
import { isAircraft, type VesselId } from "../vessels";

declare module "../controls" {
  interface CameraController {
    /** the drone flown (null: none — chosen, it is set on the ground before the camera) */
    droneRun?: DroneRun | null;
    droneStart: typeof droneStart;
    droneStep: typeof droneStep;
    droneArm: typeof droneArm;
    droneAngle: typeof droneAngle;
    droneLeave: typeof droneLeave;
  }
}

/** The drone flown: its flight, its radio (the switches the player set), its outside views' state, its OSD's figures. */
export interface DroneRun {
  flight: DroneFlight;
  radio: Radio;
  view: DroneViewState;
  /** the time armed [s] (the OSD's timer) and its height when set down [m over the ellipsoid] (its height over its take-off) */
  armedS: number;
  homeH: number;
  /** where it was set down: its relaunch's place */
  home: Placement;
  /** set down, not armed since: the place asked and the one found there (`home`, until a race or a lesson gives its own) — read again
   *  as the ground's fine relief comes (droneReseat), `s` since the last reading [s] */
  asked?: { from: Placement; at: Placement; s: number } | null;
  /** the pad's throttle last frame (its absolute throttle taken while held or moved — DS3) */
  padThr?: number;
  /** (DS7) a photo drone's gimbal tilt [°] (0 level, −90 straight down, +60 up: C1-18) — the pilot's, at most GIMBAL_DPS */
  gimbalDeg?: number;
  /** (DS9) its strikes already heard (flight.hits.count when the sound last read it) */
  heardHits?: number;
  /** its lens's place on its model (the airframe it was read for): the camera view's eye */
  lensOf?: Airframe;
  lensEye?: Vec3;
  /** the switches a radio's AUX channels hold now (their keys say so — DS3) */
  radioOwns?: readonly string[];
  /** the props broken and chipped already said to the pilot (DS4: each said once) */
  saidProps?: { broken: number; chipped: number };
  /** a first ⇧X in flight, waiting for the second (performance.now) */
  askedAgain?: number;
  /** (DS6) the settings its controller flies now (its rates and gains taken in flight) and those its airframe, loop and filters
   *  were made with (taken at its next relaunch or take: `droneCraftPending`) */
  tuned: DroneTuning;
  craft: DroneTuning;
  /** (DS13) its trace on the tactical map since it was set down (ui/drone-map.ts), the flight's time since its last point [s] */
  trail?: DroneTracePoint[];
  traceS?: number;
}

/** (DS6) A drone's flight made from the settings at a place: its airframe, its controller (drone/tuning.ts), the world's solids. */
function makeDroneFlight(tun: DroneTuning, place: Placement): DroneFlight {
  const flight = new DroneFlight(airframeOf(tun), earthGround, place, fcConfigOf(tun));
  // (DS7: a photo drone flown by its pilot — the sticks as speeds, its place and height held)
  const laws = flight.af.family === "photo" ? PHOTO_LAWS[flight.af.id] : undefined;
  if (laws) flight.nav = new PhotoPilot(laws);
  // (DS4: the world's trees, buildings and decks round it each frame — the scene's and the mesh cells', the walker's own solids)
  // (DS10: a race's gates with them — controller/dronerace.ts raceSolids)
  flight.collect = (f, reach) => {
    const w = worldColliders(f.anchor, f.state.p, reach, DRONE_WORLD);
    const x = droneExtraSolids.get(f)?.(f, reach);
    return x?.length ? [...w, ...x] : w;
  };
  return flight;
}

/** (DS10) Solids the game adds round a drone's flight (a race's gates): kept by the flight itself — a flight made anew, or another
 *  game's, has none —, while its race runs. */
export const droneExtraSolids = new WeakMap<DroneFlight, (f: DroneFlight, reach: number) => Collider[]>();

/** (DS6) The settings set since its airframe, loop or filters were made: taken at its next relaunch or take. */
export function droneCraftPending(R: DroneRun, s: DroneTuning): boolean {
  return tuningChanges(R.craft, tuningFrom(s)).has("craft");
}

/** (DS6) Its flight made anew from the settings (its airframe, loop or filters changed): at `place`, disarmed, a fresh pack, its
 *  controller just booted (Betaflight's « save and reboot »). Its take-off place kept. */
function droneRemake(R: DroneRun, s: DroneTuning, place: Placement) {
  s.droneCamTilt = camTiltTaken(R.craft.dronePreset, s.dronePreset, s.droneCamTilt);
  const tun = tuningFrom(s);
  R.flight = makeDroneFlight(tun, place);
  R.tuned = tun;
  R.craft = tun;
  R.radio.switches.arm = false;
  R.radio.switches.crashflip = false;
  R.gimbalDeg = 0;
}

/** (DS7) The gimbal's tilt range [°] (C1-18: −90…+60) and its rate at a full key or trigger [°/s] (C1-18: 100 °/s at most). */
export const GIMBAL_MIN_DEG = -90;
export const GIMBAL_MAX_DEG = 60;
export const GIMBAL_DPS = 100;

/**
 * (DS6) The settings into the flight, each part when Betaflight would take it (drone/tuning.ts): the rates and throttle curve and
 * the gains at once — their filters and integrators kept —; the airframe, loop and filters at the next relaunch or take, said
 * once when set in flight. Each frame, before the flight's steps.
 */
function droneRetune(c: CameraController, R: DroneRun) {
  const now = tuningFrom(c.s);
  const ch = tuningChanges(R.tuned, now);
  if (!ch.size) return;
  // (DS7: a photo drone's controller is its own — the FPV's rates and gains are not taken in its flight)
  if ((ch.has("rates") || ch.has("gains")) && !R.flight.nav) {
    // (the craft's own numbers — the filters' cutoffs among the gains' profile — those it was made with until its relaunch)
    const live = { ...now };
    for (const t of TUNING_NUMBERS) if (t.part === "craft") live[t.key] = R.craft[t.key];
    live.droneLoopKhz = R.craft.droneLoopKhz;
    // (DS7: the drone flown, as it was made — a photo preset set, pending, would make the FPV fly a photo drone's rates)
    live.dronePreset = R.craft.dronePreset;
    const cfg = fcConfigOf(live);
    if (ch.has("rates")) R.flight.fc.retune("rates", cfg);
    if (ch.has("gains")) R.flight.fc.retune("gains", cfg);
  }
  if (ch.has("craft") && droneCraftPending(R, now)) c.onPilotMessage?.(t("Airframe, loop and filters: taken at the next relaunch (⇧X)"));
  R.tuned = now;
}

/** The outside views' state (DS2d): the drone's way across the ground, smoothed — the chase's and the orbit's heading. */
export interface DroneViewState {
  /** a unit vector on the local horizontal (east, north) */
  h: [number, number];
  /** the drone's axes (forward, left, up; local east, north, up) as its craft was last posed — the views are set on the craft
   *  drawn, not on a flight state moved since (paused, the flight is not posed again) */
  axes: [Vec3, Vec3, Vec3];
}

/** The chase's lag on the drone's turns [s]: the heading eased with this time constant (a third-person FPV view's feel). */
export const DRONE_CHASE_LAG_S = 0.3;
/** The chase behind the drone along its way, above it, aiming ahead of it [m] — at the drone's own view distance (the wheel's). */
export const DRONE_CHASE = { back: 1.3, up: 0.45, ahead: 2.5 };
/** (DS8) The chase's size about a drone: its distances (DRONE_CHASE, set for the 5″) scaled by its bounding radius over the 5″'s
 *  — a 65 mm whoop seen from 0.4 m, a 7″ from 1.8 m —, within a third and three times. */
export function chaseScale(af: Pick<Airframe, "radius">): number {
  const k = af.radius / FPV5_RADIUS;
  return k > 1 / 3 ? (k < 3 ? k : 3) : 1 / 3;
}
const FPV5_RADIUS = 0.225 / 2 + 0.127 / 2;
/** Over this speed across the ground [m/s] the views follow the drone's way, under it its nose. */
const WAY_MS = 3;

/**
 * Where the drone is heading across the ground (local east, north; unit): its way when it moves over WAY_MS, else its nose's
 * horizontal part, else its top's (nose straight up or down: the top leans the way it goes); null: none to read.
 */
export function droneHeading(f: ArrayLike<number>, u: ArrayLike<number>, v: ArrayLike<number>): [number, number] | null {
  for (const [w, min] of [
    [v, WAY_MS],
    [f, 0.2],
    [u, 0.2],
  ] as [ArrayLike<number>, number][]) {
    const n = Math.hypot(w[0]!, w[1]!);
    if (n > min) return [w[0]! / n, w[1]! / n];
  }
  return null;
}

/** The smoothed heading turned towards the drone's by a share of the angle between them (eased over `sec` of the flight's time). */
export function easeHeading(st: Pick<DroneViewState, "h">, want: [number, number] | null, sec: number) {
  if (!want || !(sec > 0)) return;
  const [a, b] = st.h;
  const ang = Math.atan2(a * want[1] - b * want[0], a * want[0] + b * want[1]);
  const turn = ang * (1 - Math.exp(-sec / DRONE_CHASE_LAG_S));
  const c = Math.cos(turn),
    s = Math.sin(turn);
  st.h = [a * c - b * s, a * s + b * c];
}

/** a direction of the world (east, north, up) on the craft's axes (left, up, ahead) */
const onAxes =
  ([f, l, u]: DroneViewState["axes"]) =>
  (w: Vec3): Vec3 => [
    w[0] * l[0] + w[1] * l[1] + w[2] * l[2],
    w[2] * u[2] + w[0] * u[0] + w[1] * u[1],
    w[0] * f[0] + w[1] * f[1] + w[2] * f[2],
  ];
/**
 * The drone's outside views on the world's horizon (DS2d): its chase — behind it along its eased way, above it, the horizon
 * level whatever its roll or flips —, and the orbit about it (the drag's yaw and pitch about the world's up from behind its way,
 * the wheel's distance). On the craft's axes (x left, y up, z nose), as every mount; `up` the world's.
 */
export function droneMountPose(
  R: DroneRun,
  view: "chase" | "around",
  o: { yaw: number; pitch: number; dist: number },
  viewDist: number,
): { eye: Vec3; aim: Vec3; up: Vec3 } {
  const toCraft = onAxes(R.view.axes);
  const [hx, hy] = R.view.h;
  const up = toCraft([0, 0, 1]);
  if (view === "chase") {
    const sz = chaseScale(R.flight.af);
    const k = (o.dist / viewDist) * sz;
    const c = DRONE_CHASE;
    return {
      eye: toCraft([-hx * c.back * k, -hy * c.back * k, c.up * k]),
      aim: toCraft([hx * c.ahead * sz, hy * c.ahead * sz, 0]),
      up,
    };
  }
  return droneAround(R.view, o);
}
/** Round a craft on the world's horizon, its nose's heading kept (`view`): `yaw`, `pitch` [°], `dist` [m]. */
export function droneAround(view: DroneViewState, o: { yaw: number; pitch: number; dist: number }): { eye: Vec3; aim: Vec3; up: Vec3 } {
  const toCraft = onAxes(view.axes);
  const [hx, hy] = view.h;
  const d = Math.PI / 180;
  const yaw = o.yaw * d,
    pitch = Math.max(-88, Math.min(88, o.pitch)) * d;
  // (its left across the way: U × H)
  const sx = -hy,
    sy = hx;
  const cp = Math.cos(pitch);
  const dir: Vec3 = [
    -hx * Math.cos(yaw) * cp + sx * Math.sin(yaw) * cp,
    -hy * Math.cos(yaw) * cp + sy * Math.sin(yaw) * cp,
    Math.sin(pitch),
  ];
  return { eye: toCraft([dir[0] * o.dist, dir[1] * o.dist, dir[2] * o.dist]), aim: [0, 0, 0], up: toCraft([0, 0, 1]) };
}

/** The throttle's travel per second at full key or trigger [0–1 per s]: from idle to full in 1.25 s. */
export const DRONE_THROTTLE_RATE = 0.8;
/** How far ahead of the camera the drone is set down [m]. */
export const DRONE_AHEAD_M = 3;
/** (DS10b, 11 Dec 2026) Taken from an aircraft's seat: set down this far ahead [m] — past its nose: 3 m from the F-35's cockpit was
 *  under it, the drone's camera inside the jet once up (the e2e drone-lessons' shot). */
export const DRONE_CLEAR_M = 12;

/** (DS10b) The set-down distances tried from an aircraft's seat, the farthest first: the first whose place is not inside the world's
 *  solids (a wall 12 m off — the explorer's courtyard — set it down inside, 11 Dec 2026); the camera's own 3 m last. */
export const DRONE_CLEAR_STEPS = [DRONE_CLEAR_M, 9, 6, DRONE_AHEAD_M] as const;

/** The drone's centre inside one of the world's solids (DS4's, DRONE_WORLD) at its place. */
export function droneInSolid(F: DroneFlight): boolean {
  const p = F.state.p,
    k = newContact();
  return worldColliders(F.anchor, p, 2, DRONE_WORLD).some((x) => sphereContact(x, p[0]!, p[1]!, p[2]!, 1e-3, k));
}

/**
 * The player's flight entries (pilotInput's: keys, pad, controllers' profiles, touch — the same as every craft's) as
 * the drone's radio: roll right +, pitch forward (nose down) +, yaw right + (Betaflight's sticks), the throttle from
 * the held level `throttle` [0, 1] onto [−1, 1]. The switches are kept.
 */
export function radioFromInput(inp: PilotInput, throttle: number, radio: Radio): Radio {
  radio.roll = clamp(inp.roll, -1, 1);
  radio.pitch = clamp(-inp.pitch, -1, 1);
  radio.yaw = clamp(inp.yaw, -1, 1);
  radio.throttle = 2 * clamp(throttle, 0, 1) - 1;
  return radio;
}

/** The Earth's ground under a geodetic place [rad], over the WGS84 ellipsoid [m]; null while its relief is not read. */
export const earthGround: GroundProbe = (lat, lon) => {
  if (!reliefKnown("earth")) return null;
  const h = groundRelief("earth", bodyFixedOf("earth", (lat * 180) / Math.PI, (lon * 180) / Math.PI, 0));
  return Number.isFinite(h) ? h : null;
};

/** The world's solids the drone meets (DS4): the scene near the camera (the walker's, main.ts setSceneryContact) and the renderer's
 *  mesh cells (setNearBuildingsSolids) — none while the Earth's scenery is not drawn. */
export const DRONE_WORLD: WorldSources = { scenery: sceneryContact, near: nearBuildingsSolids };

/** The Earth's axes at time t (home frame): an ECEF vector → home. */
function homeOf(tt: number): (v: readonly number[]) => Vec3 {
  const A = bodyAxes(solarBody("earth")!, tt);
  return (v) => [0, 1, 2].map((i) => v[0]! * A[0]![i]! + v[1]! * A[1]![i]! + v[2]! * A[2]![i]!) as Vec3;
}

/**
 * Where the drone is set down: `ahead` metres before a point (ECEF [m]) along a direction's horizontal part (ECEF), its
 * nose that way. Pure (tests).
 */
export function placementAhead(p: Vec3, dir: Vec3, ahead = DRONE_AHEAD_M): Placement {
  const g = cartToGeodetic(WGS84_A, WGS84_F, p);
  const sl = Math.sin(g.lat),
    cl = Math.cos(g.lat),
    so = Math.sin(g.lon),
    co = Math.cos(g.lon);
  const e = -so * dir[0] + co * dir[1];
  const n = -sl * co * dir[0] - sl * so * dir[1] + cl * dir[2];
  const heading = Math.hypot(e, n) > 1e-6 ? Math.atan2(e, n) : 0;
  const R = WGS84_A;
  return {
    lat: g.lat + (ahead * Math.cos(heading)) / R,
    lon: g.lon + (ahead * Math.sin(heading)) / (R * Math.max(cl, 1e-6)),
    heading,
  };
}

/**
 * The drone taken (the craft's choice — fleet.ts switchVessel —, or the flight's first frame — droneStep): on the Earth only, its
 * relief read; what to say if not. A drone left (parked, DS2f) within DRONE_KEEP_M of the camera is taken where it stands — its
 * pack, its timer, its take-off place kept —; else, or none yet, it is set down on the ground before the camera — past the nose of
 * the aircraft `from` whose seat it is taken from.
 */
function droneStart(this: CameraController, from?: VesselId): string | null {
  const s = this.s;
  const nav = this.ourNav(cameraFrame(s));
  if (!nav || nav.ref !== "earth") return t("The drone flies on the Earth only");
  if (!reliefKnown("earth")) return t("The drone waits for the ground to load");
  const q = toBodyFixed("earth", nav.X, nav.t);
  const qm: Vec3 = [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES];
  const prev = this.droneRun;
  const p = prev?.flight.position();
  if (!p || Math.hypot(p[0] - qm[0], p[1] - qm[1], p[2] - qm[2]) > DRONE_KEEP_M) {
    const ax = this.camAxesHome();
    const A = bodyAxes(solarBody("earth")!, nav.t);
    const f = ax?.[2] ?? [0, 0, 1];
    const fe: Vec3 = [0, 1, 2].map((k) => f[0] * A[k]![0]! + f[1] * A[k]![1]! + f[2] * A[k]![2]!) as Vec3;
    // (from an aircraft's seat: past its nose — the farthest of DRONE_CLEAR_STEPS out of the world's solids —, else 3 m ahead)
    for (const d of from && isAircraft(from) ? DRONE_CLEAR_STEPS : [DRONE_AHEAD_M]) {
      this.droneSetDown(placementAhead(qm, fe, d));
      if (!droneInSolid(this.droneRun!.flight)) break;
    }
  } else if (prev && droneCraftPending(prev, s)) {
    // (DS6: taken where it was left, its airframe, loop or filters set since: made anew there — its take-off place kept)
    const g = prev.flight.geodetic();
    const [f] = prev.flight.localAxes();
    droneRemake(prev, s, { lat: g.lat, lon: g.lon, heading: Math.atan2(f[0], f[1]) });
  }
  // (the craft left's ground — a jet landed — not the drone's; its rolling is let go by switchVessel's settleMount, and a planet's
  // own frame — `local` — is Gargantua's planets' only: never the Earth's) — the throttle at its idle (3D: its middle)
  this.pilot.throttle = this.droneRun?.flight.fc.feature3d ? 0.5 : 0;
  this.pilot.omega = [0, 0, 0];
  this.ourLanded = null;
  this.landed = false;
  this.dronePose(nav.t);
  return null;
}

declare module "../controls" {
  interface CameraController {
    droneSetDown: typeof droneSetDown;
  }
}

/** The drone set down at a place, disarmed on the ground: its flight made the first time (Angle by default), else placed there;
 *  its take-off place and height that place's. */
function droneSetDown(this: CameraController, asked: Placement) {
  const place = gentlePlace(earthGround, asked);
  const prev = this.droneRun;
  if (prev) {
    // (DS6: its airframe, loop or filters set since it was made: made anew here)
    if (droneCraftPending(prev, this.s)) droneRemake(prev, this.s, place);
    else prev.flight.place(place);
    prev.home = place;
    prev.homeH = prev.flight.geodetic().h;
    // (DS13: its trace begun again where it is set down)
    prev.trail = [];
    prev.asked = { from: asked, at: place, s: 0 };
  } else {
    const radio = idleRadio();
    // (Angle by default: the drone levels itself — the player's own choice after, DS2e)
    radio.switches.angle = true;
    // (DS6: its airframe and controller from the player's settings)
    this.s.droneCamTilt = camTiltTaken(null, this.s.dronePreset, this.s.droneCamTilt);
    const tun = tuningFrom(this.s);
    const flight = makeDroneFlight(tun, place);
    // (the views' heading: its nose's at the start)
    const [f0, , u0] = flight.localAxes();
    this.droneRun = {
      flight,
      radio,
      view: { h: droneHeading(f0, u0, [0, 0, 0]) ?? [0, 1], axes: flight.localAxes() },
      armedS: 0,
      homeH: flight.geodetic().h,
      home: place,
      tuned: tun,
      craft: tun,
      asked: { from: asked, at: place, s: 0 },
    };
  }
}

/** Set down and not armed yet, its place turned steep as the fine relief came: set down again on gentle ground. (The lac Blanc,
 *  29 Dec 2026: chosen on the coarse relief, 30° once the fine one was there — « not armed: ANGLE », and no way out of it.) */
function droneReseat(c: CameraController, R: DroneRun, sec: number) {
  const A = R.asked;
  if (!A) return;
  if (R.flight.fc.arming.armed || R.home !== A.at) {
    R.asked = null;
    return;
  }
  A.s += sec;
  if (A.s < RESEAT_EVERY_S) return;
  A.s = 0;
  if (!tooSteep(earthGround, A.at)) return;
  const p = gentlePlace(earthGround, A.from);
  if (p.lat !== A.at.lat || p.lon !== A.at.lon) c.droneSetDown(A.from);
}
/** how often its place is read again before it is armed [s] */
const RESEAT_EVERY_S = 0.5;

declare module "../controls" {
  interface CameraController {
    droneSystem: typeof droneSystem;
    droneSetMode: typeof droneSetMode;
    droneRelaunchKey: typeof droneRelaunchKey;
    droneArmSay: typeof droneArmSay;
    flownDrone: typeof flownDrone;
  }
}

/** The drone is the craft flown (its run kept, the pilot at its sticks). */
function flownDrone(this: CameraController): boolean {
  // (another player's drone followed — controls.ts puppet —: his is seen, ours not flown: neither its OSD nor its rotors)
  return !!this.droneRun && fleet.active === "drone" && !this.puppet;
}

/** The drone's switches and its relaunch, from the keys (F, U, ⇧X — main.ts) and the other entries (drone/api.ts: __bh.drone,
 *  TARS): what to say. */
function droneSystem(this: CameraController, what: DroneAction): string {
  const R = flownRun(this);
  if (!R) return t("No drone flown");
  const sw = R.radio.switches;
  // (a switch a radio's AUX holds: its own — flipped here, the radio's next frame would set it back)
  const owns = R.radioOwns ?? [];
  if (what === "arm") {
    if (owns.includes("arm")) return t("On your radio: its arm switch");
    this.droneArm();
    return this.droneArmSay();
  }
  // (Angle → Horizon → Acro → Angle: Betaflight's boxes, Horizon taking over Angle)
  if (what === "mode") {
    // (DS7: a photo drone's modes — slow, normal, sport, ATTI — in turn)
    const nav = R.flight.nav;
    if (nav) return this.dronePhotoMode(PHOTO_MODES[(PHOTO_MODES.indexOf(nav.mode) + 1) % PHOTO_MODES.length]!);
    if (owns.includes("angle") || owns.includes("horizon")) return t("On your radio: its flight mode switch");
    return this.droneSetMode(sw.angle ? "horizon" : sw.horizon ? "acro" : "angle");
  }
  // (DS4: the turtle's switch — Betaflight's crash flip: set before arming, the motors then spin backwards and the sticks lever the
  // drone over; its end disarms)
  if (what === "turtle") {
    // (DS7: a photo drone's ESCs do not reverse)
    if (R.flight.nav) return t("A photo drone has no turtle mode: ⇧X sets it down again");
    if (owns.includes("crashflip")) return t("On your radio: its turtle switch");
    sw.crashflip = !sw.crashflip;
    if (!sw.crashflip) {
      // (its end while armed in it disarms, and Betaflight will not arm again — CRASHFLIP — until the arm switch is lowered: the
      // keys' arm switch is lowered with it, one U arms again; a radio's is the pilot's. Armed in flight, the switch off is only
      // the switch: it never disarms — drone-explore's DSIM-4 saw it)
      if (!R.flight.fc.arming.crashFlip) return t("Turtle off");
      if (owns.includes("arm")) return t("Turtle off: lower your radio's arm switch, then arm again");
      sw.arm = false;
      return t("Turtle off: disarmed, U arms it again");
    }
    return R.flight.fc.arming.armed
      ? t("Turtle on: disarm, then arm again to flip it")
      : t("Turtle on: arm, then the roll or pitch stick flips it over");
  }
  // (DS13: Betaflight's ALT HOLD switch — fc/althold.ts: the height held, the left stick (centred) climbing or descending; a photo
  // drone always holds its height: its next mode, as the pad's RB says)
  if (what === "althold") {
    if (R.flight.nav) return this.droneSystem("mode");
    if (!R.flight.baro) return t("No barometer on this drone's board: no ALT HOLD");
    if (owns.includes("altHold")) return t("On your radio: its ALT HOLD switch");
    sw.altHold = !sw.altHold;
    if (!sw.altHold) return t("ALT HOLD off: the throttle is yours again");
    return R.flight.fc.arming.armed && R.flight.fc.arming.throttleRaised
      ? t("ALT HOLD: the height held — the left stick climbs or descends")
      : t("ALT HOLD on: the height held once in the air");
  }
  return this.droneRelaunch();
}

/**
 * (21 Dec 2026) The FPV drone flown in Betaflight's 3D: a pad's throttle set to « centre » (settings.droneThrottle) — its stick's
 * spring holds the middle, the 3D drone's no thrust — and a pad there; never a photo drone (its ESCs do not reverse), a radio's
 * throttle (its own stick, not centred). The Flypad as any pad (22 Dec 2026, Sam: its throttle stick is sprung to its middle).
 */
export function drone3dWanted(
  s: { droneThrottle: string },
  photo: boolean,
  radio: boolean,
  pad: { id?: string; axes?: readonly number[] } | null | undefined,
): boolean {
  return !photo && !radio && s.droneThrottle === "centre" && !!pad?.axes;
}

/** (29 Dec 2026) Whether its lever climbs or descends about its middle — a photo drone, ALT HOLD flown — instead of setting the throttle. */
export const droneSprung = (R: DroneRun): boolean => !!R.flight.nav || (R.radio.switches.altHold && R.flight.fc.arming.altHoldMode);

/** how long a first ⇧X in flight waits for the second [ms] */
const AGAIN_MS = 2000;
/** ⇧X from the keyboard: ⇧ is also the throttle up, X the throttle cut — a X pressed with the throttle held set the drone down again in
 *  full flight (29 Dec 2026). In the air: the throttle cut, as X alone; a second ⇧X at once sets it down again. */
function droneRelaunchKey(this: CameraController): string {
  const R = flownRun(this);
  if (!R) return t("No drone flown");
  const now = performance.now();
  const flying = R.flight.fc.arming.armed && !R.flight.onGround;
  if (!flying || now - (R.askedAgain ?? Number.NEGATIVE_INFINITY) < AGAIN_MS) return this.droneSystem("relaunch");
  R.askedAgain = now;
  if (droneSprung(R)) return t("In flight: ⇧X again sets the drone down at its start");
  this.pilot.throttle = R.flight.fc.feature3d ? 0.5 : 0;
  return t("Throttle cut: ⇧X again sets the drone down at its start");
}

/** What the arm switch's place means: disarmed; or on, armed — or why Betaflight will not arm. */
function droneArmSay(this: CameraController): string {
  const R = flownRun(this);
  if (!R) return t("No drone flown");
  if (!R.radio.switches.arm) return t("Drone disarmed");
  // (Betaflight decides at its next loop: why it would not — the throttle up, tilted, its boot grace —, said now)
  // (its turtle's switch on: Betaflight lifts the upside-down refusal — read at its next loop, not said now)
  const why = R.flight.fc.arming.reasons().filter((r) => r !== "ARM_SWITCH" && !(r === "ANGLE" && R.radio.switches.crashflip));
  // (3D: the throttle « low » is its middle — the stick let go)
  if (R.flight.fc.feature3d && why.includes("THROTTLE"))
    return t("Arm switch on — not armed: let the throttle stick go to its middle (3D)");
  return why.length ? tf("Arm switch on — not armed: {0}", why.map((r) => ARMING_DISABLED_NAMES[r]).join(", ")) : t("Drone armed");
}

declare module "../controls" {
  interface CameraController {
    dronePhotoMode: typeof dronePhotoMode;
  }
}

/** (DS7) Its distance across the ground from where it was set down [m]: on the ellipsoid, its height left out (WGS84). */
export function homeDistance(R: DroneRun): number {
  const p = R.flight.position();
  const h = R.home;
  const g = R.flight.geodetic();
  const q = geodeticToCart(WGS84_A, WGS84_F, h.lat, h.lon, g.h);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * (DS8) The way home, read where the drone is: its distance across the ground to its take-off [m] (on the ellipsoid, at its own
 * height) and where that lies from its nose [°, clockwise: 0 ahead, 90 on the right, ±180 behind] — Betaflight's home direction,
 * relative to the craft's heading. Its nose straight up or down: its top's way, as the views read it.
 */
export function homeWay(R: DroneRun): { distM: number; relDeg: number } {
  const p = R.flight.position();
  const g = R.flight.geodetic();
  const q = geodeticToCart(WGS84_A, WGS84_F, R.home.lat, R.home.lon, g.h);
  const A = anchorAt(g.lat, g.lon, g.h);
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const he = d[0]! * A.e[0] + d[1]! * A.e[1] + d[2]! * A.e[2];
  const hn = d[0]! * A.n[0] + d[1]! * A.n[1] + d[2]! * A.n[2];
  const [f, , u] = R.flight.axes();
  const w = Math.abs(f[0] * A.u[0] + f[1] * A.u[1] + f[2] * A.u[2]) > 0.98 ? u : f;
  const fe = w[0] * A.e[0] + w[1] * A.e[1] + w[2] * A.e[2];
  const fn = w[0] * A.n[0] + w[1] * A.n[1] + w[2] * A.n[2];
  // (bearings clockwise from north: home's minus the nose's)
  const rel = ((Math.atan2(he, hn) - Math.atan2(fe, fn)) * 180) / Math.PI;
  return { distM: Math.hypot(he, hn), relDeg: ((((rel + 180) % 360) + 360) % 360) - 180 };
}

/** (DS7) A photo drone's mode set: what to say (an FPV drone: that it has none). */
function dronePhotoMode(this: CameraController, m: PhotoMode): string {
  const R = flownRun(this);
  if (!R) return t("No drone flown");
  if (!R.flight.nav) return t("Not on an FPV drone: a photo drone's mode");
  R.flight.nav.mode = m;
  return tf("Flight mode: {0}", photoModeName(m));
}

/** A photo mode's name, as the pilot reads it. */
export function photoModeName(m: PhotoMode): string {
  return m === "slow"
    ? t("Slow (position, gentle)")
    : m === "normal"
      ? t("Normal (position)")
      : m === "sport"
        ? t("Sport (position, fast)")
        : t("ATTI (level, height held, drifts with the wind)");
}

/** The flight mode's switches set (Betaflight's boxes: Angle, Horizon; neither: Acro). */
function droneSetMode(this: CameraController, m: "angle" | "horizon" | "acro"): string {
  const R = flownRun(this);
  if (!R) return t("No drone flown");
  // (DS7: a photo drone's modes are its own — its controller always in Angle under its pilot)
  if (R.flight.nav) return t("A photo drone's modes: slow, normal, sport, ATTI");
  R.radio.switches.angle = m === "angle";
  R.radio.switches.horizon = m === "horizon";
  return tf("Flight mode: {0}", m === "angle" ? t("Angle (it levels itself)") : m === "horizon" ? t("Horizon") : t("Acro"));
}

declare module "../controls" {
  interface CameraController {
    droneRelaunch: typeof droneRelaunch;
  }
}

/** Set down again where it was set down: disarmed (its switch off), upright and still, a fresh pack, the timer at 0. */
function droneRelaunch(this: CameraController): string {
  const R = flownRun(this);
  if (!R) return t("No drone flown");
  R.radio.switches.arm = false;
  R.radio.switches.crashflip = false;
  // (DS6: its airframe, loop or filters set since it was made: made anew — Betaflight's « save and reboot »)
  const remade = droneCraftPending(R, this.s);
  if (remade) droneRemake(R, this.s, R.home);
  const F = R.flight;
  F.fc.arming.relaunchDisarm();
  F.place(R.home);
  F.state.battery = freshBattery(F.af.battery);
  R.armedS = 0;
  R.homeH = F.geodetic().h;
  // (DS13: its trace on the map begun again)
  R.trail = [];
  const [f0, , u0] = F.localAxes();
  R.view.h = droneHeading(f0, u0, [0, 0, 0]) ?? R.view.h;
  // (the throttle at its idle — in 3D its middle, no thrust: its bottom would be the motors reversed in full)
  this.pilot.throttle = F.fc.feature3d ? 0.5 : 0;
  this.dronePose(this.nowTime());
  // (DS10: a race's start again — the judge waiting at its line)
  droneRaceReset(this);
  // (DS10b: a lesson begun again)
  droneLessonReset(this);
  return remade
    ? t("Drone set down again with its new settings: disarmed, a fresh pack")
    : t("Drone set down again: disarmed, a fresh pack");
}

/** The drone's run while it is the craft flown (a drone left — parked — answers none of the pilot's entries, views or lens). */
function flownRun(c: CameraController): DroneRun | null {
  return c.flownDrone() ? (c.droneRun ?? null) : null;
}

/** How far from the camera a drone left is taken back where it stands [m]; farther, it is set down anew before the camera. */
export const DRONE_KEEP_M = 20_000;

/**
 * The drone left (another craft flown — DS2f): parked where it is. Disarmed at once (its arm and turtle switches off), set down on
 * the ground under it, at rest, its motors stopped — a drone left does not fly on: no one holds its sticks. Its pack, its timer and
 * its take-off place are kept; chosen again near enough (DRONE_KEEP_M), it is taken there.
 */
function droneLeave(this: CameraController) {
  const R = this.droneRun;
  if (!R) return;
  const F = R.flight;
  R.radio.switches.arm = false;
  R.radio.switches.crashflip = false;
  F.fc.arming.relaunchDisarm();
  // (geodetic() in radians, as a placement; on the ground already, set at rest there — its props stopped)
  const g = F.geodetic();
  const [f] = F.localAxes();
  F.place({ lat: g.lat, lon: g.lon, heading: Math.atan2(f[0], f[1]) });
  // (DS10: its race left with it — nothing of the drone stays with the craft taken: DSIM-5)
  if (this.droneLesson) this.droneLessonStop();
  if (this.droneRace) this.droneRaceStop();
}

/** The arm switch (Betaflight's BOXARM): set, or flipped; the controller's own rules then arm it or say why not. */
function droneArm(this: CameraController, on?: boolean): boolean {
  const R = flownRun(this);
  if (!R) return false;
  R.radio.switches.arm = on ?? !R.radio.switches.arm;
  return R.radio.switches.arm;
}

/** The Angle switch (BOXANGLE: the drone levels itself), set or flipped; off: Acro. */
function droneAngle(this: CameraController, on?: boolean): boolean {
  const R = flownRun(this);
  if (!R) return false;
  R.radio.switches.angle = on ?? !R.radio.switches.angle;
  return R.radio.switches.angle;
}

declare module "../controls" {
  interface CameraController {
    dronePose: typeof dronePose;
    droneViewRoll: typeof droneViewRoll;
  }
}

/**
 * The camera's roll off the world's horizon at the drone [°] (DS2d's measure — tests, e2e): the local up — the ellipsoid's normal
 * at its anchor — as the camera sees it, its share across the camera's right; 0 a level view. Null without the drone.
 */
function droneViewRoll(this: CameraController): number | null {
  const R = flownRun(this);
  if (!R) return null;
  const s = this.s;
  const cam = cameraFrame(s);
  const d = ourLook(s, cam, homeOf(this.nowTime())(R.flight.anchor.u));
  const x = d[0] * cam.right[0] + d[1] * cam.right[1] + d[2] * cam.right[2];
  return (Math.asin(clamp(Math.abs(x) / (Math.hypot(...d) || 1), 0, 1)) * 180) / Math.PI;
}

/** (DS13) What the tactical map draws (ui/drone-map.ts): the drone [°], its heading (the views' — eased: the map turns smoothly, a
 *  flip does not spin it), its trace, its home, a race's gates and the next one. The room's drones are main.ts's. Null without it. */
function droneMapData(this: CameraController): DroneMapData | null {
  const R = flownRun(this);
  if (!R) return null;
  const D = 180 / Math.PI;
  const g = R.flight.geodetic();
  const race = this.droneRace;
  return {
    lat: g.lat * D,
    lon: g.lon * D,
    hdg: Math.atan2(R.view.h[0]!, R.view.h[1]!),
    trail: R.trail ?? [],
    home: { lat: R.home.lat * D, lon: R.home.lon * D },
    gates: race ? race.course.gates.map((G, k) => ({ lat: G.lat, lon: G.lon, hdg: G.hdg, w: G.w, next: k === race.judge.next })) : [],
    others: [],
  };
}

declare module "../controls" {
  interface CameraController {
    droneMapData: typeof droneMapData;
    droneOsdState: typeof droneOsdState;
    droneLens: typeof droneLens;
    droneSound: typeof droneSound;
    droneNet: typeof droneNet;
  }
}

/** (DS11) What the room sees of a drone: its airframe's index, its rotors over their hover, its props, its wash; armed; its sticks as
 *  the samples carry a craft's commands (pitch nose up +, the radio's forward +: turned). Pure (tests). */
export function droneNetOf(R: DroneRun): {
  drone: DroneVisual;
  armed: boolean;
  sticks: { throttle: number; pitch: number; roll: number; yaw: number };
} {
  const F = R.flight;
  const hover = hoverOmegaOf(F.af);
  const at = AIRFRAME_PRESETS.findIndex((a) => a.id === F.af.id);
  const w = F.state.air.noise;
  let wash = 0;
  // (its rotors' propwash as their voices hear it — audio/drone-voice.ts: a wobble's rise, not its fall —, the mean of the four; the
  // signed mean, sent first, was below 0 half the time: DSIM-7, 11 Dec 2026)
  for (let i = 0; i < w.length; i++) wash += Math.max(0, w[i]!) / w.length;
  return {
    drone: {
      preset: Math.max(0, at),
      rotors: [0, 1, 2, 3].map((i) => Math.max(0, F.state.rotor[i] ?? 0) / hover) as [number, number, number, number],
      health: [0, 1, 2, 3].map((i) => F.state.propHealth[i] ?? 1) as [number, number, number, number],
      wash,
    },
    armed: F.fc.arming.armed,
    sticks: { throttle: (R.radio.throttle + 1) / 2, pitch: -R.radio.pitch, roll: R.radio.roll, yaw: R.radio.yaw },
  };
}

/** (DS11) The flown drone as the room sees it (ui/netsession.ts's sample); null without it flown. */
function droneNet(this: CameraController) {
  const R = flownRun(this);
  return R ? droneNetOf(R) : null;
}

/** (DS9) An airframe's hover rotor speed [rad/s] at sea level (each rotor a quarter of its weight). */
export function hoverOmegaOf(af: Airframe): number {
  return Math.sqrt((af.mass * 9.80665) / (af.rotors.length * staticKt(af.prop, 1.225)));
}

/**
 * (DS9) The flown drone's sound this frame (audio/drone-voice.ts): each rotor's voice from its speed, its prop's health, its
 * propwash; and its last strike if one came since the last call (its material, its speed into it) — heard once. Null without
 * the drone flown (a parked drone is silent).
 */
function droneSound(this: CameraController): { rotors: RotorVoice[]; hit: { mat: string; speed: number } | null } | null {
  const R = flownRun(this);
  if (!R) return null;
  const F = R.flight;
  const last = F.hits.last;
  const hit = F.hits.count !== (R.heardHits ?? 0) && last ? { mat: last.mat, speed: last.speed } : null;
  R.heardHits = F.hits.count;
  return {
    rotors: droneVoice({
      omega: F.state.rotor,
      health: F.state.propHealth,
      wash: F.state.air.noise,
      id: F.af.id,
      diameter: F.af.prop.diameter,
      hoverOmega: hoverOmegaOf(F.af),
    }),
    hit,
  };
}

/** What the OSD reads (ui/drone-osd.ts): its controller's state, its pack, its throttle, its height over its take-off, its speed
 *  across the ground, the time armed, its roll and pitch as posed. Null without the drone. */
function droneOsdState(this: CameraController): DroneOsdState | null {
  const R = flownRun(this);
  if (!R) return null;
  const F = R.flight;
  const A = F.fc.arming;
  const B = F.state.battery;
  const [f, l, u] = R.view.axes;
  const v = F.state.v;
  const d = 180 / Math.PI;
  const nav = F.nav;
  return {
    // (DS7: a photo drone's figures — its mode, its climb, its gimbal, its way from its take-off)
    photo: nav
      ? {
          mode: nav.mode,
          climbMs: v[2]!,
          gimbalDeg: R.gimbalDeg ?? 0,
          homeM: homeDistance(R),
          batteryPct: Math.round(100 * F.state.battery.soc),
        }
      : undefined,
    armed: A.armed,
    angle: A.angleMode,
    horizon: A.horizonMode,
    altHold: A.altHoldMode,
    altHoldArmed: R.radio.switches.altHold && !A.altHoldMode,
    airmode: F.fc.config.arming.airmode,
    crashFlip: A.crashFlip,
    reasons: A.reasons(),
    voltage: B.voltage,
    cells: F.af.battery.cells,
    usedMah: B.usedMah,
    // (the radio's: what Betaflight flies — the demonstration's too —, not the keys' level alone)
    throttle: (R.radio.throttle + 1) / 2,
    throttle3d: F.fc.feature3d,
    heightM: F.geodetic().h - R.homeH,
    groundMs: Math.hypot(v[0]!, v[1]!),
    armedS: R.armedS,
    // (nose up, right wing down: positive)
    rollDeg: Math.atan2(l[2], u[2]) * d,
    pitchDeg: Math.asin(clamp(f[2], -1, 1)) * d,
    props: F.state.propHealth,
    // (DS8: a GPS's way home — the long range's, the photo drones' —; none on a 5″ or a whoop)
    home: hasGps(F.af) ? homeWay(R) : undefined,
    // (DS10: the race flown — its lap, its clock, the best)
    race: this.droneRaceState() ?? undefined,
    lesson: this.droneLessonState() ?? undefined,
  };
}

/**
 * The FPV camera's lens while its view is shown (the « cockpit » mount, DS2e): its vertical field [°] for a picture of this
 * aspect (width / height) from the airframe's horizontal field — rectilinear, no fisheye (DS-S6, Q8) —, and its up-tilt. Null
 * outside the FPV view, or without the drone: the player's own field then.
 */
function droneLens(this: CameraController, aspect: number): { fovDeg: number; tiltDeg: number; stabilised: boolean } | null {
  const R = flownRun(this);
  if (!R || !this.s.ship || this.s.shipMount !== "cockpit") return null;
  // (DS7: a photo drone's camera — its gimbal's: its own field, the pilot's tilt, the horizon held level)
  const photo = !!R.flight.nav;
  // (DS6: the player's camera settings, taken at once)
  const fov = photo ? R.flight.af.camera.fovDeg : clampTuning("droneFov", this.s.droneFov);
  const half = Math.tan((fov * Math.PI) / 360) / Math.max(aspect, 0.1);
  return {
    fovDeg: (2 * Math.atan(half) * 180) / Math.PI,
    tiltDeg: photo ? (R.gimbalDeg ?? 0) : clampTuning("droneCamTilt", this.s.droneCamTilt),
    stabilised: photo,
  };
}

/**
 * The drone's camera view (the « cockpit » mount) on the craft's axes (x left, y up, z nose), from its lens (its model's): the FPV's
 * fixed to its frame, looking up by the camera's tilt set (DS6: taken at once — the view had been the 5″'s fixed 30°); a photo
 * drone's on its gimbal (DS7): the horizon held level, its nose's heading, the pilot's tilt.
 */
export function droneLensPose(R: DroneRun, tiltDeg: number): MountPose {
  const af = R.flight.af;
  if (R.lensOf !== af) {
    R.lensOf = af;
    R.lensEye = droneMesh(af).layout.eye as Vec3;
  }
  const e = R.lensEye!;
  const tl = (tiltDeg * Math.PI) / 180;
  if (!R.flight.nav) return { eye: e, aim: [e[0], e[1] + 10 * Math.sin(tl), e[2] + 10 * Math.cos(tl)] };
  const [f, l, u] = R.view.axes;
  const toCraft = (w: Vec3): Vec3 => [
    w[0] * l[0] + w[1] * l[1] + w[2] * l[2],
    w[0] * u[0] + w[1] * u[1] + w[2] * u[2],
    w[0] * f[0] + w[1] * f[1] + w[2] * f[2],
  ];
  // (its nose's heading on the horizontal — straight down or up, the last one's —, the gimbal's tilt off it)
  const n = Math.hypot(f[0], f[1]);
  const hx = n > 1e-6 ? f[0] / n : 0;
  const hy = n > 1e-6 ? f[1] / n : 1;
  const dir = toCraft([hx * Math.cos(tl), hy * Math.cos(tl), Math.sin(tl)]);
  return { eye: e, aim: [e[0] + 10 * dir[0], e[1] + 10 * dir[1], e[2] + 10 * dir[2]], up: toCraft([0, 0, 1]) };
}

/** The camera onto the drone at time `tt` (its craft's pose: the views about it). */
function dronePose(this: CameraController, tt: number) {
  const R = this.droneRun;
  if (!R) return;
  const F = R.flight;
  const p = F.position();
  const [fwd, , up] = F.axes();
  R.view.axes = F.localAxes();
  const home = homeOf(tt);
  const X = fromBodyFixed("earth", [p[0] / M_METRES, p[1] / M_METRES, p[2] / M_METRES], tt);
  const v = home(F.velocity());
  const Vg = groundVelocity("earth", X, tt);
  const V = [0, 1, 2].map((i) => Vg[i]! + v[i]! / C_MPS) as Vec3;
  shipPose(this, X, home(fwd), home(up), V);
  this.sync();
}

/**
 * A frame of the drone flown: the sticks to its radio, its flight stepped by the frame's time (the air's warp: ×4 at
 * most, as the aircraft), the camera set on it at the frame's end.
 */
function droneStep(this: CameraController, dt: number, pad: ReturnType<GamepadInput["poll"]>) {
  const s = this.s;
  if (!this.droneRun) {
    const why = this.droneStart();
    if (why) {
      // (not here — not on the Earth, its ground not in yet —: said once, the craft held)
      if (this.droneWhy !== why) this.onPilotMessage?.(why);
      this.droneWhy = why;
      return;
    }
    this.droneWhy = null;
  }
  const R = this.droneRun!;
  const Msec = 4.925490947e-6 * s.massSolar;
  if (s.timeSpeed * Msec > AIR_WARP) {
    s.timeSpeed = this.warpSet = AIR_WARP / Msec;
    if (!this.airWarpSaid) this.onPilotMessage?.(tf("In the air: the time warp held at ×{0}", AIR_WARP));
    this.airWarpSaid = true;
  }
  const simDt = s.animate ? timeRate(s) * dt : 0;
  const sec = simDt * Msec;
  const inp = this.pilotInput(pad);
  if (Object.values(inp).some((x) => x !== 0)) this.activity = performance.now();
  // (DS7: a photo drone's throttle is a centred stick — up climbs, let go holds its height —, its gimbal the pilot's)
  const photo = !!R.flight.nav;
  // (a finger on the touch screen's lever: sprung to its middle for a photo drone and in ALT HOLD — ui/touchflight.ts)
  const finger = this.touchInput.climb ?? 0;
  let climb = inp.throttle + finger;
  // (the throttle moved by the player's own time, not the warp's)
  if (s.animate && !photo) this.pilot.throttle = clamp(this.pilot.throttle + inp.throttle * DRONE_THROTTLE_RATE * dt, 0, 1);
  let gimbal = (this.codes.has("PageUp") ? 1 : 0) - (this.codes.has("PageDown") ? 1 : 0);
  // (a game pad — input/dronepad.ts —: its sticks added; its throttle absolute, taken while held or moved: a trigger let go gives
  // the throttle back to the keys at 0)
  const D = this.dronePadOut;
  // (an FPV radio — input/radio.ts —: its sticks and its throttle are the drone's, as Betaflight sees them; the switches its AUX
  // ranges hold are its own — the keys for them say so)
  const RR = this.radioRead?.() ?? null;
  // (21 Dec 2026, Sam: a pad's throttle « centre » flies the FPV drone as a 3D one — its stick let go no thrust, pulled down the
  // motors reversed: Betaflight's 3D, taken while disarmed — a radio's throttle, a photo drone's pilot never)
  const FC = R.flight.fc;
  const want3d = drone3dWanted(s, photo, !!RR, pad);
  if (FC.feature3d !== want3d && FC.setFeature3d(want3d)) {
    this.pilot.throttle = want3d ? 0.5 : 0;
    this.onPilotMessage?.(
      want3d ? t("3D mode: the throttle stick let go is no thrust, pulled down it reverses the motors") : t("3D mode off"),
    );
  }
  // (22 Dec 2026, Sam: symmetric 3D props — reversed they push as hard as forwards; swapped only disarmed, as on the bench: a
  // change made in flight waits for the disarm)
  const sym = !photo && s.droneProps3d;
  if (R.flight.state.symmetricProps !== sym && !FC.arming.armed) R.flight.state.symmetricProps = sym;
  if (D) {
    inp.roll = clamp(inp.roll + D.roll, -1, 1);
    // (pilotInput's pitch: + nose up; the pad's: + forward)
    inp.pitch = clamp(inp.pitch - D.pitch, -1, 1);
    inp.yaw = clamp(inp.yaw + D.yaw, -1, 1);
    if (photo) {
      climb += D.climb;
      gimbal += D.gimbal;
    } else if (FC.feature3d) {
      // (3D: the stick always the throttle — its middle the no thrust —, the keys' as a centred stick of their own added)
      this.pilot.throttle = clamp(D.throttle + 0.5 * inp.throttle, 0, 1);
    } else if (D.throttle > 0 || D.throttle !== R.padThr) this.pilot.throttle = D.throttle;
    R.padThr = D.throttle;
  }
  if (RR) {
    inp.roll = RR.roll;
    inp.pitch = -RR.pitch;
    inp.yaw = RR.yaw;
    // (a radio's throttle stick: a photo drone's climb about its middle)
    if (photo) climb = 2 * RR.throttle - 1;
    else this.pilot.throttle = RR.throttle;
    Object.assign(R.radio.switches, RR.switches);
  }
  R.radioOwns = RR ? Object.keys(RR.switches) : [];
  // (DS13: ALT HOLD flying — Sam's choice: the height by a centred stick, the pad's left one or the keys' throttle; the channel it
  // makes is the controller's input, read by Betaflight's own law. A radio's throttle stick is its own, as Betaflight's)
  if (!photo && !RR && R.radio.switches.altHold && FC.arming.altHoldMode) {
    const r = altHoldStickThrottle(clamp(inp.throttle + finger + (D?.climb ?? 0), -1, 1), FC.altHold.hover01(), FC.altHold.c.deadband, 0);
    // (the channel's rcCommand back to the stick: rc.ts maps min_check…2000 µs onto 0…1 — in 3D, the whole travel)
    const m = FC.feature3d ? -1 : (FC.config.rx.mincheck - 1500) / 500;
    this.pilot.throttle = clamp((m + r * (1 - m) + 1) / 2, 0, 1);
  }
  radioFromInput(inp, photo ? (clamp(climb, -1, 1) + 1) / 2 : this.pilot.throttle, R.radio);
  if (photo && s.animate) R.gimbalDeg = clamp((R.gimbalDeg ?? 0) + clamp(gimbal, -1, 1) * GIMBAL_DPS * dt, GIMBAL_MIN_DEG, GIMBAL_MAX_DEG);
  // (DS10: a race's demonstration flying the sticks — a stick touched gives them back)
  droneRaceFly(this, R, inp, sec);
  droneRetune(this, R);
  droneWind(this, R.flight, sec);
  droneReseat(this, R, sec);
  R.flight.advance(sec, R.radio);
  // (DS10: the race's judge fed the frame's move)
  droneRaceStep(this, R, sec);
  // (DS10b: the lesson's steps judged on the frame flown)
  droneLessonStep(this, R, sec);
  // (DS4: a prop broken or chipped by a strike, said once — the relaunch's new props reset the count)
  const H = R.flight.hits;
  const said = (R.saidProps ??= { broken: 0, chipped: 0 });
  if (H.broken < said.broken || H.chipped < said.chipped) said.broken = said.chipped = 0;
  if (H.broken > said.broken) this.onPilotMessage?.(t("A prop broke off: ⇧X sets the drone down again with new props"));
  else if (H.chipped > said.chipped) this.onPilotMessage?.(t("A prop chipped: the drone shakes and pulls"));
  said.broken = H.broken;
  said.chipped = H.chipped;
  if (R.flight.fc.arming.armed) R.armedS += sec;
  // (DS14: the OSD's height zeroed where it stands until armed — Betaflight's own altitude is from its arming point —: the ground
  // revised under a drone set down — DS12's followGround — no longer shows it at « −8.3 m » before its take-off, e2e title-drone)
  else if (R.flight.onGround) R.homeH = R.flight.geodetic().h;
  // (DS13: its trace on the tactical map, ten points a second of flight at most — a hover adds none)
  R.traceS = (R.traceS ?? TRACE_EVERY_S) + sec;
  if (R.traceS >= TRACE_EVERY_S) {
    R.traceS = 0;
    const g = R.flight.geodetic();
    addTracePoint((R.trail ??= []), { lat: (g.lat * 180) / Math.PI, lon: (g.lon * 180) / Math.PI, h: g.h - R.homeH });
  }
  // (the outside views' heading eased on the flight's time: still in a pause)
  const [fl, , ul] = R.flight.localAxes();
  easeHeading(R.view, droneHeading(fl, ul, R.flight.state.v), sec);
  const t1 = this.nowTime() + simDt;
  this.properTime += simDt;
  this.shipTime = t1;
  this.dronePose(t1);
}

/**
 * (DS5) The game's weather at the drone — the setting's or the airfields' (weather.ts): its mean wind at the drone's height over
 * the ground, Dryden's turbulence and the gusts (wind.ts) flown through at its air speed —, into its flight's air (east, north, up:
 * the flight's frame); none in fair weather's calm. Advanced by the flight's own seconds (a pause holds it). The same Weather the
 * aircraft fly in: one craft is flown at a time.
 */
function droneWind(c: CameraController, F: DroneFlight, sec: number): void {
  const s = c.s;
  c.windHome = null;
  if (!(s.wind > 0 || s.weather !== "fair")) {
    F.env.wind.fill(0);
    c.windNow = null;
    c.weatherNow = null;
    return;
  }
  const g = F.geodetic();
  const lat = (g.lat * 180) / Math.PI,
    lon = (g.lon * 180) / Math.PI;
  const days = daysOf(c.nowTime());
  const wx = (c.weatherNow = weatherHere(s, { body: "earth", lat, lon }, days, c.weatherReal, frameNow() / 1000));
  const v = F.state.v,
    w0 = F.env.wind;
  const V = Math.hypot(v[0]! - w0[0]!, v[1]! - w0[1]!, v[2]! - w0[2]!);
  const w = c.weather.step(wx.wind, Math.max(F.heightOverGround() ?? 0, 0), lat, lon, days, V, sec);
  F.env.wind.set(w);
  c.windNow = { speed: Math.hypot(w[0], w[1]), from: ((Math.atan2(-w[0], -w[1]) * 180) / Math.PI + 360) % 360 };
}

declare module "../controls" {
  interface CameraController {
    /** the last reason the drone could not be set down (said once) */
    droneWhy?: string | null;
  }
}

/** Puts these methods on the controller's prototype (controls.ts, once). */
export function installDroneFlight(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    droneStart,
    droneStep,
    droneArm,
    droneAngle,
    droneLeave,
    dronePose,
    droneViewRoll,
    droneOsdState,
    droneMapData,
    droneLens,
    droneSound,
    droneNet,
    droneSystem,
    droneSetDown,
    droneSetMode,
    droneRelaunchKey,
    dronePhotoMode,
    droneArmSay,
    flownDrone,
    droneRelaunch,
  });
}

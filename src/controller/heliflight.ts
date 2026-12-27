// The CameraController — the helicopters (docs/PLAN-NAVETTE-HELICOPTERES.md, H1–H2): their flight (heli/flight.ts — the rotor, its control
// system, the ground under the skids, in fixed steps on the WGS84 Earth) stepped each frame by the player's sticks, the camera set on it, as
// the drone's (controller/droneflight.ts). On the Earth only, over its known ground.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { cameraFrame } from "../camera";
import { timeRate } from "../clock";
import { fleet } from "../fleet";
import { AIR_WARP } from "../flightair";
import { frameNow } from "../frameclock";
import type { GamepadInput } from "../gamepad";
import { AFCS_MODES, type AfcsMode } from "../heli/afcs";
import { HeliFlight, type HeliLoss } from "../heli/flight";
import { heliPose, type HeliPose, restHeli } from "../heli/pose";
import { FENESTRON, H145_MAIN, LIMITS } from "../heli/h145";
import { type HeliVoice, heliVoice } from "../audio/heli-voice";
import { t, tf } from "../i18n";
import type { Vec3 } from "../math/vec3";
import type { MountPose } from "../mounts";
import { fromBodyFixed, groundVelocity, reliefKnown, toBodyFixed } from "../system/our-surface";
import { bodyAxes, daysOf, M_METRES, solarBody } from "../system/solar";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { C_MPS } from "../units";
import { isHeli, VESSELS } from "../vessels";
import { weatherHere } from "../weather";
import type { CameraController } from "../controls";
import type { Placement } from "../drone/flight";
import { shipPose } from "./carriers";
import { droneHeading, type DroneViewState, earthGround, easeHeading, placementAhead } from "./droneflight";
import { clamp } from "./util";

declare module "../controls" {
  interface CameraController {
    /** the helicopter flown (null: none — chosen, it is set on the ground before the camera) */
    heliRun?: HeliRun | null;
    heliStart: typeof heliStart;
    heliStep: typeof heliStep;
    heliLeave: typeof heliLeave;
    heliSet: typeof heliSet;
    heliAir: typeof heliAir;
    heliTake: typeof heliTake;
    heliMode: typeof heliMode;
    heliSystem: typeof heliSystem;
    heliNow: typeof heliNow;
    heliSound: typeof heliSound;
    heliPoseNow: typeof heliPoseNow;
    flownHeli: typeof flownHeli;
    /** the last reason it could not be set down (said once) */
    heliWhy?: string | null;
  }
}

export interface HeliRun {
  flight: HeliFlight;
  /** the chase's heading, eased, and the axes posed last */
  view: DroneViewState;
  home: Placement;
  /** the doors 0 … 1 as they are, as asked: front, sliding, rear — left, right */
  doors: number[];
  asked: number[];
  /** said: how it was lost */
  said: HeliLoss | null;
  /** the images' time against the flight's: 0 while held */
  running: number;
}
/** how far before the camera it is set down [m]: out of its own rotor's reach */
const AHEAD = 16;
/** left farther than this from the camera, it is set down anew [m] */
const KEEP = 20_000;
const LOST: Record<HeliLoss, string> = {
  ground: "Struck the ground",
  rotor: "The main rotor struck the ground",
  tail: "The tail struck the ground",
  hull: "The hull struck the ground",
};
/** a controller's lever about its middle: no climb asked */
const LEVER_DEAD = 0.16;
/** a door's travel [s] */
const DOOR_S = 1.6;
export const HELI_MODES: Record<AfcsMode, { name: string; says: string }> = {
  gtc: { name: "Hands-on hover", says: "the stick asks a speed over the ground, let go it is kept; the lever a climb" },
  att: { name: "Attitude held", says: "the stick asks a bank and a pitch; the lever is the blades' pitch" },
  sas: { name: "Damped", says: "the stick asks a turn rate; the lever is the blades' pitch" },
  off: { name: "Bare", says: "the sticks are the blades' pitch: nothing helps you" },
};

function flownHeli(this: CameraController): HeliFlight | null {
  return this.heliRun && isHeli(fleet.active) ? this.heliRun.flight : null;
}
const homeOf = (tt: number) => {
  const A = bodyAxes(solarBody("earth")!, tt);
  return (v: readonly number[]) => [0, 1, 2].map((i) => v[0]! * A[0]![i]! + v[1]! * A[1]![i]! + v[2]! * A[2]![i]!) as Vec3;
};
const viewOf = (F: HeliFlight): DroneViewState => {
  const axes = F.localAxes();
  return { h: droneHeading(axes[0], axes[2], [0, 0, 0]) ?? [0, 1], axes };
};

/** The helicopter taken: on the ground before the camera, or where it was left. What to say if it cannot be. */
function heliStart(this: CameraController): string | null {
  const nav = this.ourNav(cameraFrame(this.s));
  if (!nav || nav.ref !== "earth") return t("The helicopter flies on the Earth only");
  if (!reliefKnown("earth")) return t("The helicopter waits for the ground to load");
  const q = toBodyFixed("earth", nav.X, nav.t);
  const qm: Vec3 = [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES];
  const p = this.heliRun?.flight.position();
  if (!p || this.heliRun!.flight.lost || Math.hypot(p[0] - qm[0], p[1] - qm[1], p[2] - qm[2]) > KEEP) {
    const f = this.camAxesHome()?.[2] ?? [0, 0, 1];
    const A = bodyAxes(solarBody("earth")!, nav.t);
    const fe = [0, 1, 2].map((k) => f[0]! * A[k]![0]! + f[1]! * A[k]![1]! + f[2]! * A[k]![2]!) as Vec3;
    this.heliSet(placementAhead(qm, fe, AHEAD));
  }
  this.pilot.throttle = 0;
  this.pilot.omega = [0, 0, 0];
  this.ourLanded = null;
  this.landed = false;
  poseAt(this, nav.t);
  return null;
}

/** On the ground at a place, its rotor turning, its doors shut. */
function heliSet(this: CameraController, place: Placement) {
  const R = this.heliRun;
  if (R) R.flight.place(place);
  const flight = R?.flight ?? new HeliFlight(place, earthGround);
  this.heliRun = {
    flight,
    view: viewOf(flight),
    home: place,
    doors: [0, 0, 0, 0, 0, 0],
    asked: [0, 0, 0, 0, 0, 0],
    said: null,
    running: 0,
  };
  fleet.fuel.h145 = flight.state.fuel;
  this.airFlight.failure = null;
  this.pilot.throttle = 0;
}
/** In the air at a place [°], `h` over the ellipsoid [m], its heading [°], its speed ahead [m/s]: what to say if it cannot fly so. */
function heliAir(this: CameraController, at: { lat: number; lon: number; h: number; hdg?: number; speed?: number }): string | null {
  const D = Math.PI / 180;
  const place = { lat: at.lat * D, lon: at.lon * D, heading: (at.hdg ?? 0) * D };
  if (!this.heliRun) this.heliSet(place);
  const F = this.heliRun!.flight;
  if (!F.placeAir({ ...place, h: at.h }, at.speed ?? 0)) return t("The helicopter cannot fly so: too high, or too fast");
  this.heliRun!.view = viewOf(F);
  this.heliRun!.said = null;
  this.airFlight.failure = null;
  this.pilot.throttle = F.blades.collective;
  poseAt(this, this.nowTime());
  return null;
}

/** Placed by the game's tools (game/tools.ts placeAt) at a pose of the home frame — its place [M], its nose, its velocity [c] —: on its
 *  skids when that is on the ground, else flying there. */
function heliTake(this: CameraController, p: { X: Vec3; fwd: Vec3; vel: Vec3; landed?: unknown }) {
  const tt = this.nowTime();
  // (its ground is its own: not the generic craft's)
  this.ourLanded = null;
  this.rolling = null;
  this.landed = false;
  const q = toBodyFixed("earth", p.X, tt);
  const g = cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]);
  const A = bodyAxes(solarBody("earth")!, tt);
  const f = [0, 1, 2].map((k) => p.fwd[0] * A[k]![0]! + p.fwd[1] * A[k]![1]! + p.fwd[2] * A[k]![2]!) as Vec3;
  const sl = Math.sin(g.lat),
    cl = Math.cos(g.lat),
    so = Math.sin(g.lon),
    co = Math.cos(g.lon);
  const heading = Math.atan2(-so * f[0] + co * f[1], -sl * co * f[0] - sl * so * f[1] + cl * f[2]);
  const Vg = groundVelocity("earth", p.X, tt);
  const speed = Math.hypot(p.vel[0] - Vg[0]!, p.vel[1] - Vg[1]!, p.vel[2] - Vg[2]!) * C_MPS;
  const ground = earthGround(g.lat, g.lon);
  if (p.landed || ground === null || (g.h - ground < 3 && speed < 3)) this.heliSet({ lat: g.lat, lon: g.lon, heading });
  else {
    const D = 180 / Math.PI;
    const why = this.heliAir({ lat: g.lat * D, lon: g.lon * D, h: g.h, hdg: heading * D, speed });
    if (why) {
      this.onPilotMessage?.(why);
      this.heliSet({ lat: g.lat, lon: g.lon, heading });
    }
  }
  poseAt(this, tt);
}

/** Left for another craft: set down where it is, at rest. */
function heliLeave(this: CameraController) {
  const F = this.heliRun?.flight;
  if (!F) return;
  const g = F.geodetic();
  const [f] = F.localAxes();
  F.place({ lat: g.lat, lon: g.lon, heading: Math.atan2(f[0], f[1]) });
}

/** Its control system's way of helping: the one asked, or the next. What to say. */
function heliMode(this: CameraController, to?: AfcsMode): string {
  const F = this.flownHeli();
  if (!F) return t("No helicopter flown");
  const A = F.afcs;
  const next = to ?? AFCS_MODES[(AFCS_MODES.indexOf(A.mode) + AFCS_MODES.length - 1) % AFCS_MODES.length]!;
  if (next !== A.mode) {
    // (no jump: the lever where the blades are, the attitude it has the one it holds)
    const S = F.sensed();
    this.pilot.throttle = F.blades.collective;
    Object.assign(A, {
      mode: next,
      lever: F.blades.collective,
      trimPitch: S.pitch,
      ahead: S.ahead,
      right: S.right,
      place: null,
      height: null,
    });
    Object.assign(A, { iPitch: S.pitch, iBank: S.bank });
  }
  return `${t(HELI_MODES[next].name)} — ${t(HELI_MODES[next].says)}`;
}

export type HeliAction = "mode" | "doors" | "engine1" | "engine2" | "relaunch";
/** Its switches, from the keys, the wheel, `__bh` and TARS: what to say. */
function heliSystem(this: CameraController, what: HeliAction): string {
  const R = this.heliRun;
  const F = this.flownHeli();
  if (!R || !F) return t("No helicopter flown");
  if (what === "mode") return this.heliMode();
  if (what === "relaunch") {
    F.state.fuel = Math.max(F.state.fuel, VESSELS.h145.fuelKg ?? 0);
    this.heliSet(R.home);
    // (at once: with the time held no frame would bring the view back to it)
    poseAt(this, this.nowTime());
    return t("The helicopter set down again where it took off");
  }
  if (what === "doors") {
    const open = R.asked[2]! > 0.5;
    // (sliding doors: open in flight up to 60 kt, as the hoist flies)
    if (!open && Math.hypot(F.state.v[0]!, F.state.v[1]!) > 31) return t("The sliding doors: under 110 km/h only");
    R.asked[2] = R.asked[3] = open ? 0 : 1;
    return open ? t("Sliding doors closing") : t("Sliding doors opening");
  }
  const k = what === "engine1" ? 0 : 1;
  F.state.engines[k] = !F.state.engines[k];
  return tf(F.state.engines[k] ? "Engine {0} running" : "Engine {0} shut down", k + 1);
}

/** The camera onto it at time `tt`: its ship frame's origin, on its axes. */
function poseAt(c: CameraController, tt: number) {
  const R = c.heliRun;
  if (!R) return;
  const F = R.flight;
  const [f, l, u] = F.axes();
  const com = VESSELS.h145.com;
  const p = F.position();
  // (its place is its centre of gravity's: the origin under it)
  const o = [0, 1, 2].map((k) => (p[k]! - l[k]! * com[0] - u[k]! * com[1] - f[k]! * com[2]) / M_METRES) as Vec3;
  R.view.axes = F.localAxes();
  const home = homeOf(tt);
  const X = fromBodyFixed("earth", o, tt);
  const v = home(F.velocity());
  const Vg = groundVelocity("earth", X, tt);
  shipPose(c, X, home(f), home(u), [0, 1, 2].map((i) => Vg[i]! + v[i]! / C_MPS) as Vec3);
  c.sync();
}

/** A frame of it flown. */
function heliStep(this: CameraController, dt: number, pad: ReturnType<GamepadInput["poll"]>) {
  const s = this.s;
  if (!this.heliRun) {
    const why = this.heliStart();
    if (why) {
      if (this.heliWhy !== why) this.onPilotMessage?.(why);
      this.heliWhy = why;
      return;
    }
    this.heliWhy = null;
  }
  const R = this.heliRun!;
  const F = R.flight;
  const Msec = 4.925490947e-6 * s.massSolar;
  if (s.timeSpeed * Msec > AIR_WARP) {
    s.timeSpeed = this.warpSet = AIR_WARP / Msec;
    if (!this.airWarpSaid) this.onPilotMessage?.(tf("In the air: the time warp held at ×{0}", AIR_WARP));
    this.airWarpSaid = true;
  }
  const simDt = s.animate ? timeRate(s) * dt : 0;
  const sec = simDt * Msec;
  R.running = dt > 0 ? sec / dt : 0;
  const inp = this.pilotInput(pad);
  if (Object.values(inp).some((x) => x !== 0)) this.activity = performance.now();
  const gtc = F.afcs.mode === "gtc";
  // (the lever: the keys move it — with the hands-on hover they ask a climb, let go the height is held)
  if (s.animate) this.pilot.throttle = gtc ? F.blades.collective : clamp(this.pilot.throttle + inp.throttle * 0.45 * dt, 0, 1);
  windOf(this, F, sec);
  // (a controller's own lever — a HOTAS's —: with the hands-on hover its middle holds the height, over it climbs, under it comes down)
  const own = gtc && this.leverWas !== null ? this.leverWas * 2 - 1 : 0;
  const lever = Math.abs(own) > LEVER_DEAD ? (own - Math.sign(own) * LEVER_DEAD) / (1 - LEVER_DEAD) : 0;
  F.advance(sec, {
    ...{ roll: clamp(inp.roll, -1, 1), pitch: clamp(inp.pitch, -1, 1), yaw: clamp(inp.yaw, -1, 1) },
    ...{ lever: this.pilot.throttle, climb: gtc ? clamp(inp.throttle + lever, -1, 1) : 0 },
  });
  fleet.fuel.h145 = F.state.fuel;
  R.doors = R.doors.map((d, k) => d + clamp(R.asked[k]! - d, -sec / DOOR_S, sec / DOOR_S));
  if (F.lost && R.said !== F.lost) {
    R.said = F.lost;
    const why = t(LOST[F.lost]);
    if (this.damageOn) {
      this.airFlight.failure = why;
      this.onCraftLost?.(why);
    } else {
      // (no damage: set upright where it is)
      this.onPilotMessage?.(why);
      const g = F.geodetic();
      const [f] = F.localAxes();
      F.place({ lat: g.lat, lon: g.lon, heading: Math.atan2(f[0], f[1]) });
      R.said = null;
    }
  }
  const [fl, , ul] = F.localAxes();
  easeHeading(R.view, droneHeading(fl, ul, [0, 0, 0]), sec);
  const t1 = this.nowTime() + simDt;
  this.properTime += simDt;
  this.shipTime = t1;
  poseAt(this, t1);
}

/** The game's weather at it (as the drone's): the mean wind at its height, the turbulence, the gusts, into its air. */
function windOf(c: CameraController, F: HeliFlight, sec: number) {
  const s = c.s;
  c.windHome = null;
  if (!(s.wind > 0 || s.weather !== "fair")) {
    F.wind.fill(0);
    c.windNow = null;
    c.weatherNow = null;
    return;
  }
  const D = 180 / Math.PI;
  const g = F.geodetic();
  const days = daysOf(c.nowTime());
  const wx = (c.weatherNow = weatherHere(s, { body: "earth", lat: g.lat * D, lon: g.lon * D }, days, c.weatherReal, frameNow() / 1000));
  const v = F.state.v;
  const V = Math.hypot(v[0]! - F.wind[0]!, v[1]! - F.wind[1]!, v[2]! - F.wind[2]!);
  const w = c.weather.step(wx.wind, Math.max(F.overGround() ?? 0, 0), g.lat * D, g.lon * D, days, V, sec);
  F.wind.set(w);
  c.windNow = { speed: Math.hypot(w[0], w[1]), from: (Math.atan2(-w[0], -w[1]) * D + 360) % 360 };
}

/** Its chase, on the world's horizon: behind its nose's heading, eased. */
export function heliChase(R: HeliRun, k: number): MountPose {
  const [f, l, u] = R.view.axes;
  const on = (w: Vec3): Vec3 => [
    w[0] * l[0] + w[1] * l[1] + w[2] * l[2],
    w[0] * u[0] + w[1] * u[1] + w[2] * u[2],
    w[0] * f[0] + w[1] * f[1] + w[2] * f[2],
  ];
  const [x, y] = R.view.h;
  const mast = on([0, 0, 1.6]);
  const at = (back: number, up: number): Vec3 => {
    const q = on([-x * back, -y * back, up]);
    return [q[0] + mast[0], q[1] + mast[1], q[2] + mast[2]];
  };
  return { eye: at(19 * k, 4.2 * k), aim: at(-9, 0.4), up: on([0, 0, 1]) };
}

/** What draws it now (heli/pose.ts). */
function heliPoseNow(this: CameraController): HeliPose {
  const R = this.heliRun;
  if (!R) return restHeli();
  const F = R.flight,
    s = F.state,
    X = s.heli.rotor;
  const share = X.omega / H145_MAIN.omega;
  return heliPose(
    {
      ...{ turn: s.turn, fan: s.fan, omega: X.omega, fanOmega: share * FENESTRON.omega, b0: X.b0, bx: X.bx, by: X.by, ...F.pitch() },
      ...{ pedal: -F.blades.pedal, doors: R.doors, landing: this.s.landingLights ? 1 : 0 },
    },
    Math.min(R.running, 1),
  );
}

/** Its sound this frame (audio/heli-voice.ts); null: none flown. */
function heliSound(this: CameraController): HeliVoice | null {
  const F = this.flownHeli();
  const o = F?.out;
  if (!F || !o || F.lost) return null;
  const S = F.sensed();
  return heliVoice({
    ...{ omega: F.state.heli.rotor.omega, blades: H145_MAIN.blades, fanOmega: o.nr * FENESTRON.omega, fanBlades: FENESTRON.blades },
    ...{ load: o.thrust / (F.mass * 9.81), pedal: F.blades.pedal, air: Math.hypot(S.air, S.slip), climb: S.climb, ring: o.ring },
    power: F.state.engines.map((on, k) => (on ? o.torque[k]! / LIMITS.takeoff : null)),
  });
}

/** What it says of itself (`__bh.heli`, TARS, the tests). */
function heliNow(this: CameraController) {
  const F = this.flownHeli();
  if (!F) return null;
  const S = F.sensed(),
    o = F.out,
    D = 180 / Math.PI;
  const g = F.geodetic();
  return {
    ...{ lat: g.lat * D, lon: g.lon * D, h: g.h, agl: (F.overGround() ?? Number.NaN) - 1.33 },
    ...{ heading: (S.heading * D + 360) % 360, pitch: S.pitch * D, bank: S.bank * D },
    ...{ ahead: S.ahead, right: S.right, climb: S.climb, air: S.air },
    ...{ mode: F.afcs.mode, holds: { place: !!F.afcs.place, height: F.afcs.height !== null, heading: F.afcs.heading !== null } },
    ...{ radar: S.radar, over: S.torque },
    ...{ blades: { ...F.blades }, nr: o?.nr ?? 1, torque: o ? [...o.torque] : [0, 0], ring: o?.ring ?? 0, stall: o?.stall ?? 0 },
    ...{ engines: [...F.state.engines], fuel: F.state.fuel, mass: F.mass, onGround: F.onGround, lost: F.lost, touch: F.touch },
    doors: [...(this.heliRun?.doors ?? [])],
  };
}

/** Puts these methods on the controller's prototype (controls.ts, once). */
export function installHeliFlight(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    ...{ heliStart, heliStep, heliLeave, heliSet, heliAir, heliTake, heliMode, heliSystem, heliNow, heliSound, heliPoseNow, flownHeli },
  });
}

// The CameraController — the piloted drone (PLAN-DRONE-SIM-AAA DS2b): its flight (drone/flight.ts: Betaflight's
// controller, the quad's physics in fixed steps, on the WGS84 Earth) stepped each frame by the player's sticks, the
// camera set on it — the craft is the camera's pose, its mounts the views, as every craft's. A craft of the Earth's
// raster (DS-S14), never the walker's traced ground.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { timeRate } from "../clock";
import type { GamepadInput } from "../gamepad";
import { AIR_WARP } from "../flightair";
import { t, tf } from "../i18n";
import type { Vec3 } from "../math/vec3";
import type { PilotInput } from "../pilot";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { bodyFixedOf, fromBodyFixed, groundRelief, groundVelocity, reliefKnown, toBodyFixed } from "../system/our-surface";
import { bodyAxes, M_METRES, solarBody } from "../system/solar";
import { C_MPS } from "../units";
import { FPV5_FREESTYLE } from "../drone/presets";
import { idleRadio, type Radio } from "../drone/fc/controller";
import { DroneFlight, type GroundProbe, type Placement } from "../drone/flight";
import { cameraFrame } from "../camera";
import { shipPose } from "./carriers";
import { clamp } from "./util";
import type { CameraController } from "../controls";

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

/** The drone flown: its flight and its radio (the switches the player set). */
export interface DroneRun {
  flight: DroneFlight;
  radio: Radio;
}

/** The throttle's travel per second at full key or trigger [0–1 per s]: from idle to full in 1.25 s. */
export const DRONE_THROTTLE_RATE = 0.8;
/** How far ahead of the camera the drone is set down [m]. */
export const DRONE_AHEAD_M = 3;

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

/** The drone set on the ground before the camera (the Earth only, its relief read); what to say if not. */
function droneStart(this: CameraController, at?: Placement): string | null {
  const s = this.s;
  const nav = this.ourNav(cameraFrame(s));
  if (!nav || nav.ref !== "earth") return t("The drone flies on the Earth only");
  if (!reliefKnown("earth")) return t("The drone waits for the ground to load");
  let place = at;
  if (!place) {
    const q = toBodyFixed("earth", nav.X, nav.t);
    const qm: Vec3 = [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES];
    const ax = this.camAxesHome();
    const A = bodyAxes(solarBody("earth")!, nav.t);
    const f = ax?.[2] ?? [0, 0, 1];
    const fe: Vec3 = [0, 1, 2].map((k) => f[0] * A[k]![0]! + f[1] * A[k]![1]! + f[2] * A[k]![2]!) as Vec3;
    place = placementAhead(qm, fe);
  }
  const prev = this.droneRun;
  if (prev) prev.flight.place(place);
  else {
    const radio = idleRadio();
    // (Angle by default: the drone levels itself — the player's own choice after, DS2e)
    radio.switches.angle = true;
    this.droneRun = { flight: new DroneFlight(FPV5_FREESTYLE, earthGround, place), radio };
  }
  this.pilot.throttle = 0;
  this.pilot.omega = [0, 0, 0];
  this.ourLanded = null;
  this.rolling = null;
  this.landed = false;
  this.local = null;
  this.dronePose(nav.t);
  return null;
}

/** The drone left (another craft flown): its flight dropped — chosen again, it is set down anew (DS2e: where it was). */
function droneLeave(this: CameraController) {
  this.droneRun = null;
}

/** The arm switch (Betaflight's BOXARM): set, or flipped; the controller's own rules then arm it or say why not. */
function droneArm(this: CameraController, on?: boolean): boolean {
  const R = this.droneRun;
  if (!R) return false;
  R.radio.switches.arm = on ?? !R.radio.switches.arm;
  return R.radio.switches.arm;
}

/** The Angle switch (BOXANGLE: the drone levels itself), set or flipped; off: Acro. */
function droneAngle(this: CameraController, on?: boolean): boolean {
  const R = this.droneRun;
  if (!R) return false;
  R.radio.switches.angle = on ?? !R.radio.switches.angle;
  return R.radio.switches.angle;
}

declare module "../controls" {
  interface CameraController {
    dronePose: typeof dronePose;
  }
}

/** The camera onto the drone at time `tt` (its craft's pose: the views about it). */
function dronePose(this: CameraController, tt: number) {
  const R = this.droneRun;
  if (!R) return;
  const F = R.flight;
  const p = F.position();
  const [fwd, , up] = F.axes();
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
  // (the throttle moved by the player's own time, not the warp's)
  if (s.animate) this.pilot.throttle = clamp(this.pilot.throttle + inp.throttle * DRONE_THROTTLE_RATE * dt, 0, 1);
  radioFromInput(inp, this.pilot.throttle, R.radio);
  R.flight.advance(sec, R.radio);
  const t1 = this.nowTime() + simDt;
  this.properTime += simDt;
  this.shipTime = t1;
  this.dronePose(t1);
}

declare module "../controls" {
  interface CameraController {
    /** the last reason the drone could not be set down (said once) */
    droneWhy?: string | null;
  }
}

/** Puts these methods on the controller's prototype (controls.ts, once). */
export function installDroneFlight(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { droneStart, droneStep, droneArm, droneAngle, droneLeave, dronePose });
}

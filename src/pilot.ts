// Flight computer of the Ranger: attitude control (reaction wheels / RCS with inertia), stability
// assist, attitude holds, and autopilots that fly like a real one — they point the main engine
// along the required burn and throttle it once aligned, the RCS doing the fine corrections.
//
// Frames: "local" = the components the camera's vectors are given in (the ZAMO frame (r̂, θ̂, φ̂) near
// the hole, rep vectors in the wormhole's throat). "C" = the camera's own axes (x right, y up,
// z forward). The ship's axes in C are the columns of S (mounts.ts: shipToCamera): x to the ship's
// left, y up, z the nose. Rotations are applied to the camera, which carries the ship.
//
// Translation is physical: a proper acceleration (c²/M) on the Kerr geodesic (geodesic.ts), in the
// scene's time. Attitude runs in the pilot's (wall-clock) seconds.

import { AirbusLaw, type AirbusCtx, type AirbusOut } from "./a320/fbw";
import { TUNING } from "./game/tuning";
import { t } from "./i18n";
import type { M3, V3 } from "./mounts";
import { add, cross, dot, len, scale } from "./math/vec3";

export type Hold =
  | "none"
  | "prograde"
  | "retrograde"
  | "radialOut"
  | "radialIn"
  | "normal"
  | "antinormal"
  | "target"
  | "antiTarget"
  | "maneuver";
export type Auto =
  | "none"
  | "hover"
  | "circularize"
  | "approach"
  | "orbit"
  | "node"
  | "transfer"
  | "land"
  | "takeoff"
  | "dock"
  | "entry"
  | "burns"
  | "keep";
/** How the craft is flown in the air: as a rocket (rates, as in space), as a plane (the control
 *  surfaces, the flight path held), as a sci-fi craft (the flight computer flies a commanded velocity). */
export type FlightMode = "rocket" | "plane" | "sf";
export const FLIGHT_MODE_NAMES: Record<FlightMode, string> = { rocket: t("Rocket"), plane: t("Plane"), sf: t("Flight computer") };

export const HOLD_NAMES: Record<Hold, string> = {
  none: t("Manual"),
  prograde: t("Prograde"),
  retrograde: t("Retrograde"),
  radialOut: t("Radial out"),
  radialIn: t("Radial in"),
  normal: t("Normal"),
  antinormal: t("Anti-normal"),
  target: t("Target"),
  antiTarget: t("Anti-target"),
  maneuver: t("Manoeuvre"),
};
export const AUTO_NAMES: Record<Auto, string> = {
  none: t("Off"),
  hover: t("Hold position"),
  circularize: t("Circularize"),
  approach: t("Approach target"),
  orbit: t("Orbit target"),
  node: t("Execute node"),
  transfer: t("Low-thrust transfer"),
  land: t("Landing"),
  takeoff: t("Take-off to orbit"),
  dock: t("Docking"),
  entry: t("Entry & landing"),
  burns: t("Flight computer burns"),
  keep: t("Station keeping"),
};

/** Pilot's commands, −1 … 1 (rotation: positive = nose up, nose right, roll right). */
export interface PilotInput {
  pitch: number;
  yaw: number;
  roll: number;
  /** RCS translation along the ship's right, up, forward. */
  tx: number;
  ty: number;
  tz: number;
  /** throttle change rate (−1 … 1 per second of full scale) */
  throttle: number;
}

export interface FlightContext {
  dt: number; // wall-clock seconds
  /** a spacecraft's level of assistance over the SAS (controller/spaceassist.ts): direct — the stick an angular
   *  acceleration, nothing damps —, damped — the SAS always on —, its rates scaled; absent: the pilot's SAS */
  rate?: { law: "direct" | "damped"; scale: number } | null;
  /** a turn held about the ship's long axis (the Endurance's ring, controller/ring.ts) [rad/s, + rolling left], the
   *  SAS's zero in its place for the roll */
  spinHold?: number | null;
  /** and how fast its thrusters change that turn [rad/s²] */
  spinAcc?: number;
  /** the camera's axes and velocity (local components); velocity = 3-velocity β */
  right: V3;
  up: V3;
  fwd: V3;
  beta: V3;
  /** ship → camera rows */
  S: M3;
  /** max main-engine proper acceleration [c²/M] */
  thrust: number;
  /** proper time per wall second at this warp (for the autopilots' response) */
  tauRate: number;
  /** unit vector away from the hole (local), or null */
  radialOut: V3 | null;
  /** our universe: the velocity of the body the orbital directions refer to (local), if not at rest */
  refVel?: V3;
  /** direction of the target (local), or null */
  target: V3 | null;
  /** the next manoeuvre node's burn direction (local), or null */
  maneuver?: V3 | null;
  /** autopilot: required velocity (local 3-velocity) and feed-forward proper acceleration (local) */
  want?: Want | null;
  /** in the air: the flight law, the flow's angles (α, β [rad]), the control surfaces' authority added
   *  to the thrusters' [rad/s², the pilot's axes], the flight path's own turn (the pilot's axes and
   *  signs [rad/s]), on the wheels, the stall angle, the dynamic pressure [Pa] */
  air?: {
    mode: FlightMode;
    alpha: number;
    beta: number;
    auth: V3;
    path: V3;
    ground: boolean;
    stall: number;
    q: number;
    gamma: number;
    bank: number;
    mach: number;
    /** the jet's autopilot (game/jet.ts): the flight path angle and the bank to hold, the stick let go
     *  (null: the plane law's own — those it had when let go) */
    gammaCmd?: number | null;
    bankCmd?: number | null;
    /** the speed through the air [m/s], and the craft's flight control system (vessels.ts fbw: its rates, its
     *  load factor's and angle of attack's limits) — none: the plane law's defaults */
    speed?: number;
    fbw?: { rates: V3; gMax: number; gMin: number; alphaMax: number };
    /** the flight control law: the computer's (rates, holds, limits), or "direct" — the stick on the surfaces */
    law?: "normal" | "direct";
    /** the normal load factor now [g]: the air's force up the craft's top over its weight */
    nz?: number;
    /** an Airbus's laws (the A320's — src/a320/fbw.ts —: its pitch attitude, configuration, speed, height, law) */
    airbus?: AirbusCtx;
  } | null;
  /** the sci-fi flight computer: the velocity it flies (local 3-velocity), the feed-forward against
   *  gravity and the air (local, proper acceleration), the attitude it holds (local), and the part of
   *  the hold given free (antigravity: no engine, no propellant) */
  sf?: { beta: V3; ff: V3; nose: V3; up: V3; free: V3 } | null;
  /** the entry autopilot: the attitude it holds (local: the nose, the ship's top) and the throttle it
   *  asks once the nose is on (the deorbit's burn); `burn`: the nose's way is a burn's — the thrust goes there —; `rate`: that
   *  attitude's own turn, flown ahead (the ship's axes, the pilot's signs [rad/s]) */
  att?: { nose: V3; up: V3; throttle?: number; burn?: boolean; rate?: V3 } | null;
  /** executing a manoeuvre node: the burn's direction (local) and the throttle wanted once aligned;
   *  far: the burn is still far off (an attitude hold may point the nose meanwhile) */
  burn?: { dir: V3; throttle: number; far?: boolean } | null;
  /** docking: the attitude to hold (local) — the nose and the ship's top; the thrusters alone
   *  translate (the main engine, along the nose, would push it off the port's axis) */
  dock?: { nose: V3; up: V3; rate?: V3 } | null;
  /** at a warp where the burn turns (with the orbit) faster than the ship can: the nose is held on it
   *  kinematically (attitude on rails), not flown */
  snap?: boolean;
  /** the engine gimballed onto the burn: its thrust along the commanded direction (a node's burn
   *  in our universe — a nose lagging a mrad behind a turning prograde is 3 m/s off a TLI) */
  gimbal?: boolean;
  /** the main engine's answer this frame: the share of the way from its thrust to the throttle's
   *  (1 − e^(−dt/τ) over the frame's flight time; 1 or none: at once) */
  spoolK?: number;
  /** the engines' thrust now as a share of `thrust` (the A320's FADEC — src/a320/fcs.ts —: its own spooling;
   *  reversed < 0) — none: the throttle's, lagged by spoolK */
  engineNow?: number;
  /** its push is off its nose and a burn is flown on the push, thrusters or not: the Shuttle's main engines, 14° under it */
  canted?: boolean;
  /** the thrust's direction on the ship's axes (x left, y up, z the nose; unit) — none: along the nose (the
   *  F-35B's swivelling nozzle and lift fan: controller/stovl.ts) */
  thrustDir?: V3;
  /** the F-35B's hover law: the attitude it holds (local: the nose, the top) and the throttle it sets — the
   *  stick's and the throttle keys' input its own */
  vtol?: { nose: V3; up: V3; throttle: number };
  /** the RCS translation's share (0: none — an aircraft's turbofan has no thrusters to slide it) */
  rcs?: number;
  /** a craft with real thrusters (the Shuttle's 44 — controller/shuttleprop.ts): the most each way along its axes (x left, y up,
   *  z nose) [c²/M], in the place of a share of the main engine's; its engines' thrust off its nose (`thrustDir`): a burn points the
   *  thrust, not the nose; `hold`: the rates its stabiliser holds, the stick let go (pitch, yaw, roll left [rad/s]) (`turn`: the angular acceleration they give about each axis, beside the surfaces' [rad/s²]; `band`: the error in rate they leave
   *  alone — past it they fire until it is gone, as the real autopilot's phase plane [rad/s]; `slack`: the yaw left so far off [rad]) */
  jets?: { pos: V3; neg: V3; hold: V3; turn: V3; band: number; slack?: number } | null;
  /** the battery flat (game/systems.ts): the reaction wheels and the thrusters dead */
  wheelsOff?: boolean;
  /** an attitude reference drifting (an IMU failing): the rates the holds and the SAS fly without knowing [rad/s] */
  drift?: V3 | null;
  /**
   * the rigid body (phase 2): its inertia tensor on the ship's axes [kg m²] and the most torque its
   * wheels and thrusters give about each [kg m² rad/s²] — the angular accelerations τ/I, and Euler's
   * gyroscopic coupling ω × Iω; none: every axis turns at the tuning's rate (the old point model)
   */
  inertia?: M3;
  torque?: V3;
  /** on its own gear: the stabiliser lets the springs set its pitch and roll (the nose lowered onto
   *  its wheel after the touchdown — the derotation —, the craft level on the ground) */
  onGear?: boolean;
  /** on the ground on its own gear (rolling, or at rest on it): the local up (the frame of `fwd`, `up`, `right`)
   *  — an autopilot raises the nose no more than its tail clears the ground by (PLAN-COCKPIT K4a: the
   *  Ranger's real gear, 1.8 m; a take-off pitched up to the vertical where it stood tipped it over) */
  groundUp?: V3;
  /** the take-off's run and first climb (the Ranger in the air): the local up — the wings held level about
   *  it (left free, it rolled to 90° at the rotation and climbed on its side) */
  levelUp?: V3;
}

/** The nose's highest pitch over the ground an autopilot asks on the gear [rad]: the Ranger's tail, 5.3 m
 *  behind and 1.8 m up, clears it with a margin. */
export const GEAR_PITCH_MAX = (12 * Math.PI) / 180;

/**
 * An autopilot's command: the velocity it wants (local 3-velocity), the proper acceleration fed forward
 * (local), and — some — the attitude it holds (local: the nose, the ship's top): vectored, the thrust in any
 * direction as the sci-fi computer's (a landing's last part, the craft level on its gear: its main engine
 * aft cannot hold its weight); not, only where the nose waits while the burn is small (a coast's attitude).
 */
export interface Want {
  beta: V3;
  ff: V3;
  pos?: V3;
  att?: { nose: V3; up: V3; vectored: boolean } | null;
}

export interface FlightOutput {
  /** rotation to apply to the camera this frame: rotation vector in C [rad] */
  rot: V3;
  /** proper acceleration of the ship (local components) [c²/M] */
  acc: V3;
  /** the autopilot's burn direction (local), for the displays */
  burn: V3 | null;
}

// (turning rate, angular acceleration, RCS authority: game/tuning.ts, from the settings)

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** The fighter's law's incidence at the lift's peak [rad], and the stick's share past which it asks more. */
export const LAW_ALPHA_PEAK = 35 * (Math.PI / 180);
export const LAW_ALPHA_STICK = 0.5;
/** The incidence a fighter's law bounds the stick to [rad]: the lift's peak to half the stick, its limit at full aft;
 *  pushed, −10° to −20°. */
export function lawAlpha(stick: number, alphaMax: number): number {
  const over = Math.max(0, (Math.abs(stick) - LAW_ALPHA_STICK) / (1 - LAW_ALPHA_STICK));
  return stick > 0 ? LAW_ALPHA_PEAK + (alphaMax - LAW_ALPHA_PEAK) * over : -(10 + 10 * over) * (Math.PI / 180);
}
/** The stick that asks the incidence α [rad] of a fighter's law (past the lift's peak). */
export function stickForAlpha(alpha: number, alphaMax: number): number {
  return LAW_ALPHA_STICK + (1 - LAW_ALPHA_STICK) * clamp((alpha - LAW_ALPHA_PEAK) / (alphaMax - LAW_ALPHA_PEAK), 0, 1);
}

/** Hermite's smooth step from a to b. */
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 4-velocity (spatial part, γβ) ↔ 3-velocity. */
export const toU = (b: V3): V3 => scale(b, 1 / Math.sqrt(Math.max(1 - dot(b, b), 1e-9)));
export const toBeta = (u: V3): V3 => scale(u, 1 / Math.sqrt(1 + dot(u, u)));

/** Inverse of a symmetric 3 × 3 matrix (an inertia tensor). */
export function inv3(m: M3): M3 {
  const [a, b, c] = m[0],
    [, e, f] = m[1],
    [, , i] = m[2];
  const d = m[1][0],
    g = m[2][0],
    h = m[2][1];
  const A = e * i - f * h,
    B = -(d * i - f * g),
    C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const k = 1 / det;
  return [
    [A * k, -(b * i - c * h) * k, (b * f - c * e) * k],
    [B * k, (a * i - c * g) * k, -(a * f - c * d) * k],
    [C * k, -(a * h - b * g) * k, (a * e - b * d) * k],
  ];
}

const mulM = (m: M3, v: V3): V3 => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];

/**
 * The torque-free part of Euler's equations over dt (the ship's rates on its axes): ω̇ = I⁻¹(ω × Iω) in
 * these components (the axes left-handed where the rotation is applied: the sign so that the angular
 * momentum stays put), sub-stepped with the midpoint rule — a fast spin's coupling stays stable.
 */
export function gyroscopic(w: V3, I: M3, dt: number): V3 {
  const Ii = inv3(I);
  const f = (x: V3): V3 => mulM(Ii, cross(x, mulM(I, x)));
  const n = Math.min(64, Math.max(1, Math.ceil(len(w) * dt * 8)));
  const h = dt / n;
  let x = w;
  for (let k = 0; k < n; k++) {
    const mid = add(x, scale(f(x), h / 2));
    x = add(x, scale(f(mid), h));
  }
  return x;
}

/**
 * An assisted autopilot's cue (the camera frame C): where it would point the nose and the ship's top,
 * the throttle it would set (0…1), the thrusters' push as a share of their authority (null: none), and
 * how far the nose is from its point (the cosine).
 */
export interface Director {
  nose: V3 | null;
  up: V3 | null;
  throttle: number;
  rcs: V3 | null;
  align: number;
}

/**
 * The plane law's angle-of-attack protection [rad]: the wing's stall less a margin — subsonic and
 * transonic; from Mach 1.5 to 2.5 opened to 45°, none of a wing's stall in a hypersonic flow (an entry is
 * flown at 40°, the Shuttle's: assisted, the director's cue asked it and the stick could not pass 21°).
 */
export function alphaLimit(stall: number, mach: number): number {
  const lo = stall - 0.035;
  const k = clamp((mach - 1.5) / 1, 0, 1);
  return lo + (Math.max(0.785, lo) - lo) * k;
}

export class FlightComputer {
  /** body rates about the ship's x (left), y (up), z (nose) axes [rad/s] */
  omega: V3 = [0, 0, 0];
  throttle = 0;
  sas = true;
  /** while the nose is pointed (holds, autopilots, burns): roll the wings into the orbital plane */
  rollAlign = true;
  hold: Hold = "none";
  auto: Auto = "none";
  /** last proper acceleration [c²/M] and where the attitude controller points */
  accel = 0;
  /** the main engine's thrust now, as a share of its maximum (the throttle's, lagging: engine.ts spool) */
  engineNow = 0;
  burn: V3 | null = null;
  /** the position an autopilot holds (local frame of the moment it engaged), if any */
  anchor: V3 | null = null;
  /** precision controls (fine rotation and throttle, as KSP's Caps Lock) */
  precision = false;
  /**
   * Assisted: an autopilot engaged works out what it would do — where the nose should point, its top,
   * the throttle, the thrusters' push — but the pilot flies: its commands are the director's cue (the
   * HUD's), not the ship's. Off: the autopilots fly.
   */
  assist = false;
  /** the assisted autopilot's cue this step (camera frame C), null when none: see Director */
  director: Director | null = null;
  /** the plane law's held flight path angle [rad] (set when the stick is let go), null: to be taken;
   *  the last one seen (its rate) */
  gammaHold: number | null = null;
  private gammaPrev: number | null = null;
  /** hypersonic, the plane law holds the angle of attack instead (an entry's): the one held [rad] */
  alphaHold: number | null = null;
  /** the plane law's held bank [rad] (wings level under 6°), null: to be taken */
  bankHold: number | null = null;
  /** the direct law's pitch trim [rad/s²]: the elevator's set that holds the pitch with the stick let go */
  pitchTrim = 0;
  /** the load law's integral [g s]: the load the speed's bleed takes away, made up */
  nInt = 0;
  /** an Airbus's laws (src/a320/fbw.ts) and what they asked last (their protections) */
  airbus = new AirbusLaw();
  airbusOut: AirbusOut | null = null;
  /** what fired last step (the sound follows it): the main engine's throttle as applied, the RCS
   *  (fraction of its authority, the push sideways in the ship's frame: + to its right), the
   *  attitude effort (angular acceleration / the most the wheels give, 0…1) */
  fired = {
    throttle: 0,
    rcs: 0,
    rcsSide: 0,
    turn: 0,
    yaw: 0,
    at: 0,
    force: [0, 0, 0] as V3,
    torque: [0, 0, 0] as V3,
    /** each jet's own level (vessels.ts jets' order) when the craft reckons them (the Shuttle), null: from the push and the turn asked */
    levels: null as Float32Array | null,
    /** the turning its real thrusters did, a share of the most they give about each axis (the Shuttle's) */
    turns: [0, 0, 0] as V3,
  };
  /** its real thrusters firing about each axis (their band left, not yet stopped) */
  private jetOn = [false, false, false];

  /**
   * A new flight: nothing of the last one's motion or laws carried — the ship's body rates, the engine's
   * spool, the burn, the anchor, the plane law's held path, attack and bank (a second glide began turning
   * as the first had ended: 3 m apart after 30 s). Its settings (SAS, the roll's alignment, precision,
   * the throttle, the hold and the autopilot the new flight sets) stay.
   */
  newFlight() {
    this.omega = [0, 0, 0];
    this.accel = 0;
    this.engineNow = 0;
    this.burn = null;
    this.anchor = null;
    this.gammaHold = null;
    this.gammaPrev = null;
    this.alphaHold = null;
    this.bankHold = null;
    this.pitchTrim = 0;
    this.nInt = 0;
    this.airbus.reset();
    this.airbusOut = null;
    this.fired = {
      throttle: 0,
      rcs: 0,
      rcsSide: 0,
      turn: 0,
      yaw: 0,
      at: 0,
      force: [0, 0, 0],
      torque: [0, 0, 0],
      levels: null,
      turns: [0, 0, 0],
    };
    this.jetOn = [false, false, false];
  }

  /** (assisted, a hold is the pilot's way to follow the cue: the autopilot kept, and kept by it) */
  setHold(h: Hold) {
    this.hold = this.hold === h ? "none" : h;
    if (this.hold !== "none" && !this.assist) this.auto = "none";
  }
  setAuto(a: Auto) {
    this.auto = this.auto === a ? "none" : a;
    this.anchor = null;
    if (this.auto === "none") this.throttle = 0;
    else if (!this.assist) this.hold = "none";
  }

  /** the way its burns push, on the ship's axes: its nose's, or its canted engines' — what a hold and a burn lay on their direction */
  pushes: V3 = [0, 0, 1];

  step(c: FlightContext, inp: PilotInput): FlightOutput {
    const { dt, S } = c;
    const col = (i: number): V3 => [S[0][i]!, S[1][i]!, S[2][i]!];
    const X = col(0),
      Y = col(1),
      Z = col(2); // ship axes in C
    const toC = (v: V3): V3 => [dot(v, c.right), dot(v, c.up), dot(v, c.fwd)];
    const fromC = (v: V3): V3 => add(add(scale(c.right, v[0]), scale(c.up, v[1])), scale(c.fwd, v[2]));
    const body = (vC: V3): V3 => [dot(X, vC), dot(Y, vC), dot(Z, vC)];

    // (on the gear, an autopilot's nose no higher than its tail clears: GEAR_PITCH_MAX — its burn's
    // direction as its attitude's, the throttle then on it)
    const onGround = (p: V3): V3 => {
      if (!c.groundUp) return p;
      const u = toC(c.groundUp);
      const el = dot(p, u);
      if (el <= Math.sin(GEAR_PITCH_MAX)) return p;
      let hz = add(p, scale(u, -el));
      if (len(hz) < 1e-3) hz = add(Z, scale(u, -dot(Z, u)));
      const hl = len(hz) || 1;
      return add(scale(hz, Math.cos(GEAR_PITCH_MAX) / hl), scale(u, Math.sin(GEAR_PITCH_MAX)));
    };
    // (the thrust off the nose — the Shuttle's engines, 15° under it —: a burn's way for the thrust, the nose and the top that give it)
    const tdC = c.thrustDir ? add(add(scale(X, c.thrustDir[0]), scale(Y, c.thrustDir[1])), scale(Z, c.thrustDir[2])) : null;
    const T0 = (c.jets || c.canted) && tdC ? tdC : null;
    this.pushes = T0 ? c.thrustDir! : [0, 0, 1];
    let burnC: V3 | null = null;
    const aim = (dir: V3, top: V3 | null): { point: V3; up: V3 | null } => {
      burnC = dir;
      if (!T0) return { point: dir, up: top };
      const across = (v: V3, d: V3): V3 => {
        const p = add(v, scale(d, -dot(v, d)));
        const l = len(p);
        return l > 0.05 ? scale(p, 1 / l) : [0, 0, 0];
      };
      const a1 = across(Y, T0),
        a2 = cross(T0, a1);
      let b1 = across(top ?? (this.rollAlign ? this.levelUp(c, toC, dir) : null) ?? Y, dir);
      if (len(b1) < 0.5) b1 = across(Y, dir);
      if (len(b1) < 0.5) b1 = across(Z, dir);
      const b2 = cross(dir, b1);
      const turned = (v: V3): V3 => add(add(scale(dir, dot(v, T0)), scale(b1, dot(v, a1))), scale(b2, dot(v, a2)));
      return { point: turned(Z), up: turned(Y) };
    };
    /** how well the thrust is on the burn (the cosine) */
    const onBurn = (dir: V3) => (c.snap ? 1 : dot(T0 ?? Z, dir));
    // the thrusters' reach: a share of the main engine's, or each axis' own
    const reach = c.jets ? Math.min(...c.jets.pos, ...c.jets.neg) : TUNING.rcs * c.thrust * (c.rcs ?? 1);
    const limit = (v: V3): V3 => {
      if (!c.jets) {
        const a = len(v);
        return a > reach ? scale(v, reach / a) : v;
      }
      const J = c.jets;
      let k = 1;
      body(v).forEach((x, i) => {
        const m = (x > 0 ? J.pos : J.neg)[i]!;
        if (Math.abs(x) > m) k = Math.min(k, m / Math.abs(x));
      });
      return scale(v, k);
    };
    // ---- autopilot: required proper acceleration → a burn direction and a throttle
    let rcsC: V3 = [0, 0, 0];
    let point: V3 | null = null; // desired nose direction (C)
    let upC: V3 | null = null; // and, if set, where the ship's top goes (C)
    this.burn = null;
    let throttle = this.throttle;
    if (c.sf && this.auto === "none") {
      ({ point, upC, throttle, rcsC } = this.sfCommand(c, c.sf, toC, Z));
    } else if ((this.auto === "entry" || this.auto === "burns" || this.auto === "takeoff") && c.att) {
      // the entry: the attitude the guidance asks (the angle of attack, the bank — or retrograde for the
      // deorbit's burn, fired once the nose is on it)
      const dir = toC(c.att.nose);
      if (c.att.burn) ({ point, up: upC } = aim(dir, toC(c.att.up)));
      else {
        point = dir;
        upC = toC(c.att.up);
      }
      const align = c.att.burn ? onBurn(dir) : c.snap ? 1 : dot(Z, point);
      throttle = (c.att.throttle ?? 0) * clamp((align - 0.9945) / (0.9994 - 0.9945), 0, 1);
    } else if (this.auto === "node" && c.burn) {
      // manoeuvre node: point along the burn, fire only when on it (within ~3°); long before it, an
      // attitude hold may keep the nose elsewhere
      this.burn = c.burn.dir;
      if (c.burn.far && this.hold !== "none") {
        point = this.holdDirection(c, toC);
        throttle = 0;
      } else {
        const dir = toC(c.burn.dir);
        ({ point, up: upC } = aim(dir, null));
        throttle = c.burn.throttle * clamp((onBurn(dir) - 0.9945) / (0.9994 - 0.9945), 0, 1);
      }
    } else if ((this.auto === "dock" || this.auto === "keep") && c.want) {
      // docking, station keeping: the thrusters only, within their authority; the attitude held on the port's axis
      // (station keeping: the pilot's — the SAS)
      const T = Math.max(1.2 * c.tauRate, 1e-3);
      const A = add(scale(add(toU(c.want.beta), scale(toU(c.beta), -1)), 1 / T), c.want.ff);
      rcsC = limit(toC(A));
      throttle = 0;
      if (c.dock) {
        point = toC(c.dock.nose);
        upC = toC(c.dock.up);
      }
    } else if (this.auto !== "none" && c.want?.att?.vectored) {
      const a = c.want.att;
      ({ point, upC, throttle, rcsC } = this.sfCommand(
        c,
        { beta: c.want.beta, ff: c.want.ff, nose: a.nose, up: a.up, free: [0, 0, 0] },
        toC,
        Z,
      ));
    } else if (this.auto !== "none" && c.want) {
      const U = toU(c.beta);
      const T = Math.max(1.2 * c.tauRate, 1e-3);
      const err = scale(add(toU(c.want.beta), scale(U, -1)), 1 / T);
      let A = add(err, c.want.ff);
      // (beyond the engine: the feed-forward first — holding against gravity, drag — the velocity's
      // error with what is left, so a large sideways error never starves the hold against the fall)
      if (len(A) > c.thrust) {
        const ff = c.want.ff;
        const fl = len(ff);
        // (no engine left — the tank empty: no push at all, never 0/0 — a NaN that once spread from
        // the thrust to the ship's state and the HUD at the end of a low-thrust transfer)
        if (c.thrust <= 0) A = [0, 0, 0];
        else if (fl >= c.thrust) A = scale(ff, c.thrust / fl);
        else {
          const ee = dot(err, err),
            fe = dot(ff, err);
          const k = ee > 0 ? (-fe + Math.sqrt(Math.max(fe * fe - ee * (fl * fl - c.thrust * c.thrust), 0))) / ee : 0;
          A = add(ff, scale(err, clamp(k, 0, 1)));
        }
      }
      const a = len(A);
      // (nothing to push — or nothing to push with: no burn, never a direction of a zero vector)
      if (a < 0.8 * reach || a === 0) {
        rcsC = toC(A); // fine corrections: RCS only, no need to turn (an attitude hold may point the nose)
        throttle = 0;
        if (this.hold !== "none") point = this.holdDirection(c, toC);
        else if (c.want.att) {
          point = toC(c.want.att.nose);
          upC = toC(c.want.att.up);
        }
      } else {
        this.burn = scale(A, 1 / a);
        const dir = onGround(toC(this.burn));
        ({ point, up: upC } = aim(dir, upC));

        // throttle only once the nose is on the burn vector (cos 12° … cos 3°) — landing, from 60° off it to 25°:
        // the burn's direction turning as the craft brakes, cut while the nose chased it the Lander fell, its
        // attitude swinging 0° to 60° every 6 s from 11 km down, and hit at 41 m/s
        const align = onBurn(dir);
        const k = this.auto === "land" ? clamp((align - 0.5) / (0.9 - 0.5), 0, 1) : clamp((align - 0.978) / (0.9986 - 0.978), 0, 1);
        throttle = clamp(a / c.thrust, 0, 1) * k;
        // the RCS takes the rest (sideways part), within its authority
        const main = scale(dir, throttle * c.thrust);
        rcsC = limit(add(toC(A), scale(main, -1)));
        A = [0, 0, 0];
      }
    } else if (this.hold !== "none") {
      point = this.holdDirection(c, toC);
      // (the orbit's directions and the manoeuvre's are burns': the thrust's; the target's, the nose's)
      if (point && T0 && this.hold !== "target" && this.hold !== "antiTarget") ({ point, up: upC } = aim(point, null));
    }

    // ---- assisted: the autopilot's commands kept as the director's cue — the pilot flies
    const assisted = this.assist && this.auto !== "none";
    this.director = null;
    if (assisted) {
      const nose = point ?? (this.burn ? toC(this.burn) : null);
      this.director = {
        nose,
        up: upC,
        throttle: clamp(throttle, 0, 1),
        rcs: len(rcsC) > 1e-12 && reach > 0 ? (scale(rcsC, 1 / (c.jets ? reach : TUNING.rcs * c.thrust)) as V3) : null,
        align: nose ? dot(Z, nose) : 1,
      };
      point = null;
      upC = null;
      if (this.hold !== "none") point = this.holdDirection(c, toC);
      // (the sci-fi law: the stick's velocity flown, as without an autopilot)
      if (c.sf) ({ point, upC, throttle, rcsC } = this.sfCommand(c, c.sf, toC, Z));
    }

    // (on the gear, an autopilot's nose no higher than the tail clears — the thrust tipped forward of the
    // vertical: on an airless world it lifts off at once and pitches up clear of the ground, on the Earth
    // it rolls, the wings lifting it)
    if (point && this.auto !== "none") point = onGround(point);
    // (the F-35B's hover law: its attitude held)
    if (c.vtol && this.auto === "none") {
      point = toC(c.vtol.nose);
      upC = toC(c.vtol.up);
    }
    if (point && c.levelUp && !upC) upC = toC(c.levelUp);
    // ---- attitude: rate command (fly-by-wire), holds point the nose, SAS damps
    // (the camera frame is left-handed relative to the ship's: a positive rotation about its x axis
    // lifts the nose, about y turns it right, about z rolls left)
    const fine = (this.precision ? 0.25 : 1) * (c.rate?.scale ?? 1);
    // (the level of assistance's SAS: forced off — manual —, forced on — assisted, beginner —, else the pilot's)
    const sas = c.rate ? c.rate.law === "damped" : this.sas;
    // (the sci-fi computer reads the stick as its commands: the attitude is its own)
    const flown = this.auto === "none" || assisted;
    const manual: V3 = c.sf && flown ? [0, 0, 0] : [inp.pitch * fine, inp.yaw * fine, -inp.roll * fine];
    const want: V3 = [...this.omega];
    /** the roll begun and ended no quicker than this [rad/s²] (null: its own strength) */
    let rollAcc: number | null = null;
    const active = manual.some((m) => m !== 0);
    // the control surfaces' authority, added to the thrusters' (the plane and the sci-fi laws)
    const A3 = c.air && (c.air.mode !== "rocket" || this.auto === "entry") ? c.air.auth : [0, 0, 0];
    const I = c.inertia,
      tq = c.torque;
    // (the battery flat — game/systems.ts —: no wheels, no thrusters; only the air's surfaces turn it)
    const axisAcc = (i: number) => (c.wheelsOff ? 0 : I && tq ? tq[i]! / I[i]![i]! : TUNING.turnAccel);
    // (on its own gear, the surfaces' authority no more than the wheels' and thrusters' own: a stiff
    // control against stiff springs would fight them frame by frame)
    // (a craft without wheels or thrusters to speak of — a fighter —: its surfaces up to 1.6 rad/s² on the
    // gear, as the Ranger's wheels give it: enough to rotate it for the take-off)
    const gearAcc = (i: number) => Math.min(A3[i]!, Math.max(axisAcc(i), c.air?.fbw ? 1.6 : 0));
    const acc3: V3 = c.onGear
      ? [axisAcc(0) + gearAcc(0), axisAcc(1) + gearAcc(1), axisAcc(2) + gearAcc(2)]
      : [axisAcc(0) + A3[0]!, axisAcc(1) + A3[1]!, axisAcc(2) + A3[2]!];
    const planeLaw = !!c.air && c.air.mode === "plane" && c.air.q > 300 && !point && this.hold === "none" && flown;
    if (!planeLaw || inp.pitch !== 0) (this.gammaHold = null), (this.alphaHold = null);
    if (!planeLaw || inp.pitch === 0) this.nInt = 0;
    if (!planeLaw || inp.roll !== 0) this.bankHold = null;
    const direct = planeLaw && c.air!.law === "direct" && !c.air!.ground;
    if (direct) {
      // the direct law (no computer: not the real F-35's): the stick on the control surfaces — an angular
      // acceleration, its authority's share, nothing held, nothing limited; the aircraft's own stability, damping
      // and departures; a slow trim takes the pitch the stick leaves (as a pilot's trim switch would)
      if (manual[0] === 0) this.pitchTrim = clamp(this.pitchTrim - 2.5 * this.omega[0] * dt, -acc3[0], acc3[0]);
      for (let i = 0; i < 3; i++) want[i] = this.omega[i]! + (manual[i]! * acc3[i]! + (i === 0 ? this.pitchTrim : 0)) * dt;
      this.gammaHold = this.alphaHold = this.bankHold = null;
    } else if (planeLaw && c.air!.airbus && !c.air!.ground) {
      // an Airbus's normal or alternate law (src/a320/fbw.ts): the stick a load factor and a roll rate, the path and
      // the bank held let go, its protections
      const P = c.air!;
      const o = this.airbus.step(
        {
          alpha: P.alpha,
          beta: P.beta,
          gamma: P.gamma,
          bank: P.bank,
          path: P.path,
          speed: P.speed ?? 0,
          mach: P.mach,
          nz: P.nz ?? 1,
          ground: P.ground,
          gammaCmd: P.gammaCmd,
          bankCmd: P.bankCmd,
        },
        P.airbus!,
        { pitch: manual[0] / fine, roll: -manual[2] / fine, yaw: manual[1] / fine },
        dt,
      );
      this.airbusOut = o;
      for (let i = 0; i < 3; i++) want[i] = o.want[i]!;
      this.gammaHold = this.alphaHold = this.bankHold = null;
    } else if (planeLaw) {
      // the plane: the stick asks for rates (pitch 20°/s, yaw 8°/s, roll 70°/s); let go, the flight
      // path is held — the climb angle it had (more lift in a bank), no sideslip (the rudder
      // coordinates), the bank kept — the nose turning with the path; the stall kept off
      const P = c.air!;
      const rates: V3 = P.fbw?.rates ?? [0.35, 0.14, 1.2];
      const stallSafe = P.fbw ? Math.max(P.fbw.alphaMax, alphaLimit(P.stall, P.mach)) : alphaLimit(P.stall, P.mach);
      const gdot = this.gammaPrev !== null && dt > 0 ? (P.gamma - this.gammaPrev) / dt : 0;
      this.gammaPrev = P.gamma;
      // (let go: a fighter's law asks 1 g first — the path stops curving —, its angle taken once it has: not the
      // angle it had while still turning, overshot then pushed back to)
      const settling = !!P.fbw && P.nz !== undefined && !P.ground && Math.abs(gdot) > 0.03;
      if (this.gammaHold === null && inp.pitch === 0 && !settling) this.gammaHold = P.gamma;
      if (P.gammaCmd != null && inp.pitch === 0) this.gammaHold = P.gammaCmd;
      // (on its own gear, the springs set the pitch — the nose lowered onto its wheel, held back to 3°/s
      // as a pilot's back pressure does: no slam —, unless the stick asks)
      if (P.ground) want[0] = c.onGear && manual[0] === 0 ? Math.max(this.omega[0], -0.05) : manual[0] * rates[0];
      else if (manual[0] !== 0 && P.fbw && P.nz !== undefined && (P.speed ?? 0) > 20) {
        // (a fighter's law: the stick asks a load — 1 g at rest, its limit at full aft, its negative one at full
        // forward —, the pitch rate the path's plus what builds the incidence towards it: 7 g in about a second)
        const nCmd = manual[0] > 0 ? 1 + manual[0] * (P.fbw.gMax - 1) : 1 + -manual[0] * (P.fbw.gMin - 1);
        // (its integral: the load the speed's bleed takes away made up — held while the incidence is at its limit)
        if (P.alpha < (P.fbw.alphaMax ?? 1) - 0.02) this.nInt = clamp(this.nInt + (nCmd - P.nz) * dt, -1, 1);
        const wantN = P.path[0] + (9.80665 / P.speed!) * (4 * (nCmd - P.nz) + 3 * this.nInt);
        // (and an incidence, a bound: the lift's peak to half the stick, its limit at full aft; −10° to −20°
        // forward — slow, past the lift's peak, the load would ask more incidence for less lift: the incidence
        // asked holds it there, the stricter of the two flown)
        const aCmd = lawAlpha(manual[0], P.fbw.alphaMax);
        const wantA = P.path[0] + 2 * (aCmd - P.alpha);
        want[0] = manual[0] > 0 ? Math.min(wantN, wantA) : Math.max(wantN, wantA);
      } else if (manual[0] !== 0) want[0] = P.path[0] + manual[0] * rates[0];
      else if (P.mach > 4) {
        // (hypersonic: the angle of attack held — the shield kept to the flow, as an entry is flown)
        if (this.alphaHold === null) this.alphaHold = P.alpha;
        want[0] = P.path[0] - 1.5 * (P.alpha - this.alphaHold);
      } else if (this.gammaHold === null && P.fbw && P.nz !== undefined && (P.speed ?? 0) > 20) {
        const g1 = Math.cos(P.gamma) * Math.cos(P.bank);
        want[0] = P.path[0] + (9.80665 / P.speed!) * 4 * (g1 - P.nz);
      } else want[0] = P.path[0] + 1.2 * ((this.gammaHold ?? P.gamma) - P.gamma) - 1.5 * gdot;
      if (P.alpha > stallSafe) want[0] = Math.min(want[0], P.path[0] - 2 * (P.alpha - stallSafe));
      // (a fighter's flight control system: the load factor held within its limits — the pitch rate that
      // turns the path at g·(n − cos γ cos φ)/V, at most)
      if (P.fbw && !P.ground && (P.speed ?? 0) > 20) {
        const g1 = Math.cos(P.gamma) * Math.cos(P.bank);
        const k = 9.80665 / P.speed!;
        // (the holds' and the computer's asks kept within the limits as path rates; the stick's load command is its
        // own — and whatever asked, the load measured held under the limits)
        if (manual[0] === 0 || P.nz === undefined) want[0] = clamp(want[0], (P.fbw.gMin - g1) * k, (P.fbw.gMax - g1) * k);
        if (P.nz !== undefined) {
          if (P.nz > P.fbw.gMax) want[0] = Math.min(want[0], P.path[0] - 3 * k * (P.nz - P.fbw.gMax));
          if (P.nz < P.fbw.gMin) want[0] = Math.max(want[0], P.path[0] + 3 * k * (P.fbw.gMin - P.nz));
        }
      }
      // (on its own gear the nose wheel steers it: the rudder only as the pedals ask)
      // (the sideslip fought harder as the incidence grows — a fighter's departure resistance)
      const slip = c.jets?.slack ?? 0;
      const kb =
        (P.fbw ? 2 + 4 * smoothstep(0.35, 0.8, Math.abs(P.alpha)) : 2) *
        (slip > 0 ? smoothstep(0.5 * slip, 1.5 * slip, Math.abs(P.beta)) : 1);
      // (the pedals at high incidence: no sideslip asked — a roll about the flight path, the "pedal turn" —)
      const pedalRoll = P.fbw && !P.ground ? smoothstep(0.35, 0.7, Math.abs(P.alpha)) : 0;
      want[1] = P.ground
        ? c.onGear && manual[1] === 0
          ? this.omega[1]
          : manual[1] * 0.3
        : P.path[1] - kb * P.beta + manual[1] * rates[1] * (1 - pedalRoll);
      // (the bank held is a help of ordinary flight: steep — past 60° of climb or dive — or past 70° of bank (a
      // loop's top, a roll), the bank means nothing to hold — Euler's flips 180° through the vertical —: the stick
      // let go asks no roll at all, the bank taken again once back to ordinary flight)
      const ordinary = Math.abs(P.gamma) < 1.05 && Math.abs(P.bank) < 1.22;
      if (!ordinary && P.bankCmd == null) this.bankHold = null;
      if (this.bankHold === null && inp.roll === 0 && ordinary) this.bankHold = Math.abs(P.bank) < 0.105 ? 0 : P.bank;
      if (P.bankCmd != null && inp.roll === 0) this.bankHold = P.bankCmd;
      // (the bank: right is +; the pilot's roll: left is +)
      // (on the ground the wings held level — the ailerons into a crosswind, as a pilot's)
      // (the roll's rate a fighter's law gives falls with the incidence — 190°/s to some 15°/s at 50°: the yaw
      // that keeps it about the flight path, r = p tan α, within what its rudders give there —, and with a
      // sideslip building, less still)
      const ta = Math.tan(clamp(Math.abs(P.alpha), 0, 1.2));
      const rollMax = P.fbw
        ? Math.min(rates[2] * (1 - 0.85 * smoothstep(0.26, 0.7, Math.abs(P.alpha))), 0.35 / Math.max(ta, 0.05)) *
          (1 - 0.8 * smoothstep(0.05, 0.17, Math.abs(P.beta)))
        : c.jets
          ? 1.5 * TUNING.turnRate
          : rates[2];
      want[2] =
        manual[2] !== 0
          ? manual[2] * rollMax
          : P.ground
            ? 0.4 * P.bank
            : this.bankHold === null && P.bankCmd == null
              ? 0
              : 1.2 * (P.bank - (this.bankHold ?? P.bank));
      if (pedalRoll > 0 && manual[1] !== 0) {
        want[2] = clamp(want[2] - manual[1] * pedalRoll * rollMax, -rollMax, rollMax);
        this.bankHold = null;
      }
      // (a fighter's law rolls about the flight path, not the nose: at high incidence a roll about the nose turns
      // the incidence into sideslip — the departure —; the yaw that keeps it, r = p tan α)
      if ((P.fbw || c.jets) && !P.ground) want[1] += -want[2] * Math.tan(clamp(P.alpha, -1.2, 1.2));
      // (the Shuttle's, its yaw held by thrusters alone in an entry: its roll begun no quicker than they can follow, as its autopilot's)
      if (c.jets && !P.ground) rollAcc = Math.min(acc3[2], (0.7 * acc3[1]) / Math.max(ta, 0.05));
    } else if (point && !active) {
      const e = cross(Z, point);
      const s = len(e);
      const ang = Math.atan2(s, dot(Z, point));
      // braking curve far away (reach the target at rest), linear near it (no chattering)
      const rate = Math.min(TUNING.turnRate, Math.sqrt(2 * 0.7 * TUNING.turnAccel * ang), 3 * ang);
      const wC = s > 1e-9 ? scale(e, rate / s) : ([0, 0, 0] as V3);
      const wb = body(wC);
      want[0] = wb[0];
      want[1] = wb[1];
      // (surfaces and thrusters, each axis its own strength: the pitch not slowed by the yaw's few jets)
      const toward = (a: number, i: number) =>
        Math.sign(a) * Math.min(TUNING.turnRate, Math.sqrt(2 * 0.7 * acc3[i]! * Math.abs(a)), 3 * Math.abs(a));
      if (c.jets && c.air && s > 1e-9) {
        const eb = body(scale(e, ang / s));
        want[0] = toward(eb[0], 0);
        // (the yaw held by thrusters alone — an entry's —: left within its slack, as the real autopilot's deadband)
        const slack = c.jets.slack ?? 0;
        want[1] = toward(eb[1], 1) * (slack > 0 ? smoothstep(0.5 * slack, 1.5 * slack, Math.abs(eb[1])) : 1);
      }
      // (thrusters alone, in space: each axis left within its deadband — held to the last hundredth of a degree, they never stopped firing)
      const still = c.jets && !c.air ? (c.jets.slack ?? 0) : 0;
      const eased = (a: number) => (still > 0 ? smoothstep(0.5 * still, 1.5 * still, Math.abs(a)) : 1);
      if (still > 0 && s > 1e-9) {
        const eb = body(scale(e, ang / s));
        want[0] *= eased(eb[0]);
        want[1] *= eased(eb[1]);
      }
      // roll: the ship's top towards the orbit's normal — its wings in the orbital plane (along the
      // normal itself, towards the hole instead)
      want[2] = 0;
      let up = this.rollAlign ? this.levelUp(c, toC, Z) : null;
      if (upC) {
        const perp = add(upC, scale(Z, -dot(upC, Z)));
        const pl = len(perp);
        up = pl > 0.2 ? scale(perp, 1 / pl) : up;
      }
      if (up) {
        const ra = Math.atan2(dot(cross(Y, up), Z), dot(Y, up));
        if (c.jets && c.air) {
          // (rolled about its way, not its nose: the yaw that keeps the slip away, r = p tan α, flown with it — and begun no quicker than
          // that yaw can follow)
          const ta = Math.tan(clamp(Math.abs(c.air.alpha), 0, 1.2));
          rollAcc = Math.min(acc3[2]!, (0.7 * acc3[1]!) / Math.max(ta, 0.05));
          want[2] = Math.sign(ra) * Math.min(TUNING.turnRate, Math.sqrt(2 * 0.7 * rollAcc * Math.abs(ra)), 3 * Math.abs(ra));
          if (!c.att?.rate) want[1] -= want[2] * Math.tan(clamp(c.air.alpha, -1.2, 1.2));
        } else
          want[2] =
            eased(ra) * Math.sign(ra) * Math.min(TUNING.turnRate, Math.sqrt(2 * 0.7 * TUNING.turnAccel * Math.abs(ra)), 3 * Math.abs(ra));
      }
      // (the Endurance's ring held turning: the nose held, the ship turning about it at the ring's rate — a hold or an
      // autopilot pointing the nose once set the roll to 0 and braked the ring)
      if (c.spinHold) want[2] = c.spinHold;
      // (docking to a craft that turns: its turn flown ahead, the error only corrected about it)
      const ffr = this.auto === "dock" ? c.dock?.rate : this.auto === "entry" ? c.att?.rate : undefined;
      if (ffr) for (let i = 0; i < 3; i++) want[i] = want[i]! + ffr[i]!;
    } else {
      for (let i = 0; i < 3; i++) {
        if (manual[i] !== 0) want[i] = sas ? manual[i]! * TUNING.turnRate : this.omega[i]! + manual[i]! * TUNING.turnAccel * dt;
        else if (sas && c.jets && !c.onGear) want[i] = c.jets.hold[i]!;
        // (on the gear: the roll still held, the pitch and the yaw left to the springs and the nose wheel)
        else if (i === 2 && c.spinHold) want[i] = c.spinHold;
        else if (sas && !(c.onGear && i !== 2)) want[i] = 0;
        // (on the gear, the nose lowered no faster than 3°/s: a pilot's back pressure)
        if (c.onGear && i === 0 && manual[0] === 0) want[0] = Math.max(this.omega[0], -0.05);
      }
    }
    // (an IMU drifting: what the computer holds still turns, unseen by it)
    if (c.drift && !c.snap) for (let i = 0; i < 3; i++) want[i] = want[i]! + c.drift[i]!;
    let effort = 0;
    const torque: V3 = [0, 0, 0];
    const turns: V3 = [0, 0, 0];
    if (rollAcc !== null) acc3[2] = rollAcc;
    for (let i = 0; i < 3; i++) {
      // (the ring's turn changed by its thrusters about the long axis, slowly: a 900 t ring)
      const ai = i === 2 && c.spinHold != null && c.spinAcc ? Math.min(acc3[i]!, c.spinAcc) : acc3[i]!;
      let d = clamp(want[i]! - this.omega[i]!, -ai * dt, ai * dt);
      if (c.jets && dt > 0) {
        // (the surfaces first; the thrusters for what is left, once past their band, until none is)
        const all = want[i]! - this.omega[i]!;
        const m = Math.min(c.jets.turn[i]!, ai);
        const s = clamp(all, -(ai - m) * dt, (ai - m) * dt);
        const left = all - s;
        this.jetOn[i] = m > 0 && Math.abs(left) > (this.jetOn[i] ? 0.1 : 1) * c.jets.band;
        const j = this.jetOn[i] ? clamp(left, -m * dt, m * dt) : 0;
        turns[i] = m > 0 ? j / (m * dt) : 0;
        d = s + j;
      }
      if (dt > 0) {
        torque[i] = acc3[i]! > 0 ? d / (acc3[i]! * dt) : 0;
        effort = Math.max(effort, Math.abs(torque[i]!));
      }
      // (no faster than 1.5 × the commanded rate — but a turn the craft has past it kept, only slowed: docked
      // to the tumbling Endurance, the assembly's 18°/s were cut to its 1.5 × 0.9°/s at once)
      // (the Endurance's ring: its turn held past the turning rate — its thrusters bring it there, slowly)
      const lim = Math.max(
        1.5 * TUNING.turnRate,
        Math.abs(this.omega[i]!),
        planeLaw && c.air!.fbw ? 1.3 * c.air!.fbw.rates[i]! : 0,
        i === 2 && c.spinHold ? 1.02 * Math.abs(c.spinHold) : 0,
      );
      this.omega[i] = clamp(this.omega[i]! + d, -lim, lim);
      if (Math.abs(this.omega[i]!) < 1e-5 && want[i] === 0) this.omega[i] = 0;
    }
    // (Euler's equations: an asymmetric body's rates couple — ω̇ = I⁻¹(τ − ω × Iω), the torque above;
    // its angular momentum kept in space. The ship's axes are a left-handed set in the components the
    // rotation is applied in: the term's sign follows — tests/rigid-body.test.ts checks L is constant.)
    if (I && dt > 0 && !c.snap) this.omega = gyroscopic(this.omega, I, dt);
    let rot = add(add(scale(X, this.omega[0] * dt), scale(Y, this.omega[1] * dt)), scale(Z, this.omega[2] * dt));
    if (c.snap && point && !active) {
      // attitude on rails: the nose straight onto the burn — or the thrust itself, off the nose (the Shuttle's engines, 15° under it: its
      // nose put where a burn wants it, its top left where it was, pushed up to 22° off)
      const [from, to] = T0 && burnC ? [T0, burnC as V3] : [Z, point];
      const e = cross(from, to);
      const s = len(e);
      rot = s > 1e-12 ? scale(e, Math.atan2(s, dot(from, to)) / s) : [0, 0, 0];
      this.omega = [0, 0, 0];
    }

    // ---- thrust: main engine along the nose, RCS translation along the ship's axes
    if (flown && !c.sf) {
      this.throttle = c.vtol
        ? clamp(c.vtol.throttle, 0, 1)
        : clamp(this.throttle + inp.throttle * (this.precision ? 0.15 : 0.6) * dt, 0, 1);
      throttle = this.throttle;
      // (the ship's right is −x)
      const J = c.jets;
      const k = (i: number, x: number) => x * (J ? (x > 0 ? J.pos : J.neg)[i]! : reach) * (this.precision ? 0.25 : 1);
      rcsC = add(add(scale(X, k(0, -inp.tx)), scale(Y, k(1, inp.ty))), scale(Z, k(2, inp.tz)));
    }
    // (the engine follows the throttle with its lag)
    const k = c.spoolK ?? 1;
    this.engineNow = c.thrust > 0 ? this.engineNow + (throttle - this.engineNow) * Math.min(Math.max(k, 0), 1) : 0;
    // (spooling down towards nothing: nothing below a millionth — not a denormal, read as 1e-283 g)
    if (throttle === 0 && this.engineNow < 1e-6) this.engineNow = 0;
    if (c.engineNow !== undefined && c.thrust > 0) this.engineNow = c.engineNow;
    throttle = this.engineNow;
    const rcsAuth = c.jets ? reach : TUNING.rcs * c.thrust;
    const rl = len(rcsC);
    const J = c.jets;
    this.fired = {
      throttle: c.thrust > 0 ? throttle : 0,
      rcs: rcsAuth > 0 ? clamp(rl / rcsAuth, 0, 1) : 0,
      rcsSide: rl > 0 ? -dot(X, rcsC) / rl : 0,
      turn: c.snap ? 0 : effort,
      yaw: clamp(this.omega[1] / Math.max(TUNING.turnRate, 1e-9), -1, 1),
      at: performance.now(),
      // (ship frame: x left, y up, z nose — the RCS push, as a fraction of its authority; the angular
      // acceleration asked, as a fraction of the most the wheels give)
      force: J
        ? (body(rcsC).map((x, i) => (x ? x / ((x > 0 ? J.pos : J.neg)[i]! || Infinity) : 0)) as V3)
        : rcsAuth > 0
          ? (body(rcsC).map((x) => x / rcsAuth) as V3)
          : [0, 0, 0],
      torque: c.snap ? [0, 0, 0] : torque,
      levels: null,
      turns: c.snap ? [0, 0, 0] : turns,
    };
    // (the gimbal's reach: a few degrees off the nose — never a burn's thrust turned round with a
    // burn that reversed, the engine still running down)
    const along = T0 ? burnC : point;
    const gimballed = c.gimbal && along && throttle > 0 && dot(T0 ?? Z, along) > 0.985;
    // (the thrust along its own direction — the F-35B's nozzle swivelled, its lift fan; the Shuttle's engines —, else the nose)
    const accC = add(scale(gimballed ? along! : (tdC ?? Z), throttle * c.thrust), rcsC);
    const acc = fromC(accC);
    this.accel = len(acc);
    return { rot, acc, burn: this.burn };
  }

  /**
   * The sci-fi flight computer (and an autopilot's vectored command): the velocity flown by thrust in any
   * direction (the main engine along the nose, the vectored thrusters the rest), the feed-forward first; the
   * attitude its own.
   */
  private sfCommand(c: FlightContext, sf: NonNullable<FlightContext["sf"]>, toC: (v: V3) => V3, Z: V3) {
    const U = toU(c.beta);
    const T = Math.max(1.2 * c.tauRate, 1e-3);
    const err = scale(add(toU(sf.beta), scale(U, -1)), 1 / T);
    let A = add(err, sf.ff);
    if (len(A) > c.thrust) {
      const ff = sf.ff;
      const fl = len(ff);
      // (no engine left: no push — see the autopilot's above)
      if (c.thrust <= 0) A = [0, 0, 0];
      else if (fl >= c.thrust) A = scale(ff, c.thrust / fl);
      else {
        const ee = dot(err, err),
          fe = dot(ff, err);
        const k = ee > 0 ? (-fe + Math.sqrt(Math.max(fe * fe - ee * (fl * fl - c.thrust * c.thrust), 0))) / ee : 0;
        A = add(ff, scale(err, clamp(k, 0, 1)));
      }
    }
    const AC = toC(A);
    const throttle = c.thrust > 0 ? Math.max(dot(AC, Z), 0) / c.thrust : 0;
    this.burn = len(A) > 0 ? scale(A, 1 / len(A)) : null;
    return {
      point: toC(sf.nose) as V3 | null,
      upC: toC(sf.up) as V3 | null,
      throttle,
      rcsC: add(add(AC, scale(Z, -throttle * c.thrust)), toC(sf.free)),
    };
  }

  /** The orbit's normal (C), or radial in when the nose is on the normal (the hole overhead): where the ship's top goes. */
  private levelUp(c: FlightContext, toC: (v: V3) => V3, Z: V3): V3 | null {
    const R = c.radialOut;
    const vr = c.refVel ? add(c.beta, scale(c.refVel, -1)) : c.beta;
    const vl = len(vr);
    if (!R || vl < 1e-6) return null;
    const n = cross(R, scale(vr, 1 / vl));
    const nl = len(n);
    if (nl < 1e-3) return null; // moving radially: no orbital plane
    for (const cand of [toC(scale(n, 1 / nl)), toC(scale(R, -1))]) {
      const perp = add(cand, scale(Z, -dot(cand, Z))); // ⟂ the nose
      const pl = len(perp);
      if (pl > 0.2) return scale(perp, 1 / pl);
    }
    return null;
  }

  /** Where an attitude hold points the nose (C), from the orbital directions. */
  private holdDirection(c: FlightContext, toC: (v: V3) => V3): V3 | null {
    const v = c.refVel ? add(c.beta, scale(c.refVel, -1)) : c.beta;
    const vl = len(v);
    const pro = vl > 1e-6 ? scale(v, 1 / vl) : null;
    const R = c.radialOut;
    let d: V3 | null = null;
    switch (this.hold) {
      case "prograde":
        d = pro;
        break;
      case "retrograde":
        d = pro && scale(pro, -1);
        break;
      case "radialOut":
        d = R;
        break;
      case "radialIn":
        d = R && scale(R, -1);
        break;
      case "normal":
      case "antinormal": {
        if (!R || !pro) break;
        const n = cross(R, pro);
        const nl = len(n);
        if (nl < 1e-6) break;
        d = scale(n, (this.hold === "normal" ? 1 : -1) / nl);
        break;
      }
      case "target":
        d = c.target;
        break;
      case "antiTarget":
        d = c.target && scale(c.target, -1);
        break;
      case "maneuver":
        d = c.maneuver ?? null;
        break;
    }
    return d && toC(d);
  }
}

/**
 * ZAMO-relative speed of a circular equatorial orbit of radius r (prograde or retrograde) in Kerr:
 * Ω = ±1/(r^{3/2} ± a), v = ϖ(Ω − ω)/α. Null below the photon orbit (no timelike circular orbit).
 */
export function circularSpeed(r: number, a: number, prograde: boolean, z: { alpha: number; omega: number; varpi: number }) {
  const Om = prograde ? 1 / (r ** 1.5 + a) : -1 / (r ** 1.5 - a);
  const v = (z.varpi * (Om - z.omega)) / z.alpha;
  return Math.abs(v) < 1 ? v : null;
}

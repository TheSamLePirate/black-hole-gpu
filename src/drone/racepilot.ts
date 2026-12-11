// The race's demonstration pilot (PLAN-DRONE-SIM-AAA DS10): TARS flies the course first, through the same radio as the player —
// four sticks and the Angle switch, nothing else —, so that the line is seen, the ghost recorded, and the e2e flies its laps. Pure:
// each frame the drone's place, speed and axes (ECEF), the gates, the controller's own settings; out, the sticks.
//
// How it flies (a pilot's way, not an autopilot's shortcut): in Angle mode, the speed wanted towards a point before the next gate
// on its way through — drawn in to its centre as it nears, past it once there —, slower when the turn after it is sharp; the tilt
// that speeds it there (an acceleration over the gravity), the nose turned to the way it goes, the throttle holding the gate's
// height (its hover found by an integral, over the tilt's cosine). The tilt asked through the sticks as the controller reads them:
// the stick whose Angle target — the rates' setpoint over the full stick's, times angle_limit (pid.ts level) — is that tilt,
// found by bisection on the controller's own curves (the player's rates and deadbands: any setting flies it).

import type { FcConfig, Radio } from "./fc/controller";
import { maxRate, setpointRate, stickToCommand } from "./fc/rates";
import { enuAt, type GateFrame, type V3 } from "./race";

const G0 = 9.80665;
const DEG = Math.PI / 180;

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** What the pilot flies at: its cruise [m/s], its tilt at most [°]. */
export interface RacePilotStyle {
  speed: number;
  maxTiltDeg: number;
}

/** TARS's demonstration: steady, a beginner's line. */
export const DEMO_STYLE: RacePilotStyle = { speed: 10, maxTiltDeg: 38 };

/** What it reads each frame of the drone. */
export interface RacePilotIn {
  /** its centre, its velocity over the ground, its axes (forward, left, up) — ECEF [m], [m/s] */
  p: ArrayLike<number>;
  v: ArrayLike<number>;
  axes: readonly [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>];
  /** its geodetic place [rad] (its east, north, up) */
  lat: number;
  lon: number;
  /** the gate to pass and the one after it */
  gate: GateFrame;
  after: GateFrame | null;
  /** its height over the ground under it [m] (unknown: not given) */
  agl?: number;
}

/** Under this height over the ground [m] it climbs first, its tilt held under LOW_TILT_DEG. */
const LOW_M = 1;
const LOW_TILT_DEG = 8;
/** the level speed error's gain [1/s] */
const KV = 1.6;

// ------------------------------------------------------------------ its laws, each pure (tests/dronesim-racepilot.test.ts, at their bounds)

/** The cruise [m/s] towards a gate `along` m ahead on its way through (negative: past its plane): slower into a sharp turn — `c` the
 *  cosine between this gate's way and the next one's (null: none after it) —, once within 13 m of it; behind its plane, 3 m/s at most. */
export function cruiseSpeed(speed: number, along: number, c: number | null): number {
  let s = speed;
  if (c !== null) {
    const near = clamp(0.55 + 0.45 * c, 0.45, 1);
    s *= near + (1 - near) * clamp((along - 3) / 10, 0, 1);
  }
  return along < 0 ? Math.min(s, 3) : s;
}

/** Low over the ground: under LOW_M, or a sink [m/s, `vz` up] that would reach it within 0.6 s; its height unknown, never. */
export function isLow(agl: number | undefined, vz: number): boolean {
  return agl !== undefined && agl + 0.6 * Math.min(vz, 0) < LOW_M;
}

/** The level acceleration [m/s², east, north] to the velocity wanted (`we`, `wn`) from the velocity (`ve`, `vn`), capped by the tilt
 *  allowed [°] (the gravity's tangent), its direction kept. */
export function levelAccel(we: number, wn: number, ve: number, vn: number, maxTiltDeg: number): [number, number] {
  let ae = KV * (we - ve),
    an = KV * (wn - vn);
  const amax = G0 * Math.tan(maxTiltDeg * DEG);
  const am = Math.hypot(ae, an);
  if (am > amax) {
    ae *= amax / am;
    an *= amax / am;
  }
  return [ae, an];
}

/** The climb wanted [m/s] to a point `tz` m above: in proportion, bounded — a gate lower than the last is gone down to, not dived
 *  at —, slower down within 3 m of the ground. */
export function climbWant(tz: number, agl: number | undefined): number {
  return clamp(1.2 * tz, agl !== undefined && agl < 3 ? -0.8 : -1.5, 2.5);
}

/** The vertical acceleration [m/s²] to the climb wanted from the climb `vz`; low (`lowAgl` its height, else null), at least the
 *  floor's — up to LOW_M, its climb damped. */
export function verticalAccel(vzWant: number, vz: number, lowAgl: number | null): number {
  const az = clamp(2.2 * (vzWant - vz), -4, 6);
  return lowAgl === null ? az : Math.max(az, 2 * (LOW_M - lowAgl) - 2.2 * vz);
}

/** The yaw rate [°/s, + to the right] turning the nose by `dh` [rad, the short way], bounded. */
export function yawRateFor(dh: number): number {
  return clamp((2.2 * Math.atan2(Math.sin(dh), Math.cos(dh))) / DEG, -240, 240);
}

/** The hover's integral a frame on: the climb's error [m/s] over `dt` [s] (the thrust's losses at speed — the props' inflow — found
 *  within a second), bounded; no time, unchanged. */
export function hoverStep(hover: number, err: number, dt: number): number {
  if (!(Number.isFinite(dt) && dt > 0)) return hover;
  return clamp(hover + 0.1 * err * dt, 0.12, 0.8);
}

/** The throttle [0, 1]: the hover's, the thrust over the tilt's cosine with the vertical acceleration on top (`gz` = g + az) — the
 *  thrust as the throttle's square, a propeller's —; each ratio bounded. */
export function throttleFor(hover: number, gz: number, tilt: number): number {
  return clamp(hover * Math.sqrt(Math.max(gz / G0, 0.2) / Math.max(Math.cos(tilt), 0.5)), 0.05, 0.95);
}

/** The stick [−1, 1] whose Angle target is `deg` on an axis (0 roll, 1 pitch): the controller's own curve inverted. */
export function angleStick(fc: FcConfig, axis: 0 | 1, deg: number): number {
  const lim = fc.pid.angleLimit;
  const full = maxRate(fc.rates, axis);
  const want = clamp(Math.abs(deg), 0, lim);
  const at = (s: number) => (lim * setpointRate(fc.rates, axis, stickToCommand(s, fc.rx.deadband))) / full;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (at(m) < want) lo = m;
    else hi = m;
  }
  return (Math.sign(deg) * (lo + hi)) / 2;
}

/** The yaw stick [−1, 1] asking a yaw rate [°/s, + to the right]. */
export function yawStick(fc: FcConfig, degS: number): number {
  const want = Math.abs(degS);
  const at = (s: number) => setpointRate(fc.rates, 2, stickToCommand(s, fc.rx.yawDeadband));
  if (want >= at(1)) return Math.sign(degS);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (at(m) < want) lo = m;
    else hi = m;
  }
  return (Math.sign(degS) * (lo + hi)) / 2;
}

/** The demonstration pilot of one drone: its throttle's integral kept between frames. */
export class RacePilot {
  /** the hover's throttle found [0, 1] (the integral's) */
  hover = 0.28;

  constructor(
    readonly fc: FcConfig,
    readonly style: RacePilotStyle = DEMO_STYLE,
  ) {}

  /** Where it aims [ECEF m]: before the gate on its way through — the farther off its axis, the farther out, to line up first —, drawn
   *  in to the centre as it nears, past it once there; back round before it, beside its frame, when past its plane outside it. */
  aim(i: RacePilotIn): V3 {
    const G = i.gate;
    const d: V3 = [G.c[0] - i.p[0]!, G.c[1] - i.p[1]!, G.c[2] - i.p[2]!];
    const along = dot(d, G.n);
    const off = -dot(d, G.r);
    let lead: number;
    let side = 0;
    if (along > 1.5) lead = clamp(Math.max(0.45 * along, 0.6 * Math.abs(off)), 0, 10);
    else if (along > -0.5) lead = -3;
    else {
      // (past its plane without having passed it — blown aside, or wide —: round its side, back 6 m before it, to come through again)
      lead = 6;
      side = (off >= 0 ? 1 : -1) * (G.w / 2 + 2);
    }
    return [0, 1, 2].map((k) => G.c[k]! - G.n[k]! * lead + G.r[k]! * side) as V3;
  }

  /** A frame: the sticks into `radio` (the Angle switch set), `dt` [s]. */
  fly(i: RacePilotIn, dt: number, radio: Radio): Radio {
    const { e, n, u } = enuAt(i.lat, i.lon);
    const A = this.aim(i);
    const to: V3 = [A[0] - i.p[0]!, A[1] - i.p[1]!, A[2] - i.p[2]!];
    // (the level plane: east, north)
    const te = dot(to, e),
      tn = dot(to, n),
      tz = dot(to, u);
    const dist = Math.hypot(te, tn);
    const along = dot([i.gate.c[0] - i.p[0]!, i.gate.c[1] - i.p[1]!, i.gate.c[2] - i.p[2]!], i.gate.n);
    const speed = cruiseSpeed(this.style.speed, along, i.after ? dot(i.gate.n, i.after.n) : null);
    const ve = dot(i.v, e),
      vn = dot(i.v, n),
      vz = dot(i.v, u);
    // (low over the ground — the take-off, or a sink reaching it —: up first, the tilt held small)
    const low = isLow(i.agl, vz);
    const we = dist > 1e-3 ? (te / dist) * speed : 0,
      wn = dist > 1e-3 ? (tn / dist) * speed : 0;
    const [ae, an] = levelAccel(we, wn, ve, vn, low ? LOW_TILT_DEG : this.style.maxTiltDeg);
    const vzWant = climbWant(tz, i.agl);
    const az = verticalAccel(vzWant, vz, low ? i.agl! : null);
    // (the body's heading: its forward's level part; its right)
    const f = i.axes[0];
    const fe = dot(f, e),
      fn = dot(f, n);
    const hb = Math.atan2(fe, fn);
    const fwd = ae * Math.sin(hb) + an * Math.cos(hb),
      right = ae * Math.cos(hb) - an * Math.sin(hb);
    const gz = G0 + az;
    const pitch = Math.atan2(fwd, gz) / DEG,
      roll = Math.atan2(right, gz) / DEG;
    // (the nose to where it goes: towards the aim, or the gate's way once close)
    const hw = dist > 2 ? Math.atan2(te, tn) : Math.atan2(dot(i.gate.n, e), dot(i.gate.n, n));
    // (the throttle: the hover found — its integral on the climb's error —, over the tilt with the vertical acceleration)
    const tilt = Math.atan(Math.hypot(ae, an) / gz);
    this.hover = hoverStep(this.hover, vzWant - vz, dt);
    const thr = throttleFor(this.hover, gz, tilt);
    radio.switches.angle = true;
    radio.roll = angleStick(this.fc, 0, roll);
    radio.pitch = angleStick(this.fc, 1, pitch);
    radio.yaw = yawStick(this.fc, yawRateFor(hw - hb));
    radio.throttle = 2 * thr - 1;
    return radio;
  }
}

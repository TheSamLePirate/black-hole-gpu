// The flown drone's rigid body (PLAN-DRONE-SIM-AAA §4.1, §4.2, §5, DS0): six degrees of freedom stepped at a fixed rate under
// the frame (2 kHz by default, §4.2), from the forces and torques of its rotors, its drags and gravity.
//
//   frames: the body FLU (x forward, y left, z up — the rotors' axis), the world a local east-north-up plane anchored near the
//   drone (the owner of the flight, flight.ts in DS2, anchors it on WGS84 and re-anchors it as the drone travels: gravity is
//   along the ellipsoid's normal there, its value passed in `env.g`);
//   q (w, x, y, z) turns body vectors into world vectors; ω the body rates [rad/s].
//
//   per rotor i: the prop's thrust T_i along +z at r_i and its in-plane drag (aero.ts), the motor's reaction −dir_i·τ_motor,i
//   on the frame (so a rotor that speeds up yaws the frame, as the real ones do), the rotors' momentum h = Σ dir_i·J_r·ω_i ẑ;
//   Euler's equations: I·dω/dt = τ − ω × (I·ω + h)
//
// Translation: semi-implicit Euler (velocity, then position). Rotation: Euler's equations by RK4 (the torques held over the step,
// the gyroscopic term re-evaluated) and the attitude turned by the step's mean rate — a free rigid body keeps its momentum and
// energy (tests/dronesim-core.test.ts), which a first-order step does not (3 % in 10 s, measured). A few hundred flops a
// step, no allocation. The body rates are bounded at RATE_BOUND (far above any drone's, §9 DSIM-1). Pure: everything it reads
// is its arguments.

import { addBodyDrag } from "./aero";
import { type AirState, newAirState, rotorAir } from "./air";
import type { Airframe } from "./airframe";
import { cellOcv, freshBattery, stepBattery, type BatteryState } from "./battery";
import { dutyFor, ktOf, type MotorOut, stepMotor } from "./motor";
import { edgewiseInflow, type PropOut, propForces, staticKq, staticKt } from "./prop";

/** The air and gravity around the drone, and what the world pushes on it (contacts, DS4). */
export interface SimEnv {
  /** air density [kg/m³] */
  rho: number;
  /** gravity's magnitude [m/s²], along −z of the local frame */
  g: number;
  /** the wind in the local frame [m/s] (east, north, up) */
  wind: Float64Array;
  /** an external force on the centre of mass, world frame [N] (contacts) */
  extForce?: Float64Array;
  /** an external torque, body frame [N·m] (contacts) */
  extTorque?: Float64Array;
  /** (DS5) per rotor: its height over the surface below it along its axis [m] (the ground's effect, air.ts); absent or
   *  Infinity: none within reach */
  groundGap?: Float64Array;
}

/** The drone's state, stepped in place. */
export interface SimState {
  /** position in the local frame [m] */
  p: Float64Array;
  /** velocity in the local frame [m/s] */
  v: Float64Array;
  /** attitude, body → local (w, x, y, z) */
  q: Float64Array;
  /** body rates [rad/s] (FLU: roll about x, pitch about y, yaw about z) */
  w: Float64Array;
  /** rotor speeds [rad/s] */
  rotor: Float64Array;
  /** per rotor: winding current [A], thrust [N] */
  current: Float64Array;
  thrust: Float64Array;
  /** the last step's body-frame acceleration felt by an accelerometer (specific force) [m/s²] */
  accel: Float64Array;
  battery: BatteryState;
  /** the motors spin backwards (DShot's reversed direction, set by the flight controller with the motors stopped: the
   *  turtle mode) — each rotor's thrust, reaction torque and momentum change sign, its prop keeps `prop.reverse` of them */
  reversed: boolean;
  /** (22 Dec 2026, Sam) symmetric 3D props on its motors: spun backwards they keep all their thrust and torque, not
   *  `prop.reverse` of them — fitted on the ground, disarmed (the game: settings.droneProps3d); forwards they are taken as the
   *  airframe's own (a symmetric blade's lesser forward efficiency not modelled — « à établir ») */
  symmetricProps: boolean;
  /** per rotor: its prop's health (DS4) — 1 whole, less when chipped (its thrust and torque scaled), 0 broken off */
  propHealth: Float64Array;
  /** (DS5) each rotor's air: its lagged vortex-ring factor and its propwash noise, seeded (air.ts) */
  air: AirState;
  /** simulated time [s] and steps taken */
  t: number;
  steps: number;
}

export function newSimState(af: Airframe, soc = 1): SimState {
  const n = af.rotors.length;
  return {
    p: new Float64Array(3),
    v: new Float64Array(3),
    q: Float64Array.of(1, 0, 0, 0),
    w: new Float64Array(3),
    rotor: new Float64Array(n),
    current: new Float64Array(n),
    thrust: new Float64Array(n),
    accel: new Float64Array(3),
    battery: freshBattery(af.battery, soc),
    reversed: false,
    symmetricProps: false,
    propHealth: new Float64Array(n).fill(1),
    air: newAirState(n),
    t: 0,
    steps: 0,
  };
}

/** Under this rotor speed [rad/s] (≈ 290 rpm) an ESC takes a new direction: a spinning rotor is braked to it first. */
export const REVERSAL_RAD_S = 30;
const escDuty = new Float64Array(8);

/**
 * The ESCs' direction asked (`reversed`: the crash flip's DShot command, 3D's lower range) taken by the rotors: at once when they
 * are all but stopped, else the ESCs brake them (no drive — the active braking of their complementary PWM, motor.ts — bounded by
 * their deceleration) and the drone keeps its old sense meanwhile: a 3D reversal costs the rotors' spin-down, ≈ 0.1 s on a 5″.
 * Returns the duty the motors get (`duty` itself, or zeros while braking).
 */
export function escSense(s: SimState, reversed: boolean, duty: Float64Array): Float64Array {
  if (reversed === s.reversed) return duty;
  let spin = 0;
  for (let i = 0; i < s.rotor.length; i++) spin = Math.max(spin, s.rotor[i]!);
  if (spin < REVERSAL_RAD_S) {
    s.reversed = reversed;
    return duty;
  }
  const out = duty.length <= escDuty.length ? escDuty.subarray(0, duty.length) : new Float64Array(duty.length);
  out.fill(0);
  return out;
}

export function defaultEnv(): SimEnv {
  return { rho: 1.225, g: 9.80665, wind: new Float64Array(3) };
}

// scratch (module-level, never escapes a call)
const R = new Float64Array(9);
const fB = new Float64Array(3);
const tB = new Float64Array(3);
const mOut: MotorOut = { omega: 0, current: 0, torque: 0 };
const pOut: PropOut = { thrust: 0, torque: 0, dqdw: 0, j: 0 };
const K1 = new Float64Array(3);
const K2 = new Float64Array(3);
const K3 = new Float64Array(3);
const K4 = new Float64Array(3);

/**
 * (DS8) The pack's terminal voltage for this step, solved with the motors' draw it feeds: V = E − V_rc − r0·(I_aux + Σ uᵢ·Iᵢ),
 * each winding's current Iᵢ = (uᵢ·V − Kₑ·ωᵢ)/R_m at its rotor's speed now (a step moves it little: the rotor's inertia over the
 * step outweighs the back-EMF's damping). Linear in V: V = (E − V_rc − r0·I_aux + r0·Σ uᵢ·Kₑ·ωᵢ/R_m) / (1 + r0·Σ uᵢ²/R_m).
 * The last step's voltage, used before, closed a loop of gain r0·Σuᵢ²/R_m — 1.45 for the 5″ at full throttle, 3.5 for the 7″'s
 * Li-ion pack —: past 1 the voltage swung between full and nothing each step (the 7″ drew 237 A at full stick). Not below 0.
 */
export function packVoltage(af: Airframe, s: SimState, duty: ArrayLike<number>): number {
  const b = af.battery;
  const m = af.motor;
  const ke = ktOf(m.kv);
  let su2 = 0;
  let sEmf = 0;
  for (let i = 0; i < af.rotors.length; i++) {
    const d = duty[i] ?? 0;
    const u = d > 0 ? (d < 1 ? d : 1) : 0;
    su2 += u * u;
    sEmf += u * ke * (s.rotor[i]! > 0 ? s.rotor[i]! : 0);
  }
  const g = b.r0 / m.rm;
  const v = (b.cells * cellOcv(b, s.battery.soc) - s.battery.vRc - b.r0 * af.auxCurrent + g * sEmf) / (1 + g * su2);
  return v > 0 ? v : 0;
}

/** The body rates' bound [rad/s] (≈ 11 500 °/s: six times a gyro's 2 000 °/s full scale; only a numerical guard). */
export const RATE_BOUND = 200;

/** dω/dt = I⁻¹ (τ − ω × (I ω + h ẑ)) */
function wdot(
  I: readonly [number, number, number],
  hz: number,
  tx: number,
  ty: number,
  tz: number,
  wx: number,
  wy: number,
  wz: number,
  out: Float64Array,
): void {
  const lx = I[0] * wx;
  const ly = I[1] * wy;
  const lz = I[2] * wz + hz;
  out[0] = (tx - (wy * lz - wz * ly)) / I[0];
  out[1] = (ty - (wz * lx - wx * lz)) / I[1];
  out[2] = (tz - (wx * ly - wy * lx)) / I[2];
}

/** The rotation matrix (row-major) of a unit quaternion (w, x, y, z): world = R · body. */
export function quatToMatrix(q: ArrayLike<number>, m: Float64Array): Float64Array {
  const w = q[0]!;
  const x = q[1]!;
  const y = q[2]!;
  const z = q[3]!;
  m[0] = 1 - 2 * (y * y + z * z);
  m[1] = 2 * (x * y - w * z);
  m[2] = 2 * (x * z + w * y);
  m[3] = 2 * (x * y + w * z);
  m[4] = 1 - 2 * (x * x + z * z);
  m[5] = 2 * (y * z - w * x);
  m[6] = 2 * (x * z - w * y);
  m[7] = 2 * (y * z + w * x);
  m[8] = 1 - 2 * (x * x + y * y);
  return m;
}

/**
 * One fixed step of `dt` [s]. `duty` holds each motor's ESC duty [0, 1] (the mixer's output, DS1). Mutates `s`.
 */
export function stepDynamics(af: Airframe, s: SimState, duty: ArrayLike<number>, env: SimEnv, dt: number): void {
  quatToMatrix(s.q, R);
  // the air's velocity relative to the drone, in the body frame: Rᵀ (v − wind)
  const ax = s.v[0]! - env.wind[0]!;
  const ay = s.v[1]! - env.wind[1]!;
  const az = s.v[2]! - env.wind[2]!;
  const bx = R[0]! * ax + R[3]! * ay + R[6]! * az;
  const by = R[1]! * ax + R[4]! * ay + R[7]! * az;
  const bz = R[2]! * ax + R[5]! * ay + R[8]! * az;
  const wx = s.w[0]!;
  const wy = s.w[1]!;
  const wz = s.w[2]!;
  fB.fill(0);
  tB.fill(0);
  let hz = 0;
  let iBat = af.auxCurrent;
  const vBat = packVoltage(af, s, duty);
  const rho = env.rho;
  const kRd = af.rotorDrag;
  const kt0 = staticKt(af.prop, rho);
  const disk = (Math.PI * af.prop.diameter * af.prop.diameter) / 4;
  const jr = af.motor.jRotor;
  // spun backwards, the prop blows along −z: the inflow, the thrust, the spin's sense all change sign (rev = 1 forwards)
  const sgn = s.reversed ? -1 : 1;
  const rev = s.reversed && !s.symmetricProps ? af.prop.reverse : 1;
  for (let i = 0; i < af.rotors.length; i++) {
    const r = af.rotors[i]!;
    const dir = sgn * r.dir;
    // the hub's velocity through the air: v + ω × r
    const hx = bx + (wy * r.z - wz * r.y);
    const hy = by + (wz * r.x - wx * r.z);
    const hz2 = bz + (wx * r.y - wy * r.x);
    // (DS7: the inflow its coefficients are read at — the axial speed less the induced speed lost moving edgewise, Glauert)
    const om = s.rotor[i]! > 0 ? s.rotor[i]! : 0;
    const vh = Math.sqrt((kt0 * om * om) / (2 * rho * disk));
    propForces(af.prop, s.rotor[i]!, edgewiseInflow(sgn * hz2, Math.hypot(hx, hy), vh), rho, pOut);
    // (a chipped prop: its blades' share left — thrust and drag torque alike —; broken off, none: the motor spins free)
    const ph = s.propHealth[i] ?? 1;
    // (DS5: the air at this rotor — the ground under it, its own wake, its propwash —, on its thrust; spun backwards, none)
    const air = s.reversed
      ? 1
      : rotorAir(s.air, i, hz2, Math.hypot(hx, hy), env.groundGap?.[i] ?? Infinity, ph * pOut.thrust, af.prop.diameter / 2, rho, dt);
    const thrust = sgn * rev * ph * air * pOut.thrust;
    const u = duty[i] ?? 0;
    stepMotor(af.motor, s.rotor[i]!, Number.isFinite(u) ? u : 0, vBat, rev * ph * pOut.torque, rev * ph * pOut.dqdw, dt, mOut);
    const c = -kRd * (s.rotor[i]! > 0 ? s.rotor[i]! : 0);
    const fx = c * hx;
    const fy = c * hy;
    const fz = thrust;
    fB[0]! += fx;
    fB[1]! += fy;
    fB[2]! += fz;
    tB[0]! += r.y * fz - r.z * fy;
    tB[1]! += r.z * fx - r.x * fz;
    tB[2]! += r.x * fy - r.y * fx - dir * mOut.torque;
    s.rotor[i] = mOut.omega;
    s.current[i] = mOut.current;
    s.thrust[i] = thrust;
    hz += dir * jr * mOut.omega;
    iBat += (u > 0 ? (u < 1 ? u : 1) : 0) * mOut.current;
  }
  addBodyDrag(af.dragAreas, bx, by, bz, rho, fB);
  // Euler's equations, diagonal inertia, the rotors' momentum along z: RK4 with the applied torques held over the step
  let tx = tB[0]!;
  let ty = tB[1]!;
  let tz = tB[2]!;
  if (env.extTorque) {
    tx += env.extTorque[0]!;
    ty += env.extTorque[1]!;
    tz += env.extTorque[2]!;
  }
  const I = af.inertia;
  wdot(I, hz, tx, ty, tz, wx, wy, wz, K1);
  const h2 = 0.5 * dt;
  wdot(I, hz, tx, ty, tz, wx + h2 * K1[0]!, wy + h2 * K1[1]!, wz + h2 * K1[2]!, K2);
  wdot(I, hz, tx, ty, tz, wx + h2 * K2[0]!, wy + h2 * K2[1]!, wz + h2 * K2[2]!, K3);
  wdot(I, hz, tx, ty, tz, wx + dt * K3[0]!, wy + dt * K3[1]!, wz + dt * K3[2]!, K4);
  const s6 = dt / 6;
  let nwx = wx + s6 * (K1[0]! + 2 * K2[0]! + 2 * K3[0]! + K4[0]!);
  let nwy = wy + s6 * (K1[1]! + 2 * K2[1]! + 2 * K3[1]! + K4[1]!);
  let nwz = wz + s6 * (K1[2]! + 2 * K2[2]! + 2 * K3[2]! + K4[2]!);
  const wn = Math.hypot(nwx, nwy, nwz);
  if (!(wn <= RATE_BOUND)) {
    const k = wn > 0 && Number.isFinite(wn) ? RATE_BOUND / wn : 0;
    nwx *= k;
    nwy *= k;
    nwz *= k;
  }
  // the specific force (what an accelerometer reads), body frame
  const m = af.mass;
  s.accel[0] = fB[0]! / m;
  s.accel[1] = fB[1]! / m;
  s.accel[2] = fB[2]! / m;
  // translation, world frame
  let fx = R[0]! * fB[0]! + R[1]! * fB[1]! + R[2]! * fB[2]!;
  let fy = R[3]! * fB[0]! + R[4]! * fB[1]! + R[5]! * fB[2]!;
  let fz = R[6]! * fB[0]! + R[7]! * fB[1]! + R[8]! * fB[2]!;
  if (env.extForce) {
    fx += env.extForce[0]!;
    fy += env.extForce[1]!;
    fz += env.extForce[2]!;
  }
  s.v[0]! += (fx / m) * dt;
  s.v[1]! += (fy / m) * dt;
  s.v[2]! += (fz / m - env.g) * dt;
  s.p[0]! += s.v[0]! * dt;
  s.p[1]! += s.v[1]! * dt;
  s.p[2]! += s.v[2]! * dt;
  // attitude: q ← q ⊗ exp(ω dt / 2), with the new rates
  s.w[0] = nwx;
  s.w[1] = nwy;
  s.w[2] = nwz;
  integrateAttitude(s.q, 0.5 * (wx + nwx), 0.5 * (wy + nwy), 0.5 * (wz + nwz), dt);
  stepBattery(af.battery, s.battery, iBat, dt);
  s.t += dt;
  s.steps++;
}

/** q ← q ⊗ exp(½ ω dt), renormalised (exact for rates held over the step). */
export function integrateAttitude(q: Float64Array, wx: number, wy: number, wz: number, dt: number): void {
  const wn = Math.sqrt(wx * wx + wy * wy + wz * wz);
  const half = 0.5 * wn * dt;
  const c = Math.cos(half);
  const k = wn > 1e-12 ? Math.sin(half) / wn : 0.5 * dt;
  const dx = wx * k;
  const dy = wy * k;
  const dz = wz * k;
  const w0 = q[0]!;
  const x0 = q[1]!;
  const y0 = q[2]!;
  const z0 = q[3]!;
  const w1 = w0 * c - x0 * dx - y0 * dy - z0 * dz;
  const x1 = w0 * dx + x0 * c + y0 * dz - z0 * dy;
  const y1 = w0 * dy - x0 * dz + y0 * c + z0 * dx;
  const z1 = w0 * dz + x0 * dy - y0 * dx + z0 * c;
  const n = Math.hypot(w1, x1, y1, z1) || 1;
  q[0] = w1 / n;
  q[1] = x1 / n;
  q[2] = y1 / n;
  q[3] = z1 / n;
}

/** The duty that holds the drone in a still hover at a given battery voltage [V] (each rotor carries a quarter of the weight). */
export function hoverDuty(af: Airframe, env: SimEnv, vBat: number): { duty: number; omega: number; thrustToWeight: number } {
  const kt = staticKt(af.prop, env.rho);
  const kq = staticKq(af.prop, env.rho);
  const n = af.rotors.length;
  const omega = Math.sqrt((af.mass * env.g) / (n * kt));
  const duty = dutyFor(af.motor, omega, vBat, kq);
  // the full-duty static thrust over the weight
  const wFull = fullOmega(af, env, vBat);
  return { duty, omega, thrustToWeight: (n * kt * wFull * wFull) / (af.mass * env.g) };
}

/** The steady rotor speed at full duty, static [rad/s]. */
export function fullOmega(af: Airframe, env: SimEnv, vBat: number): number {
  const kq = staticKq(af.prop, env.rho);
  const m = af.motor;
  const kt = 60 / (2 * Math.PI * m.kv);
  const a = kq;
  const b = (kt * kt) / m.rm;
  const c = kt * m.i0 - (kt * vBat) / m.rm;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** The drone's kinetic energy [J] (translation and rotation of the frame; the rotors' spin left out). */
export function kineticEnergy(af: Airframe, s: SimState): number {
  const v2 = s.v[0]! ** 2 + s.v[1]! ** 2 + s.v[2]! ** 2;
  const [ixx, iyy, izz] = af.inertia;
  return 0.5 * af.mass * v2 + 0.5 * (ixx * s.w[0]! ** 2 + iyy * s.w[1]! ** 2 + izz * s.w[2]! ** 2);
}

/** The frame's angular momentum in the world frame [N·m·s] (rotors' spin included). */
export function angularMomentumWorld(af: Airframe, s: SimState, out: Float64Array): Float64Array {
  quatToMatrix(s.q, R);
  const [ixx, iyy, izz] = af.inertia;
  let hz = 0;
  for (let i = 0; i < af.rotors.length; i++) hz += af.rotors[i]!.dir * af.motor.jRotor * s.rotor[i]!;
  const lx = ixx * s.w[0]!;
  const ly = iyy * s.w[1]!;
  const lz = izz * s.w[2]! + hz;
  out[0] = R[0]! * lx + R[1]! * ly + R[2]! * lz;
  out[1] = R[3]! * lx + R[4]! * ly + R[5]! * lz;
  out[2] = R[6]! * lx + R[7]! * ly + R[8]! * lz;
  return out;
}

export type { BatteryState };

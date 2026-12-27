// The Space Shuttle's ascent (docs/PLAN-NAVETTE-HELICOPTERES.md, N6a): what pushes it — its two boosters second by second, its three main
// engines from 67 to 109 % —, what it weighs, what the air takes, and the guidance that flies it: under the boosters, the path of NASA's
// reference ascent by the speed; after them, an explicit guidance. NASA's own (PEG) closes the vacuum's equations by hand; this one flies
// the rest of the burn ahead of itself, the engines' limit at 3 g and an engine out included, and corrects its two steering constants until
// the flight ends on the height and the climb wanted, at the speed wanted: the same linear tangent law, the same three conditions.
// Pure, in SI: the air is handed in, the place is a radius and a speed split in climb and horizontal, inertial. The game flies it in
// controller/ (N6b); tests/shuttle-ascent.test.ts flies it against NASA's trajectory.
import { BOOSTERS, FIRST_STAGE, STACK_CA } from "./ascent-data";

/** the nozzles' exits [m²]: a booster's (3.80 m across), a main engine's (2.30 m) */
export const NOZZLE = { booster: 11.34, engine: 4.168 };
/** the area the coefficients are over: the orbiter's wing [m²] */
export const SREF = 249.9;
/** the masses [kg]: a booster burnt out; the tank empty, its propellant loaded, what is left in it and in the lines at the cut-off */
export const MASS = { booster: 79_000, tank: 26_500, propellant: 735_600, left: 9_000 };
/** a main engine at 100 % in vacuum: its thrust [N], its flow [kg/s] (the report's 109 %, brought back) */
export const ENGINE = { thrust: 6836e3 / 3 / 1.09, flow: 1531 / 3 / 1.09, min: 67, max: 109 };
/** the boosters go this long after their ignition [s] */
export const BOOST_S = 120.5;
/** the ascent's acceleration limit [m/s²] */
export const G_LIMIT = 3 * 9.80665;

const MU = 3.986004418e14;
const RAD = Math.PI / 180;

function table(t: readonly (readonly number[])[], x: number, k: number): number {
  if (x <= t[0]![0]!) return t[0]![k]!;
  for (let i = 1; i < t.length; i++) {
    const b = t[i]!;
    if (x > b[0]!) continue;
    const a = t[i - 1]!;
    return a[k]! + ((b[k]! - a[k]!) * (x - a[0]!)) / (b[0]! - a[0]!);
  }
  return t.at(-1)![k]!;
}

export interface Air {
  /** pressure [Pa], density [kg/m³], speed of sound [m/s] */
  p: number;
  rho: number;
  a: number;
}
/** The US Standard Atmosphere 1976 at a height over the sea [m], thinned out above 85 km: the report's trajectory was flown in one like it. */
export function us76(h: number): Air {
  const L = [
    [0, 288.15, 101325, -6.5e-3],
    [11000, 216.65, 22632.1, 0],
    [20000, 216.65, 5474.89, 1e-3],
    [32000, 228.65, 868.019, 2.8e-3],
    [47000, 270.65, 110.906, 0],
    [51000, 270.65, 66.9389, -2.8e-3],
    [71000, 214.65, 3.95642, -2e-3],
  ] as const;
  const R = 287.053;
  const H = (6356766 * h) / (6356766 + h);
  if (H > 84852) {
    const p = 0.3734 * Math.exp(-(H - 84852) / 5800);
    return { p, rho: p / (R * 187), a: 274 };
  }
  let b: (typeof L)[number] = L[0];
  for (const x of L) if (H >= x[0]) b = x;
  const T = b[1] + b[3] * (H - b[0]);
  const p = b[2] * (b[3] === 0 ? Math.exp((-9.80665 * (H - b[0])) / (R * b[1])) : (b[1] / T) ** (9.80665 / (R * b[3])));
  return { p, rho: p / (R * T), a: Math.sqrt(1.4 * R * T) };
}

/** Both boosters `t` seconds after their ignition, against the pressure outside: their thrust [N], their flow [kg/s]. */
export function boosters(t: number, p: number): { F: number; flow: number } {
  if (t <= 0 || t >= BOOST_S) return { F: 0, flow: 0 };
  return { F: Math.max(0, table(BOOSTERS, t, 1) * 1000 - p * 2 * NOZZLE.booster), flow: table(BOOSTERS, t, 2) };
}
/** `n` main engines at a power [%]. */
export function mainEngines(power: number, p: number, n = 3): { F: number; flow: number } {
  if (power <= 0 || n <= 0) return { F: 0, flow: 0 };
  return { F: n * Math.max(0, (ENGINE.thrust * power) / 100 - p * NOZZLE.engine), flow: (n * ENGINE.flow * power) / 100 };
}
/** The stack's drag [N] at a speed through the air [m/s]. */
export const stackDrag = (v: number, air: Air) => 0.5 * air.rho * v * v * SREF * table(STACK_CA, v / air.a, 1);

/** The power flown [%]: `power` but in the « bucket » about the greatest dynamic pressure, and never more than 3 g. `t` from the lift-off. */
export function throttle(t: number, mass: number, power = 104.5, n = 3): number {
  const bucket = t < 39 || t > 69 ? power : Math.max(71, t < 54 ? power - 7.6 * (t - 39) : power - 7.6 * (69 - t));
  const limit = (100 * mass * G_LIMIT) / (n * ENGINE.thrust);
  return t < BOOST_S ? bucket : Math.min(power, Math.max(ENGINE.min, limit));
}

/** Where it is: its distance to the Earth's centre [m], its climb and its horizontal speed, inertial [m/s], its mass [kg]. */
export interface State {
  r: number;
  vr: number;
  vt: number;
  m: number;
}
/** What the cut-off must meet. */
export interface Cutoff {
  r: number;
  vr: number;
  vt: number;
}
/** The cut-off at a radius, climbing, on the orbit of these apsides [m, from the Earth's centre]. */
export function cutoffFor(r: number, apogee: number, perigee: number): Cutoff {
  const a = (apogee + perigee) / 2,
    e = (apogee - perigee) / (apogee + perigee);
  const v2 = MU * (2 / r - 1 / a),
    vt = Math.sqrt(MU * a * (1 - e * e)) / r;
  return { r, vt, vr: Math.sqrt(Math.max(0, v2 - vt * vt)) };
}

const RE = 6_378_137;
const J2 = 1.08263e-3;
/** The next high point of an orbit about the flattened Earth [m from its centre], flown from a place and a velocity (inertial, SI), `pole` its
 *  axis: up to 15 km from the two-body one, by the orbit's tilt and where it is begun. */
export function highPoint(x: readonly number[], v: readonly number[], pole: readonly number[]): number {
  const acc = (q: readonly number[]) => {
    const r2 = q[0]! ** 2 + q[1]! ** 2 + q[2]! ** 2,
      r = Math.sqrt(r2),
      z = q[0]! * pole[0]! + q[1]! * pole[1]! + q[2]! * pole[2]!,
      k = (1.5 * J2 * MU * RE * RE) / (r2 * r2 * r),
      f = -MU / (r2 * r) + k * ((5 * z * z) / r2 - 1);
    return [0, 1, 2].map((i) => f * q[i]! - 2 * k * z * pole[i]!);
  };
  let p = [...x],
    u = [...v],
    a = acc(p),
    top = 0;
  const dt = 10;
  for (let t = 0; t < 8000; t += dt) {
    u = u.map((c, i) => c + (a[i]! * dt) / 2);
    p = p.map((c, i) => c + u[i]! * dt);
    a = acc(p);
    u = u.map((c, i) => c + (a[i]! * dt) / 2);
    const r = Math.hypot(...p);
    if (r < top && t > 300) break;
    top = Math.max(top, r);
  }
  return top;
}

const pull = (F: number, th: number, s: State) => ({
  r: (F / s.m) * Math.sin(th) - MU / (s.r * s.r) + (s.vt * s.vt) / s.r,
  t: (F / s.m) * Math.cos(th) - (s.vr * s.vt) / s.r,
});

/** The steering after the boosters: the thrust's slope over the horizon a, how it changes b [1/s], the seconds left. */
export interface Steer {
  a: number;
  b: number;
  left: number;
}
export interface Engines {
  power: number;
  n: number;
}
/** The rest of the burn flown ahead in vacuum on tan θ = a + b t, to the horizontal speed wanted (midpoint steps of 4 s). */
export function flyAhead(
  from: State,
  a: number,
  b: number,
  vt: number,
  e: Engines,
  see?: (s: State, dt: number) => void,
): { end: State; left: number } {
  const s = { ...from };
  let t = 0;
  while (t < 900) {
    const E = mainEngines(throttle(1e3, s.m, e.power, e.n), 0, e.n);
    let dt = 4;
    const k = pull(E.F, Math.atan(a + (b * dt) / 2 + b * t), s);
    if (k.t <= 0) break;
    const last = s.vt + k.t * dt >= vt;
    if (last) dt = Math.max(0, (vt - s.vt) / k.t);
    const mid: State = { r: s.r + (s.vr * dt) / 2, vr: s.vr + (k.r * dt) / 2, vt: s.vt + (k.t * dt) / 2, m: s.m - (E.flow * dt) / 2 };
    const E2 = mainEngines(throttle(1e3, mid.m, e.power, e.n), 0, e.n);
    const q = pull(E2.F, Math.atan(a + b * (t + dt / 2)), mid);
    s.r += mid.vr * dt;
    s.vr += q.r * dt;
    s.vt += q.t * dt;
    s.m -= E2.flow * dt;
    t += dt;
    see?.(s, dt);
    if (last) break;
  }
  return { end: s, left: t };
}
/** The steering corrected for where it is now. Near the end the height can no longer be moved: only the climb is met, then nothing. */
export function steer(s: State, to: Cutoff, g: Steer, e: Engines): Steer {
  let { a, b, left } = g;
  for (let i = 0; i < 6; i++) {
    const at = (x: number, y: number) => {
      const o = flyAhead(s, x, y, to.vt, e);
      return { h: o.end.r - to.r, c: o.end.vr - to.vr, left: o.left };
    };
    const o = at(a, b);
    left = o.left;
    if (left < 5) break;
    if (Math.abs(o.c) < 0.05 && (left < 40 || Math.abs(o.h) < 5)) break;
    const da = 1e-3,
      A = at(a + da, b);
    if (left < 40) {
      a -= clamp((o.c * da) / (A.c - o.c), 0.05);
      continue;
    }
    const db = 1e-3 / left,
      B = at(a, b + db);
    const [ha, hb, ca, cb] = [(A.h - o.h) / da, (B.h - o.h) / db, (A.c - o.c) / da, (B.c - o.c) / db];
    const det = ha * cb - hb * ca;
    if (Math.abs(det) < 1e-9) break;
    a += clamp((o.c * hb - o.h * cb) / det, 0.3);
    b += clamp((o.h * ca - o.c * ha) / det, 0.3 / left);
  }
  return { a, b, left };
}
const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x));

/** Under the boosters: the thrust's angle over the horizon [rad] for a speed over the ground [m/s] on a path at `path` [rad] — straight up
 *  off the pad, then NASA's reference path by the speed, what strays from it brought back. */
export function firstStage(v: number, path: number): number {
  if (v < FIRST_STAGE[0]![0]!) return Math.PI / 2;
  const want = table(FIRST_STAGE, v, 1) * RAD;
  return want + clamp(4 * (want - path), 8 * RAD);
}

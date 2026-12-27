import { H145 } from "./h145";
import { freshHeli, type HeliIn, type HeliMachine, type HeliOut, type HeliState, stepHeli, type V3 } from "./machine";

// The balance of a helicopter in a steady flight (docs/PLAN-NAVETTE-HELICOPTERES.md, H0): the controls and the attitude that leave it no
// acceleration at a speed, a rate of climb, a mass, in an air. Used where a flight begins in the air and by the tests that hold the model
// against the published figures.

const G = 9.80665;

export interface Steady {
  /** which helicopter (none: the H145) */
  machine?: HeliMachine;
  mass: number;
  rho: number;
  a: number;
  /** its speed ahead, its climb [m/s] */
  ahead: number;
  climb: number;
  /** the centre of gravity over the ground [m] (none: far from it) */
  height?: number;
  engines?: readonly [boolean, boolean];
}
export interface Trim {
  collective: number;
  fore: number;
  left: number;
  pedal: number;
  /** nose down, left side up [rad] */
  pitch: number;
  roll: number;
  out: HeliOut;
  state: HeliState;
  /** the accelerations left [m/s², rad/s²], the worst */
  rest: number;
}

const DT = 1 / 60;
/** `n` steps in the asked flight, the rotor's speed held: what it settles to */
function settle(s: Steady, u: readonly number[], X: HeliState, n: number): { out: HeliOut; res: number[] } {
  const [collective, fore, left, pedal, pitch, roll] = u as [number, number, number, number, number, number];
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  // the world's vector (ahead, left, up) in the craft's axes: turned nose down by `pitch`, then its left side up by `roll`
  const body = (x: number, z: number): V3 => {
    const bx = x * cp - z * sp;
    const bz = x * sp + z * cp;
    return [bx, bz * sr, bz * cr];
  };
  const vel = body(s.ahead, s.climb);
  const i: HeliIn = {
    ...{ dt: DT, rho: s.rho, a: s.a, mass: s.mass, vel, rate: [0, 0, 0], collective, fore, left, pedal },
    ...{ height: s.height ?? Number.POSITIVE_INFINITY, engines: s.engines ?? [true, true] },
  };
  const M = s.machine ?? H145;
  let out!: HeliOut;
  for (let k = 0; k < n; k++) {
    X.rotor.omega = M.main.omega;
    out = stepHeli(X, i, M);
  }
  const g = body(0, -G);
  const f = out.force.map((x, k) => x / s.mass + g[k]!);
  return { out, res: [...f, ...out.moment.map((x, k) => x / M.inertia[k]!)] };
}

/** The balance — from `from`, a flight near it, or by way of a hover, then of the flight level. Null: none found (it cannot fly so). */
export function trimHeli(s: Steady, from?: Trim | null): Trim | null {
  if (from) return newton(s, from);
  let t = newton({ ...s, ahead: 0, climb: 0 }, null);
  const n = Math.max(1, Math.ceil(Math.max(s.ahead / 15, Math.abs(s.climb) / 4)));
  for (let k = 1; k <= n && t && (s.ahead || s.climb); k++) t = newton({ ...s, ahead: (s.ahead * k) / n, climb: (s.climb * k) / n }, t);
  return t;
}
function newton(s: Steady, from: Trim | null): Trim | null {
  const M = s.machine ?? H145;
  const u = from
    ? [from.collective, from.fore, from.left, from.pedal, from.pitch, from.roll]
    : [0.5, 0.1, 0, 0.6 * M.turn, 0, 0.04 * M.turn];
  const X = from ? structuredClone(from.state) : freshHeli(M);
  let at = settle(s, u, X, 90);
  for (let k = 0; k < 25; k++) {
    const worst = Math.max(...at.res.map(Math.abs));
    if (worst < 2e-3) {
      const [collective, fore, left, pedal, pitch, roll] = u as [number, number, number, number, number, number];
      return { collective, fore, left, pedal, pitch, roll, out: at.out, state: X, rest: worst };
    }
    const J: number[][] = u.map((_, c) => {
      const w = [...u];
      w[c]! += 0.004;
      return settle(s, w, structuredClone(X), 60).res.map((x, r) => (x - at.res[r]!) / 0.004);
    });
    const step = solve(J, at.res);
    if (!step) return null;
    const big = Math.max(...step.map(Math.abs));
    const part = Math.min(1, 0.25 / big);
    for (let c = 0; c < 6; c++) u[c]! -= step[c]! * part;
    if (u[0]! < -0.2 || u[0]! > 1.6 || !u.every(Number.isFinite)) return null;
    at = settle(s, u, X, 60);
  }
  return null;
}
/** J (by columns)·x = b, by elimination */
function solve(J: number[][], b: number[]): number[] | null {
  const n = b.length;
  const A = b.map((y, r) => [...J.map((c) => c[r]!), y]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    [A[c], A[p]] = [A[p]!, A[c]!];
    const d = A[c]![c]!;
    if (Math.abs(d) < 1e-9) return null;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / d;
      for (let k = c; k <= n; k++) A[r]![k]! -= f * A[c]![k]!;
    }
  }
  return A.map((r, k) => r[n]! / r[k]!);
}

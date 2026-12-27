import type { V3 } from "./machine";

// What hangs under a helicopter (docs/PLAN-NAVETTE-HELICOPTERES.md, H5): a load on a line — the belly hook's sling, the hoist's cable —, a mass
// swinging at its end in the wind, in the rotor's wash, dragged on the ground; its pull on the craft where the line is made fast. The hoist
// reels its cable; the line opened, the load falls and stays where it fell. Pure: stepped with the flight, in its local frame.
// Sources: Airbus, H145 — cargo hook 1 600 kg; hoist 272 kg, 90 m of cable, 1 m/s (Goodrich 44301 family).

/** (where the hook is, what it bears: each machine's — machine.ts) */
export const HOOK = { at: [0.05, 0, -1.12] as V3, most: 1600, line: 10 };
/** the hoist's arm, over the right sliding door */
export const HOIST = { at: [0.75, -1.5, 0.75] as V3, most: 272, cable: 90, speed: 1, stowed: 1.1 };
/** how a line stretches: its load's own beat on it [rad/s], its damping */
const BEAT = 12;
const DAMP = 0.35;
/** a load's rubbing on the ground */
const MU = 0.6;

export type LoadKind = "crate" | "bucket" | "rescuer" | "survivor" | "hook";
export interface LoadDef {
  mass: number;
  /** its drag's area [m²], its height from the line's end to its foot [m] */
  area: number;
  foot: number;
}
export const LOADS: Record<LoadKind, LoadDef> = {
  crate: { mass: 600, area: 1.6, foot: 2.1 },
  bucket: { mass: 900, area: 1.5, foot: 1.9 },
  rescuer: { mass: 95, area: 0.7, foot: 1.95 },
  survivor: { mass: 180, area: 1.1, foot: 1.95 },
  // (the bare hook, its ball)
  hook: { mass: 9, area: 0.03, foot: 0.35 },
};

export interface Line {
  /** made fast here on the craft (ahead, left, up of its centre of gravity) [m] */
  at: V3;
  kind: LoadKind;
  /** its length now, asked [m] */
  length: number;
  asked: number;
  /** the line's end: from the craft's centre of gravity, its velocity, both in the local frame (east, north, up) */
  r: V3;
  v: V3;
  /** its pull [N]; the load on the ground */
  pull: number;
  down: boolean;
  /** let go: it falls, then lies */
  free: boolean;
}

/** A load hung under the craft, `R` its axes (row-major body → local), `v` its velocity: at rest below. */
export function hang(kind: LoadKind, at: V3, length: number, R: ArrayLike<number>, v: ArrayLike<number>): Line {
  const o = toLocal(R, at);
  return {
    ...{ at, kind, length, asked: length, r: [o[0], o[1], o[2] - length], v: [v[0]!, v[1]!, v[2]!] },
    ...{ pull: 0, down: false, free: false },
  };
}
const toLocal = (R: ArrayLike<number>, b: V3): V3 => [
  R[0]! * b[0] + R[1]! * b[1] + R[2]! * b[2],
  R[3]! * b[0] + R[4]! * b[1] + R[5]! * b[2],
  R[6]! * b[0] + R[7]! * b[1] + R[8]! * b[2],
];

export interface LineIn {
  dt: number;
  /** the craft: its place, its velocity, its axes, its turn rates (body) */
  p: ArrayLike<number>;
  v: ArrayLike<number>;
  R: ArrayLike<number>;
  w: ArrayLike<number>;
  wind: ArrayLike<number>;
  rho: number;
  g: number;
  /** the rotor's wash under it [m/s] */
  wash: number;
  /** the ground's height at a place of the local frame [m]; null: not known */
  ground: (e: number, n: number) => number | null;
}
/** One step: the load moved, its pull and its turning put on the craft (`F` local, `M` body). */
export function stepLine(L: Line, i: LineIn, F: Float64Array | number[], M: Float64Array | number[]): void {
  const { dt, R } = i;
  const D = LOADS[L.kind];
  // ---- the reel
  if (!L.free) L.length += Math.min(Math.max(L.asked - L.length, -HOIST.speed * dt), HOIST.speed * dt);
  const o = toLocal(R, L.at);
  const cb: V3 = [i.w[1]! * L.at[2] - i.w[2]! * L.at[1], i.w[2]! * L.at[0] - i.w[0]! * L.at[2], i.w[0]! * L.at[1] - i.w[1]! * L.at[0]];
  const turn = toLocal(R, cb);
  const d: V3 = [L.r[0] - o[0], L.r[1] - o[1], L.r[2] - o[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  const f: V3 = [0, 0, -D.mass * i.g];
  // ---- the line: it only pulls
  L.pull = 0;
  if (!L.free && l > L.length && l > 1e-6) {
    const n: V3 = [d[0] / l, d[1] / l, d[2] / l];
    const out = [0, 1, 2].reduce((s, k) => s + (L.v[k]! - i.v[k]! - turn[k]!) * n[k]!, 0);
    L.pull = Math.max(D.mass * (BEAT * BEAT * (l - L.length) + 2 * DAMP * BEAT * out), 0);
    const P: V3 = [n[0] * L.pull, n[1] * L.pull, n[2] * L.pull];
    for (let k = 0; k < 3; k++) {
      f[k] = f[k]! - P[k]!;
      F[k] = F[k]! + P[k]!;
    }
    const T: V3 = [o[1] * P[2] - o[2] * P[1], o[2] * P[0] - o[0] * P[2], o[0] * P[1] - o[1] * P[0]];
    for (let k = 0; k < 3; k++) M[k] = M[k]! + R[k]! * T[0] + R[3 + k]! * T[1] + R[6 + k]! * T[2];
  }
  // ---- the air: the wind, the wash fading below and out of the disc
  const aside = Math.hypot(L.r[0], L.r[1]);
  const wash = i.wash * Math.exp(-((aside / 5.4) ** 2)) * Math.min(1, 14 / Math.max(-L.r[2], 1));
  const a: V3 = [L.v[0] - i.wind[0]!, L.v[1] - i.wind[1]!, L.v[2] - i.wind[2]! + wash];
  const q = 0.5 * i.rho * D.area * Math.hypot(a[0], a[1], a[2]);
  for (let k = 0; k < 3; k++) f[k] = f[k]! - q * a[k]!;
  // ---- the ground under its foot
  const e = i.p[0]! + L.r[0],
    n = i.p[1]! + L.r[1];
  const h = i.ground(e, n);
  const deep = h === null ? 0 : h + D.foot - (i.p[2]! + L.r[2]);
  L.down = deep > 0;
  if (L.down) {
    const N = Math.max(D.mass * (30 * 30 * Math.min(deep, 0.5) - 2 * 0.8 * 30 * L.v[2]), 0);
    f[2] += N;
    const s = Math.hypot(L.v[0], L.v[1]);
    // (its rubbing: never more than what stops it)
    const rub = s > 1e-6 ? Math.min((MU * N) / s, D.mass / dt) : 0;
    f[0] -= rub * L.v[0];
    f[1] -= rub * L.v[1];
  }
  for (let k = 0; k < 3; k++) L.v[k] = L.v[k]! + (f[k]! / D.mass) * dt;
  // (its place kept from the craft's own, which moves too)
  for (let k = 0; k < 3; k++) L.r[k] = L.r[k]! + (L.v[k]! - i.v[k]!) * dt;
}
/** the line's lean from the plumb line [°] */
export const lean = (L: Line, R: ArrayLike<number>) => {
  const o = toLocal(R, L.at);
  return (Math.atan2(Math.hypot(L.r[0] - o[0], L.r[1] - o[1]), Math.max(o[2] - L.r[2], 1e-3)) * 180) / Math.PI;
};

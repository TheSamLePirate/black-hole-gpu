// SOHO's launch, from pad 36B to its parking orbit: where the rocket was, how it stood, what it weighed, what it had dropped — a function
// of the date alone, as the probe's own orbit (system/soho.ts, which goes on from its last instant): the visit pauses, goes back, leaps.
//
// Read from assets/soho/ascent.bin (scripts/build-soho-orbit.ts, flown by scripts/soho/ascent.ts): states every half second then every
// second, on the Earth's own axes [m] — the rocket stands on its pad to the millimetre —, a cubic between two; the four Castors, the
// booster package, the fairing's halves and the empty Atlas followed a minute each. The rocket's point is the probe's origin
// (soho/atlas.ts stationX), so that nothing leaps when the orbit takes over.
//
// The file: "SOHA", u32 version 1, u32 knots, u32 pieces; 7 f64 events [s] (beco, package, fairing, seco, part, mes1, meco1); the orbit's
// plane at the cut-off (its normal, home axes) 3 f64; the roll on the pad, the second burn's thrust up and aside of the way [rad] 3 f64; per
// knot f64 t, f64 × 3 place, f32 × 3 speed over the ground, f32 × 3 nose, f32 mass [kg], acceleration [g], wind's pressure [Pa], height over the
// sea [m]; per piece u32 its id, u32 states, f64 its first instant, f64 their step, then f64 × 3 place, f32 × 3 speed.

import { cross, dot, lin, unit } from "../math/vec3";
import type { Vec3 } from "../physics";
import { castor, SEQUENCE } from "../soho/atlas";
import { bodyAxes, M_METRES, M_SECONDS, solarBody, solarState, utcOf } from "./solar";

export const LAUNCH_MS = Date.parse("1995-12-02T08:08:00.859Z");
/** It is shown standing from here on: its service tower rolled back [ms] */
export const PAD_FROM_MS = LAUNCH_MS - 3 * 3600e3;

export const PIECES = ["castor0", "castor1", "castor2", "castor3", "package", "fairingP", "fairingM", "atlas"] as const;
export type Piece = (typeof PIECES)[number];
/** The probe is still inside its fairing at that date */
export const underFairing = (ms: number) => {
  const e = launchEvents();
  return !!e && ms < LAUNCH_MS + e.fairing * 1e3;
};
export type LaunchEvent = "beco" | "package" | "fairing" | "seco" | "part" | "mes1" | "meco1";
const EVENTS: LaunchEvent[] = ["beco", "package", "fairing", "seco", "part", "mes1", "meco1"];
/** How each piece turns once it is let go: about which of its axes (the probe's frame), how fast [rad/s], about which station and offsets [m];
 *  figures of the eye: no source gives them */
export const TUMBLE: Record<Piece, { axis: Vec3; rate: number; at: Vec3 }> = {
  castor0: { axis: [0, 1, 0.1], rate: 0.9, at: [-31.3, 0.76, 2.09] },
  castor1: { axis: [0, 1, -0.1], rate: 0.8, at: [-31.3, -0.76, 2.09] },
  castor2: { axis: [0, -1, 0.1], rate: 0.85, at: [-31.3, -0.76, -2.09] },
  castor3: { axis: [0, -1, -0.1], rate: 0.95, at: [-31.3, 0.76, -2.09] },
  package: { axis: [0.1, 0.2, 1], rate: 0.05, at: [-35.4, 0, 0] },
  fairingP: { axis: [0, 0, 1], rate: 0.42, at: [1.8, 1, 0] },
  fairingM: { axis: [0, 0, -1], rate: 0.42, at: [1.8, -1, 0] },
  atlas: { axis: [0, 0.3, 1], rate: 0.012, at: [-21, 0, 0] },
};
type Axes = [Vec3, Vec3, Vec3];

const HEAD = 16 + 8 * 13;
const KNOT = 72;
const PSTATE = 36;
export const ASCENT_LAYOUT = { HEAD, KNOT, PSTATE, EVENTS };

interface File {
  d: DataView;
  n: number;
  ev: Record<LaunchEvent, number>;
  plane: Vec3;
  roll: number;
  up: number;
  aside: number;
  end: number;
  pieces: Map<Piece, { from: number; step: number; n: number; at: number }>;
}
let file: File | null = null;
let hint = 0;

export function addSohoAscent(buf: ArrayBuffer) {
  const d = new DataView(buf);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "SOHA" || d.getUint32(4, true) !== 1) throw new Error("not SOHO's ascent");
  const n = d.getUint32(8, true);
  const f = (i: number) => d.getFloat64(16 + 8 * i, true);
  const ev = Object.fromEntries(EVENTS.map((k, i) => [k, f(i)])) as Record<LaunchEvent, number>;
  const pieces: File["pieces"] = new Map();
  let o = HEAD + n * KNOT;
  for (let i = 0; i < d.getUint32(12, true); i++) {
    const m = d.getUint32(o + 4, true);
    pieces.set(PIECES[d.getUint32(o, true)]!, { n: m, from: d.getFloat64(o + 8, true), step: d.getFloat64(o + 16, true), at: o + 24 });
    o += 24 + m * PSTATE;
  }
  file = {
    d,
    n,
    ev,
    plane: [f(7), f(8), f(9)],
    roll: f(10),
    up: f(11),
    aside: f(12),
    end: d.getFloat64(HEAD + (n - 1) * KNOT, true),
    pieces,
  };
  hint = 0;
}
let loading: Promise<void> | null = null;
/** Fetches the ascent once; resolves when it is in (or failed: the probe is then not shown before its orbit). */
export function loadSohoAscent(url: string, get: (u: string) => Promise<Response> = fetch): Promise<void> {
  loading ??= get(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url}: ${r.status}`))))
    .then(addSohoAscent)
    .catch((e) => {
      loading = null;
      console.warn("SOHO's ascent unavailable:", e);
    });
  return loading;
}
export const sohoAscentLoaded = () => !!file;
/** The flight's computed instants [s from the lift-off]; null before the file is in */
export const launchEvents = () => file?.ev ?? null;
/** The second burn's thrust, up and aside of the way [rad] */
export const secondBurn = () => (file ? { up: file.up, aside: file.aside } : { up: 0, aside: 0 });

/** The rocket's axes for its nose n, `t` seconds from the lift-off: x its nose, z its back to the ground in flight (the umbilicals' side), turned
 *  to its tower on the pad and until its roll, y out of the side with the emblem. */
export function rocketAxes(n: Vec3, plane: Vec3, roll: number, t: number): Axes {
  const z0 = unit(cross(n, plane));
  const x = Math.min(1, Math.max(0, (t - 2) / 10));
  const a = roll * (1 - x * x * (3 - 2 * x));
  const y0 = cross(z0, n);
  const z = lin(z0, Math.cos(a), y0, Math.sin(a));
  return [n, cross(z, n), z];
}

const hermite = (p: number, q: number, u: number, v: number, h: number, x: number) => {
  const y = 1 - x;
  return (1 + 2 * x) * y * y * p + x * y * y * h * u + x * x * (3 - 2 * x) * q + x * x * (x - 1) * h * v;
};
const slope = (p: number, q: number, u: number, v: number, h: number, x: number) =>
  ((6 * x * x - 6 * x) * (p - q)) / h + (3 * x * x - 4 * x + 1) * u + (3 * x * x - 2 * x) * v;

const OMEGA = 7.292115e-5;
const M_S = M_METRES / M_SECONDS;
/** A place on the Earth's axes [m] and a speed over its ground [m/s], in the home frame [M, c] */
export function onEarth(q: Vec3, v: Vec3, t: number): { X: Vec3; V: Vec3 } {
  const A = bodyAxes(solarBody("earth")!, t);
  const E = solarState("earth", t);
  const u: Vec3 = [v[0] - OMEGA * q[1], v[1] + OMEGA * q[0], v[2]];
  const X: Vec3 = [0, 0, 0];
  const V: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    X[i] = E.pos[i]! + (A[0][i]! * q[0] + A[1][i]! * q[1] + A[2][i]! * q[2]) / M_METRES;
    V[i] = E.vel[i]! + (A[0][i]! * u[0] + A[1][i]! * u[1] + A[2][i]! * u[2]) / M_S;
  }
  return { X, V };
}

export interface RocketState {
  X: Vec3;
  V: Vec3;
  axes: Axes;
  /** seconds from the lift-off */
  t: number;
  /** its mass [kg], its acceleration felt [g], the wind's pressure [Pa], its height over the sea [m], its speed over the ground [m/s] */
  mass: number;
  g: number;
  q: number;
  h: number;
  speed: number;
}
/** The rocket at the scene's time t [M], from its pad to its parking orbit; null out of it, or before the file is in. */
export function rocketState(time: number): RocketState | null {
  const f = file;
  if (!f) return null;
  const ms = utcOf(time);
  if (ms < PAD_FROM_MS) return null;
  const t = (ms - LAUNCH_MS) / 1e3;
  if (t > f.end) return null;
  const { d } = f;
  const at = (i: number) => d.getFloat64(HEAD + i * KNOT, true);
  if (!(at(hint) <= t && (hint + 1 >= f.n || t < at(hint + 1)))) {
    let a = 0;
    let b = f.n - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (at(m) <= t) a = m;
      else b = m;
    }
    hint = a;
  }
  const held = t <= 0;
  const o = HEAD + Math.min(hint, f.n - 2) * KNOT;
  const h = d.getFloat64(o + KNOT, true) - d.getFloat64(o, true);
  const x = held ? 0 : (t - d.getFloat64(o, true)) / h;
  const q: Vec3 = [0, 0, 0];
  const v: Vec3 = [0, 0, 0];
  const n: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const p0 = d.getFloat64(o + 8 + 8 * k, true);
    const p1 = d.getFloat64(o + KNOT + 8 + 8 * k, true);
    const v0 = d.getFloat32(o + 32 + 4 * k, true);
    const v1 = d.getFloat32(o + KNOT + 32 + 4 * k, true);
    q[k] = held ? p0 : hermite(p0, p1, v0, v1, h, x);
    v[k] = held ? 0 : slope(p0, p1, v0, v1, h, x);
    n[k] = d.getFloat32(o + 44 + 4 * k, true) * (1 - x) + d.getFloat32(o + KNOT + 44 + 4 * k, true) * x;
  }
  const num = (k: number) => d.getFloat32(o + 56 + 4 * k, true) * (1 - x) + d.getFloat32(o + KNOT + 56 + 4 * k, true) * x;
  const A = bodyAxes(solarBody("earth")!, time);
  const nose = unit([0, 1, 2].map((i) => A[0][i]! * n[0] + A[1][i]! * n[1] + A[2][i]! * n[2]) as Vec3);
  // (held: it turns with the ground, the plane its roll is counted from too)
  let plane = f.plane;
  if (held) {
    const L = bodyAxes(solarBody("earth")!, time - t / M_SECONDS);
    const p = L.map((a) => dot(a, f.plane));
    plane = [0, 1, 2].map((i) => A[0][i]! * p[0]! + A[1][i]! * p[1]! + A[2][i]! * p[2]!) as Vec3;
  }
  return {
    ...onEarth(q, v, time),
    axes: rocketAxes(nose, plane, f.roll, t),
    t,
    mass: num(0),
    g: held ? 1 : num(1),
    q: held ? 0 : num(2),
    h: num(3),
    speed: Math.hypot(v[0], v[1], v[2]),
  };
}

/** When each piece is let go [s from the lift-off] */
export function dropAt(p: Piece): number {
  const e = file?.ev;
  if (p === "castor0" || p === "castor2") return SEQUENCE.drop12;
  if (p === "castor1" || p === "castor3") return SEQUENCE.drop34;
  if (!e) return Number.POSITIVE_INFINITY;
  return p === "package" ? e.package : p === "atlas" ? e.part : e.fairing;
}
export interface PieceState {
  /** its place in the home frame [M]: its frame's origin, as the rocket's */
  X: Vec3;
  axes: Axes;
}
/** A piece let go, at the scene's time; null while it is held, or once out of sight (a minute). */
export function pieceState(p: Piece, time: number): PieceState | null {
  const P = file?.pieces.get(p);
  if (!P || !file) return null;
  const t = (utcOf(time) - LAUNCH_MS) / 1e3;
  const s = (t - P.from) / P.step;
  if (!(s >= 0) || s > P.n - 1) return null;
  const { d } = file;
  const i = Math.min(P.n - 2, Math.floor(s));
  const o = P.at + i * PSTATE;
  const q = [0, 1, 2].map((k) =>
    hermite(
      d.getFloat64(o + 8 * k, true),
      d.getFloat64(o + PSTATE + 8 * k, true),
      d.getFloat32(o + 24 + 4 * k, true),
      d.getFloat32(o + PSTATE + 24 + 4 * k, true),
      P.step,
      s - i,
    ),
  ) as Vec3;
  // (its axes: the rocket's as it was let go, turned about its own)
  const R = rocketState(time + (P.from - t) / M_SECONDS + 1e-9);
  if (!R) return null;
  const T = TUMBLE[p];
  const ax = unit(T.axis);
  const a = T.rate * (t - P.from);
  const [c, sn] = [Math.cos(a), Math.sin(a)];
  // (Rodrigues, on the piece's own axes; then out to the home frame)
  const own = (v: Vec3): Vec3 => {
    const k = (ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2]) * (1 - c);
    const w = cross(ax, v);
    return [v[0] * c + w[0] * sn + ax[0] * k, v[1] * c + w[1] * sn + ax[1] * k, v[2] * c + w[2] * sn + ax[2] * k];
  };
  const out = (v: Vec3): Vec3 => [0, 1, 2].map((j) => R.axes[0][j]! * v[0] + R.axes[1][j]! * v[1] + R.axes[2][j]! * v[2]) as Vec3;
  const axes: Axes = [out(own([1, 0, 0])), out(own([0, 1, 0])), out(own([0, 0, 1]))];
  const C = onEarth(q, [0, 0, 0], time).X;
  const X = [0, 1, 2].map((j) => C[j]! - (axes[0][j]! * T.at[0] + axes[1][j]! * T.at[1] + axes[2][j]! * T.at[2]) / M_METRES) as Vec3;
  return { X, axes };
}

/** How hard each engine pushes, 0…1, `t` seconds from the lift-off: the two boosters, the sustainer, the four Castors, the Centaur. */
export function engineLevels(t: number): {
  booster: number;
  sustainer: number;
  castors: [number, number, number, number];
  centaur: number;
} {
  const e = file?.ev;
  const rise = (x: number, d: number) => Math.min(1, Math.max(0, x / d));
  const first = castor(t - SEQUENCE.castor12);
  const second = castor(t - SEQUENCE.castor34);
  const lit = rise(t - SEQUENCE.engines, 1.4);
  const off = (at: number | undefined) => (at === undefined ? 1 : 1 - rise(t - at, 0.4));
  return {
    booster: lit * off(e?.beco),
    sustainer: lit * off(e?.seco),
    castors: [first, second, first, second],
    centaur: e ? rise(t - e.mes1, 1.2) * off(e.meco1) : 0,
  };
}

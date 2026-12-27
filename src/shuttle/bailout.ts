// The Space Shuttle left in flight by its crew (docs/PLAN-NAVETTE-HELICOPTERES.md, N24): no runway within its glide — two engines lost on the
// way up, a landing short of everything —, the orbiter held wings level at some 98 m/s through the air by its autopilot, the side hatch
// blown off, a curved pole put out through it that leads each one clear of the wing, one after another, then the parachute by itself at
// 4 300 m; the orbiter goes on alone, down to the sea (the Shuttle's crew escape system of 1988: 9 km and lower, a crew of seven or eight out in
// a minute and a half). Points in the Earth's own coordinates [m], down along the WGS84 normal, as an ejection's (game/eject.ts). Pure.
import { type Ejection, startEject } from "../game/eject";

type V3 = [number, number, number];

export const BAILOUT = {
  crew: 7,
  /** the hatch blown, the pole out, the first one gone, each next one [s] */
  hatch: 2,
  pole: 4,
  first: 6,
  pace: 11,
  /** no higher over the sea, no lower over the ground at its start [m]; no faster [m/s] */
  top: 9_150,
  floor: 2_500,
  fast: 270,
  /** the glide: its speed at the sea's density [m/s], its lift over its drag, the nose over its way [rad] */
  eas: 98,
  ld: 4.4,
  alpha: (10 * Math.PI) / 180,
} as const;
/** The hatch, on its left side, and the pole's end, down and aft of it (ship frame [m]: x left, y up, z ahead). */
export const HATCH: V3 = [2.56, 2.34, 11.95];
export const POLE_END: V3 = [4.5, 0.8, 10.8];
/** how the skin turns towards the nose there [rad]: the hatch faces a little ahead */
export const HATCH_TURN = 0.18;

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The orbiter gliding on alone: its place, its velocity, its nose and its top; where it ended. */
export interface Glide {
  glide: true;
  p: V3;
  v: V3;
  fwd: V3;
  up: V3;
  t: number;
  end: V3 | null;
  broke: false;
}
export const startGlide = (s: { p: V3; v: V3; fwd: V3; up: V3 }): Glide => ({
  glide: true,
  p: [...s.p],
  v: [...s.v],
  fwd: unit(s.fwd),
  up: unit(s.up),
  t: 0,
  end: null,
  broke: false,
});

/** Its glide stepped by dt [s]: brought to its speed, its slope, wings level, and held there; true when it met the ground or the sea. */
export function glideStep(
  G: Glide,
  dt: number,
  env: { normal: (p: V3) => V3; height: (p: V3) => number; alt: (p: V3) => number; rho: (alt: number) => number },
): boolean {
  if (G.end || !(dt > 0)) return false;
  const n = Math.max(1, Math.ceil(dt / 0.05));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const U = env.normal(G.p);
    const V = BAILOUT.eas * Math.sqrt(1.225 / Math.max(env.rho(env.alt(G.p)), 0.05));
    const way = unit(add(G.v, U, -dot(G.v, U)));
    const slope = Math.atan(1 / BAILOUT.ld);
    const want = add([way[0] * V * Math.cos(slope), way[1] * V * Math.cos(slope), way[2] * V * Math.cos(slope)], U, -V * Math.sin(slope));
    const k = Math.min(h / 9, 1);
    G.v = [0, 1, 2].map((j) => G.v[j]! + (want[j]! - G.v[j]!) * k) as V3;
    G.p = add(G.p, G.v, h);
    // (the nose over its way by its angle of attack, the wings level: three seconds)
    const f = unit(G.v);
    const top = unit(add(U, f, -dot(U, f)));
    const nose = unit(
      add([f[0] * Math.cos(BAILOUT.alpha), f[1] * Math.cos(BAILOUT.alpha), f[2] * Math.cos(BAILOUT.alpha)], top, Math.sin(BAILOUT.alpha)),
    );
    const q = Math.min(h / 3, 1);
    G.fwd = unit(add(G.fwd, add(nose, G.fwd, -1), q));
    G.up = unit(add(G.up, add(top, G.up, -1), q));
    G.up = unit(add(G.up, G.fwd, -dot(G.up, G.fwd)));
    G.t += h;
    if (env.height(G.p) <= 0) {
      G.end = [...G.p];
      return true;
    }
  }
  return false;
}

/** A point of the ship in the Earth's coordinates. */
export function onShip(G: Pick<Glide, "p" | "fwd" | "up">, l: V3): V3 {
  const left = cross(G.up, G.fwd);
  return add(add(add(G.p, left, l[0]), G.up, l[1]), G.fwd, l[2]);
}
/** One gone off the pole's end: down and out, at the ship's own speed. */
export function startJump(G: Glide): Ejection {
  const left = cross(G.up, G.fwd);
  const v = add(add(G.v, left, 1.5), G.up, -4);
  return { ...startEject({ p: onShip(G, POLE_END), v, fwd: G.fwd, up: G.up }), phase: "fall", bail: true, seatOffAt: 0 };
}
/** One still aboard. */
export const aboard = (G: Glide): Ejection => ({
  ...startEject({ p: onShip(G, HATCH), v: G.v, fwd: G.fwd, up: G.up }),
  phase: "aboard",
  bail: true,
  seatOffAt: 0,
});

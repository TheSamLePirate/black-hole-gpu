// PLAN-SCANNER-AAA SC6 — the scanner's « space » mode, its figures: the orbit flown about the body near (its points' directions from
// the eye), the craft's prograde, the body's sphere of influence, the hole's rings. Each in the camera's rest frame — the frame of
// the rays shaders/scanner.wgsl draws (rayAt) —, so the shader joins and rings them on the image.
//
// The orbit is the two-body conic of the craft's state about the body (game/status.ts's — the same the HUD shows: our side's home
// frame, Gargantua's side's planet frame), its plane brought into the camera's frame by the triad both frames know: the eye's
// direction from the body's centre (− the near body's centre, renderer localPatch) and the body's pole (its third axis). The hole's
// rings: the angular radius, from a static observer at r, of the sphere whose rays graze r_s (b(r_s) = r_s/√(1 − 2/r_s); the shadow's
// the mean of Kerr's two critical impacts) — √(1 − 2/R) b / R, Schwarzschild's law (≈ for a spinning hole: the shadow is a D
// a few % off the circle), aberrated by the camera's motion.
//
// Pure, tested under Bun (tests/scanner-space.test.ts).

import { criticalImpact, isco } from "../physics";
import { conicOf, radiusAt } from "../crew/orbitmath";
import { SCAN_SPACE_POINTS } from "./pass";

export type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1));

/** the craft's state about a body, in a frame of the body's (not turning): position and velocity [M, c], μ [M], the pole, the sphere
 *  of influence's radius [M] (Infinity: none) */
export interface ScanOrbitState {
  body: string;
  r: V3;
  v: V3;
  mu: number;
  pole: V3;
  soi: number;
}

/** the body near, as the renderer sees it: its centre from the eye [its radii] and its axes (z its pole) in the camera's rest frame,
 *  its radius [M] */
export interface ScanNear {
  centre: V3;
  axes: readonly V3[];
  radius: number;
}

/** A map of the body's frame into the camera's: the triad (the eye's direction from the centre, east, north) known in both. null when
 *  the eye is over a pole (within 1e-6 rad: no east). */
export function bodyToCamera(r: V3, pole: V3, near: ScanNear): ((q: V3) => V3) | null {
  const eyeCam = scale(near.centre, -1);
  const a1 = unit(r);
  const b1 = unit(eyeCam);
  const ea = cross(unit(pole), a1);
  const eb = cross(unit(near.axes[2] as V3), b1);
  if (len(ea) < 1e-6 || len(eb) < 1e-6) return null;
  const a2 = unit(ea);
  const b2 = unit(eb);
  const a3 = cross(a1, a2);
  const b3 = cross(b1, b2);
  return (q) => add(add(scale(b1, dot(q, a1)), scale(b2, dot(q, a2))), scale(b3, dot(q, a3)));
}

/**
 * The orbit's points as seen from the eye: SCAN_SPACE_POINTS directions (x, y, z, w) in the camera's rest frame along the conic —
 * an ellipse whole, a hyperbola's arm within 3 times the eye's distance —, w 1 seen, 0.6 behind the body, 0 a break (the points
 * nearest the eye, where the orbit runs through it: its line there the prograde's); and how many. The prograde: the velocity's
 * direction in the camera's frame. The sphere of influence's sine from the eye (0 inside it).
 */
export function orbitFigures(
  st: ScanOrbitState,
  near: ScanNear,
  out: Float32Array<ArrayBuffer> = new Float32Array(SCAN_SPACE_POINTS * 4),
): { count: number; prograde: V3; soiSine: number; points: Float32Array<ArrayBuffer> } | null {
  const T = bodyToCamera(st.r, st.pole, near);
  const o = conicOf(st.r, st.v, st.mu);
  out.fill(0);
  if (!T || !o) return null;
  const R = near.radius;
  const C = scale(near.centre, R); // (the body's centre from the eye [M], camera frame)
  const dEye = len(C);
  const prograde = unit(T(st.v));
  const soiSine = Number.isFinite(st.soi) && dEye > st.soi ? st.soi / dEye : 0;
  const n = SCAN_SPACE_POINTS;
  const lim = o.e < 1 ? Math.PI : Math.acos(Math.max(-1, Math.min(1, (o.p / (3 * dEye) - 1) / o.e)));
  // (the arc from the craft on, all the way round: an ellipse's seam at the craft — the line runs into the eye from both sides)
  const start = o.e < 1 ? o.nu : -lim;
  const span = o.e < 1 ? 2 * Math.PI : 2 * lim;
  const near2 = 0.04 * Math.max(o.p, R);
  let count = 0;
  for (let k = 0; k < n; k++) {
    const nu = start + (span * k) / (n - 1);
    const rr = radiusAt(o, nu);
    if (!Number.isFinite(rr)) continue;
    const q = add(scale(o.P, rr * Math.cos(nu)), scale(o.Q, rr * Math.sin(nu)));
    // (the point from the eye: the body's centre from the eye, then the point from the centre)
    const p = add(C, T(q));
    const d = len(p);
    let w = 1;
    if (d < near2) w = 0;
    else {
      // (behind the body: the ray to it enters the sphere before reaching it)
      const u = scale(p, 1 / d);
      const tc = dot(C, u);
      const h2 = dot(C, C) - tc * tc;
      if (tc > 0 && tc < d && h2 < R * R) w = 0.6;
    }
    const u = d > 0 ? scale(p, 1 / d) : ([0, 0, 1] as V3);
    out.set([u[0], u[1], u[2], w], count * 4);
    count++;
  }
  // (a break before each point too near the eye: the segment into it not drawn)
  for (let k = 0; k + 1 < count; k++) if (out[(k + 1) * 4 + 3] === 0) out[k * 4 + 3] = 0;
  return { count, prograde, soiSine, points: out };
}

/** the angular radius's sine, from a static observer at r [M] of a Schwarzschild hole, of the sphere whose rays graze r_s (0: the eye
 *  within it, or r_s inside the photon sphere) */
export function sphereSine(rs: number, r: number): number {
  if (!(rs >= 3) || !(r > rs)) return 0;
  const b = rs / Math.sqrt(1 - 2 / rs);
  return Math.min(1, (b * Math.sqrt(1 - 2 / r)) / r);
}

/**
 * The hole's four rings seen from r [M], spin a: the shadow's edge (the mean of Kerr's two critical impacts — 3√3 without spin), the
 * prograde ISCO's sphere (none within the photon sphere), 10 M's and 20 M's. Sines, 0 where the eye is within.
 */
export function holeRings(r: number, a: number): [number, number, number, number] {
  const c = criticalImpact(Math.abs(a));
  const b = 0.5 * (c.pro + c.retro);
  const shadow = r > 3 ? Math.min(1, (b * Math.sqrt(1 - 2 / r)) / r) : 0;
  // (a fast spin brings the ISCO within the photon sphere: its image on the shadow's edge — no ring of its own)
  const ri = isco(Math.abs(a));
  return [shadow, ri > 3 ? sphereSine(ri, r) : 0, sphereSine(10, r), sphereSine(20, r)];
}

/**
 * SC6 — what the space mode's outlines and bent grid need about the hole: its spin, the camera's r [M], the shadow's mean critical
 * impact [M] (the bent sky's grid starts past it), the spin axis in the camera's frame — the ZAMO's (r̂, θ̂, φ̂): ẑ = cos θ r̂ − sin θ θ̂.
 */
export function holeFrame(r: number, theta: number, a: number): { spin: number; r: number; bCrit: number; axis: V3 } {
  const c = criticalImpact(Math.abs(a));
  return { spin: Math.abs(a), r, bCrit: 0.5 * (c.pro + c.retro), axis: [Math.cos(theta), -Math.sin(theta), 0] };
}

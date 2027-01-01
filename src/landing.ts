// The planet's own frame: flying low, landing, taking off.
//
// Within its sphere of influence the ship is integrated in the planet's rest frame, turning with it
// (the planets are tidally locked: their ground is at rest in the frame that turns with their orbit),
// in proper lengths and the planet's proper time — float64 metres-scale motion instead of positions
// ten M from the hole. Local axes: x away from the primary (Gargantua, or the host star), y along the
// orbit, z north. The forces:
//   · the planet's gravity, −m ξ/|ξ|³, exact;
//   · the primary's tide, Coriolis and centrifugal terms: the linear relative motion about the orbit
//     (lowthrust.ts: Kerr's epicycles about Gargantua; Hill's equations about a star), carried to
//     proper lengths (the metric's scale factors, the Lorentz stretch along the motion) and proper
//     time (dt = uᵗ dτ);
//   · the atmosphere's drag (exponential, at rest on the turning ground): ½ ρ v² / B (B: the ship's
//     ballistic coefficient m/(C_D A));
//   · the engines (proper acceleration).
// Contact: the ship stops on the ground (above its gear) and turns with it; it takes off when its
// thrust beats its weight there.

import type { Floating } from "./sea/float";
import { airAt, type Atmosphere } from "./aero";
import { TUNING } from "./game/tuning";
import { coordToZamo, zamo, zamoToCoord, type Vec3 } from "./physics";
import { epicycle } from "./lowthrust";
import { accelUnit } from "./engine";
import { body as sysBody, GARGANTUA_SYSTEM, type BodyDef } from "./system/bodies";
import { bodyTrack, meanMotion } from "./system/ephemeris";
import { circularOrbit } from "./system/kerr-orbits";
import { sphericalFrame } from "./wormhole";
import { mannCloud, millerWave, MW_HEIGHT, MW_LIP, relief, SURF } from "./terrain";
import { C_MPS } from "./units";
import { dot, len } from "./math/vec3";

type M6 = number[][];

/** the flown craft's reference point (its belly, y = 0 of its frame) above its wheels' contact at rest [m]
 *  — the Ranger's gear 1.8 m, at its own scale (PLAN-COCKPIT K4a: 6 m, invisible, set it floating over the
 *  runway); the Lander's 0, on its hull's four blocks. A live binding: fleet.ts sets it with the craft flown (gear.ts GEARS). */
export let GEAR = 6;
/** The flown craft's gear height (fleet.ts, as the craft flown changes). */
export function setGear(h: number) {
  GEAR = h;
}
// (the ballistic coefficient m/(C_D A) and the crash speed: game/tuning.ts, from the settings)

export interface PlanetFrame {
  id: string;
  /** radius, GM [M] */
  R: number;
  m: number;
  /** the primary (hole: origin) and the planet: places, coordinate velocities, orbit radius, rate */
  H: Vec3;
  VH: Vec3;
  C: Vec3;
  V: Vec3;
  rOrb: number;
  n: number;
  /** dt/dτ of the planet */
  ut: number;
  /** coordinate (x, y, z) → proper lengths */
  S: Vec3;
  /** the relative motion's system matrix in proper coordinates and time */
  A: M6;
  atm: Atmosphere | null;
  /** its surface kind (terrain.ts) */
  surf: number;
  /** metres per M */
  mPerM: number;
  /** c²/M in m/s² */
  aUnit: number;
  /** the scene's clock [s] (Miller's giant waves: its ground moves) */
  tSec: number;
  /** orthonormal 3×3 matrix mapping local frame axes (x out from primary, y along orbit, z north) to ZAMO (r̂, θ̂, φ̂) at C */
  l2z: [Vec3, Vec3, Vec3];
}

export interface LocalState {
  /** position [M] and velocity [c] in the turning local frame (proper) */
  xi: Vec3;
  w: Vec3;
  landed: boolean;
  /** on its wheels, moving along the ground */
  rolling?: boolean;
  /** on the water, afloat (controller/afloat.ts) */
  sea?: Floating;
}

/** The craft's wheels, for a frame: its left (local axes, unit), level enough to roll, braking (the
 *  engine idle), built to land. */
export interface Wheels {
  side: Vec3;
  level: boolean;
  brake: boolean;
  lands: boolean;
}

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** The frame of a planet of the Gargantua system at coordinate time t (spin a, hole of massSolar). */
export function planetFrame(id: string, t: number, a: number, massSolar: number): PlanetFrame {
  const sys = GARGANTUA_SYSTEM;
  const b: BodyDef = sysBody(sys, id);
  const tr = bodyTrack(sys, id);
  const C = tr.pos(t),
    V = tr.vel(t);
  const hostId = b.orbit.type === "kepler" && b.parent && b.parent !== "gargantua" ? b.parent : null;
  const H: Vec3 = hostId ? bodyTrack(sys, hostId).pos(t) : [0, 0, 0];
  const VH: Vec3 = hostId ? bodyTrack(sys, hostId).vel(t) : [0, 0, 0];
  const rel: Vec3 = [C[0] - H[0], C[1] - H[1], C[2] - H[2]];
  const rOrb = Math.hypot(rel[0], rel[1]);
  const n = meanMotion(sys, b);
  let A: M6;
  let S: Vec3;
  let ut: number;
  if (!hostId) {
    const e = epicycle(rOrb, Math.abs(a));
    const o = circularOrbit(rOrb, Math.abs(a));
    ut = o.ut;
    const f = sphericalFrame(C);
    const z = zamo(f.r, Math.PI / 2, a);
    const g = 1 / Math.sqrt(1 - o.vZamo * o.vZamo);
    S = [z.sqrtSigOverDel, (g * z.varpi) / rOrb, z.sqrtSig / f.r];
    A = systemMatrix(e.kappa2, e.nu2, e.gamma, e.Gamma);
  } else {
    // around a star, in its weak field: Hill's equations (κ = ν = n, γ = 2n, Γ = n/2)
    ut = 1;
    S = [1, 1, 1];
    A = systemMatrix(n * n, n * n, 2 * n, n / 2);
  }
  // to proper coordinates and time: s_p = T s, T = diag(S, uᵗ S); ds_p/dτ = uᵗ T A T⁻¹ s_p
  const Td = [S[0], S[1], S[2], ut * S[0], ut * S[1], ut * S[2]];
  const Ap = A.map((row, i) => row.map((v, j) => (ut * Td[i]! * v) / Td[j]!));
  // Local axes (ex away from primary, ey along orbit around primary, ez north) → ZAMO (er, et, ep) at planet centre C.
  // For Miller/Mann (parent = gargantua) ex = er, ey = ep, ez = -et; for Edmunds (parent = k2) ex points away from K2!
  const ex: Vec3 = rOrb > 0 ? [rel[0] / rOrb, rel[1] / rOrb, 0] : [1, 0, 0];
  const ey: Vec3 = [-ex[1], ex[0], 0];
  const ez: Vec3 = [0, 0, 1];
  const fc = sphericalFrame(C);
  const l2z: [Vec3, Vec3, Vec3] = [
    [dot(fc.er, ex), dot(fc.er, ey), dot(fc.er, ez)],
    [dot(fc.et, ex), dot(fc.et, ey), dot(fc.et, ez)],
    [dot(fc.ep, ex), dot(fc.ep, ey), dot(fc.ep, ez)],
  ];
  return {
    id,
    R: b.radius,
    m: b.mass,
    H,
    VH,
    C,
    V,
    rOrb,
    n,
    ut,
    S,
    A: Ap,
    atm: b.surface?.atmosphere ?? null,
    surf: SURF[b.surface?.kind ?? "rock"],
    mPerM: 1476.625 * massSolar,
    aUnit: accelUnit({ massSolar }),
    tSec: t * 4.925490947e-6 * massSolar,
    l2z,
  };
}

function systemMatrix(kappa2: number, nu2: number, gamma: number, Gamma: number): M6 {
  const Z = () => [0, 0, 0, 0, 0, 0];
  const A: M6 = [Z(), Z(), Z(), Z(), Z(), Z()];
  A[0]![3] = A[1]![4] = A[2]![5] = 1;
  A[3]![0] = -kappa2 + (kappa2 * gamma) / Gamma;
  A[3]![4] = kappa2 / Gamma;
  A[4]![3] = -gamma;
  A[5]![2] = -nu2;
  return A;
}

/** The ship (map place X, coordinate velocity Vs) in the planet's frame. */
export function toLocal(F: PlanetFrame, X: Vec3, Vs: Vec3): LocalState {
  const rel: Vec3 = [X[0] - F.H[0], X[1] - F.H[1], X[2] - F.H[2]];
  const crel: Vec3 = [F.C[0] - F.H[0], F.C[1] - F.H[1], F.C[2] - F.H[2]];
  const ws = Math.hypot(rel[0], rel[1]);
  const eR: Vec3 = [rel[0] / ws, rel[1] / ws, 0],
    eP: Vec3 = [-rel[1] / ws, rel[0] / ws, 0];
  const dv: Vec3 = [Vs[0] - F.VH[0], Vs[1] - F.VH[1], Vs[2] - F.VH[2]];
  const x = ws - F.rOrb;
  const y = F.rOrb * wrap(Math.atan2(rel[1], rel[0]) - Math.atan2(crel[1], crel[0]));
  const z = rel[2] - crel[2];
  const u = dot(dv, eR),
    v = F.rOrb * (dot(dv, eP) / ws - F.n),
    w = dv[2];
  const { S, ut } = F;
  return { xi: [S[0] * x, S[1] * y, S[2] * z], w: [ut * S[0] * u, ut * S[1] * v, ut * S[2] * w], landed: false };
}

/** Back to the map: place and coordinate velocity. */
export function toGlobal(F: PlanetFrame, L: LocalState): { X: Vec3; V: Vec3 } {
  const { S, ut } = F;
  const x = L.xi[0] / S[0],
    y = L.xi[1] / S[1],
    z = L.xi[2] / S[2];
  const u = L.w[0] / (ut * S[0]),
    v = L.w[1] / (ut * S[1]),
    w = L.w[2] / (ut * S[2]);
  const crel: Vec3 = [F.C[0] - F.H[0], F.C[1] - F.H[1], F.C[2] - F.H[2]];
  const ph = Math.atan2(crel[1], crel[0]) + y / F.rOrb;
  const ws = F.rOrb + x;
  const eR: Vec3 = [Math.cos(ph), Math.sin(ph), 0],
    eP: Vec3 = [-Math.sin(ph), Math.cos(ph), 0];
  const X: Vec3 = [F.H[0] + ws * eR[0], F.H[1] + ws * eR[1], crel[2] + F.H[2] + z];
  const vp = ws * (F.n + v / F.rOrb);
  const V: Vec3 = [F.VH[0] + u * eR[0] + vp * eP[0], F.VH[1] + u * eR[1] + vp * eP[1], F.VH[2] + w];
  return { X, V };
}

/** A map coordinate velocity at X as the ZAMO there measures it (β, components r̂ θ̂ φ̂). */
export function zamoBeta(X: Vec3, V: Vec3, a: number): Vec3 {
  const f = sphericalFrame(X);
  return coordToZamo([dot(V, f.er), dot(V, f.et), dot(V, f.ep)], f.r, f.th, zamo(f.r, f.th, a));
}

/** The reverse: β at X → map coordinate velocity. */
export function betaToCoord(X: Vec3, b: Vec3, a: number): Vec3 {
  const f = sphericalFrame(X);
  const c = zamoToCoord(b, f.r, f.th, zamo(f.r, f.th, a));
  return [0, 1, 2].map((i) => c[0] * f.er[i]! + c[1] * f.et[i]! + c[2] * f.ep[i]!) as Vec3;
}

/** Local axes (x out from primary, y along orbit, z north) of a vector given along the ZAMO axes (r̂, θ̂, φ̂), and back. */
export const zamoToLocal = (v: Vec3, F?: Pick<PlanetFrame, "l2z">): Vec3 => {
  if (!F) return [v[0], v[2], -v[1]];
  const m = F.l2z;
  return [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ];
};
export const localToZamo = (v: Vec3, F?: Pick<PlanetFrame, "l2z">): Vec3 => {
  if (!F) return [v[0], -v[2], v[1]];
  const m = F.l2z;
  return [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
};

/** Radius of the ground under a local position (the relief of terrain.ts) [M]. */
export function groundR(F: PlanetFrame, xi: Vec3): number {
  const d = len(xi);
  return F.R + relief(F.surf, [xi[0] / d, xi[1] / d, xi[2] / d], F.R * F.mPerM, 0.05, F.tSec) / F.mPerM;
}

/** how far from the ground a craft at rest is taken to have stood on it [m]: the depth of Mann's crevasses, and a metre */
const SEAT_REACH = 15;
/**
 * A craft at rest by the ground, put on it: one loaded from a save, where the ground has changed since (Mann's crevasses, 1 Jan 2027: 14 m
 * deep at most) — else it hung over it and fell, or stood in it. False, and nothing moved: it was moving, or farther off, or afloat.
 */
export function seatAtRest(F: PlanetFrame, L: LocalState): boolean {
  if (F.surf === SURF.ocean || L.landed || len(L.w) * C_MPS > 0.5) return false;
  const d = len(L.xi);
  const r = groundR(F, L.xi) + GEAR / F.mPerM;
  if (!(Math.abs(d - r) * F.mPerM < SEAT_REACH)) return false;
  L.xi = [(L.xi[0] / d) * r, (L.xi[1] / d) * r, (L.xi[2] / d) * r];
  L.w = [0, 0, 0];
  return (L.landed = true);
}

/**
 * Outward terrain surface normal at `xi` in the planet's local frame (4-tap central difference at ±4 m
 * matching the Ranger's wheel track/base so all 3 wheels sit flush on slopes).
 */
export function groundNormal(F: PlanetFrame, xi: Vec3): Vec3 {
  const d = len(xi);
  const u: Vec3 = [xi[0] / d, xi[1] / d, xi[2] / d];
  if (F.surf === SURF.ocean) return u;
  const mR = F.R * F.mPerM;
  const ref: Vec3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1r: Vec3 = [ref[1] * u[2] - ref[2] * u[1], ref[2] * u[0] - ref[0] * u[2], ref[0] * u[1] - ref[1] * u[0]];
  const l1 = len(e1r) || 1;
  const e1: Vec3 = [e1r[0] / l1, e1r[1] / l1, e1r[2] / l1];
  const e2: Vec3 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
  const step = 4.0;
  const eps = step / mR;
  const hAt = (s1: number, s2: number) => {
    const p: Vec3 = [u[0] + e1[0] * s1 + e2[0] * s2, u[1] + e1[1] * s1 + e2[1] * s2, u[2] + e1[2] * s1 + e2[2] * s2];
    const lp = len(p) || 1;
    return relief(F.surf, [p[0] / lp, p[1] / lp, p[2] / lp], mR, 0.05, F.tSec);
  };
  const g1 = (hAt(eps, 0) - hAt(-eps, 0)) / (2 * step);
  const g2 = (hAt(0, eps) - hAt(0, -eps)) / (2 * step);
  // Clamp extreme cliff normals (> 40°) so the craft never tips upside down on a vertical crag
  const gLen = Math.hypot(g1, g2);
  const k = gLen > 0.84 ? 0.84 / gLen : 1;
  const n: Vec3 = [u[0] - k * (g1 * e1[0] + g2 * e2[0]), u[1] - k * (g1 * e1[1] + g2 * e2[1]), u[2] - k * (g1 * e1[2] + g2 * e2[2])];
  const ln = len(n) || 1;
  return [n[0] / ln, n[1] / ln, n[2] / ln];
}

/** Air density at a height [kg/m³]. */
export function airDensity(F: PlanetFrame, hM: number): number {
  return airAt(F.atm, Math.max(hM, 0) * F.mPerM).rho;
}

/** The air's acceleration on the flown craft (flightair.ts): from its height [m] and velocity through
 *  the air [m/s], local axes → [m/s²]. */
export type AeroFn = (h: number, va: Vec3) => Vec3;

/** Acceleration in the local frame [c²/M]: primary's field (linear), planet's gravity, the air (the
 *  craft's own aerodynamics if given, else a ballistic drag), thrust. */
export function localAccel(F: PlanetFrame, xi: Vec3, w: Vec3, thrust: Vec3, aero?: AeroFn): Vec3 {
  const s = [...xi, ...w];
  const a: Vec3 = [0, 1, 2].map((i) => F.A[3 + i]!.reduce((acc, v, j) => acc + v * s[j]!, 0)) as Vec3;
  const d = len(xi);
  const g = F.m / Math.max(d * d * d, 1e-300);
  let out: Vec3 = [a[0] - g * xi[0] + thrust[0], a[1] - g * xi[1] + thrust[1], a[2] - g * xi[2] + thrust[2]];
  if (aero && F.atm) {
    const c = C_MPS;
    const f = aero((d - F.R) * F.mPerM, [w[0] * c, w[1] * c, w[2] * c]);
    return [out[0] + f[0] / F.aUnit, out[1] + f[1] / F.aUnit, out[2] + f[2] / F.aUnit];
  }
  const rho = airDensity(F, d - F.R);
  const sp = len(w);
  if (rho > 0 && sp > 0) {
    // ½ ρ v² / B, in c²/M: v [c] → m/s, the result → c²/M
    const vs = sp * C_MPS;
    const k = (0.5 * rho * vs * vs) / TUNING.ballistic / F.aUnit / sp;
    out = [out[0] - k * w[0], out[1] - k * w[1], out[2] - k * w[2]];
  }
  return out;
}

/** The local weight: what the engine must beat to lift off, along the local up [c²/M]. */
export function weightUp(F: PlanetFrame, xi: Vec3): number {
  const up: Vec3 = [xi[0] / len(xi), xi[1] / len(xi), xi[2] / len(xi)];
  return -dot(localAccel(F, xi, [0, 0, 0], [0, 0, 0]), up);
}

/**
 * Advances the local state by dτ (proper time of the planet, M) with a constant thrust (proper
 * acceleration, local axes, c²/M): RK4 substeps small against the orbit around the planet, the drag
 * time and the time to the ground. Returns the impact speed [m/s] if it touched down. Over the `water`, it stops as its hull meets it.
 */
export function stepLocal(
  F: PlanetFrame,
  L: LocalState,
  dtau: number,
  thrust: Vec3,
  aero?: AeroFn,
  wheels?: Wheels,
  water = false,
): { impact: number | null; touchdown?: { vn: number; vh: number }; airborne?: boolean; wave?: boolean; cloud?: boolean; water?: boolean } {
  // (over the water: no ground for its wheels, its hull goes to the surface)
  const gear = water ? 0 : GEAR / F.mPerM;
  const C = C_MPS;
  let touchdown: { vn: number; vh: number } | undefined;
  let airborne = false;
  if (L.landed && F.surf === SURF.ocean) {
    // Miller: the craft afloat rides its giant waves up and down — and the wall breaking over it is the end of it
    // (PLAN-PLANETES-AAA P3: its lip, the crest's first MW_LIP metres ahead, over a wall of more than half its height)
    const d = len(L.xi);
    const q: Vec3 = [L.xi[0] / d, L.xi[1] / d, L.xi[2] / d];
    const w = millerWave(q, F.tSec, F.R * F.mPerM);
    if (w.crest > 0.5 * MW_HEIGHT && w.front > -0.2 * MW_LIP && w.front < MW_LIP && w.h > 0.5 * w.crest)
      return { impact: 1000, wave: true };
    const r = groundR(F, L.xi) + gear;
    L.xi = [q[0] * r, q[1] * r, q[2] * r];
  }
  if (L.landed) {
    // on the ground: stays, unless the thrust lifts it — or pushes it along past the wheels' resistance
    const up: Vec3 = [L.xi[0] / len(L.xi), L.xi[1] / len(L.xi), L.xi[2] / len(L.xi)];
    const tu = dot(thrust, up);
    const along = len([thrust[0] - tu * up[0], thrust[1] - tu * up[1], thrust[2] - tu * up[2]]);
    if (tu > weightUp(F, L.xi)) L.landed = false;
    else if (wheels?.lands && along > 0.02 * weightUp(F, L.xi)) (L.landed = false), (L.rolling = true);
    else return { impact: null };
  }
  let left = dtau;
  let impact: number | null = null;
  for (let guard = 0; left > 0 && guard < 20000; guard++) {
    const d = len(L.xi);
    const sp = len(L.w) + 1e-30;
    const hNow = Math.max(d - groundR(F, L.xi) - gear, 1e-12);
    const rho = airDensity(F, d - F.R);
    // (v/a of the drag, in M: B a_unit / (½ ρ v c²) — the craft's own: its speed over its air's pull)
    let dragT = rho > 0 ? (TUNING.ballistic * F.aUnit) / (0.5 * rho * sp * C_MPS ** 2) : Infinity;
    if (aero && rho > 0) {
      const c = C_MPS;
      const f = aero((d - F.R) * F.mPerM, [L.w[0] * c, L.w[1] * c, L.w[2] * c]);
      const fa = Math.hypot(f[0], f[1], f[2]) / F.aUnit;
      dragT = fa > 0 ? sp / fa : Infinity;
    }
    const orbitT = Math.sqrt((d * d * d) / F.m);
    let h = Math.min(left, 0.02 * orbitT, 0.2 * dragT, Math.max((0.2 * hNow) / sp, 1e-3 * orbitT));
    h = Math.max(h, 1e-14);
    const f = (x: Vec3, v: Vec3) => localAccel(F, x, v, thrust, aero);
    const x0 = L.xi,
      v0 = L.w;
    const k1v = f(x0, v0),
      k1x = v0;
    const x1: Vec3 = [x0[0] + 0.5 * h * k1x[0], x0[1] + 0.5 * h * k1x[1], x0[2] + 0.5 * h * k1x[2]];
    const v1: Vec3 = [v0[0] + 0.5 * h * k1v[0], v0[1] + 0.5 * h * k1v[1], v0[2] + 0.5 * h * k1v[2]];
    const k2v = f(x1, v1),
      k2x = v1;
    const x2: Vec3 = [x0[0] + 0.5 * h * k2x[0], x0[1] + 0.5 * h * k2x[1], x0[2] + 0.5 * h * k2x[2]];
    const v2: Vec3 = [v0[0] + 0.5 * h * k2v[0], v0[1] + 0.5 * h * k2v[1], v0[2] + 0.5 * h * k2v[2]];
    const k3v = f(x2, v2),
      k3x = v2;
    const x3: Vec3 = [x0[0] + h * k3x[0], x0[1] + h * k3x[1], x0[2] + h * k3x[2]];
    const v3: Vec3 = [v0[0] + h * k3v[0], v0[1] + h * k3v[1], v0[2] + h * k3v[2]];
    const k4v = f(x3, v3),
      k4x = v3;
    L.xi = [0, 1, 2].map((i) => x0[i]! + (h / 6) * (k1x[i]! + 2 * k2x[i]! + 2 * k3x[i]! + k4x[i]!)) as Vec3;
    L.w = [0, 1, 2].map((i) => v0[i]! + (h / 6) * (k1v[i]! + 2 * k2v[i]! + 2 * k3v[i]! + k4v[i]!)) as Vec3;
    left -= h;
    const dn = len(L.xi);
    // (Mann: flown into one of its frozen clouds — terrain.ts mannCloud, PLAN-PLANETES-AAA P4 —: struck, at its speed)
    if (F.surf === SURF.ice) {
      const alt = (dn - F.R) * F.mPerM;
      if (alt > 1000 && alt < 3000) {
        const c = mannCloud([L.xi[0] / dn, L.xi[1] / dn, L.xi[2] / dn]);
        if (c.mask > 0.02 && alt > c.bottom && alt < c.top) return { impact: len(L.w) * C, cloud: true };
      }
    }
    const gr = groundR(F, L.xi);
    // rolling: held on the ground, the wheels' friction along it, the tyres' grip across
    if (L.rolling) {
      const n: Vec3 = [L.xi[0] / dn, L.xi[1] / dn, L.xi[2] / dn];
      const vn = dot(L.w, n);
      let vt: Vec3 = [L.w[0] - vn * n[0], L.w[1] - vn * n[1], L.w[2] - vn * n[2]];
      const press = -dot(localAccel(F, L.xi, L.w, thrust, aero), n) - dot(vt, vt) / dn;
      if (press <= 0 && vn >= 0) {
        L.rolling = false;
        airborne = true;
        continue;
      }
      L.xi = [n[0] * (gr + gear), n[1] * (gr + gear), n[2] * (gr + gear)];
      const fl = Math.max(press, 0) * h;
      if (wheels) {
        const sd = dot(wheels.side, n);
        const side0: Vec3 = [wheels.side[0] - sd * n[0], wheels.side[1] - sd * n[1], wheels.side[2] - sd * n[2]];
        const sl = len(side0) || 1;
        const side: Vec3 = [side0[0] / sl, side0[1] / sl, side0[2] / sl];
        const vs = dot(vt, side);
        const vsN = Math.sign(vs) * Math.max(Math.abs(vs) - 0.6 * fl, 0);
        vt = [vt[0] + (vsN - vs) * side[0], vt[1] + (vsN - vs) * side[1], vt[2] + (vsN - vs) * side[2]];
      }
      const mu = 0.015 + (wheels?.brake ? 0.3 : 0);
      const sp = len(vt);
      const k = sp > 0 ? Math.max(sp - mu * fl, 0) / sp : 0;
      L.w = [vt[0] * k, vt[1] * k, vt[2] * k];
      if (len(L.w) * C < 0.05 && wheels?.brake) {
        L.w = [0, 0, 0];
        L.rolling = false;
        L.landed = true;
        break;
      }
      continue;
    }
    if (water) {
      if (dn <= gr && dot(L.w, L.xi) < 0) return { impact: null, water: true };
      continue;
    }
    // the ground
    if (dn <= gr + gear) {
      const up: Vec3 = [L.xi[0] / dn, L.xi[1] / dn, L.xi[2] / dn];
      const vn = dot(L.w, up);
      const vh = len([L.w[0] - vn * up[0], L.w[1] - vn * up[1], L.w[2] - vn * up[2]]) * C;
      // (on its wheels: level, not too fast along — the vertical speed is the crash)
      if (wheels?.lands && wheels.level && vh > 0.5 && vh < 220 && -vn * C <= TUNING.crashSpeed) {
        L.xi = [up[0] * (gr + gear), up[1] * (gr + gear), up[2] * (gr + gear)];
        L.w = [L.w[0] - vn * up[0], L.w[1] - vn * up[1], L.w[2] - vn * up[2]];
        L.rolling = true;
        touchdown = { vn: -vn * C, vh };
        continue;
      }
      impact = wheels?.lands && wheels.level ? Math.max(-vn * C, len(L.w) * C * (vh >= 220 ? 1 : 0)) : len(L.w) * C;
      L.xi = [up[0] * (gr + gear), up[1] * (gr + gear), up[2] * (gr + gear)];
      L.w = [0, 0, 0];
      L.landed = true;
      break;
    }
  }
  return { impact, touchdown, airborne };
}

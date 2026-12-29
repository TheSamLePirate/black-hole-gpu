// Flight planning in our universe (Newton, home frame): orbits and transfers between the solar
// system's bodies, as a mission control would draw them — a first guess from two-body mechanics
// (Hohmann, Lambert, the patched conics of an escape hyperbola), then aimed with the n-body
// predictor (our-predict.ts) by Newton's method on the arrival's B-plane (the impact parameter
// that sets the periapsis there) and, for a free return, on the perigee back home. The burns are
// impulses in the P/N/R frame of the reference body (our-predict.ts); the plan carries mid-course
// corrections and the capture, each re-aimed in flight from the ship's real state (refineOurNode).
//
// Units: lengths and times in M, velocities in c, GM in M (G = c = 1).

import { lambertAll } from "./lambert";
import { circularVelocity, poleOfDate, secularRates, secularZonal, ZONAL } from "./geopotential";
import type { Vec3 } from "../physics";
import { nodeDvComponents, nodeDvHome, predictOurs, type OurNode, type OurPath } from "./our-predict";
import { referenceBody, soiOf } from "./our-side";
import { M_METRES, M_SECONDS, solarBody, solarState, SOLAR_BODIES } from "./solar";
import { isLagrangeId } from "./lagrange";
import { isProbe } from "./probes";
import { planLagrangeTransfer, refineLagrangeNode } from "./lagrange-plan";
import { C_MPS } from "../units";
import { num, numLocale, tf } from "../i18n";
import { add, cross, dot, len as norm, scale, sub, unit } from "../math/vec3";

const C = C_MPS;
const MS = 1 / C; // 1 m/s
const KM = 1e3 / M_METRES; // 1 km
const DAY = 86400 / M_SECONDS;

/** What to do at the target: go round it, pass it, pass it and fall back home, Halo orbit (JWST-style), or station-keep at a Lagrange point. */
export type Arrival = "orbit" | "flyby" | "freeReturn" | "halo" | "station";
export type Role = "depart" | "circ" | "mcc" | "capture" | "mccReturn" | "captureHome" | "arrive";

export interface PlanNode extends OurNode {
  role: Role;
  /** the autopilot after this, the plan's last node */
  then?: "circularize" | "orbit" | "keep";
  /** the body a capture or a circularization is around */
  body?: string;
  /** a departure re-aimed (refineOurNode): the meeting time its path now has [M] */
  tArrive?: number;
  /** a burn re-aimed (refineOurNode): whether its aim met the goals, and the pass it predicts at the
   *  target — its closest approach's height [km] (the HUD's and the lab's: what the burn is worth) */
  aim?: { ok: boolean; passKm: number | null };
}

export interface OurGoal {
  /** "orbit": a circular orbit around the reference body; "transfer": to the target */
  kind: "orbit" | "transfer";
  target: string;
  arrival: Arrival;
  /** the periapsis height at the target (the orbit's height) [m] */
  altM: number;
  /** a free return's perigee height back home [m] */
  returnAltM: number;
}

/** What the flight is aiming for — kept to re-aim the burns in flight. */
export interface OurMission {
  goal: OurGoal;
  /** the reference body at the departure */
  home: string;
  /** "direct": the target goes round home; "parent": home goes round the target; "sibling": both
   *  go round the same body; "orbit": around home; "lagrange": to a Lagrange point / JWST Halo orbit */
  type: "direct" | "parent" | "sibling" | "orbit" | "lagrange";
  /** the chosen side of the target (B-plane direction: T, R components) */
  bDir: [number, number];
  /** the plan's end (arrival, or the free return's perigee), to size the predictions [M] */
  tEnd: number;
  /** the target's periapsis time on the plan [M] */
  tArrive: number;
  /** back home: the sense of the return (+1 as the passed body goes round, −1 the other way) */
  retSign?: number;
  /** a departure across the planets: the way out wanted from home (v∞, home frame axes) [c] */
  vinf?: Vec3;
  /** the height's own trim after a mission's capture (ourCircWant): not trimmed again */
  trim?: boolean;
  /** the follow-up corrections added in flight after a mid-course correction (controller/plan.ts): two at most */
  followUps?: number;
  /** Lagrange Halo orbit phase0 [rad] and branch (+1 northern, −1 southern like JWST) */
  haloPhase0?: number;
  haloBranch?: 1 | -1;
  /** a departure waited for: where on the orbit it burns (from home, a unit vector) — its time is found again there (placeAgain) */
  depAt?: Vec3;
}

export interface OurPlanOk {
  nodes: PlanNode[];
  mission: OurMission;
  note: string;
  path: OurPath;
}
export type OurPlanResult = OurPlanOk | { error: string };

export interface PlanOptions {
  /** time to the first burn at least (to turn the ship) [M] */
  lead: number;
  /** the engine's acceleration [c²/M]: burns of finite length, as flown (0: impulses) */
  accel?: number;
  /** the wormhole mouth's radius [M] (the predictor stops there) */
  mouthR: number;
}

// ---- bodies (the mouth of the wormhole a massless point at rest at the home frame's origin,
// going round the Sun with Saturn)

interface BodyInfo {
  id: string;
  name: string;
  mass: number;
  radius: number;
  parent: string | null;
}
function info(id: string, mouthR = 0): BodyInfo | null {
  if (id === "wormhole") return { id, name: "the wormhole", mass: 0, radius: mouthR, parent: "sun" };
  const b = solarBody(id);
  return b ? { id, name: b.name, mass: b.mass, radius: b.radius, parent: b.parent } : null;
}
function stateOf(id: string, t: number): { pos: Vec3; vel: Vec3 } {
  if (id === "wormhole") return { pos: [0, 0, 0], vel: [0, 0, 0] };
  return solarState(id, t);
}
function sphereOf(id: string, t: number, mouthR: number) {
  return id === "wormhole" ? 20 * mouthR : soiOf(id, t);
}

// ---- two-body mechanics

/** Osculating orbit of (r, v) around a mass mu: periapsis radius, eccentricity, period (∞ unbound)… */
export function elementsOf(mu: number, r: Vec3, v: Vec3) {
  const R = norm(r);
  const h = cross(r, v);
  const eps = dot(v, v) / 2 - mu / R;
  const evec = sub(scale(cross(v, h), 1 / mu), scale(r, 1 / R));
  const e = norm(evec);
  const hh = dot(h, h);
  const rp = hh / mu / (1 + e);
  const a = eps < 0 ? -mu / (2 * eps) : Infinity;
  return {
    h,
    e,
    evec,
    rp,
    a,
    ra: eps < 0 ? a * (1 + e) : Infinity,
    period: eps < 0 ? 2 * Math.PI * Math.sqrt(a ** 3 / mu) : Infinity,
    eps,
  };
}

const stumpC = (z: number) =>
  z > 1e-6 ? (1 - Math.cos(Math.sqrt(z))) / z : z < -1e-6 ? (Math.cosh(Math.sqrt(-z)) - 1) / -z : 0.5 - z / 24;
const stumpS = (z: number) => {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return (s - Math.sin(s)) / (s * s * s);
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return (Math.sinh(s) - s) / (s * s * s);
  }
  return 1 / 6 - z / 120;
};

/**
 * Lambert's problem (Izzo's method: lambert.ts — 180° is not singular): the velocities at r1 and r2 of
 * the direct orbit around mu from r1 to r2 in tof, going round in the sense of `normal`.
 */
export function lambert(mu: number, r1: Vec3, r2: Vec3, tof: number, normal: Vec3): { v1: Vec3; v2: Vec3 } | null {
  return lambertAll(mu, r1, r2, tof, normal)[0] ?? null;
}

/** Kepler's problem (universal variables): (r, v) around mu after dt. */
export function keplerProp(mu: number, r0: Vec3, v0: Vec3, dt: number): { r: Vec3; v: Vec3 } {
  const R0 = norm(r0);
  const vr0 = dot(r0, v0) / R0;
  const alpha = 2 / R0 - dot(v0, v0) / mu;
  const sq = Math.sqrt(mu);
  let x = sq * Math.abs(alpha) * dt;
  if (!(Math.abs(alpha) > 1e-12)) x = (sq * dt) / R0;
  for (let i = 0; i < 60; i++) {
    const z = alpha * x * x;
    const Cz = stumpC(z),
      Sz = stumpS(z);
    const F = ((R0 * vr0) / sq) * x * x * Cz + (1 - alpha * R0) * x ** 3 * Sz + R0 * x - sq * dt;
    const dF = ((R0 * vr0) / sq) * x * (1 - z * Sz) + (1 - alpha * R0) * x * x * Cz + R0;
    const d = F / dF;
    x -= d;
    if (Math.abs(d) < 1e-12 * Math.max(1, Math.abs(x))) break;
  }
  const z = alpha * x * x;
  const f = 1 - ((x * x) / R0) * stumpC(z);
  const g = dt - (x ** 3 / sq) * stumpS(z);
  const r = add(scale(r0, f), v0, g);
  const R = norm(r);
  const fd = (sq / (R * R0)) * (alpha * x ** 3 * stumpS(z) - x);
  const gd = 1 - ((x * x) / R) * stumpC(z);
  return { r, v: add(scale(r0, fd), v0, gd) };
}

// ---- along a predicted path

/** The ship's state at time t on a path (cubic Hermite between its points). */
/**
 * A parking orbit carried on by two-body mechanics, with its body's oblateness's secular drift (the
 * node's regression, the periapsis's turn: geopotential.ts) — as the flight, which feels the J2, has it.
 */
export function coastOrbit(body: string, mu: number, r0: Vec3, v0: Vec3, dt: number, t: number): { r: Vec3; v: Vec3 } {
  const k = keplerProp(mu, r0, v0, dt);
  return secularZonal(body, mu, k.r, k.v, dt, t);
}

/**
 * An orbit's normal at tt: its plane turned about its body's pole by the oblateness's node regression
 * since t (the ISS's 5° a day) — what a departure weeks away has to leave from.
 */
export function normalAt(body: string, mu: number, el: ReturnType<typeof elementsOf>, t: number, tt: number): Vec3 {
  const z0 = ZONAL[body];
  const h = unit(el.h);
  if (!z0 || !Number.isFinite(el.a)) return h;
  const z = poleOfDate(body, t);
  const w = secularRates(mu, z0, el.a, el.e, dot(h, z));
  const a = w.node * (tt - t);
  const c = Math.cos(a),
    sn = Math.sin(a);
  const k = dot(z, h);
  return add(add(scale(h, c), scale(cross(z, h), sn)), scale(z, k * (1 - c)));
}

/**
 * The ship's state at ts carried on from (X, V) at t, relative to its body: integrated within three days
 * (the oblateness's short-period terms — kilometres in a low orbit — with it: a free return's aim needs
 * them), two-body with the secular drift beyond (the corrections in flight take the rest).
 */
export function coastState(body: string, mu: number, X: Vec3, V: Vec3, t: number, ts: number): { r: Vec3; v: Vec3 } {
  const B0 = stateOf(body, t);
  if (ts - t <= 3 * DAY) {
    const p = predictOurs(X, V, t, [], { tMax: ts - t, maxSteps: 400000, step: 0.02 });
    const i = p.times.length - 1;
    if (Math.abs(p.times[i]! - ts) < 1e-6) {
      const B = stateOf(body, ts);
      return { r: sub(p.pts[i]!, B.pos), v: sub(p.vels[i]!, B.vel) };
    }
  }
  return coastOrbit(body, mu, sub(X, B0.pos), sub(V, B0.vel), ts - t, t);
}

/** Where a free orbit about `home` has the ship at t1, from home: a unit vector. */
export function placeAt(home: string, X: Vec3, V: Vec3, t: number, t1: number): Vec3 {
  const S = stateOf(home, t);
  return unit(coastOrbit(home, info(home)!.mass, sub(X, S.pos), sub(V, S.vel), t1 - t, t).r);
}

/**
 * When the ship is at that place (placeAt) again, nearest tn: after weeks in a low orbit it is a good part of a turn from where the
 * coast had it — a quarter, 26 days on —, and a departure re-aimed from the wrong side of the orbit paid 800 m/s for it (29 Dec 2026).
 */
export function placeAgain(home: string, X: Vec3, V: Vec3, t: number, place: Vec3, tn: number, earliest: number): number {
  const mu = info(home)!.mass,
    S = stateOf(home, t);
  const r = sub(X, S.pos),
    v = sub(V, S.vel);
  const { period, e } = elementsOf(mu, r, v);
  if (!Number.isFinite(period) || e > 0.5) return tn;
  let best = tn,
    bc = -2;
  for (let i = -120; i <= 120; i++) {
    const tt = tn + (period * i) / 240;
    if (tt < earliest) continue;
    const c = dot(unit(coastOrbit(home, mu, r, v, tt - t, t).r), place);
    if (c > bc) (bc = c), (best = tt);
  }
  return best;
}

export function stateAt(p: OurPath, t: number): { X: Vec3; V: Vec3 } | null {
  const T = p.times;
  if (!T.length || t < T[0]! - 1e-9 || t > T[T.length - 1]! + 1e-9) return null;
  let lo = 0,
    hi = T.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (T[m]! <= t) lo = m;
    else hi = m;
  }
  const h = T[hi]! - T[lo]!;
  if (!(h > 0)) return { X: p.pts[lo]!, V: p.vels[lo]! };
  const s = Math.min(Math.max((t - T[lo]!) / h, 0), 1);
  const s2 = s * s,
    s3 = s2 * s;
  const P0 = p.pts[lo]!,
    P1 = p.pts[hi]!,
    V0 = p.vels[lo]!,
    V1 = p.vels[hi]!;
  const h00 = 2 * s3 - 3 * s2 + 1,
    h10 = s3 - 2 * s2 + s,
    h01 = -2 * s3 + 3 * s2,
    h11 = s3 - s2;
  const d00 = (6 * s2 - 6 * s) / h,
    d10 = 3 * s2 - 4 * s + 1,
    d01 = (-6 * s2 + 6 * s) / h,
    d11 = 3 * s2 - 2 * s;
  const X = [0, 1, 2].map((i) => h00 * P0[i]! + h10 * h * V0[i]! + h01 * P1[i]! + h11 * h * V1[i]!) as Vec3;
  const V = [0, 1, 2].map((i) => d00 * P0[i]! + d10 * V0[i]! + d01 * P1[i]! + d11 * V1[i]!) as Vec3;
  return { X, V };
}

/** The closest approach to a body from index `from` on. */
function closest(p: OurPath, id: string, from = 0) {
  let best = { d: Infinity, i: -1 };
  for (let i = from; i < p.pts.length; i++) {
    const d = norm(sub(p.pts[i]!, stateOf(id, p.times[i]!).pos));
    if (d < best.d) best = { d, i };
  }
  return best;
}

/** The normal of a body's orbit round its primary (the ecliptic's for the Sun). */
function orbitNormal(id: string, t: number): Vec3 {
  const b = info(id);
  if (!b || !b.parent) return [0, 0, 1];
  const s = stateOf(id, t),
    q = stateOf(b.parent, t);
  return unit(cross(sub(s.pos, q.pos), sub(s.vel, q.vel)));
}

/**
 * The arrival at a body on a path: the B-plane of its hyperbola (the osculating one where the path
 * enters its sphere of influence, or at the closest approach): the impact parameter's components
 * along T (in the body's orbital plane) and R, the speed at infinity, the closest approach.
 */
export function bPlane(p: OurPath, id: string, from = 0, mouthR = 0) {
  const b = info(id, mouthR)!;
  const ca = closest(p, id, from);
  if (ca.i < 0) return null;
  const soi = sphereOf(id, p.times[ca.i]!, mouthR);
  let j = ca.i;
  // (a massless target — the mouth — is aimed at from its closest approach: from afar the path
  // still curves round Saturn and the Sun; the approach's vector goes through zero smoothly)
  if (b.mass > 0) {
    for (let i = from; i <= ca.i; i++) {
      if (norm(sub(p.pts[i]!, stateOf(id, p.times[i]!).pos)) < soi) {
        j = i;
        break;
      }
    }
  }
  // (the hyperbola where the path crosses the sphere — between its two samples, Hermite's — not at the
  // first sample inside it: home's pull turns the osculating orbit along the approach, and a burn's
  // hundredth of a m/s that moved the first sample inside moved B by tens of km — the aim's Jacobian
  // was noise, a Moon departure's re-aim found no step and flew its rough plan, 800 km off)
  let tj = p.times[j]!;
  let sj = { X: p.pts[j]!, V: p.vels[j]! };
  if (b.mass > 0 && j > from && j < ca.i) {
    let lo = p.times[j - 1]!,
      hi = tj;
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      const q = stateAt(p, mid);
      if (!q) break;
      if (norm(sub(q.X, stateOf(id, mid).pos)) < soi) (hi = mid), (sj = q);
      else lo = mid;
    }
    tj = hi;
  }
  // (the closest approach between its samples too — the pass's height without the samples' ripple)
  const near = closestBetween(p, id, ca);
  // (outside the sphere: at that approach itself, not at its nearest sample, days apart across the planets — the sample jumped from
  // one trial to the next, the Jacobian was noise and a correction to Saturn stopped at its first step, 95 million km off: one
  // departure in three refused, 29 Dec 2026)
  if (b.mass > 0 && j === ca.i) {
    const q = stateAt(p, near.t);
    if (q) (tj = near.t), (sj = q);
  }
  const st = stateOf(id, tj);
  const r = sub(sj.X, st.pos),
    v = sub(sj.V, st.vel);
  let S: Vec3, B: Vec3, vinf: number;
  const caD = near.d;
  let rpOsc = caD;
  const vi2 = dot(v, v) - (2 * b.mass) / norm(r);
  if (b.mass > 0 && vi2 > 0) {
    const el = elementsOf(b.mass, r, v);
    rpOsc = el.rp;
    const hh = unit(el.h),
      ph = unit(el.evec),
      qh = cross(hh, ph);
    const s = Math.sqrt(Math.max(1 - 1 / (el.e * el.e), 0));
    S = unit(add(scale(ph, s), qh, el.e - 1 / el.e));
    vinf = Math.sqrt(vi2);
    B = scale(cross(S, hh), norm(el.h) / vinf);
  } else {
    S = unit(v);
    vinf = norm(v);
    B = sub(r, scale(S, dot(r, S)));
  }
  let T = cross(S, orbitNormal(id, tj));
  if (norm(T) < 1e-9) T = cross(S, [0, 0, 1]);
  T = unit(T);
  const R = cross(S, T);
  // (the pass's height: as flown, or — into the body, where the path stops — the periapsis of the hyperbola it is on as it comes to the
  // ground, which goes on smoothly below it. The one at the sphere's edge, home's pull since then left out, was some 110 km off: above
  // the ground when the path met it, the height then read where the path stopped, a few km under, whatever the aim did — it gave up
  // there, « aim rough », 29 Dec 2026)
  const impact = p.fate === "impact" && p.hit === id;
  if (impact && ca.i > from) {
    const S1 = stateOf(id, p.times[ca.i - 1]!);
    rpOsc = elementsOf(b.mass, sub(p.pts[ca.i - 1]!, S1.pos), sub(p.vels[ca.i - 1]!, S1.vel)).rp;
  }
  return {
    bT: dot(B, T),
    bR: dot(B, R),
    vinf,
    ca,
    entry: j,
    captured: b.mass > 0 && !(vi2 > 0),
    rp: impact ? rpOsc : caD,
  };
}

/** The closest approach's distance between the samples about it (a ternary search on Hermite's
 *  interpolation): the sampled one ripples by the step's chord as the path moves. */
function closestBetween(p: OurPath, id: string, ca: { d: number; i: number }): { d: number; t: number } {
  const at = { d: ca.d, t: p.times[ca.i]! };
  if (ca.i <= 0 || ca.i >= p.pts.length - 1) return at;
  const dist = (t: number) => {
    const q = stateAt(p, t);
    return q ? norm(sub(q.X, stateOf(id, t).pos)) : Infinity;
  };
  let lo = p.times[ca.i - 1]!,
    hi = p.times[ca.i + 1]!;
  for (let k = 0; k < 40; k++) {
    const a = lo + (hi - lo) / 3,
      b = hi - (hi - lo) / 3;
    if (dist(a) < dist(b)) hi = b;
    else lo = a;
  }
  const t = (lo + hi) / 2,
    d = dist(t);
  return d < ca.d ? { d, t } : at;
}

/** The impact parameter that gives a periapsis radius rp at a body (gravity's focusing). */
const bFor = (mass: number, rp: number, vinf: number) =>
  mass > 0 ? rp * Math.sqrt(1 + (2 * mass) / (rp * Math.max(vinf * vinf, 1e-30))) : rp;

/**
 * Back home after passing a body (or leaving it): the perigee of the osculating orbit around home
 * where the path leaves the passed body's sphere of influence [radius, M] — below the ground too, to
 * stay smooth — and the index of the real closest approach home after that.
 */
export function returnPerigee(p: OurPath, passed: string, home: string, from = 0) {
  const hb = info(home)!;
  const ca = closest(p, passed, from);
  if (ca.i < 0) return null;
  const soi = soiOf(passed, p.times[ca.i]!);
  let j = -1,
    j2 = -1;
  for (let i = ca.i; i < p.pts.length; i++) {
    const d = norm(sub(p.pts[i]!, stateOf(passed, p.times[i]!).pos));
    if (j < 0 && d > soi) j = i;
    if (d > 2 * soi) {
      j2 = i;
      break;
    }
  }
  if (j < 0) return null;
  const pe = closest(p, home, j);
  // (signed by the sense the ship goes round home, against the passed body's: a figure-8 free return
  // comes back the other way — the perigee's radius crosses zero smoothly as the fall turns radial)
  const n = orbitNormal(home === info(passed)?.parent ? passed : home, p.times[j]!);
  const hAt = (i: number) => {
    const st = stateOf(home, p.times[i]!);
    return elementsOf(hb.mass, sub(p.pts[i]!, st.pos), sub(p.vels[i]!, st.vel));
  };
  // the perigee as flown (smooth); into home or not reached, the osculating one well clear of the
  // passed body (below the ground too)
  const flown = pe.i > j && pe.i < p.pts.length - 1 && !(p.fate === "impact" && p.hit === home);
  const k = flown ? pe.i : j2 >= 0 ? j2 : j;
  const el = hAt(k);
  const rp = flown ? pe.d : el.rp;
  const sg = dot(el.h, n) >= 0 ? 1 : -1;
  return { rp, rps: sg * rp, exit: j, pe };
}

// ---- Newton's method, aimed with the n-body predictor

/**
 * Solves goals(x) = 0 (m goals, n ≥ m unknowns: the least change), the Jacobian by finite
 * differences; `step` the unknowns' differencing steps, `tol` the goals' tolerances.
 */
function solve(goals: (x: number[]) => number[] | null, x0: number[], step: number[], tol: number[], maxIt = 14) {
  let x = x0.slice();
  let r = goals(x);
  if (!r) return null;
  const cost = (q: number[]) => q.reduce((a, v, i) => a + (v / tol[i]!) ** 2, 0);
  // (Levenberg–Marquardt: the least-norm step damped by μ — a step that does not bring the goals closer
  // raises μ, turning it towards the gradient's descent, shorter; one that does lowers it. Gauss–Newton's
  // step, only halved, failed where a goal hardly answers the unknowns — a Moon departure's B·R, out of
  // its plane 180° on: the step chased it hundreds of m/s away and no fraction of it did better)
  let mu = 0;
  for (let it = 0; it < maxIt; it++) {
    if ((globalThis as { __planDebug?: boolean }).__planDebug)
      console.log(
        "solve",
        it,
        r.map((v, i) => (v / tol[i]!).toFixed(1)).join(" "),
        x.map((v) => (v * C).toFixed(2)).join(" "),
        "mu",
        mu.toExponential(1),
      );
    if (r.every((v, i) => Math.abs(v) < tol[i]!)) return { x, r, ok: true };
    const m = r.length,
      n = x.length;
    // J scaled: columns by the steps (dimensionless unknowns), rows by the tolerances
    const J: number[][] = Array.from({ length: m }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const xp = x.slice();
      xp[j] = xp[j]! + step[j]!;
      const rp = goals(xp);
      if (!rp) return { x, r, ok: false };
      for (let i = 0; i < m; i++) J[i]![j] = (rp[i]! - r[i]!) / tol[i]!;
    }
    // the step: dx = −Jᵀ (J Jᵀ + μI)⁻¹ r — μ from the scale of J Jᵀ, raised tenfold until the goals get closer
    const rs = r.map((v, i) => v / tol[i]!);
    const JJ = Array.from({ length: m }, (_, a) =>
      Array.from({ length: m }, (_, b) => J[a]!.reduce((s, _v, k) => s + J[a]![k]! * J[b]![k]!, 0)),
    );
    const scale0 = Math.max(...JJ.map((row, a) => row[a]!), 1e-300);
    if (!(mu > 0)) mu = 1e-9 * scale0;
    const c0 = cost(r);
    let done = false;
    for (let k = 0; k < 10; k++) {
      const y = gauss(
        JJ.map((row, a) => row.map((v, b) => v + (a === b ? mu : 0))),
        rs,
      );
      if (y) {
        const dx = Array.from({ length: n }, (_, q) => -J.reduce((s, row, i) => s + row[q]! * y[i]!, 0) * step[q]!);
        const xn = x.map((v, i) => v + dx[i]!);
        const rn = goals(xn);
        if (rn && cost(rn) < c0) {
          x = xn;
          r = rn;
          done = true;
          mu = Math.max(mu / 3, 1e-12 * scale0);
          break;
        }
      }
      mu *= 10;
    }
    if (!done) return { x, r, ok: false };
  }
  return { x, r, ok: r.every((v, i) => Math.abs(v) < tol[i]!) };
}

function gauss(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < 1e-300) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k] = M[r]![k]! - f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

// ---- the goals of a mission, measured on a predicted path

/** Tolerances of the aim: a few km at a moon, more across the planets (mid-course corrections follow). */
function aimTol(m: OurMission, inFlight = false) {
  if (m.goal.target === "wormhole") return 1e6 * KM;
  const far = m.type === "sibling" || (m.home === "sun" && m.goal.target !== "moon");
  // (in flight, the corrections close in: 5 km across the planets, 3 km near home — 10 once let a
  // correction stop 8 km off, the circle at the Moon 8 km off the height asked)
  return far ? (inFlight ? 5 : 300) * KM : (inFlight ? 3 : 10) * KM;
}

/** The goals' residuals on a path: B-plane at the target, and/or the perigee back home. */
function residuals(m: OurMission, p: OurPath, from: number, stage: Stage, mouthR: number, cart = false, withTime = false): number[] | null {
  const r = residualsCore(m, p, from, stage, mouthR, cart);
  // (a correction keeps the planned meeting time: without it the least change may slide along the
  // family of paths — the same pass a day later)
  if (!r || !withTime || stage !== "out" || m.type === "parent") return r;
  const bp = bPlane(p, m.goal.target, from, mouthR);
  if (!bp || bp.ca.i < 0) return null;
  return [...r, p.times[bp.ca.i]! - m.tArrive];
}

function residualsCore(m: OurMission, p: OurPath, from: number, stage: Stage, mouthR: number, cart = false): number[] | null {
  const g = m.goal;
  if (stage === "escape") {
    // (leaving home: the hyperbola's way out, where the path leaves home's sphere, against v∞)
    const hb = info(m.home)!;
    let j = -1;
    for (let i = from; i < p.pts.length; i++) {
      if (norm(sub(p.pts[i]!, stateOf(m.home, p.times[i]!).pos)) > soiOf(m.home, p.times[i]!)) {
        j = i;
        break;
      }
    }
    if (j < 0) return null;
    const st = stateOf(m.home, p.times[j]!);
    const r = sub(p.pts[j]!, st.pos),
      v = sub(p.vels[j]!, st.vel);
    const el = elementsOf(hb.mass, r, v);
    const vi2 = dot(v, v) - (2 * hb.mass) / norm(r);
    if (!(vi2 > 0) || el.e <= 1) return null;
    const hh = unit(el.h),
      ph = unit(el.evec),
      qh = cross(hh, ph);
    const S = unit(add(scale(ph, -Math.sqrt(1 - 1 / (el.e * el.e))), qh, el.e - 1 / el.e));
    const w = scale(S, Math.sqrt(vi2));
    return [w[0] - m.vinf![0], w[1] - m.vinf![1], w[2] - m.vinf![2]];
  }
  if (m.type === "parent") {
    const rp = returnPerigee(p, m.home, g.target, from);
    if (!rp) return null;
    m.retSign ??= rp.rps >= 0 ? 1 : -1;
    return [rp.rps - m.retSign * (info(g.target)!.radius + g.altM / M_METRES)];
  }
  if (stage === "back") {
    const rp = returnPerigee(p, g.target, m.home, from);
    if (!rp) return null;
    m.retSign ??= rp.rps >= 0 ? 1 : -1;
    return [rp.rps - m.retSign * (info(m.home)!.radius + g.returnAltM / M_METRES)];
  }
  const tb = info(g.target, mouthR)!;
  const bp = bPlane(p, g.target, from, mouthR);
  if (!bp) return null;
  const bStar = bFor(tb.mass, tb.radius + (tb.mass > 0 ? g.altM / M_METRES : 0), bp.vinf) * (tb.mass > 0 ? 1 : 0);
  // (the pass's height as flown — the closest approach: home's pull inside the target's sphere
  // moves it from the B-plane's two-body value)
  const rpT = tb.radius + (tb.mass > 0 ? g.altM / M_METRES : 0);
  if (g.arrival === "freeReturn") {
    // (a free return: the pass's height and the perigee back home — the pass's side kept by
    // continuity from the first aim, its direction in the B-plane left free)
    const rp = returnPerigee(p, g.target, m.home, from);
    if (!rp) return null;
    m.retSign ??= rp.rps >= 0 ? 1 : -1;
    return [bp.rp - rpT, rp.rps - m.retSign * (info(m.home)!.radius + g.returnAltM / M_METRES)];
  }
  // (a massless target — the mouth: straight at it; far off, the B-plane's point (linear);
  // near, the height as flown, on the chosen side)
  if (!(tb.mass > 0)) return [bp.bT, bp.bR];
  if (cart) return [bp.bT - bStar * m.bDir[0], bp.bR - bStar * m.bDir[1]];
  // (the side: the angle from the chosen direction in the B-plane, as an arc at the pass)
  const ang = Math.atan2(m.bDir[0] * bp.bR - m.bDir[1] * bp.bT, m.bDir[0] * bp.bT + m.bDir[1] * bp.bR);
  return [bp.rp - rpT, ang * bStar];
}

/**
 * Aims a burn at time tn from (X, V, t) — the burn's Δv [P, N, R] the unknowns (3), from dv0 —
 * so that the mission's goals are met. Returns the Δv and the path, or null.
 */
type Stage = "out" | "back" | "escape";

function aim(
  m: OurMission,
  X: Vec3,
  V: Vec3,
  t: number,
  tn: number,
  dv0: Vec3,
  stage: Stage,
  o: PlanOptions,
  moveTime = false,
  coarse = false,
  withTime = false,
  inFlight = false,
) {
  const tMax = Math.max(m.tEnd - t, 0) * 1.15 + 2 * DAY;
  // (a finer integration than the map's: the aim differentiates the path)
  const run = (dv: Vec3, tb: number) =>
    predictOurs(X, V, t, [{ t: tb, dv }], { tMax, maxSteps: 200000, mouthR: o.mouthR, accel: o.accel, step: coarse ? 0.05 : 0.02 });
  let cart = false;
  // (the meeting time kept for a moon's — days of flight, where the least change slides along the
  // family; not across the planets: an hour's slip after years is nothing, correcting it hundreds of m/s)
  const timed = withTime && stage === "out" && m.type === "direct" && m.home !== "sun";
  const goals = (x: number[]) => residuals(m, run([x[0]!, x[1]!, x[2]!], moveTime ? tn + x[3]! : tn), 0, stage, o.mouthR, cart, timed);
  const nGoals = stage === "escape" ? 3 : stage === "back" || m.type === "parent" ? 1 : 2;
  // (leaving a moon for its planet: the perigee is very sensitive to the burn — tens of km of it
  // are the integration's noise; the correction halfway down takes the rest)
  const tol: number[] = new Array(nGoals).fill(
    stage === "escape" ? 0.3 * MS : m.type === "parent" && stage === "out" && !inFlight ? 60 * KM : aimTol(m, inFlight),
  );
  if (timed) tol.push(300 / M_SECONDS);
  // (a departure to a moon, ~180° from it: its side in the B-plane — out of the moon's orbital plane —
  // hardly answers the burn (a plane change turns about a line through the meeting point); asked of
  // it, the aim chased it with tens of m/s of normal Δv. Left loose here, the height aimed: the mid-course
  // correction, 90° on, sets the side for little)
  if (moveTime && stage === "out" && m.type === "direct" && m.goal.arrival !== "freeReturn" && nGoals >= 2) tol[1] = tol[1]! * 30;
  // (the burn's time too, for a departure: moving it along the orbit turns the way out — cheaper
  // than a radial Δv; its step, a second, weighs as 0.05 m/s in the least change)
  const x0 = moveTime ? [...dv0, 0] : [...dv0];
  const step = moveTime ? [0.05 * MS, 0.05 * MS, 0.05 * MS, 1 / M_SECONDS] : [0.05 * MS, 0.05 * MS, 0.05 * MS];
  // (a B-plane aim from afar: its point first, then the height as flown)
  let start = x0;
  if (stage === "out" && m.goal.arrival !== "freeReturn" && m.type !== "parent") {
    cart = true;
    const r0 = solve(
      goals,
      x0,
      step,
      tol.map((x) => 5 * x),
      10,
    );
    cart = false;
    if (r0) start = r0.x;
  }
  const res = solve(goals, start, step, coarse ? tol.map((x) => 10 * x) : tol, coarse ? 5 : 10);
  if (!res) return null;
  const dv: Vec3 = [res.x[0]!, res.x[1]!, res.x[2]!];
  const tb = moveTime ? tn + res.x[3]! : tn;
  return { dv, t: tb, ok: res.ok, path: run(dv, tb), r: res.r };
}

// ---- a burn that lasts

/** What a departure may cost over the impulse it stands for, before it is no plan: the losses of a long burn, not a chase. */
const FAIR = { times: 1.3, more: 150 * MS };

/** The most a departure worth `ideal` may cost [c]. */
export const fairBurn = (ideal: number) => FAIR.times * ideal + FAIR.more;
/** A departure refused: the engine too weak for one burn; the aim gone far over what the transfer is worth. */
export const tooWeak = (home: string, ideal: number, o: PlanOptions) => ({
  error: tf(
    "Transfer: the engine is too weak to leave {0} in one burn from this orbit ({1} of it for {2}) — a higher orbit, or more thrust",
    nameOf(info(home)),
    days(2 * halfBurn(ideal, o)),
    kms(ideal),
  ),
});
export const tooDear = (to: string, dv: number, ideal: number) => ({
  error: tf(
    "Transfer: the departure found towards {0} would cost {1}, the transfer is worth {2} — try another date or another orbit",
    to,
    kms(dv),
    kms(ideal),
  ),
});

/** Half the time a Δv takes the engine [M] (an impulse: none). */
export const halfBurn = (dv: number, o: PlanOptions) => ((o.accel ?? 0) > 0 ? dv / o.accel! / 2 : 0);

/**
 * The long burn worth an impulse: a departure's first guess is an impulse at t1; the engine gives it over minutes — twenty for the
 * Endurance's 0.23 g, a quarter of a turn —, turning with the velocity and climbing meanwhile, and what it leaves the ship on is not the
 * transfer's ellipse: far short of the Moon, the aim then had nothing to hold on to (a plan of 5.5 km/s, one of 897 km/s, refusals —
 * 29 Dec 2026). Here the burn, as the predictor flies it, that leaves the ship on the impulse's own orbit about `home`: its energy, its
 * periapsis's direction, its plane. Found engine by engine, from one strong enough to be an impulse down to the ship's (each answer
 * starts the next); a few turns' fractions integrated, no more. Null: none (too weak to leave in one burn).
 */
export function longBurn(X: Vec3, V: Vec3, t: number, home: string, t1: number, dv0: Vec3, o: PlanOptions): { t: number; dv: Vec3 } | null {
  const acc = o.accel ?? 0;
  const mu = info(home)!.mass;
  const size = norm(dv0);
  if (!(acc > 0) || !(size > 0)) return { t: t1, dv: dv0 };
  const about = (p: OurPath) => {
    const k = p.pts.length - 1;
    const S = stateOf(home, p.times[k]!);
    return { r: sub(p.pts[k]!, S.pos), v: sub(p.vels[k]!, S.vel), X: p.pts[k]!, V: p.vels[k]!, t: p.times[k]! };
  };
  const free = about(predictOurs(X, V, t, [], { tMax: Math.max(t1 - t, 0) + 1e-9, maxSteps: 40000, mouthR: o.mouthR }));
  const want = elementsOf(mu, free.r, add(free.v, nodeDvHome(free.X, free.V, free.t, dv0)));
  // (the turn the ship makes during the burn [rad]: under a twentieth, an impulse)
  const turn = (a: number) => (size / a) * Math.sqrt(mu / norm(free.r) ** 3);
  if (turn(acc) < 0.05 || !(want.e > 1e-3)) return { t: t1, dv: dv0 };
  const h = unit(want.h),
    p = unit(want.evec),
    q = cross(h, p);
  const v1 = norm(free.v) + size;
  // (its size and its time only: along the impulse's own direction, turning with the velocity — a radial part would turn the periapsis
  // too, at a price)
  const u = unit(dv0);
  let x = [size, 0];
  for (let a = (acc * turn(acc)) / 0.1; ; a = Math.max(a / 2, acc)) {
    const goals = (y: number[]) => {
      const T = y[0]! / a;
      // (no burn of three turns, nor backwards)
      if (!(T > 0 && T * Math.sqrt(mu / norm(free.r) ** 3) < 20)) return null;
      const s = about(
        predictOurs(X, V, t, [{ t: t1 + y[1]!, dv: scale(u, y[0]!) }], {
          tMax: Math.max(t1 + y[1]! - t, 0) + 0.52 * T + 1e-6,
          maxSteps: 40000,
          mouthR: o.mouthR,
          accel: a,
        }),
      );
      const el = elementsOf(mu, s.r, s.v);
      return [(el.eps - want.eps) / v1, Math.atan2(dot(el.evec, q), dot(el.evec, p))];
    };
    const got = solve(goals, x, [0.5 * MS, 1 / M_SECONDS], [1 * MS, 1e-3], 12);
    if (!got?.ok) return null;
    x = got.x;
    // (a weaker engine only costs more)
    if (x[0]! > fairBurn(size)) return null;
    if (a <= acc) break;
  }
  return { t: t1 + x[1]!, dv: scale(u, x[0]!) };
}

// ---- the plans

/** The ship's orbit around the reference body now. */
function parking(X: Vec3, V: Vec3, t: number) {
  const ref = referenceBody(X, t);
  const b = info(ref)!;
  const st = stateOf(ref, t);
  return { ref, b, el: elementsOf(b.mass, sub(X, st.pos), sub(V, st.vel)) };
}

/** a body's name in the player's language */
const nameOf = (b: { name: string } | null | undefined) => tf(b?.name ?? "its planet");
const km = (d: number) => `${Math.round(d / KM).toLocaleString(numLocale())} km`;
const kms = (v: number) => (v * C >= 1000 ? `${num((v * C) / 1000, 2)} km/s` : `${(v * C).toFixed(0)} m/s`);
const days = (dt: number) => (dt >= 2 * DAY ? tf("{0} d", num(dt / DAY, 1)) : `${num(dt / (DAY / 24), 1)} h`);

/** A circular orbit at a height around the reference body: two burns (Hohmann), or one. */
export function planOurOrbit(X: Vec3, V: Vec3, t: number, altM0: number, o: PlanOptions): OurPlanResult {
  const { ref, b } = parking(X, V, t);
  const altM = clearOfRings(ref, altM0).altM;
  if (ref === "sun" && !(altM > 0)) return { error: tf("Orbit: near a body first") };
  const rt = b.radius + altM / M_METRES;
  const t1 = t + o.lead;
  const free = predictOurs(X, V, t, [], { tMax: o.lead * 1.2 + 1e-3, maxSteps: 20000, mouthR: o.mouthR, accel: o.accel });
  const s1 = stateAt(free, t1);
  if (!s1) return { error: tf("Orbit: no path to plan from") };
  const P = stateOf(ref, t1);
  const r = sub(s1.X, P.pos),
    v = sub(s1.V, P.vel);
  const R = norm(r);
  let n = cross(r, v);
  if (norm(n) < 1e-30) n = cross(r, [0, 0, 1]);
  const along = unit(cross(unit(n), r)); // horizontal, in the orbit's sense
  const mission: OurMission = {
    goal: { kind: "orbit", target: ref, arrival: "orbit", altM, returnAltM: 0 },
    home: ref,
    type: "orbit",
    bDir: [1, 0],
    tEnd: t1,
    tArrive: t1,
  };
  const want = (vmag: number) => nodeDvComponents(s1.X, s1.V, t1, sub(scale(along, vmag), v));
  // (already there — within a kilometre: a circularization where it is; beyond, the Hohmann — within 1 % of
  // the radius once, 18 km at the Moon: asked 100 from 106, it circled at 106)
  if (Math.abs(R - rt) * M_METRES < 1000) {
    const dv = nodeDvComponents(s1.X, s1.V, t1, sub(circularVelocity(ref, b.mass, r, v, t1).v, v));
    const nodes: PlanNode[] = [{ t: t1, dv, role: "circ", body: ref, then: "circularize" }];
    const path = predictOurs(X, V, t, nodes, { mouthR: o.mouthR, accel: o.accel, maxSteps: 4000 });
    return { nodes, mission, path, note: tf("circular orbit at {0} around {1} · Δv {2}", km(R - b.radius), nameOf(b), kms(norm(dv))) };
  }
  const a = (R + rt) / 2;
  // (the transfer's far apsis on the path the ship will fly — the oblateness's pull, the Moon's: two bodies
  // leave it ~15 km short of 1 000 km from a low Earth orbit —: the departure's speed found by the secant
  // on it, the arrival's burn to the mean circle there)
  const up = rt > R;
  const far = (vmag: number) => {
    const V1 = add(s1.V, nodeDvHome(s1.X, s1.V, t1, want(vmag)));
    const path = predictOurs(s1.X, V1, t1, [], {
      tMax: 0.75 * 2 * Math.PI * Math.sqrt(a ** 3 / b.mass),
      maxSteps: 20000,
      mouthR: o.mouthR,
    });
    let k = -1,
      best = up ? -Infinity : Infinity;
    for (let i = 1; i < path.pts.length; i++) {
      const d = norm(sub(path.pts[i]!, stateOf(ref, path.times[i]!).pos));
      if (up ? d > best : d < best) (best = d), (k = i);
    }
    return { r: best, k, path };
  };
  let v1 = Math.sqrt(b.mass * (2 / R - 1 / a)),
    f1 = far(v1),
    v0 = v1 * (1 + (up ? 1 : -1) * 1e-3),
    f0 = far(v0);
  for (let it = 0; it < 6 && Math.abs(f1.r - rt) * M_METRES > 50 && f1.r !== f0.r; it++) {
    const v2 = v1 + ((rt - f1.r) * (v1 - v0)) / (f1.r - f0.r);
    (v0 = v1), (f0 = f1), (v1 = v2), (f1 = far(v1));
  }
  const dv1 = want(v1);
  const at = f1.k > 0 ? { X: f1.path.pts[f1.k]!, V: f1.path.vels[f1.k]!, t: f1.path.times[f1.k]! } : null;
  const t2 = at ? at.t : t1 + Math.PI * Math.sqrt(a ** 3 / b.mass);
  const dv2: Vec3 = at
    ? (() => {
        const P2 = stateOf(ref, at.t);
        const rr = sub(at.X, P2.pos),
          vv = sub(at.V, P2.vel);
        return nodeDvComponents(at.X, at.V, at.t, sub(circularVelocity(ref, b.mass, rr, vv, at.t).v, vv));
      })()
    : [Math.sqrt(b.mass / rt) - Math.sqrt(b.mass * (2 / rt - 1 / a)), 0, 0];
  const nodes: PlanNode[] = [
    { t: t1, dv: dv1, role: "depart" },
    { t: t2, dv: dv2, role: "circ", body: ref, then: "circularize" },
  ];
  mission.tEnd = t2;
  mission.tArrive = t2;
  const path = predictOurs(X, V, t, nodes, {
    mouthR: o.mouthR,
    accel: o.accel,
    maxSteps: 8000,
    tMax: t2 - t + Math.PI * Math.sqrt(rt ** 3 / b.mass),
  });
  return {
    nodes,
    mission,
    path,
    note: tf(
      "Hohmann to {0} around {1} · {2} then {3} in {4}",
      km(rt - b.radius),
      nameOf(b),
      kms(norm(dv1)),
      kms(Math.abs(dv2[0])),
      days(t2 - t1),
    ),
  };
}

/** A transfer from the reference body's neighbourhood to a target body (or the wormhole's mouth). */
/** A height clear of a body's rings (Saturn's: out to 2.42 radii): raised above them, with a note. */
function clearOfRings(id: string, altM: number) {
  const b = solarBody(id);
  const ring = b?.rings;
  if (!b || !ring) return { altM, note: "" };
  const min = (ring.outer * 1.08 - 1) * b.radius * M_METRES;
  return altM >= min ? { altM, note: "" } : { altM: min, note: ` · ${tf("raised above the rings to {0}", km(min / M_METRES))}` };
}

export function planOurTransfer(X: Vec3, V: Vec3, t: number, goal0: OurGoal, o: PlanOptions): OurPlanResult {
  if (isLagrangeId(goal0.target) || isProbe(goal0.target)) return planLagrangeTransfer(X, V, t, goal0, o);
  const home = referenceBody(X, t);
  const clear = clearOfRings(goal0.target === home ? home : goal0.target, goal0.altM);
  const goal = { ...goal0, altM: clear.altM };
  const res = planOurTransferRaw(X, V, t, goal, home, o);
  if (!("error" in res) && clear.note) res.note += clear.note;
  return res;
}

function planOurTransferRaw(X: Vec3, V: Vec3, t: number, goal: OurGoal, home: string, o: PlanOptions): OurPlanResult {
  const tb = info(goal.target, o.mouthR);
  const hb = info(home)!;
  if (!tb) return { error: tf("Transfer: select a target (Tab, or a click on the map)") };
  if (goal.target === home) return planOurOrbit(X, V, t, goal.altM, o);
  if (goal.arrival === "freeReturn" && tb.parent !== home)
    return { error: tf("Free return: from an orbit around {0} (a moon's)", nameOf(info(tb.parent ?? "sun"))) };
  if (tb.parent === home) return planDirect(X, V, t, goal, home, o);
  if (hb.parent === goal.target) return planToParent(X, V, t, goal, home, o);
  if (tb.parent && tb.parent === hb.parent) return planSibling(X, V, t, goal, home, o);
  // (further: through a stop — the target's planet first, or home's planet)
  if (tb.parent && info(tb.parent)?.parent === hb.parent) {
    const r = planSibling(
      X,
      V,
      t,
      { ...goal, target: tb.parent, arrival: "orbit", altM: Math.max(goal.altM, 0.5 * info(tb.parent)!.radius * M_METRES) },
      home,
      o,
    );
    return "error" in r
      ? r
      : { ...r, note: tf("first to {0}: {1} — then plan {2} from there", nameOf(info(tb.parent)), r.note, nameOf(tb)) };
  }
  if (hb.parent && hb.parent !== "sun") {
    const r = planToParent(X, V, t, { ...goal, target: hb.parent, arrival: "orbit", altM: 400e3 }, home, o);
    return "error" in r
      ? r
      : { ...r, note: tf("first back to {0}: {1} — then plan {2} from there", nameOf(info(hb.parent)), r.note, nameOf(tb)) };
  }
  return { error: tf("Transfer: no plan from {0} to {1}", nameOf(hb), nameOf(tb)) };
}

/**
 * The target goes round the body the ship is near (the Earth → the Moon; the Sun → a planet):
 * Lambert over the departure times of a turn of the ship's orbit and a range of flight times (the
 * least Δv), then aimed on the target's B-plane — and for a free return on the perigee back home.
 */
function planDirect(X: Vec3, V: Vec3, t: number, goal: OurGoal, home: string, o: PlanOptions): OurPlanResult {
  const hb = info(home)!,
    tb = info(goal.target, o.mouthR)!;
  const mu = hb.mass;
  const P0 = stateOf(home, t);
  const el = elementsOf(mu, sub(X, P0.pos), sub(V, P0.vel));
  const T0 = stateOf(goal.target, t);
  const rT = norm(sub(T0.pos, P0.pos));
  const r0 = norm(sub(X, P0.pos));
  const Ttgt = 2 * Math.PI * Math.sqrt(rT ** 3 / mu);
  // (a low orbit, the target far out: a tangent burn when the target crosses the orbit's plane)
  if (Number.isFinite(el.period) && el.period < 0.2 * Ttgt) return planFromParking(X, V, t, goal, home, el, o);
  // (else Lambert, over the synodic period)
  const window = Number.isFinite(el.period) ? Math.min(1 / Math.abs(1 / el.period - 1 / Ttgt), 2 * 365.25 * DAY) : Ttgt / 4;
  const free = predictOurs(X, V, t, [], { tMax: o.lead + window * 1.02, maxSteps: 60000, mouthR: o.mouthR, accel: o.accel });
  const tofH = Math.PI * Math.sqrt(((r0 + rT) / 2) ** 3 / mu);
  const tofs = goal.arrival === "freeReturn" ? [0.62, 0.7, 0.78, 0.86, 0.94] : [0.7, 0.8, 0.9, 1, 1.1, 1.25];
  const nT = 72;
  let best: { cost: number; t1: number; tof: number; dv: Vec3; X1: Vec3; V1: Vec3 } | null = null;
  const nrm = unit(el.h);
  for (let i = 0; i < nT; i++) {
    const t1 = t + o.lead + (window * i) / nT;
    const s1 = stateAt(free, t1);
    if (!s1) break;
    const A1 = stateOf(home, t1);
    const r1 = sub(s1.X, A1.pos),
      v1s = sub(s1.V, A1.vel);
    for (const k of tofs) {
      const tof = k * tofH;
      const A2 = stateOf(home, t1 + tof),
        B2 = stateOf(goal.target, t1 + tof);
      const L = lambert(mu, r1, sub(B2.pos, A2.pos), tof, nrm);
      if (!L) continue;
      const dvH = sub(L.v1, v1s);
      const vinf = norm(sub(L.v2, sub(B2.vel, A2.vel)));
      const rp = tb.radius + goal.altM / M_METRES;
      const cap = goal.arrival === "orbit" && tb.mass > 0 ? Math.sqrt(vinf * vinf + (2 * tb.mass) / rp) - Math.sqrt(tb.mass / rp) : 0;
      const cost = norm(dvH) + cap;
      if (!best || cost < best.cost) best = { cost, t1, tof, dv: dvH, X1: s1.X, V1: s1.V };
    }
  }
  if (!best) return { error: tf("Transfer: no path to {0} found", nameOf(tb)) };
  const mission: OurMission = {
    goal,
    home,
    type: "direct",
    bDir: [1, 0],
    tEnd: best.t1 + best.tof * (goal.arrival === "freeReturn" ? 2.4 : 1.1),
    tArrive: best.t1 + best.tof,
  };
  const dv0 = nodeDvComponents(best.X1, best.V1, best.t1, best.dv);
  return aimAndBuild(X, V, t, mission, best.t1, dv0, o);
}

/** Time from periapsis to radius r on an ellipse (a, e) around mu (the outbound leg). */
function timeToRadius(mu: number, a: number, e: number, r: number) {
  const cE = Math.max(-1, Math.min(1, (1 - r / a) / e));
  const E = Math.acos(cE);
  return (E - e * Math.sin(E)) / Math.sqrt(mu / a ** 3);
}

/**
 * From a low orbit to a moon far out (the Earth's to the Moon): as the Apollo and Artemis flights,
 * one burn along the velocity at the point opposite where the ellipse meets the moon — when the
 * moon crosses the orbit's plane, so that no plane change is paid (the wait: up to half its month).
 * The flight time: 70 % of a Hohmann transfer's for a free return (~3.5 days to the Moon), 85 %
 * else. The ship's orbit is carried to the burn by two-body mechanics; then aimed from there.
 */
function planFromParking(
  X: Vec3,
  V: Vec3,
  t: number,
  goal: OurGoal,
  home: string,
  el: ReturnType<typeof elementsOf>,
  o: PlanOptions,
): OurPlanResult {
  // (this crossing of the orbit's plane, else the next ones: a plan that misses its body is not one)
  let first: OurPlanResult | null = null;
  for (let skip = 0; skip < 3; skip++) {
    const p = planParkingAt(X, V, t, goal, home, el, o, skip);
    if (!("error" in p)) return p;
    first ??= p;
  }
  return first!;
}

/**
 * The burn along the velocity, from a low round orbit (r0v, v0v at t), whose ellipse is at `rel` — the target from home — at tArr, `tof`
 * after it: its time, within half a turn of the one that suits (the ship is where its orbit has it), and its velocity there from home, the
 * angle it has turned (nu).
 */
export function tangentDeparture(
  home: string,
  mu: number,
  r0v: Vec3,
  v0v: Vec3,
  period: number,
  t: number,
  rel: Vec3,
  hh: Vec3,
  tArr: number,
  tof: number,
  o: PlanOptions,
): { t1: number; dv0: Vec3; half: number; v2: Vec3; nu: number } {
  const r0 = norm(r0v);
  // the ellipse from r0 that reaches the target's distance in tof (its apoapsis a little beyond)
  const rArr = norm(rel);
  let lo = rArr * 1.0001,
    hi = rArr * 50;
  const tofAt = (ra: number) => timeToRadius(mu, (r0 + ra) / 2, (ra - r0) / (ra + r0), rArr);
  for (let k = 0; k < 80; k++) {
    const mid = Math.sqrt(lo * hi);
    if (tofAt(mid) > tof) lo = mid;
    else hi = mid;
  }
  const ra = Math.sqrt(lo * hi);
  const a = (r0 + ra) / 2,
    e = (ra - r0) / (ra + r0);
  const nu = Math.acos(Math.max(-1, Math.min(1, ((a * (1 - e * e)) / rArr - 1) / e)));
  // the burn's place: the target's direction at the arrival, in the plane, turned back by ν
  const u = unit(sub(rel, scale(hh, dot(rel, hh))));
  const ph = add(scale(u, Math.cos(nu)), cross(hh, u), -Math.sin(nu));
  const tAim = tArr - tofAt(ra);
  // (the burn's first half before t1: time for it)
  const half = 1.2 * halfBurn(Math.sqrt(mu * (2 / r0 - 1 / a)) - Math.sqrt(mu / r0), o);
  // (never in the past: a window open now, the turn to come is searched)
  const mid = Math.max(tAim, t + o.lead + half + 0.5 * period);
  let t1 = mid,
    bc = -2;
  for (let i = -120; i <= 120; i++) {
    const tt = mid + (period * i) / 240;
    const c = dot(unit(coastOrbit(home, mu, r0v, v0v, tt - t, t).r), ph);
    if (c > bc) (bc = c), (t1 = tt);
  }
  const k1 = coastOrbit(home, mu, r0v, v0v, t1 - t, t);
  const r1 = norm(k1.r);
  const vp = Math.sqrt(mu * (2 / r1 - 2 / (r1 + ra)));
  const q = scale(add(scale(ph, -Math.sin(nu)), cross(hh, ph), e + Math.cos(nu)), Math.sqrt(mu / (a * (1 - e * e))));
  return { t1, dv0: [vp - norm(k1.v), 0, 0], half, v2: q, nu };
}

function planParkingAt(
  X: Vec3,
  V: Vec3,
  t: number,
  goal: OurGoal,
  home: string,
  el: ReturnType<typeof elementsOf>,
  o: PlanOptions,
  skip: number,
): OurPlanResult {
  const hb = info(home)!;
  const mu = hb.mass;
  const P0 = stateOf(home, t);
  const r0v = sub(X, P0.pos),
    v0v = sub(V, P0.vel);
  const r0 = norm(r0v);
  const rT = norm(sub(stateOf(goal.target, t).pos, P0.pos));
  const Ttgt = 2 * Math.PI * Math.sqrt(rT ** 3 / mu);
  const tofH = Math.PI * Math.sqrt(((r0 + rT) / 2) ** 3 / mu);
  const tof = (goal.arrival === "freeReturn" ? 0.7 : 0.85) * tofH;
  const rel = (tt: number) => sub(stateOf(goal.target, tt).pos, stateOf(home, tt).pos);
  // the arrival: the first crossing of the orbit's plane by the target (or now, if it stays in it)
  const tA0 = t + o.lead + el.period + tof;
  // (the orbit's plane as it will be when the ship leaves: its node turns, some 5° a day in a low orbit — a wait of
  // eight days in today's plane left the Moon tens of degrees out of it: « Moon periapsis 154,403 km » for 100 asked, 29 Dec 2026)
  const planeAt = (tt: number) => normalAt(home, mu, el, t, tt - tof);
  const off = (tt: number) => dot(rel(tt), planeAt(tt)) / rT;
  let left = skip;
  let tArr = tA0;
  const nS = 240;
  let prev = off(tA0);
  if (Math.abs(prev) > 0.01 || skip > 0) {
    for (let i = 1; i <= nS * (1 + skip); i++) {
      const tt = tA0 + (Ttgt * i) / nS;
      const cur = off(tt);
      if (Math.sign(cur) !== Math.sign(prev) && left-- <= 0) {
        let lo = tt - Ttgt / nS,
          hi = tt;
        for (let k = 0; k < 50; k++) {
          const mid = (lo + hi) / 2;
          if (Math.sign(off(mid)) === Math.sign(off(lo))) lo = mid;
          else hi = mid;
        }
        tArr = (lo + hi) / 2;
        break;
      }
      prev = cur;
    }
  }
  const { t1, dv0, half } = tangentDeparture(home, mu, r0v, v0v, el.period, t, rel(tArr), planeAt(tArr), tArr, tof, o);
  const mission: OurMission = {
    goal,
    home,
    type: "direct",
    bDir: [1, 0],
    tEnd: t1 + tof * (goal.arrival === "freeReturn" ? 2.5 : 1.1),
    tArrive: t1 + tof,
  };
  // (aimed from a quarter turn before the burn — a wait of days in a low orbit is not integrated;
  // the burn may move along the orbit)
  const ts = Math.max(t, t1 - Math.max(0.25 * el.period, 1.5 * half));
  const k0 = ts > t ? coastState(home, mu, X, V, t, ts) : { r: r0v, v: v0v };
  const As = stateOf(home, ts);
  const plan = aimAndBuild(add(As.pos, k0.r), add(As.vel, k0.v), ts, mission, t1, dv0, o, t);
  if ("error" in plan) return plan;
  if (t1 - t > 0.5 * DAY) plan.note = tf("{0} in the orbit's plane in {1} · {2}", nameOf(info(goal.target)), days(t1 - t), plan.note);
  return plan;
}

/**
 * Home goes round the target (the Moon → the Earth): an escape from the ship's orbit whose way out
 * leaves the ship behind home's motion, so that it falls to the target's perigee; then aimed.
 */
function planToParent(X: Vec3, V: Vec3, t: number, goal: OurGoal, home: string, o: PlanOptions): OurPlanResult {
  const hb = info(home)!,
    tb = info(goal.target)!;
  const A = stateOf(home, t),
    B = stateOf(goal.target, t);
  const el = elementsOf(hb.mass, sub(X, A.pos), sub(V, A.vel));
  if (!Number.isFinite(el.period)) return { error: tf("Transfer: in an orbit around {0} first", nameOf(hb)) };
  const rA = norm(sub(A.pos, B.pos));
  const vA = sub(A.vel, B.vel);
  const rpT = tb.radius + goal.altM / M_METRES;
  const vApo = Math.sqrt((2 * tb.mass * rpT) / (rA * (rA + rpT)));
  const vinf = Math.max(norm(vA) - vApo, 1e-9);
  const S = unit(scale(vA, -1));
  const r0 = norm(sub(X, A.pos));
  const e = 1 + (r0 * vinf * vinf) / hb.mass;
  const s = Math.sqrt(1 - 1 / (e * e));
  const phi = Math.atan2(e - 1 / e, -s);
  const hh = unit(el.h);
  const Sp = unit(sub(S, scale(hh, dot(S, hh))));
  const ph = add(scale(Sp, Math.cos(phi)), cross(hh, Sp), -Math.sin(phi));
  const lead = o.lead + 1.2 * halfBurn(Math.sqrt(vinf * vinf + (2 * hb.mass) / r0) - Math.sqrt(hb.mass / r0), o);
  const free = predictOurs(X, V, t, [], { tMax: lead + el.period * 1.05, maxSteps: 20000, mouthR: o.mouthR, accel: o.accel });
  let bestT = t + lead,
    bestC = -2;
  for (let i = 0; i < 180; i++) {
    const t1 = t + lead + (el.period * i) / 180;
    const s1 = stateAt(free, t1);
    if (!s1) break;
    const c = dot(unit(sub(s1.X, stateOf(home, t1).pos)), ph);
    if (c > bestC) (bestC = c), (bestT = t1);
  }
  const s1 = stateAt(free, bestT)!;
  const v1 = norm(sub(s1.V, stateOf(home, bestT).vel));
  const r1 = norm(sub(s1.X, stateOf(home, bestT).pos));
  const dv0: Vec3 = [Math.sqrt(vinf * vinf + (2 * hb.mass) / r1) - v1, 0, 0];
  const tFall = Math.PI * Math.sqrt(((rA + rpT) / 2) ** 3 / tb.mass);
  const mission: OurMission = { goal, home, type: "parent", bDir: [1, 0], tEnd: bestT + tFall * 1.1, tArrive: bestT + tFall };
  return aimAndBuild(X, V, t, mission, bestT, dv0, o);
}

/** A way out of home's sphere: when it leaves it, how long it flies, and its velocity there from home. */
export interface Departure {
  td: number;
  tof: number;
  vinfD: Vec3;
}

/**
 * The cheapest way from a low orbit about `home` to a moving state `to` (a planet, a Lagrange point) round the body both turn about: the
 * departures over `span`, the flights between `tofs`, by Lambert's arcs — the burn out of the orbit, its plane as it will be that day,
 * and `arr`, what the speed left at the arrival costs.
 */
export function departureWindow(
  home: string,
  el: ReturnType<typeof elementsOf>,
  r0: number,
  t: number,
  to: (tt: number) => { pos: Vec3; vel: Vec3 },
  arr: (vinfA: number) => number,
  span: number,
  tofs: [number, number],
  o: PlanOptions,
  central = info(home)!.parent!,
): Departure | null {
  const hb = info(home)!,
    par = info(central)!;
  const cost = (td: number, tof: number) => {
    const Pd = stateOf(par.id, td),
      Pa = stateOf(par.id, td + tof);
    const Ad = stateOf(home, td),
      Ba = to(td + tof);
    const L = lambert(par.mass, sub(Ad.pos, Pd.pos), sub(Ba.pos, Pa.pos), tof, unit(cross(sub(Ad.pos, Pd.pos), sub(Ad.vel, Pd.vel))));
    if (!L) return null;
    const vinfD = sub(L.v1, sub(Ad.vel, Pd.vel));
    const vinfA = norm(sub(L.v2, sub(Ba.vel, Pa.vel)));
    // (from the ship's orbit as it is: a way out off its plane costs a turn of the hyperbola there)
    const vpH = Math.sqrt(dot(vinfD, vinfD) + (2 * hb.mass) / r0);
    // (the plane as it will be at the departure: turned by the node's regression meanwhile)
    const dec = Math.abs(dot(unit(vinfD), normalAt(home, hb.mass, el, t, td)));
    return { c: vpH - Math.sqrt(hb.mass / r0) + vpH * dec + arr(vinfA), td, tof, vinfD };
  };
  let best: (Departure & { c: number }) | null = null;
  const nD = 120,
    nF = 14,
    [f0, f1] = tofs;
  const t0 = t + o.lead + el.period;
  for (let i = 0; i < nD; i++)
    for (let j = 0; j < nF; j++) {
      const q = cost(t0 + (span * i) / nD, f0 + ((f1 - f0) * j) / (nF - 1));
      if (q && (!best || q.c < best.c)) best = q;
    }
  if (!best) return null;
  // (finer, around the best)
  for (let pass = 0; pass < 2; pass++) {
    const dT = span / nD / (pass ? 8 : 2),
      dF = (f1 - f0) / (nF - 1) / (pass ? 8 : 2);
    const b0: Departure = best;
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const td = Math.max(b0.td + (i * dT) / 4, t + o.lead + 0.5 * el.period);
        const tof = b0.tof + (j * dF) / 4;
        if (tof <= 0) continue;
        const q = cost(td, tof);
        if (q && q.c < best.c) best = q;
      }
    }
  }
  return best;
}

/** The burn along the velocity that leaves a low orbit (r0v, v0v at t) on that way out: where the hyperbola's asymptote points along it. */
export function escapeDeparture(
  home: string,
  el: ReturnType<typeof elementsOf>,
  r0v: Vec3,
  v0v: Vec3,
  t: number,
  way: Departure,
  o: PlanOptions,
): { t1: number; dv0: Vec3; half: number } {
  const mu = info(home)!.mass;
  const r0 = norm(r0v);
  // the escape: the periapsis where the hyperbola's way out points along v∞ (projected on the orbit)
  const vinf = norm(way.vinfD);
  const S = unit(way.vinfD);
  const hh = normalAt(home, mu, el, t, way.td);
  const e = 1 + (r0 * vinf * vinf) / mu;
  const phi = Math.atan2(e - 1 / e, -Math.sqrt(1 - 1 / (e * e)));
  const Sp = unit(sub(S, scale(hh, dot(S, hh))));
  const ph = add(scale(Sp, Math.cos(phi)), cross(hh, Sp), -Math.sin(phi));
  // (the ship's orbit carried on by two-body mechanics to the window: the burn where it passes ph
  // about a day of escape before the departure)
  const tEsc = Math.min(2 * DAY * Math.sqrt(mu / info("earth")!.mass), 0.3 * way.tof);
  const tAim = way.td - tEsc;
  const half = 1.2 * halfBurn(Math.sqrt(vinf * vinf + (2 * mu) / r0) - Math.sqrt(mu / r0), o);
  // (never in the past: a window open now, the turn to come is searched)
  const mid = Math.max(tAim, t + o.lead + half + 0.5 * el.period);
  let t1 = mid,
    bc = -2;
  for (let i = -90; i <= 90; i++) {
    const tt = mid + (el.period * i) / 180;
    const k = coastOrbit(home, mu, r0v, v0v, tt - t, t);
    const c = dot(unit(k.r), ph);
    if (c > bc) (bc = c), (t1 = tt);
  }
  const k1 = coastOrbit(home, mu, r0v, v0v, t1 - t, t);
  return { t1, dv0: [Math.sqrt(vinf * vinf + (2 * mu) / norm(k1.r)) - norm(k1.v), 0, 0], half };
}

/**
 * Home and the target go round the same body (the Earth → Mars; Io → Europa): the least-Δv Lambert
 * transfer over a synodic period (the launch window), the escape hyperbola from the ship's orbit
 * turned onto its way out, then aimed on the target's B-plane.
 */
function planSibling(X: Vec3, V: Vec3, t: number, goal: OurGoal, home: string, o: PlanOptions): OurPlanResult {
  const hb = info(home)!,
    tb = info(goal.target, o.mouthR)!;
  const par = info(hb.parent!)!;
  const mu = par.mass;
  const A0 = stateOf(home, t);
  const el = elementsOf(hb.mass, sub(X, A0.pos), sub(V, A0.vel));
  if (!Number.isFinite(el.period)) return { error: tf("Transfer: in an orbit around {0} first", nameOf(hb)) };
  const rA = norm(sub(A0.pos, stateOf(par.id, t).pos));
  const rB = norm(sub(stateOf(goal.target, t).pos, stateOf(par.id, t).pos));
  const TA = 2 * Math.PI * Math.sqrt(rA ** 3 / mu),
    TB = 2 * Math.PI * Math.sqrt(rB ** 3 / mu);
  const syn = Math.min(1 / Math.abs(1 / TA - 1 / TB), 3 * 365.25 * DAY);
  const tofH = Math.PI * Math.sqrt(((rA + rB) / 2) ** 3 / mu);
  const r0 = norm(sub(X, A0.pos));
  const rp = tb.radius + goal.altM / M_METRES;
  // (from the ship's orbit as it is: the target's own well at the arrival)
  const arr = (vinfA: number) =>
    goal.arrival === "orbit" && tb.mass > 0 ? Math.sqrt(vinfA * vinfA + (2 * tb.mass) / rp) - Math.sqrt(tb.mass / rp) : 0;
  const best = departureWindow(home, el, r0, t, (tt) => stateOf(goal.target, tt), arr, syn, [0.5 * tofH, 1.5 * tofH], o);
  if (!best) return { error: tf("Transfer: no path to {0} found", nameOf(tb)) };
  const r0v = sub(X, A0.pos),
    v0v = sub(V, A0.vel);
  const { t1: tb1, dv0, half } = escapeDeparture(home, el, r0v, v0v, t, best, o);
  const mission: OurMission = {
    goal,
    home,
    type: "sibling",
    bDir: [1, 0],
    tEnd: best.td + best.tof * 1.05,
    tArrive: best.td + best.tof,
    vinf: best.vinfD,
  };
  // (aimed from a quarter turn before the burn — months of a low orbit are not integrated)
  const ts = Math.max(t, tb1 - Math.max(0.25 * el.period, 1.5 * half));
  const k0 = ts > t ? coastState(home, hb.mass, X, V, t, ts) : { r: r0v, v: v0v };
  const As = stateOf(home, ts);
  const plan = aimAndBuild(add(As.pos, k0.r), add(As.vel, k0.v), ts, mission, tb1, dv0, o, t);
  if ("error" in plan) return plan;
  plan.note = tb1 - t > 2 * DAY ? tf("window in {0} · {1}", days(tb1 - t), plan.note) : tf("window now · {0}", plan.note);
  return plan;
}

/**
 * A free return (Apollo 13, Artemis II), found as a mission designer does: the burn along the
 * velocity only; for each of its sizes, its time moved (along the orbit) until the moon is passed at
 * the height asked, on one side; over the sizes, the perigee back home bracketed and bisected. Both
 * sides and both senses of the return are tried; the smallest burn wins.
 */
function freeReturnSearch(m: OurMission, X: Vec3, V: Vec3, t: number, t1: number, dP0: number, o: PlanOptions) {
  const g = m.goal;
  const tb = info(g.target)!,
    hb = info(m.home)!;
  const rpT = tb.radius + g.altM / M_METRES;
  const rpH = hb.radius + g.returnAltM / M_METRES;
  const tMax = Math.max(m.tEnd - t, 0) * 1.15 + 2 * DAY;
  let runs = 0;
  const run = (dP: number, dt: number, fine: boolean) => {
    runs++;
    return predictOurs(X, V, t, [{ t: t1 + dt, dv: [dP, 0, 0] }], {
      tMax,
      maxSteps: 200000,
      mouthR: o.mouthR,
      accel: o.accel,
      step: fine ? 0.02 : 0.05,
    });
  };
  const passSigned = (p: OurPath) => {
    const bp = bPlane(p, g.target, 0, o.mouthR);
    return bp ? (bp.bT >= 0 ? 1 : -1) * bp.rp : null;
  };
  // (the pass's height on a side, by the burn's time: secant steps)
  const inner = (dP: number, side: number, dt0: number, fine: boolean, tol: number) => {
    let a = dt0,
      b = dt0 + 20 / M_SECONDS;
    const fa0 = passSigned(run(dP, a, fine));
    let pb = run(dP, b, fine);
    const fb0 = passSigned(pb);
    if (fa0 === null || fb0 === null) return null;
    let fa = fa0 - side * rpT,
      fb = fb0 - side * rpT;
    for (let k = 0; k < 8; k++) {
      if (Math.abs(fb) < tol) return { dt: b, path: pb };
      if (fb === fa) return null;
      const lim = 0.02 * DAY;
      const c = Math.min(Math.max(b - (fb * (b - a)) / (fb - fa), b - lim), b + lim);
      a = b;
      fa = fb;
      b = c;
      pb = run(dP, b, fine);
      const f = passSigned(pb);
      if (f === null) return null;
      fb = f - side * rpT;
    }
    return null;
  };
  const retOf = (p: OurPath) => returnPerigee(p, g.target, m.home)?.rps ?? null;
  let best: { dP: number; t: number; side: number; sign: number; path: OurPath } | null = null;
  for (const side of [1, -1]) {
    // the burn's size scanned (coarse paths), the time kept on the pass's height
    // (from the first guess outwards, up then down, each size starting from its neighbour's time)
    const pts: { dP: number; dt: number; r: number }[] = [];
    let dt0 = 0;
    for (const dir of [1, -1]) {
      let dt = dt0;
      for (let k = dir > 0 ? 0 : -1; Math.abs(k) <= 12; k += dir) {
        const dP = dP0 + (k * 2.5) / C;
        const q = inner(dP, side, dt, false, 40 * KM);
        if (!q) continue;
        dt = q.dt;
        if (k === 0) dt0 = q.dt;
        const r = retOf(q.path);
        if (r !== null) pts.push({ dP, dt: q.dt, r });
      }
    }
    pts.sort((a, b) => a.dP - b.dP);
    // the brackets of the perigee back home (either sense), nearest the first guess first
    const brackets: { A: (typeof pts)[0]; B: (typeof pts)[0]; sign: number }[] = [];
    for (const sign of [1, -1]) {
      for (let k = 0; k + 1 < pts.length; k++) {
        const A = pts[k]!,
          B = pts[k + 1]!;
        if (Math.sign(A.r - sign * rpH) !== Math.sign(B.r - sign * rpH)) brackets.push({ A, B, sign });
      }
    }
    brackets.sort((a, b) => Math.abs(a.A.dP + a.B.dP - 2 * dP0) - Math.abs(b.A.dP + b.B.dP - 2 * dP0));
    for (const { A, B, sign } of brackets) {
      // false position (Illinois), fine paths once close
      let lo = { dP: A.dP, dt: A.dt, f: A.r - sign * rpH },
        hi = { dP: B.dP, dt: B.dt, f: B.r - sign * rpH };
      let found: { dP: number; dt: number; path: OurPath } | null = null;
      let fine = false,
        side0 = 0;
      for (let it = 0; it < 12; it++) {
        const dP = (lo.dP * hi.f - hi.dP * lo.f) / (hi.f - lo.f);
        const q = inner(dP, side, lo.dt + ((hi.dt - lo.dt) * (dP - lo.dP)) / (hi.dP - lo.dP || 1), fine, fine ? 5 * KM : 40 * KM);
        if (!q) break;
        const r = retOf(q.path);
        if (r === null) break;
        const f = r - sign * rpH;
        found = { dP, dt: q.dt, path: q.path };
        if (Math.abs(f) < (fine ? 5 : 60) * KM || (!fine && (it >= 5 || Math.abs(hi.dP - lo.dP) < 0.2 * MS))) {
          if (fine && Math.abs(f) < 5 * KM) break;
          fine = true;
          if (Math.abs(f) >= 60 * KM) {
            if (Math.sign(f) === Math.sign(lo.f)) lo = { dP, dt: q.dt, f };
            else hi = { dP, dt: q.dt, f };
          }
          continue;
        }
        if (Math.sign(f) === Math.sign(lo.f)) {
          lo = { dP, dt: q.dt, f };
          if (side0 === -1) hi.f /= 2;
          side0 = -1;
        } else {
          hi = { dP, dt: q.dt, f };
          if (side0 === 1) lo.f /= 2;
          side0 = 1;
        }
      }
      // (every bracket tried: the least burn wins — the classic figure-8, ~4 days out and back)
      if (found && fine && (!best || Math.abs(found.dP) < Math.abs(best.dP)))
        best = { dP: found.dP, t: t1 + found.dt, side, sign, path: found.path };
    }
  }
  if ((globalThis as { __planDebug?: boolean }).__planDebug) console.log("free return: paths", runs);
  return best;
}

/**
 * The first burn aimed (the side of the target chosen: as the first guess passes it, or — a free
 * return — the side that brings the ship home), then the plan's nodes: corrections, capture.
 */
function aimAndBuild(X: Vec3, V: Vec3, t: number, m: OurMission, t1: number, dv0: Vec3, o: PlanOptions, tNow = t): OurPlanResult {
  const goal = m.goal;
  const tb = info(goal.target, o.mouthR)!,
    hb = info(m.home)!;
  let result: ReturnType<typeof aim> = null;
  let mcc: PlanNode | null = null;
  // (the impulse the departure stands for: what it should cost; then the burn the engine makes of it)
  const ideal = norm(dv0);
  const long = longBurn(X, V, t, m.home, t1, dv0, o);
  if (!long || norm(long.dv) > fairBurn(ideal)) return tooWeak(m.home, ideal, o);
  dv0 = long.dv;
  t1 = long.t;
  if (m.type === "parent") {
    result = aim(m, X, V, t, t1, dv0, "out", o, true);
  } else if (m.type === "sibling") {
    // across the planets: the escape aimed on the Lambert way out, then — past home's sphere — a
    // first correction aimed on the target's B-plane (from there, not from the low orbit: 1 m/s
    // at the burn is ~10⁵ km at Mars)
    let esc = aim(m, X, V, t, t1, dv0, "escape", o, true);
    if (!esc) return { error: tf("Transfer: no escape towards {0} found", nameOf(tb)) };
    const exitAt = (p: OurPath) => {
      for (let i = 0; i < p.pts.length; i++)
        if (norm(sub(p.pts[i]!, stateOf(m.home, p.times[i]!).pos)) > 1.5 * soiOf(m.home, p.times[i]!)) return p.times[i]!;
      return null;
    };
    // (a differential correction: the first correction's Δv, found past home's sphere, is folded
    // back into the way out asked of the escape — the Lambert v∞ is two-body, the flight is not —
    // until what is left for the correction is small)
    let c: ReturnType<typeof aim> = null;
    for (let k = 0; k < 4; k++) {
      const tx = exitAt(esc.path);
      const s0 = tx !== null ? stateAt(esc.path, tx) : null;
      if (!s0 || tx === null) return { error: tf("Transfer: the escape towards {0} does not leave {1}", nameOf(tb), nameOf(hb)) };
      if (k === 0) {
        const side = predictOurs(s0.X, s0.V, tx, [], { tMax: (m.tEnd - tx) * 1.15, maxSteps: 60000, mouthR: o.mouthR, accel: o.accel });
        const bp0 = bPlane(side, goal.target, 0, o.mouthR);
        if (bp0 && Math.hypot(bp0.bT, bp0.bR) > 0) m.bDir = [bp0.bT / Math.hypot(bp0.bT, bp0.bR), bp0.bR / Math.hypot(bp0.bT, bp0.bR)];
      }
      c = aim(m, s0.X, s0.V, tx, tx + o.lead, [0, 0, 0], "out", o);
      if (!c || norm(c.dv) < 1 * MS || k === 3) break;
      const d = nodeDvHome(s0.X, s0.V, c.t, c.dv);
      m.vinf = add(m.vinf!, d);
      const e2 = aim(m, X, V, t, esc.t, esc.dv, "escape", o, true);
      if (!e2) break;
      esc = e2;
    }
    // (the correction aimed once more from the path the whole plan flies: what the map shows)
    if (c) {
      const full = predictOurs(X, V, t, [{ t: esc.t, dv: esc.dv }], {
        tMax: c.t - t + 1e-6,
        maxSteps: 200000,
        mouthR: o.mouthR,
        accel: o.accel,
        step: 0.02,
      });
      // (from one of its own points — not interpolated: steps of days there, ~300 km at Mars)
      let j = full.times.length - 1;
      while (j > 0 && full.times[j]! > c.t - 0.5 * o.lead) j--;
      const c2 = j > 0 ? aim(m, full.pts[j]!, full.vels[j]!, full.times[j]!, c.t, c.dv, "out", o) : null;
      if (c2 && c2.ok) c = c2;
    }
    if (c) mcc = { t: c.t, dv: c.dv, role: "mcc" };
    const nodes = [{ t: esc.t, dv: esc.dv }, ...(mcc ? [{ t: mcc.t, dv: mcc.dv }] : [])];
    result = {
      ...esc,
      path: predictOurs(X, V, t, nodes, { tMax: (m.tEnd - t) * 1.15, maxSteps: 200000, mouthR: o.mouthR, accel: o.accel, step: 0.02 }),
      ok: esc.ok && !!c?.ok,
    };
  } else if (goal.arrival === "freeReturn") {
    const fr = freeReturnSearch(m, X, V, t, t1, dv0[0], o);
    if (!fr) return { error: tf("Free return: no path round {0} and back found from this orbit", nameOf(tb)) };
    t1 = fr.t;
    m.bDir = [fr.side, 0];
    m.retSign = fr.sign;
    // (polished with the plane's components free: the burn is then exact)
    result = aim(m, X, V, t, t1, [fr.dP, 0, 0], "out", o, true) ?? { dv: [fr.dP, 0, 0] as Vec3, t: t1, ok: false, path: fr.path, r: [] };
  } else {
    // the side the first guess passes on (the centre: T)
    const first = predictOurs(X, V, t, [{ t: t1, dv: dv0 }], {
      tMax: (m.tEnd - t) * 1.15 + 2 * DAY,
      maxSteps: 60000,
      mouthR: o.mouthR,
      accel: o.accel,
    });
    const bp = bPlane(first, goal.target, 0, o.mouthR);
    if (bp && Math.hypot(bp.bT, bp.bR) > 0.2 * tb.radius) {
      const l = Math.hypot(bp.bT, bp.bR);
      m.bDir = [bp.bT / l, bp.bR / l];
    }
    result = aim(m, X, V, t, t1, dv0, "out", o, true);
  }
  if (!result) return { error: tf("Transfer: the aim at {0} did not converge", nameOf(tb)) };
  const { dv, path } = result;
  // (never sold: a burn far over what the transfer is worth — the aim gone after a target it cannot hold)
  if (norm(dv) > fairBurn(ideal)) return tooDear(nameOf(tb), norm(dv), ideal);
  t1 = result.t;
  // what the path does: the pass, the way home
  const nodes: PlanNode[] = [{ t: t1, dv, role: "depart" }];
  let note = tf("{0} burn in {1}", kms(norm(dv)), days(t1 - tNow));
  if (m.type === "parent") {
    const rp = returnPerigee(path, m.home, goal.target);
    const pe = rp?.pe;
    const tPe = pe && pe.i >= 0 ? path.times[pe.i]! : m.tArrive;
    const tExit = rp ? path.times[rp.exit]! : t1 + 0.3 * (m.tArrive - t1);
    m.tArrive = tPe;
    m.tEnd = tPe + 0.1 * (tPe - t1);
    nodes.push({ t: tExit + 0.3 * (tPe - tExit), dv: [0, 0, 0], role: "mccReturn" });
    if (goal.arrival === "orbit") nodes.push({ t: tPe, dv: [0, 0, 0], role: "captureHome", body: goal.target, then: "circularize" });
    note += ` · ${tf("{0}: perigee {1} at +{2}", nameOf(tb), km((rp?.rp ?? 0) - tb.radius), days(tPe - t1))}`;
  } else {
    const bp = bPlane(path, goal.target, 0, o.mouthR);
    const ca = bp?.ca ?? { d: Infinity, i: -1 };
    const tCa = ca.i >= 0 ? path.times[ca.i]! : m.tArrive;
    m.tArrive = tCa;
    const hit = path.fate === "wormhole" ? ` · ${tf("into the wormhole")}` : "";
    const [at, over] = [days(tCa - t1), km(ca.d - tb.radius)];
    const met =
      goal.target === "wormhole"
        ? tf("{0} reached at +{1}", nameOf(tb), at)
        : goal.arrival === "orbit"
          ? tf("{0}: periapsis {1} at +{2}", nameOf(tb), over, at)
          : tf("{0}: pass at {1}, +{2}", nameOf(tb), over, at);
    note += ` · ${met}${hit}`;
    if (mcc) {
      nodes.push(mcc);
      note += ` · ${tf("correction {0}", kms(norm(mcc.dv)))}`;
    } else nodes.push({ t: t1 + 0.3 * (tCa - t1), dv: [0, 0, 0], role: "mcc" });
    // (across the planets, two more: four fifths of the way, and the last few days — the pass's height
    // as the flight's own fall has it; Mars's 300 km orbit once ended at 338)
    if (m.type === "sibling")
      nodes.push({ t: t1 + 0.8 * (tCa - t1), dv: [0, 0, 0], role: "mcc" }, { t: t1 + 0.97 * (tCa - t1), dv: [0, 0, 0], role: "mcc" });
    if (goal.arrival === "orbit" && tb.mass > 0) {
      const st = stateOf(goal.target, tCa);
      const vp = norm(sub(path.vels[ca.i]!, st.vel));
      const dvc = Math.sqrt(tb.mass / ca.d) - vp;
      nodes.push({ t: tCa, dv: [dvc, 0, 0], role: "capture", body: goal.target, then: "circularize" });
      note += ` · ${tf("capture {0}", kms(Math.abs(dvc)))}`;
      m.tEnd = tCa;
    } else if (goal.arrival === "freeReturn") {
      const rp = returnPerigee(path, goal.target, m.home);
      const pe = rp?.pe;
      const tPe = pe && pe.i >= 0 ? path.times[pe.i]! : m.tEnd;
      m.tEnd = tPe + 0.05 * (tPe - t1);
      const tExit = rp ? path.times[rp.exit]! : tCa;
      nodes.push({ t: tExit + 0.3 * (tPe - tExit), dv: [0, 0, 0], role: "mccReturn" });
      const peM = rp ? rp.rp - hb.radius : NaN;
      let cap = "";
      if (pe && pe.i >= 0) {
        const hs = stateOf(m.home, tPe);
        const vp = norm(sub(path.vels[pe.i]!, hs.vel));
        const dvc = Math.sqrt(hb.mass / pe.d) - vp;
        nodes.push({ t: tPe, dv: [dvc, 0, 0], role: "captureHome", body: m.home, then: "circularize" });
        cap = ` · ${tf("capture {0}", kms(Math.abs(dvc)))}`;
      }
      note += ` · ${tf("back home: {0}, perigee {1} at +{2}", nameOf(hb), km(peM), days(tPe - t1))}${cap}`;
    } else {
      m.tEnd = tCa + 0.05 * (tCa - t1);
      // (no capture — a pass, or the mouth: the arrival itself, a node with no burn the flight coasts
      // to at warp; into the wormhole: where the path meets the throat)
      const tIn = path.fate === "wormhole" ? path.times[path.times.length - 1]! : tCa;
      nodes.push({ t: tIn, dv: [0, 0, 0], role: "arrive", body: goal.target });
    }
  }
  if (!result.ok && tb.mass > 0 && m.type !== "parent") {
    // (what the corrections in flight can take up: some radii of the body; past it, the path does not go there)
    const ca = bPlane(path, goal.target, 0, o.mouthR)?.ca.d ?? Infinity;
    const miss = Math.abs(ca - tb.radius - goal.altM / M_METRES);
    if (miss > Math.max(5 * tb.radius, 1000 * KM))
      return {
        error: tf(
          "Transfer: the aim at {0} did not converge (it would pass {1} away) — try another date or another orbit",
          nameOf(tb),
          km(ca - tb.radius),
        ),
      };
  }
  if (!result.ok) note += ` ${tf("(aim rough — corrections will refine it)")}`;
  return { nodes, mission: m, note, path };
}

/**
 * In flight: re-aims the next node from the ship's real state (X, V at t) — a correction for the
 * mission's goals, a capture at the periapsis the path now reaches. Returns the node (its time may
 * move), or null when it is no longer needed (a correction under a few cm/s).
 */
export function refineOurNode(X: Vec3, V: Vec3, t: number, m: OurMission, node: PlanNode, o: PlanOptions): PlanNode | null {
  if (m.type === "lagrange" || isLagrangeId(m.goal.target) || isProbe(m.goal.target)) return refineLagrangeNode(X, V, t, m, node, o);
  const tn = Math.max(node.t, t + o.lead);
  const g = m.goal;
  if (node.role === "arrive") {
    // (the arrival's time as the path now goes: the closest approach, or the throat's edge)
    const span = Math.max(m.tEnd - t, node.t - t) * 1.3 + 0.2 * DAY;
    const path = predictOurs(X, V, t, [], { tMax: span, maxSteps: 60000, mouthR: o.mouthR, accel: o.accel });
    const tIn =
      path.fate === "wormhole"
        ? path.times[path.times.length - 1]!
        : (() => {
            const ca = closest(path, g.target);
            return ca.i >= 0 ? path.times[ca.i]! : node.t;
          })();
    return { ...node, t: Math.max(tIn, t + o.lead), dv: [0, 0, 0] };
  }
  if (node.role === "capture" || node.role === "captureHome" || node.role === "circ") {
    const body = node.body ?? g.target;
    const b = info(body)!;
    const span = Math.max(m.tEnd - t, node.t - t) * 1.3 + 0.2 * DAY;
    const path = predictOurs(X, V, t, [], { tMax: span, maxSteps: 60000, mouthR: o.mouthR, accel: o.accel });
    const ca = closest(path, body);
    if (ca.i < 0) return node;
    // (circ: the apsis the plan burns at — the point nearest the height asked within half a turn of the
    // node, not on the whole path: the transfer orbit comes back to that height every turn, and a later
    // pass a few metres nearer it once moved the burn a day on, the warp skipping every turn between)
    let i = ca.i;
    if (node.role === "circ") {
      const target = b.radius + g.altM / M_METRES;
      const at = stateAt(path, Math.max(node.t, t)) ?? { X: path.pts[0]!, V: path.vels[0]! };
      const s0 = stateOf(body, Math.max(node.t, t));
      const r0 = norm(sub(at.X, s0.pos)),
        v0 = norm(sub(at.V, s0.vel));
      const a = 1 / (2 / r0 - (v0 * v0) / b.mass);
      const half = a > 0 ? Math.PI * Math.sqrt(a ** 3 / b.mass) : Infinity;
      let bestI = -1,
        bestE = Infinity;
      for (let k = 1; k < path.pts.length - 1; k++) {
        if (Math.abs(path.times[k]! - node.t) > half) continue;
        const d = norm(sub(path.pts[k]!, stateOf(body, path.times[k]!).pos));
        const e = Math.abs(d - target);
        if (e < bestE && path.times[k]! > t + o.lead) (bestE = e), (bestI = k);
      }
      if (bestI >= 0) i = bestI;
    }
    const tt = Math.max(path.times[i]!, t + o.lead);
    const s = stateAt(path, tt) ?? { X: path.pts[i]!, V: path.vels[i]! };
    const st = stateOf(body, tt);
    const r = sub(s.X, st.pos),
      v = sub(s.V, st.vel);
    const dv = nodeDvComponents(s.X, s.V, tt, sub(circularVelocity(body, b.mass, r, v, tt).v, v));
    return { ...node, t: tt, dv };
  }
  const stage: Stage = node.role === "mccReturn" ? "back" : node.role === "depart" && m.type === "sibling" ? "escape" : "out";
  let tAim = tn;
  if (node.role === "mccReturn") {
    // (the return's correction: a third of the way home from where the ship leaves the moon's
    // sphere, as the path now goes)
    const span = Math.max(m.tEnd - t, 0) * 1.2 + 1 * DAY;
    const path = predictOurs(X, V, t, [], { tMax: span, maxSteps: 60000, mouthR: o.mouthR, accel: o.accel });
    const passed = m.type === "parent" ? m.home : g.target,
      home = m.type === "parent" ? g.target : m.home;
    const rp = returnPerigee(path, passed, home);
    if (rp && rp.pe.i >= 0) {
      const tx = path.times[rp.exit]!,
        tp = path.times[rp.pe.i]!;
      tAim = Math.max(t + o.lead, tx + 0.3 * (tp - tx));
    }
  }
  const r = aim(
    m,
    X,
    V,
    t,
    tAim,
    node.role === "depart" ? node.dv : [0, 0, 0],
    stage,
    o,
    node.role === "depart",
    false,
    node.role === "mcc",
    node.role !== "depart",
  );
  if (!r) return { ...node, t: tAim };
  const ca = closest(r.path, g.target);
  const tb0 = info(g.target, o.mouthR);
  const aimed = { ok: r.ok, passKm: ca.i >= 0 && tb0 ? ((ca.d - tb0.radius) * M_METRES) / 1e3 : null };
  // (dropped only when the aim is met without it — a failed aim is no reason to skip a correction)
  if (node.role !== "depart" && norm(r.dv) < 0.03 * MS) return r.ok ? null : { ...node, t: tAim };
  // (a correction of more than 500 m/s is no correction: the aim failed — kept for the next try)
  if (node.role !== "depart" && norm(r.dv) > 500 * MS) return { ...node, t: tAim };
  // (nor a departure re-aimed far over the one planned: the plan's own kept)
  if (node.role === "depart" && norm(r.dv) > fairBurn(norm(node.dv))) return { ...node, t: tAim };
  // (a departure re-aimed: its meeting where its path now meets the target — a rough plan's least change
  // may slide to the next family of paths, a day sooner; the corrections, held to the meeting time,
  // must aim at that one: held to the old, the Moon mission's found no aim and met the ground)
  if (node.role === "depart" && m.type !== "parent") {
    const bp = bPlane(r.path, g.target, 0, o.mouthR);
    if (bp && bp.ca.i >= 0) return { ...node, t: r.t, dv: r.dv, tArrive: r.path.times[bp.ca.i]!, aim: aimed };
  }
  return { ...node, t: r.t, dv: r.dv, aim: aimed };
}

/** The bodies one can plan for (targets of our universe). */
export const PLANNABLE = SOLAR_BODIES.map((b) => b.id);

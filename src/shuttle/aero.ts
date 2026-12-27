// The Space Shuttle's aerodynamics (docs/PLAN-NAVETTE-HELICOPTERES.md, N2), from the entry's Mach 25 to the flare, from NASA's own measurements
// (public domain): the lift, drag and pitching moment of the orbiter 140A/B in the wind tunnels, with its elevons, body flap and speed brake
// (src/shuttle/aero-data.ts, scripts/build-shuttle-aero.ts); its behaviour across the wind from the same runs at 5° of sideslip, 10° of aileron
// and of rudder; its damping from the oscillating model and the approach and landing flights (NASA TP-1634). Above Mach 10 the hypersonic
// coefficients no longer change (NASA TM-80086). The elevons are held where they trim the craft (trimElevon), the body flap set to keep them
// near neutral (trimFlap); the turns asked of them beyond the trim are the digital autopilot's authority (shuttleAuthority), flown by pilot.ts. Pure.

import { AERO_MODELS, type AeroOut, type Air, heatFlux, type V3 } from "../aero";
import { stackForces } from "./stack";
import { A0, BASE, BF, DA_BASE, DA_SURF, EL, ELEVONS, FLAP, MACH, N_BASE, N_SURF, SB55 } from "./aero-data";
import { BODY_FLAP, ELEVON } from "./pose";

const D = Math.PI / 180;
/** the wing's area [m²], span and mean chord [m] (NASA TP-1011, table I); the nose's radius [m] */
const S = 249.91;
const B = 23.79;
const C = 12.06;
const NOSE_R = 0.72;
export const WING_AREA = S;
/** its aspect ratio */
const AR = (B * B) / S;
/** the drag chute's drag area [m²]: a ribbon canopy 12.2 m across, 0.55 of its disc (Shuttle Crew Operations Manual, 2.14) */
const CHUTE_CDS = 0.55 * 116.8;
/** the gear's drag, down (its doors open) */
const CD_GEAR = 0.02;
/** the speed brake wide open [deg] */
const BRAKE_DEG = 87.2;
/** the centre of gravity behind the tables' reference [mean chords]: 1090 in from the datum, midway of the flown entries' (NASA TM-4500,
 *  figure 10), against 1076.5 */
const CG_AFT = (1090 - 1076.48) / 474.81;
/** the centre of gravity over the belly (ship frame) [m]: the ground effect's height */
const CG_UP = 2.6;

/** The configuration its flight gives (src/shuttle/flight.ts): the drag chute's canopy 0…1 (0: none out); the elevons [deg, trailing edge
 *  down > 0] and the body flap [rad] where they are held (none: where they trim). */
export interface ShuttleConfig {
  chute: number;
  elevon?: number;
  bodyFlap?: number;
  /** climbing with its tank under it (src/shuttle/stack.ts): the whole stack's air, not the orbiter's */
  stack?: boolean;
}
/** With the speed brake and the gear, 0…1. */
export interface ShuttleSurfaces extends ShuttleConfig {
  brake: number;
  gear: number;
}
export const restSurfaces = (): ShuttleSurfaces => ({ brake: 0, gear: 0, chute: 0 });

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const NM = MACH.length;
const base = Float64Array.from(BASE, (x) => x * 1e-4);
const elevons = Float64Array.from(ELEVONS, (x) => x * 1e-4);
const flaps = Float64Array.from(FLAP, (x) => x * 1e-4);
const brakes = Float64Array.from(SB55, (x) => x * 1e-4);

/** The craft's coefficients at one Mach number and incidence, whatever its surfaces: (CN, CA, Cm) bare — the speed brake's in —, what each of
 *  EL's elevon angles adds, each of BF's body flap angles; Cm about the centre of gravity. */
export interface ShuttlePoint {
  mach: number;
  /** [rad] */
  alpha: number;
  base: Float64Array;
  el: Float64Array;
  bf: Float64Array;
}

/** [index, share of the next] in MACH, held at its ends */
function machAt(m: number): [number, number] {
  let k = 0;
  while (k < NM - 2 && m > MACH[k + 1]!) k++;
  return [k, clamp((m - MACH[k]!) / (MACH[k + 1]! - MACH[k]!), 0, 1)];
}
/** One curve of a table (its incidences n, da° apart) at Mach k + t, incidence a°: added to `out` at `o`. */
function curve(
  tab: Float64Array,
  curves: number,
  j: number,
  n: number,
  da: number,
  k: number,
  t: number,
  a: number,
  out: Float64Array,
  o: number,
) {
  const x = clamp((a - A0) / da, 0, n - 1);
  const i = Math.min(Math.floor(x), n - 2);
  const u = x - i;
  const p = (k * curves + j) * n * 3 + i * 3,
    q = p + curves * n * 3;
  for (let c = 0; c < 3; c++)
    out[o + c]! += (1 - t) * ((1 - u) * tab[p + c]! + u * tab[p + 3 + c]!) + t * ((1 - u) * tab[q + c]! + u * tab[q + 3 + c]!);
  // (a table's reference to the centre of gravity: the normal force ahead of it noses up)
  out[o + 2]! += CG_AFT * ((1 - t) * ((1 - u) * tab[p]! + u * tab[p + 3]!) + t * ((1 - u) * tab[q]! + u * tab[q + 3]!));
}
/** the speed brake's share of its 55° effect: its plates' frontal width, to the power the runs at 25° and 55° give */
const brakeShare = (brake: number) => (Math.sin((brake * BRAKE_DEG * D) / 2) / Math.sin(27.5 * D)) ** 1.66;

export function shuttlePoint(mach: number, alpha: number, brake: number): ShuttlePoint {
  const p: ShuttlePoint = { mach, alpha, base: new Float64Array(3), el: new Float64Array(15), bf: new Float64Array(6) };
  const [k, t] = machAt(mach);
  const a = alpha / D;
  curve(base, 1, 0, N_BASE, DA_BASE, k, t, a, p.base, 0);
  for (let e = 0; e < EL.length; e++) if (EL[e] !== 0) curve(elevons, EL.length, e, N_SURF, DA_SURF, k, t, a, p.el, 3 * e);
  for (let j = 0; j < BF.length; j++) curve(flaps, BF.length, j, N_SURF, DA_SURF, k, t, a, p.bf, 3 * j);
  if (brake > 0) {
    const s = brakeShare(Math.min(brake, 1));
    const c = (i: number) => s * ((1 - t) * brakes[3 * k + i]! + t * brakes[3 * k + 3 + i]!);
    p.base[0]! += c(0);
    p.base[1]! += c(1);
    p.base[2]! += c(2) + CG_AFT * c(0);
  }
  return p;
}

/** What the elevons at `deg` add to a coefficient (0: CN, 1: CA, 2: Cm): straight between EL's angles, on past the last. */
function elevonAt(p: ShuttlePoint, deg: number, c: number): number {
  let e = 0;
  while (e < EL.length - 2 && deg > EL[e + 1]!) e++;
  const u = (deg - EL[e]!) / (EL[e + 1]! - EL[e]!);
  return p.el[3 * e + c]! * (1 - u) + p.el[3 * e + 3 + c]! * u;
}
/** what the body flap at `rad` adds: in proportion to its angle on either side */
function flapAt(p: ShuttlePoint, rad: number, c: number): number {
  const deg = rad / D;
  return deg < 0 ? (p.bf[c]! * deg) / BF[0]! : (p.bf[3 + c]! * deg) / BF[1]!;
}
const pitchAt = (p: ShuttlePoint, deg: number, flap: number) => p.base[2]! + flapAt(p, flap, 2) + elevonAt(p, deg, 2);

/** The elevons' deflection [deg] that trims the craft, the body flap at `flap` — at the end of their travel where none does: from neutral
 *  outwards, the first angle where the moment vanishes. */
export function trimElevon(p: ShuttlePoint, flap: number): number {
  const m0 = pitchAt(p, 0, flap);
  if (m0 === 0) return 0;
  // (trailing edges up: nose up)
  const way = m0 > 0 ? [15, ELEVON.down] : [-10, -20, -30, ELEVON.up];
  let a = 0,
    ma = m0;
  for (const b of way) {
    const mb = pitchAt(p, b, flap);
    if (mb * m0 <= 0) return a + ((b - a) * ma) / (ma - mb);
    a = b;
    ma = mb;
  }
  return a;
}

/** The body flap [rad] that brings the elevons' trim to `want` [deg] (the entry's schedule keeps them near neutral). */
export function trimFlap(p: ShuttlePoint, want = 0): number {
  const m = p.base[2]! + elevonAt(p, want, 2);
  const end = m > 0 ? BODY_FLAP.down : BODY_FLAP.up;
  const by = flapAt(p, end, 2);
  return by * m >= 0 ? (m === 0 ? 0 : end) : end * Math.min(-m / by, 1);
}

/** Across the wind, by Mach (LAT_M) and incidence (LAT_A), per degree: CY, Cl, Cn of sideslip — OA25 pages 558–560 (β = 5°), OA53B page 658,
 *  OA77 page 599 —, Cl of aileron (OA25 pages 576–578, OA53B page 666, OA77 page 671), Cn of rudder (OA25 pages 573–575, OA53B page 675). */
const LAT_M = [0.35, 0.6, 0.98, 1.2, 1.6, 2, 6, 10];
const LAT_A = [0, 10, 20, 40];
// biome-ignore format: tables
const LAT = {
  CYb: [-.0195,-.0198,-.0222,-.0222, -.0205,-.019,-.0198,-.0198, -.0242,-.0207,-.017,-.017, -.0206,-.0171,-.015,-.015,
        -.0151,-.0151,-.0151,-.0151, -.0161,-.0161,-.0161,-.0161, -.0105,-.0103,-.0096,-.0078, -.0079,-.0078,-.0077,-.0069],
  Clb: [-.001,-.0023,-.0031,-.0031, -.0011,-.0022,-.0022,-.0022, -.0022,-.0031,-.0033,-.0033, -.002,-.0022,-.0019,-.0019,
        -.0009,-.0009,-.0009,-.0009, -.0011,-.0011,-.0011,-.0011, -.001,-.0012,-.0015,-.0024, -.0007,-.0009,-.0012,-.0022],
  Cnb: [.0016,.0013,.0019,.0019, .0021,.0016,.0017,.0017, .0041,.0031,-.0002,-.002, .0024,.0009,-.0019,-.003,
        0,-.0002,-.001,-.001, .0002,-.0004,-.001,-.001, -.0006,-.0008,-.0012,-.0017, -.001,-.0013,-.0017,-.0017],
  Clda: [.0041,.0045,.0038,.0038, .0042,.0048,.0035,.0035, .004,.0034,.0031,.0031, .0028,.0028,.0025,.0025,
         .0013,.0012,.0013,.0013, .00105,.0009,.00092,.00092, .0002,.00025,.00043,.0011, .0002,.0002,.00035,.0011],
  Cndr: [.0016,.0014,.0014,.0014, .0017,.0015,.0015,.0015, .002,.0018,.0017,.0017, .0015,.0013,.0012,.0012,
         .00065,.00065,.00065,.00065, .00056,.00056,.00056,.00056, 0,0,0,0, 0,0,0,0],
};
function lateral(tab: number[], mach: number, deg: number): number {
  let k = 0,
    i = 0;
  while (k < LAT_M.length - 2 && mach > LAT_M[k + 1]!) k++;
  while (i < LAT_A.length - 2 && deg > LAT_A[i + 1]!) i++;
  const t = clamp((mach - LAT_M[k]!) / (LAT_M[k + 1]! - LAT_M[k]!), 0, 1),
    u = clamp((deg - LAT_A[i]!) / (LAT_A[i + 1]! - LAT_A[i]!), 0, 1);
  const p = 4 * k + i;
  return (1 - t) * ((1 - u) * tab[p]! + u * tab[p + 1]!) + t * ((1 - u) * tab[p + 4]! + u * tab[p + 5]!);
}
/** The damping, per radian of its turn in half spans (pitch: half chords) flown: TP-1634's figures 4, 5, 6 at approach speeds; above, less as
 *  the lift's slope lessens (estimated). */
function damping(mach: number, deg: number): { p: number; q: number; r: number } {
  const k = mach < 1 ? 1 : Math.max(1 / Math.sqrt(mach), 0.35);
  const q = deg < 8 ? -2.2 : deg < 14 ? -2.2 + ((deg - 8) * 1.2) / 6 : -1;
  return { p: -(0.27 + 0.005 * clamp(deg, 0, 18)) * k, q: q * k, r: -0.3 * k };
}

/** JSBSim's body axes (x forward, y right, z down) from the ship's (x left, y up, z nose). */
const toBody = (v: V3): V3 => [v[2], -v[0], -v[1]];
const toShip = (b: V3): V3 => [-b[1], -b[2], b[0]];

/** The point of a flight: its Mach number and incidence from the craft's velocity through the air (ship frame). */
export const shuttleAt = (v: V3, air: Air, brake: number): ShuttlePoint =>
  shuttlePoint(air.a > 0 ? Math.hypot(...v) / air.a : 0, Math.atan2(-v[1], v[2]), brake);

/**
 * The orbiter's air force and moment (ship frame: x left, y up, z nose — N, N·m about the centre of gravity) for its velocity through the
 * air v and its turn w (right-handed), as aero.ts's aeroForces gives the others'. `trim`: where the elevons and the body flap stand.
 */
export function shuttleForces(
  v: V3,
  air: Air,
  w: V3,
  s: ShuttleSurfaces,
  agl: number | undefined,
): AeroOut & { trim: { elevon: number; flap: number } } {
  const V = Math.hypot(...v);
  const vb = toBody(v);
  const p = shuttleAt(v, air, s.brake);
  const { mach, alpha } = p;
  const flap = s.bodyFlap ?? trimFlap(p);
  const elevon = s.elevon ?? trimElevon(p, flap);
  const CN = p.base[0]! + flapAt(p, flap, 0) + elevonAt(p, elevon, 0);
  const CA = p.base[1]! + flapAt(p, flap, 1) + elevonAt(p, elevon, 1);
  const sa = Math.sin(alpha),
    ca = Math.cos(alpha);
  let CL = CN * ca - CA * sa,
    CD = CN * sa + CA * ca + CD_GEAR * s.gear;
  if (agl !== undefined) {
    // (the ground's image of its vortices: Prandtl's share σ of the induced drag gone, the lift's slope up as an aspect ratio wider)
    const sigma = Math.exp(-2.48 * ((2 * (Math.max(agl, 0) + CG_UP)) / B) ** 0.768);
    const k = 2 / AR;
    const K = (1 + k) / (1 + k * (1 - sigma));
    CD += (((1 - sigma) * K * K - 1) * CL * CL) / (Math.PI * AR);
    CL *= K;
  }
  const q = 0.5 * air.rho * V * V;
  const L = q * S * CL,
    Dr = q * (S * CD + CHUTE_CDS * s.chute);
  const beta = Math.asin(clamp(vb[1] / (V || 1), -1, 1));
  const deg = alpha / D,
    slip = beta / D;
  const Y = q * S * lateral(LAT.CYb, mach, deg) * slip;
  // (the wind's axes: forward along the air, up across it in the plane of symmetry)
  const h = V > 0 ? 1 / V : 0;
  const x: V3 = V > 0 ? [vb[0] * h, vb[1] * h, vb[2] * h] : [1, 0, 0];
  const n = Math.hypot(x[0], x[2]) || 1;
  const z: V3 = [-x[2] / n, 0, x[0] / n];
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const Fb = [0, 1, 2].map((i) => -Dr * x[i]! + Y * y[i]! - L * z[i]!) as V3;
  // (its turn, body axes: roll right, pitch up, yaw right)
  const turn: V3 = [w[2], -w[0], -w[1]];
  const d = damping(mach, deg);
  const span = 0.5 * B * h,
    chord = 0.5 * C * h;
  const M: V3 = [
    q * S * B * (lateral(LAT.Clb, mach, deg) * slip + d.p * turn[0] * span),
    q * S * C * (pitchAt(p, elevon, flap) + d.q * turn[1] * chord),
    q * S * B * (lateral(LAT.Cnb, mach, deg) * slip + d.r * turn[2] * span),
  ];
  return {
    F: toShip(Fb),
    M: toShip(M),
    q,
    mach,
    alpha,
    beta: Math.asin(clamp(v[0] / (V || 1), -1, 1)),
    L,
    D: Dr,
    cl: CL,
    // (subsonic, past 22°: the flight rules' limit; the entry flies 40° at Mach 20)
    stalled: mach < 2 && alpha > 22 * D,
    heat: heatFlux(air, V, NOSE_R),
    Tr: air.T * (1 + 0.2 * mach ** 2),
    buffet: mach < 2 ? clamp((deg - 16) / 6, 0, 1) * Math.min(V / 60, 1) : 0,
    trim: { elevon, flap },
  };
}

/**
 * The surfaces' authority now: the angular accelerations [rad/s²] left beyond the trim — pitch (nose up), yaw, roll — for the inertias
 * about the ship's x, y, z [kg·m²]. The elevons do pitch and roll; the rudder is nothing above Mach 3.5 (the thrusters then: N4).
 */
export function shuttleAuthority(v: V3, air: Air, I: V3, s: ShuttleSurfaces): V3 {
  const p = shuttleAt(v, air, s.brake);
  const flap = s.bodyFlap ?? trimFlap(p);
  const at = s.elevon ?? trimElevon(p, flap);
  const q = 0.5 * air.rho * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  const m0 = elevonAt(p, at, 2);
  const pitch = Math.min(
    Math.abs(elevonAt(p, Math.max(at - 10, ELEVON.up), 2) - m0),
    Math.abs(elevonAt(p, Math.min(at + 10, ELEVON.down), 2) - m0),
  );
  const deg = p.alpha / D;
  const roll = 10 * lateral(LAT.Clda, p.mach, deg);
  const yaw = p.mach < 3.5 ? 22.8 * lateral(LAT.Cndr, p.mach, deg) : 0;
  return [(q * S * C * pitch) / I[0], (q * S * B * yaw) / I[1], (q * S * B * roll) / I[2]];
}

AERO_MODELS.shuttle = (v, air, w, cfg) =>
  cfg.shuttle?.stack
    ? stackForces(v, air)
    : shuttleForces(v, air, w, { chute: 0, ...cfg.shuttle, brake: cfg.brake ?? 0, gear: cfg.gear ? 1 : 0 }, cfg.agl);

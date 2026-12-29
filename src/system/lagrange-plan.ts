// Mission planner for Lagrange points (Halo orbit insertion like JWST, direct libration point
// insertion, or flyby) and JWST rendezvous in our solar system's full N-body gravity (predictOurs).
//
// Physics:
//  - Computes the exact target arrival state at tArrive:
//      • "halo": 3rd-order Richardson Halo orbit (differentially corrected in N-body when needed)
//      • "station": exact Lagrange point state (r_L, v_L) — ideal for stable L4/L5 or tight L1–L3 hold
//      • "flyby": passes through the Lagrange point / Halo point with no insertion burn
//      • "jwst": 200 m standoff beside JWST on its Sun–Earth L2 Southern Halo orbit
//  - Generates a smart physical first-guess transfer:
//      • From a low orbit to a point near its body (Sun–Earth L1/L2 or a probe there, 21–35 days; Earth–Moon L1–L5, 3–4.2 days): one
//        burn along the velocity, the day the point crosses the orbit's plane — waited for (3.06–3.20 km/s from a low Earth orbit)
//      • From a low orbit to a far point (Sun–Earth L3–L5, Mars's L2): the window and flight of least cost, then the escape
//      • From free space: Lambert's arc
//  - Refines the departure burn (its size, its time, the arrival's) via Levenberg–Marquardt directly on the full N-body predictor
//    `predictOurs`, adds a mid-course correction (`mcc`) re-aimed in flight, and an insertion burn
//    (`capture`) that matches the exact Halo/Lagrange velocity and hands over to the Halo orbit autopilot!

import type { Vec3 } from "../physics";
import { add, cross, dot, len as norm, scale, sub, unit } from "../math/vec3";
import { C_MPS, M_METRES, M_SECONDS } from "../units";
import { num, numLocale, tf } from "../i18n";
import { solarBody, solarState } from "./solar";
import { referenceBody } from "./our-side";
import { nodeDvComponents, predictOurs, type OurPath } from "./our-predict";
import {
  coastState,
  departureWindow,
  escapeDeparture,
  fairBurn,
  halfBurn,
  longBurn,
  normalAt,
  placeAgain,
  placeAt,
  tangentDeparture,
  tooDear,
  tooWeak,
  coastOrbit,
  elementsOf,
  lambert,
  stateAt,
  type OurGoal,
  type OurMission,
  type OurPlanResult,
  type PlanNode,
  type PlanOptions,
} from "./our-plan";
import { haloAzOf, haloPhase0At, haloState, isLagrangeId, lagrangeName, lagrangeState, parseLagrangeId } from "./lagrange";
import { isProbe, PROBES } from "./probes";

const C = C_MPS;
const MS = 1 / C;
const KM = 1e3 / M_METRES;
const DAY = 86400 / M_SECONDS;

const kms = (v: number) => (v * C >= 1000 ? `${num((v * C) / 1000, 2)} km/s` : `${(v * C).toFixed(0)} m/s`);
const days = (dt: number) => (dt >= 2 * DAY ? tf("{0} d", num(dt / DAY, 1)) : `${num(dt / (DAY / 24), 1)} h`);
const kmTxt = (m: number) => `${Math.round(m / 1e3).toLocaleString(numLocale())} km`;

export interface LagrangeArrivalState {
  pos: Vec3;
  vel: Vec3;
  /** Halo amplitude [m] when arrival === "halo" (or a space probe) */
  azM: number;
  /** Halo phase0 [rad] */
  phase0: number;
  branch: 1 | -1;
}

/** Exact target arrival state (pos, vel) at time t [M] for a Lagrange point or JWST. */
export function lagrangeGoalState(
  target: string,
  arrival: string,
  altM: number,
  t: number,
  phase0 = 0,
  branch: 1 | -1 = -1,
): LagrangeArrivalState | null {
  if (isProbe(target)) {
    const P = PROBES[target];
    const st = P.orbit(t);
    if (!st) return null;
    // 200 m off the side worth seeing (its table's: JWST's mirrors, SOHO's instruments)
    const A = P.axes(st.X, st.V, t);
    const off = scale(unit(add(add(scale(A[0], P.side[0]), A[1], P.side[1]), A[2], P.side[2])), 200 / M_METRES);
    return { pos: add(st.X, off), vel: st.V, azM: P.halo.azM, phase0: P.halo.phase0, branch: P.halo.branch };
  }
  if (!isLagrangeId(target)) return null;
  if (arrival === "halo" || arrival === "orbit") {
    const azM = haloAzOf(target, altM).azM;
    const h = haloState(target, t, { azM, branch, phase0 });
    if (!h) return null;
    return { pos: h.pos, vel: h.vel, azM, phase0, branch };
  }
  const L = lagrangeState(target, t);
  if (!L) return null;
  return { pos: L.pos, vel: L.vel, azM: 0, phase0: 0, branch: -1 };
}

/** Solves a 3×3 or n×m linear system via Gaussian elimination with partial pivoting. */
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

/** Levenberg–Marquardt solver for N-body position targeting residuals(x) = 0. */
function solveLM(
  goals: (x: number[]) => number[] | null,
  x0: number[],
  step: number[],
  tol: number[],
  maxIt = 12,
): { x: number[]; r: number[]; ok: boolean } | null {
  let x = x0.slice();
  let r = goals(x);
  if (!r) return null;
  const cost = (q: number[]) => q.reduce((a, v, i) => a + (v / tol[i]!) ** 2, 0);
  let mu = 0;
  for (let it = 0; it < maxIt; it++) {
    if (r.every((v, i) => Math.abs(v) < tol[i]!)) return { x, r, ok: true };
    const m = r.length,
      n = x.length;
    const J: number[][] = Array.from({ length: m }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const xp = x.slice();
      xp[j] = xp[j]! + step[j]!;
      const rp = goals(xp);
      if (!rp) return { x, r, ok: false };
      for (let i = 0; i < m; i++) J[i]![j] = (rp[i]! - r[i]!) / tol[i]!;
    }
    const rs = r.map((v, i) => v / tol[i]!);
    const JJ = Array.from({ length: m }, (_, a) =>
      Array.from({ length: m }, (_, b) => J[a]!.reduce((s, _v, k) => s + J[a]![k]! * J[b]![k]!, 0)),
    );
    const scale0 = Math.max(...JJ.map((row, a) => row[a]!), 1e-300);
    if (!(mu > 0)) mu = 1e-8 * scale0;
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

/**
 * First-guess departure burn (t1, dv0, tArrive) from a parking orbit or free space to a Lagrange
 * arrival state (Halo point, fixed L-point, or a space probe).
 */
function firstGuessLagrange(
  X: Vec3,
  V: Vec3,
  t: number,
  home: string,
  target: string,
  arrival: string,
  altM: number,
  o: PlanOptions,
): { t1: number; dv0: Vec3; tArrive: number; phase0: number; azM: number; local?: boolean } | null {
  const probe = isProbe(target) ? PROBES[target] : null;
  const parsed = parseLagrangeId(probe ? probe.lagrange : target);
  if (!parsed) return null;

  const hb = solarBody(home)!;
  const h0 = solarState(home, t);
  const r0 = sub(X, h0.pos);
  const v0 = sub(V, h0.vel);
  const el = elementsOf(hb.mass, r0, v0);
  const inParking = home !== "sun" && el.e < 0.7 && Number.isFinite(el.period);

  // Determine natural transfer duration (TOF)
  let tof: number;
  if (home === parsed.secondary && parsed.index <= 2) {
    // E.g. Earth orbit -> Sun–Earth L1/L2 (JWST: ~29 days) or Moon orbit -> Earth–Moon L1/L2 (~2 days)
    const L0 = lagrangeState(probe ? probe.lagrange : target, t)!;
    const dist = L0.distSecondary;
    const aGuess = (norm(r0) + dist) / 2;
    tof = Math.min(Math.max(Math.PI * Math.sqrt(aGuess ** 3 / hb.mass) * 1.1, 0.4 * DAY), 60 * DAY);
    if (parsed.secondary === "earth" && parsed.primary === "sun") tof = 29 * DAY;
  } else if (home === parsed.primary) {
    // E.g. Earth orbit -> Earth–Moon L1..L5 (~4.2 days) or Sun orbit -> Sun–Earth L2
    const L0 = lagrangeState(probe ? probe.lagrange : target, t)!;
    const dist = norm(sub(L0.pos, h0.pos));
    const aGuess = (norm(r0) + dist) / 2;
    tof = Math.PI * Math.sqrt(aGuess ** 3 / hb.mass);
    if (home === "earth" && parsed.secondary === "moon") tof = Math.min(4.2 * DAY, 0.86 * tof); // (the direct way up: short of the ellipse's top — L1, nearer than the Moon)
  } else {
    // Interplanetary / cross-system (e.g. Earth -> Sun–Mars L2, Earth -> Sun–Earth L4/L5)
    const sun = solarBody("sun")!;
    const pStart = sub(solarState(home, t).pos, solarState("sun", t).pos);
    const g0 = lagrangeGoalState(target, arrival, altM, t)!;
    const pEnd = sub(g0.pos, solarState("sun", t).pos);
    const aT = (norm(pStart) + norm(pEnd)) / 2;
    const hohTof = Math.PI * Math.sqrt(aT ** 3 / sun.mass);
    // For co-orbital Sun–Earth L3/L4/L5 (same a as Earth!), use a phased 180–300 day transfer
    if (parsed.secondary === home && parsed.index >= 3) {
      tof = parsed.index === 3 ? 210 * DAY : 150 * DAY;
    } else {
      tof = Math.min(Math.max(hohTof * 0.9, 15 * DAY), 900 * DAY);
    }
  }

  // The orbit's amplitude (the one asked, else the point's own — as flown: within the model's range, haloAzOf) and its
  // phase at the arrival
  const tArr0 = t + o.lead + tof;
  const haloArrival = !probe && (arrival === "halo" || arrival === "orbit");
  const azM = probe ? probe.halo.azM : haloArrival ? haloAzOf(target, altM).azM : 0;

  // Case 1: Local transfer within home's gravity well (Earth -> SE-L1/L2/JWST, Earth -> EM-L1..L5, Moon -> EM-L1/L2)
  const local = home === parsed.primary || (home === parsed.secondary && parsed.index <= 2);
  if (local && inParking) {
    // As to the Moon (our-plan.ts planParkingAt): one burn along the velocity, when the point to meet crosses the orbit's plane — both
    // turn, the point with its body, the orbit's node by the oblateness — so that no plane change is paid. It once left within the turn
    // whatever the plane: 7.3 km/s to JWST, 4.7 to the Moon's L1, for 3.2 (29 Dec 2026). Leaving now is weighed too: a point near the plane
    // is worth no wait.
    const period = el.period;
    // (half a turn of the pair, and a little: the point has crossed the plane by then)
    const pair = norm(sub(solarState(parsed.secondary, t).pos, solarState(parsed.primary, t).pos));
    const Ttgt = 2 * Math.PI * Math.sqrt(pair ** 3 / solarBody(parsed.primary)!.mass);
    const horizon = 0.55 * Ttgt,
      nW = 110;
    const best = { score: Infinity } as { t1: number; dv0: Vec3; tArrive: number; phase0: number; azM: number; score: number };
    const tA0 = t + o.lead + period + tof;
    const weigh = (phaseAt: (ta: number) => number) => {
      const rel = (ta: number) => sub(lagrangeGoalState(target, arrival, azM, ta, phaseAt(ta), -1)!.pos, solarState(home, ta).pos);
      const off = (ta: number) => dot(unit(rel(ta)), normalAt(home, hb.mass, el, t, ta - tof));
      // (now; the first crossing; and, of an orbit it never crosses, the day it comes nearest)
      const when = [tA0];
      let prev = off(tA0),
        near = tA0,
        least = Math.abs(prev);
      for (let i = 1; i <= nW; i++) {
        const ta = tA0 + (horizon * i) / nW,
          cur = off(ta);
        if (Math.sign(cur) !== Math.sign(prev)) {
          let lo = ta - horizon / nW,
            hi = ta;
          for (let k = 0; k < 40; k++) {
            const mid = (lo + hi) / 2;
            if (Math.sign(off(mid)) === Math.sign(prev)) lo = mid;
            else hi = mid;
          }
          near = (lo + hi) / 2;
          break;
        }
        if (Math.abs(cur) < least) (least = Math.abs(cur)), (near = ta);
        prev = cur;
      }
      if (near !== tA0) when.push(near);
      for (const ta of when) {
        const phase0 = phaseAt(ta);
        const goal = lagrangeGoalState(target, arrival, azM, ta, phase0, -1)!;
        const d = tangentDeparture(home, hb.mass, r0, v0, period, t, rel(ta), normalAt(home, hb.mass, el, t, ta - tof), ta, tof, o);
        const vc = norm(coastOrbit(home, hb.mass, r0, v0, d.t1 - t, t).v),
          vp = vc + d.dv0[0];
        // (the point off the plane, met near half a turn from the burn: the arc's own plane leans much more)
        const turn = Math.asin(Math.min(1, Math.abs(off(ta)) / Math.max(Math.sin(d.nu), 0.05)));
        const dep = Math.sqrt(vp * vp + vc * vc - 2 * vp * vc * Math.cos(turn));
        const ins = arrival === "flyby" ? 0 : norm(sub(add(solarState(home, ta).vel, d.v2), goal.vel));
        // (a day of wait: 2 m/s, so that a month is not spent for nothing)
        const score = dep + ins + (2 * MS * (d.t1 - t)) / DAY;
        if (score < best.score) Object.assign(best, { t1: d.t1, dv0: d.dv0, tArrive: ta, phase0, azM, score });
      }
    };
    // A Halo arrival: the arrival's phase chosen too — the orbit's clock runs with the pair's synodic angle, so each
    // phase has its phase0 at each time (haloPhase0At); twelve tried, the cheapest kept
    if (haloArrival && parsed.index <= 3)
      for (let k = 0; k < 12; k++) weigh((ta) => haloPhase0At(target, ta, (k / 12) * 2 * Math.PI, { azM, branch: -1 }));
    else weigh(() => (probe ? probe.halo.phase0 : 0));
    return { ...best, local: true };
  }
  const phase0 = probe ? probe.halo.phase0 : haloArrival && parsed.index <= 3 ? haloPhase0At(target, tArr0, 0, { azM, branch: -1 }) : 0;

  // Case 2: Heliocentric or non-parking transfer — direct Lambert around the dominant central body
  const central = home === "sun" || !local ? "sun" : home;
  const cb = solarBody(central)!;
  const t1 = t + o.lead;
  const c1 = solarState(central, t1);
  const c2 = solarState(central, t1 + tof);
  const free = predictOurs(X, V, t, [], { tMax: o.lead * 1.15 + 1e-4, maxSteps: 8000, mouthR: o.mouthR });
  const s1 = stateAt(free, t1) ?? { X, V };
  const gArr = lagrangeGoalState(target, arrival, azM, t1 + tof, phase0, -1)!;
  const r1 = sub(s1.X, c1.pos);
  const r2 = sub(gArr.pos, c2.pos);
  const nRef = norm(cross(r1, sub(s1.V, c1.vel))) > 1e-25 ? unit(cross(r1, sub(s1.V, c1.vel))) : ([0, 0, 1] as Vec3);

  // From a parking orbit to a point far off (the Earth → Mars's L2, or its own L4): the window and the flight that cost the least, as to a
  // planet (our-plan.ts departureWindow) — a point that keeps its place from home (its own L3–L5) has no window but the orbit's plane
  if (inParking && central === "sun") {
    const period = (id: string) => 2 * Math.PI * Math.sqrt(norm(sub(solarState(id, t).pos, solarState("sun", t).pos)) ** 3 / cb.mass);
    const T0 = period(home),
      Ts = period(parsed.secondary);
    const own = Math.abs(Ts / T0 - 1) < 0.02;
    const span = own ? 40 * DAY : Math.min(1 / Math.abs(1 / T0 - 1 / Ts), 3 * 365.25 * DAY);
    const arr = (v: number) => (arrival === "flyby" ? 0 : v);
    const to = (tt: number) => lagrangeGoalState(target, arrival, azM, tt, phase0, -1)!;
    const way = departureWindow(home, el, norm(r0), t, to, arr, span, own ? [0.35 * T0, 1.6 * T0] : [0.5 * tof, 1.6 * tof], o, central);
    if (!way) return null;
    const d = escapeDeparture(home, el, r0, v0, t, way, o);
    return { t1: d.t1, dv0: d.dv0, tArrive: way.td + way.tof, phase0, azM };
  }

  const lam = lambert(cb.mass, r1, r2, tof, nRef);
  if (!lam) return null;
  const dvHome = sub(add(c1.vel, lam.v1), s1.V);
  const dv0 = nodeDvComponents(s1.X, s1.V, t1, dvHome);
  return { t1, dv0, tArrive: t1 + tof, phase0, azM };
}

/**
 * Aims a single burn (at tn, from X,V,t) in full N-body `predictOurs` so the spacecraft reaches the
 * target Lagrange arrival position at `tArrive`!
 */
function aimLagrangeBurn(
  X: Vec3,
  V: Vec3,
  t: number,
  tn: number,
  dv0: Vec3,
  target: string,
  arrival: string,
  azM: number,
  phase0: number,
  tArrive: number,
  o: PlanOptions,
  allowMoveTime = false,
  tolKm = 500,
): { t: number; dv: Vec3; path: OurPath; missKm: number; ok: boolean } | null {
  const goalPos = lagrangeGoalState(target, arrival, azM, tArrive, phase0, -1);
  if (!goalPos) return null;
  const tMax = Math.max(tArrive - t, 0) + 0.25 * DAY;
  const run = (dv: Vec3, tb: number) =>
    predictOurs(X, V, t, [{ t: tb, dv }], { tMax, maxSteps: 120000, mouthR: o.mouthR, accel: o.accel, step: 0.025 });

  const tol = [tolKm * KM, tolKm * KM, tolKm * KM];
  const x0 = allowMoveTime ? [dv0[0], dv0[1], dv0[2], 0] : [dv0[0], dv0[1], dv0[2]];
  const step = allowMoveTime ? [0.1 * MS, 0.1 * MS, 0.1 * MS, 10 / M_SECONDS] : [0.05 * MS, 0.05 * MS, 0.05 * MS];

  const residuals = (x: number[]): number[] | null => {
    const tb = allowMoveTime ? Math.max(t + o.lead * 0.5, tn + x[3]!) : tn;
    const p = run([x[0]!, x[1]!, x[2]!], tb);
    if (p.fate === "impact") return null;
    const st = stateAt(p, tArrive);
    if (!st) return null;
    return [st.X[0] - goalPos.pos[0], st.X[1] - goalPos.pos[1], st.X[2] - goalPos.pos[2]];
  };

  const res = solveLM(residuals, x0, step, tol, 14);
  if (!res) return null;
  const dv: Vec3 = [res.x[0]!, res.x[1]!, res.x[2]!];
  const tb = allowMoveTime ? Math.max(t + o.lead * 0.5, tn + res.x[3]!) : tn;
  const path = run(dv, tb);
  const missKm = (Math.hypot(res.r[0]!, res.r[1]!, res.r[2]!) * M_METRES) / 1e3;
  return { t: tb, dv, path, missKm, ok: res.ok };
}

/**
 * The same aim by a burn along the velocity alone: its size, its time, and the arrival's — moved to when the point crosses the plane the
 * ship really leaves in, the Sun's and the Moon's pulls counted. The cheapest departure there is; when the orbit's plane does not meet the
 * point about then, what it stayed off by.
 */
function aimTangent(
  X: Vec3,
  V: Vec3,
  t: number,
  tn: number,
  size: number,
  m: { target: string; arrival: string; azM: number; phase0: number; tArrive: number },
  o: PlanOptions,
  tolKm: number,
): { t: number; dv: Vec3; tArrive: number; path: OurPath; missKm: number; ok: boolean } | { off: Vec3 } | null {
  const span = Math.max(m.tArrive - tn, 0);
  const run = (x: number[]) =>
    predictOurs(X, V, t, [{ t: tn + x[1]!, dv: [x[0]!, 0, 0] }], {
      tMax: m.tArrive + x[2]! - t + 0.05 * DAY,
      maxSteps: 120000,
      mouthR: o.mouthR,
      accel: o.accel,
      step: 0.025,
    });
  const residuals = (x: number[]): number[] | null => {
    if (tn + x[1]! < t || Math.abs(x[2]!) > 0.3 * span || m.tArrive + x[2]! < t) return null;
    const p = run(x),
      ta = m.tArrive + x[2]!;
    if (p.fate === "impact") return null;
    const st = stateAt(p, ta);
    const g = st && lagrangeGoalState(m.target, m.arrival, m.azM, ta, m.phase0, -1);
    return g ? sub(st.X, g.pos) : null;
  };
  const tol = tolKm * KM;
  const res = solveLM(residuals, [size, 0, 0], [0.1 * MS, 2 / M_SECONDS, 0.0007 * span], [tol, tol, tol], 14);
  if (!res) return null;
  if (!res.ok) return { off: res.r as Vec3 };
  const [dv, dt, da] = res.x as [number, number, number];
  return {
    t: tn + dt,
    dv: [dv, 0, 0],
    tArrive: m.tArrive + da,
    path: run(res.x),
    missKm: (Math.hypot(...res.r) * M_METRES) / 1e3,
    ok: true,
  };
}

/**
 * That departure looked for about t1, then on the days before and after: the orbit's node turns some degrees a day, and the pulls of the Sun
 * and the Moon set the right day off the two bodies' by some hours, a day or two at most. The ship is carried to a quarter turn before each
 * burn — the days of wait are not integrated at each try —; the state it was aimed from comes with it. `flown`: dv0 is the
 * engine's own burn already, of a plan made, not lengthened twice.
 */
function leaveAlong(
  X: Vec3,
  V: Vec3,
  t: number,
  home: string,
  t1: number,
  dv0: Vec3,
  m: { target: string; arrival: string; azM: number; phase0: number; tArrive: number },
  o: PlanOptions,
  tolKm: number,
  flown = false,
): { t: number; dv: Vec3; tArrive: number; path: OurPath; missKm: number; ok: boolean; from: { X: Vec3; V: Vec3; t: number } } | null {
  const mu = solarBody(home)!.mass,
    B0 = solarState(home, t);
  const { period } = elementsOf(mu, sub(X, B0.pos), sub(V, B0.vel));
  const half = 1.2 * halfBurn(norm(dv0), o);
  const earliest = t + o.lead + half;
  const place = placeAt(home, X, V, t, t1);
  // (the miss left on each side, in days from t1: a fifth of a day either way, then on towards the lesser)
  const miss = new Map<number, number>();
  const at = (days: number) => miss.get(days) ?? Infinity;
  for (let k = 0; k < 6; k++) {
    const days = k === 0 ? 0 : k === 1 ? 0.2 : k === 2 ? -0.2 : (at(0.2) <= at(-0.2) ? 1 : -1) * [0.5, 1, 2][k - 3]!;
    const turns = Math.max(Math.round((days * DAY) / period), Math.ceil((earliest - t1) / period));
    if (days < 0 && turns >= 0) continue;
    const tb = turns ? placeAgain(home, X, V, t, place, t1 + turns * period, earliest) : t1;
    const from = carried(X, V, t, home, tb, half, period);
    const long = flown ? { t: tb, dv: dv0 } : longBurn(from.X, from.V, from.t, home, tb, dv0, o);
    if (!long) return null;
    const a = aimTangent(from.X, from.V, from.t, long.t, norm(long.dv), { ...m, tArrive: m.tArrive + tb - t1 }, o, tolKm);
    if (a && "ok" in a && norm(a.dv) <= fairBurn(norm(dv0))) return { ...a, from };
    miss.set(days, a && "off" in a ? norm(a.off) : Infinity);
  }
  return null;
}

/** The ship carried along its low orbit to a quarter turn before a burn at t1 (its half before it counted). */
function carried(X: Vec3, V: Vec3, t: number, home: string, t1: number, half: number, period: number) {
  const ts = Math.max(t, t1 - Math.max(0.25 * period, 1.5 * half));
  if (!(ts > t)) return { X, V, t };
  const k = coastState(home, solarBody(home)!.mass, X, V, t, ts),
    B = solarState(home, ts);
  return { X: add(B.pos, k.r), V: add(B.vel, k.v), t: ts };
}

/**
 * Plans a full N-body transfer to any Lagrange point (`lag:<sec>:<1..5>`) or a space probe (`jwst`, `soho`),
 * with Halo orbit insertion (JWST-style), direct libration-point insertion, or flyby!
 */
export function planLagrangeTransfer(X: Vec3, V: Vec3, t: number, goal: OurGoal, o: PlanOptions): OurPlanResult {
  const tNow = t;
  const target = goal.target;
  const probe = isProbe(target) ? PROBES[target] : null;
  if (!probe && !isLagrangeId(target)) return { error: tf("Unknown Lagrange target: {0}", target) };
  const home = referenceBody(X, t);
  const guess = firstGuessLagrange(X, V, t, home, target, goal.arrival, goal.altM, o);
  if (!guess) return { error: tf("Transfer: no path to {0} found", probe ? probe.name : lagrangeName(target)) };

  // (the impulse of the first guess, then the burn this engine makes of it — our-plan.ts longBurn —, begun after now)
  const ideal = norm(guess.dv0);
  const el = elementsOf(solarBody(home)!.mass, sub(X, solarState(home, t).pos), sub(V, solarState(home, t).vel));
  const tolKm = probe ? 5 : goal.target.startsWith("lag:moon:") ? 50 : 500;
  let dep: ReturnType<typeof aimLagrangeBurn> = null;
  if (guess.local) {
    const m = { target, arrival: goal.arrival, azM: guess.azM, phase0: guess.phase0, tArrive: guess.tArrive };
    const along = leaveAlong(X, V, t, home, guess.t1, guess.dv0, m, o, tolKm);
    if (along) {
      dep = along;
      guess.tArrive = along.tArrive;
      ({ X, V, t } = along.from);
    }
  }
  if (!dep && home !== "sun" && el.e < 0.5) {
    const half = 1.2 * halfBurn(ideal, o);
    if (guess.t1 - half < t) guess.t1 += el.period;
    // (aimed from a quarter turn before the burn: days of wait in a low orbit are not integrated)
    ({ X, V, t } = carried(X, V, t, home, guess.t1, half, el.period));
    const long = longBurn(X, V, t, home, guess.t1, guess.dv0, o);
    if (!long || norm(long.dv) > fairBurn(ideal)) return tooWeak(home, ideal, o);
    guess.t1 = long.t;
    guess.dv0 = long.dv;
  }

  // Aim departure burn in full N-body gravity
  dep ??= aimLagrangeBurn(X, V, t, guess.t1, guess.dv0, target, goal.arrival, guess.azM, guess.phase0, guess.tArrive, o, true, tolKm);
  if (!dep) {
    // Fallback without time variable if LM hit a planet during time step
    dep = aimLagrangeBurn(X, V, t, guess.t1, guess.dv0, target, goal.arrival, guess.azM, guess.phase0, guess.tArrive, o, false, tolKm * 4);
  }
  if (!dep) return { error: tf("Transfer: the aim at {0} did not converge", probe ? probe.name : lagrangeName(target)) };

  if (norm(dep.dv) > fairBurn(ideal)) return tooDear(probe ? probe.name : lagrangeName(target), norm(dep.dv), ideal);

  const t1 = dep.t;
  const depAt = home !== "sun" && el.e < 0.5 ? placeAt(home, X, V, t, t1) : undefined;
  const tArrive = guess.tArrive;
  const tMcc = t1 + 0.4 * (tArrive - t1);

  // Mid-course correction refinement (aimed from the post-departure state at tMcc)
  const sMcc = stateAt(dep.path, tMcc);
  let mccDv: Vec3 = [0, 0, 0];
  let fullPath = dep.path;
  if (sMcc && dep.missKm > (probe ? 0.5 : 10)) {
    const mcc = aimLagrangeBurn(
      sMcc.X,
      sMcc.V,
      tMcc,
      tMcc,
      [0, 0, 0],
      target,
      goal.arrival,
      guess.azM,
      guess.phase0,
      tArrive,
      o,
      false,
      probe ? 0.2 : 10,
    );
    if (mcc && norm(mcc.dv) < 800 * MS) {
      mccDv = mcc.dv;
      fullPath = predictOurs(
        X,
        V,
        t,
        [
          { t: t1, dv: dep.dv },
          { t: tMcc, dv: mccDv },
        ],
        { tMax: tArrive - t + 0.5 * DAY, maxSteps: 120000, mouthR: o.mouthR, accel: o.accel, step: 0.025 },
      );
    }
  }

  // (never sold: a path that does not go there — a plan to the Sun–Earth L2 from a lunar orbit once missed it by 1.7 million km)
  const at = stateAt(fullPath, tArrive),
    there = lagrangeGoalState(target, goal.arrival, guess.azM, tArrive, guess.phase0, -1)!;
  const missM = at ? norm(sub(at.X, there.pos)) * M_METRES : Infinity;
  // (what the corrections in flight take up: two thousandths of the way there)
  if (missM > Math.max(1e6, 2e-3 * M_METRES * norm(sub(there.pos, solarState(home, tArrive).pos))))
    return {
      error: tf(
        "Transfer: the aim at {0} did not converge (it would pass {1} away) — try another date or another orbit",
        probe ? probe.name : lagrangeName(target),
        kmTxt(missM),
      ),
    };

  // Insertion burn at arrival to match the exact Halo orbit velocity (or L-point / JWST velocity)
  const sArr = stateAt(fullPath, tArrive);
  const gArr = lagrangeGoalState(target, goal.arrival, guess.azM, tArrive, guess.phase0, -1)!;
  const nodes: PlanNode[] = [
    { t: t1, dv: dep.dv, role: "depart" },
    { t: tMcc, dv: mccDv, role: "mcc" },
  ];
  // (a probe is met, not passed by: a last look a day before — flown, the first correction left the Endurance 10 km from JWST, out of the
  // station keeping's reach)
  if (probe) nodes.push({ t: tArrive - 0.04 * (tArrive - t1), dv: [0, 0, 0], role: "mcc" });

  const isFlyby = goal.arrival === "flyby";
  const labelName = probe ? probe.name : lagrangeName(target);
  let note = `${tf("{0} burn in {1}", kms(norm(dep.dv)), days(t1 - tNow))} · ${tf("{0} at +{1}", labelName, days(tArrive - t1))}`;

  if (!isFlyby && sArr) {
    const dvInsertHome = sub(gArr.vel, sArr.V);
    const dvInsert = nodeDvComponents(sArr.X, sArr.V, tArrive, dvInsertHome);
    const thenMode = probe ? "keep" : goal.arrival === "station" ? "keep" : "orbit";
    nodes.push({ t: tArrive, dv: dvInsert, role: "capture", body: target, then: thenMode as PlanNode["then"] });
    const v = kms(norm(dvInsert));
    note += ` · ${probe ? tf("rendezvous {0}", v) : goal.arrival === "station" ? tf("insertion {0}", v) : tf("Halo insertion {0}", v)}`;
    // (the amplitude flown, said — and the one asked when the model's range changed it: never silently)
    if (!probe && goal.arrival !== "station") {
      const A = haloAzOf(target, goal.altM);
      note += ` · A_z ${kmTxt(A.azM)}`;
      if (A.clamped) note += ` ${tf("(asked {0}: valid {1}–{2})", kmTxt(goal.altM), kmTxt(A.minM), kmTxt(A.maxM))}`;
    }
  } else {
    nodes.push({ t: tArrive, dv: [0, 0, 0], role: "arrive", body: target });
  }

  // Predict the full mission including 10–30 days of post-insertion Halo orbit coast so the 3D map shows the Halo arc!
  const postCoast = isFlyby ? 1 * DAY : target.startsWith("lag:moon:") ? 7 * DAY : 25 * DAY;
  const finalPath = predictOurs(
    X,
    V,
    t,
    nodes.map((n) => ({ t: n.t, dv: n.dv })),
    { tMax: tArrive - t + postCoast, maxSteps: 120000, mouthR: o.mouthR, accel: o.accel, step: 0.025 },
  );

  const mission: OurMission = {
    goal: { ...goal, altM: guess.azM },
    home,
    type: "lagrange",
    bDir: [1, 0],
    tEnd: tArrive + postCoast,
    tArrive,
    haloPhase0: guess.phase0,
    haloBranch: -1,
    depAt,
  };

  return { nodes, mission, note, path: finalPath };
}

/**
 * A departure waited for in a low orbit, found again as it nears (a turn and a half before it, or more): the wait has left the orbit's plane
 * some tenths of a degree from where it was expected — met half a turn on, six times that. So the plan's own burn, still along the velocity,
 * is aimed again with its time and the arrival's free, a few hours off. Null: nothing better than the plan's.
 */
function leaveAgain(
  X: Vec3,
  V: Vec3,
  t: number,
  m: OurMission,
  node: PlanNode,
  tn: number,
  tolKm: number,
  o: PlanOptions,
): PlanNode | null {
  if (Math.hypot(node.dv[1], node.dv[2]) > 1 * MS) return null;
  const S = solarState(m.home, t);
  const { period } = elementsOf(solarBody(m.home)!.mass, sub(X, S.pos), sub(V, S.vel));
  if (!(tn - t > 1.5 * period)) return null;
  const { target, arrival, altM: azM } = m.goal;
  const goal = { target, arrival, azM, phase0: m.haloPhase0 ?? 0, tArrive: m.tArrive };
  const res = leaveAlong(X, V, t, m.home, tn, node.dv, goal, o, tolKm, true);
  if (!res || norm(res.dv) > norm(node.dv) + 100 * MS) return null;
  return { ...node, t: res.t, dv: res.dv, tArrive: res.tArrive, aim: { ok: true, passKm: res.missKm } };
}

/**
 * In-flight re-aiming for Lagrange / probe missions (called from refineOurNode):
 *  - `depart`: re-aims departure onto exact arrival state at m.tArrive
 *  - `mcc`: re-aims mid-course correction in full N-body to hit arrival within kilometres (or drops if < 5 cm/s)
 *  - `capture`: recomputes the exact Halo / Lagrange / JWST velocity-matching insertion burn at m.tArrive
 */
export function refineLagrangeNode(X: Vec3, V: Vec3, t: number, m: OurMission, node: PlanNode, o: PlanOptions): PlanNode | null {
  const target = m.goal.target;
  const azM = m.goal.altM;
  const phase0 = m.haloPhase0 ?? 0;
  const branch = m.haloBranch ?? -1;
  const tArrive = m.tArrive;

  if (node.role === "arrive") {
    return { ...node, t: Math.max(tArrive, t + o.lead), dv: [0, 0, 0] };
  }

  if (node.role === "capture") {
    const tt = Math.max(tArrive, t + o.lead);
    const p = predictOurs(X, V, t, [], { tMax: tt - t + 0.1 * DAY, maxSteps: 60000, mouthR: o.mouthR, accel: o.accel });
    const st = stateAt(p, tt) ?? { X: p.pts[p.pts.length - 1]!, V: p.vels[p.vels.length - 1]! };
    const gArr = lagrangeGoalState(target, m.goal.arrival, azM, tt, phase0, branch);
    if (!gArr) return node;
    const dv = nodeDvComponents(st.X, st.V, tt, sub(gArr.vel, st.V));
    return { ...node, t: tt, dv };
  }

  // depart or mcc
  let tn = Math.max(node.t, t + o.lead);
  if (node.role === "depart" && m.depAt) tn = placeAgain(m.home, X, V, t, m.depAt, tn, t + o.lead);
  const tolKm = isProbe(target) ? 0.5 : 20;
  const depart = node.role === "depart";
  if (depart && m.depAt) {
    const again = leaveAgain(X, V, t, m, node, tn, tolKm, o);
    if (again) return again;
  }
  const res = aimLagrangeBurn(X, V, t, tn, depart ? node.dv : [0, 0, 0], target, m.goal.arrival, azM, phase0, tArrive, o, depart, tolKm);
  if (!res) return { ...node, t: tn };
  // (a departure re-aimed far over the one planned: the plan's own kept, as our-plan.ts refineOurNode)
  if (node.role === "depart" && norm(res.dv) > fairBurn(norm(node.dv))) return { ...node, t: tn };
  if (node.role === "mcc" && norm(res.dv) < 0.05 * MS) return res.ok ? null : { ...node, t: tn };
  if (node.role === "mcc" && norm(res.dv) > 800 * MS) return { ...node, t: tn };
  return { ...node, t: res.t, dv: res.dv, aim: { ok: res.ok, passKm: res.missKm } };
}

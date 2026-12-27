// The flight of SOHO's Atlas from its pad to its parking orbit, step by step: what the engines push (src/soho/atlas.ts), the air, the
// flattened Earth and its turn. Read by the trajectory's builder (scripts/build-soho-orbit.ts) and its tests.
//
// In metres, seconds, from the Earth's centre, on axes that do not turn. How it steers:
//  - straight up for 11 s, then tilted by a small angle toward its azimuth, then its nose along the wind it makes (AMPG § 2.2.1: no
//    angle of attack from 8 000 ft to the booster engines' cut-off);
//  - after its booster package is gone, the linear tangent law (as NASA's explicit guidance): five constants — two for the climb, two for
//    the plane, the burn's length — solved for the cut-off to meet the parking orbit: its height, its climb, its speed, its plane twice.

import type { Vec3 } from "../../src/physics";
import { air, BECO_G, castor, dragArea, ENGINES, LIFTOFF_MASS, MASS, SEQUENCE, thrustOf } from "../../src/soho/atlas";

export const MU = 398600.435507e9;
const RE = 6378137;
const J2 = 1.08262668e-3;
const F = 1 / 298.257223563;
export const OMEGA = 7.292115e-5;
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec3): Vec3 => mul(a, 1 / (norm(a) || 1));

export interface Start {
  /** the rocket's base at the lift-off, the Earth's pole, the way up there (the ellipsoid's), its height over the sea there [m] */
  r: Vec3;
  pole: Vec3;
  up: Vec3;
  sea: number;
}
/** What the cut-off must meet: the parking orbit at an instant [s from the lift-off] */
export type Orbit = (t: number) => { r: Vec3; v: Vec3 };
export interface Steering {
  /** the tilt after the straight climb, its azimuth as an angle from the orbit's plane [rad] */
  kick: number;
  turn: number;
  /** the tangent law: tan(climb) = a + b τ, tan(aside) = c + d τ, τ in hundreds of seconds from the package's fall; the Centaur's burn [s] */
  a: number;
  b: number;
  c: number;
  d: number;
  burn: number;
}
export interface Knot {
  t: number;
  r: Vec3;
  v: Vec3;
  /** its nose */
  n: Vec3;
  m: number;
  /** the thrust's acceleration less the drag's, along the nose [g]; the wind's pressure [Pa]; height over the sea [m]; speed over the ground */
  g: number;
  q: number;
  h: number;
  speed: number;
}
export interface Events {
  beco: number;
  package: number;
  fairing: number;
  seco: number;
  part: number;
  mes1: number;
  meco1: number;
}
export interface Flight {
  knots: Knot[];
  events: Events;
  /** the propellant left in the Centaur at the cut-off [kg] */
  left: number;
}
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** What stays in the Atlas's tanks and lines [kg] */
const RESIDUAL = 500;
/** The payload may differ: the typical flight's (tests) */
export interface Load {
  payload: number;
  /** the solids' times, the fairing's: this flight's (SEQUENCE) unless told */
  castor34?: number;
  drop12?: number;
  drop34?: number;
}

export function fly(S: Start, plane: Vec3, G: Steering, o: { load?: Load; dt?: number; upTo?: "package" | "meco1" } = {}): Flight {
  const dt = o.dt ?? 0.1;
  const L = { castor34: SEQUENCE.castor34, drop12: SEQUENCE.drop12, drop34: SEQUENCE.drop34, payload: MASS.soho, ...o.load };
  const w = mul(S.pole, OMEGA);
  const E: Events = { beco: 0, package: 0, fairing: SEQUENCE.fairing, seco: 0, part: 0, mes1: 0, meco1: 0 };
  // its tilt's direction: in the orbit's plane, turned by `turn`
  const east0 = unit(cross(plane, S.up));
  const across = cross(S.up, east0);
  const away = unit(add(mul(east0, Math.cos(G.turn)), across, Math.sin(G.turn)));
  const height = (r: Vec3) => {
    const z = dot(r, S.pole) / norm(r);
    // (the ellipsoid's radius at this latitude, second order in the flattening)
    return norm(r) - RE * (1 - F * z * z - 1.5 * F * F * z * z * (1 - z * z)) + geoid;
  };
  let geoid = 0;
  geoid = S.sea - height(S.r);
  let prop = MASS.propellant - RESIDUAL - (ENGINES.booster.flow + ENGINES.sustainer.flow) * -SEQUENCE.engines * 0.7;
  let cprop = MASS.centaurPropellant;
  let m = LIFTOFF_MASS - MASS.soho + L.payload - (MASS.propellant - RESIDUAL - prop);
  let r = S.r;
  let v = cross(w, S.r);
  let t = 0;
  let nose = S.up;
  const knots: Knot[] = [];
  const T0 = 11;
  const T1 = 36;
  const thrust = (t: number, h: number) => {
    const p = air(Math.max(0, h)).p;
    let F = 0;
    let flow = 0;
    const on = (e: keyof typeof ENGINES, k: number) => {
      F += k * thrustOf(e, p);
      flow += k * ENGINES[e].flow;
    };
    if (!E.beco) on("booster", 1);
    if (!E.seco) on("sustainer", 1);
    on("castor", 2 * castor(t - SEQUENCE.castor12) + 2 * castor(t - L.castor34));
    if (E.mes1 && t >= E.mes1 && t < E.meco1) {
      on("centaur", smooth((t - E.mes1) / 1.5 + 0.2));
    }
    return { F: Math.max(0, F), flow };
  };
  const wind = (r: Vec3, v: Vec3) => add(v, cross(w, r), -1);
  const castors = (t: number) => (t < L.drop12 ? 2 : 0) + (t < L.drop34 ? 2 : 0);
  const steer = (t: number, r: Vec3, v: Vec3): Vec3 => {
    if (!E.package || t < E.package) {
      if (t < T0) return S.up;
      const tilted = unit(
        add(mul(S.up, Math.cos(G.kick * smooth((t - T0) / (T1 - T0)))), away, Math.sin(G.kick * smooth((t - T0) / (T1 - T0)))),
      );
      if (t < T1 - 8) return tilted;
      const k = smooth((t - T1 + 8) / 16);
      return unit(add(mul(tilted, 1 - k), unit(wind(r, v)), k));
    }
    const x = (t - E.package) / 100;
    const up = unit(r);
    const h = unit(cross(plane, up));
    const law = unit(add(add(h, up, G.a + G.b * x), plane, G.c + G.d * x));
    const k = smooth((t - E.package) / 10);
    return k < 1 ? unit(add(mul(unit(wind(r, v)), 1 - k), law, k)) : law;
  };
  const accel = (t: number, r: Vec3, v: Vec3, m: number, n: Vec3) => {
    const d = norm(r);
    const h = height(r);
    const z = dot(r, S.pole);
    const j = (1.5 * J2 * MU * RE * RE) / d ** 5;
    let a = add(mul(r, -MU / d ** 3 - j * (1 - (5 * z * z) / (d * d))), S.pole, -2 * j * z);
    const T = thrust(t, h);
    const A = air(Math.max(0, h));
    const u = wind(r, v);
    const s = norm(u);
    const q = 0.5 * A.rho * s * s;
    const D = q * dragArea(s / A.a, castors(t));
    a = add(a, n, T.F / m);
    if (s > 1) a = add(a, u, -D / m / s);
    return { a, flow: T.flow, F: T.F, D, q, h, s };
  };
  const end = o.upTo === "package" ? 400 : 1200;
  while (t < end) {
    nose = steer(t, r, v);
    const k1 = accel(t, r, v, m, nose);
    const along = (k1.F - k1.D) / m;
    knots.push({ t, r, v, n: nose, m, g: along / 9.80665, q: k1.q, h: k1.h, speed: k1.s });
    // the cut-offs
    if (!E.beco && t > 60 && along >= BECO_G) {
      E.beco = t;
      E.package = t + SEQUENCE.packageAfter;
    }
    if (E.beco && !E.seco && prop <= 0) {
      E.seco = t;
      E.part = t + SEQUENCE.partAfter;
      E.mes1 = t + SEQUENCE.centaurAfter;
      E.meco1 = E.mes1 + G.burn;
    }
    if (o.upTo === "package" && E.package && t >= E.package) break;
    if (E.meco1 && t >= E.meco1 - 1e-9) break;
    let h = dt;
    for (const e of [E.package, E.part, E.mes1, E.meco1, L.drop12, L.drop34, E.fairing, SEQUENCE.castor34])
      if (e > t + 1e-9 && e < t + h) h = e - t;
    const half = (k: { a: Vec3 }, x: number): [Vec3, Vec3] => [add(r, v, x), add(v, k.a, x)];
    const [r2, v2] = half(k1, h / 2);
    const k2 = accel(t + h / 2, r2, v2, m - (k1.flow * h) / 2, steer(t + h / 2, r2, v2));
    const r3 = add(r, v2, h / 2);
    const v3 = add(v, k2.a, h / 2);
    const k3 = accel(t + h / 2, r3, v3, m - (k1.flow * h) / 2, steer(t + h / 2, r3, v3));
    const r4 = add(r, v3, h);
    const v4 = add(v, k3.a, h);
    const k4 = accel(t + h - 1e-7, r4, v4, m - k1.flow * h, steer(t + h - 1e-7, r4, v4));
    r = add(r, add(add(v, v2, 2), add(mul(v3, 2), v4)), h / 6);
    v = add(v, add(add(k1.a, k2.a, 2), add(mul(k3.a, 2), k4.a)), h / 6);
    const flow = (k1.flow + 4 * k2.flow + k4.flow) / 6;
    m -= flow * h;
    const liquid = (E.beco ? 0 : ENGINES.booster.flow) + (E.seco ? 0 : ENGINES.sustainer.flow);
    prop -= liquid * h;
    if (E.mes1) cprop -= flow * h;
    const dropAt = (at: number, kg: number) => {
      if (at > t + 1e-9 && at <= t + h + 1e-9) m -= kg;
    };
    const srb = 2 * (MASS.srb - MASS.srbPropellant);
    dropAt(L.drop12, srb);
    dropAt(L.drop34, srb);
    if (E.package) dropAt(E.package, MASS.boosterPackage);
    dropAt(E.fairing, MASS.fairing);
    if (E.part) dropAt(E.part, MASS.atlas + MASS.interstage + RESIDUAL);
    t += h;
  }
  return { knots, events: E, left: cprop };
}

/** What is left to nothing by the right constants: the height, the climb, the speed, the place off the plane, the speed off it [m, m/s] */
function miss(f: Flight, target: Orbit): number[] {
  const k = f.knots.at(-1)!;
  const T = target(k.t);
  const n = unit(cross(T.r, T.v));
  const up = unit(k.r);
  // (compared where it is, not where the orbit's own body is then: the phase is the caller's)
  const h = unit(cross(n, up));
  const tr = norm(T.r);
  return [
    norm(k.r) - tr,
    10 * (dot(k.v, up) - dot(T.v, unit(T.r))),
    10 * (dot(k.v, h) - dot(T.v, unit(cross(n, T.r)))),
    dot(k.r, n),
    10 * dot(k.v, n),
  ];
}

/** Solves the five constants for the cut-off to meet the orbit (Newton, by finite differences); `turn` for the plane to be met early. */
export function solve(S: Start, target: Orbit, guess: Steering, load?: Load): { G: Steering; f: Flight; off: number[]; ahead: number } {
  const G = { ...guess };
  const keys = ["a", "b", "burn", "c", "d"] as const;
  const eps = [1e-3, 1e-3, 0.1, 1e-3, 1e-3];
  const planeAt = () => {
    const T = target(570);
    return unit(cross(T.r, T.v));
  };
  const plane = planeAt();
  // the azimuth: the speed off the plane nil at the package's fall
  for (let i = 0; i < 6; i++) {
    const y = (turn: number) => dot(fly(S, plane, { ...G, turn }, { load, upTo: "package" }).knots.at(-1)!.v, plane);
    const y0 = y(G.turn);
    const s = (y(G.turn + 1e-3) - y0) / 1e-3;
    G.turn -= y0 / s;
    if (Math.abs(y0) < 1e-3) break;
  }
  let f = fly(S, plane, G, { load });
  let e = miss(f, target);
  for (let i = 0; i < 25 && Math.hypot(...e) > 0.02; i++) {
    const J = keys.map((k, j) => {
      const g = miss(fly(S, plane, { ...G, [k]: G[k] + eps[j]! }, { load }), target);
      return g.map((x, n) => (x - e[n]!) / eps[j]!);
    });
    // (J is by columns: solved by elimination)
    const M = e.map((x, n) => [...J.map((c) => c[n]!), -x]);
    for (let c = 0; c < 5; c++) {
      let p = c;
      for (let q = c + 1; q < 5; q++) if (Math.abs(M[q]![c]!) > Math.abs(M[p]![c]!)) p = q;
      [M[c], M[p]] = [M[p]!, M[c]!];
      for (let q = 0; q < 5; q++)
        if (q !== c) {
          const k = M[q]![c]! / M[c]![c]!;
          for (let z = c; z < 6; z++) M[q]![z]! -= k * M[c]![z]!;
        }
    }
    const d = M.map((row, n) => row[5]! / row[n]!);
    let k = 1;
    for (let j = 0; j < 5; j++) k = Math.min(k, (j === 2 ? 30 : 0.3) / Math.max(1e-9, Math.abs(d[j]!)));
    for (let j = 0; j < 5; j++) G[keys[j]!] += d[j]! * k;
    f = fly(S, plane, G, { load });
    e = miss(f, target);
  }
  // how far ahead of the orbit's own body it is along the plane [m]
  const k = f.knots.at(-1)!;
  const T = target(k.t);
  const n = unit(cross(T.r, T.v));
  const ang = Math.atan2(dot(cross(T.r, k.r), n), dot(T.r, k.r));
  return { G, f, off: e, ahead: ang * norm(T.r) };
}

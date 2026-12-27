// Builds SOHO's whole flight (assets/soho/orbit.bin) from JPL Horizons' states: bun scripts/build-soho-orbit.ts
//
// Sources (outside the repository: SOHO_DATA, else ~/Documents/DEV/soho-data), fetched from
// https://ssd.jpl.nasa.gov/api/horizons.api — target −21, centre 500@399 (the Earth's centre), J2000 ecliptic, geometric
// states, km and km/s, TDB: horizons/a.txt (1 min, the first 6 h), b.txt (10 min, 4 days), c.txt and d.txt (6 h, to
// 1 February 2027), w/*.txt (10 min about each kink of the 6 h states).
//
// What Horizons holds is GSFC's weekly orbit solutions put end to end. Three things are put right here:
//  1. The departure. Within ~35 minutes of the injection the source is an interpolation of a sparse table (the orbital
//     energy, −0.356 km²/s² before and after, reads −0.95 to +0.62 there) and before it a hyperbola nobody flew. So the state
//     of 10:40 TDB is integrated back (the Earth's J2, the Moon, the Sun) to the Centaur's cut-off, and the 118 s burn undone with
//     the Centaur's thrust and flow. Its direction and last mass are solved for it to have begun on a circular orbit whose plane
//     holds pad 36B at the lift-off: the burn turned that plane by 2.6° (thrust along the way alone, the parking orbit passed
//     134 km off the pad). The coast is followed back to the end of the ascent, itself flown from the pad (scripts/soho/ascent.ts);
//     the cut-off's instant is the one for which the rocket gets there when the orbit does. NASA/GSFC (Short & Behuncik 1996) says
//     "approximately" 10 min of ascent, 74 min of coast, 118 s of burn, 35 min to the parting: 9.5, 76, 118 s and 35 come out.
//  2. The seams: where one weekly solution meets the next the position jumps, metres to tens of km — 12 800 km across the
//     lost contact's ballistic filler (August 1998), as much across the gyroless emergency of the winter after. The probe did not
//     jump: each is eased into the days before it (EASE).
//  3. The burns are kept: where the velocity breaks and the position does not, a record ends and the next begins.
//
// Out: Chebyshev records of their own lengths, position [km] from the Earth's centre, J2000 ecliptic, TDB s past J2000 —
//   "SOHO", u32 version 1, u32 records, u32 degree; per record: f64 start, f64 end, 3 × (f64 c0, f64 c1), 3 × (degree − 1) f32
//   the ascent and what falls from it, assets/soho/ascent.bin (layout: src/soho/rocket.ts addSohoAscent)
// and docs/progress/soho/orbit-build.json: the burns found, the seams eased, the checks.

import { readdirSync } from "node:fs";
import { ENGINES, LIFTOFF_MASS, PAD_36B, stationX } from "../src/soho/atlas";
import { loadHeights } from "../src/system/heights-file";
import { geoidDeg, setGeoid } from "../src/system/geoid-grid";
import { sceneOf } from "../src/system/soho";
import { bodyAxes, solarBody } from "../src/system/solar";
import { addEphemeris } from "../src/system/de440";
import { tdbOf } from "../src/system/timescale";
import { ascentFile } from "./soho/ascent-file";
import { type Flight, solve, type Start, type Steering } from "./soho/ascent";
import { evalSeg, readSpk } from "./spk";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = process.env.SOHO_DATA ?? `${process.env.HOME}/Documents/DEV/soho-data`;
const DEG = 12;
type V = [number, number, number];
interface S {
  t: number;
  r: V;
  v: V;
}
const J2000 = 2451545;
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V) => Math.hypot(a[0], a[1], a[2]);
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** UTC [ms] ↔ TDB [s past J2000] at the launch (TAI − UTC = 29 s until 1 January 1996), to the game's own millisecond */
const DT95 = tdbOf(Date.UTC(1995, 11, 2, 9)) - (Date.UTC(1995, 11, 2, 9) - Date.UTC(2000, 0, 1, 12)) / 1e3;
const etOf = (iso: string) => (Date.parse(`${iso}Z`) - Date.UTC(2000, 0, 1, 12)) / 1e3 + DT95;
const isoOf = (et: number, dt = DT95) => new Date((et - dt) * 1e3 + Date.UTC(2000, 0, 1, 12)).toISOString();

async function read(f: string): Promise<S[]> {
  const t = await Bun.file(`${SRC}/horizons/${f}`).text();
  return t
    .slice(t.indexOf("$$SOE") + 5, t.indexOf("$$EOE"))
    .trim()
    .split("\n")
    .map((l) => {
      const c = l.split(",").map((x) => x.trim());
      // (the calendar's minutes, exact: the Julian date has 10 µs of rounding times 30 km/s)
      const et = Math.round((Number(c[0]) - J2000) * 1440) * 60;
      return { t: et, r: [+c[2]!, +c[3]!, +c[4]!], v: [+c[5]!, +c[6]!, +c[7]!] };
    });
}

// ------------------------------------------------------------------------------------ the departure, integrated back
const MU = 398600.435507;
const EPS = ((84381.448 / 3600) * Math.PI) / 180;
const toEq = (v: V): V => [v[0], v[1] * Math.cos(EPS) - v[2] * Math.sin(EPS), v[1] * Math.sin(EPS) + v[2] * Math.cos(EPS)];
const toEcl = (v: V): V => [v[0], v[1] * Math.cos(EPS) + v[2] * Math.sin(EPS), -v[1] * Math.sin(EPS) + v[2] * Math.cos(EPS)];
const segs = await readSpk(`${process.env.KERNELS ?? `${process.env.HOME}/Documents/DEV/black-hole-gpu/assets/kernels`}/de440s.bsp`);
/** a body from the Earth's centre, J2000 equator */
function fromEarth(id: 10 | 301, et: number): V {
  const at = (target: number, center: number) => {
    const s = segs.find((q) => q.target === target && q.center === center && et >= q.et0 && et <= q.et1)!;
    return evalSeg(s, et) as V;
  };
  const e = at(399, 3);
  if (id === 301) return add(at(301, 3), e, -1);
  return add(add(at(10, 0), at(3, 0), -1), e, -1);
}
/** the acceleration [km/s²] on J2000's equator (its pole the Earth's within 0.02° in 1995: J2's axis) */
function accel(r: V, et: number): V {
  const J2 = 1.08262668e-3;
  const RE = 6378.137;
  const d = norm(r);
  const j = (1.5 * J2 * MU * RE * RE) / d ** 5;
  const z = (5 * r[2] * r[2]) / (d * d);
  const k = -MU / d ** 3;
  let a: V = [k * r[0] - j * r[0] * (1 - z), k * r[1] - j * r[1] * (1 - z), k * r[2] - j * r[2] * (3 - z)];
  for (const [id, mu] of [
    [301, 4902.800118],
    [10, 132712440041.93938],
  ] as const) {
    const b = fromEarth(id, et);
    const q = add(b, r, -1);
    a = add(add(a, q, mu / norm(q) ** 3), b, -mu / norm(b) ** 3);
  }
  return a;
}
/** the Centaur's thrust [kN] (two RL10A-4: 185 kN) and exhaust speed [km/s] (Isp 449 s) */
const CENTAUR = { F: ENGINES.centaur.vac / 1e3, ve: ENGINES.centaur.vac / ENGINES.centaur.flow / 1e3 };
/** one RK4 step; `m` the mass [t] when the engine burns (its flow undone when h < 0), its thrust `up` and `aside` of the way [rad] */
function step(s: S, h: number, m?: number, up = 0, aside = 0): S {
  const flow = CENTAUR.F / CENTAUR.ve / 1e3; // [t/s]
  const f = (r: V, v: V, dt: number): V => {
    const a = accel(r, s.t + dt);
    if (m === undefined) return a;
    const w = mul(v, 1 / norm(v));
    const n = mul(cross(r, v), 1 / norm(cross(r, v)));
    const d = add(add(w, cross(n, w), Math.tan(up)), n, Math.tan(aside));
    return add(a, d, CENTAUR.F / 1e3 / (m - flow * dt) / norm(d));
  };
  const k1v = f(s.r, s.v, 0);
  const r2 = add(s.r, s.v, h / 2);
  const v2 = add(s.v, k1v, h / 2);
  const k2v = f(r2, v2, h / 2);
  const r3 = add(s.r, v2, h / 2);
  const v3 = add(s.v, k2v, h / 2);
  const k3v = f(r3, v3, h / 2);
  const r4 = add(s.r, v3, h);
  const v4 = add(s.v, k3v, h);
  const k4v = f(r4, v4, h);
  const sum = (a: V, b: V, c: V, d: V): V => [0, 1, 2].map((i) => (h / 6) * (a[i]! + 2 * b[i]! + 2 * c[i]! + d[i]!)) as V;
  return { t: s.t + h, r: add(s.r, sum(s.v, v2, v3, v4)), v: add(s.v, sum(k1v, k2v, k3v, k4v)) };
}
const orbitOf = (s: S) => {
  const e = norm(s.v) ** 2 / 2 - MU / norm(s.r);
  const h = cross(s.r, s.v);
  const a = -MU / 2 / e;
  const ecc = Math.sqrt(Math.max(0, 1 - norm(h) ** 2 / MU / a));
  return { peri: a * (1 - ecc) - 6378.137, apo: a * (1 + ecc) - 6378.137, inc: (Math.acos(h[2] / norm(h)) * 180) / Math.PI };
};

const T = {
  launch: etOf("1995-12-02T08:08:00.859"),
  /** the state taken as good, integrated back from */
  good: Math.round(etOf("1995-12-02T10:40:00") - DT95), // 10:40:00 TDB: a line of the source
  burn: 118,
  separation: etOf("1995-12-02T10:10:27"),
};
const near = await read("a.txt");
const g0 = near.find((s) => Math.abs(s.t - T.good) < 1)!;
if (!g0) throw new Error("the 10:40 TDB state is missing");
const back: S[] = [{ t: g0.t, r: toEq(g0.r), v: toEq(g0.v) }];
for (;;) {
  const s = back[back.length - 1]!;
  if (s.r[0] * s.v[0] + s.r[1] * s.v[1] + s.r[2] * s.v[2] <= 0) break;
  back.push(step(s, -1));
}
// the pad at the lift-off, as the game turns the Earth
addEphemeris(await Bun.file(`${ROOT}assets/ephemeris/de440.bin`).arrayBuffer());
setGeoid(await loadHeights("", async () => new Response(Bun.file(`${ROOT}assets/earth/geoid-egm2008-15.bin`))));
const LAUNCH_MS = Date.parse("1995-12-02T08:08:00.859Z");
const start: Start = (() => {
  const A = bodyAxes(solarBody("earth")!, sceneOf(LAUNCH_MS));
  const home = (q: V): V => add(add(mul(A[0], q[0]), A[1], q[1]), A[2], q[2]);
  const la = (PAD_36B.lat * Math.PI) / 180;
  const lo = (PAD_36B.lon * Math.PI) / 180;
  const e2 = (2 - 1 / 298.257223563) / 298.257223563;
  const N = 6378137 / Math.sqrt(1 - e2 * Math.sin(la) ** 2);
  // (the point flown: the probe's own origin, up in the fairing)
  const h = PAD_36B.base - stationX(0) + geoidDeg(PAD_36B.lat, PAD_36B.lon);
  const up: V = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  return {
    r: home([(N + h) * up[0], (N + h) * up[1], (N * (1 - e2) + h) * up[2]]),
    pole: A[2],
    up: home(up),
    sea: PAD_36B.base - stationX(0),
  };
})();
const PAD_KM = mul(toEq(start.r), 1e-3);

interface Parking {
  cut: S;
  /** the last mass [t], the thrust's angles up and aside of the way [rad], the first mass */
  x: [number, number, number];
  m0: number;
  burn: S[];
  coast: S[];
}
/** The parking orbit for a cut-off `ago` seconds after the transfer orbit's perigee. */
function parking(ago: number): Parking {
  const at = back.length - 1 - ago;
  const cut = step(back[Math.floor(at)]!, Math.floor(at) - at);
  const flow = CENTAUR.F / CENTAUR.ve / 1e3;
  const undo = (x: readonly number[]) => {
    const out: S[] = [cut];
    let m = x[0]!;
    for (let i = 0; i < T.burn; i++) {
      out.push(step(out[out.length - 1]!, -1, m, x[1]!, x[2]!));
      m += flow;
    }
    return { out, m0: m };
  };
  const drift = (s: S, h: number) => {
    const out: S[] = [s];
    while (out[out.length - 1]!.t > T.launch + 550) out.push(step(out[out.length - 1]!, -h));
    return out;
  };
  // begun at the circular speed, level, and the plane it came from through the pad
  const off = (x: readonly number[]) => {
    const s = undo(x).out[T.burn]!;
    const e = drift(s, 6).at(-1)!;
    const n = cross(e.r, e.v);
    return [norm(s.v) - Math.sqrt(MU / norm(s.r)), dot(s.v, s.r) / norm(s.r), dot(n, PAD_KM) / norm(n) / 1e3];
  };
  const x: [number, number, number] = [4.6, 0, 0];
  for (let it = 0; it < 10; it++) {
    const e = off(x);
    if (Math.hypot(...e) < 1e-7) break;
    const M = e.map((v) => [0, 0, 0, -v]);
    [1e-3, 1e-4, 1e-4].forEach((h, j) => {
      const y = [...x];
      y[j]! += h;
      off(y).forEach((v, i) => {
        M[i]![j] = (v - e[i]!) / h;
      });
    });
    for (let c = 0; c < 3; c++) {
      let p = c;
      for (let q = c + 1; q < 3; q++) if (Math.abs(M[q]![c]!) > Math.abs(M[p]![c]!)) p = q;
      [M[c], M[p]] = [M[p]!, M[c]!];
      for (let q = 0; q < 3; q++) {
        if (q === c) continue;
        const k = M[q]![c]! / M[c]![c]!;
        for (let z = c; z < 4; z++) M[q]![z]! -= k * M[c]![z]!;
      }
    }
    for (let i = 0; i < 3; i++) x[i]! += M[i]![3]! / M[i]![i]!;
  }
  const { out, m0 } = undo(x);
  return { cut, x, m0, burn: out, coast: drift(out[T.burn]!, 2) };
}
/** The ascent to it. Its first tilt (0.155 rad) is the one that gives the telemetry read aloud on NASA's film: tests/soho-atlas.test.ts */
const STEER: Steering = { kick: 0.155, turn: -0.0135, a: 0.5, b: -0.11, c: -0.032, d: 0.0147, burn: 276 };
const climb = (P: Parking) =>
  solve(
    start,
    (t) => {
      const et = T.launch + t;
      const i = P.coast.findIndex((s) => s.t <= et);
      const from = P.coast[i < 0 ? P.coast.length - 1 : i]!;
      const s = step(from, et - from.t);
      return { r: mul(toEcl(s.r), 1e3), v: mul(toEcl(s.v), 1e3) };
    },
    STEER,
  );
// the cut-off for which the rocket reaches the orbit where the orbit's own body is (secant)
let P = parking(70);
let up = climb(P);
{
  let a0 = 50;
  let e0 = climb(parking(a0)).ahead;
  let a1 = 70;
  let e1 = up.ahead;
  for (let i = 0; i < 12 && Math.abs(e1) > 0.05; i++) {
    const a2 = Math.min(150, Math.max(0, a1 - (e1 * (a1 - a0)) / (e1 - e0)));
    P = parking(a2);
    up = climb(P);
    [a0, e0, a1, e1] = [a1, e1, a2, up.ahead];
  }
  if (Math.abs(e1) > 1) throw new Error(`the ascent misses its orbit by ${e1} m`);
}
const flight: Flight = up.f;
const { cut } = P;
const m1 = P.x[0];
const mes2 = P.burn[T.burn]!;
const meco1 = (() => {
  const et = T.launch + flight.events.meco1;
  const from = P.coast.find((s) => s.t <= et)!;
  return step(from, et - from.t);
})();
const cutAt = back.findIndex((s) => s.t <= cut.t + 1e-6);
const departure = [
  meco1,
  ...P.coast.filter((s) => s.t > meco1.t + 0.5 && s.t < mes2.t).reverse(),
  ...P.burn.slice().reverse(),
  ...back
    .slice(0, cutAt)
    .filter((s) => s.t > cut.t + 0.5)
    .reverse(),
].map((s) => ({ t: s.t, r: toEcl(s.r), v: toEcl(s.v) }));
await Bun.write(`${ROOT}assets/soho/ascent.bin`, ascentFile(flight, start, LAUNCH_MS, { up: P.x[1], aside: P.x[2] }));

// ------------------------------------------------------------------------------------ the states, the seams, the burns
const far = [...(await read("b.txt")), ...(await read("c.txt")), ...(await read("d.txt"))];
const windows = await Promise.all(
  readdirSync(`${SRC}/horizons/w`)
    .filter((f) => f.endsWith(".txt"))
    .map((f) => read(`w/${f}`)),
);
const byT = new Map<number, S>();
for (const s of [...near.filter((q) => q.t > T.good), ...far, ...windows.flat()]) if (s.t > T.good) byT.set(s.t, s);

interface Seam {
  t: number;
  jump: V;
  /** the days before it over which it is eased */
  days: number;
}
const seams: Seam[] = [];
interface Burn {
  t: number;
  t1: number;
  dv: V;
}
const burns: Burn[] = [];
{
  // by windows: 10 min steps; a jump of position the mean velocity does not explain: a seam; an acceleration out of the median's: a burn
  for (const w of windows) {
    const h = 600;
    const a = w.slice(1).map((q, i) => [0, 1, 2].map((k) => (q.v[k]! - w[i]!.v[k]!) / h) as V);
    const med = [0, 1, 2].map((k) => a.map((x) => x[k]!).sort((x, y) => x - y)[a.length >> 1]!) as V;
    const isSeam = w.slice(1).map((q, i) => {
      const p = w[i]!;
      const j = [0, 1, 2].map((k) => q.r[k]! - p.r[k]! - (h * (p.v[k]! + q.v[k]!)) / 2) as V;
      // (a burn within the step: half its Δv × 10 min at most; a seam: more than that and 0.3 km)
      return norm(j) > 0.3 + 0.6 * h * norm(add(add(q.v, p.v, -1), med, -h)) ? j : null;
    });
    // (the source rings about its own seams — its records' polynomials —: the steps of one group, three quiet ones ending it, are
    // one seam, its inner states left out)
    for (let i = 0; i < isSeam.length; i++) {
      if (!isSeam[i]) continue;
      let e = i;
      for (let k = i; k < isSeam.length && k <= e + 3; k++) if (isSeam[k]) e = k;
      const p = w[i]!;
      const q = w[e + 1]!;
      const j = [0, 1, 2].map((k) => q.r[k]! - p.r[k]! - ((q.t - p.t) * (p.v[k]! + q.v[k]!)) / 2) as V;
      for (let k = i + 1; k <= e; k++) byT.delete(w[k]!.t);
      if (!seams.some((s) => Math.abs(s.t - q.t) < 7200)) seams.push({ t: q.t, jump: j, days: Math.min(40, Math.max(5, norm(j) / 100)) });
      i = e;
    }
    let on = -1;
    let off = -1;
    a.forEach((x, i) => {
      const e = add(x, med, -1);
      if (isSeam[i] || norm(e) * h < 4e-6) return;
      if (on < 0) on = i;
      off = i;
    });
    // (its Δv: the velocity gained from before to after, less the fall's)
    const dv: V = on < 0 ? [0, 0, 0] : add(add(w[off + 1]!.v, w[on]!.v, -1), med, -h * (off + 1 - on));
    if (on >= 0 && norm(dv) > 15e-6 && (off - on) * 10 <= 720 && !burns.some((b) => Math.abs(b.t - w[on]!.t) < 3600))
      burns.push({ t: w[on]!.t, t1: w[off + 1]!.t, dv });
  }
  seams.sort((a, b) => a.t - b.t);
  burns.sort((a, b) => a.t - b.t);
}
const smoother = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
/** the easing added at t (before `t`'s seams): each seam's jump, grown over its days before it */
function ease(t: number): V {
  let c: V = [0, 0, 0];
  for (const s of seams) {
    if (t >= s.t) continue;
    if (s.t - t > 40.1 * 86400) break;
    c = add(c, s.jump, smoother(1 - (s.t - t) / (s.days * 86400)));
  }
  return c;
}
const flown = [...byT.values()].sort((a, b) => a.t - b.t);
const states: S[] = [...departure, ...flown];
const seamAt = new Set(seams.map((s) => s.t));
/** the source at t: a cubic between its two states (across a seam: the state after it brought back by the jump) */
let hint = 0;
function at(t: number, side: -1 | 1 = 1): V {
  if (states[hint]!.t > t || t - states[hint]!.t > 86400) {
    let a = 0;
    let b = states.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (states[m]!.t <= t) a = m;
      else b = m;
    }
    hint = a;
  }
  while (hint + 2 < states.length && states[hint + 1]!.t <= t) hint++;
  let i = hint;
  if (side < 0 && states[i]!.t === t && i > 0) i--;
  const p = states[i]!;
  const q = states[i + 1]!;
  const h = q.t - p.t;
  const x = (t - p.t) / h;
  const seam = seamAt.has(q.t) ? seams.find((s) => s.t === q.t)! : null;
  const qr = seam ? add(q.r, seam.jump, -1) : q.r;
  const h00 = (1 + 2 * x) * (1 - x) ** 2;
  const h10 = x * (1 - x) ** 2;
  const h01 = x * x * (3 - 2 * x);
  const h11 = x * x * (x - 1);
  const r = [0, 1, 2].map((k) => h00 * p.r[k]! + h10 * h * p.v[k]! + h01 * qr[k]! + h11 * h * q.v[k]!) as V;
  // (at the seam's own instant, from its left: the whole of the jump)
  let c = ease(t);
  if (side < 0 && seam && t === q.t) c = add(c, seam.jump);
  return add(r, c);
}

// ------------------------------------------------------------------------------------ the records
function cheb(a: number, b: number): Float64Array[] {
  const vals = Array.from({ length: DEG + 1 }, (_, j) => {
    const t = j === 0 ? b : j === DEG ? a : (a + b) / 2 + ((b - a) / 2) * Math.cos((Math.PI * j) / DEG);
    return at(t, j === 0 ? -1 : 1);
  });
  return [0, 1, 2].map((c) =>
    Float64Array.from({ length: DEG + 1 }, (_, k) => {
      let s = 0;
      for (let j = 0; j <= DEG; j++) s += (j === 0 || j === DEG ? 0.5 : 1) * vals[j]![c]! * Math.cos((Math.PI * k * j) / DEG);
      return ((k === 0 || k === DEG ? 1 : 2) / DEG) * s;
    }),
  );
}
const evalC = (cs: Float64Array[], x: number): V =>
  cs.map((c) => {
    let t0 = 1;
    let t1 = x;
    let s = c[0]! + c[1]! * x;
    for (let k = 2; k <= DEG; k++) {
      const t2 = 2 * x * t1 - t0;
      s += c[k]! * t2;
      t0 = t1;
      t1 = t2;
    }
    return s;
  }) as V;
interface Rec {
  a: number;
  b: number;
  c: Float64Array[];
  err: number;
}
/** its tolerance [km]: metres by the Earth (the Centaur's burn, the parting), a hundred far off */
const tol = (r: V) => (norm(r) < 7500 ? 0.0003 : Math.min(0.1, 0.002 + norm(r) * 2e-7));
const recs: Rec[] = [];
const cuts = [
  states[0]!.t,
  mes2.t,
  cut.t,
  ...burns.map((b) => b.t).filter((t) => t > T.good),
  ...burns.map((b) => b.t1).filter((t) => t > T.good),
  states[states.length - 1]!.t,
]
  .sort((a, b) => a - b)
  .filter((t, i, l) => i === 0 || t - l[i - 1]! > 1);
for (let i = 0; i + 1 < cuts.length; i++) {
  let a = cuts[i]!;
  const end = cuts[i + 1]!;
  let L = Math.min(end - a, 16 * 86400);
  while (a < end - 1e-6) {
    L = Math.min(L * 2, 16 * 86400, end - a);
    for (;;) {
      const c = cheb(a, a + L);
      let err = 0;
      for (let j = 0; j < 48; j++) {
        const x = -1 + (2 * (j + 0.5)) / 48;
        err = Math.max(err, norm(add(evalC(c, x), at(a + ((x + 1) / 2) * L), -1)));
      }
      if (err <= tol(at(a)) || L < 30) {
        recs.push({ a, b: a + L, c, err });
        break;
      }
      L /= 2;
    }
    a += L;
  }
}
const REC = 16 + 48 + 12 * (DEG - 1);
const buf = new DataView(new ArrayBuffer(16 + recs.length * REC));
new Uint8Array(buf.buffer).set(new TextEncoder().encode("SOHO"));
[1, recs.length, DEG].forEach((v, i) => buf.setUint32(4 + 4 * i, v, true));
recs.forEach((r, i) => {
  const o = 16 + i * REC;
  buf.setFloat64(o, r.a, true);
  buf.setFloat64(o + 8, r.b, true);
  for (let c = 0; c < 3; c++) {
    buf.setFloat64(o + 16 + 16 * c, r.c[c]![0]!, true);
    buf.setFloat64(o + 24 + 16 * c, r.c[c]![1]!, true);
    for (let k = 2; k <= DEG; k++) buf.setFloat32(o + 64 + 4 * (c * (DEG - 1) + k - 2), r.c[c]![k]!, true);
  }
});
await Bun.write(`${ROOT}assets/soho/orbit.bin`, buf.buffer as ArrayBuffer);

// ------------------------------------------------------------------------------------ what it found
const gmst = (et: number) => (((280.46061837 + 360.98564736629 * ((et - DT95) / 86400)) % 360) + 360) % 360;
const llOf = (s: S) => ({
  lat: +((Math.asin(s.r[2] / norm(s.r)) * 180) / Math.PI).toFixed(2),
  lon: +((((((Math.atan2(s.r[1], s.r[0]) * 180) / Math.PI - gmst(s.t)) % 360) + 540) % 360) - 180).toFixed(2),
});
const report = {
  built: new Date().toISOString().slice(0, 10),
  records: recs.length,
  bytes: buf.byteLength,
  worstFitKm: +Math.max(...recs.map((r) => r.err)).toFixed(3),
  from: isoOf(states[0]!.t),
  to: isoOf(states[states.length - 1]!.t, 69.184),
  departure: {
    meco1: { utc: isoOf(meco1.t), sinceLaunchS: +(meco1.t - T.launch).toFixed(1), ...llOf(meco1), orbit: orbitOf(meco1) },
    mes2: { utc: isoOf(mes2.t), ...llOf(mes2), orbit: orbitOf(mes2), massT: +P.m0.toFixed(2) },
    meco2: {
      utc: isoOf(cut.t),
      ...llOf(cut),
      altKm: +(norm(cut.r) - 6378.137).toFixed(1),
      speedKms: +norm(cut.v).toFixed(4),
      massT: +m1.toFixed(2),
    },
    dvKms: +(norm(cut.v) - norm(mes2.v)).toFixed(3),
    thrustDeg: { up: +((P.x[1] * 180) / Math.PI).toFixed(2), aside: +((P.x[2] * 180) / Math.PI).toFixed(2) },
    planeTurnDeg: +(
      (Math.acos(dot(cross(mes2.r, mes2.v), cross(cut.r, cut.v)) / norm(cross(mes2.r, mes2.v)) / norm(cross(cut.r, cut.v))) * 180) /
      Math.PI
    ).toFixed(2),
  },
  ascent: {
    liftoffT: +(LIFTOFF_MASS / 1e3).toFixed(1),
    steering: up.G,
    events: flight.events,
    centaurLeftKg: Math.round(flight.left),
    knots: flight.knots.length,
    missM: up.off.map((x) => +x.toFixed(3)),
    aheadM: +up.ahead.toFixed(3),
  },
  burns: burns.map((b) => ({
    utc: isoOf(b.t, b.t < -126273536 ? 61.184 : 69.184).slice(0, 16),
    min: Math.round((b.t1 - b.t) / 60),
    ms: +(norm(b.dv) * 1e3).toFixed(3),
  })),
  seams: {
    count: seams.length,
    eased: seams
      .filter((s) => norm(s.jump) > 100)
      .map((s) => ({ utc: isoOf(s.t).slice(0, 10), km: Math.round(norm(s.jump)), days: s.days })),
  },
};
await Bun.write(`${ROOT}docs/progress/soho/orbit-build.json`, `${JSON.stringify(report, null, 1)}\n`);
console.log(JSON.stringify({ ...report, burns: report.burns.length }, null, 1));

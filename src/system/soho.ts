// SOHO, the Solar and Heliospheric Observatory (ESA/NASA, launched on 2 December 1995), where it really was: JPL Horizons' states
// from the Centaur's parking orbit to February 2027 (assets/soho/orbit.bin, made by scripts/build-soho-orbit.ts — what was put
// right there is written there), a computed Halo orbit about the Sun–Earth L1 after them (`real`: false).
//
// Its attitude: its own x axis to the Sun (the instruments' side), z to the Sun's north pole — since 29 October 2010 the ecliptic's
// —, turned upside down every three months since July 2003 (its antenna stuck: soho/data.ts SOHO_ROLLS); lost and spinning from
// 25 June to 16 September 1998 (lostAxes).
//
// Its parts' state (deployment, antenna) and its health are functions of the date too: `sohoCraft`.

import type { Vec3 } from "../physics";
import { add, cross, dot, len, lin, scale, sub, unit } from "../math/vec3";
import { SOHO_ROLLS } from "../soho/data";
import { bodyPole, M_METRES, M_SECONDS, solarBody, solarState, utcOf } from "./solar";
import { haloOrbitLoop, haloState, type HaloParams } from "./lagrange";
import { ProbeTracker, type ProbeState } from "./probe-track";
import { engineLevels, LAUNCH_MS, PAD_FROM_MS, rocketState, secondBurn } from "./soho-launch";
import { tdbOf } from "./timescale";

/** SOHO's half-span with its arrays out (9.5 m) and a margin: for framing, picking, its shadow map [m] */
export const SOHO_RADIUS_M = 5.2;

const utc = (iso: string) => Date.parse(`${iso}Z`);
/** The mission's instants the simulation itself needs [UTC ms] (the story's: soho/timeline.ts) */
export const SOHO_T = {
  launch: LAUNCH_MS,
  /** in its parking orbit, the Centaur's second burn, its end: computed (scripts/build-soho-orbit.ts), the plane through its pad */
  meco1: utc("1995-12-02T08:17:29.542"),
  mes2: utc("1995-12-02T09:33:18.600"),
  meco2: utc("1995-12-02T09:35:16.600"),
  separation: utc("1995-12-02T10:10:27"),
  /** its arrays out (the minutes after the separation: the order is known, not the minute) */
  arrays: utc("1995-12-02T10:18:00"),
  hoi: utc("1996-02-14T16:28:00"),
  lost: utc("1998-06-25T04:43:00"),
  esr7: utc("1998-06-25T04:38:00"),
  recover: utc("1998-09-16T05:45:00"),
  sunLock: utc("1998-09-16T18:33:00"),
  /** its last gyroscope lost, the software flying without one */
  gyro: utc("1998-12-21T00:00:00"),
  gyroless: utc("1999-02-01T00:00:00"),
  /** its high-gain antenna stuck for good, the first roll */
  antenna: utc("2003-05-04T00:00:00"),
  ecliptic: utc("2010-10-29T20:20:00"),
};

// ------------------------------------------------------------------------------------ the trajectory
interface Orbit {
  n: number;
  deg: number;
  rec: number;
  d: DataView;
  from: number;
  to: number;
}
let orbit: Orbit | null = null;
let hint = 0;
/** Bumped when the trajectory arrives: what was drawn before it is stale. */
export let sohoVersion = 0;

/** Reads the trajectory (assets/soho/orbit.bin). */
export function addSohoOrbit(buf: ArrayBuffer) {
  const d = new DataView(buf);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "SOHO" || d.getUint32(4, true) !== 1) throw new Error("not SOHO's orbit");
  const n = d.getUint32(8, true);
  const deg = d.getUint32(12, true);
  const rec = 16 + 48 + 12 * (deg - 1);
  orbit = { n, deg, rec, d, from: d.getFloat64(16, true), to: d.getFloat64(16 + (n - 1) * rec + 8, true) };
  hint = 0;
  sohoVersion++;
}
let loading: Promise<void> | null = null;
/** Fetches the trajectory once (480 kB); resolves when it is in (or failed: the computed Halo stands in, said by `real`). */
export function loadSohoOrbit(url: string, get: (u: string) => Promise<Response> = fetch): Promise<void> {
  loading ??= get(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url}: ${r.status}`))))
    .then(addSohoOrbit)
    .catch((e) => {
      loading = null;
      console.warn("SOHO's trajectory unavailable, a computed Halo stands in:", e);
    });
  return loading;
}
export const sohoOrbitLoaded = () => !!orbit;
/** The span its real trajectory covers [TDB s past J2000], or null before it is loaded */
export const sohoSpan = () => (orbit ? ([orbit.from, orbit.to] as const) : null);

/** Its place [km] and velocity [km/s] from the Earth's centre, J2000 ecliptic, at et [TDB s past J2000]; null out of the data. */
export function sohoGeo(et: number): { pos: Vec3; vel: Vec3 } | null {
  const o = orbit;
  if (!o || !(et >= o.from) || et >= o.to) return null;
  const start = (i: number) => o.d.getFloat64(16 + i * o.rec, true);
  if (!(start(hint) <= et && et < o.d.getFloat64(24 + hint * o.rec, true))) {
    let a = 0;
    let b = o.n;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (start(m) <= et) a = m;
      else b = m;
    }
    hint = a;
  }
  const at = 16 + hint * o.rec;
  const t0 = o.d.getFloat64(at, true);
  const L = o.d.getFloat64(at + 8, true) - t0;
  const x = (2 * (et - t0)) / L - 1;
  const pos: Vec3 = [0, 0, 0];
  const vel: Vec3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const c0 = o.d.getFloat64(at + 16 + 16 * c, true);
    const c1 = o.d.getFloat64(at + 24 + 16 * c, true);
    // Tₖ by recurrence, Tₖ′ = k Uₖ₋₁
    let ta = 1;
    let tb = x;
    let ua = 1;
    let ub = 2 * x;
    let p = c0 + c1 * x;
    let v = c1;
    for (let k = 2; k <= o.deg; k++) {
      const ck = o.d.getFloat32(at + 64 + 4 * (c * (o.deg - 1) + k - 2), true);
      const tk = 2 * x * tb - ta;
      p += ck * tk;
      v += ck * k * ub;
      ta = tb;
      tb = tk;
      const uk = 2 * x * ub - ua;
      ua = ub;
      ub = uk;
    }
    pos[c] = p;
    vel[c] = (v * 2) / L;
  }
  return { pos, vel };
}

const L1 = "lag:earth:1";
/** Its Halo about the Sun–Earth L1 (A_z 120 000 km), its phase that of its last real states: SOHO after February 2027, and while
 *  its trajectory loads. Fitted to them over August 2025 – January 2027: 8 600 km off on average (tests/soho.test.ts). */
export const SOHO_HALO: HaloParams = { azM: 120_000e3, branch: -1, phase0: 5.66 };

const KM = 1e3 / M_METRES;
const KMS = 1 / 299792.458;
/** the scene's time [M] ↔ its UTC [ms] */
export const sceneOf = (ms: number) => (ms - utcOf(0)) / 1e3 / M_SECONDS;

/** SOHO at the scene's time t [M], home frame [M, c]; null before its rocket stood alone on its pad (PAD_FROM_MS). `real`: its flown
 *  trajectory (else the computed Halo). */
export function sohoOrbit(t: number): (ProbeState & { real: boolean }) | null {
  const ms = utcOf(t);
  if (ms < SOHO_T.meco1) {
    const r = rocketState(t);
    if (r) return { X: r.X, V: r.V, real: true };
    // (the millisecond between the ascent's last instant and the orbit's first)
    if (ms < SOHO_T.meco1 - 2) return null;
  }
  const g = sohoGeo(tdbOf(ms)) ?? (ms < SOHO_T.meco1 + 5 && orbit ? sohoGeo(orbit.from) : null);
  if (!g && ms < SOHO_T.meco1 + 5) return null;
  if (g) {
    const E = solarState("earth", t);
    return { X: lin(E.pos, 1, g.pos, KM), V: lin(E.vel, 1, g.vel, KMS), real: true };
  }
  const h = haloState(L1, t, SOHO_HALO);
  return h ? { X: h.pos, V: h.vel, real: false } : null;
}

/** Its way about L1 for the maps, `n` points: the flown one of the 178 days about t0 (turned with the Sun–Earth line, as the map shows
 *  a Halo: about where L1 is at t0), or the computed Halo. */
export function sohoLoop(t0: number, n = 96): Vec3[] {
  return haloOrbitLoop(L1, t0, SOHO_HALO, n);
}

// ------------------------------------------------------------------------------------ the attitude
const DEG = Math.PI / 180;
/** how long a half turn takes [ms] (an hour: the order of the operators' passes — not a published figure) */
const ROLL_MS = 3600e3;
/** half a turn about the Halo, the pace of the rolls after the table's last [ms] */
const ROLL_EVERY = 88.9 * 86400e3;
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Its roll about the Sun line from the upright [rad] at a UTC instant [ms]: 0 or π, the turn itself taken in an hour. */
export function sohoRoll(ms: number): number {
  const s = ms / 1e3;
  const R = SOHO_ROLLS;
  if (s < R[0]![0]) return 0;
  const last = R[R.length - 1]!;
  if (s >= last[0]) {
    const k = Math.floor((ms - last[0] * 1e3) / ROLL_EVERY);
    const from = k === 0 ? 1 - last[1] : (last[1] + k - 1) % 2;
    return Math.PI * (from + (1 - 2 * from) * smooth((ms - last[0] * 1e3 - k * ROLL_EVERY) / ROLL_MS));
  }
  let a = 0;
  let b = R.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (R[m]![0] <= s) a = m;
    else b = m;
  }
  const now = R[a]!;
  const was = a > 0 ? R[a - 1]![1] : 0;
  return Math.PI * (was + (now[1] - was) * smooth((ms - now[0] * 1e3) / ROLL_MS));
}

type Axes = [Vec3, Vec3, Vec3];
/** Pointed at the Sun, rolled as it was. */
function sunAxes(X: Vec3, t: number): Axes {
  const ms = utcOf(t);
  const x = unit(sub(solarState("sun", t).pos, X));
  const pole: Vec3 = ms < SOHO_T.ecliptic ? bodyPole(solarBody("sun")!, t) : [0, 0, 1];
  const z0 = unit(sub(pole, scale(x, dot(pole, x))));
  const y0 = cross(z0, x);
  const r = sohoRoll(ms);
  const z = lin(z0, Math.cos(r), y0, -Math.sin(r));
  return [x, cross(z, x), z];
}
/** Lost: its turn about an axis fixed among the stars — the Sun's direction as it was lost — at 53 s a turn (the radar's figure:
 *  Arecibo and Goldstone, 23 July 1998), its body going over in three days from a spin about its long axis to the flat one about z
 *  (ESA Bulletin 97: expected, from one day to weeks). The axis and the pace are the record's; the phase is not known. */
function lostAxes(ms: number): Axes {
  const t0 = sceneOf(SOHO_T.lost);
  const X0 = sohoOrbit(t0)!.X;
  const [H, , z0] = sunAxes(X0, t0);
  const b = cross(H, z0);
  const over = 90 * DEG * smooth((ms - SOHO_T.esr7) / (3 * 86400e3));
  // (its despin, the morning of 16 September: the turn's pace brought to nothing in ten hours)
  const stop = SOHO_T.recover + 10 * 3600e3;
  const s = Math.min(ms, stop);
  const w = (2 * Math.PI) / 53e3;
  const braked = Math.max(0, s - SOHO_T.recover);
  const phi = w * (s - SOHO_T.esr7 - (braked * braked) / (2 * (stop - SOHO_T.recover)));
  // (e1: −z at the start, turning about H)
  const e1 = lin(z0, -Math.cos(phi), b, Math.sin(phi));
  const x = lin(H, Math.cos(over), e1, Math.sin(over));
  const z = lin(H, Math.sin(over), e1, -Math.cos(over));
  return [x, cross(z, x), z];
}
/** Between two attitudes: the frame turned from one to the other by k (their axes' blend, made square again). */
function between(a: Axes, b: Axes, k: number): Axes {
  // (opposed axes have no blend: gone through the side)
  let x = lin(a[0], 1 - k, b[0], k);
  if (len(x) < 1e-3) x = a[1];
  x = unit(x);
  let z = lin(a[2], 1 - k, b[2], k);
  z = sub(z, scale(x, dot(z, x)));
  if (len(z) < 1e-3) z = sub(a[1], scale(x, dot(a[1], x)));
  z = unit(z);
  return [x, cross(z, x), z];
}

/**
 * Its axes in the home frame, [ex, ey, ez] (the columns of model → home): x to the Sun, out of its instruments' front panel; z its
 * upright; y to the ends of its arrays. Docked to the Centaur, x along its flight.
 */
export function sohoAxes(X: Vec3, V: Vec3, t: number): Axes {
  const ms = utcOf(t);
  if (ms < SOHO_T.meco1) {
    const r = rocketState(t);
    if (r) return r.axes;
  }
  if (ms < SOHO_T.separation + 600e3) {
    // (on the Centaur: its nose along the flight, but for its burn — its thrust a little aside, the way it turned the orbit's plane —;
    // parted, it finds the Sun in ten minutes)
    const E = solarState("earth", t);
    const way = unit(sub(V, E.vel));
    const n = unit(cross(sub(X, E.pos), way));
    const b = secondBurn();
    const k = smooth((ms - SOHO_T.mes2 + 600e3) / 90e3) * (1 - smooth((ms - SOHO_T.meco2 - 2e3) / 92e3));
    let x = k > 0 ? unit(add(add(way, scale(cross(n, way), k * Math.tan(b.up))), scale(n, k * Math.tan(b.aside)))) : way;
    const left = 1 - smooth((ms - SOHO_T.meco1) / 120e3);
    if (left > 0) {
      // (levelled from the way it pushed)
      const r = rocketState(sceneOf(SOHO_T.meco1 - 3));
      if (r) x = unit(lin(x, 1 - left, r.axes[0], left));
    }
    const up = sub(X, E.pos);
    const z = unit(sub(up, scale(x, dot(up, x))));
    const on: Axes = [x, cross(z, x), z];
    return ms <= SOHO_T.separation ? on : between(on, sunAxes(X, t), smooth((ms - SOHO_T.separation) / 600e3));
  }
  if (ms <= SOHO_T.esr7 || ms >= SOHO_T.sunLock) return sunAxes(X, t);
  const stop = SOHO_T.recover + 10 * 3600e3;
  if (ms > stop) return between(lostAxes(stop), sunAxes(X, t), smooth((ms - stop) / (SOHO_T.sunLock - stop)));
  return lostAxes(ms);
}

// ------------------------------------------------------------------------------------ its parts and its health
export type SohoMode = "attached" | "cruise" | "normal" | "lost" | "recovery" | "gyroless";
export interface SohoCraft {
  mode: SohoMode;
  /** its arrays out: 0 folded on its sides, 1 open */
  arrays: number;
  /** its high-gain antenna's axis in its own frame (unit): to the Earth while it turned, then where it stuck */
  antenna: Vec3;
  /** its antenna still turns */
  antennaFree: boolean;
  /** it is turned upside down */
  flipped: boolean;
  /** the angle between its antenna's axis and the Earth [rad] */
  offEarth: number;
  /** the Centaur under it, then left behind, while it can be seen: its axes in the probe's frame, its place [m], its engines' thrust 0…1 */
  centaur: { axes: Axes; at: Vec3; burn: number } | null;
}
/** The pace the springs part them at [m/s], how long it is followed [ms] (a usual figure: this one's was not published) */
const PART_MPS = 0.6;
const PART_MS = 40 * 60e3;
/** The Centaur, from its orbit to its going out of sight: held under the probe, then left along its own axis, keeping its attitude. */
function centaurOf(A: Axes, ms: number): SohoCraft["centaur"] {
  const T = SOHO_T;
  if (ms < PAD_FROM_MS || ms > T.separation + PART_MS) return null;
  const up = (from: number, d: number) => smooth((ms - from) / d);
  const burn = ms < T.meco1 + 5e3 ? engineLevels((ms - T.launch) / 1e3).centaur : up(T.mes2, 1500) * (1 - up(T.meco2, 700));
  if (ms <= T.separation)
    return {
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      at: [0, 0, 0],
      burn,
    };
  const t0 = sceneOf(T.separation);
  const st = sohoOrbit(t0);
  if (!st) return null;
  const on = sohoAxes(st.X, st.V, t0);
  const mine = (v: Vec3): Vec3 => [dot(v, A[0]), dot(v, A[1]), dot(v, A[2])];
  return { axes: [mine(on[0]), mine(on[1]), mine(on[2])], at: scale(mine(on[0]), (-PART_MPS * (ms - T.separation)) / 1e3), burn };
}
/** Where its antenna has stayed since it stuck, in its own frame: the mean way to the Earth over the years after, as the rolls keep it
 *  (tests/soho.test.ts: the angle to the Earth is widest in the operators' "keyholes") */
export const SOHO_HGA_STUCK: Vec3 = [-0.959, 0.283, -0.007];

/** What state the probe is in at a scene time t [M], at X with its axes A. */
export function sohoCraft(X: Vec3, A: Axes, t: number): SohoCraft {
  const ms = utcOf(t);
  const T = SOHO_T;
  const e = unit(sub(solarState("earth", t).pos, X));
  const toEarth: Vec3 = [dot(e, A[0]), dot(e, A[1]), dot(e, A[2])];
  const lost = ms >= T.lost && ms < T.sunLock;
  const free = ms < T.antenna;
  let antenna: Vec3 = free ? toEarth : SOHO_HGA_STUCK;
  // (it looks out of the back only: folded there on the Centaur, and lost; never through its own body)
  if (ms < T.arrays || lost || antenna[0] > -0.5) antenna = free ? [-1, 0, 0] : SOHO_HGA_STUCK;
  return {
    mode:
      ms < T.separation
        ? "attached"
        : ms < T.hoi
          ? "cruise"
          : lost
            ? ms < T.recover
              ? "lost"
              : "recovery"
            : ms >= T.sunLock && ms < utc("1998-09-25T19:52:00")
              ? "recovery"
              : ms >= T.gyro && ms < T.gyroless
                ? "gyroless"
                : "normal",
    arrays: smooth((ms - T.arrays) / 180e3),
    antenna,
    antennaFree: free,
    flipped: sohoRoll(ms) > Math.PI / 2,
    offEarth: Math.acos(Math.max(-1, Math.min(1, dot(antenna, toEarth)))),
    centaur: centaurOf(A, ms),
  };
}

/** pushed until the Centaur's last cut-off */
export const sohoTrack = new ProbeTracker(sohoOrbit, (t) => utcOf(t) < SOHO_T.meco2 + 1e3);

/** A place to look at it from, `dist` metres off: before its instruments, to a side, a little above — the Sun behind the shoulder. */
export function sohoStart(t: number, dist = 16): { X: Vec3; fwd: Vec3; up: Vec3; vel: Vec3 } | null {
  const st = sohoOrbit(t);
  if (!st) return null;
  const A = sohoAxes(st.X, st.V, t);
  const o = unit([0.55, 0.62, 0.56]);
  const off = add(add(scale(A[0], o[0] * dist), scale(A[1], o[1] * dist)), scale(A[2], o[2] * dist));
  const X = add(st.X, scale(off, 1 / M_METRES));
  const fwd = unit(sub(st.X, X));
  // (its Sun side up: the instruments' tower stands)
  const up = unit(sub(A[0], scale(fwd, dot(A[0], fwd))));
  return { X, fwd, up, vel: st.V };
}

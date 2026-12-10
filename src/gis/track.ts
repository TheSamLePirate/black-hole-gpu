// The GIS's timed tracks (docs/PLAN-DRONE-AAA.md D0, D2): a flight — a drone's from the workshop's package, or any timed GPX or KML
// track — as columns of samples (time, place, velocity, the craft's attitude and its camera's), and its pose at any time between
// them: the place by a cubic Hermite on the samples' velocities in body-fixed metres (WGS84), the attitudes by quaternions joined
// smoothly (squad: no kink at a sample), a gap — a step longer than `gapS` — held at its last pose, never bridged by an invented line.
//
// Conventions (the package's, kerr-drone.json): heights over the WGS84 ellipsoid [m]; velocities east, north, up [m/s]; attitudes
// [°]: yaw the heading (from north, clockwise), pitch up positive, roll right wing down positive; the camera's the same, on the local
// level (a gimbal's angles as the drone writes them: absolute). Axes as the game's craft (game/replay.ts, mounts.ts): x its left,
// y its top, z its nose. Pure: no DOM, no renderer, under `bun test`.

import { type Q, qFromAxes, qMul, qConj, qExp, qLog, qNorm, qSlerp } from "../cine/follow";
import type { V3 } from "../cine/rig";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";

const D = Math.PI / 180;

/** The columns a track keeps, in the package's order (track/<id>.bin: little-endian Float64, a record each sample). */
export const TRACK_FIELDS = ["t", "lat", "lon", "h", "ve", "vn", "vu", "yaw", "pitch", "roll", "camYaw", "camPitch", "camRoll"] as const;
export type TrackField = (typeof TRACK_FIELDS)[number];
export type TrackColumns = Record<TrackField, Float64Array>;

/** How much a track's heights and attitudes are worth (said in its card). */
export interface TrackQuality {
  /** "exact": the workshop's ellipsoidal heights; "sea": over the sea, the geoid added (GPX `ele`, KML absolute: approached);
   *  "ground": over the ground, the ground to add when it is known */
  heights: "exact" | "sea" | "ground";
  /** the attitudes were recorded (false: the drone's made from its way — heading along it, pitch along its slope —, roll 0) */
  attitude: boolean;
  /** the camera's own angles were recorded (false: the camera is the craft's nose) */
  camera: boolean;
}

export interface Track extends TrackColumns {
  id: string;
  name: string;
  /** the UTC time of its t = 0 [ms since 1970] (NaN: unknown) */
  start: number;
  n: number;
  quality: TrackQuality;
  /** a step longer than this is a gap [s] (Infinity: only the file's own breaks) */
  gapS: number;
  /** 1 where the step after a sample is a gap (its length over `gapS`, or a break the file says: a GPX's trkseg) */
  cut: Uint8Array;
  /** the camera's vertical field [°] and picture's width/height, when known */
  vfov?: number;
  aspect?: number;
  source: "kerr-drone" | "kml" | "gpx";
  /** derived once: body-fixed places and velocities [m, m/s], the attitudes and their squad controls (each 4 a sample) */
  X: Float64Array;
  V: Float64Array;
  qD: Float64Array;
  sD: Float64Array;
  qC: Float64Array;
  sC: Float64Array;
}

/** A track's pose at a time. */
export interface TrackPose {
  t: number;
  /** body-fixed (ECEF) place [m] and velocity [m/s] */
  p: V3;
  v: V3;
  lat: number;
  lon: number;
  h: number;
  /** the drone's axes and its camera's (left, up, nose), body-fixed unit vectors */
  ax: [V3, V3, V3];
  cam: [V3, V3, V3];
  /** its attitudes [°] */
  yaw: number;
  pitch: number;
  roll: number;
  camYaw: number;
  camPitch: number;
  camRoll: number;
  /** inside a gap: the pose held at its last sample */
  gap: boolean;
  /** the sample at or before t */
  i: number;
}

export class TrackError extends Error {}

/** the most samples a track keeps (10 Hz × 27 h) */
export const TRACK_MAX_SAMPLES = 1_000_000;

/** The local east, north, up at a place [°] (body-fixed unit vectors). */
export function enuAxes(latDeg: number, lonDeg: number): [V3, V3, V3] {
  const la = latDeg * D,
    lo = lonDeg * D;
  const sl = Math.sin(la),
    cl = Math.cos(la),
    so = Math.sin(lo),
    co = Math.cos(lo);
  return [
    [-so, co, 0],
    [-sl * co, -sl * so, cl],
    [cl * co, cl * so, sl],
  ];
}

/** An attitude [°] → its axes (left, up, nose) on the local east, north, up. */
export function attitudeAxes(yaw: number, pitch: number, roll: number): [V3, V3, V3] {
  const y = yaw * D,
    p = pitch * D,
    r = roll * D;
  const nose: V3 = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
  const right0: V3 = [Math.cos(y), -Math.sin(y), 0];
  const up0: V3 = [
    right0[1] * nose[2] - right0[2] * nose[1],
    right0[2] * nose[0] - right0[0] * nose[2],
    right0[0] * nose[1] - right0[1] * nose[0],
  ];
  const right: V3 = [0, 1, 2].map((k) => right0[k]! * Math.cos(r) - up0[k]! * Math.sin(r)) as V3;
  const up: V3 = [0, 1, 2].map((k) => up0[k]! * Math.cos(r) + right0[k]! * Math.sin(r)) as V3;
  return [[-right[0], -right[1], -right[2]], up, nose];
}

/** Axes (left, up, nose) on the local east, north, up → the attitude [°]. */
export function axesAttitude(ax: readonly [V3, V3, V3]): { yaw: number; pitch: number; roll: number } {
  const [left, up, nose] = ax;
  const p = Math.asin(Math.max(-1, Math.min(1, nose[2])));
  // (the roll from the left wing's and the top's rise — cos p·sin r, cos p·cos r —; looking straight down or up — a gimbal's
  // nadir, common —, none: the heading then all in the yaw)
  const r = Math.cos(p) < 1e-6 ? 0 : Math.atan2(left[2], up[2]);
  // (the level right before the roll — right·cos r + up·sin r —: (cos y, −sin y, 0), whatever the pitch, nadir included)
  const right0x = -left[0] * Math.cos(r) + up[0] * Math.sin(r);
  const right0y = -left[1] * Math.cos(r) + up[1] * Math.sin(r);
  const yaw = (((Math.atan2(-right0y, right0x) / D) % 360) + 360) % 360;
  return { yaw, pitch: p / D, roll: r / D };
}

const onEnu = (E: readonly [V3, V3, V3], v: V3): V3 => [0, 1, 2].map((k) => E[0][k]! * v[0] + E[1][k]! * v[1] + E[2][k]! * v[2]) as V3;

/** A median of a step (the samples' usual spacing). */
function medianStep(t: Float64Array, n: number): number {
  const d: number[] = [];
  for (let i = 1; i < n; i++) d.push(t[i]! - t[i - 1]!);
  d.sort((a, b) => a - b);
  return d.length ? d[d.length >> 1]! : 1;
}

/** The quaternions of an attitude column, each on its sample's level (ENU), signs chosen continuous. */
function quats(yaw: Float64Array, pitch: Float64Array, roll: Float64Array, n: number): Float64Array {
  const q = new Float64Array(4 * n);
  let prev: Q | null = null;
  for (let i = 0; i < n; i++) {
    const [l, u, f] = attitudeAxes(yaw[i]!, pitch[i]!, roll[i]!);
    let a = qFromAxes(l, u, f);
    if (prev && prev[0] * a[0] + prev[1] * a[1] + prev[2] * a[2] + prev[3] * a[3] < 0) a = [-a[0], -a[1], -a[2], -a[3]];
    q.set(a, 4 * i);
    prev = a;
  }
  return q;
}

const qAt = (q: Float64Array, i: number): Q => [q[4 * i]!, q[4 * i + 1]!, q[4 * i + 2]!, q[4 * i + 3]!];

/** Squad's inner controls (Shoemake): s_i = q_i · exp(−(log(q_i⁻¹ q_{i+1}) + log(q_i⁻¹ q_{i−1})) / 4); a gap's ends their own. */
function squadControls(q: Float64Array, n: number, cut: (i: number) => boolean): Float64Array {
  const s = new Float64Array(4 * n);
  for (let i = 0; i < n; i++) {
    const qi = qAt(q, i);
    const hasPrev = i > 0 && !cut(i - 1);
    const hasNext = i < n - 1 && !cut(i);
    if (!hasPrev || !hasNext) {
      s.set(qi, 4 * i);
      continue;
    }
    const inv = qConj(qi);
    const a = qLog(qMul(inv, qAt(q, i + 1)));
    const b = qLog(qMul(inv, qAt(q, i - 1)));
    s.set(qNorm(qMul(qi, qExp([-(a[0] + b[0]) / 4, -(a[1] + b[1]) / 4, -(a[2] + b[2]) / 4]))), 4 * i);
  }
  return s;
}

function squad(q0: Q, q1: Q, s0: Q, s1: Q, u: number): Q {
  return qNorm(qSlerp(qSlerp(q0, q1, u), qSlerp(s0, s1, u), 2 * u * (1 - u)));
}

/** The columns as they are given: some may be missing (velocities, attitudes, the camera) — made here. */
export interface TrackInput {
  id: string;
  name: string;
  start?: number;
  source: Track["source"];
  heights: TrackQuality["heights"];
  vfov?: number;
  aspect?: number;
  /** a step longer than this is a gap [s] (default: max(0.5 s, 3 × the usual step) — right for a regular record, the workshop's;
   *  a simplified or sparse file's steps are irregular by nature: Infinity there, its gaps said by `breaks`) */
  gapS?: number;
  /** the samples (input indices) after which the file says the track breaks (a GPX's trkseg ends) */
  breaks?: readonly number[];
  t: ArrayLike<number>;
  lat: ArrayLike<number>;
  lon: ArrayLike<number>;
  h: ArrayLike<number>;
  ve?: ArrayLike<number>;
  vn?: ArrayLike<number>;
  vu?: ArrayLike<number>;
  yaw?: ArrayLike<number>;
  pitch?: ArrayLike<number>;
  roll?: ArrayLike<number>;
  camYaw?: ArrayLike<number>;
  camPitch?: ArrayLike<number>;
  camRoll?: ArrayLike<number>;
}

/**
 * A track from its columns: checked (finite, places on the Earth, times rising — a repeated time dropped), its missing columns made
 * (velocities by differences; the attitude along its way; the camera the craft's nose), its derived places and attitudes once.
 * Fewer than two samples, or a time going back: refused (TrackError), never half made.
 */
export function makeTrack(o: TrackInput): Track {
  const n0 = o.t.length;
  if (n0 > TRACK_MAX_SAMPLES) throw new TrackError(`${n0} samples (at most ${TRACK_MAX_SAMPLES})`);
  for (const k of ["lat", "lon", "h"] as const)
    if (o[k].length !== n0) throw new TrackError(`column ${k}: ${o[k].length} values for ${n0} times`);
  for (const k of ["ve", "vn", "vu", "yaw", "pitch", "roll", "camYaw", "camPitch", "camRoll"] as const) {
    const c = o[k];
    if (c && c.length !== n0) throw new TrackError(`column ${k}: ${c.length} values for ${n0} times`);
  }
  // (the kept samples: a repeated time dropped — GPX writers repeat a second —, a time going back refused)
  const keep: number[] = [];
  for (let i = 0; i < n0; i++) {
    const t = o.t[i]!,
      la = o.lat[i]!,
      lo = o.lon[i]!,
      h = o.h[i]!;
    if (![t, la, lo, h].every(Number.isFinite)) throw new TrackError(`sample ${i}: not a number`);
    if (Math.abs(la) > 90 || Math.abs(lo) > 180) throw new TrackError(`sample ${i}: ${la}, ${lo} is not on the Earth`);
    if (h < -12_000 || h > 100_000) throw new TrackError(`sample ${i}: height ${h} m`);
    if (keep.length) {
      const tp = o.t[keep[keep.length - 1]!]!;
      if (t < tp) throw new TrackError(`sample ${i}: its time ${t} s goes back (${tp} s before)`);
      if (t === tp) continue;
    }
    keep.push(i);
  }
  const n = keep.length;
  if (n < 2) throw new TrackError(`${n} timed sample${n === 1 ? "" : "s"}: a track needs two`);
  const col = (src: ArrayLike<number> | undefined, f?: (i: number) => number) => {
    const c = new Float64Array(n);
    for (let j = 0; j < n; j++) c[j] = src ? src[keep[j]!]! : f!(j);
    return c;
  };
  const t = col(o.t),
    lat = col(o.lat),
    lon = col(o.lon),
    h = col(o.h);
  const t0 = t[0]!;
  for (let j = 0; j < n; j++) t[j]! -= t0;
  const gapS = o.gapS ?? Math.max(0.5, 3 * medianStep(t, n));
  // (a gap after kept sample j: its step over gapS, or a break the file says after an input sample between this one and the next)
  const breaks = new Set(o.breaks ?? []);
  const cutA = new Uint8Array(n);
  for (let j = 0; j + 1 < n; j++) {
    let b = t[j + 1]! - t[j]! > gapS;
    for (let i = keep[j]!; !b && i < keep[j + 1]!; i++) b = breaks.has(i);
    cutA[j] = b ? 1 : 0;
  }
  const cut = (j: number) => cutA[j] === 1;
  // places
  const X = new Float64Array(3 * n);
  for (let j = 0; j < n; j++) X.set(geodeticToCart(WGS84_A, WGS84_F, lat[j]! * D, lon[j]! * D, h[j]!), 3 * j);
  // velocities: given, else by central differences in body-fixed metres (one-sided at a gap's ends), put on ENU
  const hasV = !!(o.ve && o.vn && o.vu);
  let ve: Float64Array, vn: Float64Array, vu: Float64Array;
  if (hasV) {
    ve = col(o.ve);
    vn = col(o.vn);
    vu = col(o.vu);
    for (const c of [ve, vn, vu])
      for (let j = 0; j < n; j++) if (!Number.isFinite(c[j]!)) throw new TrackError(`sample ${j}: velocity not a number`);
  } else {
    ve = new Float64Array(n);
    vn = new Float64Array(n);
    vu = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 && !cut(j - 1) ? j - 1 : j;
      const b = j < n - 1 && !cut(j) ? j + 1 : j;
      if (a === b) continue;
      // (inside: the derivative of the parabola through the three samples — their steps unequal, a simplified KML's or a GPX's: the
      // plain central difference was 1 m off on an easing climb, 10 Dec 2026 —; at an end, the one-sided difference)
      const d: V3 =
        a < j && j < b
          ? ([0, 1, 2].map((k) => {
              const h1 = t[j]! - t[a]!,
                h2 = t[b]! - t[j]!;
              const s1 = (X[3 * j + k]! - X[3 * a + k]!) / h1,
                s2 = (X[3 * b + k]! - X[3 * j + k]!) / h2;
              return (h2 * s1 + h1 * s2) / (h1 + h2);
            }) as V3)
          : ([0, 1, 2].map((k) => (X[3 * b + k]! - X[3 * a + k]!) / (t[b]! - t[a]!)) as V3);
      const [E, N, U] = enuAxes(lat[j]!, lon[j]!);
      ve[j] = d[0] * E[0] + d[1] * E[1] + d[2] * E[2];
      vn[j] = d[0] * N[0] + d[1] * N[1] + d[2] * N[2];
      vu[j] = d[0] * U[0] + d[1] * U[1] + d[2] * U[2];
    }
  }
  const V = new Float64Array(3 * n);
  for (let j = 0; j < n; j++) V.set(onEnu(enuAxes(lat[j]!, lon[j]!), [ve[j]!, vn[j]!, vu[j]!]), 3 * j);
  // attitude: given, else along the way (the heading held when it hovers: below 0.5 m/s across)
  const hasAtt = !!(o.yaw && o.pitch && o.roll);
  let yaw: Float64Array, pitch: Float64Array, roll: Float64Array;
  if (hasAtt) {
    yaw = col(o.yaw);
    pitch = col(o.pitch);
    roll = col(o.roll);
  } else {
    yaw = new Float64Array(n);
    pitch = new Float64Array(n);
    roll = new Float64Array(n);
    let last = 0;
    for (let j = 0; j < n; j++) {
      const across = Math.hypot(ve[j]!, vn[j]!);
      if (across > 0.5) last = (((Math.atan2(ve[j]!, vn[j]!) / D) % 360) + 360) % 360;
      yaw[j] = last;
      pitch[j] = across > 0.5 ? Math.atan2(vu[j]!, across) / D : 0;
    }
    // (the first samples before it moved: the heading it then took)
    const first = Array.from(yaw).findIndex((_, j) => Math.hypot(ve[j]!, vn[j]!) > 0.5);
    if (first > 0) for (let j = 0; j < first; j++) yaw[j] = yaw[first]!;
  }
  const hasCam = !!(o.camYaw && o.camPitch && o.camRoll);
  const camYaw = hasCam ? col(o.camYaw) : Float64Array.from(yaw);
  const camPitch = hasCam ? col(o.camPitch) : Float64Array.from(pitch);
  const camRoll = hasCam ? col(o.camRoll) : Float64Array.from(roll);
  for (const c of [yaw, pitch, roll, camYaw, camPitch, camRoll])
    for (let j = 0; j < n; j++) if (!Number.isFinite(c[j]!)) throw new TrackError(`sample ${j}: an angle not a number`);
  const qD = quats(yaw, pitch, roll, n);
  const qC = quats(camYaw, camPitch, camRoll, n);
  return {
    id: o.id,
    name: o.name,
    start: (o.start ?? Number.NaN) + (Number.isFinite(o.start ?? Number.NaN) ? t0 * 1000 : 0),
    n,
    quality: { heights: o.heights, attitude: hasAtt, camera: hasCam },
    gapS,
    cut: cutA,
    vfov: o.vfov,
    aspect: o.aspect,
    source: o.source,
    t,
    lat,
    lon,
    h,
    ve,
    vn,
    vu,
    yaw,
    pitch,
    roll,
    camYaw,
    camPitch,
    camRoll,
    X,
    V,
    qD,
    sD: squadControls(qD, n, cut),
    qC,
    sC: squadControls(qC, n, cut),
  };
}

/** The track's length in time [s]. */
export const trackDuration = (T: Track) => T.t[T.n - 1]!;

/** The sample at or before t (binary search; clamped to the track). */
export function sampleBefore(T: Track, t: number): number {
  if (t <= 0) return 0;
  if (t >= T.t[T.n - 1]!) return T.n - 1;
  let lo = 0,
    hi = T.n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (T.t[m]! <= t) lo = m;
    else hi = m;
  }
  return lo;
}

/** The gaps: where a step is longer than `gapS` ([from, to] in the track's seconds). */
export function trackGaps(T: Track): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < T.n; i++) if (T.cut[i]) out.push([T.t[i]!, T.t[i + 1]!]);
  return out;
}

/** The axes a quaternion on a place's level gives, body-fixed. */
function worldAxes(q: Q, E: [V3, V3, V3]): [V3, V3, V3] {
  const [l, u, f] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((e) => {
    const x = q[0],
      y = q[1],
      z = q[2],
      w = q[3];
    // (the rotation of e by q, on the ENU components)
    const v = e as V3;
    const tx = 2 * (y * v[2] - z * v[1]),
      ty = 2 * (z * v[0] - x * v[2]),
      tz = 2 * (x * v[1] - y * v[0]);
    const r: V3 = [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
    return onEnu(E, r);
  }) as [V3, V3, V3];
  return [l, u, f];
}

/**
 * The pose at time t [s from the track's start], clamped to the track: between two samples the place by a cubic Hermite on their
 * velocities, the attitudes by squad; inside a gap, the pose of its last sample held (`gap`). The attitudes [°] read back from
 * the axes on the place's own level.
 */
export function trackPose(T: Track, t: number): TrackPose {
  const tt = Math.max(0, Math.min(trackDuration(T), t));
  const i = sampleBefore(T, tt);
  const j = Math.min(i + 1, T.n - 1);
  const dt = T.t[j]! - T.t[i]!;
  const gap = j > i && T.cut[i] === 1;
  const u = j === i || gap ? 0 : (tt - T.t[i]!) / dt;
  let p: V3, v: V3;
  if (u === 0) {
    p = [T.X[3 * i]!, T.X[3 * i + 1]!, T.X[3 * i + 2]!];
    v = gap ? [0, 0, 0] : [T.V[3 * i]!, T.V[3 * i + 1]!, T.V[3 * i + 2]!];
  } else {
    const u2 = u * u,
      u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1,
      h10 = u3 - 2 * u2 + u,
      h01 = -2 * u3 + 3 * u2,
      h11 = u3 - u2;
    const d00 = 6 * u2 - 6 * u,
      d10 = 3 * u2 - 4 * u + 1,
      d01 = -6 * u2 + 6 * u,
      d11 = 3 * u2 - 2 * u;
    p = [0, 1, 2].map((k) => h00 * T.X[3 * i + k]! + h10 * dt * T.V[3 * i + k]! + h01 * T.X[3 * j + k]! + h11 * dt * T.V[3 * j + k]!) as V3;
    v = [0, 1, 2].map(
      (k) => (d00 * T.X[3 * i + k]! + d10 * dt * T.V[3 * i + k]! + d01 * T.X[3 * j + k]! + d11 * dt * T.V[3 * j + k]!) / dt,
    ) as V3;
  }
  const g = cartToGeodetic(WGS84_A, WGS84_F, p);
  const lat = g.lat / D,
    lon = g.lon / D;
  const E = enuAxes(lat, lon);
  const qd = u === 0 ? qAt(T.qD, i) : squad(qAt(T.qD, i), qAt(T.qD, j), qAt(T.sD, i), qAt(T.sD, j), u);
  const qc = u === 0 ? qAt(T.qC, i) : squad(qAt(T.qC, i), qAt(T.qC, j), qAt(T.sC, i), qAt(T.sC, j), u);
  // (the attitudes read on the sample's own level: the quaternions were made there — a few metres from here, 1e-7 rad apart)
  const dl = attitudeOf(qd),
    cl = attitudeOf(qc);
  return {
    t: tt,
    p,
    v,
    lat,
    lon,
    h: g.h,
    ax: worldAxes(qd, E),
    cam: worldAxes(qc, E),
    yaw: dl.yaw,
    pitch: dl.pitch,
    roll: dl.roll,
    camYaw: cl.yaw,
    camPitch: cl.pitch,
    camRoll: cl.roll,
    gap,
    i,
  };
}

/** A quaternion on the level → its attitude [°]. */
function attitudeOf(q: Q): { yaw: number; pitch: number; roll: number } {
  const I: [V3, V3, V3] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  return axesAttitude(worldAxes(q, I));
}

/** The track's extent: south, west, north, east [°], lowest and highest [m]. */
export function trackBounds(T: Track): { s: number; w: number; n: number; e: number; hMin: number; hMax: number } {
  let s = 90,
    w = 180,
    n = -90,
    e = -180,
    hMin = Number.POSITIVE_INFINITY,
    hMax = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < T.n; i++) {
    s = Math.min(s, T.lat[i]!);
    n = Math.max(n, T.lat[i]!);
    w = Math.min(w, T.lon[i]!);
    e = Math.max(e, T.lon[i]!);
    hMin = Math.min(hMin, T.h[i]!);
    hMax = Math.max(hMax, T.h[i]!);
  }
  return { s, w, n, e, hMin, hMax };
}

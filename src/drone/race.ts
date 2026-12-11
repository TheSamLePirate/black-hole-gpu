// The drone races (PLAN-DRONE-SIM-AAA DS10, Sam's DS-S5): a course of gates on the real Earth, flown in laps against the clock,
// the best lap kept with its ghost. Pure — the controller (controller/dronerace.ts) feeds it the drone's place each frame:
//  - a gate is a frame standing on the WGS84 Earth: its centre at a height over the ground under it, its plane across the heading
//    it is flown through, its width and height. Its frame in body-fixed Earth metres (ECEF): its centre, the way through (its
//    normal), its right and its up — the ellipsoid's own east, north, up at its place, never a sphere's;
//  - passed when the drone's centre crosses its plane forwards inside its frame; the crossing's instant read between two frames
//    where the segment pierces the plane (the time to the hundredth whatever the frame rate); crossed outside, or backwards, it is
//    not passed: the drone turns back for it (the gates are flown in order, as in a race: VelociDrone's and Liftoff's rule);
//  - the clock starts at the start gate (gate 0, the start and finish line), each lap ends there; a course's laps flown, done;
//  - the ghost: the drone's pose recorded through a lap (its place against the start gate's, its axes as a quaternion), played
//    back against the lap's own clock; the best lap's kept;
//  - the local board: the best laps by course, the fastest first.

import type { Text } from "../i18n";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";

export type V3 = [number, number, number];
/** a rotation as a quaternion: x, y, z, w */
export type Quat = [number, number, number, number];

const D = Math.PI / 180;

/** A gate as a course gives it: where (geodetic latitude, longitude [°]), its centre's height over the ground [m], the heading
 *  it is flown through [° true], its width and height [m]. */
export interface RaceGate {
  lat: number;
  lon: number;
  agl: number;
  hdg: number;
  w: number;
  h: number;
}

/** A course: its gates (the first the start and finish line), its laps, the lap's time a gold medal asks [s], where the drone
 *  waits for the start (on the ground behind the start gate, its nose to it). */
export interface RaceCourse {
  id: string;
  title: Text;
  /** the public place it is set in */
  place: Text;
  brief: Text;
  gates: RaceGate[];
  laps: number;
  par: number;
  start: { lat: number; lon: number; hdg: number };
  /** (DS10b) flown once, its first gate to its last — a lesson's slalom —; else its laps back through the first */
  open?: boolean;
}

/** A gate's frame on the Earth: its centre, the way through, its right, its up (ECEF [m], unit axes), its size and its centre's
 *  height over the ground [m]. */
export interface GateFrame {
  c: V3;
  n: V3;
  r: V3;
  u: V3;
  w: number;
  h: number;
  agl: number;
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** The ellipsoid's east, north, up (ECEF unit vectors) at a geodetic place [rad]. */
export function enuAt(lat: number, lon: number): { e: V3; n: V3; u: V3 } {
  const sl = Math.sin(lat),
    cl = Math.cos(lat),
    so = Math.sin(lon),
    co = Math.cos(lon);
  return { e: [-so, co, 0], n: [-sl * co, -sl * so, cl], u: [cl * co, cl * so, sl] };
}

/** A gate's frame, the ground under it at `groundH` [m over the ellipsoid]. */
export function gateFrame(g: RaceGate, groundH: number): GateFrame {
  const lat = g.lat * D,
    lon = g.lon * D;
  const c = geodeticToCart(WGS84_A, WGS84_F, lat, lon, groundH + g.agl) as V3;
  const { e, n, u } = enuAt(lat, lon);
  const h = g.hdg * D;
  const sh = Math.sin(h),
    ch = Math.cos(h);
  return {
    c,
    n: [0, 1, 2].map((k) => e[k]! * sh + n[k]! * ch) as V3,
    r: [0, 1, 2].map((k) => e[k]! * ch - n[k]! * sh) as V3,
    u,
    w: g.w,
    h: g.h,
    agl: g.agl,
  };
}

/** Where a gate's plane is crossed off its frame and still counted as a try at it [m]: beyond, the plane extended — another part
 *  of the course — is not this gate's. */
export const GATE_REACH_M = 12;

export interface Crossing {
  /** where along the segment [0, 1] */
  k: number;
  /** from its centre: right, up [m] */
  across: number;
  up: number;
  inside: boolean;
}

/** The gate's plane crossed forwards between two places (ECEF [m]): where, and inside its frame or not; null not crossed (or
 *  backwards, or far off its frame). */
export function crossGate(G: GateFrame, a: ArrayLike<number>, b: ArrayLike<number>): Crossing | null {
  const da: V3 = [a[0]! - G.c[0], a[1]! - G.c[1], a[2]! - G.c[2]];
  const db: V3 = [b[0]! - G.c[0], b[1]! - G.c[1], b[2]! - G.c[2]];
  const sa = dot(da, G.n),
    sb = dot(db, G.n);
  if (!(sa < 0 && sb >= 0)) return null;
  const k = sa / (sa - sb);
  const p: V3 = [da[0] + (db[0] - da[0]) * k, da[1] + (db[1] - da[1]) * k, da[2] + (db[2] - da[2]) * k];
  const across = dot(p, G.r),
    up = dot(p, G.u);
  if (Math.abs(across) > G.w / 2 + GATE_REACH_M || Math.abs(up) > G.h / 2 + GATE_REACH_M) return null;
  return { k, across, up, inside: Math.abs(across) <= G.w / 2 && Math.abs(up) <= G.h / 2 };
}

export type RaceEvent =
  /** the start gate passed: the clock runs */
  | { kind: "start"; t: number }
  /** a gate passed: its index, the lap's time there [s] */
  | { kind: "gate"; gate: number; t: number; split: number }
  /** the next gate's plane crossed outside its frame: by how much and where (right, up from its centre [m]) — still to pass */
  | { kind: "miss"; gate: number; t: number; across: number; up: number }
  /** a lap flown: its number (1…), its time [s], the best of this race so far */
  | { kind: "lap"; lap: number; t: number; time: number; best: boolean }
  /** the laps flown: the race's time [s] and each lap's */
  | { kind: "finish"; t: number; total: number; laps: number[] };

/** The race's judge: the gates in order, the clock, the laps. Stateful; fed the drone's place between two instants. */
export class RaceJudge {
  status: "wait" | "run" | "done" = "wait";
  /** the gate to pass next (0: the start and finish line) */
  next = 0;
  /** when the race and the lap began [s, the caller's clock] */
  startT = 0;
  lapT = 0;
  laps: number[] = [];
  /** the gates' times in the lap flown now [s from its start] */
  splits: number[] = [];

  constructor(
    readonly gates: readonly GateFrame[],
    readonly lapCount: number,
    /** its gates flown once, the last its line (one lap) */
    readonly open = false,
  ) {}

  /** The drone from `a` at `t0` to `b` at `t1` (ECEF [m], [s]): what happened, in order (at most one gate a step). */
  step(t0: number, a: ArrayLike<number>, t1: number, b: ArrayLike<number>): RaceEvent[] {
    if (this.status === "done" || !this.gates.length) return [];
    const x = crossGate(this.gates[this.next]!, a, b);
    if (!x) return [];
    const t = t0 + (t1 - t0) * x.k;
    if (!x.inside) return [{ kind: "miss", gate: this.next, t, across: x.across, up: x.up }];
    const N = this.gates.length;
    if (this.status === "wait") {
      this.status = "run";
      this.startT = this.lapT = t;
      this.next = 1 % N;
      return [{ kind: "start", t }];
    }
    // (open: its last gate the line)
    if (this.next !== 0 && !(this.open && this.next === N - 1)) {
      const split = t - this.lapT;
      this.splits.push(split);
      const ev: RaceEvent = { kind: "gate", gate: this.next, t, split };
      this.next = (this.next + 1) % N;
      return [ev];
    }
    const time = t - this.lapT;
    const best = this.laps.every((l) => time < l);
    this.laps.push(time);
    const out: RaceEvent[] = [{ kind: "lap", lap: this.laps.length, t, time, best }];
    if (this.laps.length >= this.lapCount) {
      this.status = "done";
      out.push({ kind: "finish", t, total: t - this.startT, laps: [...this.laps] });
    } else {
      this.lapT = t;
      this.next = 1 % N;
      this.splits = [];
    }
    return out;
  }

  /** The lap's clock at `t` [s] (0 before the start; the last lap's time once done). */
  lapClock(t: number): number {
    if (this.status === "wait") return 0;
    if (this.status === "done") return this.laps[this.laps.length - 1] ?? 0;
    return Math.max(0, t - this.lapT);
  }

  /** The best lap flown [s], or null. */
  bestLap(): number | null {
    return this.laps.length ? Math.min(...this.laps) : null;
  }
}

/** A race's time as the timing shows it: seconds to the hundredth, minutes past a minute (« 1:02.34 »). */
export function raceTime(s: number): string {
  if (!Number.isFinite(s)) return "--.--";
  const c = Math.round(Math.max(s, 0) * 100);
  const m = Math.floor(c / 6000);
  const rest = (c - m * 6000) / 100;
  return m > 0 ? `${m}:${rest.toFixed(2).padStart(5, "0")}` : rest.toFixed(2);
}

/** A gap's sign as shown to the hundredth: "−" faster, "+" slower or level (a gap that rounds to 0.00 is level). */
export function gapSign(delta: number): string {
  return Math.round(delta * 100) < 0 ? "−" : "+";
}

// ------------------------------------------------------------------------------------ the ghost

/** A lap's ghost: its course, its lap's time [s], its origin (the start gate's centre, ECEF [m]) and its samples — each its time from
 *  the lap's start [s], its place from the origin [m], its axes as a quaternion (body FLU → ECEF): eight numbers. */
export interface GhostTape {
  course: string;
  lap: number;
  origin: V3;
  samples: Float32Array;
}

/** A ghost's sampling period [s]: 30 a second — at 30 m/s in a 5 m turn its place between two samples is off by 3 cm at most. */
export const GHOST_DT = 1 / 30;
/** a sample's numbers */
const GS = 8;

/** The ghost's recorder through a lap: a sample each GHOST_DT at most. */
export class GhostRecorder {
  private buf: number[] = [];
  private lastT = -Infinity;

  constructor(
    readonly course: string,
    readonly origin: V3,
  ) {}

  /** The drone at `t` [s from the lap's start], at `p` (ECEF [m]), its axes `q`. */
  add(t: number, p: ArrayLike<number>, q: Quat): void {
    if (t - this.lastT < GHOST_DT - 1e-9) return;
    this.lastT = t;
    this.buf.push(t, p[0]! - this.origin[0], p[1]! - this.origin[1], p[2]! - this.origin[2], q[0], q[1], q[2], q[3]);
  }

  /** The lap's tape — its time `lap` [s] —, its last sample at the line's crossing (`t`, `p`, `q`). */
  finish(lap: number, t: number, p: ArrayLike<number>, q: Quat): GhostTape {
    this.lastT = -Infinity;
    this.add(t, p, q);
    return { course: this.course, lap, origin: this.origin, samples: Float32Array.from(this.buf) };
  }

  get count(): number {
    return this.buf.length / GS;
  }
}

/** The ghost's pose at `t` [s from its lap's start]: its place (ECEF [m]) and axes, between its two samples (the place linear,
 *  the axes a normalised blend on the short way); held at its ends. */
export function ghostAt(tape: GhostTape, t: number): { p: V3; q: Quat } | null {
  const S = tape.samples;
  const n = S.length / GS;
  if (n < 1) return null;
  // (before its first sample or past its last: the search ends on its first or last pair, the blend held at its end)
  let lo = 0,
    hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m * GS]! <= t) lo = m;
    else hi = m;
  }
  const i = lo * GS,
    j = hi * GS;
  const span = S[j]! - S[i]!;
  const k = span > 0 ? Math.min(1, Math.max(0, (t - S[i]!) / span)) : 0;
  const O = tape.origin;
  const p: V3 = [0, 1, 2].map((c) => O[c]! + S[i + 1 + c]! + (S[j + 1 + c]! - S[i + 1 + c]!) * k) as V3;
  const qa = [S[i + 4]!, S[i + 5]!, S[i + 6]!, S[i + 7]!];
  let qb = [S[j + 4]!, S[j + 5]!, S[j + 6]!, S[j + 7]!];
  if (qa[0]! * qb[0]! + qa[1]! * qb[1]! + qa[2]! * qb[2]! + qa[3]! * qb[3]! < 0) qb = qb.map((x) => -x);
  const q = qa.map((x, c) => x + (qb[c]! - x) * k);
  const l = Math.hypot(...q) || 1;
  return { p, q: q.map((x) => x / l) as Quat };
}

/** A tape as text (to keep: its samples' bytes in base64). */
export function encodeTape(tape: GhostTape): string {
  const b = new Uint8Array(tape.samples.buffer, tape.samples.byteOffset, tape.samples.byteLength);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return JSON.stringify({ v: 1, course: tape.course, lap: tape.lap, origin: tape.origin, s: btoa(s) });
}

/** A tape read back from its text; null if it is not one. */
export function decodeTape(text: string): GhostTape | null {
  try {
    const o = JSON.parse(text) as { v?: number; course?: string; lap?: number; origin?: number[]; s?: string };
    if (o.v !== 1 || typeof o.course !== "string" || !(Number(o.lap) > 0) || o.origin?.length !== 3 || typeof o.s !== "string") return null;
    const bin = atob(o.s);
    if (bin.length % (4 * GS)) return null;
    const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return { course: o.course, lap: Number(o.lap), origin: o.origin as V3, samples: new Float32Array(b.buffer) };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------------------------ the board

/** A lap kept on the local board: its time [s], when, the drone that flew it (its preset). */
export interface RaceRecord {
  lap: number;
  at: string;
  craft: string;
}

/** How many laps the board keeps by course. */
export const BOARD_SIZE = 10;

/** A lap entered on the board: the board kept sorted (the fastest first), its size bounded; its rank (1…) or 0 off the board. */
export function boardEnter(board: readonly RaceRecord[], r: RaceRecord): { board: RaceRecord[]; rank: number } {
  const all = [...board, r].sort((x, y) => x.lap - y.lap);
  const kept = all.slice(0, BOARD_SIZE);
  const rank = kept.indexOf(r) + 1;
  return { board: kept, rank };
}

/** A body → ECEF rotation's quaternion from its axes (forward, left, up — FLU — in ECEF). */
export function quatOfAxes(f: ArrayLike<number>, l: ArrayLike<number>, u: ArrayLike<number>): Quat {
  // (the matrix's columns the body's x, y, z: forward, left, up)
  const m00 = f[0]!,
    m10 = f[1]!,
    m20 = f[2]!,
    m01 = l[0]!,
    m11 = l[1]!,
    m21 = l[2]!,
    m02 = u[0]!,
    m12 = u[1]!,
    m22 = u[2]!;
  const tr = m00 + m11 + m22;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    w = s / 4;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = s / 4;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = s / 4;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = s / 4;
  }
  return [x, y, z, w];
}

/** A quaternion's axes (forward, left, up in ECEF): the columns of its rotation. */
export function axesOfQuat(q: ArrayLike<number>): [V3, V3, V3] {
  const [x, y, z, w] = [q[0]!, q[1]!, q[2]!, q[3]!];
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  ];
}

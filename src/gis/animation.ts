// The GIS viewer's animated 3D objects (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, animations): a glTF's animations (glTF 2.0 §3.11) — each
// clip's channels moving a node's translation, rotation or scale, sampled STEP, LINEAR (rotations by the shortest spherical arc) or
// CUBICSPLINE (Hermite, its tangents scaled by the keyframes' spacing, a rotation normalised) — evaluated at a time into each pose
// group's map: a group the nearest node at or above a mesh's node that a channel moves, its map the node's global matrix now times
// its global matrix at rest inverted (the vertices are read at rest: gltf.ts). Then that map turned to the craft pass's frame (the
// model's axes to east, north, up, its KML pose, the instance's x west, y up, z north): `instanceMaps`. Morph target weights and
// skins are not moved (said by the reader). Pure.

import { IDENTITY, type ModelPose, mul, posePoint, trs } from "./mesh";

type M4 = number[];

/** a channel: its node, what it moves (0 translation, 1 rotation, 2 scale), how it is sampled (0 STEP, 1 LINEAR, 2 CUBICSPLINE), its
 *  keyframes' times [s] and values (3 or 4 a keyframe; × 3 for CUBICSPLINE: in-tangent, value, out-tangent) */
export interface GisChannel {
  node: number;
  path: 0 | 1 | 2;
  interp: 0 | 1 | 2;
  times: Float32Array;
  values: Float32Array;
}
export interface GisClip {
  name: string;
  /** its last keyframe's time [s] (from 0) */
  duration: number;
  channels: GisChannel[];
}
/** a model's animations: its nodes (parents first: a parent's index below its children's), each with its parent (−1 a root) and its
 *  rest local transform (t, r, s; or a matrix — never moved), the pose groups (group k + 1 the node `groups[k]`), the clips */
export interface GisAnimation {
  nodes: { parent: number; t: number[]; r: number[]; s: number[]; m?: number[] }[];
  groups: number[];
  clips: GisClip[];
}

/** a node's local transform's parts while it is evaluated */
interface Trs {
  t: number[];
  r: number[];
  s: number[];
}

/** the keyframe interval holding `t`: its first keyframe and the fraction across it (clamped at both ends) */
function interval(times: Float32Array, t: number): { k: number; u: number; dt: number } {
  const n = times.length;
  if (n < 2 || t <= times[0]!) return { k: 0, u: 0, dt: 0 };
  if (t >= times[n - 1]!) return { k: n - 1, u: 0, dt: 0 };
  let lo = 0,
    hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) lo = mid;
    else hi = mid;
  }
  const dt = times[lo + 1]! - times[lo]!;
  return { k: lo, u: dt > 0 ? (t - times[lo]!) / dt : 0, dt };
}

/** A channel's value at time `t` [s] (3 numbers, or a unit quaternion x, y, z, w). */
export function sampleChannel(ch: GisChannel, t: number): number[] {
  const w = ch.path === 1 ? 4 : 3;
  const cubic = ch.interp === 2;
  // (a keyframe's value: CUBICSPLINE's in its middle third)
  const at = (k: number) => {
    const o = cubic ? (3 * k + 1) * w : k * w;
    return Array.from(ch.values.subarray(o, o + w));
  };
  const { k, u, dt } = interval(ch.times, t);
  if (u === 0 || ch.interp === 0) return ch.path === 1 ? normQ(at(k)) : at(k);
  const a = at(k),
    b = at(k + 1);
  if (cubic) {
    // glTF 2.0 Appendix C: p(u) = (2u³ − 3u² + 1) v_k + (u³ − 2u² + u) Δt b_k + (−2u³ + 3u²) v_k+1 + (u³ − u²) Δt a_k+1, with b_k
    // the k-th out-tangent, a_k+1 the next in-tangent
    const out = ch.values.subarray((3 * k + 2) * w, (3 * k + 3) * w),
      inn = ch.values.subarray(3 * (k + 1) * w, (3 * (k + 1) + 1) * w);
    const u2 = u * u,
      u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1,
      h10 = u3 - 2 * u2 + u,
      h01 = -2 * u3 + 3 * u2,
      h11 = u3 - u2;
    const p = a.map((_, j) => h00 * a[j]! + h10 * dt * out[j]! + h01 * b[j]! + h11 * dt * inn[j]!);
    return ch.path === 1 ? normQ(p) : p;
  }
  if (ch.path === 1) return slerp(a, b, u);
  return a.map((x, j) => x + (b[j]! - x) * u);
}

function normQ(q: number[]): number[] {
  const l = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) || 1;
  return q.map((x) => x / l);
}

/** the shortest spherical arc from a to b (unit quaternions), at u */
export function slerp(a: number[], b: number[], u: number): number[] {
  let d = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!;
  let bb = b;
  if (d < 0) {
    d = -d;
    bb = b.map((x) => -x);
  }
  if (d > 0.9995) return normQ(a.map((x, j) => x + (bb[j]! - x) * u));
  const th = Math.acos(Math.min(1, d)),
    s = Math.sin(th);
  const ka = Math.sin((1 - u) * th) / s,
    kb = Math.sin(u * th) / s;
  return a.map((x, j) => ka * x + kb * bb[j]!);
}

/** a clip's time at a play time [s]: looped, played once (held at its end), or back and forth */
export function clipTime(duration: number, t: number, mode: "loop" | "once" | "pingpong"): number {
  if (duration <= 0) return 0;
  if (mode === "once") return Math.min(Math.max(t, 0), duration);
  if (mode === "pingpong") {
    const p = ((t % (2 * duration)) + 2 * duration) % (2 * duration);
    return p <= duration ? p : 2 * duration - p;
  }
  return ((t % duration) + duration) % duration;
}

/** the 4 × 4 inverse of an affine column-major matrix */
export function invAffine(m: M4): M4 {
  const a = m[0]!,
    b = m[4]!,
    c = m[8]!,
    d = m[1]!,
    e = m[5]!,
    f = m[9]!,
    g = m[2]!,
    h = m[6]!,
    i = m[10]!;
  const A = e * i - f * h,
    B = -(d * i - f * g),
    C = d * h - e * g;
  const det = a * A + b * B + c * C || 1e-30;
  // (rows of the 3 × 3 inverse)
  const r = [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
  const t = [m[12]!, m[13]!, m[14]!];
  const o: M4 = new Array(16).fill(0);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) o[col * 4 + row] = r[row]![col]!;
    o[12 + row] = -(r[row]![0]! * t[0]! + r[row]![1]! * t[1]! + r[row]![2]! * t[2]!);
  }
  o[15] = 1;
  return o;
}

/** The nodes' global matrices with some locals replaced (`moved`: node → its parts). */
function globals(A: GisAnimation, moved: Map<number, Trs>): M4[] {
  const G: M4[] = [];
  for (let i = 0; i < A.nodes.length; i++) {
    const n = A.nodes[i]!;
    const mv = moved.get(i);
    const local = n.m && !mv ? n.m : trs(mv?.t ?? n.t, mv?.r ?? n.r, mv?.s ?? n.s);
    G.push(n.parent < 0 ? local : mul(G[n.parent]!, local));
  }
  return G;
}

/** what is played: the clips (their indices) and each one's own time [s] */
export type ClipTimes = { clip: number; t: number }[];

/** The rest globals' inverses of the pose groups (made once a model). */
export function restInverses(A: GisAnimation): M4[] {
  const G = globals(A, new Map());
  return A.groups.map((n) => invAffine(G[n]!));
}

/**
 * Each pose group's map at these clips' times (in the glTF's own axes): its node's global now times its global at rest inverted —
 * identity where nothing plays. Clips played together: each its own channels (a later clip's channel on the same node and path wins).
 */
export function groupMaps(A: GisAnimation, play: ClipTimes, restInv: M4[]): M4[] {
  const moved = new Map<number, Trs>();
  for (const { clip, t } of play) {
    const c = A.clips[clip];
    if (!c) continue;
    for (const ch of c.channels) {
      const n = A.nodes[ch.node];
      if (!n || n.m) continue;
      let m = moved.get(ch.node);
      if (!m) moved.set(ch.node, (m = { t: n.t, r: n.r, s: n.s }));
      const v = sampleChannel(ch, t);
      if (ch.path === 0) m.t = v;
      else if (ch.path === 1) m.r = v;
      else m.s = v;
    }
  }
  if (!moved.size) return A.groups.map(() => IDENTITY.slice());
  const G = globals(A, moved);
  return A.groups.map((n, k) => mul(G[n]!, restInv[k]!));
}

/**
 * The maps in the craft pass's frame, 12 numbers each (row-major 3 × 4 — ship.ts writeParts): `axes` the model's linear map from the
 * glTF's axes to the instance's (column-major 3 × 3: glTF → east, north, up — gltf.ts —, the KML pose, then x = −east, y = up,
 * z = north), so a map D becomes axes · D · axes⁻¹.
 */
export function instanceMaps(maps: M4[], axes: number[]): Float32Array {
  const P: M4 = [axes[0]!, axes[1]!, axes[2]!, 0, axes[3]!, axes[4]!, axes[5]!, 0, axes[6]!, axes[7]!, axes[8]!, 0, 0, 0, 0, 1];
  const Pi = invAffine(P);
  const out = new Float32Array(12 * maps.length);
  maps.forEach((D, k) => {
    const M = mul(mul(P, D), Pi);
    for (let row = 0; row < 3; row++) {
      out[12 * k + row * 4] = M[row]!;
      out[12 * k + row * 4 + 1] = M[4 + row]!;
      out[12 * k + row * 4 + 2] = M[8 + row]!;
      out[12 * k + row * 4 + 3] = M[12 + row]!;
    }
  });
  return out;
}

/**
 * A model's linear map from its glTF axes to the craft pass's instance frame (column-major 3 × 3 — `instanceMaps`' `axes`): glTF's
 * x, y, z to east = −x, north = z, up = y (gltf.ts), the KML pose (mesh.ts posePoint), then x = −east, y = up, z = north
 * (model-mesh.ts shipVertsCore).
 */
export function poseAxes(pose: ModelPose): number[] {
  const out: number[] = [];
  for (const e of [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ]) {
    const p = posePoint(e, pose);
    out.push(-p[0], p[2], p[1]);
  }
  return out;
}

/** the moments a clip is sampled at to bound where its parts go (its keyframes' spacing finer between) */
const REACH_SAMPLES = 48;

/**
 * Where a model's moving parts go (the instance frame [m]): each pose group's box at rest (`boxes`, the instance frame) carried by its
 * map at REACH_SAMPLES moments of each clip alone and of all of them together, the boxes' corners' hull — the pass's bounds (its
 * culling, its shadow's sphere) holding the parts wherever they play. Null when nothing moves.
 */
export function animReach(
  A: GisAnimation,
  restInv: M4[],
  axes: number[],
  boxes: ({ lo: number[]; hi: number[] } | null)[],
): { lo: [number, number, number]; hi: [number, number, number] } | null {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity],
    hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const longest = A.clips.reduce((m, c) => Math.max(m, c.duration), 0);
  const plays: ClipTimes[] = [];
  for (let s = 0; s <= REACH_SAMPLES; s++) {
    A.clips.forEach((c, clip) => plays.push([{ clip, t: (c.duration * s) / REACH_SAMPLES }]));
    plays.push(A.clips.map((c, clip) => ({ clip, t: Math.min(c.duration, (longest * s) / REACH_SAMPLES) })));
  }
  for (const play of plays) {
    const m = instanceMaps(groupMaps(A, play, restInv), axes);
    boxes.forEach((b, k) => {
      if (!b) return;
      for (let c = 0; c < 8; c++) {
        const q = [c & 1 ? b.hi[0]! : b.lo[0]!, c & 2 ? b.hi[1]! : b.lo[1]!, c & 4 ? b.hi[2]! : b.lo[2]!];
        for (let r = 0; r < 3; r++) {
          const o = 12 * k + 4 * r;
          const v = m[o]! * q[0]! + m[o + 1]! * q[1]! + m[o + 2]! * q[2]! + m[o + 3]!;
          lo[r] = Math.min(lo[r]!, v);
          hi[r] = Math.max(hi[r]!, v);
        }
      }
    });
  }
  return Number.isFinite(lo[0]) ? { lo, hi } : null;
}

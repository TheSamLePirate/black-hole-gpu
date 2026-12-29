// A race gate on the Earth (PLAN-DRONE-SIM-AAA DS10): its model — a padded square frame (MultiGP's air gate) on two legs to the
// ground, flat colours of no brand: the start and finish line chequered, the gate to pass next lit green, the others orange — and its
// solids for the drone (drone/colliders.ts: its two posts, its top and bottom bars; the drone that strikes it bounces off as off wood,
// its props chipped as by any strike). Its vertices in the craft pass's common layout (drone/mesh-kit.ts) on the gate's own axes: x its
// left, y its up, z the way through [m], its origin the frame's centre. The ghost: the flown drone's model, dithered. Pure.

import type { Airframe } from "./airframe";
import type { Anchor } from "./flight";
import { type Collider, cylinder, prism } from "./colliders";
import { droneMesh } from "./model";
import { col, MeshKit, type MeshOut, type V3 } from "./mesh-kit";
import type { GateFrame } from "./race";

/** the frame's padding: its bars' thickness and depth [m] */
export const GATE_BAR = 0.12;
const LEG = 0.05;

const ORANGE = col(236, 112, 24);
/** the gate to pass next: on the ground and on the tactical map alike (it was yellow there until 29 Dec 2026) */
export const NEXT_GATE_RGB = [60, 220, 90] as const;
const GREEN = col(...NEXT_GATE_RGB);
const WHITE = col(235, 235, 230);
const BLACK = col(22, 22, 24);
const LEG_GREY = col(70, 72, 76);

export type GateLook = "start" | "next" | "gate";

/** A gate's model: its opening (w × h [m]), its centre's height over the ground [m] (its legs that long), its look. */
export function gateMesh(w: number, h: number, agl: number, look: GateLook): MeshOut {
  const K = new MeshKit();
  const t = GATE_BAR;
  const half = (x: number, y: number, z: number): [V3, V3, V3] => [
    [x, 0, 0],
    [0, y, 0],
    [0, 0, z],
  ];
  // (the bars in segments: the start's chequered, the others plain)
  const seg = (i: number) => (look === "start" ? (i % 2 ? BLACK : WHITE) : look === "next" ? GREEN : ORANGE);
  const n = 6;
  const span = w + 2 * t;
  for (const sy of [1, -1])
    for (let i = 0; i < n; i++) {
      const x0 = -span / 2 + (span * i) / n;
      const [a, b, c] = half(span / n / 2, t / 2, t / 2);
      K.box([x0 + span / n / 2, sy * (h / 2 + t / 2), 0], a, b, c, seg(i));
    }
  const m = 4;
  for (const sx of [1, -1])
    for (let i = 0; i < m; i++) {
      const y0 = -h / 2 + (h * i) / m;
      const [a, b, c] = half(t / 2, h / m / 2, t / 2);
      K.box([sx * (w / 2 + t / 2), y0 + h / m / 2, 0], a, b, c, seg(i + 1));
    }
  // (the legs from the frame's foot to the ground, and their feet)
  const foot = -(h / 2 + t);
  const ground = -agl;
  const legH = foot - ground;
  if (legH > 0.01)
    for (const sx of [1, -1]) {
      K.cylinder([sx * (w / 2 + t / 2), ground, 0], [0, 1, 0], LEG, legH, 8, LEG_GREY);
      K.box([sx * (w / 2 + t / 2), ground + 0.02, 0], [0.06, 0, 0], [0, 0.02, 0], [0, 0, 0.3], LEG_GREY);
    }
  return K.done();
}

/** (DS10b) A landing pad's model: a flat square 2r a side, its border orange, a white cross at its centre — y up, its origin on the
 *  ground at its centre. */
export function padMesh(r: number): MeshOut {
  const K = new MeshKit();
  const th = 0.02,
    b = 0.12;
  K.box([0, th / 2, 0], [r, 0, 0], [0, th / 2, 0], [0, 0, r], LEG_GREY);
  for (const s of [1, -1]) {
    K.box([s * (r - b / 2), th + 0.005, 0], [b / 2, 0, 0], [0, 0.005, 0], [0, 0, r], ORANGE);
    K.box([0, th + 0.005, s * (r - b / 2)], [r, 0, 0], [0, 0.005, 0], [0, 0, b / 2], ORANGE);
  }
  K.box([0, th + 0.006, 0], [0.6 * r, 0, 0], [0, 0.005, 0], [0, 0, 0.08], WHITE);
  K.box([0, th + 0.006, 0], [0.08, 0, 0], [0, 0.005, 0], [0, 0, 0.6 * r], WHITE);
  return K.done();
}

/** The ghost's model: the flown drone's own, every pixel dithered (ship.wgsl gisKeep: word 4 + coverage — 45 % kept). */
export function ghostMesh(af: Airframe): MeshOut {
  const m = droneMesh(af);
  const v = new Float32Array(m.verts);
  for (let i = 0; i < v.length; i += 10) v[i + 7] = GHOST_WORD;
  return { verts: v, idx: m.idx, tris: m.tris };
}
/** the ghost's alpha word: 45 % of its pixels kept */
export const GHOST_WORD = 4.45;

/** The gates' solids in a flight's local frame (east, north, up at its anchor [m]): each gate's two posts from the ground to its top
 *  as cylinders, its top and bottom bars as thin prisms. */
export function gateColliders(frames: readonly GateFrame[], anchor: Anchor): Collider[] {
  const out: Collider[] = [];
  const t = GATE_BAR;
  const local = (p: ArrayLike<number>): V3 => {
    const d = [p[0]! - anchor.origin[0], p[1]! - anchor.origin[1], p[2]! - anchor.origin[2]];
    const dd = (a: ArrayLike<number>) => a[0]! * d[0]! + a[1]! * d[1]! + a[2]! * d[2]!;
    return [dd(anchor.e), dd(anchor.n), dd(anchor.u)];
  };
  for (const G of frames) {
    const at = (x: number, y: number, z: number) => local([0, 1, 2].map((k) => G.c[k]! + G.r[k]! * x + G.u[k]! * y + G.n[k]! * z));
    const top = G.h / 2 + t;
    // (the ground under it, in the local frame: its centre's height less its height over the ground)
    const c = at(0, 0, 0);
    const zGround = c[2] - G.agl;
    for (const sx of [1, -1]) {
      const p = at(sx * (G.w / 2 + t / 2), 0, 0);
      out.push(cylinder(p[0], p[1], t / 2, zGround, c[2] + top, "wood"));
    }
    for (const sy of [1, -1]) {
      const z0 = c[2] + sy * (G.h / 2 + t / 2) - t / 2;
      const q = [at(-(G.w / 2 + t), 0, -t / 2), at(G.w / 2 + t, 0, -t / 2), at(G.w / 2 + t, 0, t / 2), at(-(G.w / 2 + t), 0, t / 2)];
      const seg: number[] = [];
      for (let k = 0; k < 4; k++) seg.push(q[k]![0], q[k]![1], q[(k + 1) % 4]![0], q[(k + 1) % 4]![1]);
      out.push(prism(seg, z0, z0 + t, "wood"));
    }
  }
  return out;
}

// Where each of SOHO's parts stands (soho/parts.ts), from the probe's state and from what the visit shows: its arrays folding about
// their three hinges, its antenna turning on its pivot, the exploded view, the part shown among the others. Pure.

import type { Vec3 } from "../physics";
import { cross, dot, len, unit } from "../math/vec3";
import { LAUNCHER_PARTS, LAUNCHER_SLOTS, type LauncherPart } from "./launcher";
import { ARRAY, HGA, partIndex, SOHO_LAYOUT, SOHO_PARTS, type SohoPart } from "./parts";

/** What the visit asks of the model */
export interface SohoLook {
  /** the exploded view: 0 whole, 1 apart */
  explode: number;
  /** the parts shown among the others (none: all alike) */
  shown: readonly SohoPart[];
  /** how strongly they are shown [0…1], how much of their light the others keep [0…1] */
  glow: number;
  others: number;
  /** a soft light from the camera, a share of the Sun's (0: none — said on screen when there is one) */
  fill: number;
}
export const SOHO_LOOK: SohoLook = { explode: 0, shown: [], glow: 0, others: 1, fill: 0 };

/** Floats per part: three rows of its placement (model → placed), its look */
export const PART_FLOATS = 16;
export const PARTS_FLOATS = PART_FLOATS * (SOHO_PARTS.length + LAUNCHER_SLOTS);

type M = [Vec3, Vec3, Vec3, Vec3]; // the rotation's columns, the translation
const ID: M = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [0, 0, 0],
];
const at = (m: M, v: Vec3): Vec3 => [0, 1, 2].map((k) => m[0][k]! * v[0] + m[1][k]! * v[1] + m[2][k]! * v[2] + m[3][k]!) as Vec3;
const turn = (m: M, v: Vec3): Vec3 => [0, 1, 2].map((k) => m[0][k]! * v[0] + m[1][k]! * v[1] + m[2][k]! * v[2]) as Vec3;
const mul = (a: M, b: M): M => [turn(a, b[0]), turn(a, b[1]), turn(a, b[2]), at(a, b[3])];
/** A turn by `a` about z through (x, y) */
function hinge(x: number, y: number, a: number): M {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    [c, s, 0],
    [-s, c, 0],
    [0, 0, 1],
    [x - c * x + s * y, y - s * x - c * y, 0],
  ];
}
/** The turn taking −x to `d` (unit), about the antenna's pivot */
function aim(d: Vec3): M {
  const from: Vec3 = [-1, 0, 0];
  const axis = cross(from, d);
  const sn = len(axis);
  const c = dot(from, d);
  if (sn < 1e-6) return ID;
  const u = unit(axis);
  const col = (v: Vec3): Vec3 => {
    const w = cross(u, v);
    const k = dot(u, v) * (1 - c);
    return [0, 1, 2].map((i) => v[i]! * c + w[i]! * sn + u[i]! * k) as Vec3;
  };
  const r: M = [col([1, 0, 0]), col([0, 1, 0]), col([0, 0, 1]), [0, 0, 0]];
  const p = turn(r, HGA.pivot);
  r[3] = [HGA.pivot[0] - p[0], HGA.pivot[1] - p[1], HGA.pivot[2] - p[2]];
  return r;
}

/** What the model is told of the probe (system/soho.ts sohoCraft) */
export interface CraftPose {
  arrays: number;
  antenna: Vec3;
  /** the Centaur, while it is there: its axes in the probe's frame, its origin's place [m] */
  centaur?: { axes: [Vec3, Vec3, Vec3]; at: Vec3 } | null;
}
/** Folded, its panels lie on each other, this much apart at their hinges [m] */
const FOLD = 0.03;
/** Each part's placement in the probe's frame. */
export function partPlacements(craft: CraftPose, explode: number): M[] {
  const out: M[] = SOHO_PARTS.map(() => ID);
  if (craft.centaur) out[partIndex("centaur")] = [...craft.centaur.axes, craft.centaur.at];
  const f = 1 - craft.arrays;
  for (const s of [1, -1] as const) {
    const [y, i, o] = (s > 0 ? ["yokeP", "innerP", "outerP"] : ["yokeM", "innerM", "outerM"]) as SohoPart[];
    const q = (Math.PI / 2) * f * s;
    const yoke = f > 0 ? hinge(ARRAY.x, s * ARRAY.yoke, -q) : ID;
    const inner = f > 0 ? mul(yoke, hinge(ARRAY.x - FOLD * f, s * ARRAY.inner, 2 * q)) : ID;
    out[partIndex(y!)] = yoke;
    out[partIndex(i!)] = inner;
    out[partIndex(o!)] = f > 0 ? mul(inner, hinge(ARRAY.x + FOLD * f, s * ARRAY.outer, -2 * q)) : ID;
  }
  out[partIndex("hga")] = aim(craft.antenna);
  if (explode > 0)
    SOHO_PARTS.forEach((p, k) => {
      const d = SOHO_LAYOUT[p].out;
      const m = out[k]!;
      out[k] = [m[0], m[1], m[2], [m[3][0] + d[0] * explode, m[3][1] + d[1] * explode, m[3][2] + d[2] * explode]];
    });
  return out;
}

/** The parts' block of the shader's uniform (soho.wgsl `parts`), written at `o` of `u`. */
export function writeParts(u: Float32Array, o: number, craft: CraftPose, look: SohoLook) {
  const P = partPlacements(craft, look.explode);
  const some = look.shown.length > 0;
  P.forEach((m, k) => {
    const b = o + PART_FLOATS * k;
    for (let r = 0; r < 3; r++) u.set([m[0][r]!, m[1][r]!, m[2][r]!, m[3][r]!], b + 4 * r);
    const on = some && look.shown.includes(SOHO_PARTS[k]!);
    u[b + 12] = on ? look.glow : 0;
    u[b + 13] = some && !on ? look.others : 1;
  });
}

/** The launcher's parts' block, after the probe's */
export function writeLauncher(u: Float32Array, o: number, parts: readonly LauncherPart[]) {
  for (const { piece, m } of parts) {
    const b = o + PART_FLOATS * (SOHO_PARTS.length + LAUNCHER_PARTS.indexOf(piece));
    for (let r = 0; r < 3; r++) u.set([m[0][r]!, m[1][r]!, m[2][r]!, m[3][r]!], b + 4 * r);
    u[b + 12] = 0;
    u[b + 13] = 1;
  }
}

/** Where a part's centre is now [m, the probe's frame]: its label's place, the camera's aim */
export function partAt(p: SohoPart, craft: CraftPose, explode: number): Vec3 {
  return at(partPlacements(craft, explode)[partIndex(p)]!, SOHO_LAYOUT[p].at);
}

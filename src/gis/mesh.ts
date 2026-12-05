// The GIS viewer's imported 3D objects (docs/PLAN-GIS-VIEWER-AAA.md G4-3D): one mesh form for every reader (glTF/GLB —
// gltf.ts —, COLLADA from KML/KMZ — collada.ts): triangles in the model's own frame turned to the local east, north, up
// [m] (each format's axes and units read once, at its reader), their normals and texture coordinates, a few materials
// (a colour, a picture, unlit or not, two-sided or not). Its place on the Earth (a KML Model's Location, Orientation and
// Scale) is applied by `placeModel`: heading, tilt, roll as KML orders them; heights by their datum, as the marks'. Pure.

import type { GisAnimation } from "./animation";

/** A material: a base colour (linear RGBA, 0…1), its picture (an index in `images`), how it is lit. */
export interface GisMaterial {
  colour: [number, number, number, number];
  image?: number;
  unlit?: boolean;
  twoSided?: boolean;
  /** its picture's addressing along u then v: 0 repeated (glTF's default), 1 clamped to its edge, 2 mirrored */
  wrap?: [number, number];
  /** alpha: blended (glTF BLEND, COLLADA transparency), or masked below `cutoff` */
  blend?: boolean;
  cutoff?: number;
}

/** A picture a material uses: its bytes (inside a GLB), or a reference resolved by the caller (a KMZ entry, a URL). */
export interface GisImage {
  bytes?: Uint8Array;
  mime?: string;
  ref?: string;
}

export interface GisMesh {
  /** x east, y north, z up [m], three per vertex */
  pos: Float32Array;
  nrm: Float32Array;
  /** u, v (v down, as the pictures: glTF's convention; COLLADA's flipped at its reader) */
  uv: Float32Array;
  /** each vertex's colour (linear RGB, glTF COLOR_0), times its material's — absent: white */
  col?: Float32Array;
  idx: Uint32Array;
  /** runs of `idx` by material */
  groups: { start: number; count: number; material: number }[];
  materials: GisMaterial[];
  images: GisImage[];
  /** the box of `pos` [m] */
  min: [number, number, number];
  max: [number, number, number];
  /** what was read but not drawn */
  notes: string[];
  /** (G4-3D, animations) each vertex's pose group (0: still; k: `anim.groups[k − 1]`'s) — absent: none moves */
  nodeOf?: Uint8Array;
  /** its animations (glTF: animation.ts) */
  anim?: GisAnimation;
}

/** a model's moving node groups at most (ship.wgsl: a vertex's group in its AO float's eighths; ship.ts GIS_NODES the pass's) */
export const GIS_ANIM_GROUPS = 64;

export class MeshError extends Error {}

/** the limits a model is held to (a hostile or careless file) */
export const MESH_LIMITS = { vertices: 4_000_000, indices: 12_000_000, depth: 64 };

type M4 = number[];
export const IDENTITY: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** a × b (column-major 4 × 4, as glTF's) */
export function mul(a: M4, b: M4): M4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}

/** translation, rotation (a quaternion x, y, z, w), scale → column-major matrix */
export function trs(t: number[] = [0, 0, 0], q: number[] = [0, 0, 0, 1], s: number[] = [1, 1, 1]): M4 {
  const [x, y, z, w] = q as [number, number, number, number];
  const [sx, sy, sz] = s as [number, number, number];
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + z * w) * sx,
    2 * (x * z - y * w) * sx,
    0,
    2 * (x * y - z * w) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + x * w) * sy,
    0,
    2 * (x * z + y * w) * sz,
    2 * (y * z - x * w) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    t[0]!,
    t[1]!,
    t[2]!,
    1,
  ];
}

/** The normals' matrix (inverse transpose of the upper 3 × 3), row-major 3 × 3; null when singular. */
export function normalMatrix(m: M4): number[] | null {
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
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-20) return null;
  // (the inverse's transpose is the cofactors over the determinant)
  return [
    A / det,
    B / det,
    C / det,
    -(b * i - c * h) / det,
    (a * i - c * g) / det,
    -(a * h - b * g) / det,
    (b * f - c * e) / det,
    -(a * f - c * d) / det,
    (a * e - b * d) / det,
  ];
}

/** The determinant of a 4 × 4 matrix's upper 3 × 3 (either layout: a matrix and its transpose have the same). */
export function det3(m: readonly number[]): number {
  return m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[1]! * (m[4]! * m[10]! - m[6]! * m[8]!) + m[2]! * (m[4]! * m[9]! - m[5]! * m[8]!);
}

/** A mesh being built: vertices appended by the readers, by material. */
export class MeshBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private coloured = false;
  private nodes: number[] = [];
  /** the pose group of the vertices appended now (G4-3D, animations; 0 still) */
  node = 0;
  /** the triangles appended now under a mirroring transform (a negative determinant): their winding turned, their front kept */
  mirrored = false;
  private tris = new Map<number, number[]>();
  materials: GisMaterial[] = [];
  images: GisImage[] = [];
  notes = new Set<string>();
  get vertices() {
    return this.pos.length / 3;
  }
  private indices = 0;
  /** A vertex [m, east north up], its normal (null: worked out from the faces), its texture coordinates, its colour (linear
   *  RGB; null: white); its index. */
  vertex(p: number[], n: number[] | null, t: number[] | null, c: readonly number[] | null = null): number {
    if (this.vertices >= MESH_LIMITS.vertices) throw new MeshError(`over ${MESH_LIMITS.vertices} vertices`);
    this.pos.push(p[0]!, p[1]!, p[2]!);
    this.nrm.push(n ? n[0]! : Number.NaN, n ? n[1]! : 0, n ? n[2]! : 0);
    this.uv.push(t ? t[0]! : 0, t ? t[1]! : 0);
    this.col.push(c ? c[0]! : 1, c ? c[1]! : 1, c ? c[2]! : 1);
    this.nodes.push(this.node);
    if (c) this.coloured = true;
    return this.vertices - 1;
  }
  triangle(material: number, a: number, b: number, c: number) {
    if (this.indices >= MESH_LIMITS.indices) throw new MeshError(`over ${MESH_LIMITS.indices} indices`);
    let l = this.tris.get(material);
    if (!l) this.tris.set(material, (l = []));
    if (this.mirrored) l.push(a, c, b);
    else l.push(a, b, c);
    this.indices += 3;
  }
  /** The mesh: missing normals from the faces round each vertex. */
  finish(): GisMesh {
    const pos = new Float32Array(this.pos),
      nrm = new Float32Array(this.nrm),
      uv = new Float32Array(this.uv);
    const idx = new Uint32Array(this.indices);
    const groups: GisMesh["groups"] = [];
    let o = 0;
    for (const [material, l] of [...this.tris].sort((a, b) => a[0] - b[0])) {
      idx.set(l, o);
      groups.push({ start: o, count: l.length, material });
      o += l.length;
    }
    const missing = new Uint8Array(this.vertices);
    let any = false;
    for (let v = 0; v < this.vertices; v++)
      if (Number.isNaN(nrm[v * 3]!)) {
        missing[v] = 1;
        nrm[v * 3] = 0;
        any = true;
      }
    if (any)
      for (let k = 0; k < idx.length; k += 3) {
        const a = idx[k]!,
          b = idx[k + 1]!,
          c = idx[k + 2]!;
        const ux = pos[b * 3]! - pos[a * 3]!,
          uy = pos[b * 3 + 1]! - pos[a * 3 + 1]!,
          uz = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
        const vx = pos[c * 3]! - pos[a * 3]!,
          vy = pos[c * 3 + 1]! - pos[a * 3 + 1]!,
          vz = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        for (const q of [a, b, c]) if (missing[q]) for (let j = 0; j < 3; j++) nrm[q * 3 + j]! += n[j]!;
      }
    for (let v = 0; v < this.vertices; v++) {
      const l = Math.hypot(nrm[v * 3]!, nrm[v * 3 + 1]!, nrm[v * 3 + 2]!) || 1;
      for (let j = 0; j < 3; j++) nrm[v * 3 + j]! /= l;
    }
    const min: [number, number, number] = [Infinity, Infinity, Infinity],
      max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < this.vertices; v++)
      for (let j = 0; j < 3; j++) {
        min[j] = Math.min(min[j]!, pos[v * 3 + j]!);
        max[j] = Math.max(max[j]!, pos[v * 3 + j]!);
      }
    if (!this.vertices) {
      min.fill(0);
      max.fill(0);
    }
    const col = this.coloured ? new Float32Array(this.col) : undefined;
    const nodeOf = this.nodes.some((n) => n > 0) ? Uint8Array.from(this.nodes) : undefined;
    return { pos, nrm, uv, col, idx, groups, materials: this.materials, images: this.images, min, max, notes: [...this.notes], nodeOf };
  }
}

/** A KML Model's pose: its orientation [°] (heading clockwise from north, tilt about east, roll about north) and scale. */
export interface ModelPose {
  heading: number;
  tilt: number;
  roll: number;
  scale: [number, number, number];
}

/**
 * A point of the model [m, east north up] in the local frame at its Location, posed as KML orders it (OGC 12-007r2 §10.11.2:
 * scaled, then rolled, tilted, headed).
 */
export function posePoint(p: readonly number[], o: ModelPose): [number, number, number] {
  let x = p[0]! * o.scale[0],
    y = p[1]! * o.scale[1],
    z = p[2]! * o.scale[2];
  const D = Math.PI / 180;
  // roll: about the north axis (y), its right side down for a positive one
  const r = o.roll * D;
  [x, z] = [x * Math.cos(r) + z * Math.sin(r), -x * Math.sin(r) + z * Math.cos(r)];
  // tilt: about the east axis (x), its nose up for a positive one
  const t = o.tilt * D;
  [y, z] = [y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
  // heading: about the up axis, clockwise from north
  const h = o.heading * D;
  [x, y] = [x * Math.cos(h) + y * Math.sin(h), -x * Math.sin(h) + y * Math.cos(h)];
  return [x, y, z];
}

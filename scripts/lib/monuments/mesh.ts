// The world's monuments' geometry (docs/MONUMENTS.md): a small solid modeller for the build — boxes, prisms, lofts, lathes,
// beams, tubes, spheres and holed slabs, every piece closed and wound outward (its inside never drawn: the craft's pass culls
// the backs of single-sided materials) — written as a GLB the game's own reader takes (src/gis/gltf.ts: positions, normals,
// COLOR_0, base colour factors). Modelled in metres, east-north-up around the foot (x east, y north, z up; the model's front to
// +y), turned at the write to glTF's axes (+Y up, +Z the front, +X the left: gx = −x, gy = z, gz = y — still right-handed).
// The vertex colours carry a baked light: the foot darkened in its first metres, the faces turned down a little darker, the
// stone of a weathered material varied in large patches — the reader multiplies them with the base colour.

import { earcut } from "../../../src/system/earcut";

export type V3 = [number, number, number];
export type P2 = [number, number];
export interface Material {
  name: string;
  /** sRGB 0…255 */
  rgb: [number, number, number];
  twoSided?: boolean;
  /** the amplitude of the large patches of weathering (0: none) */
  weather?: number;
  /** the foot's darkening off (a metal, a glass seen from inside) */
  noFootShade?: boolean;
  /** roughness 0…1 (written; the game reads the colour) */
  rough?: number;
  metal?: number;
}

/** an affine map: [3 × 3 linear, column-major][translation] */
export interface Affine {
  m: number[];
  t: V3;
}
const ID: Affine = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
const D = Math.PI / 180;

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 0 ? scale(a, 1 / l) : [0, 0, 1];
};
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function apply(A: Affine, p: V3): V3 {
  const m = A.m;
  return [
    m[0]! * p[0] + m[3]! * p[1] + m[6]! * p[2] + A.t[0],
    m[1]! * p[0] + m[4]! * p[1] + m[7]! * p[2] + A.t[1],
    m[2]! * p[0] + m[5]! * p[1] + m[8]! * p[2] + A.t[2],
  ];
}
function compose(A: Affine, B: Affine): Affine {
  const a = A.m,
    b = B.m;
  const m = new Array<number>(9);
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) m[c * 3 + r] = a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]!;
  return { m, t: apply(A, B.t) };
}
/** the normals' map: the cofactor matrix of the linear part (det · its inverse transpose), row-major: n'_r = Σ_c C[3r + c] n_c */
function normalMap(A: Affine): number[] {
  const M = (r: number, c: number) => A.m[c * 3 + r]!;
  const C = new Array<number>(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const r1 = (r + 1) % 3,
        r2 = (r + 2) % 3,
        c1 = (c + 1) % 3,
        c2 = (c + 2) % 3;
      C[3 * r + c] = M(r1, c1) * M(r2, c2) - M(r1, c2) * M(r2, c1);
    }
  return C;
}
const det3 = (A: Affine) => {
  const m = A.m;
  return m[0]! * (m[4]! * m[8]! - m[7]! * m[5]!) - m[3]! * (m[1]! * m[8]! - m[7]! * m[2]!) + m[6]! * (m[1]! * m[5]! - m[4]! * m[2]!);
};

export const T = (x: number, y: number, z: number): Affine => ({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, y, z] });
/** a turn about up, anticlockwise seen from above, degrees */
export const Rz = (deg: number): Affine => {
  const c = Math.cos(deg * D),
    s = Math.sin(deg * D);
  return { m: [c, s, 0, -s, c, 0, 0, 0, 1], t: [0, 0, 0] };
};
export const Rx = (deg: number): Affine => {
  const c = Math.cos(deg * D),
    s = Math.sin(deg * D);
  return { m: [1, 0, 0, 0, c, s, 0, -s, c], t: [0, 0, 0] };
};
export const Ry = (deg: number): Affine => {
  const c = Math.cos(deg * D),
    s = Math.sin(deg * D);
  return { m: [c, 0, -s, 0, 1, 0, s, 0, c], t: [0, 0, 0] };
};
export const S = (x: number, y = x, z = x): Affine => ({ m: [x, 0, 0, 0, y, 0, 0, 0, z], t: [0, 0, 0] });
export const chain = (...xs: Affine[]): Affine => xs.reduce(compose, ID);

/** a ring of n points on a circle (anticlockwise from `phase` degrees off east) */
export const circle = (r: number, n: number, phase = 0, cx = 0, cy = 0): P2[] =>
  Array.from({ length: n }, (_, k) => {
    const a = (phase + (360 * k) / n) * D;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as P2;
  });
export const ellipse = (a: number, b: number, n: number, phase = 0): P2[] =>
  Array.from({ length: n }, (_, k) => {
    const t = (phase + (360 * k) / n) * D;
    return [a * Math.cos(t), b * Math.sin(t)] as P2;
  });
/** a rectangle centred on (cx, cy), anticlockwise */
export const rect = (w: number, d: number, cx = 0, cy = 0): P2[] => [
  [cx - w / 2, cy - d / 2],
  [cx + w / 2, cy - d / 2],
  [cx + w / 2, cy + d / 2],
  [cx - w / 2, cy + d / 2],
];
/** a star of n points between radii r1 (points) and r2 (notches) */
export const star = (n: number, r1: number, r2: number, phase = 90): P2[] =>
  Array.from({ length: 2 * n }, (_, k) => {
    const a = (phase + (180 * k) / n) * D,
      r = k % 2 ? r2 : r1;
    return [r * Math.cos(a), r * Math.sin(a)] as P2;
  });
/** a rectangle with its corners cut by c (an octagon when c is large) */
export const chamfered = (w: number, d: number, c: number): P2[] => [
  [-w / 2 + c, -d / 2],
  [w / 2 - c, -d / 2],
  [w / 2, -d / 2 + c],
  [w / 2, d / 2 - c],
  [w / 2 - c, d / 2],
  [-w / 2 + c, d / 2],
  [-w / 2, d / 2 - c],
  [-w / 2, -d / 2 + c],
];
/** an arched opening's outline (its sill at y0): a rectangle to the springing at `spring`, a round arch of the half-width above;
 *  `pointed` > 0: a two-centred (Gothic) arch, its centres that share of the half-width inward */
export function archHole(cx: number, y0: number, half: number, spring: number, seg = 10, pointed = 0): P2[] {
  const out: P2[] = [
    [cx - half, y0],
    [cx + half, y0],
  ];
  if (pointed > 0) {
    const off = half * pointed,
      R = half + off;
    const top = Math.sqrt(R * R - off * off);
    // right half: centre at cx − off, from angle 0 to the apex
    const aTop = Math.atan2(top, off);
    for (let k = 0; k <= seg; k++) {
      const a = (aTop * k) / seg;
      out.push([cx - off + R * Math.cos(a), y0 + spring + R * Math.sin(a)]);
    }
    for (let k = seg - 1; k >= 0; k--) {
      const a = (aTop * k) / seg;
      out.push([cx + off - R * Math.cos(a), y0 + spring + R * Math.sin(a)]);
    }
  } else
    for (let k = 0; k <= seg; k++) {
      const a = (Math.PI * k) / seg;
      out.push([cx + half * Math.cos(a), y0 + spring + half * Math.sin(a)]);
    }
  // (the closing points of the arch duplicated with the rectangle's top corners when spring is 0: dropped)
  const kept = out.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1]![0], p[1] - a[i - 1]![1]) > 1e-6);
  if (kept.length > 3 && Math.hypot(kept[0]![0] - kept.at(-1)![0], kept[0]![1] - kept.at(-1)![1]) < 1e-6) kept.pop();
  return kept;
}

const signedArea = (r: P2[]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!,
      b = r[(i + 1) % r.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
export const ccw = (r: P2[]) => (signedArea(r) < 0 ? r.slice().reverse() : r);

interface Group {
  pos: number[];
  nrm: number[];
  col: number[];
  idx: number[];
}

export class Mesh {
  readonly materials: Material[] = [];
  private groups: Group[] = [];
  private stack: Affine[] = [ID];
  /** the colour tint of the vertices made now (a piece darker or lighter than its material) */
  tint: V3 = [1, 1, 1];

  mat(m: Material): number {
    const i = this.materials.findIndex((x) => x.name === m.name);
    if (i >= 0) return i;
    this.materials.push(m);
    this.groups.push({ pos: [], nrm: [], col: [], idx: [] });
    return this.materials.length - 1;
  }
  /** `fn` drawn under the map A (after the current one) */
  at(A: Affine, fn: () => void): void {
    this.stack.push(compose(this.stack.at(-1)!, A));
    try {
      fn();
    } finally {
      this.stack.pop();
    }
  }
  /** `fn` drawn tinted */
  tinted(c: V3, fn: () => void): void {
    const was = this.tint;
    this.tint = [was[0] * c[0], was[1] * c[1], was[2] * c[2]];
    try {
      fn();
    } finally {
      this.tint = was;
    }
  }
  get triangles(): number {
    return this.groups.reduce((s, g) => s + g.idx.length / 3, 0);
  }

  private vert(g: Group, p: V3, n: V3): number {
    const A = this.stack.at(-1)!;
    const q = apply(A, p);
    const C = normalMap(A);
    let nn: V3 = [
      C[0]! * n[0] + C[1]! * n[1] + C[2]! * n[2],
      C[3]! * n[0] + C[4]! * n[1] + C[5]! * n[2],
      C[6]! * n[0] + C[7]! * n[1] + C[8]! * n[2],
    ];
    nn = norm(det3(A) < 0 ? scale(nn, -1) : nn);
    g.pos.push(q[0], q[1], q[2]);
    g.nrm.push(nn[0], nn[1], nn[2]);
    g.col.push(this.tint[0], this.tint[1], this.tint[2]);
    return g.pos.length / 3 - 1;
  }
  private mirrored(): boolean {
    return det3(this.stack.at(-1)!) < 0;
  }
  private push3(g: Group, a: number, b: number, c: number) {
    if (this.mirrored()) g.idx.push(a, c, b);
    else g.idx.push(a, b, c);
  }

  /** a flat polygon (convex, or a fan from its first point), anticlockwise seen from its front */
  face(m: number, ps: V3[]): void {
    if (ps.length < 3) return;
    let n: V3 = [0, 0, 0];
    for (let i = 1; i + 1 < ps.length; i++) n = add(n, cross(sub(ps[i]!, ps[0]!), sub(ps[i + 1]!, ps[0]!)));
    if (len(n) < 1e-12) return;
    n = norm(n);
    const g = this.groups[m]!;
    const ids = ps.map((p) => this.vert(g, p, n));
    for (let i = 1; i + 1 < ids.length; i++) this.push3(g, ids[0]!, ids[i]!, ids[i + 1]!);
  }
  /** a flat polygon with holes in a plane (any outline): its points in 3D, its 2D shape for the triangulation */
  private flatPoly(m: number, rings2: P2[][], to3: (p: P2, i?: number) => V3, flip: boolean): void {
    const { points, triangles } = earcut(rings2.map((r) => r.map((p) => [p[0], p[1]] as [number, number])));
    if (!triangles.length) return;
    const ps = points.map((p, i) => to3([p[0], p[1]], i));
    // the plane's normal from the 2D frame
    const o = to3([0, 0]),
      u = sub(to3([1, 0]), o),
      v = sub(to3([0, 1]), o);
    let n = norm(cross(u, v));
    if (flip) n = scale(n, -1);
    const g = this.groups[m]!;
    const ids = ps.map((p) => this.vert(g, p, n));
    for (let k = 0; k < triangles.length; k += 3) {
      const a = ids[triangles[k]!]!,
        b = ids[triangles[k + 1]!]!,
        c = ids[triangles[k + 2]!]!;
      if (flip) this.push3(g, a, c, b);
      else this.push3(g, a, b, c);
    }
  }

  /** triangles given whole (an imported model's, import.ts): positions, normals and colours three a vertex, under the current map */
  raw(m: number, pos: Float32Array, nrm: Float32Array, col: Float32Array, idx: Uint32Array): void {
    const g = this.groups[m]!;
    const base = g.pos.length / 3;
    const was = this.tint;
    for (let i = 0; i < pos.length / 3; i++) {
      this.tint = [was[0] * col[3 * i]!, was[1] * col[3 * i + 1]!, was[2] * col[3 * i + 2]!];
      this.vert(g, [pos[3 * i]!, pos[3 * i + 1]!, pos[3 * i + 2]!], [nrm[3 * i]!, nrm[3 * i + 1]!, nrm[3 * i + 2]!]);
    }
    this.tint = was;
    for (let k = 0; k + 2 < idx.length; k += 3) this.push3(g, base + idx[k]!, base + idx[k + 1]!, base + idx[k + 2]!);
  }

  /** an axis box */
  box(m: number, lo: V3, hi: V3): void {
    const [x0, y0, z0] = lo,
      [x1, y1, z1] = hi;
    this.face(m, [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ]);
    this.face(m, [
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
    ]);
    this.face(m, [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ]);
    this.face(m, [
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
    ]);
    this.face(m, [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x1, y0, z1],
    ]);
    this.face(m, [
      [x0, y1, z0],
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
    ]);
  }
  /** a box by its foot's centre, its width (x), depth (y) and height */
  block(m: number, cx: number, cy: number, z0: number, w: number, d: number, h: number): void {
    this.box(m, [cx - w / 2, cy - d / 2, z0], [cx + w / 2, cy + d / 2, z0 + h]);
  }

  /** a vertical prism of a polygon (holes allowed) from z0 to z1 */
  prism(m: number, outer: P2[], z0: number, z1: number, holes: P2[][] = []): void {
    const o = ccw(outer);
    const hs = holes.map((h) => ccw(h).slice().reverse());
    this.flatPoly(m, [o, ...hs], (p) => [p[0], p[1], z1], false);
    this.flatPoly(m, [o, ...hs], (p) => [p[0], p[1], z0], true);
    for (const r of [o, ...hs])
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!,
          b = r[(i + 1) % r.length]!;
        this.face(m, [
          [a[0], a[1], z0],
          [b[0], b[1], z0],
          [b[0], b[1], z1],
          [a[0], a[1], z1],
        ]);
      }
  }

  /**
   * A loft through rings of points (each the same count, anticlockwise seen from above, bottom first): flat or smooth sides,
   * its ends capped (a ring shrunk to a point needs none).
   */
  loft(m: number, rings: V3[][], o: { smooth?: boolean; caps?: boolean; smoothAlong?: boolean } = {}): void {
    const n = rings[0]!.length;
    const g = this.groups[m]!;
    const i0 = g.idx.length,
      v0 = g.nrm.length;
    const smooth = o.smooth ?? false;
    if (!smooth) {
      for (let j = 0; j + 1 < rings.length; j++)
        for (let i = 0; i < n; i++) {
          const a = rings[j]![i]!,
            b = rings[j]![(i + 1) % n]!,
            c = rings[j + 1]![(i + 1) % n]!,
            d = rings[j + 1]![i]!;
          const ab = len(sub(a, b)) < 1e-9,
            dc = len(sub(d, c)) < 1e-9;
          if (ab && !dc) this.face(m, [a, c, d]);
          else if (dc && !ab) this.face(m, [a, b, c]);
          else if (!ab) {
            // (a quad that is not planar: two triangles)
            this.face(m, [a, b, c]);
            this.face(m, [a, c, d]);
          }
        }
    } else {
      // smooth: each vertex's normal from its neighbours around and along (along broken at a sharp crease when !smoothAlong)
      const along = o.smoothAlong ?? true;
      const nrmAt = (j: number, i: number, j0: number, j1: number): V3 => {
        const p = (jj: number, ii: number) => rings[Math.min(j1, Math.max(j0, jj))]![(ii + n) % n]!;
        const t = sub(p(j, i + 1), p(j, i - 1));
        let s = sub(p(j + 1, i), p(j - 1, i));
        if (len(s) < 1e-9) s = sub(p(j + 1, i + 1), p(j - 1, i + 1));
        // (at an apex: the normal points out of the ring's middle, up or down)
        const nn = cross(t, s);
        return len(nn) < 1e-12 ? [0, 0, j === j1 ? 1 : -1] : norm(nn);
      };
      const bands: [number, number][] = along ? [[0, rings.length - 1]] : [];
      if (!along) for (let j = 0; j + 1 < rings.length; j++) bands.push([j, j + 1]);
      for (const [j0, j1] of bands) {
        const ids: number[][] = [];
        for (let j = j0; j <= j1; j++) ids.push(rings[j]!.map((p, i) => this.vert(g, p, nrmAt(j, i, j0, j1))));
        for (let j = 0; j + 1 < ids.length; j++)
          for (let i = 0; i < n; i++) {
            const a = ids[j]![i]!,
              b = ids[j]![(i + 1) % n]!,
              c = ids[j + 1]![(i + 1) % n]!,
              d = ids[j + 1]![i]!;
            const P = (k: number): V3 => [g.pos[3 * k]!, g.pos[3 * k + 1]!, g.pos[3 * k + 2]!];
            const ab = len(sub(P(a), P(b))) < 1e-9,
              dc = len(sub(P(d), P(c))) < 1e-9;
            if (!ab) this.push3(g, a, b, c);
            if (!dc) this.push3(g, a, c, d);
          }
      }
    }
    if (o.caps ?? true) {
      const first = rings[0]!,
        last = rings.at(-1)!;
      const spread = (r: V3[]) => len(sub(r[0]!, r[Math.floor(n / 2)]!)) > 1e-6;
      if (spread(first)) this.cap(m, first.slice().reverse());
      if (spread(last)) this.cap(m, last);
      // (a solid turned inside out — its rings given clockwise, a section's points the other way —: turned back, so that
      // whatever order a caller gives, the piece faces out: its signed volume positive)
      let vol = 0;
      for (let k = i0; k + 2 < g.idx.length; k += 3) {
        const P = (i: number): V3 => [g.pos[3 * i]!, g.pos[3 * i + 1]!, g.pos[3 * i + 2]!];
        vol += dot(P(g.idx[k]!), cross(P(g.idx[k + 1]!), P(g.idx[k + 2]!)));
      }
      if (vol < 0) {
        for (let k = i0; k + 2 < g.idx.length; k += 3) {
          const b = g.idx[k + 1]!;
          g.idx[k + 1] = g.idx[k + 2]!;
          g.idx[k + 2] = b;
        }
        for (let k = v0; k < g.nrm.length; k++) g.nrm[k] = -g.nrm[k]!;
      }
    }
  }
  /** a ring's flat cap (any outline, concave too), its face toward the side it is anticlockwise from */
  private cap(m: number, ring: V3[]): void {
    // (Newell's normal; a frame in its plane; the outline triangulated there)
    let nn: V3 = [0, 0, 0];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!,
        b = ring[(i + 1) % ring.length]!;
      nn = add(nn, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]);
    }
    if (len(nn) < 1e-12) return;
    const N = norm(nn);
    const u = norm(Math.abs(N[2]) < 0.9 ? cross([0, 0, 1], N) : cross(N, [1, 0, 0]));
    const v = cross(N, u);
    const o = ring[0]!;
    const flat = ring.map((p) => [dot(sub(p, o), u), dot(sub(p, o), v)] as P2);
    if (signedArea(flat) <= 0) return;
    this.flatPoly(m, [flat], (p, i) => (i === undefined ? add(add(o, scale(u, p[0])), scale(v, p[1])) : ring[i]!), false);
  }
  /** rings from a polygon at heights, each scaled and offset: [z, scale, dx?, dy?] */
  taper(m: number, poly: P2[], steps: [number, number, number?, number?][], o: { smooth?: boolean; smoothAlong?: boolean } = {}): void {
    const p = ccw(poly);
    this.loft(
      m,
      steps.map(([z, k, dx = 0, dy = 0]) => p.map((q) => [q[0] * k + dx, q[1] * k + dy, z] as V3)),
      o,
    );
  }
  /** a surface of revolution about the z axis: its profile [radius, z] from the bottom, n sides */
  lathe(
    m: number,
    profile: P2[],
    n: number,
    o: { smooth?: boolean; phase?: number; smoothAlong?: boolean; sx?: number; sy?: number } = {},
  ): void {
    const ring = circle(1, n, o.phase ?? 0);
    const sx = o.sx ?? 1,
      sy = o.sy ?? 1;
    this.loft(
      m,
      // (a radius of nothing exactly 0: the apex's points one, their edges paired)
      profile.map(([r, z]) => ring.map((q) => (Math.abs(r) < 1e-7 ? [0, 0, z] : [q[0] * r * sx, q[1] * r * sy, z]) as V3)),
      { smooth: o.smooth ?? true, smoothAlong: o.smoothAlong },
    );
  }
  /** a sphere (or a spheroid by the map) */
  sphere(m: number, c: V3, r: number, n = 16, rings = 10): void {
    const prof: P2[] = [];
    for (let k = 0; k <= rings; k++) {
      const a = -Math.PI / 2 + (Math.PI * k) / rings;
      prof.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    this.at(T(c[0], c[1], c[2]), () => this.lathe(m, prof, n, { smooth: true }));
  }
  /** a beam of rectangular section w × h from a to b (h along `up`'s side, square by default) */
  beam(m: number, a: V3, b: V3, w: number, h = w, up: V3 = [0, 0, 1]): void {
    const d = norm(sub(b, a));
    let s = cross(d, up);
    if (len(s) < 1e-6) s = cross(d, [1, 0, 0]);
    s = norm(s);
    const u = norm(cross(d, s));
    const ring = (p: V3): V3[] => [
      add(add(p, scale(s, -w / 2)), scale(u, -h / 2)),
      add(add(p, scale(s, w / 2)), scale(u, -h / 2)),
      add(add(p, scale(s, w / 2)), scale(u, h / 2)),
      add(add(p, scale(s, -w / 2)), scale(u, h / 2)),
    ];
    // (the rings anticlockwise seen from b: s, u, d right-handed)
    this.loft(m, [ring(a), ring(b)]);
  }
  /** a round tube of radius r from a to b, n sides (r1 its radius at b) */
  tube(m: number, a: V3, b: V3, r: number, n = 8, r1 = r, smooth = true): void {
    const d = norm(sub(b, a));
    let s = cross(d, [0, 0, 1]);
    if (len(s) < 1e-6) s = cross(d, [1, 0, 0]);
    s = norm(s);
    const u = norm(cross(d, s));
    const ring = (p: V3, rr: number): V3[] =>
      Array.from({ length: n }, (_, k) => {
        const t = (2 * Math.PI * k) / n;
        return add(p, add(scale(s, rr * Math.cos(t)), scale(u, rr * Math.sin(t))));
      });
    this.loft(m, [ring(a, r), ring(b, r1)], { smooth, smoothAlong: false });
  }
  /** a tube along a polyline (its joints mitred by averaging) */
  sweep(m: number, path: V3[], r: number | ((k: number) => number), n = 8, section?: P2[]): void {
    const rr = typeof r === "number" ? () => r : r;
    const sec = section ?? circle(1, n);
    const rings: V3[][] = [];
    let prevS: V3 | null = null;
    for (let k = 0; k < path.length; k++) {
      const p = path[k]!;
      const t = norm(sub(path[Math.min(path.length - 1, k + 1)]!, path[Math.max(0, k - 1)]!));
      let s: V3 = prevS ? sub(prevS, scale(t, dot(prevS, t))) : cross(t, [0, 0, 1]);
      if (len(s) < 1e-6) s = cross(t, [1, 0, 0]);
      s = norm(s);
      prevS = s;
      const u = norm(cross(t, s));
      rings.push(sec.map((q) => add(p, add(scale(s, q[0] * rr(k)), scale(u, q[1] * rr(k))))));
    }
    this.loft(m, rings, { smooth: !section, smoothAlong: true });
  }
  /**
   * A slab: a flat outline with holes, drawn in the plane through `o` spanned by u (its x) and v (its y), `thick` along u × v.
   */
  slab(m: number, outer: P2[], holes: P2[][], o: V3, u: V3, v: V3, thick: number): void {
    const w = scale(norm(cross(u, v)), thick);
    const at = (p: P2, k: number): V3 => add(add(add(o, scale(u, p[0])), scale(v, p[1])), scale(w, k));
    const out = ccw(outer);
    const hs = holes.map((h) => ccw(h).slice().reverse());
    this.flatPoly(m, [out, ...hs], (p) => at(p, 1), false);
    this.flatPoly(m, [out, ...hs], (p) => at(p, 0), true);
    for (const r of [out, ...hs])
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!,
          b = r[(i + 1) % r.length]!;
        this.face(m, [at(a, 0), at(b, 0), at(b, 1), at(a, 1)]);
      }
  }
  /** a wall in the xz plane at y = y0 (its face to −y), from x0 to x1, holed */
  wallX(m: number, x0: number, x1: number, z0: number, z1: number, y0: number, thick: number, holes: P2[][] = []): void {
    // (u = +x, v = +z: u × v = −y; drawn from y0 + thick back to y0)
    this.slab(m, rect(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2), holes, [0, y0 + thick, 0], [1, 0, 0], [0, 0, 1], thick);
  }
  /** a gabled roof (a triangular prism) over the rectangle, its ridge along x */
  gable(m: number, x0: number, x1: number, y0: number, y1: number, z0: number, rise: number): void {
    const ym = (y0 + y1) / 2,
      z1 = z0 + rise;
    this.face(m, [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, ym, z1],
      [x0, ym, z1],
    ]);
    this.face(m, [
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, ym, z1],
      [x1, ym, z1],
    ]);
    this.face(m, [
      [x0, y1, z0],
      [x0, y0, z0],
      [x0, ym, z1],
    ]);
    this.face(m, [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, ym, z1],
    ]);
    this.face(m, [
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
    ]);
  }
  /** a pyramid over a polygon (its apex at `apex` over its centroid) */
  pyramid(m: number, poly: P2[], z0: number, z1: number, apex: P2 = [0, 0]): void {
    const p = ccw(poly);
    this.loft(m, [p.map((q) => [q[0], q[1], z0] as V3), p.map(() => [apex[0], apex[1], z1] as V3)]);
  }

  /**
   * The GLB: one mesh, one primitive a material (its triangles, uint32 indices), positions, normals and COLOR_0; the baked light
   * in the colours (the foot darkened over `footShade` metres, the faces turned down, the weathered patches).
   */
  glb(o: { footShade?: number; name?: string } = {}): Uint8Array {
    const foot = o.footShade ?? 3;
    const bins: Uint8Array[] = [];
    let at = 0;
    const views: object[] = [];
    const accessors: object[] = [];
    const prims: object[] = [];
    const push = (b: Uint8Array, target: number) => {
      const pad = (4 - (at % 4)) % 4;
      if (pad) bins.push(new Uint8Array(pad)), (at += pad);
      views.push({ buffer: 0, byteOffset: at, byteLength: b.length, target });
      bins.push(b);
      at += b.length;
      return views.length - 1;
    };
    const hash = (x: number, y: number, z: number) => {
      const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
      return s - Math.floor(s);
    };
    const noise = (x: number, y: number, z: number, cell: number) => {
      // (value noise, trilinear)
      const fx = x / cell,
        fy = y / cell,
        fz = z / cell;
      const ix = Math.floor(fx),
        iy = Math.floor(fy),
        iz = Math.floor(fz);
      const tx = fx - ix,
        ty = fy - iy,
        tz = fz - iz;
      const sm = (t: number) => t * t * (3 - 2 * t);
      let s = 0;
      for (let a = 0; a < 2; a++)
        for (let b = 0; b < 2; b++)
          for (let c = 0; c < 2; c++) {
            const w = (a ? sm(tx) : 1 - sm(tx)) * (b ? sm(ty) : 1 - sm(ty)) * (c ? sm(tz) : 1 - sm(tz));
            s += w * hash(ix + a, iy + b, iz + c);
          }
      return s;
    };
    const lin = (c: number) => (c / 255) ** 2.2;
    const mats: object[] = [];
    this.materials.forEach((mt, i) => {
      const g = this.groups[i]!;
      if (!g.idx.length) return;
      const nv = g.pos.length / 3;
      const pos = new Float32Array(nv * 3),
        nrm = new Float32Array(nv * 3),
        col = new Float32Array(nv * 3);
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < nv; k++) {
        const x = g.pos[3 * k]!,
          y = g.pos[3 * k + 1]!,
          z = g.pos[3 * k + 2]!;
        const P = [-x, z, y];
        for (let c = 0; c < 3; c++) {
          pos[3 * k + c] = P[c]!;
          min[c] = Math.min(min[c]!, P[c]!);
          max[c] = Math.max(max[c]!, P[c]!);
        }
        const nx = g.nrm[3 * k]!,
          ny = g.nrm[3 * k + 1]!,
          nz = g.nrm[3 * k + 2]!;
        nrm[3 * k] = -nx;
        nrm[3 * k + 1] = nz;
        nrm[3 * k + 2] = ny;
        let shade = 1;
        if (!mt.noFootShade && foot > 0) {
          const t = Math.min(1, Math.max(0, z / foot));
          shade *= 0.72 + 0.28 * t * t * (3 - 2 * t);
        }
        if (nz < -0.3) shade *= 0.86;
        if (mt.weather) shade *= 1 - mt.weather + 2 * mt.weather * noise(x, y, z, 7) * (0.6 + 0.4 * noise(x, y, z, 2.3));
        for (let c = 0; c < 3; c++) col[3 * k + c] = Math.min(1, g.col[3 * k + c]! * shade);
      }
      const idx = Uint32Array.from(g.idx);
      const pv = push(new Uint8Array(pos.buffer), 34962);
      const nvw = push(new Uint8Array(nrm.buffer), 34962);
      const cv = push(new Uint8Array(col.buffer), 34962);
      const iv = push(new Uint8Array(idx.buffer), 34963);
      const a0 = accessors.length;
      accessors.push(
        { bufferView: pv, componentType: 5126, count: nv, type: "VEC3", min, max },
        { bufferView: nvw, componentType: 5126, count: nv, type: "VEC3" },
        { bufferView: cv, componentType: 5126, count: nv, type: "VEC3" },
        { bufferView: iv, componentType: 5125, count: idx.length, type: "SCALAR" },
      );
      mats.push({
        name: mt.name,
        pbrMetallicRoughness: {
          baseColorFactor: [lin(mt.rgb[0]), lin(mt.rgb[1]), lin(mt.rgb[2]), 1],
          metallicFactor: mt.metal ?? 0,
          roughnessFactor: mt.rough ?? 0.85,
        },
        ...(mt.twoSided ? { doubleSided: true } : {}),
      });
      prims.push({ attributes: { POSITION: a0, NORMAL: a0 + 1, COLOR_0: a0 + 2 }, indices: a0 + 3, material: mats.length - 1, mode: 4 });
    });
    const body = new Uint8Array(at + ((4 - (at % 4)) % 4));
    let p = 0;
    for (const b of bins) body.set(b, p), (p += b.length);
    const json = {
      asset: { version: "2.0", generator: "black-hole-gpu scripts/build-gis-monuments.ts" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: o.name ?? "monument", mesh: 0 }],
      meshes: [{ name: o.name ?? "monument", primitives: prims }],
      materials: mats,
      accessors,
      bufferViews: views,
      buffers: [{ byteLength: body.length }],
    };
    let js = new TextEncoder().encode(JSON.stringify(json));
    const jpad = (4 - (js.length % 4)) % 4;
    if (jpad) js = new Uint8Array([...js, ...new Array(jpad).fill(0x20)]);
    const glb = new Uint8Array(12 + 8 + js.length + 8 + body.length);
    const dv = new DataView(glb.buffer);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, glb.length, true);
    dv.setUint32(12, js.length, true);
    dv.setUint32(16, 0x4e4f534a, true);
    glb.set(js, 20);
    dv.setUint32(20 + js.length, body.length, true);
    dv.setUint32(24 + js.length, 0x004e4942, true);
    glb.set(body, 28 + js.length);
    return glb;
  }
}

/** n copies of fn around the z axis (k: 0…n−1), the first at `phase` degrees */
export function around(M: Mesh, n: number, fn: (k: number) => void, phase = 0): void {
  for (let k = 0; k < n; k++) M.at(Rz(phase + (360 * k) / n), () => fn(k));
}
/** fn, then fn mirrored across x = 0 */
export function mirrorX(M: Mesh, fn: () => void): void {
  fn();
  M.at(S(-1, 1, 1), fn);
}
export function mirrorY(M: Mesh, fn: () => void): void {
  fn();
  M.at(S(1, -1, 1), fn);
}

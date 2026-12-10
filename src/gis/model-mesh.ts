// The GIS viewer's 3D objects as the craft's pass draws them (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, first lot): an imported
// mesh (mesh.ts — east, north, up [m] at its Location, posed by its KML Orientation and Scale) or an extruded KML polygon
// turned into the traffic's common vertex layout (ship.ts setDynamicMesh: position, normal, material, ambient occlusion,
// UV — 10 floats) in the instance's frame (x left, y up, z forward: forward the north, left the west), each material's flat
// colour (material 90: its sRGB bytes packed in the UV — ship.wgsl) — a picture's mean colour times the base colour until
// the pictures themselves are drawn (a later lot). So the objects are lit, shadowed, put in the scene's depth, its motion
// and its air as the traffic's are; no pass of their own. Pure.

import { earcut } from "../system/earcut";
import { SKIRT_M } from "../system/mesh-cells";
import { type GisMaterial, type GisMesh, type ModelPose, posePoint } from "./mesh";

/** the layout's floats a vertex (ship.ts STRIDE) */
export const SHIP_FLOATS = 10;
/** the flat colours' material (ship.wgsl case 90) */
export const FLAT_MATERIAL = 90;
/** vertex colours' material (ship.wgsl case 199): linear RGB in the UV and the ambient occlusion's float — material 90's packed
 *  bytes cannot be interpolated across a face (they striped it) */
export const VERTEX_COLOUR_MATERIAL = 199;
/** a picture's material: 200 + its layer in the GIS array (ship.wgsl, ship.ts gisPicture) + 64 × its addressing (3 × u's + v's:
 *  0 repeated, 1 clamped, 2 mirrored — ship.wgsl `gisWrap`): 200…775 */
export const PICTURE_MATERIAL = 200;
/** the GIS array's layers (ship.ts GIS_PICTURE_LAYERS) */
const PICTURE_LAYERS = 64;
/** (PLAN-DRONE-AAA D4) a GPU-compressed picture's material (a KTX2 — a drone scan's): 800 + its layer in the compressed array
 *  (ship.ts gisKtxPicture, 1024², BC7 or ASTC) + 128 × its addressing: 800…1951. Its layer comes as KTX_LAYER_BASE + layer. */
export const KTX_MATERIAL = 800;
export const KTX_LAYERS = 128;
export const KTX_LAYER_BASE = 1000;
/** A picture's material: its layer (≥ KTX_LAYER_BASE: the compressed array's) and its addressing along u, v. */
export function pictureMaterial(layer: number, wrap: readonly number[] = [0, 0]): number {
  const w = 3 * (wrap[0] ?? 0) + (wrap[1] ?? 0);
  if (layer >= KTX_LAYER_BASE) return KTX_MATERIAL + (layer - KTX_LAYER_BASE) + KTX_LAYERS * w;
  return PICTURE_MATERIAL + layer + PICTURE_LAYERS * w;
}
/** Is a vertex's material a GIS object's: a flat colour (90), vertex colours (199), a picture (200…775), a compressed one (800…1951). */
export function isGisMaterial(m: number): boolean {
  return Math.round(m) === 90 || (m > 198.5 && m < 775.5) || (m > 799.5 && m < 1951.5);
}
/**
 * (G4-3D, transparency) A material's alpha word — the vertices' ambient occlusion float of a flat colour or a picture (ship.wgsl
 * gisKeep, the AO itself clamped to 1 there): 1 opaque; 2 + c masked (glTF MASK: its picture's alpha kept from c — the cut-off over
 * the base colour's alpha, the two compared as glTF does, alpha × factor ≥ cut-off —, c < 1); 4 + a faded (glTF BLEND, COLLADA
 * transparency: its picture's alpha times a, the base colour's — kept by a dither the scene's history averages). A blended material
 * wholly opaque (no picture, alpha 1): 1.
 */
export function alphaWord(mt: GisMaterial, picture: boolean): number {
  const a = Math.min(1, Math.max(0, mt.colour[3] ?? 1));
  if (mt.cutoff !== undefined) return 2 + Math.min(0.999, Math.max(0, mt.cutoff) / Math.max(a, 1e-3));
  if (mt.blend && (picture || a < 0.999)) return 4 + a;
  return 1;
}
/** an object's walls go this far under the ground at their place [m] — the buildings' skirt (mesh-cells.ts): the relief drawn
 *  differs from the game's by a metre or so (measured −0.5…+1.3 m about a model at the Plan de l'Aiguille, kerr-mini, 5 Dec) */
export const FOOT_SKIRT_M = SKIRT_M;
/** a model's foot: its vertices within this of its lowest [m], when that lowest is within FOOT_NEAR_M of its origin */
const FOOT_BAND_M = 0.1;
const FOOT_NEAR_M = 2;

/** A linear colour 0…1 → the UV that material 90 reads (sRGB bytes: u = r + 256 g, v = b / 255). */
export function flatUv(linear: readonly number[]): [number, number] {
  const s = (c: number) => Math.round(255 * Math.min(1, Math.max(0, c)) ** (1 / 2.2));
  return [s(linear[0]!) + 256 * s(linear[1]!), s(linear[2]!) / 255];
}

/**
 * A mesh in the craft's layout, posed (its east, north, up turned to the instance's left, up, forward). A material whose picture
 * has a layer (`layer(image, material)`: the picture as that material shows it — its base colour baked in by the caller) drawn
 * with it (material 200 + layer, the mesh's own UVs); any other flat, its base colour times `mean[image]` (a picture's mean
 * linear colour; none: white) times each vertex's colour (glTF COLOR_0). Its triangles' winding kept (the frame's change
 * x = −east, z = north is a rotation), turned by a mirroring Scale (an odd number of negative axes); a two-sided material's
 * triangles drawn again back to back (their normals turned: the pass culls back faces).
 *
 * `ground(east, north)`: the ground's height there over the model's origin [m] — given, a model standing on its origin (its
 * lowest within FOOT_NEAR_M of it) has its foot's vertices lowered to FOOT_SKIRT_M under the ground at their own place, when
 * that is lower: its walls reach a slope's low side and the relief as drawn (a picture on them stretched over that height).
 */
export function shipVerts(
  m: GisMesh,
  pose: ModelPose,
  mean: (image: number) => readonly number[] | null = () => null,
  layer: (image: number, material: number) => number | null = () => null,
  ground?: (east: number, north: number) => number,
): { verts: Float32Array; idx: Uint32Array } {
  const core = shipVertsCore(m, pose, mean, layer);
  if (ground) footOnGround(core, ground);
  return { verts: core.verts, idx: core.idx };
}

/** A model's vertices in the craft's layout without its ground (shipVerts' part a worker makes — gis/model-worker.ts): `foot` the
 *  vertices of its foot's band (a model standing on its origin: its lowest within FOOT_BAND_M of its lowest, that one within
 *  FOOT_NEAR_M of 0), `footY` their heights as made — footOnGround lowers them to the ground, as often as the ground changes. */
export interface ShipVertsCore {
  verts: Float32Array;
  idx: Uint32Array;
  foot: Uint32Array;
  footY: Float32Array;
  /** its outline seen from above: the convex hull of its vertices (east, north [m] pairs, anticlockwise) — model-work.ts vertsInline */
  outline?: Float32Array;
}

/** The foot's vertices of a model made (shipVertsCore) put down to the ground at their own place, FOOT_SKIRT_M under it — never
 *  raised; again from their heights as made each time (a finer ground: no other vertex touched, nothing made again). In place. */
export function footOnGround(c: ShipVertsCore, ground: (east: number, north: number) => number) {
  for (let k = 0; k < c.foot.length; k++) {
    const o = c.foot[k]! * SHIP_FLOATS;
    // (the layout: x west, y up, z north)
    c.verts[o + 1] = Math.min(c.footY[k]!, ground(-c.verts[o]!, c.verts[o + 2]!) - FOOT_SKIRT_M);
  }
}

export function shipVertsCore(
  m: GisMesh,
  pose: ModelPose,
  mean: (image: number) => readonly number[] | null = () => null,
  layer: (image: number, material: number) => number | null = () => null,
): ShipVertsCore {
  const n = m.pos.length / 3;
  // (the posed positions; the foot's band marked)
  const posed = new Float64Array(n * 3);
  let low = Infinity;
  for (let v = 0; v < n; v++) {
    const p = posePoint([m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!], pose);
    posed.set(p, v * 3);
    low = Math.min(low, p[2]);
  }
  const band = new Uint8Array(n);
  // (a moving part — G4-3D, animations — never in the foot: its place changes; its pose group in the AO float's eighths, ship.wgsl
  // gisGroup)
  const group = m.nodeOf;
  if (Math.abs(low) <= FOOT_NEAR_M) for (let v = 0; v < n; v++) if (posed[v * 3 + 2]! <= low + FOOT_BAND_M && !group?.[v]) band[v] = 1;
  const verts = new Float32Array(n * SHIP_FLOATS);
  const linOf = m.materials.map((mt) => {
    const c = mt.image !== undefined ? mean(mt.image) : null;
    return c ? [mt.colour[0] * c[0]!, mt.colour[1] * c[1]!, mt.colour[2] * c[2]!] : [mt.colour[0], mt.colour[1], mt.colour[2]];
  });
  const uvOf = linOf.map((c) => flatUv(c));
  const layerOf = m.materials.map((mt, k) => (mt.image !== undefined ? layer(mt.image, k) : null));
  const wordOf = m.materials.map((mt, k) => alphaWord(mt, layerOf[k] !== null));
  // (a mirroring scale: the normals' axes signed as the positions', the winding turned)
  const sg = pose.scale.map((s) => (s < 0 ? -1 : 1)) as [number, number, number];
  const mirror = sg[0] * sg[1] * sg[2] < 0;
  // (each vertex's material: the first group holding it)
  const matOf = new Int32Array(n).fill(-1);
  for (const g of m.groups) for (let k = g.start; k < g.start + g.count; k++) if (matOf[m.idx[k]!]! < 0) matOf[m.idx[k]!] = g.material;
  // a vertex used by two materials: copied, one per material
  const extra: number[] = [];
  const idx = new Uint32Array(m.idx.length);
  const copies = new Map<number, number>();
  let next = n;
  for (const g of m.groups)
    for (let k = g.start; k < g.start + g.count; k++) {
      const v = m.idx[k]!;
      if (matOf[v] === g.material) idx[k] = v;
      else {
        const key = v * 4096 + g.material;
        let c = copies.get(key);
        if (c === undefined) {
          c = next++;
          copies.set(key, c);
          extra.push(v, g.material);
        }
        idx[k] = c;
      }
    }
  const out = extra.length ? new Float32Array(next * SHIP_FLOATS) : verts;
  const put = (dst: number, v: number, material: number) => {
    const p: [number, number, number] = [posed[v * 3]!, posed[v * 3 + 1]!, posed[v * 3 + 2]!];
    // (normals turned only: no scale — a non-uniform one bends them a little; the shading's lighting only —, mirrored by its signs)
    const q = posePoint([m.nrm[v * 3]!, m.nrm[v * 3 + 1]!, m.nrm[v * 3 + 2]!], { ...pose, scale: sg });
    const L = layerOf[material] ?? null;
    const lin = linOf[material] ?? [0.8, 0.8, 0.8];
    // (a vertex colour: its own material, its linear colour in the UV and the AO's float)
    const vc = L === null && m.col ? [lin[0]! * m.col[v * 3]!, lin[1]! * m.col[v * 3 + 1]!, lin[2]! * m.col[v * 3 + 2]!] : null;
    const uv = L !== null ? [m.uv[v * 2]!, m.uv[v * 2 + 1]!] : vc ? [vc[0]!, vc[1]!] : (uvOf[material] ?? flatUv(lin));
    out.set(
      [
        -p[0],
        p[2],
        p[1],
        -q[0],
        q[2],
        q[1],
        L !== null ? pictureMaterial(L, m.materials[material]?.wrap) : vc ? VERTEX_COLOUR_MATERIAL : FLAT_MATERIAL,
        // (a vertex colour's blue; else the material's alpha word — vertex-coloured materials drawn opaque)
        (vc ? vc[2]! : (wordOf[material] ?? 1)) + 8 * (group?.[v] ?? 0),
        uv[0]!,
        uv[1]!,
      ],
      dst * SHIP_FLOATS,
    );
  };
  for (let v = 0; v < n; v++) put(v, v, Math.max(0, matOf[v]!));
  for (let k = 0; k < extra.length; k += 2) put(n + k / 2, extra[k]!, extra[k + 1]!);
  if (mirror)
    for (let k = 0; k + 2 < idx.length; k += 3) {
      const b = idx[k + 1]!;
      idx[k + 1] = idx[k + 2]!;
      idx[k + 2] = b;
    }
  // (each vertex made: the model's vertex it copies — the foot's band by it)
  const srcOf = (i: number) => (i < n ? i : extra[2 * (i - n)]!);
  const withFoot = (verts: Float32Array, idx: Uint32Array, src: (i: number) => number): ShipVertsCore => {
    const foot: number[] = [];
    const count = verts.length / SHIP_FLOATS;
    for (let i = 0; i < count; i++) if (band[src(i)]) foot.push(i);
    const footY = new Float32Array(foot.length);
    foot.forEach((i, k) => (footY[k] = verts[i * SHIP_FLOATS + 1]!));
    return { verts, idx, foot: Uint32Array.from(foot), footY };
  };
  // two-sided materials: their triangles again, reversed, on copies of their vertices with the normals turned — but for their
  // closed pieces (whose backs are never seen: a beam, a box — the Eiffel Tower's lattice, 99 % of its edges paired)
  const two = m.groups.filter((g) => m.materials[g.material]?.twoSided);
  if (!two.length) return withFoot(out, idx, srcOf);
  const back = new Map<number, number>();
  const backIdx: number[] = [];
  let count = out.length / SHIP_FLOATS;
  for (const g of two) {
    const closed = closedTriangles(m.pos, m.idx, g.start, g.count);
    for (let k = g.start; k + 2 < g.start + g.count; k += 3) {
      if (closed[(k - g.start) / 3]) continue;
      for (const j of [0, 2, 1]) {
        const v = idx[k + j]!;
        let c = back.get(v);
        if (c === undefined) back.set(v, (c = count++));
        backIdx.push(c);
      }
    }
  }
  const all = new Float32Array(count * SHIP_FLOATS);
  all.set(out);
  const backOf = new Uint32Array(count);
  const made = out.length / SHIP_FLOATS;
  for (const [v, c] of back) {
    all.set(out.subarray(v * SHIP_FLOATS, (v + 1) * SHIP_FLOATS), c * SHIP_FLOATS);
    for (let j = 3; j < 6; j++) all[c * SHIP_FLOATS + j] = -all[c * SHIP_FLOATS + j]!;
    backOf[c] = v;
  }
  const allIdx = new Uint32Array(idx.length + backIdx.length);
  allIdx.set(idx);
  allIdx.set(backIdx, idx.length);
  return withFoot(all, allIdx, (i) => srcOf(i < made ? i : backOf[i]!));
}

/**
 * Which triangles of a run (`count` indices from `start`) belong to a closed piece: its vertices welded by position, a piece the
 * triangles joined across a shared edge (not across a vertex alone: two beams touching at a corner stay two), closed when its
 * edges are met once each way (a watertight surface, consistently wound — its inside never seen) but for at most `openShare` of
 * them (a small hole: the inside seen only through it — the Eiffel Tower's beams, 279 000 of its triangles in pieces with < 1 %
 * of their edges free). 1 a triangle of a closed piece. An open sheet, a piece more open, a piece with an edge wound the same way
 * twice (a face turned inside out): 0.
 */
export const CLOSED_OPEN_SHARE = 0.05;
export function closedTriangles(
  pos: Float32Array,
  idx: Uint32Array,
  start: number,
  count: number,
  openShare = CLOSED_OPEN_SHARE,
): Uint8Array {
  const nt = Math.floor(count / 3);
  const out = new Uint8Array(nt);
  if (!nt) return out;
  // the vertices welded by their position's bits (an open-addressed table)
  const bits = new Uint32Array(pos.buffer, pos.byteOffset, pos.length);
  const nv = pos.length / 3;
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, nv * 2)));
  const table = new Int32Array(size).fill(-1);
  const weld = new Int32Array(nv).fill(-1);
  const wid = (v: number) => {
    if (weld[v]! >= 0) return weld[v]!;
    const x = bits[3 * v]!,
      y = bits[3 * v + 1]!,
      z = bits[3 * v + 2]!;
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const o = table[h]!;
      if (o < 0) {
        table[h] = v;
        return (weld[v] = v);
      }
      if (bits[3 * o] === x && bits[3 * o + 1] === y && bits[3 * o + 2] === z) return (weld[v] = o);
      h = (h + 1) & (size - 1);
    }
  };
  const tw = new Int32Array(nt * 3);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) tw[3 * t + k] = wid(idx[start + 3 * t + k]!);
  // each directed edge (a · nv + b): how often met; each edge either way: its first triangle
  const directed = new Map<number, number>();
  const first = new Map<number, number>();
  // the pieces: triangles joined across a shared edge (union-find)
  const parent = new Int32Array(nt).map((_, i) => i);
  const find = (a: number) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]!]!;
    return a;
  };
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = tw[3 * t + k]!,
        b = tw[3 * t + ((k + 1) % 3)]!;
      const e = a * nv + b;
      directed.set(e, (directed.get(e) ?? 0) + 1);
      const u = Math.min(a, b) * nv + Math.max(a, b);
      const f = first.get(u);
      if (f === undefined) first.set(u, t);
      else {
        const x = find(t),
          y = find(f);
        if (x !== y) parent[y] = x;
      }
    }
  // each piece's edges, those free (not met once each way), and whether one is wound the same way twice
  const edges = new Int32Array(nt),
    free = new Int32Array(nt),
    turned = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const r = find(t);
    for (let k = 0; k < 3; k++) {
      const a = tw[3 * t + k]!,
        b = tw[3 * t + ((k + 1) % 3)]!;
      edges[r]!++;
      const self = directed.get(a * nv + b)!,
        back = directed.get(b * nv + a) ?? 0;
      if (a === b || self !== 1 || back !== 1) free[r]!++;
      if (a !== b && self === 2 && back === 0) turned[r] = 1;
    }
  }
  for (let t = 0; t < nt; t++) {
    const r = find(t);
    out[t] = !turned[r] && free[r]! <= openShare * edges[r]! ? 1 : 0;
  }
  return out;
}

/**
 * An extruded KML polygon (extrude 1 with a height): its walls from the ground (`groundAt` [m], each corner's, in the same
 * datum as `top`) — `skirt` [m] under it — to its top, its roof triangulated (holes kept), in east, north, up [m] about its first
 * corner — then in the craft's layout, its colour flat. `corners` [east, north] [m] of the outer ring then its holes; `top` each
 * corner's height.
 */
export function extrudedVerts(
  rings: [number, number][][],
  top: number[][],
  groundAt: (ring: number, k: number) => number,
  colour: readonly number[],
  skirt = 0,
): { verts: Float32Array; idx: Uint32Array } {
  const V: number[] = [];
  const I: number[] = [];
  const uv = flatUv(colour);
  const vert = (e: number, n: number, u: number, ne: number, nn: number, nu: number) => {
    V.push(-e, u, n, -ne, nu, nn, FLAT_MATERIAL, 1, uv[0], uv[1]);
    return V.length / SHIP_FLOATS - 1;
  };
  rings.forEach((r, ri) => {
    const ring = r.length > 1 && r[0]![0] === r[r.length - 1]![0] && r[0]![1] === r[r.length - 1]![1] ? r.slice(0, -1) : r;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k]!,
        b = ring[(k + 1) % ring.length]!;
      const ta = top[ri]![k]!,
        tb = top[ri]![(k + 1) % ring.length]!;
      const ga = groundAt(ri, k),
        gb = groundAt(ri, (k + 1) % ring.length);
      if (ta <= ga && tb <= gb) continue;
      // (a wall seen from both sides — a ring's orientation is not to be trusted —: drawn twice, back to back, each with its
      // own normal)
      const ex = b[0] - a[0],
        ey = b[1] - a[1];
      const l = Math.hypot(ex, ey) || 1;
      for (const s of [1, -1]) {
        const nx = (s * ey) / l,
          ny = (-s * ex) / l;
        const v0 = vert(a[0], a[1], ga - skirt, nx, ny, 0),
          v1 = vert(b[0], b[1], gb - skirt, nx, ny, 0),
          v2 = vert(b[0], b[1], tb, nx, ny, 0),
          v3 = vert(a[0], a[1], ta, nx, ny, 0);
        if (s > 0) I.push(v0, v1, v2, v0, v2, v3);
        else I.push(v0, v2, v1, v0, v3, v2);
      }
    }
  });
  // the roof
  const t = earcut(rings.map((r) => r.map((p) => [p[0], p[1]] as [number, number])));
  const flat = top.flatMap((r, ri) => {
    const ring = rings[ri]!;
    const closed = ring.length > 1 && ring[0]![0] === ring[ring.length - 1]![0] && ring[0]![1] === ring[ring.length - 1]![1];
    return closed ? r.slice(0, -1) : r;
  });
  const base = V.length / SHIP_FLOATS;
  t.points.forEach((p, i) => vert(p[0], p[1], flat[i] ?? flat[0] ?? 0, 0, 0, 1));
  for (let k = 0; k < t.triangles.length; k += 3) I.push(base + t.triangles[k]!, base + t.triangles[k + 1]!, base + t.triangles[k + 2]!);
  return { verts: new Float32Array(V), idx: new Uint32Array(I) };
}

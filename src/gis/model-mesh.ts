// The GIS viewer's 3D objects as the craft's pass draws them (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, first lot): an imported
// mesh (mesh.ts — east, north, up [m] at its Location, posed by its KML Orientation and Scale) or an extruded KML polygon
// turned into the traffic's common vertex layout (ship.ts setDynamicMesh: position, normal, material, ambient occlusion,
// UV — 10 floats) in the instance's frame (x left, y up, z forward: forward the north, left the west), each material's flat
// colour (material 90: its sRGB bytes packed in the UV — ship.wgsl) — a picture's mean colour times the base colour until
// the pictures themselves are drawn (a later lot). So the objects are lit, shadowed, put in the scene's depth, its motion
// and its air as the traffic's are; no pass of their own. Pure.

import { earcut } from "../system/earcut";
import { SKIRT_M } from "../system/mesh-cells";
import { type GisMesh, type ModelPose, posePoint } from "./mesh";

/** the layout's floats a vertex (ship.ts STRIDE) */
export const SHIP_FLOATS = 10;
/** the flat colours' material (ship.wgsl case 90) */
export const FLAT_MATERIAL = 90;
/** a picture's material: 200 + its layer in the GIS array (ship.wgsl, ship.ts gisPicture) */
export const PICTURE_MATERIAL = 200;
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
 * has a layer (`layer[image]`) drawn with it (material 200 + layer, the mesh's own UVs — the base colour not applied: most are
 * white over a picture); any other flat, its base colour times `mean[image]` (a picture's mean linear colour; none: white). Its
 * triangles' winding kept (the frame's change x = −east, z = north is a rotation).
 *
 * `ground(east, north)`: the ground's height there over the model's origin [m] — given, a model standing on its origin (its
 * lowest within FOOT_NEAR_M of it) has its foot's vertices lowered to FOOT_SKIRT_M under the ground at their own place, when
 * that is lower: its walls reach a slope's low side and the relief as drawn (a picture on them stretched over that height).
 */
export function shipVerts(
  m: GisMesh,
  pose: ModelPose,
  mean: (image: number) => readonly number[] | null = () => null,
  layer: (image: number) => number | null = () => null,
  ground?: (east: number, north: number) => number,
): { verts: Float32Array; idx: Uint32Array } {
  const n = m.pos.length / 3;
  // (the posed positions; the foot's lowered)
  const posed = new Float64Array(n * 3);
  let low = Infinity;
  for (let v = 0; v < n; v++) {
    const p = posePoint([m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!], pose);
    posed.set(p, v * 3);
    low = Math.min(low, p[2]);
  }
  if (ground && Math.abs(low) <= FOOT_NEAR_M)
    for (let v = 0; v < n; v++)
      if (posed[v * 3 + 2]! <= low + FOOT_BAND_M)
        posed[v * 3 + 2] = Math.min(posed[v * 3 + 2]!, ground(posed[v * 3]!, posed[v * 3 + 1]!) - FOOT_SKIRT_M);
  const verts = new Float32Array(n * SHIP_FLOATS);
  const uvOf = m.materials.map((mt) => {
    const c = mt.image !== undefined ? mean(mt.image) : null;
    return flatUv(c ? [mt.colour[0] * c[0]!, mt.colour[1] * c[1]!, mt.colour[2] * c[2]!] : mt.colour);
  });
  const layerOf = m.materials.map((mt) => (mt.image !== undefined ? layer(mt.image) : null));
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
    // (normals turned only: no scale — a non-uniform one bends them a little; the shading's lighting only)
    const q = posePoint([m.nrm[v * 3]!, m.nrm[v * 3 + 1]!, m.nrm[v * 3 + 2]!], { ...pose, scale: [1, 1, 1] });
    const L = layerOf[material] ?? null;
    const uv = L !== null ? [m.uv[v * 2]!, m.uv[v * 2 + 1]!] : (uvOf[material] ?? flatUv([0.8, 0.8, 0.8]));
    out.set(
      [-p[0], p[2], p[1], -q[0], q[2], q[1], L !== null ? PICTURE_MATERIAL + L : FLAT_MATERIAL, 1, uv[0]!, uv[1]!],
      dst * SHIP_FLOATS,
    );
  };
  for (let v = 0; v < n; v++) put(v, v, Math.max(0, matOf[v]!));
  for (let k = 0; k < extra.length; k += 2) put(n + k / 2, extra[k]!, extra[k + 1]!);
  return { verts: out, idx };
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

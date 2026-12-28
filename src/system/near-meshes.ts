// PLAN-J8 J8-8 lot (2) — the near buildings drawn from their mesh cells (docs/PLAN-J8-BATIMENTS.md §8 J8-8; the format kerr-mesh-v1,
// mesh-cells.ts — the approaches session's lot (1)): the mesh cells within NEAR_MESH_REACH_M of the eye asked of the mesh pool
// (cell-workers.ts meshPool), the nearest first (building-layer.ts cellPriority); each cell's vertices and triangles put into a GPU
// reserve by blocks (scenery-raster.ts nearInit: NEAR_VERT_BLOCK vertices, NEAR_TRI_BLOCK triangles), its frame in the scene's
// written (building-layer.ts cellFrameInScene), each building set on the relief drawn — the lowest of five samples under its
// footprint (its corners and centre: the renderer's groundBare) — when its cell becomes resident, and again where the relief near the
// eye has come finer (settle) — (the format's heights are over the building's foot, its walls from SKIRT_M under it). Drawn by SceneryRaster (nearCellVs → meshFs: the building mesh's code).
// The far layer leaves those cells to it (building-far.ts setHidden). First step of lot (2): the triangles drawn with the generic near
// material (no leaf); the records (rasterBuilding's exact faces and windows) next — lot (2b); the contacts and shadows lot (3); the
// near scene without buildings lot (4). A lever (renderer.nearCellsOn), off until those are in.
import { CELL_Z, cellKey, cellOf, fromCell, MESH_NEAR_M, toCell } from "./building-cells";
import { maskedBuildings } from "./building-masks";
import { cellFrameInScene, cellPriority, type EyeState } from "./building-layer";
import type { CellPool, CellPrepared, CellWant } from "./cell-pool";
import { MeshCellFlag, type MeshCellHeader, meshViews, readMeshBuilding, readMeshHeader, SKIRT_M } from "./mesh-cells";
import { sceneryFrame } from "./scenery-data";
import { NEAR_REC_BLOCK, NEAR_REGION_MARK, NEAR_TRI_BLOCK, NEAR_VERT_BLOCK, type SceneryRaster } from "./scenery-raster";

/** the cells asked round the eye [m] — the « full mesh » distance (building-cells.ts MESH_NEAR_M) and a margin for the turn ahead */
export const NEAR_MESH_REACH_M = MESH_NEAR_M + 500;
/** the reserve's bytes: its vertices' and triangles' (16 bytes each) — ~55 MB resident within 2 km in central Paris, estimated
 *  (PLAN-J8 J8-8, the lot (1) measure) */
export const NEAR_MESH_BUDGET_BYTES = 128 * 1024 * 1024;
/** the cells' frames held at once */
export const NEAR_MESH_SLOTS = 256;
/** the page's time the cells' arrival takes at most a frame [ms] (their ground sampled, their upload) */
export const NEAR_PUT_MS = 3;
/** lot (2b): the region past the scene's bytes in the scenery buffer (scenery.ts setRegion) — the cells' frames, their record blocks'
 *  table, their records (packScenery's, in the cell's frame, heights over the ellipsoid) — read by the tracer's near material
 *  (trace.wgsl rasterBuilding, nearCellFrame) as the scene's own: ~26 MB of records within 2 km in central Paris (the lot (1) measure) */
export const NEAR_REGION_BYTES = 48 * 1024 * 1024;
/** a triangle without a record (no region): its leaf 0 — the generic near material */
export const NO_RECORD = 0xffffffff;

/** (25 Nov 2026 — the water's mirror of the near buildings: PROBLEMES « les reflets de la Seine ») the cells whose index the mirror walks,
 *  at most (the list's vec4s: its count, then a vec4 a cell — its ball in the scene's frame: centre, w its slot · 4096 + its radius [m]
 *  rounded up —: the walk leaves at one read the cells the ray does not cross) */
export const NEAR_MIRROR_CELLS = 64;
/** the indexes' share of the region [vec4s] (12 MiB: the 19 cells about Grenelle 255 865 vec4s, the 24 about Alexandre III 436 605 —
 *  ~13 500–18 000 a cell, measured 25 Nov 2026; a cell whose index does not fit is not mirrored) */
export const NEAR_MIRROR_VEC4S = 786432;
/** an index's bins [m] (the walker's contact bins' size — CONTACT_BIN_M) */
export const MIRROR_BIN_M = 32;

/** the region's layout [vec4s from its start]: the frames (each slot's: its origin — w its mirror index's vec4, 0 none —, east,
 *  north, up), the mirror's list (right after the frames: trace.wgsl nearMirror finds it there), the mirror's indexes, the table (a u32
 *  a record block), the records; the last vec4 the tail */
export function nearRegionLayout(vec4s: number) {
  const frames = 0;
  const list = NEAR_MESH_SLOTS * 4;
  const index = list + 1 + NEAR_MIRROR_CELLS;
  const table = index + NEAR_MIRROR_VEC4S;
  const blocks = Math.max(0, Math.floor((vec4s - table - 1) / (NEAR_REC_BLOCK + 0.25)));
  const records = table + Math.ceil(blocks / 4);
  return { frames, list, index, table, records, blocks, tail: vec4s - 1 };
}

/**
 * (25 Nov 2026 — PROBLEMES « les reflets de la Seine », the per-cell index designed in revue F) A cell's buildings for the water's mirror
 * (trace.wgsl nearMirror): its leaves' boxes binned on a grid of MIRROR_BIN_M over its frame (east, north from its origin), each leaf in
 * every bin its box touches. The vec4s: [i0, j0, nx, ny] the grid; [bin, binsAt, entriesAt, top — the cell's highest top]; the bins
 * from binsAt, a vec4 each (start, count — in entries —, its leaves' highest top, 0: the walk leaves a bin, then the cell, the mirrored
 * ray has risen over — 25 Nov 2026, the cost); the entries from entriesAt, two vec4s each: [min east, min north, max east, max north], [bottom, top, its
 * record's place in the scenery buffer (u32 bits: `recordAt(o)` from the leaf's first vec4 in `rec`), 0]. Null: no leaf.
 */
export function cellMirrorIndex(
  buf: ArrayBuffer,
  rec: Float32Array,
  recordAt: (o: number) => number,
  masked: Uint8Array | null = null,
): Float32Array | null {
  const h = readMeshHeader(buf);
  if (!h) return null;
  const leaves: { o: number; box: [number, number, number, number]; lo: number; hi: number }[] = [];
  for (let r = 0; r < h.buildings; r++) {
    // (a building under an imported object — building-masks.ts —: not mirrored)
    if (masked?.[r]) continue;
    const b = readMeshBuilding(buf, r);
    let o = b.firstRecord;
    for (let l = 0; l < b.records && o < h.records; l++) {
      const base = 4 * o,
        count = Math.round(rec[base + 2]!);
      const np = (Math.floor(rec[base + 11]!) >> 14) & 15;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (let e = 0; e < count; e++) {
        for (const k of [0, 2]) {
          const x = rec[base + 12 + 4 * e + k]!,
            y = rec[base + 13 + 4 * e + k]!;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
      if (count > 0 && Number.isFinite(minX)) leaves.push({ o, box: [minX, minY, maxX, maxY], lo: rec[base]!, hi: rec[base + 1]! });
      o += 4 + count + np;
    }
  }
  if (!leaves.length) return null;
  const B = MIRROR_BIN_M;
  let i0 = Infinity,
    j0 = Infinity,
    i1 = -Infinity,
    j1 = -Infinity;
  for (const L of leaves) {
    i0 = Math.min(i0, Math.floor(L.box[0] / B));
    j0 = Math.min(j0, Math.floor(L.box[1] / B));
    i1 = Math.max(i1, Math.floor(L.box[2] / B));
    j1 = Math.max(j1, Math.floor(L.box[3] / B));
  }
  const nx = i1 - i0 + 1,
    ny = j1 - j0 + 1;
  const bins: number[][] = Array.from({ length: nx * ny }, () => []);
  leaves.forEach((L, k) => {
    for (let j = Math.floor(L.box[1] / B); j <= Math.floor(L.box[3] / B); j++)
      for (let i = Math.floor(L.box[0] / B); i <= Math.floor(L.box[2] / B); i++) bins[(j - j0) * nx + (i - i0)]!.push(k);
  });
  const entries = bins.reduce((s, b) => s + b.length, 0);
  const binsAt = 2;
  const entriesAt = binsAt + nx * ny;
  const out = new Float32Array(4 * (entriesAt + 2 * entries));
  const u = new Uint32Array(out.buffer);
  const top = leaves.reduce((m, L) => Math.max(m, L.hi), -Infinity);
  out.set([i0, j0, nx, ny, B, binsAt, entriesAt, top], 0);
  let e = 0;
  bins.forEach((list, b) => {
    out[4 * (binsAt + b)] = e;
    out[4 * (binsAt + b) + 1] = list.length;
    out[4 * (binsAt + b) + 2] = list.length ? list.reduce((m, k) => Math.max(m, leaves[k]!.hi), -Infinity) : -1e9;
    for (const k of list) {
      const L = leaves[k]!;
      const at = 4 * (entriesAt + 2 * e);
      out.set(L.box, at);
      out[at + 4] = L.lo;
      out[at + 5] = L.hi;
      u[at + 6] = recordAt(L.o) >>> 0;
      e++;
    }
  });
  return out;
}

/** (25 Nov 2026) a cell's mirror index's ball in its frame (east, north, up from its origin): its grid's box from the lowest bottom to
 *  the highest top — [centre east, north, up, radius] */
export function mirrorBall(idx: Float32Array): [number, number, number, number] {
  const [i0, j0, nx, ny, B, , entriesAt, top] = Array.from(idx.subarray(0, 8)) as number[];
  let lo = Infinity;
  for (let at = 4 * entriesAt!; at < idx.length; at += 8) lo = Math.min(lo, idx[at + 4]!);
  if (!Number.isFinite(lo)) lo = top!;
  const hx = (nx! * B!) / 2,
    hy = (ny! * B!) / 2,
    hz = (top! - lo) / 2;
  return [i0! * B! + hx, j0! * B! + hy, lo + hz, Math.hypot(hx, hy, hz)];
}

/** (25 Nov 2026) ranges of the mirror's indexes, first fit (a cell's index whole — the shader walks it contiguous) */
class RangePool {
  private free: [number, number][];
  constructor(size: number) {
    this.free = [[0, size]];
  }
  alloc(n: number): number | null {
    for (let k = 0; k < this.free.length; k++) {
      const [at, len] = this.free[k]!;
      if (len < n) continue;
      if (len === n) this.free.splice(k, 1);
      else this.free[k] = [at + n, len - n];
      return at;
    }
    return null;
  }
  release(at: number, n: number) {
    this.free.push([at, n]);
    this.free.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const r of this.free) {
      const last = merged[merged.length - 1];
      if (last && last[0] + last[1] === r[0]) last[1] += r[1];
      else merged.push([r[0], r[1]]);
    }
    this.free = merged;
  }
  get freeVec4s() {
    return this.free.reduce((s, r) => s + r[1], 0);
  }
}

/**
 * A cell's records for the region (packScenery's leaves — mesh-cells.ts's records section, copied), each building's heights lifted by
 * its ground (`grounds[rank]`, m over the ellipsoid): a leaf's bottom and top (its first vec4's x, y), its walls' top (its roof
 * colour's w), its roof planes' heights (their z) — its leaves walked from the identity table (a leaf: 4 + edges + planes vec4s).
 */
export function nearCellRecords(buf: ArrayBuffer, grounds: ArrayLike<number>): Float32Array {
  const h = readMeshHeader(buf)!;
  const rec = new Float32Array(meshViews(buf, h).records);
  for (let r = 0; r < h.buildings; r++) {
    const b = readMeshBuilding(buf, r);
    const g = grounds[r] ?? 0;
    let o = b.firstRecord;
    for (let l = 0; l < b.records && o < h.records; l++) {
      const count = Math.round(rec[4 * o + 2]!);
      const np = (Math.floor(rec[4 * (o + 2) + 3]!) >> 14) & 15;
      // Ground skirts use the extra depth. Preserve the raised part's -1 (no skirt).
      if (np && rec[4 * o] === -SKIRT_M) rec[4 * (o + 4 + count) + 3] = SKIRT_M - 1;
      rec[4 * o]! += g;
      rec[4 * o + 1]! += g;
      rec[4 * (o + 3 + count) + 3]! += g;
      for (let k = 0; k < np; k++) rec[4 * (o + 4 + count + k) + 2]! += g;
      o += 4 + count + np;
    }
  }
  return rec;
}

/**
 * Where a cell's records are cut into the region's blocks: block b holds those from cuts[b] to cuts[b + 1], a leaf's never across two.
 * The shader reads a leaf's straight through (trace.wgsl buildingFaceAt, nearMirror) and a cell's blocks are not neighbours once cells
 * have come and gone: a leaf across two of them took its walls' or its roof's colour from another cell's numbers — a building glowing
 * green, magenta, yellow or blue by day (PROBLEMES BAT-EMISSIF, 28 Dec 2026: 4 leaves of 72 388 over Toulouse). A leaf longer than a
 * block, in `long`, is drawn without its record.
 */
export function recordCuts(buf: ArrayBuffer): { cuts: number[]; long: Set<number> } {
  const h = readMeshHeader(buf)!;
  const rec = meshViews(buf, h).records;
  const cuts = [0],
    long = new Set<number>();
  for (let r = 0; r < h.buildings; r++) {
    const b = readMeshBuilding(buf, r);
    let o = b.firstRecord;
    for (let l = 0; l < b.records && o < h.records; l++) {
      const end = o + 4 + Math.round(rec[4 * o + 2]!) + ((Math.floor(rec[4 * (o + 2) + 3]!) >> 14) & 15);
      if (end - cuts[cuts.length - 1]! > NEAR_REC_BLOCK && o > cuts[cuts.length - 1]!) cuts.push(o);
      if (end - o > NEAR_REC_BLOCK) long.add(o);
      while (end - cuts[cuts.length - 1]! > NEAR_REC_BLOCK) cuts.push(cuts[cuts.length - 1]! + NEAR_REC_BLOCK);
      o = end;
    }
  }
  while (h.records - cuts[cuts.length - 1]! > NEAR_REC_BLOCK) cuts.push(cuts[cuts.length - 1]! + NEAR_REC_BLOCK);
  if (h.records > 0) cuts.push(h.records);
  return { cuts, long };
}
/** the block of a cell's record o (its place among the cell's blocks) */
export function blockOfRecord(cuts: readonly number[], o: number): number {
  let lo = 0,
    hi = cuts.length - 2;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (cuts[m]! <= o) lo = m;
    else hi = m - 1;
  }
  return lo;
}
/** a cell's record o in the region's records, through its blocks */
export function placeOfRecord(cuts: readonly number[], blocks: readonly number[], o: number): number {
  const b = blockOfRecord(cuts, o);
  return blocks[b]! * NEAR_REC_BLOCK + o - cuts[b]!;
}

/** (PLAN-GIS-VIEWER-AAA G5) a building's tint: its walls' and its roof's colours replaced (linear rgb 0…1; one alone: the other kept),
 *  for the J8 cell's generation it was chosen on (another generation: not drawn — its rank may name another building) */
export interface BuildingTint {
  wall?: readonly [number, number, number];
  roof?: readonly [number, number, number];
  generation?: number;
}

/** (G5) each building's records in its cell: the first [vec4, from the records' start], their vec4s, its leaves */
export function buildingSpans(buf: ArrayBuffer, rec: Float32Array): { firsts: Uint32Array; spans: Uint32Array; leaves: Uint16Array } {
  const h = readMeshHeader(buf)!;
  const firsts = new Uint32Array(h.buildings),
    spans = new Uint32Array(h.buildings),
    leaves = new Uint16Array(h.buildings);
  for (let r = 0; r < h.buildings; r++) {
    const b = readMeshBuilding(buf, r);
    let o = b.firstRecord;
    for (let l = 0; l < b.records && o < h.records; l++) {
      const count = Math.round(rec[4 * o + 2]!);
      const np = (Math.floor(rec[4 * (o + 2) + 3]!) >> 14) & 15;
      o += 4 + count + np;
    }
    firsts[r] = b.firstRecord;
    spans[r] = o - b.firstRecord;
    leaves[r] = b.records;
  }
  return { firsts, spans, leaves };
}

/**
 * (G5) A building's tinted vec4s: each leaf's walls' colour (its third vec4: rgb, the packed word kept) and roof's (after its edges:
 * rgb, the eave kept) from `rec` with the tint's — [vec4 from the records' start, its four floats].
 */
export function tintedVec4s(rec: Float32Array, first: number, leaves: number, tint: BuildingTint): [number, Float32Array][] {
  const out: [number, Float32Array][] = [];
  let o = first;
  for (let l = 0; l < leaves && 4 * o < rec.length; l++) {
    const count = Math.round(rec[4 * o + 2]!);
    const np = (Math.floor(rec[4 * (o + 2) + 3]!) >> 14) & 15;
    for (const [at, c] of [
      [o + 2, tint.wall],
      [o + 3 + count, tint.roof],
    ] as const) {
      if (!c) continue;
      const v = rec.slice(4 * at, 4 * at + 4);
      v.set(c.slice(0, 3));
      out.push([at, v]);
    }
    o += 4 + count + np;
  }
  return out;
}

/** A pool of equal blocks: a cell's in whole blocks, the lowest free first. */
class BlockPool {
  private free: number[];
  constructor(readonly blocks: number) {
    this.free = Array.from({ length: blocks }, (_, i) => blocks - 1 - i);
  }
  get freeBlocks() {
    return this.free.length;
  }
  alloc(n: number): number[] | null {
    if (n > this.free.length) return null;
    return this.free.splice(this.free.length - n, n).reverse();
  }
  release(b: readonly number[]) {
    this.free.push(...b);
    this.free.sort((a, c) => c - a);
  }
}

/** lot (3): a cell's buildings for the walker's contacts — its records (heights set on the relief), its origin, its leaves by bins of
 *  CONTACT_BIN_M (each leaf's float index in `rec`) */
export const CONTACT_BIN_M = 32;
interface CellContact {
  rec: Float32Array;
  origin: { lat: number; lon: number };
  bins: Map<number, number[]>;
}
const binKey = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
/** a cell's contact: its leaves binned by their footprint's box (their edges) */
export function cellContact(buf: ArrayBuffer, rec: Float32Array, masked: Uint8Array | null = null): CellContact {
  const h = readMeshHeader(buf)!;
  const bins = new Map<number, number[]>();
  for (let r = 0; r < h.buildings; r++) {
    // (a building under an imported object — building-masks.ts —: not met)
    if (masked?.[r]) continue;
    const b = readMeshBuilding(buf, r);
    let o = b.firstRecord;
    for (let l = 0; l < b.records && o < h.records; l++) {
      const base = 4 * o,
        count = Math.round(rec[base + 2]!);
      const np = (Math.floor(rec[base + 11]!) >> 14) & 15;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (let e = 0; e < count; e++) {
        const x = rec[base + 12 + 4 * e]!,
          y = rec[base + 13 + 4 * e]!;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      if (count > 0)
        for (let i = Math.floor(minX / CONTACT_BIN_M); i <= Math.floor(maxX / CONTACT_BIN_M); i++)
          for (let j = Math.floor(minY / CONTACT_BIN_M); j <= Math.floor(maxY / CONTACT_BIN_M); j++) {
            const k = binKey(i, j);
            const list = bins.get(k);
            if (list) list.push(base);
            else bins.set(k, [base]);
          }
      o += 4 + count + np;
    }
  }
  return { rec, origin: { lat: h.originLat, lon: h.originLon }, bins };
}
/** is p (its cell's east, north [m]) within `radius` of the leaf's footprint (its edges at base + 12: the scene's records' — scenery-contact.ts) */
function inLeaf(f: Float32Array, base: number, px: number, py: number, radius: number) {
  let inside = false,
    edge = false;
  for (let i = base + 12; i < base + 12 + f[base + 2]! * 4; i += 4) {
    const x = f[i]!,
      y = f[i + 1]!,
      dx = f[i + 2]! - x,
      dy = f[i + 3]! - y;
    const t = Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1)));
    edge ||= (px - x - t * dx) ** 2 + (py - y - t * dy) ** 2 < radius * radius;
    if (y > py !== f[i + 3]! > py && px < x + ((py - y) * dx) / dy) inside = !inside;
  }
  return inside || edge;
}
/** a leaf's top over (x, y): its roof planes' least, its own top else (scenery-contact.ts topAt) */
function leafTop(f: Float32Array, base: number, x: number, y: number) {
  const top = f[base + 1]!;
  if (f[base + 3] !== 1) return top;
  const planes = (f[base + 11]! >>> 14) & 15,
    at = base + 12 + f[base + 2]! * 4 + 4;
  let z = top;
  for (let k = 0; k < planes; k++) z = Math.min(z, f[at + k * 4]! * x + f[at + k * 4 + 1]! * y + f[at + k * 4 + 2]!);
  return z;
}

/** the capsule at (east, north [m] in the cell's frame, hM over the ellipsoid) against a cell's buildings: blocked, its support */
export function contactIn(C: CellContact, east: number, north: number, hM: number, radius = 0.3, height = 1.8, step = 0.25) {
  let blocked = false,
    support = Number.NEGATIVE_INFINITY;
  const seen = new Set<number>();
  for (let bi = Math.floor((east - radius) / CONTACT_BIN_M); bi <= Math.floor((east + radius) / CONTACT_BIN_M); bi++)
    for (let bj = Math.floor((north - radius) / CONTACT_BIN_M); bj <= Math.floor((north + radius) / CONTACT_BIN_M); bj++)
      for (const base of C.bins.get(binKey(bi, bj)) ?? []) {
        if (seen.has(base)) continue;
        seen.add(base);
        if (!inLeaf(C.rec, base, east, north, radius)) continue;
        const bottom = C.rec[base]!,
          top = leafTop(C.rec, base, east, north);
        if (top <= hM + step && top >= hM - 2) support = Math.max(support, top - hM);
        else if (bottom < hM + height - 0.02 && top > hM + 0.02) blocked = true;
      }
  return { blocked, support };
}

interface Resident {
  x: number;
  y: number;
  /** its buildings' boxes and the ground each was put on, when [ms], its origin: to see the relief come finer under them (settle) */
  set?: { boxes: Float32Array; grounds: Float32Array; t: number; origin: { lat: number; lon: number } };
  slot: number;
  vert: number[];
  tri: number[];
  rec: number[];
  records: number;
  buildings: number;
  triangles: number;
  /** lot (3): its buildings for the walker's contacts */
  contact?: CellContact;
  /** (25 Nov 2026) its index for the water's mirror in the region's indexes [vec4 from their start, length] */
  mirror?: { at: number; n: number; ball: [number, number, number, number] };
  /** its buildings left out under an imported object (building-masks.ts) */
  masked?: number;
  /** (G5) its J8 cell's generation and source (mesh-cells.ts header), its records as put (heights on the relief, untinted), each
   *  building's records (buildingSpans) — a leaf named back to its building, a tint written and taken off */
  generation?: number;
  source?: number;
  recs?: Float32Array;
  spans?: ReturnType<typeof buildingSpans>;
  /** its records' cuts into its blocks (recordCuts) */
  cuts?: readonly number[];
}

/** each building's box in its cell's frame (min east, min north, max east, max north; NaN: no vertex) — its ground's samples */
export function buildingBoxes(buf: ArrayBuffer, h: MeshCellHeader): Float32Array {
  const pos = meshViews(buf, h).positions;
  const out = new Float32Array(4 * h.buildings).fill(Number.NaN);
  for (let r = 0; r < h.buildings; r++) {
    const b = readMeshBuilding(buf, r);
    const end = r + 1 < h.buildings ? readMeshBuilding(buf, r + 1).firstVertex : h.vertices;
    if (end <= b.firstVertex) continue;
    let minE = Infinity,
      minN = Infinity,
      maxE = -Infinity,
      maxN = -Infinity;
    for (let i = b.firstVertex; i < end; i++) {
      minE = Math.min(minE, pos[3 * i]!);
      maxE = Math.max(maxE, pos[3 * i]!);
      minN = Math.min(minN, pos[3 * i + 1]!);
      maxN = Math.max(maxN, pos[3 * i + 1]!);
    }
    out.set([minE, minN, maxE, maxN], 4 * r);
  }
  return out;
}

/**
 * A cell's vertices for the GPU (4 floats each: east, north, height over the ellipsoid, 0) and its triangles (4 u32 each: the pool's
 * vertex indices, its leaf's record — the format's tag), each building's vertices lifted by its ground (heights over its foot + the
 * relief drawn under it), the vertex indices mapped to the cell's vertex blocks. `groundOf(rank, minE, minN, maxE, maxN)`: a building's
 * ground [m over the ellipsoid] from its footprint's box in the cell's frame. `masked`: the buildings left out (under an imported
 * object — building-masks.ts): their triangles degenerate (their three corners one vertex — nothing drawn, in the image or the shadow).
 */
export function nearCellArrays(
  buf: ArrayBuffer,
  vertBlocks: readonly number[],
  groundOf: (rank: number, minE: number, minN: number, maxE: number, maxN: number) => number,
  recBlocks: readonly number[] | null = null,
  masked: Uint8Array | null = null,
): { pos: Float32Array; tris: Uint32Array; grounds: Float32Array } | null {
  const h = readMeshHeader(buf);
  if (!h) return null;
  const v = meshViews(buf, h);
  const pos = new Float32Array(h.vertices * 4);
  const grounds = new Float32Array(h.buildings);
  // (each vertex's building where some are masked)
  const hiddenVert = masked ? new Uint8Array(h.vertices) : null;
  for (let i = 0; i < h.vertices; i++) {
    pos[4 * i] = v.positions[3 * i]!;
    pos[4 * i + 1] = v.positions[3 * i + 1]!;
    pos[4 * i + 2] = v.positions[3 * i + 2]!;
  }
  for (let r = 0; r < h.buildings; r++) {
    const b = readMeshBuilding(buf, r);
    const end = r + 1 < h.buildings ? readMeshBuilding(buf, r + 1).firstVertex : h.vertices;
    if (end <= b.firstVertex) continue;
    let minE = Infinity,
      minN = Infinity,
      maxE = -Infinity,
      maxN = -Infinity;
    for (let i = b.firstVertex; i < end; i++) {
      minE = Math.min(minE, pos[4 * i]!);
      maxE = Math.max(maxE, pos[4 * i]!);
      minN = Math.min(minN, pos[4 * i + 1]!);
      maxN = Math.max(maxN, pos[4 * i + 1]!);
    }
    const g = groundOf(r, minE, minN, maxE, maxN);
    grounds[r] = g;
    for (let i = b.firstVertex; i < end; i++) pos[4 * i + 2]! += g;
    if (hiddenVert && masked![r]) hiddenVert.fill(1, b.firstVertex, end);
  }
  const at = (i: number) => vertBlocks[Math.floor(i / NEAR_VERT_BLOCK)]! * NEAR_VERT_BLOCK + (i % NEAR_VERT_BLOCK);
  const tris = new Uint32Array(h.triangles * 4);
  const plan = recBlocks ? recordCuts(buf) : null;
  for (let t = 0; t < h.triangles; t++) {
    tris[4 * t] = at(v.indices[3 * t]!);
    tris[4 * t + 1] = at(v.indices[3 * t + 1]!);
    tris[4 * t + 2] = at(v.indices[3 * t + 2]!);
    if (hiddenVert?.[v.indices[3 * t]!]) tris[4 * t + 1] = tris[4 * t + 2] = tris[4 * t]!;
    // (its leaf's record in the region's records — through the cell's record blocks; none without them)
    const tg = v.tags[t]!;
    tris[4 * t + 3] = plan && !plan.long.has(tg) ? placeOfRecord(plan.cuts, recBlocks!, tg) : NO_RECORD;
  }
  return { pos, tris, grounds };
}

/** the buildings whose ground is looked at again (settle): a few of those about the eye — the survey's fine relief is there alone —, one
 *  cell each SETTLE_MS, a cell put again SETTLE_AGAIN_MS apart at least */
const MARKS = 10;
const SETTLE_NEAR_M = 500;
const SETTLE_MS = 150;
const SETTLE_AGAIN_MS = 4000;
/** two of them moved by this much [m], the cell put again; in a fast flight (over SETTLE_FAST m/s) by the second alone */
const SETTLE_M = 0.6;
const SETTLE_FAST_M = 2.5;
const SETTLE_FAST = 60;
/** a building's ground: the lowest of its box's corners and centre on the relief drawn — no wall standing over a slope's foot */
function groundUnder(g: (lat: number, lon: number) => number, origin: { lat: number; lon: number }, b: ArrayLike<number>, at: number) {
  const x0 = b[at]!,
    y0 = b[at + 1]!,
    x1 = b[at + 2]!,
    y1 = b[at + 3]!;
  let lo = Infinity;
  for (const [e, n] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
    [(x0 + x1) / 2, (y0 + y1) / 2],
  ] as const) {
    const p = fromCell(origin, e, n);
    lo = Math.min(lo, g(p.lat, p.lon));
  }
  return lo;
}

export class NearMeshes {
  private vertPool: BlockPool;
  private triPool: BlockPool;
  private residents = new Map<string, Resident>();
  /** (PLAN-J8 §0 criterion 1, the drawn side) the cells drawn here: resident and put */
  drawnCells(): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    for (const r of this.residents.values()) if (r.slot >= 0) out.push({ x: r.x, y: r.y });
    return out;
  }
  private freeSlots = Array.from({ length: NEAR_MESH_SLOTS }, (_, i) => NEAR_MESH_SLOTS - 1 - i);
  private wanted = new Map<string, CellWant>();
  private wantedAt: { lat: number; lon: number; heading: number; t: number } | null = null;
  private sceneKey = "";
  private frame: ReturnType<typeof sceneryFrame> | null = null;
  private unlisten: (() => void) | null = null;
  private initing = false;
  readonly counts = {
    handed: 0,
    put: 0,
    evicted: 0,
    refused: 0,
    empty: 0,
    buildings: 0,
    triangles: 0,
    records: 0,
    groundMs: 0,
    settled: 0,
  };
  /** the ground as drawn at a place [°] → its height over the ellipsoid [m] (the renderer's: groundBare) */
  groundAt: ((lat: number, lon: number) => number) | null = null;
  /** lot (2b): the scenery buffer's region (its first vec4, its bytes — scenery.ts region) and how to write into it [vec4 from its
   *  start]; null: none — the triangles drawn without their records (the generic near material) */
  region: (() => { base: number; bytes: number } | null) | null = null;
  writeRegion: ((at: number, data: Float32Array | Uint32Array) => void) | null = null;
  private layout: (ReturnType<typeof nearRegionLayout> & { base: number }) | null = null;
  private recPool: BlockPool | null = null;
  private mirrorPool: RangePool | null = null;
  private mirrorWanted = true;
  /** (25 Nov 2026 — a lever, the ABBA's) the water's mirror of the near buildings (trace.wgsl nearMirror): off, its list empty — the
   *  shader walks no cell */
  get mirrorOn() {
    return this.mirrorWanted;
  }
  set mirrorOn(on: boolean) {
    this.mirrorWanted = on;
    this.writeMirrorList();
  }

  constructor(
    private raster: SceneryRaster,
    private cells: () => CellPool,
    budgetBytes = NEAR_MESH_BUDGET_BYTES,
  ) {
    // (the budget shared: a third the vertices', two thirds the triangles' — a building's ~2 triangles a vertex)
    this.vertPool = new BlockPool(Math.max(1, Math.floor(budgetBytes / 3 / (NEAR_VERT_BLOCK * 16))));
    this.triPool = new BlockPool(Math.max(1, Math.floor((budgetBytes * 2) / 3 / (NEAR_TRI_BLOCK * 16))));
  }

  /** lot (2b): the scenery buffer made again (its region lost or moved): every cell let go — asked again, from the mesh pool's cache —,
   *  the region's layout taken anew */
  regionChanged() {
    for (const key of [...this.residents.keys()]) this.evict(key);
    if (this.job) this.cells().forget(this.job.c.x, this.job.c.y);
    for (const c of this.queue) this.cells().forget(c.x, c.y);
    this.job = null;
    this.queue = [];
    this.layout = null;
    this.recPool = null;
    this.mirrorPool = null;
  }
  /** the region's layout (made once it is there: its tail written — the tracer and the raster read it) */
  private regionReady(): boolean {
    if (this.layout) return true;
    const r = this.region?.();
    if (!r || !this.writeRegion) return false;
    const L = nearRegionLayout(r.bytes / 16);
    if (L.blocks <= 0) return false;
    this.layout = { ...L, base: r.base };
    this.recPool = new BlockPool(L.blocks);
    this.mirrorPool = new RangePool(NEAR_MIRROR_VEC4S);
    this.writeRegion(L.tail, new Float32Array([NEAR_REGION_MARK, r.base + L.frames, r.base + L.table, r.base + L.records]));
    return true;
  }
  /** the masks under imported objects changed (building-masks.ts): the resident cells they touch let go — asked again, put with the
   *  masks now (from the mesh pool's cache) */
  remask(keys: ReadonlySet<string>) {
    for (const k of keys) if (this.residents.has(k)) this.evict(k);
  }
  /** the buildings left out under imported objects in the resident cells */
  maskedCount(): number {
    let n = 0;
    for (const r of this.residents.values()) n += r.masked ?? 0;
    return n;
  }
  /** the cells resident with buildings drawn (their keys: the far layer leaves them — building-far.ts setHidden) */
  residentKeys(): Set<string> {
    const s = new Set<string>();
    for (const [k, r] of this.residents) if (r.slot >= 0) s.add(k);
    return s;
  }

  /** each frame: the eye (null: away), the drawn scene's centre (its frame) */
  update(eye: EyeState | null, scene: { lat: number; lon: number } | null, now: number) {
    if (!this.raster.nearReady) {
      if (!this.initing) {
        this.initing = true;
        void this.raster.nearInit(this.vertPool.blocks, this.triPool.blocks, NEAR_MESH_SLOTS).then(() => {
          this.unlisten = this.cells().listen((c) => this.put(c));
        });
      }
      return;
    }
    const key = scene ? `${scene.lat.toFixed(6)}:${scene.lon.toFixed(6)}` : "";
    if (key !== this.sceneKey) {
      this.sceneKey = key;
      this.frame = scene ? sceneryFrame(scene.lat, scene.lon) : null;
      if (this.frame) for (const r of this.residents.values()) if (r.slot >= 0) this.writeFrame(r);
      // (the mirror's balls are in the scene's frame)
      this.writeMirrorList();
    }
    this.raster.nearOn = !!this.frame;
    // (the region there: the cells put before it — drawn without their records — let go once, put again with them)
    if (!this.layout && this.regionReady()) for (const key of [...this.residents.keys()]) this.evict(key);
    this.putClock = now;
    this.pump();
    if (now - this.settledAt > SETTLE_MS) {
      this.settledAt = now;
      if (eye) this.settle(eye, now);
    }
    if (!eye) return;
    const w = this.wantedAt;
    const cosL = Math.cos((eye.lat * Math.PI) / 180);
    const moved = !w || Math.hypot((eye.lat - w.lat) * 111320, (eye.lon - w.lon) * 111320 * cosL) > 200;
    if (moved || now - (w?.t ?? 0) > 2000) {
      this.wantedAt = { lat: eye.lat, lon: eye.lon, heading: eye.heading, t: now };
      this.want(eye);
    }
  }

  /** the resident cells whose ground has moved, asked again: drawn as they are until put anew */
  private loose = new Set<string>();
  private settledAt = 0;
  /** the last update's clock [ms] */
  private putClock = 0;
  private settleNext = 0;
  /**
   * The buildings kept on the ground. A cell's were set on the relief as it was when the cell came in, once: Paris's, prepared and in at
   * once, before its survey — on the coarse relief, which holds the roofs —, and they hung three metres over the boulevard Haussmann once
   * the street came down under them (28 Dec 2026). One cell a call, in turn: a few of its buildings' ground read again, and the cell put
   * again where it moved.
   */
  private settle(eye: EyeState, now: number) {
    const g = this.groundAt;
    if (!g || this.job || !this.residents.size) return;
    const list = [...this.residents.entries()];
    const turn = this.settleNext++;
    const [key, r] = list[turn % list.length]!;
    const was = r.set;
    if (!was || r.slot < 0 || this.loose.has(key) || !this.wanted.has(key) || now - was.t < SETTLE_AGAIN_MS) return;
    const at = toCell(was.origin, eye.lat, eye.lon);
    const near: number[] = [];
    for (let i = 0; i < was.grounds.length; i++) {
      const dx = was.boxes[4 * i]! - at.east,
        dy = was.boxes[4 * i + 1]! - at.north;
      if (dx * dx + dy * dy < SETTLE_NEAR_M * SETTLE_NEAR_M) near.push(i);
    }
    const n = Math.min(MARKS, near.length),
      tol = eye.speed > SETTLE_FAST ? SETTLE_FAST_M : SETTLE_M;
    let moved = 0;
    for (let k = 0; k < n; k++) {
      // (others at each turn)
      const i = near[Math.floor(((k + ((turn * 0.618) % 1)) * near.length) / n)]!;
      if (Math.abs(groundUnder(g, was.origin, was.boxes, 4 * i) - was.grounds[i]!) > tol) moved++;
    }
    if (moved < Math.min(2, n) || n === 0) return;
    this.loose.add(key);
    this.counts.settled++;
    this.cells().forget(r.x, r.y);
    // (asked again with the rest at once: the pool drops what a want leaves out)
    this.wantedAt = null;
  }

  private want(eye: EyeState) {
    const c = cellOf(eye.lat, eye.lon);
    const side = (40075016 * Math.cos((eye.lat * Math.PI) / 180)) / 2 ** CELL_Z;
    const k = Math.ceil(NEAR_MESH_REACH_M / side) + 1;
    const list: CellWant[] = [];
    const n = 2 ** CELL_Z;
    this.wanted.clear();
    for (let j = -k; j <= k; j++)
      for (let i = -k; i <= k; i++) {
        const x = (((c.x + i) % n) + n) % n,
          y = c.y + j;
        if (y < 0 || y >= n) continue;
        const [priority, d] = cellPriority(x, y, eye);
        if (d > NEAR_MESH_REACH_M) continue;
        const want = { x, y, priority: priority as CellWant["priority"], d };
        this.wanted.set(cellKey(x, y), want);
        if (!this.residents.has(cellKey(x, y)) || this.loose.has(cellKey(x, y))) list.push(want);
      }
    this.cells().want(list);
    for (const [key, r] of this.residents)
      if (!this.wanted.has(key) && cellPriority(r.x, r.y, eye)[1] > NEAR_MESH_REACH_M * 1.3) this.evict(key);
  }

  /** a cell handed: queued — its ground sampled and its upload made over the frames (pump: NEAR_PUT_MS a frame) */
  private put(c: CellPrepared) {
    this.counts.handed++;
    const key = cellKey(c.x, c.y);
    if ((this.residents.has(key) && !this.loose.has(key)) || this.queue.some((q) => q.x === c.x && q.y === c.y)) return;
    this.queue.push(c);
  }
  private queue: CellPrepared[] = [];
  /** the cell whose ground is being sampled: its buildings' boxes, their grounds, the next rank */
  private job: { c: CellPrepared; h: MeshCellHeader; boxes: Float32Array; grounds: Float32Array; rank: number; ms: number } | null = null;
  /** each frame: the queued cells advanced within NEAR_PUT_MS of the page's time (a cell's ~1 000 buildings × 5 ground samples were
   *  ~30 ms in one go on this Mac — a hitch a cell) */
  private pump() {
    const t0 = performance.now();
    while (performance.now() - t0 < NEAR_PUT_MS) {
      if (!this.job) {
        const c = this.queue.shift();
        if (!c) return;
        const key = cellKey(c.x, c.y);
        const h = readMeshHeader(c.buf);
        if (!this.frame || !h || !this.wanted.has(key) || (this.residents.has(key) && !this.loose.has(key))) {
          if (!this.residents.has(key)) this.cells().forget(c.x, c.y);
          continue;
        }
        if (h.triangles === 0 || h.flags & MeshCellFlag.SourceLater) {
          this.counts.empty++;
          this.residents.set(key, { x: c.x, y: c.y, slot: -1, vert: [], tri: [], rec: [], records: 0, buildings: 0, triangles: 0 });
          continue;
        }
        this.job = { c, h, boxes: buildingBoxes(c.buf, h), grounds: new Float32Array(h.buildings), rank: 0, ms: 0 };
      }
      const J = this.job;
      const s0 = performance.now();
      const g = this.groundAt;
      const origin = { lat: J.h.originLat, lon: J.h.originLon };
      // (each building's ground on the relief drawn — groundUnder —; without the relief, its source's foot)
      while (J.rank < J.h.buildings && performance.now() - t0 < NEAR_PUT_MS) {
        const r = J.rank++;
        if (!g || !Number.isFinite(J.boxes[4 * r]!)) {
          const foot = readMeshBuilding(J.c.buf, r).foot;
          J.grounds[r] = Number.isFinite(foot) ? foot : 0;
          continue;
        }
        J.grounds[r] = groundUnder(g, origin, J.boxes, 4 * r);
      }
      J.ms += performance.now() - s0;
      if (J.rank < J.h.buildings) return;
      this.job = null;
      this.counts.groundMs += J.ms;
      this.finish(J.c, J.h, J.grounds, J.boxes);
    }
  }
  /** a cell whose ground is in: into the reserve's blocks (none free: refused, asked again when next wanted) */
  private finish(c: CellPrepared, h: MeshCellHeader, grounds: Float32Array, boxes: Float32Array) {
    const key = cellKey(c.x, c.y);
    // (put again on a finer relief — settle —: its old place given back in the same frame, no image without it)
    if (this.loose.delete(key) && this.residents.has(key) && this.frame && this.wanted.has(key)) this.evict(key);
    if (!this.frame || !this.wanted.has(key) || this.residents.has(key)) {
      if (!this.residents.has(key)) this.cells().forget(c.x, c.y);
      return;
    }
    const vert = this.vertPool.alloc(Math.ceil(h.vertices / NEAR_VERT_BLOCK));
    const tri = vert ? this.triPool.alloc(Math.ceil(h.triangles / NEAR_TRI_BLOCK)) : null;
    // (lot 2b: its records' blocks in the region — none there: drawn without them)
    const { cuts } = recordCuts(c.buf);
    const rec = vert && tri && this.layout && this.recPool ? this.recPool.alloc(cuts.length - 1) : [];
    const slot = vert && tri && rec ? this.freeSlots.pop() : undefined;
    if (!vert || !tri || !rec || slot === undefined) {
      if (vert) this.vertPool.release(vert);
      if (tri) this.triPool.release(tri);
      if (rec?.length) this.recPool?.release(rec);
      this.counts.refused++;
      this.cells().forget(c.x, c.y);
      return;
    }
    // (the buildings under an imported object — building-masks.ts: their footprint box's centre in a mask —, left out)
    // (and its box's half-sides: a drone scan masks by overlap — building-masks.ts)
    const centres = new Float32Array(2 * h.buildings),
      axes = new Float32Array(4 * h.buildings);
    for (let r = 0; r < h.buildings; r++) {
      centres[2 * r] = (boxes[4 * r]! + boxes[4 * r + 2]!) / 2;
      centres[2 * r + 1] = (boxes[4 * r + 1]! + boxes[4 * r + 3]!) / 2;
      axes[4 * r] = (boxes[4 * r + 2]! - boxes[4 * r]!) / 2;
      axes[4 * r + 3] = (boxes[4 * r + 3]! - boxes[4 * r + 1]!) / 2;
    }
    const masked = maskedBuildings({ lat: h.originLat, lon: h.originLon }, centres, undefined, axes);
    const arrays = nearCellArrays(c.buf, vert, (rank) => grounds[rank]!, rec.length ? rec : null, masked)!;
    // (its records, their heights set on the relief: the region's and the walker's contacts')
    const records = nearCellRecords(c.buf, arrays.grounds);
    const r: Resident = {
      x: c.x,
      y: c.y,
      set: this.groundAt ? { boxes, grounds, t: this.putClock, origin: { lat: h.originLat, lon: h.originLon } } : undefined,
      slot,
      vert,
      tri,
      rec,
      records: 0,
      buildings: h.buildings,
      triangles: h.triangles,
      contact: cellContact(c.buf, records, masked),
      masked: masked ? masked.reduce((s, v) => s + v, 0) : 0,
      generation: h.generation,
      source: h.source,
      recs: records,
      spans: buildingSpans(c.buf, records),
      cuts,
    };
    this.writeFrame(r);
    this.raster.nearUpload(vert, arrays.pos, tri, arrays.tris, slot);
    // (lot 2b: its records into the region's blocks, each block's slot into the table)
    const L = this.layout;
    if (rec.length && L && this.writeRegion) {
      for (let b = 0; b < rec.length; b++) {
        this.writeRegion(L.records + rec[b]! * NEAR_REC_BLOCK, records.subarray(cuts[b]! * 4, cuts[b + 1]! * 4));
      }
      this.counts.records += h.records;
      r.records = h.records;
      // (the table: a u32 a block — written as whole vec4s, their four blocks' slots, from the residents)
      const touched = new Set(rec.map((b) => Math.floor(b / 4)));
      for (const v4 of touched) this.writeTable(v4, rec, slot);
      // (25 Nov 2026: its index for the water's mirror — its leaves binned, their records' places in the scenery buffer)
      const base = L.base + L.records;
      const idx = cellMirrorIndex(c.buf, records, (o) => base + placeOfRecord(cuts, rec, o), masked);
      const at = idx && this.mirrorPool ? this.mirrorPool.alloc(idx.length / 4) : null;
      if (idx && at !== null) {
        this.writeRegion(L.index + at, idx);
        r.mirror = { at, n: idx.length / 4, ball: mirrorBall(idx) };
        this.writeFrame(r);
      }
    }
    this.residents.set(key, r);
    // (G5: its tinted buildings — a selection, a join — drawn so again: a tint outlives the cell's eviction)
    for (const [rank, t] of this.tints.get(key) ?? []) this.writeTint(r, rank, t);
    this.writeMirrorList();
    this.counts.put++;
    this.counts.buildings += h.buildings;
    this.counts.triangles += h.triangles;
  }

  /** the table's vec4 `v4` (its four record blocks' slots), this cell's blocks given `slot`, the others' their owner's */
  private tableSlots = new Uint32Array(0);
  private writeTable(v4: number, blocks: readonly number[], slot: number) {
    const L = this.layout;
    if (!L || !this.writeRegion) return;
    if (this.tableSlots.length !== L.blocks + 4) this.tableSlots = new Uint32Array(L.blocks + 4);
    for (const b of blocks) this.tableSlots[b] = slot;
    this.writeRegion(L.table + v4, this.tableSlots.subarray(4 * v4, 4 * v4 + 4));
  }
  private writeFrame(r: Resident) {
    if (!this.frame || r.slot < 0) return;
    const f = cellFrameInScene(r.x, r.y, this.frame);
    this.raster.nearFrame(r.slot, f);
    // (lot 2b: the tracer's copy — its records turned into the scene's frame there; 25 Nov 2026: its origin's w the place of its mirror
    // index in the scenery buffer, 0 none)
    if (this.layout && this.writeRegion) {
      const t = f.slice();
      t[3] = r.mirror ? this.layout.base + this.layout.index + r.mirror.at : 0;
      this.writeRegion(this.layout.frames + 4 * r.slot, t);
    }
  }
  /** (25 Nov 2026) the mirror's list: the slots of the cells with an index (NEAR_MIRROR_CELLS at most, the nearest put first kept), none
   *  with the lever off */
  private writeMirrorList() {
    const L = this.layout;
    if (!L || !this.writeRegion) return;
    const out = new Float32Array(4 * (1 + NEAR_MIRROR_CELLS));
    let n = 0;
    if (this.mirrorWanted && this.frame)
      for (const r of this.residents.values()) {
        if (!r.mirror || r.slot < 0 || n >= NEAR_MIRROR_CELLS) continue;
        const f = cellFrameInScene(r.x, r.y, this.frame);
        const [e, no, u, rad] = r.mirror.ball;
        for (let k = 0; k < 3; k++) out[4 + 4 * n + k] = f[k]! + f[4 + k]! * e + f[8 + k]! * no + f[12 + k]! * u;
        out[4 + 4 * n + 3] = r.slot * 4096 + Math.min(4095, Math.ceil(rad + 1));
        n++;
      }
    out[0] = n;
    this.writeRegion(L.list, out);
  }

  private evict(key: string) {
    const r = this.residents.get(key);
    this.loose.delete(key);
    if (!r) return;
    if (r.tri.length) {
      this.raster.nearClear(r.tri);
      this.triPool.release(r.tri);
    }
    if (r.vert.length) this.vertPool.release(r.vert);
    if (r.rec.length) {
      this.recPool?.release(r.rec);
      this.counts.records -= r.records;
    }
    if (r.slot >= 0) this.freeSlots.push(r.slot);
    if (r.mirror) this.mirrorPool?.release(r.mirror.at, r.mirror.n);
    this.counts.buildings -= r.buildings;
    this.counts.triangles -= r.triangles;
    this.residents.delete(key);
    if (r.mirror) this.writeMirrorList();
    this.cells().forget(r.x, r.y);
    this.counts.evicted++;
  }

  /**
   * Lot (3): the walker's capsule against the resident cells' buildings (as scenery-contact.ts at() against the scene's): at a place
   * [°] and its height over the ellipsoid [m], a capsule `radius` wide and `height` tall — blocked by a wall, or standing on a roof
   * within `step` above or 2 m below (`support`: that top less the height [m]); the cells round it (their buildings straddle their edges)
   */
  contactAt(lat: number, lon: number, hM: number, radius = 0.3, height = 1.8, step = 0.25): { blocked: boolean; support: number } {
    let blocked = false,
      support = Number.NEGATIVE_INFINITY;
    const c = cellOf(lat, lon);
    const n = 2 ** CELL_Z;
    for (let j = -1; j <= 1 && !blocked; j++)
      for (let i = -1; i <= 1 && !blocked; i++) {
        const r = this.residents.get(cellKey((((c.x + i) % n) + n) % n, c.y + j));
        const C = r?.contact;
        if (!C) continue;
        const p = toCell(C.origin, lat, lon);
        const k = contactIn(C, p.east, p.north, hM, radius, height, step);
        blocked ||= k.blocked;
        support = Math.max(support, k.support);
      }
    return { blocked, support };
  }

  /** whether the buildings of a place's cell [°] are in — or not wanted there */
  hasCell(lat: number, lon: number): boolean {
    const c = cellOf(lat, lon);
    const key = cellKey(c.x, c.y);
    return this.residents.has(key) || (!!this.frame && !this.wanted.has(key));
  }
  /**
   * PLAN-DRONE-SIM-AAA DS4 (the drone's collision set, drone/world-colliders.ts): the resident cells' buildings within `reach` [m] of a
   * place [°], as solids — per cell its frame's origin (toCell's map) and each leaf met: its edges in that frame, its bottom, its top
   * over the place (a roof's planes there), heights over the ellipsoid [m]; each leaf once.
   */
  solidsNear(
    lat: number,
    lon: number,
    reach: number,
  ): { origin: { lat: number; lon: number }; leaves: { seg: Float32Array; bottom: number; top: number }[] }[] {
    const out: { origin: { lat: number; lon: number }; leaves: { seg: Float32Array; bottom: number; top: number }[] }[] = [];
    const c = cellOf(lat, lon);
    const n = 2 ** CELL_Z;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const C = this.residents.get(cellKey((((c.x + i) % n) + n) % n, c.y + j))?.contact;
        if (!C) continue;
        const p = toCell(C.origin, lat, lon);
        const seen = new Set<number>();
        const leaves: { seg: Float32Array; bottom: number; top: number }[] = [];
        for (let bi = Math.floor((p.east - reach) / CONTACT_BIN_M); bi <= Math.floor((p.east + reach) / CONTACT_BIN_M); bi++)
          for (let bj = Math.floor((p.north - reach) / CONTACT_BIN_M); bj <= Math.floor((p.north + reach) / CONTACT_BIN_M); bj++)
            for (const base of C.bins.get(binKey(bi, bj)) ?? []) {
              if (seen.has(base)) continue;
              seen.add(base);
              if (!inLeaf(C.rec, base, p.east, p.north, reach)) continue;
              const f = C.rec;
              leaves.push({
                seg: f.subarray(base + 12, base + 12 + f[base + 2]! * 4),
                bottom: f[base]!,
                top: leafTop(f, base, p.east, p.north),
              });
            }
        if (leaves.length) out.push({ origin: C.origin, leaves });
      }
    return out;
  }

  /**
   * (PLAN-GIS-VIEWER-AAA G5) The building a pixel's leaf names (SurfaceAt's `object` for kind "building": the record's offset from the
   * scene's geomOffset + 1 — scenery-raster.ts nearCellVs): its cell, its rank there, its J8 cell's generation and source; null — the
   * near scene's own buildings (no source identity), a leaf of no resident cell.
   */
  buildingOfLeaf(
    leaf: number,
    geomOffset: number,
  ): { x: number; y: number; rank: number; generation: number; source: number; leafAt: number } | null {
    const L = this.layout;
    if (!L || leaf <= 0) return null;
    const t = leaf - 1 + geomOffset - (L.base + L.records);
    if (t < 0) return null;
    const block = Math.floor(t / NEAR_REC_BLOCK);
    for (const r of this.residents.values()) {
      const i = r.rec.indexOf(block);
      if (i < 0 || !r.spans || !r.cuts) continue;
      const o = r.cuts[i]! + (t % NEAR_REC_BLOCK);
      const { firsts, spans } = r.spans;
      for (let k = 0; k < firsts.length; k++)
        if (o >= firsts[k]! && o < firsts[k]! + spans[k]!)
          return { x: r.x, y: r.y, rank: k, generation: r.generation ?? 0, source: r.source ?? 0, leafAt: o };
      return null;
    }
    return null;
  }
  /** (G5) the tints by cell key, then rank: kept while the cell comes and goes */
  tints: Map<string, Map<number, BuildingTint>> = new Map();
  /** (G5) a building's tint set (null: taken off) — drawn now if its cell is resident, else when it is put; whether it is drawn now */
  setTint(x: number, y: number, rank: number, tint: BuildingTint | null): boolean {
    const key = cellKey(x, y);
    let m = this.tints.get(key);
    if (tint) {
      if (!m) this.tints.set(key, (m = new Map()));
      m.set(rank, tint);
    } else if (m) {
      m.delete(rank);
      if (!m.size) this.tints.delete(key);
    }
    const r = this.residents.get(key);
    if (!r) return false;
    return this.writeTint(r, rank, tint ?? {});
  }
  /** (G5) every tint taken off */
  clearTints() {
    for (const [key, m] of [...this.tints]) {
      const [, x, y] = key.split("/").map(Number) as [number, number, number];
      for (const rank of [...m.keys()]) this.setTint(x, y, rank, null);
    }
  }
  /** (G5) the tints kept, and those drawn now (their cell resident, of the tint's generation) */
  tintStats() {
    let kept = 0,
      drawn = 0,
      stale = 0;
    for (const [key, m] of this.tints) {
      const r = this.residents.get(key);
      for (const t of m.values()) {
        kept++;
        if (!r) continue;
        if (t.generation !== undefined && t.generation !== r.generation) stale++;
        else drawn++;
      }
    }
    return { kept, drawn, stale };
  }
  /** a building's records written with its tint (none: as put) — false: not drawn (no records, another generation) */
  private writeTint(r: Resident, rank: number, t: BuildingTint): boolean {
    const L = this.layout;
    if (!L || !this.writeRegion || !r.recs || !r.spans || !r.cuts || !r.rec.length || rank >= r.spans.firsts.length) return false;
    const stale = t.generation !== undefined && t.generation !== r.generation;
    const first = r.spans.firsts[rank]!,
      span = r.spans.spans[rank]!;
    // (its records as put, then its tinted vec4s over them)
    const v = r.recs.slice(4 * first, 4 * (first + span));
    if (!stale) for (const [at, c] of tintedVec4s(r.recs, first, r.spans.leaves[rank]!, t)) v.set(c, 4 * (at - first));
    for (let o = first; o < first + span; ) {
      const end = Math.min(first + span, r.cuts[blockOfRecord(r.cuts, o) + 1]!);
      this.writeRegion(L.records + placeOfRecord(r.cuts, r.rec, o), v.subarray(4 * (o - first), 4 * (end - first)));
      o = end;
    }
    return !stale && !!(t.wall || t.roof);
  }

  /** what is resident: cells, the pools' free blocks; the cells wanted, those missing */
  stats() {
    return {
      cells: [...this.residents.values()].filter((r) => r.slot >= 0).length,
      wanted: this.wanted.size,
      missing: [...this.wanted.keys()].filter((k) => !this.residents.has(k)).length,
      vertBlocks: this.vertPool.blocks,
      freeVertBlocks: this.vertPool.freeBlocks,
      triBlocks: this.triPool.blocks,
      freeTriBlocks: this.triPool.freeBlocks,
      recBlocks: this.layout?.blocks ?? 0,
      freeRecBlocks: this.recPool?.freeBlocks ?? 0,
      mirrorCells: [...this.residents.values()].filter((r) => r.mirror && r.slot >= 0).length,
      mirrorVec4s: NEAR_MIRROR_VEC4S - (this.mirrorPool?.freeVec4s ?? NEAR_MIRROR_VEC4S),
      mirrorOn: this.mirrorWanted,
      ...this.counts,
      groundMs: Math.round(this.counts.groundMs),
    };
  }

  dispose() {
    this.unlisten?.();
    this.unlisten = null;
    this.residents.clear();
    this.raster.nearRelease();
  }
}

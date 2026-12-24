import { WGS84_A } from "./ellipsoid";
import { TERRAIN_CACHE_N } from "./terrain-cache-layout";

// The raster's ground drawn only where the image may see it (23 Dec 2026). The patch and each ring about it are 257 × 257 nodes round the
// camera, the image a fifth or a third of the turn: all their vertices were placed every frame — heights, geoid, slopes, the air's lift —,
// those behind the camera too, for the rasteriser to drop their triangles after. A mesh's triangles stand here in blocks of BLOCK_NODES
// cells, block after block; each frame, the blocks wholly outside one plane of the image's pyramid are left out. The image the same: a
// block kept for nothing costs its vertices, a block wrongly dropped would be a hole — every bound below is a wide one.

/** a mesh's blocks a side, and their cells a side */
export const BLOCKS = 16;
const BLOCK_NODES = (TERRAIN_CACHE_N - 1) / BLOCKS;
/** the ground's lowest and highest over the ellipsoid [m]: the Dead Sea's shore and the geoid's deepest under, Everest over */
const GROUND_LOW_M = -700;
const GROUND_HIGH_M = 9300;

/** the block of a triangle whose corners' least coordinates are (x, y) [the mesh's grid]: its corners reach a cell past it at most */
export function blockOf(x: number, y: number): number {
  const at = (v: number) => Math.min(BLOCKS - 1, Math.max(0, Math.floor(v / BLOCK_NODES)));
  return at(y) * BLOCKS + at(x);
}

/** A mesh's triangles put block after block, in the order they had within each: the indices, and each block's first (its last the next's). */
export function blockOrder(vertices: Float32Array, indices: Uint32Array) {
  const n = indices.length / 3;
  const of = new Uint16Array(n);
  const starts = new Uint32Array(BLOCKS * BLOCKS + 1);
  for (let t = 0, i = 0; t < n; t++, i += 3) {
    const a = 3 * indices[i]!,
      b = 3 * indices[i + 1]!,
      c = 3 * indices[i + 2]!;
    of[t] = blockOf(Math.min(vertices[a]!, vertices[b]!, vertices[c]!), Math.min(vertices[a + 1]!, vertices[b + 1]!, vertices[c + 1]!));
    starts[of[t]! + 1]! += 3;
  }
  for (let k = 0; k < BLOCKS * BLOCKS; k++) starts[k + 1]! += starts[k]!;
  const next = starts.slice();
  const out = new Uint32Array(indices.length);
  for (let t = 0, i = 0; t < n; t++, i += 3) {
    const k = of[t]!;
    const at = next[k]!;
    out[at] = indices[i]!;
    out[at + 1] = indices[i + 1]!;
    out[at + 2] = indices[i + 2]!;
    next[k] = at + 3;
  }
  return { indices: out, starts };
}

// (the blocks' corners, low and high, outside which planes of the pyramid — a bit each: left, right, below, above, behind)
const out = new Uint8Array(2 * 2 * BLOCKS * 2 * BLOCKS);
const seenNow = new Uint8Array(BLOCKS * BLOCKS);
const cosLon = new Float64Array(2 * BLOCKS);
const sinLon = new Float64Array(2 * BLOCKS);
// (each plane along the longitudes, its constant; a row's lowest and highest grounds)
const turn = new Float64Array(5 * 2 * BLOCKS);
const rest = new Float64Array(5);
const low = new Float64Array(2 * BLOCKS);
const high = new Float64Array(2 * BLOCKS);

/**
 * The blocks a level's frame may show (terrain-raster-frame.ts terrainRasterFrame's uniform `u`: the camera's axes, half-widths, the
 * level's anchor), 1 each, in a shared array read before the next call. A block: the eight corners of its cells' box — a cell past its
 * end, its triangles' reach —, from the lowest ground to the highest, raised by what its middle bulges over its corners and by all the
 * air may lift it; left out when the eight stand outside one plane.
 */
export function blocksSeen(u: Float32Array): Uint8Array {
  // (a twentieth wider than the image: the frame's sub-pixel jitter, the uniform's float32)
  const tx = u[15]! * 1.05;
  const ty = u[19]! * 1.05;
  for (let a = 0; a < 3; a++) {
    const [r, v, f] = [u[12 + a]!, u[16 + a]!, u[20 + a]!];
    planes[a] = r + tx * f;
    planes[5 + a] = tx * f - r;
    planes[10 + a] = v + ty * f;
    planes[15 + a] = ty * f - v;
    planes[20 + a] = f;
  }
  for (let k = 0; k < 5; k++) planes[5 * k + 3] = 0;
  planes[4] = planes[9] = Math.hypot(1, tx);
  planes[14] = planes[19] = Math.hypot(1, ty);
  planes[24] = 1;
  return blocksIn(u, 5);
}

/**
 * The blocks of a level's frame `u` that may cast into a cascade of the relief's shadow map (`sun`: terrain-raster.ts Sun — right and up
 * over the half-widths, the centre along them): the four sides of its box alone, a caster past its depth clamped into it, not dropped.
 */
export function blocksCasting(u: Float32Array, sun: Float32Array): Uint8Array {
  for (let s = 0; s < 4; s++) {
    const at = s < 2 ? 0 : 4;
    const sign = (s & 1) === 0 ? 1 : -1;
    for (let a = 0; a < 3; a++) planes[5 * s + a] = sign * sun[at + a]!;
    planes[5 * s + 3] = sun[at + 3]! - sign * sun[s < 2 ? 12 : 13]!;
    planes[5 * s + 4] = 1;
  }
  return blocksIn(u, 4);
}

// (the planes a block is held against: their normal, inwards, their distance from the camera, their normal's length)
const planes = new Float64Array(25);
/** The blocks of the frame `u` not wholly outside one of the first `count` planes. */
function blocksIn(u: Float32Array, count: number): Uint8Array {
  const [ox, oy, oz] = [u[0]!, u[1]!, u[2]!];
  const lon0 = Math.atan2(u[5]!, u[4]!);
  const lat0 = Math.atan2(u[6]!, u[7]!);
  const per = u[11]!;
  const e2 = u[9]!;
  const s0 = Math.sin(lat0);
  const N0 = WGS84_A / Math.sqrt(1 - e2 * s0 * s0);
  // (the eye from the Earth's axis and equator: the anchor's place on them, less where the frame has it)
  const ex = N0 * Math.cos(lat0) * Math.cos(lon0) - ox;
  const ey = N0 * Math.cos(lat0) * Math.sin(lon0) - oy;
  const ez = N0 * (1 - e2) * s0 - oz;
  const half = (TERRAIN_CACHE_N - 1) / 2;
  // (a block's reach [m], its diagonal; how far its middle stands over its corners' chord, or a parallel bends off it)
  const reach = ((BLOCK_NODES + 1) * Math.SQRT2 * WGS84_A) / per;
  const bend = ((reach * reach) / (2 * WGS84_A)) * (1 + Math.abs(Math.tan(lat0)));
  const pad = bend + 2;
  // (each block's own four corners: k blocks along, its start or its end)
  const at = (k: number) => (k >> 1) * BLOCK_NODES + ((k & 1) === 1 ? BLOCK_NODES + 1 : 0);
  const n = 2 * BLOCKS;
  for (let i = 0; i < n; i++) {
    const lon = lon0 + (at(i) - half) / per;
    cosLon[i] = Math.cos(lon);
    sinLon[i] = Math.sin(lon);
  }

  // (each plane's part that turns with the longitude alone, and the eye's: a corner's side of a plane is then two products — the
  // place's x, y, z and each height's were made again for each, 27 ms of the page's time a second in flight, 24 Dec 2026)
  for (let q = 0; q < count; q++) {
    const b = 5 * q;
    const p0 = planes[b]!;
    const p1 = planes[b + 1]!;
    for (let i = 0; i < n; i++) turn[q * n + i] = p0 * cosLon[i]! + p1 * sinLon[i]!;
    rest[q] = planes[b + 3]! + pad * planes[b + 4]! - p0 * ex - p1 * ey;
  }
  for (let j = 0; j < n; j++) {
    const lat = lat0 + (at(j) - half) / per;
    const sl = Math.sin(lat);
    const cl = Math.cos(lat);
    const N = WGS84_A / Math.sqrt(1 - e2 * sl * sl);
    const z = N * (1 - e2) * sl - ez;
    const Ncl = N * cl;
    for (let i = 0; i < n; i++) {
      const x = Ncl * cosLon[i]! - ex;
      const y = Ncl * sinLon[i]! - ey;
      const d = Math.sqrt(x * x + y * y + z * z) + reach;
      const drop = (d * d) / (2 * WGS84_A);
      low[i] = GROUND_LOW_M - 0.5 * drop;
      high[i] = GROUND_HIGH_M + drop + bend;
    }
    const row = 2 * j * n;
    out.fill(0, row, row + 2 * n);
    for (let q = 0; q < count; q++) {
      const pz = planes[5 * q + 2]!;
      const c = rest[q]! + pz * z;
      const up = pz * sl;
      const bit = 1 << q;
      const T = q * n;
      for (let i = 0; i < n; i++) {
        const t = turn[T + i]!;
        const base = Ncl * t + c;
        const slope = cl * t + up;
        if (base + slope * low[i]! < 0) out[row + 2 * i]! |= bit;
        if (base + slope * high[i]! < 0) out[row + 2 * i + 1]! |= bit;
      }
    }
  }
  for (let j = 0; j < BLOCKS; j++)
    for (let i = 0; i < BLOCKS; i++) {
      let all = 31;
      for (let c = 0; c < 4; c++) {
        const q = 2 * ((2 * j + (c >> 1)) * n + 2 * i + (c & 1));
        all &= out[q]! & out[q + 1]!;
      }
      seenNow[j * BLOCKS + i] = all === 0 ? 1 : 0;
    }
  return seenNow;
}

/** The indices drawn of a mesh in blocks (starts: blockOrder's): `draw(count, first)` for each run of seen blocks. Its indices' count. */
export function drawSeen(starts: Uint32Array, seen: Uint8Array, draw: (count: number, first: number) => void): number {
  let total = 0;
  let from = -1;
  for (let k = 0; k <= BLOCKS * BLOCKS; k++) {
    const on = k < BLOCKS * BLOCKS && seen[k] === 1;
    if (on && from < 0) from = starts[k]!;
    if (on || from < 0) continue;
    const count = starts[k]! - from;
    if (count > 0) draw(count, from);
    total += count;
    from = -1;
  }
  return total;
}

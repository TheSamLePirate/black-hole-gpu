// A survey's tile beside one still in the global data: joined to it while it waits for its own survey. Every tile of a window comes first
// in the global data (Terrarium), then its survey (the IGN's …) takes its place, tile by tile; a level is faded at its window's edges only,
// so where the two data disagree a wall stood along the tiles' common side until the last came — the Mer de Glace, melted between the two:
// 20.6 m (kerr-mini, 29 Dec 2026). Here the survey's drawn copy is brought to its neighbour's height at their side and back to its own over
// SEAM texels; its own heights are kept, drawn as they are once its neighbours' surveys are in. Pure: earth-tiles.ts draws what it gives.

const N = 256;
/** the width of the join [texels] */
export const SEAM = 48;
/** the mean step a side may keep, untouched [m]: 2 at least, and two texels — a level is drawn where its texel is about a pixel, so two
 *  pixels high. (At 0.75 the far levels, z 11 … 14, joined steps under a pixel: over the mountains 80 % more pages sent while the relief
 *  came, the median image 20 → 27 ms, kerr-mini, 29 Dec 2026) */
export const seamStep = (texelM: number) => Math.max(2, 2 * texelM);
/** half the window the step is averaged over along the side [texels]: its bias corrected, not the ground's detail drawn out in streaks */
const SMOOTH = 6;

/** the survey's mark, in a height's last bit (earth-tiles.ts markFine) */
const bitsOf = (h: Float32Array) => new Uint32Array(h.buffer, h.byteOffset, h.length);

/** the step along a side, a value a texel, smoothed; null: no wall there (the same source on both sides, or the two agree) */
function stepAlong(
  h: Float32Array,
  g: Float32Array,
  own: (k: number) => number,
  its: (k: number) => number,
  limit: number,
): Float32Array | null {
  const hb = bitsOf(h),
    gb = bitsOf(g);
  let mixed = 0,
    sum = 0;
  const d = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const a = own(k),
      b = its(k);
    d[k] = g[b]! - h[a]!;
    if ((hb[a]! & 1) === 1 && (gb[b]! & 1) === 0) {
      mixed++;
      sum += Math.abs(d[k]!);
    }
  }
  if (mixed < N / 8 || sum / mixed <= limit) return null;
  const s = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const a = Math.max(k - SMOOTH, 0),
      b = Math.min(k + SMOOTH, N - 1);
    let q = 0;
    for (let i = a; i <= b; i++) q += d[i]!;
    s[k] = q / (b - a + 1);
  }
  return s;
}

const fade = (d: number) => {
  const t = Math.min(Math.max(1 - d / SEAM, 0), 1);
  return t * t * (3 - 2 * t);
};
const FADE = Array.from({ length: SEAM }, (_, d) => fade(d));

/** a side's or a corner's bit in `seamSides`: the neighbour's place, dx and dy −1 … 1 */
export const sideBit = (dx: number, dy: number) => 1 << ((dy + 1) * 3 + dx + 1);
type Around = (dx: number, dy: number) => Float32Array | null;
interface Joins {
  west: Float32Array | null;
  east: Float32Array | null;
  up: Float32Array | null;
  down: Float32Array | null;
  /** the corner's texel, its step */
  corners: [number, number, number][];
  sides: number;
}
/** a tile's four sides, copied: what its neighbours were joined to, whatever becomes of its heights */
export function edgesOf(h: Float32Array): Float32Array {
  const e = new Float32Array(4 * N);
  for (let k = 0; k < N; k++) {
    e[k] = h[k]!;
    e[N + k] = h[(N - 1) * N + k]!;
    e[2 * N + k] = h[k * N]!;
    e[3 * N + k] = h[k * N + N - 1]!;
  }
  return e;
}
/** a tile's sides as they were (edgesOf): nothing to change for its neighbours */
export function sameEdges(e: Float32Array, h: Float32Array): boolean {
  for (let k = 0; k < N; k++)
    if (e[k] !== h[k] || e[N + k] !== h[(N - 1) * N + k] || e[2 * N + k] !== h[k * N] || e[3 * N + k] !== h[k * N + N - 1]) return false;
  return true;
}
/** what a survey's tile is to be joined to: the steps along its sides and at its corners — its edges alone read */
function joinsOf(h: Float32Array, around: Around, texelM: number): Joins {
  const limit = seamStep(texelM);
  const last = N - 1;
  const [W, E, U, D] = [around(-1, 0), around(1, 0), around(0, -1), around(0, 1)];
  const west =
    W &&
    stepAlong(
      h,
      W,
      (k) => k * N,
      (k) => k * N + last,
      limit,
    );
  const east =
    E &&
    stepAlong(
      h,
      E,
      (k) => k * N + last,
      (k) => k * N,
      limit,
    );
  const up =
    U &&
    stepAlong(
      h,
      U,
      (k) => k,
      (k) => last * N + k,
      limit,
    );
  const down =
    D &&
    stepAlong(
      h,
      D,
      (k) => last * N + k,
      (k) => k,
      limit,
    );
  let sides = (west ? sideBit(-1, 0) : 0) | (east ? sideBit(1, 0) : 0) | (up ? sideBit(0, -1) : 0) | (down ? sideBit(0, 1) : 0);
  // (a corner's neighbour alone, neither side beside it joined: the tiles there are brought to it along those sides — here too)
  const hb = bitsOf(h);
  const corners: [number, number, number][] = [];
  const corner = (dx: number, dy: number, beside: unknown) => {
    const g = beside ? null : around(dx, dy);
    if (!g) return;
    const [ci, cj] = [dx < 0 ? 0 : last, dy < 0 ? 0 : last];
    const a = cj * N + ci,
      b = (last - cj) * N + (last - ci);
    const d = g[b]! - h[a]!;
    if ((hb[a]! & 1) !== 1 || (bitsOf(g)[b]! & 1) !== 0 || Math.abs(d) <= limit) return;
    corners.push([ci, cj, d]);
    sides |= sideBit(dx, dy);
  };
  corner(-1, -1, west || up);
  corner(1, -1, east || up);
  corner(-1, 1, west || down);
  corner(1, 1, east || down);
  return { west, east, up, down, corners, sides };
}
/** the neighbours a survey's tile is to be joined to, a bit each (sideBit); 0: none — a look at its edges, no copy */
export const seamSides = (h: Float32Array, around: Around, texelM: number): number => joinsOf(h, around, texelM).sides;

/**
 * A survey's tile `h` (256² heights, its overground after them or not) as drawn among its neighbours: `around(dx, dy)` their own heights
 * (null: none drawn there). The same array when nothing is to join; else a copy, its overground and its marks its own.
 */
export function seamed(h: Float32Array, around: Around, texelM: number): Float32Array {
  const { west, east, up, down, corners, sides } = joinsOf(h, around, texelM);
  if (!sides) return h;
  const last = N - 1;
  const hb = bitsOf(h);
  const out = h.slice();
  const ob = bitsOf(out);
  for (let j = 0; j < N; j++) {
    const fu = up ? (FADE[j] ?? 0) : 0,
      fd = down ? (FADE[last - j] ?? 0) : 0;
    const inside = j >= SEAM && last - j >= SEAM;
    for (let i = 0; i < N; i++) {
      // (the middle of a middle row: past every join)
      if (inside && i === SEAM) i = N - SEAM;
      const fw = west ? (FADE[i] ?? 0) : 0,
        fe = east ? (FADE[last - i] ?? 0) : 0;
      let w = fw + fe + fu + fd,
        most = Math.max(fw, fe, fu, fd);
      let d = (fw && fw * west![j]!) + (fe && fe * east![j]!) + (fu && fu * up![i]!) + (fd && fd * down![i]!);
      for (const [ci, cj, step] of corners) {
        const f = fade(Math.hypot(i - ci, j - cj));
        w += f;
        d += f * step;
        most = Math.max(most, f);
      }
      if (most <= 0) continue;
      const k = j * N + i;
      out[k] = h[k]! + (most * d) / w;
      ob[k] = (ob[k]! & ~3) | (hb[k]! & 3);
    }
  }
  return out;
}

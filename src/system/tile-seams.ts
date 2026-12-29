// A survey's tile beside one still in the global data: joined to it while it waits for its own survey. Every tile of a window comes first
// in the global data (Terrarium), then its survey (the IGN's …) takes its place, tile by tile; a level is faded at its window's edges only,
// so where the two data disagree a wall stood along the tiles' common side until the last came — the Mer de Glace, melted between the two:
// 20.6 m (kerr-mini, 29 Dec 2026). Here the survey's drawn copy is brought to its neighbour's height at their side and back to its own over
// SEAM texels; its own heights are kept, drawn as they are once its neighbours' surveys are in. Pure: earth-tiles.ts draws what it gives.

const N = 256;
/** the width of the join [texels] */
export const SEAM = 48;
/** the mean step a side may keep, untouched: steeper than a wall's 37° over its texel, and 2 m at least */
export const seamStep = (texelM: number) => Math.max(2, 0.75 * texelM);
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

/**
 * A survey's tile `h` (256² heights, its overground after them or not) as drawn among its neighbours: `around(dx, dy)` their own heights
 * (null: none drawn there). The same array when nothing is to join; else a copy, its overground and its marks its own.
 */
export function seamed(h: Float32Array, around: (dx: number, dy: number) => Float32Array | null, texelM: number): Float32Array {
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
  // (a corner's neighbour alone, both sides beside it joined already: the tiles there are brought to it along those sides — here too)
  const hb = bitsOf(h);
  const corner = (dx: number, dy: number, beside: boolean): number => {
    if (beside) return 0;
    const g = around(dx, dy);
    if (!g) return 0;
    const a = (dy < 0 ? 0 : last) * N + (dx < 0 ? 0 : last),
      b = (dy < 0 ? last : 0) * N + (dx < 0 ? last : 0);
    const d = g[b]! - h[a]!;
    return (hb[a]! & 1) === 1 && (bitsOf(g)[b]! & 1) === 0 && Math.abs(d) > limit ? d : 0;
  };
  const corners = [
    [0, 0, corner(-1, -1, !!(west || up))],
    [last, 0, corner(1, -1, !!(east || up))],
    [0, last, corner(-1, 1, !!(west || down))],
    [last, last, corner(1, 1, !!(east || down))],
  ].filter((c) => c[2] !== 0) as [number, number, number][];
  if (!west && !east && !up && !down && !corners.length) return h;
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
      ob[k] = (ob[k]! & ~1) | (hb[k]! & 1);
    }
  }
  return out;
}

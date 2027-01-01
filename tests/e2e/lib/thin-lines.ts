import type { Pixels } from "./png";

/** Upright thin red lines against a plain background, in a window of an image: a bridge's suspenders. */
export interface Lines {
  /** lines found (columns redder than the background about them) */
  count: number;
  /** their mean redness over the background [0–255]: 0, not seen */
  contrast: number;
  /** the share of their length under a third of their own mean: 0 a line that holds, near 1 a few dots */
  holes: number;
}

const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;

/** `x0, x1, y0, y1`: the window [px], `top(x)` the first row of a column where a line can be (its cable: nothing is read above, and no
 *  column left with under a quarter of the window); `apart`: how far two lines stand at least [px] */
export function uprightLines(
  p: Pixels,
  w: { x0: number; x1: number; y0: number; y1: number; top?: (x: number) => number },
  apart: number,
  least = 1.5,
): Lines {
  const x0 = Math.max(0, Math.round(w.x0)),
    x1 = Math.min(p.width, Math.round(w.x1)),
    y0 = Math.max(0, Math.round(w.y0)),
    y1 = Math.min(p.height, Math.round(w.y1));
  const n = x1 - x0,
    rows = y1 - y0;
  // (each pixel's redness over its row's background: the median 12 px about it — a sky's or a sea's slow changes out)
  const red = new Float32Array(n * rows);
  for (let y = 0; y < rows; y++) {
    const r: number[] = [];
    for (let x = 0; x < n; x++) {
      const i = ((y + y0) * p.width + x + x0) * p.channels;
      r.push(p.data[i]! - 0.5 * (p.data[i + 1]! + p.data[i + 2]!));
    }
    for (let x = 0; x < n; x++) red[y * n + x] = r[x]! - mid(r.slice(Math.max(0, x - 12), x + 13));
  }
  const first = Array.from({ length: n }, (_, x) => (w.top ? Math.max(0, Math.ceil(w.top(x + x0) - y0)) : 0));
  const col = first.map((from, x) => {
    if (w.top && rows - from < Math.max(6, rows / 4)) return -Infinity;
    let s = 0;
    for (let y = from; y < rows; y++) s += red[y * n + x]!;
    return s / Math.max(rows - from, 1);
  });
  const at: number[] = [];
  for (const x of col.map((_, i) => i).sort((a, b) => col[b]! - col[a]!)) {
    if (col[x]! < least) break;
    if (at.every((q) => Math.abs(q - x) >= apart)) at.push(x);
  }
  let contrast = 0,
    holes = 0;
  for (const x of at) {
    // (a line a pixel wide over two columns, or leaning by one: the reddest of three)
    const v = Array.from({ length: rows - first[x]! }, (_, y) =>
      Math.max(...[-1, 0, 1].map((d) => red[(y + first[x]!) * n + Math.min(n - 1, Math.max(0, x + d))]!)),
    );
    const m = v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
    contrast += m;
    holes += v.filter((q) => q < m / 3).length / Math.max(v.length, 1);
  }
  const k = Math.max(at.length, 1);
  return { count: at.length, contrast: contrast / k, holes: at.length ? holes / k : 1 };
}

/** the most a still fan of stays may shimmer (shimmer() below), levels in 255 */
export const SHIMMER_MOST = 3;

/** How much a still view's pixels change from one image to the next [0–255]: the mean of each pixel's spread (its green) over the images, in a
 *  window given as shares of the image */
export function shimmer(images: Pixels[], w: { x0: number; x1: number; y0: number; y1: number }): number {
  const p = images[0]!;
  let sum = 0,
    n = 0;
  for (let y = Math.round(w.y0 * p.height); y < w.y1 * p.height; y++)
    for (let x = Math.round(w.x0 * p.width); x < w.x1 * p.width; x++) {
      const v = images.map((q) => q.data[(y * q.width + x) * q.channels + 1]!);
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      sum += Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
      n++;
    }
  return sum / Math.max(n, 1);
}

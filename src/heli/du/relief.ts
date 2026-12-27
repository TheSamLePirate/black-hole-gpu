// The ground about the helicopter as its map colours it (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): a square grid of heights held on the Earth, a
// few rows read a frame from the game's own relief (system/our-surface.ts groundRelief: what is drawn and flown over), made again as the
// craft nears its edge or the range changes; an image of it by the height left under the craft — red over it, yellow, green —, shaded.

import { reliefKnown } from "../../system/our-surface";
import { earthGround } from "../../controller/droneflight";

export const N = 128;
export interface Relief {
  /** its middle [°], its half side [km] */
  lat: number;
  lon: number;
  half: number;
  /** the heights over the ellipsoid [m], row by row from its north-west corner; NaN: not read yet */
  h: Float32Array;
  /** how many rows are read */
  rows: number;
  /** counts the reads: a picture made of it is made again when this moves */
  gen: number;
}
let now: Relief | null = null;
let next: Relief | null = null;
const KM = 111.2;
const ROWS = 10;
const fresh = (lat: number, lon: number, half: number): Relief => ({
  lat,
  lon,
  half,
  h: new Float32Array(N * N).fill(Number.NaN),
  rows: 0,
  gen: 0,
});

/** a cell's place [°] */
export const cellAt = (R: Relief, i: number, j: number): [number, number] => [
  R.lat + (R.half * (1 - (2 * (j + 0.5)) / N)) / KM,
  R.lon + (R.half * ((2 * (i + 0.5)) / N - 1)) / (KM * Math.cos((R.lat * Math.PI) / 180)),
];
/** The grid about a place for a range [km]: the last whole one, while the next is read. */
export function reliefAround(lat: number, lon: number, range: number, read = earthGround): Relief | null {
  if (!reliefKnown("earth")) return null;
  // (half as wide again as what is shown: a map turned, moved on)
  const half = range * 1.7;
  const off = (R: Relief) => Math.max(Math.abs(R.lat - lat) * KM, Math.abs(R.lon - lon) * KM * Math.cos((lat * Math.PI) / 180));
  const good = (R: Relief | null) => !!R && R.half === half && off(R) < half * 0.22;
  if (!good(now) && !good(next)) next = fresh(lat, lon, half);
  const W = next;
  if (W) {
    const D = Math.PI / 180;
    for (let k = 0; k < ROWS && W.rows < N; k++, W.rows++)
      for (let i = 0; i < N; i++) {
        const [a, o] = cellAt(W, i, W.rows);
        W.h[W.rows * N + i] = read(a * D, o * D) ?? Number.NaN;
      }
    W.gen++;
    if (W.rows >= N) [now, next] = [W, null];
  }
  return now ?? next;
}
export const forgetRelief = () => void (now = next = null);

/** How far under the craft a ground is, as a colour [0 … 255]: over it red, within 30 m amber, 150 m yellow, 300 m green, else its shade. */
export function reliefColour(clear: number, slope: number, sea: boolean): [number, number, number] {
  const l = Math.min(Math.max(0.78 + slope * 0.8, 0.45), 1.2);
  if (sea) return [8, 24 * l, 62 * l];
  if (clear < 0) return [190 * l, 22 * l, 14 * l];
  if (clear < 30) return [205 * l, 96 * l, 0];
  if (clear < 150) return [150 * l, 138 * l, 10 * l];
  if (clear < 300) return [34 * l, 104 * l, 30 * l];
  return [22 * l, 58 * l, 30 * l];
}
/** The picture of a grid for a craft at `height` over the ellipsoid: N × N, its alpha 0 where nothing is read. */
export function reliefImage(R: Relief, height: number, geoid: number, out: Uint8ClampedArray): void {
  const step = (2 * R.half * 1000) / N;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const h = R.h[k]!;
      const o = 4 * k;
      if (!Number.isFinite(h)) {
        out[o + 3] = 0;
        continue;
      }
      // (lit from the north-west)
      const w = R.h[j * N + Math.max(i - 1, 0)]!,
        n = R.h[Math.max(j - 1, 0) * N + i]!;
      const s = (h - (Number.isFinite(w) ? w : h) - ((Number.isFinite(n) ? n : h) - h)) / step;
      const c = reliefColour(height - h, s, h - geoid < 0.6 && Math.abs(s) < 0.002);
      out[o] = c[0];
      out[o + 1] = c[1];
      out[o + 2] = c[2];
      out[o + 3] = 255;
    }
}

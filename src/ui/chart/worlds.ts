// The chart of Gargantua's worlds (docs/PLAN-CARTES-AAA.md C7): no file is read — their ground is a function, the tracer's own (src/terrain.ts),
// asked at each pixel's place and footprint. Edmunds by its biomes and its waters, Mann by its ice and its crevasses, Miller a sea; and
// Miller's walls of water where they stand at the scene's clock, when the next one comes. Pure but for the canvas: tests/chart-worlds.test.ts.

import { edmundsSample, mannCrevasse, millerTrains, relief, SURF, type V3 } from "../../terrain";
import { HEIGHTS_N, type MakeCanvas, type PaintJob } from "./paint";
import type { ChartBody } from "./urls";

export type TheirWorld = "miller" | "mann" | "edmunds";
export const isTheirs = (b: ChartBody | string | null | undefined): b is TheirWorld => b === "miller" || b === "mann" || b === "edmunds";

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const over = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** The ground at a unit direction: its height [m; under water: its depth, negative], its colour. `foot`: a pixel's width [m]. */
export function groundOf(body: TheirWorld, q: V3, R: number, foot: number): { h: number; col: RGB } {
  if (body === "miller") return { h: 0, col: [30, 92, 112] };
  if (body === "mann") {
    const h = relief(SURF.ice, q, R, foot);
    // (the glaciers low and blue, the ridges white; a crack where one opens)
    let col = mix([112, 146, 176], [222, 232, 240], over(h, 900, 4200));
    const c = foot < 60 ? mannCrevasse(q, over(h, 0, 1400), foot, R) : 0;
    if (c > 0) col = mix(col, [28, 70, 104], 0.8 * c);
    return { h, col };
  }
  const s = edmundsSample(q, R, foot);
  if (s.depth > 0) return { h: -s.depth, col: mix([52, 128, 138], [14, 50, 78], over(s.depth, 0, 320)) };
  const m = s.macro;
  let col: RGB = [138, 112, 82];
  col = mix(col, [150, 92, 58], 0.75 * m.mesaZone);
  col = mix(col, [204, 160, 92], m.erg);
  col = mix(col, [112, 122, 64], 0.85 * m.oasis);
  col = mix(col, [92, 82, 78], 0.8 * m.volc);
  col = mix(col, [146, 136, 122], 0.6 * m.tect);
  col = mix(col, [236, 240, 244], Math.max(m.polar, 0.9 * over(s.h, 3300, 4300)));
  // (a gorge's floor: greener, darker)
  col = mix(col, [70, 78, 50], 0.45 * s.canyon);
  return { h: s.h, col };
}

const latOf = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));

/** A tile's heights and colours, n × n, a border of one all round for the slopes. */
export function sampleTile(body: TheirWorld, z: number, x: number, y: number, n: number, R: number) {
  const N = n + 2,
    W = 2 ** z;
  const h = new Float32Array(N * N),
    col = new Float32Array(3 * N * N);
  for (let j = 0; j < N; j++) {
    const la = latOf(Math.min(1, Math.max(0, (y + (j - 0.5) / n) / W)));
    const cl = Math.cos(la),
      sl = Math.sin(la);
    const foot = (2 * Math.PI * R * Math.max(cl, 0.05)) / W / n;
    for (let i = 0; i < N; i++) {
      const lo = ((x + (i - 0.5) / n) / W) * 2 * Math.PI - Math.PI;
      const g = groundOf(body, [cl * Math.cos(lo), cl * Math.sin(lo), sl], R, foot);
      h[j * N + i] = g.h;
      col.set(g.col, 3 * (j * N + i));
    }
  }
  return { h, col, N };
}

/** The contours' step [m] for a pixel `mpp` metres wide (null: too far for them to say anything). */
export function contourStep(mpp: number): number | null {
  if (mpp > 60) return null;
  return [2, 5, 10, 20, 50, 100, 200, 500].find((s) => s >= 6 * mpp) ?? 500;
}

/** One tile painted (px × px), its heights given back. */
export function paintWorld(job: PaintJob, g: CanvasRenderingContext2D, make: MakeCanvas) {
  const { z, x, y, px, base } = job;
  const R = job.radius ?? 6.371e6;
  const body = job.body as TheirWorld;
  // (Miller's sea is the same everywhere: a few samples)
  const n = body === "miller" ? 8 : px > 400 ? 256 : 192;
  const { h, col, N } = sampleTile(body, z, x, y, n, R);
  const im = new ImageData(n, n);
  const d = im.data;
  const mpp = (2 * Math.PI * R * Math.cos(latOf((y + 0.5) / 2 ** z))) / 2 ** z / n;
  // (as the Earth's relief — paint.ts shade —: light from the north-west, the slopes drawn stronger from afar)
  const ex = (1.5 + Math.max(0, 12 - z) * 1.1) / (2 * mpp);
  const gain = base === "night" ? 0.52 : base === "relief" ? 1.12 : 0.86;
  const step = body === "miller" ? null : contourStep(mpp);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = (j + 1) * N + i + 1;
      const wet = h[k]! < 0 || body === "miller";
      const gx = wet ? 0 : (Math.max(0, h[k + 1]!) - Math.max(0, h[k - 1]!)) * ex,
        gy = wet ? 0 : (Math.max(0, h[k + N]!) - Math.max(0, h[k - N]!)) * ex;
      const l = (0.525 * gx + 0.525 * gy + 0.669) / Math.sqrt(1 + gx * gx + gy * gy) / 0.669;
      let lit = gain * (l > 1 ? 1 + (l - 1) * 0.9 : 1 - (1 - Math.max(0, l)) * 0.8);
      // (a contour where the next pixel, east or south, is across it; every fifth stronger)
      if (step && !wet) {
        const a = Math.floor(h[k]! / step),
          e = Math.floor(Math.max(0, h[k + 1]!) / step),
          s = Math.floor(Math.max(0, h[k + N]!) / step);
        if (a !== e || a !== s) lit *= Math.max(a, e, s) % 5 === 0 ? 1.45 : 1.2;
      }
      const o = 4 * (j * n + i);
      for (let c = 0; c < 3; c++) d[o + c] = col[3 * k + c]! * lit;
      // (the cockpit's: a little cold)
      if (base === "night") d[o + 2] = d[o + 2]! * 1.12;
      d[o + 3] = 255;
    }
  const c = make(n, n);
  (c.getContext("2d") as CanvasRenderingContext2D).putImageData(im, 0, 0);
  g.imageSmoothingQuality = "high";
  g.drawImage(c, 0, 0, px, px);
  const M = HEIGHTS_N;
  const heights = new Float32Array(M * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const a = 1 + Math.min(n - 1, Math.floor(((i + 0.5) / M) * n)),
        b = 1 + Math.min(n - 1, Math.floor(((j + 0.5) / M) * n));
      heights[j * M + i] = Math.max(0, h[b * N + a]!);
    }
  return { heights, partial: false };
}

const dirOf = (lat: number, lon: number): V3 => {
  const a = (lat * Math.PI) / 180,
    b = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** what a phase of 2π is of the unit sphere (terrain.ts millerTrains: 14 a radian) */
const SPACING = (2 * Math.PI) / 14;

/** Miller's next wall of water at a place, the scene's clock at `tSec` [s]: when it comes [s], from how far [m], from where [° from north],
 *  its crest [m]. */
export function nextWall(lat: number, lon: number, tSec: number, R: number) {
  const q = dirOf(lat, lon);
  const now = millerTrains(q, tSec, R, 100),
    then = millerTrains(q, tSec + 1, R, 1e6);
  let best: { inS: number; dist: number; from: number; height: number } | null = null;
  now.forEach((w, i) => {
    // (its speed by the scene's function itself; a crest passed: the one behind it, a spacing back)
    let ds = w.s - then[i]!.s;
    if (ds < 0) ds += SPACING * R;
    const s = w.s >= 0 ? w.s : w.s + SPACING * R;
    const inS = s / ds;
    if (best && best.inS <= inS) return;
    const c = dot(w.way, q),
      across = Math.sqrt(Math.max(1e-6, 1 - c * c));
    // (it travels toward the train's axis: it comes from the other way)
    const a = (lat * Math.PI) / 180,
      b = (lon * Math.PI) / 180;
    const e = -w.way[0] * Math.sin(b) + w.way[1] * Math.cos(b),
      n = -w.way[0] * Math.sin(a) * Math.cos(b) - w.way[1] * Math.sin(a) * Math.sin(b) + w.way[2] * Math.cos(a);
    best = { inS, dist: s / across, from: ((Math.atan2(-e, -n) * 180) / Math.PI + 360) % 360, height: w.amp };
  });
  return best!;
}

/** Miller's crests within `reach` [m] of a place: each a line [lat, lon °], and the way it goes at its nearest point [° from north]. */
export function crestsNear(lat: number, lon: number, tSec: number, R: number, reach: number) {
  const q = dirOf(lat, lon);
  const out: { line: [number, number][]; at: [number, number]; way: number }[] = [];
  for (const w of millerTrains(q, tSec, R, 1e6)) {
    const c0 = dot(w.way, q);
    const s0 = Math.sqrt(Math.max(1e-6, 1 - c0 * c0));
    // the crests are circles about the train's axis: at c0 − s / R, one every SPACING
    const e1 = [0, 1, 2].map((k) => (q[k]! - c0 * w.way[k]!) / s0) as V3;
    const e2: V3 = [w.way[1] * e1[2] - w.way[2] * e1[1], w.way[2] * e1[0] - w.way[0] * e1[2], w.way[0] * e1[1] - w.way[1] * e1[0]];
    const first = c0 - w.s / R;
    for (let k = -8; k <= 8; k++) {
      const c = first + k * SPACING;
      if (Math.abs(c) >= 0.9999 || Math.abs(Math.acos(c) - Math.acos(Math.max(-1, Math.min(1, c0)))) * R > reach) continue;
      const s = Math.sqrt(1 - c * c);
      const wide = Math.min(Math.PI, (1.3 * reach) / (R * s));
      const at = (f: number): [number, number] => {
        const p = [0, 1, 2].map((j) => c * w.way[j]! + s * (Math.cos(f) * e1[j]! + Math.sin(f) * e2[j]!)) as V3;
        return [(Math.asin(Math.max(-1, Math.min(1, p[2]))) * 180) / Math.PI, (Math.atan2(p[1], p[0]) * 180) / Math.PI];
      };
      const n = wide > 1 ? 180 : 60;
      const line = Array.from({ length: n + 1 }, (_, i) => at(-wide + (2 * wide * i) / n));
      const m = at(0);
      const a = (m[0] * Math.PI) / 180,
        b = (m[1] * Math.PI) / 180;
      const e = -w.way[0] * Math.sin(b) + w.way[1] * Math.cos(b),
        nn = -w.way[0] * Math.sin(a) * Math.cos(b) - w.way[1] * Math.sin(a) * Math.sin(b) + w.way[2] * Math.cos(a);
      out.push({ line, at: m, way: ((Math.atan2(e, nn) * 180) / Math.PI + 360) % 360 });
    }
  }
  return out;
}

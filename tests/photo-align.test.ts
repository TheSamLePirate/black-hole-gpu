// The photo-alignment measure of the e2e drone-scan (tests/e2e/lib/photo-align.ts), its witnesses (rule 3): an image against
// itself, nothing (A/A); against itself shifted by a known amount, that shift; against itself darkened and contrasted otherwise
// (a photo's light against the render's), still that shift; against noise, a low peak.
import { describe, expect, test } from "bun:test";
import { alignGrids, gradOf, type Grid } from "./e2e/lib/photo-align";

/** a luminance grid of soft blobs and edges (a scene's stand-in), sampled at (i + ox, j + oy) */
const scene = (w: number, h: number, ox = 0, oy = 0, gain = 1, bias = 0): Grid => {
  const v = new Float32Array(w * h),
    ok = new Uint8Array(w * h).fill(1);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i + ox,
        y = j + oy;
      const s =
        120 +
        60 * Math.sin(x * 0.21) * Math.cos(y * 0.17) +
        (x > 40 && x < 70 && y > 20 && y < 45 ? 70 : 0) +
        ((x - 90) ** 2 + (y - 50) ** 2 < 200 ? -60 : 0) +
        25 * Math.sin((x + 2 * y) * 0.05);
      v[j * w + i] = gain * s + bias;
    }
  return gradOf({ w, h, v, ok });
};

describe("the photo against the view under it", () => {
  test("A/A: an image against itself — no shift, a peak of 1", () => {
    const a = scene(120, 80);
    const r = alignGrids(a, a, 8);
    expect([r.dx, r.dy]).toEqual([0, 0]);
    expect(r.r).toBeCloseTo(1, 6);
  });
  test("a known shift found, whatever the light", () => {
    const a = scene(120, 80);
    // (b's content moved by (+5, −3) cells: what a shows at (x, y), b shows at (x + 5, y − 3))
    const b = scene(120, 80, -5, 3, 0.6, 30);
    const r = alignGrids(a, b, 8);
    expect([r.dx, r.dy]).toEqual([5, -3]);
    expect(r.r).toBeGreaterThan(0.95);
    expect(r.r0).toBeLessThan(r.r - 0.2);
  });
  test("against noise: a low peak", () => {
    const a = scene(120, 80);
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 255;
    const v = new Float32Array(120 * 80).map(rnd);
    const b = gradOf({ w: 120, h: 80, v, ok: new Uint8Array(120 * 80).fill(1) });
    expect(alignGrids(a, b, 8).r).toBeLessThan(0.2);
  });
});

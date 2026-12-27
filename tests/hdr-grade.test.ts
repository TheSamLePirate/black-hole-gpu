import { expect, test } from "bun:test";
import { agxPunchy, deepen, gradeCube, hdrMap, hdrUnmap } from "../scripts/media/hdr-grade";

test("the extended range's map undone: the scene's light had back, up to where the lights whiten", () => {
  for (const g of [0.003, 0.02, 0.18, 0.55, 0.9, 1.4]) {
    const c = [g, g * 0.8, g * 0.5] as [number, number, number];
    hdrUnmap(hdrMap(c, 4), 4).forEach((x, i) => expect(Math.abs(x / c[i]! - 1)).toBeLessThan(0.01));
  }
});
test("the shadows of the HDR10 image brought to SDR's, its lights untouched", () => {
  const dark = deepen(hdrMap([0.02, 0.02, 0.02], 4), 4)[0];
  expect(dark).toBeCloseTo(agxPunchy([0.02, 0.02, 0.02])[0], 3);
  expect(dark).toBeLessThan(0.02 / 3);
  expect(deepen([2.5, 2, 1.2], 4)).toEqual([2.5, 2, 1.2]);
  // (a warm shadow as warm as SDR's)
  const warm = [0.06, 0.04, 0.02] as [number, number, number];
  const [a, b] = [deepen(hdrMap(warm, 4), 4), agxPunchy(warm)];
  expect(a[2] / a[0]).toBeCloseTo(b[2] / b[0], 3);
  // (never brighter than a brighter light: no fold in the curve)
  let last = 0;
  for (let m = 0.002; m < 3.8; m *= 1.05) {
    const y = deepen([m, m, m], 4)[0];
    expect(y).toBeGreaterThanOrEqual(last);
    last = y;
  }
});
test("a cube of its size, its values a signal's", () => {
  const rows = gradeCube("sdr", 4, 9).trim().split("\n").slice(2);
  expect(rows.length).toBe(729);
  expect(rows.every((r) => r.split(" ").every((x) => Number(x) >= 0 && Number(x) <= 1))).toBe(true);
});

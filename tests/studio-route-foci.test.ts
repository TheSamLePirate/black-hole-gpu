import { expect, test } from "bun:test";
import { focusAt, sceneFoci } from "../src/studio/route";

const M = 111_320;
/** a place `e` m east and `n` m north of Luxembourg-ville */
const at = (e: number, n: number): [number, number] => [49.6 + n / M, 6.1 + e / (M * Math.cos((49.6 * Math.PI) / 180))];
const dist = (a: readonly [number, number], b: readonly [number, number]) =>
  Math.hypot((b[0] - a[0]) * M, (b[1] - a[1]) * M * Math.cos((a[0] * Math.PI) / 180));

test("a short take is held by one scene, centred on its route", () => {
  // 1.6 km eastward in 10.5 s (150 m/s), a place each 1/24 s
  const places = Array.from({ length: 252 }, (_, i) => ({ t: i / 24, p: at((1600 * i) / 251, 0) }));
  const f = sceneFoci(places, 1200);
  expect(f.length).toBe(1);
  expect(dist(f[0]!.centre, at(800, 0))).toBeLessThan(1);
  for (const q of places) expect(dist(q.p, f[0]!.centre)).toBeLessThanOrEqual(1200 + 1);
});

test("a long route is split in stretches, every place within the hold of its stretch's centre", () => {
  const places = Array.from({ length: 1200 }, (_, i) => ({ t: i / 24, p: at(10 * i, 3 * i) }));
  const f = sceneFoci(places, 1200);
  expect(f.length).toBeGreaterThan(3);
  expect(f[0]!.t).toBe(0);
  for (const q of places) expect(dist(q.p, focusAt(f, q.t)!)).toBeLessThanOrEqual(1200 + 1);
  // (the stretches in time order, each begun where the last one ended)
  for (let k = 1; k < f.length; k++) expect(f[k]!.t).toBeGreaterThan(f[k - 1]!.t);
});

test("a still view: one stretch; none without places", () => {
  expect(
    sceneFoci(
      [
        { t: 0, p: at(0, 0) },
        { t: 1, p: at(0, 0) },
      ],
      500,
    ).length,
  ).toBe(1);
  expect(sceneFoci([], 500)).toEqual([]);
  expect(focusAt([], 3)).toBeNull();
});

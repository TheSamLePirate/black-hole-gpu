import { test, expect } from "bun:test";
import { coronaShown, diskShare, starShare } from "../src/system/solar";

test("totality leaves exactly zero light, including at internal contact", () => {
  // This angular radius left 2.22e-16 when the covered area was divided back out.
  const rs = 0.0047,
    rm = rs * 1.1;
  for (const d of [0, (rm - rs) / 2, rm - rs]) expect(diskShare(rs, rm, d)).toBe(0);
  expect(diskShare(rs, rs, 0)).toBe(0);
  expect(diskShare(rs, rm, rm - rs + 0.00001)).toBeGreaterThan(0);
});

test("annular, partial and disjoint disks keep their uncovered areas", () => {
  expect(diskShare(1, 0.5, 0)).toBe(0.75);
  expect(diskShare(1, 0.5, 0.5)).toBe(0.75);
  expect(diskShare(1, 1, 1)).toBeCloseTo(1 / 3 + Math.sqrt(3) / (2 * Math.PI), 14);
  expect(diskShare(1, 1, 2)).toBe(1);
  expect(diskShare(1, 1, 3)).toBe(1);
});

test("the Sun's corona shows only when a world hides its disk", () => {
  const AU = 1.496e11,
    R = 6.957e8;
  const at = (deg: number, d: number): [number, number, number] => [
    d * Math.cos((deg * Math.PI) / 180),
    d * Math.sin((deg * Math.PI) / 180),
    0,
  ];
  const sun = at(0, AU);
  // the open sky; the Moon ten degrees off; the Moon behind the Sun
  expect(coronaShown(starShare(sun, R, []))).toBe(0);
  const moon = (deg: number, d = 3.7e8) => ({ pos: at(deg, d), radius: 1.7374e6 });
  expect(coronaShown(starShare(sun, R, [moon(10)]))).toBe(0);
  expect(starShare(sun, R, [moon(0, 2 * AU)])).toBe(1);
  // a partial eclipse: nothing; the totality: whole; the Moon too far to hide it (an annular one): nothing
  expect(coronaShown(starShare(sun, R, [moon(0.2)]))).toBe(0);
  expect(coronaShown(starShare(sun, R, [moon(0)]))).toBe(1);
  expect(coronaShown(starShare(sun, R, [moon(0, 4.06e8)]))).toBe(0);
  // from 420 km up: the Sun over the Earth's edge, then set behind it (the limb 70.2° from straight down)
  const earth = (deg: number) => ({ pos: at(deg, 6.791e6), radius: 6.371e6 });
  expect(coronaShown(starShare(sun, R, [earth(75)]))).toBe(0);
  expect(coronaShown(starShare(sun, R, [earth(68)]))).toBe(1);
  // it comes in without a jump
  let last = 1;
  for (let s = 0; s <= 0.05; s += 1e-4) {
    const v = coronaShown(s);
    expect(v).toBeLessThanOrEqual(last);
    expect(last - v).toBeLessThan(0.01);
    last = v;
  }
});

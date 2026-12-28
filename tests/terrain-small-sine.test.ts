import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { TERRAIN_CACHE_N, TERRAIN_CACHE_RING_LAST, TERRAIN_CACHE_ROUNDS } from "../src/system/terrain-cache-layout";
import { WGS84_A } from "../src/system/ellipsoid";

// The raster's vertices placed by the sine of a small angle (terrain-raster.ts sinSmall): the M1's own sin is off by 1.9e-7 near zero — 1.2 m
// on the ground, a node of the finest level —, its nodes fell on one another and the ground was slabs and low walls (28 Dec 2026).
const src = readFileSync(new URL("../src/system/terrain-raster.ts", import.meta.url), "utf8");
const f = Math.fround;
/** the shader's own series, in float32 */
const sinSmall = (x: number) => {
  const q = f(x * x);
  const c = f(1 - f(q / 42));
  const b = f(1 - f(f(q / 20) * c));
  return f(x * f(1 - f(f(q / 6) * b)));
};
/** as that GPU's: steps of 1.9e-7 */
const coarse = (x: number) => Math.round(Math.sin(x) / 1.9e-7) * 1.9e-7;
/** the worst error of a node's place, in nodes, and the nodes that fall on the one before */
function placed(level: number, sine: (x: number) => number) {
  const per = TERRAIN_CACHE_ROUNDS[level]! / (2 * Math.PI);
  let worst = 0;
  let fallen = 0;
  for (let i = 0; i < TERRAIN_CACHE_N; i++) {
    const d = f((i - (TERRAIN_CACHE_N - 1) / 2) / per);
    worst = Math.max(worst, Math.abs(sine(d) - Math.sin(d)) * per);
    if (i > 0 && sine(d) - sine(f(d - f(1 / per))) < 0.25 / per) fallen++;
  }
  return { worst, fallen };
}

test("a vertex's place reads the exact small sine, never the GPU's own", () => {
  const body = src.slice(src.indexOf("fn terrainPoint("), src.indexOf("@vertex fn terrainVs"));
  const place = body.slice(0, body.indexOf("let cl ="));
  expect(place).toContain("sinSmall(d)");
  expect(place).not.toMatch(/[^a-zA-Z]sin\(/);
  expect(src).toContain("return x * (1.0 - q / 6.0 * (1.0 - q / 20.0 * (1.0 - q / 42.0)));");
});
test("every level's nodes stand at their places, within a thousandth of a node (a coarse sine's do not)", () => {
  for (let level = 0; level <= TERRAIN_CACHE_RING_LAST; level++) {
    const { worst, fallen } = placed(level, sinSmall);
    expect(worst).toBeLessThan(1e-3);
    expect(fallen).toBe(0);
  }
  const bad = placed(0, coarse);
  expect(bad.worst * ((2 * Math.PI * WGS84_A) / TERRAIN_CACHE_ROUNDS[0]!)).toBeGreaterThan(0.5);
  expect(bad.fallen).toBeGreaterThan(0);
});

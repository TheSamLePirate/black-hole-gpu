// The worlds the near sea lies on (src/sea/world.ts): Edmunds's shore where its relief has it, on its own sphere.
import { expect, test } from "bun:test";
import { Coast, coastAnchor, toGeodetic, toLocal } from "../src/sea/near-coast";
import { edmundsSea, pickedSea, starAzimuth } from "../src/sea/marine";
import { edmundsSeabed, SEABED_DROP, SEABED_LENGTH } from "../src/terrain";
import { edmundsWorld } from "../src/sea/world";
import { edmundsSample } from "../src/terrain";

const R = 6_371_000,
  D = Math.PI / 180;
const W = edmundsWorld(R);
/** the study's shore A (docs/ETUDE-MER-EDMUNDS.md §2): its water's edge, the way to the water */
const A = { lat: 2.5 * D, lon: 136.98103 * D, to: 225 * D };

test("a sphere's places go there and back, as far from the Earth's ellipsoid as the two differ", () => {
  const s = coastAnchor(45 * D, 1, W.a, W.f);
  expect(s.north).toBeCloseTo(R, 3);
  expect(s.east).toBeCloseTo(R * Math.cos(45 * D), 3);
  const [x, z] = toLocal(s, ...toGeodetic(s, 1200, -700));
  expect([x, z].map((v) => Math.round(v * 1e3) / 1e3)).toEqual([1200, -700]);
  // (the negative witness: the ellipsoid's own metres a radian are others, by kilometres a radian)
  expect(Math.abs(coastAnchor(45 * D, 1).north - s.north)).toBeGreaterThan(3000);
});

test("the land is the relief's, the bed its depth, the same everywhere the game reads it", () => {
  for (let k = 0; k < 400; k++) {
    const lat = Math.asin(((k * 0.61803) % 1) * 2 - 1),
      lon = ((k * 0.7548) % 1) * 2 * Math.PI,
      c = Math.cos(lat);
    const s = edmundsSample([c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)], R, 2),
      h = W.source.land(lat, lon);
    expect(h).toBe(s.depth > 0 ? -s.depth : s.h);
  }
  expect([W.tide(), W.source.tidal?.(), W.source.depth(0, 0).sure]).toEqual([0, true, 0]);
});

test("the shore of A lies where the relief crosses the sea, its bed the relief's own", () => {
  const a = coastAnchor(A.lat, A.lon, W.a, W.f),
    c = new Coast(a, W.source);
  for (let i = 0; i < 1000 && !c.follow(0, 0, 1e9); i++);
  const out = (m: number): [number, number] => [Math.sin(A.to) * m, -Math.cos(A.to) * m];
  expect(Math.abs(c.toShore(...out(0)))).toBeLessThan(8);
  expect(c.toShore(...out(60))).toBeGreaterThan(30);
  expect(c.toShore(...out(-60))).toBeLessThan(-20);
  for (const m of [20, 50, 100]) expect(c.height(...out(m))).toBeCloseTo(W.source.land(...toGeodetic(a, ...out(m))), 0);
});

test("Edmunds's swell runs to its star, and the player's own takes its place", () => {
  // (at 0° N 0° E, the star over the equator to the east, then over the north)
  expect(starAzimuth([1, 0, 0], [0.5, 0.8, 0])).toBeCloseTo(Math.PI / 2, 9);
  expect(starAzimuth([1, 0, 0], [0.5, 0, 0.8])).toBeCloseTo(0, 9);
  // (45° N 90° E, the star straight south of it)
  const u = [0, Math.SQRT1_2, Math.SQRT1_2];
  expect(Math.abs(starAzimuth(u, [0, 1, 0]))).toBeCloseTo(Math.PI, 9);
  const sea = edmundsSea(5.5, 1, 2);
  expect([sea.swell.hs, sea.swell.tp, sea.swell.to, sea.wind.to]).toEqual([1.2, 10, 2, 1]);
  expect(pickedSea(sea, "calm", 0).swell.hs).toBe(0);
  expect(pickedSea(sea, "auto", 0)).toBe(sea);
});

test("Edmunds's seabed deepens under the water alone: no shoreline moves, no canyon river changes", async () => {
  expect(edmundsSeabed(0, 0)).toBe(0);
  expect(edmundsSeabed(-3, 0)).toBe(0);
  // (any water, however thin, stays water, and only deeper)
  for (const d of [1e-6, 1e-3, 0.1, 1, 40]) expect(edmundsSeabed(d, 0)).toBeGreaterThan(d);
  // (a river: the depth it had)
  for (const d of [0.5, 30, 300]) expect(edmundsSeabed(d, 0.1)).toBe(d);
  // (it only falls outward: no pool nor bar made of a slope)
  for (let d = 0.05; d < 30; d += 0.05) expect(edmundsSeabed(d + 0.05, 0)).toBeGreaterThan(edmundsSeabed(d, 0) + 0.05 - 1e-9);
  // (the shader's, the same numbers)
  const wgsl = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  expect(wgsl).toContain(`const SEABED_DROP = ${SEABED_DROP.toFixed(1)};`);
  expect(wgsl).toContain(`const SEABED_LENGTH = ${SEABED_LENGTH};`);
  expect(wgsl).toContain("depth + SEABED_DROP * smoothstep(0.06, 0.02, landRaw) * (1.0 - exp(-depth / SEABED_LENGTH))");
});

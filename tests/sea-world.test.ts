// The worlds the near sea lies on (src/sea/world.ts): Edmunds's shore where its relief has it, on its own sphere.
import { expect, test } from "bun:test";
import { Coast, coastAnchor, toGeodetic, toLocal } from "../src/sea/near-coast";
import { edmundsSea, pickedSea, starAzimuth } from "../src/sea/marine";
import { edmundsSample, edmundsSeabed, SEABED_DROP, SEABED_LENGTH } from "../src/terrain";
import { edmundsWorld } from "../src/sea/world";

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

test("Edmunds's land stands where it stood before its seabed was redrawn (main, e612f98cb): the camp, the sites, the reference shores, the globe", () => {
  // (latitude, longitude [°], the height then [m], a depth under 0; the whole comparison: 780 000 places, none moved, no shoreline either)
  const were: [number, number, number][] = [
    [-4, 123, 380],
    [-4.117, 123.092, 39.211],
    [-54, 174, 232.78],
    [0, 195.7023, 7.782],
    [-18, 126, 138.509],
    [-66, 160, 5478.515],
    [-34, 216, 2043.783],
    [-72, 156, 842.328],
    [-84, 180, 5091.51],
    [2.5, 136.98103, 0.002],
    [0, 195.703053, 0.004],
    [20, 211.337921, -0.001],
    [10, 210.27922, 0.003],
    [20, 207.252704, -0.059],
    [18, 92.955332, 0],
    [-70, 0, -98.482],
    [-32.3, 83.31, 530.188],
    [5.4, 166.62, 580.831],
    [43.1, 249.93, 2703.836],
    [-59.2, 333.24, 381.672],
    [-21.5, 56.55, 1237.513],
    [16.2, 139.86, 446.094],
    [53.9, 223.17, -279.705],
    [-48.4, 306.48, 3095.822],
    [-10.7, 29.79, 661.615],
    [27, 113.1, 2252.359],
    [64.7, 196.41, 1066.723],
    [-37.6, 279.72, 248.774],
    [0.1, 3.03, -79.006],
    [37.8, 86.34, 2350.028],
    [-64.5, 169.65, 3033.951],
    [-26.8, 252.96, 678.271],
    [10.9, 336.27, 52.46],
    [48.6, 59.58, -149.917],
    [-53.7, 142.89, 22.381],
    [-16, 226.2, 6.959],
    [21.7, 309.51, 958.142],
    [59.4, 32.82, 354.211],
    [-42.9, 116.13, 282.565],
    [-5.2, 199.44, -132.224],
    [32.5, 282.75, 456.032],
    [-69.8, 6.06, 27.906],
    [-32.1, 89.37, 666.114],
    [5.6, 172.68, -13.549],
    [43.3, 255.99, -136.702],
    [-59, 339.3, 650.398],
    [-21.3, 62.61, 1058.54],
    [16.4, 145.92, 169.141],
    [54.1, 229.23, -259.713],
    [-48.2, 312.54, 804.828],
    [-10.5, 35.85, 673.192],
    [27.2, 119.16, 376.647],
    [64.9, 202.47, 418.95],
    [-37.4, 285.78, 3381.075],
    [0.3, 9.09, -74.447],
    [38, 92.4, 3201.463],
    [-64.3, 175.71, 3243.665],
    [-26.6, 259.02, 4073.731],
    [11.1, 342.33, -209.125],
    [48.8, 65.64, -63.237],
  ];
  let land = 0;
  for (const [lat, lon, was] of were) {
    const a = (lat * Math.PI) / 180,
      o = (lon * Math.PI) / 180,
      s = edmundsSample([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], 6371e3, 0.05);
    // (a hand's width: another machine's sines)
    if (was > 0.1) expect([lat, lon, s.depth, Math.abs(s.h - was) < 0.05]).toEqual([lat, lon, 0, true]);
    else if (was < -0.1) expect([lat, lon, s.h, s.depth > -was - 0.05]).toEqual([lat, lon, 0, true]);
    if (was > 0.1) land++;
  }
  expect(land).toBeGreaterThan(20);
});

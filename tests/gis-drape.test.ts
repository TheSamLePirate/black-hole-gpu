// The GIS drape's geometry (docs/PLAN-GIS-VIEWER-AAA.md G2): a pixel's ground point found in 32-bit floats, as the GPU does it,
// against doubles — the positive witness: the naive way (an absolute latitude in floats) misses by decimetres where ours holds
// the centimetre —; and the atlas's levels round the camera.

import { describe, expect, test } from "bun:test";
import { DRAPE_LEVELS, DRAPE_TILES, drapeGeo, drapeLevels, mercXY, pixelGeo, pixelGeoExact } from "../src/gis/drape-math";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

type Vec3 = [number, number, number];
const D = Math.PI / 180;
const f = Math.fround;
/** metres along the ground of an angle error at latitude φ: (north, east) */
const metres = (dLat: number, dLon: number, lat: number) => [Math.abs(dLat) * 6.37e6, Math.abs(dLon) * 6.39e6 * Math.cos(lat)];

/** a ground point seen from a camera: the camera at (lat, lon, h), the point at a bearing and distance on the ellipsoid, height hp */
function scene(lat: number, lon: number, h: number, north: number, east: number, hp: number) {
  const p0 = geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, h) as Vec3;
  const lat1 = lat * D + north / 6.37e6,
    lon1 = lon * D + east / (6.39e6 * Math.cos(lat * D));
  const p1 = geodeticToCart(WGS84_A, WGS84_F, lat1, lon1, hp) as Vec3;
  return { p0, d: [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]] as Vec3 };
}

describe("a pixel's ground point in floats", () => {
  const cases: [string, number, number, number, number, number, number, number][] = [
    // name, lat, lon, cam h, north, east, point h, tolerance [m]
    ["Chamonix, street level, 300 m", 45.92, 6.87, 1100, 200, -220, 1040, 0.02],
    ["Chamonix, a summit 10 km off", 45.92, 6.87, 1500, 7000, 7000, 4800, 0.06],
    ["Paris from 3 km, 40 km ahead", 48.85, 2.35, 3000, 40_000, 5000, 60, 1],
    ["from 30 km up, 250 km off", 45, 7, 30_000, 180_000, 170_000, 500, 40],
    ["across the antimeridian", -17.7, 179.99, 2000, 1500, 3000, 10, 0.05],
    ["the far north", 78.2, 15.6, 800, 2000, -3000, 100, 0.05],
  ];
  for (const [name, lat, lon, h, n, e, hp, tol] of cases)
    test(name, () => {
      const { p0, d } = scene(lat, lon, h, n, e, hp);
      const G = drapeGeo(p0);
      const truth = pixelGeoExact(p0, d);
      const gpu = pixelGeo(d, G, f);
      const [mn, me] = metres(gpu.dLat - truth.dLat, gpu.dLon - truth.dLon, lat * D);
      expect(mn).toBeLessThan(tol);
      expect(me).toBeLessThan(tol);
      // (the Mercator row: the same error in its own units, ψ' = sec φ)
      expect(Math.abs(gpu.dPsi - truth.dPsi) * Math.cos(lat * D) * 6.37e6).toBeLessThan(tol * 1.5 + 0.01);
    });

  test("positive witness: an absolute position in floats misses by decimetres; ours holds the centimetre", () => {
    // (points 1 cm apart along a 1 m line on the ground: their latitude from an Earth-fixed position rounded to floats, against
    // ours from the offset; the truth in doubles)
    const base = scene(45.92, 6.87, 1100, 150, 80, 1030);
    const G = drapeGeo(base.p0);
    let naiveErr = 0,
      oursErr = 0;
    for (let i = 0; i < 100; i++) {
      const d: Vec3 = [base.d[0] + i * 0.007, base.d[1] - i * 0.004, base.d[2] + i * 0.006];
      const p: Vec3 = [base.p0[0] + d[0], base.p0[1] + d[1], base.p0[2] + d[2]];
      const truthLat = cartToGeodetic(WGS84_A, WGS84_F, p).lat;
      const naive = cartToGeodetic(WGS84_A, WGS84_F, [f(p[0]), f(p[1]), f(p[2])]).lat - truthLat;
      const ours = G.lat + pixelGeo(d, G, f).dLat - truthLat;
      naiveErr = Math.max(naiveErr, Math.abs(naive) * 6.37e6);
      oursErr = Math.max(oursErr, Math.abs(ours) * 6.37e6);
    }
    expect(naiveErr).toBeGreaterThan(0.1);
    expect(oursErr).toBeLessThan(0.02);
  });
});

describe("the atlas's levels", () => {
  test("the finest follows the ground under a pixel, each coarser holds the camera inside its middle", () => {
    const L = drapeLevels(45.92 * D, 6.87 * D, 0.8);
    expect(L.length).toBe(DRAPE_LEVELS);
    // (0.8 m a pixel at 46°: zoom 17 — 0.83 m a texel)
    expect(L[0]!.z).toBe(17);
    for (let k = 0; k < L.length; k++) {
      const l = L[k]!;
      expect(l.z).toBe(17 - k);
      expect(l.u).toBeGreaterThan(1 / DRAPE_TILES);
      expect(l.u).toBeLessThan(1 - 1 / DRAPE_TILES);
      expect(l.v).toBeGreaterThan(1 / DRAPE_TILES);
      expect(l.v).toBeLessThan(1 - 1 / DRAPE_TILES);
      // (Δλ of one tile moves the coordinate by a quarter)
      expect(l.s * ((2 * Math.PI) / 2 ** l.z)).toBeCloseTo(1 / DRAPE_TILES, 9);
    }
  });
  test("from orbit: the coarse levels only, the whole world in the last", () => {
    const L = drapeLevels(10 * D, 20 * D, 20_000);
    expect(L[0]!.z).toBe(3);
    expect(L.at(-1)!.z).toBe(0);
    expect(L.at(-1)!.x0).toBe(0);
    const [X] = mercXY(10 * D, 20 * D);
    expect(L.at(-1)!.u).toBeCloseTo(X / DRAPE_TILES, 9);
  });
  test("the deepest data's zoom caps the finest level", () => {
    expect(drapeLevels(48 * D, 2 * D, 0.1, 19)[0]!.z).toBe(19);
  });
  test("a level's texture coordinate moves with Δλ and −Δψ as the grid does", () => {
    const lat = 45.9 * D,
      lon = 6.8 * D;
    const L = drapeLevels(lat, lon, 1);
    const l = L[2]!;
    const dLon = 0.002 * D,
      dLat = -0.0015 * D;
    const [X1, Y1] = mercXY(lat + dLat, lon + dLon);
    const n = 2 ** l.z;
    const dPsi = Math.atanh(Math.sin(lat + dLat)) - Math.atanh(Math.sin(lat));
    expect(l.u + dLon * l.s).toBeCloseTo((X1 * n - l.x0) / DRAPE_TILES, 9);
    expect(l.v - dPsi * l.s).toBeCloseTo((Y1 * n - l.y0) / DRAPE_TILES, 9);
  });
});

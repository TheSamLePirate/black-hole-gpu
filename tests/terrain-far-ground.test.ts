import { describe, expect, test } from "bun:test";
import type { Vec3 } from "../src/math/vec3";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import type { LocalPatch } from "../src/system/local-patch";
import { TERRAIN_CACHE_ROUNDS, terrainWindow } from "../src/system/terrain-cache-layout";
import { farGridIndices } from "../src/system/terrain-raster";
import { TERRAIN_FAR_COLS, TERRAIN_FAR_ROWS, terrainFarFrame } from "../src/system/terrain-raster-frame";

// The far ground's grid (terrain-raster.ts farVs): the ground past the terrain cache's last ring, out to the horizon — drawn by the
// raster since main lost its march (trace.wgsl NEAR_GROUND). What its uniform must hold for the grid to leave no gap: the view's
// azimuths, all of them covered; its first row inside the ring's nearest side; its last past the horizon of a high summit.

const RAD = Math.PI / 180;
const LEVEL = 6;

/** an eye at (lat, lon) [°], h [m] up, looking at an azimuth and an elevation [°], its half-widths tx, ty */
function view(lat: number, lon: number, h: number, az: number, el: number, tx = 1.0, ty = 0.56) {
  const eye = geodeticToCart(WGS84_A, WGS84_F, lat * RAD, lon * RAD, h) as Vec3;
  const near = {
    centre: eye.map((x) => -x / WGS84_A) as Vec3,
    axes: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
  } as unknown as LocalPatch;
  const [sl, cl, sp, cp] = [Math.sin(lon * RAD), Math.cos(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD)];
  const [up, east, north] = [
    [cp * cl, cp * sl, sp],
    [-sl, cl, 0],
    [-sp * cl, -sp * sl, cp],
  ] as [Vec3, Vec3, Vec3];
  const [sa, ca, se, ce] = [Math.sin(az * RAD), Math.cos(az * RAD), Math.sin(el * RAD), Math.cos(el * RAD)];
  const sum = (a: number, b: number, c: number) => [0, 1, 2].map((k) => a * east[k]! + b * north[k]! + c * up[k]!);
  const u = new Float32Array(36);
  u.set([...sum(ca, -sa, 0), tx], 12);
  u.set([...sum(-sa * se, -ca * se, ce), ty], 16);
  u.set([...sum(sa * ce, ca * ce, se), 0], 20);
  const window = terrainWindow(null, lon * RAD, lat * RAD, TERRAIN_CACHE_ROUNDS[LEVEL]!);
  return { near, u, window };
}
const frame = (v: ReturnType<typeof view>, ring = true) => terrainFarFrame(v.near, v.u, ring ? v.window : null, ring ? LEVEL : 0, 0, 1);
const turn = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

describe("the far ground's frame", () => {
  test("its columns cover the view's azimuths, whatever the heading — across the south too", () => {
    for (const az of [0, 45, 90, 179, 180, 181, 270, 359]) {
      const f = frame(view(46, 7, 3000, az, 0))!;
      const span = f[7]! * TERRAIN_FAR_COLS;
      const half = Math.atan(1.0);
      const from = turn(az * RAD - half - f[3]!);
      expect(from).toBeGreaterThan(0);
      expect(from + 2 * half).toBeLessThan(span);
      // (and not the whole turn: the columns where the view is)
      expect(span).toBeLessThan(2 * half + 0.3);
    }
  });
  test("the vertical in the image — looking straight down from high — takes every azimuth", () => {
    const f = frame(view(46, 7, 90_000, 30, -89), false)!;
    expect(f[7]! * TERRAIN_FAR_COLS).toBeCloseTo(2 * Math.PI, 4);
  });
  test("its first row lies inside the ring's nearest side, its last past the summits' horizon", () => {
    for (const lat of [0, 46, -60, 69]) {
      const f = frame(view(lat, 7, 3000, 90, 0))!;
      const nearest = f[15]! * WGS84_A;
      // (the level's window ~±314 km north and south, × cos of its latitude east and west, half of it at the least when held)
      expect(nearest).toBeGreaterThan(20);
      expect(nearest).toBeLessThan(314_000 * Math.cos(Math.max(Math.abs(lat) - 3, 0) * RAD));
      const horizon = Math.sqrt(2 * 3000 * WGS84_A) + Math.sqrt(2 * 9000 * WGS84_A);
      expect(f[11]! * WGS84_A).toBeGreaterThan(horizon);
      expect(f[11]!).toBeGreaterThan(f[15]!);
    }
  });
  test("no ring drawn (over 70° of latitude, a teleport): the grid from the feet", () => {
    const f = frame(view(80, 7, 3000, 90, 0), false)!;
    expect(f[15]! * WGS84_A).toBeCloseTo(20, 1);
    expect(f[17]).toBe(0);
  });
  test("looking down inside the rings: none of it drawn; at the horizon: drawn", () => {
    expect(frame(view(46, 7, 3000, 90, -80, 0.3, 0.17))).toBeNull();
    expect(frame(view(46, 7, 3000, 90, 0, 0.3, 0.17))).not.toBeNull();
  });
});

test("its triangles: two a cell, every vertex a uint16's, every side shared once each way but the border's", () => {
  const ix = farGridIndices();
  const vertices = (TERRAIN_FAR_COLS + 1) * (TERRAIN_FAR_ROWS + 1);
  expect(vertices).toBeLessThanOrEqual(65_536);
  expect(ix.length).toBe(6 * TERRAIN_FAR_COLS * TERRAIN_FAR_ROWS);
  const sides = new Set<number>();
  for (let t = 0; t < ix.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const side = ix[t + k]! * vertices + ix[t + ((k + 1) % 3)]!;
      expect(sides.has(side)).toBe(false);
      sides.add(side);
    }
  let border = 0;
  for (const s of sides) if (!sides.has((s % vertices) * vertices + Math.floor(s / vertices))) border++;
  expect(border).toBe(2 * (TERRAIN_FAR_COLS + TERRAIN_FAR_ROWS));
});

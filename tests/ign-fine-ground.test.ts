// IgnLand.fineGround (20 Dec 2026 — Sam: « fais le pont de Pomier et de St-Jean-de-Valériscle parfaits »): the decks' ends on the
// ground the relief draws — the IGN's z 17 tiles, read between their texels' centres as earth-tiles' heightAt reads its finest level
// (sampleLevel, bilinear) —, not on the survey's 7 m blocks. Witnesses: the value read is the page's at the same place (positive);
// beyond its budget, or with no data, none (negative); the LiDAR's gap filled from RGE ALTI.
import { describe, expect, test } from "bun:test";
import { IGN_LIDAR, IGN_RGEALTI, sampleLevel } from "../src/system/earth-tiles";
import { FINE_Z, IgnLand } from "../src/system/ign-canopy";

const D = Math.PI / 180;
const N = 256;
/** a z 17 place's global pixel coordinates */
const pix = (lat: number, lon: number) => ({
  gx: ((lon + 180) / 360) * 2 ** FINE_Z * N,
  gy: ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * 2 ** FINE_Z * N,
});
/** a field over the global pixels — a plane with a fold, so a misplaced texel shows */
const field = (X: number, Y: number) => 200 + 0.37 * (X % 1000) - 0.21 * (Y % 1000) + ((X + 2 * Y) % 3);
/** a WMS-R tile of that field: its URL's box tells the tile (x, y) — row 0 the north */
function tileOf(url: string): { x: number; y: number; layer: string } {
  const u = new URL(url);
  const [x0, , , y1] = u.searchParams.get("BBOX")!.split(",").map(Number) as [number, number, number, number];
  const C = Math.PI * 6378137,
    s = (2 * C) / 2 ** FINE_Z;
  return { x: Math.round((x0 + C) / s), y: Math.round((C - y1) / s), layer: u.searchParams.get("LAYERS")! };
}
function grid(x: number, y: number, hole?: (i: number, j: number) => boolean): ArrayBuffer {
  const v = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v[j * N + i] = hole?.(i, j) ? -99999 : field(x * N + i, y * N + j);
  return v.buffer;
}

describe("IgnLand.fineGround — the decks' ends on the ground drawn", () => {
  const pomier = { lat: 44.235129, lon: 4.134494 };

  test("positive: it reads the page's finest level at the same place (bilinear between the texels' centres)", async () => {
    const asked: string[] = [];
    const land = new IgnLand(async (url) => {
      asked.push(url);
      const t = tileOf(url);
      return grid(t.x, t.y);
    }, 1000);
    for (const [dlat, dlon] of [
      [0, 0],
      [0.00001, -0.00002],
      [-0.0000123, 0.0000071],
    ] as const) {
      const lat = pomier.lat + dlat,
        lon = pomier.lon + dlon;
      const { gx, gy } = pix(lat, lon);
      // (the page: its level's texels from a corner, sampleLevel at mag 0 — bilinear)
      const page = sampleLevel((i, j) => field(i, j), gx, gy, 0);
      expect(await land.fineGround(lat, lon)).toBeCloseTo(page, 4);
    }
    // (one tile for these, the LiDAR's alone — no hole)
    expect(asked.every((u) => u.includes(IGN_LIDAR))).toBe(true);
    expect(land.fineAsked).toBe(1);
  });

  test("positive: a place by a tile's edge reads its neighbour's texels", async () => {
    const land = new IgnLand(async (url) => {
      const t = tileOf(url);
      return grid(t.x, t.y);
    }, 1000);
    const { gx, gy } = pix(pomier.lat, pomier.lon);
    // (the edge between two tiles across x, a quarter texel short of it)
    const X = (Math.floor(gx / N) + 1) * N - 0.25;
    const lon = (X / (2 ** FINE_Z * N)) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * gy) / (2 ** FINE_Z * N)))) * 180) / Math.PI;
    const page = sampleLevel((i, j) => field(i, j), pix(lat, lon).gx, pix(lat, lon).gy, 0);
    expect(await land.fineGround(lat, lon)).toBeCloseTo(page, 4);
    expect(land.fineAsked).toBe(2);
  });

  test("the LiDAR's holes filled from RGE ALTI; a LiDAR refused (LayerNotDefined) RGE ALTI's whole", async () => {
    const rge = (x: number, y: number) => {
      const v = new Float32Array(grid(x, y));
      for (let k = 0; k < v.length; k++) v[k] = v[k]! + 0.5;
      return v.buffer;
    };
    const holed = new IgnLand(async (url) => {
      const t = tileOf(url);
      return t.layer === IGN_RGEALTI ? rge(t.x, t.y) : grid(t.x, t.y, () => true);
    }, 1000);
    const { gx, gy } = pix(pomier.lat, pomier.lon);
    const page = sampleLevel((i, j) => field(i, j), gx, gy, 0);
    expect(await holed.fineGround(pomier.lat, pomier.lon)).toBeCloseTo(page + 0.5, 4);
    const refused = new IgnLand(async (url) => {
      const t = tileOf(url);
      if (t.layer === IGN_LIDAR) throw new Error(`HTTP 400 (LayerNotDefined): ${url}`);
      return rge(t.x, t.y);
    }, 1000);
    expect(await refused.fineGround(pomier.lat, pomier.lon)).toBeCloseTo(page + 0.5, 4);
  });

  test("negative: beyond its budget, or no data at all, none (NaN) — the scene's own ground then", async () => {
    let calls = 0;
    const land = new IgnLand(async (url) => {
      calls++;
      const t = tileOf(url);
      return grid(t.x, t.y);
    }, 1000);
    expect(await land.fineGround(pomier.lat, pomier.lon, 0)).toBeNaN();
    expect(calls).toBe(0);
    const none = new IgnLand(async (url) => {
      const t = tileOf(url);
      return grid(t.x, t.y, () => true);
    }, 1000);
    expect(await none.fineGround(pomier.lat, pomier.lon)).toBeNaN();
  });

  test("negative: the positive witness sees a read half a texel aside (the texels' corners for their centres)", async () => {
    const land = new IgnLand(async (url) => {
      const t = tileOf(url);
      return grid(t.x, t.y);
    }, 1000);
    const { gx, gy } = pix(pomier.lat, pomier.lon);
    const fine = await land.fineGround(pomier.lat, pomier.lon);
    const aside = sampleLevel((i, j) => field(i, j), gx + 0.5, gy + 0.5, 0);
    expect(Math.abs(fine - aside)).toBeGreaterThan(0.05);
  });
});

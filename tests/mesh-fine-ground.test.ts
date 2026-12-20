// MeshGround.fineGround (20 Dec 2026 — the Luxembourg bridges' ends, e2e bridges-joints): a deck's end on the ground the relief
// draws over Luxembourg and Switzerland — the page's MeshTerrain.heights at z 17 (the ACT's meshes of level 17 drawn into the
// Mercator tile), read between the texels' centres as earth-tiles' heightAt reads its finest level —, not on the scenery's level-14
// meshes. Witnesses: the value read is the page's at the same place (positive); half a texel aside it is not; beyond its budget,
// without a mesh or before the layer is known, none (negative).
import { afterEach, describe, expect, test } from "bun:test";
import { sampleLevel } from "../src/system/earth-tiles";
import { FINE_N, FINE_Z, MeshGround, MeshTerrain } from "../src/system/national";
import { geodeticTileBox } from "../src/system/quantized-mesh";

const D = Math.PI / 180;
/** a quantized-mesh tile's bytes (tests/national.test.ts's encoder: zig-zag deltas, 16-bit high-water-mark indices) */
function encodeMesh(u: number[], v: number[], h: number[], minH: number, maxH: number, tri: number[]): ArrayBuffer {
  const n = u.length;
  const buf = new ArrayBuffer(92 + 6 * n + 4 + 2 * tri.length);
  const dv = new DataView(buf);
  dv.setFloat32(24, minH, true);
  dv.setFloat32(28, maxH, true);
  dv.setUint32(88, n, true);
  let o = 92;
  for (const arr of [u, v, h.map((x) => Math.round(((x - minH) / (maxH - minH)) * 32767))]) {
    let prev = 0;
    for (const a of arr) {
      const d = a - prev;
      prev = a;
      dv.setUint16(o, ((d << 1) ^ (d >> 31)) & 0xffff, true);
      o += 2;
    }
  }
  dv.setUint32(o, tri.length / 3, true);
  o += 4;
  let top = 0;
  for (const i of tri) {
    const code = top - i;
    dv.setUint16(o, code, true);
    o += 2;
    if (code === 0) top++;
  }
  return buf;
}
/** the ground's field [m]: steep and folded, so a misplaced texel shows (a valley's side, 30 % across) */
const field = (lon: number, lat: number) => 300 + 25_000 * (lon - 6.13) - 18_000 * (lat - 49.61) + 4 * Math.sin(lon * 40_000);
/** a level-g mesh of that field: its corners and its middle, four triangles */
function meshOf(url: string): ArrayBuffer {
  const [g, x, y] = url.split("/").slice(-3).map(Number) as [number, number, number];
  const b = geodeticTileBox(g, x, y);
  const u = [0, 32767, 16384, 32767, 0],
    v = [0, 0, 16384, 32767, 32767];
  const h = u.map((a, i) => field(b[0] + (a / 32767) * (b[2] - b[0]), b[1] + (v[i]! / 32767) * (b[3] - b[1])));
  return encodeMesh(u, v, h, Math.min(...h) - 1, Math.max(...h) + 1, [0, 1, 2, 1, 3, 2, 3, 4, 2, 4, 0, 2]);
}
const urlOf = (g: number, x: number, y: number) => `https://mesh.test/${g}/${x}/${y}`;
/** a z 17 place's global pixel coordinates, its tile */
const pix = (lat: number, lon: number) => {
  const t = 2 ** FINE_Z;
  const gx = ((lon + 180) / 360) * t * FINE_N,
    gy = ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t * FINE_N;
  return { gx, gy, x: Math.floor(gx / FINE_N), y: Math.floor(gy / FINE_N) };
};

describe("MeshGround.fineGround — the Luxembourg decks' ends on the ground drawn", () => {
  const adolphe = { lat: 49.60902, lon: 6.12795 };
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** the page's tile: MeshTerrain.heights at z 17 over the same meshes (earth-tiles LUX.heights) */
  async function pageTile(x: number, y: number): Promise<Float32Array> {
    globalThis.fetch = (async (u: string) => new Response(meshOf(String(u)))) as unknown as typeof fetch;
    const page = new MeshTerrain({ url: urlOf, level: (z) => Math.min(z, 17) });
    return (await page.heights(FINE_Z, x, y, new AbortController().signal))!;
  }

  test("positive: it reads the page's finest level at the same place; negative: half a texel aside it does not", async () => {
    const asked: string[] = [];
    const land = new MeshGround(async (u) => (asked.push(u), meshOf(u)), 14, urlOf, undefined, 17);
    let read = 0;
    for (const [dlat, dlon] of [
      [0, 0],
      [0.000011, -0.000023],
      [-0.0000137, 0.0000071],
    ] as const) {
      const lat = adolphe.lat + dlat,
        lon = adolphe.lon + dlon;
      const { gx, gy, x, y } = pix(lat, lon);
      const tile = await pageTile(x, y);
      const at = (i: number, j: number) => tile[(j - y * FINE_N) * FINE_N + (i - x * FINE_N)]!;
      // (the page: its level's texels from a corner, sampleLevel at mag 0 — bilinear; a place a texel from the tile's edge)
      if (gx - x * FINE_N < 1 || gy - y * FINE_N < 1 || gx - x * FINE_N > FINE_N - 2 || gy - y * FINE_N > FINE_N - 2) continue;
      const page = sampleLevel(at, gx, gy, 0);
      const got = await land.fineGround(lat, lon);
      expect(got).toBeCloseTo(page, 3);
      // (the witness has teeth: half a texel east, the page's value parts from it by more than 5 cm)
      expect(Math.abs(sampleLevel(at, gx + 0.5, gy, 0) - got)).toBeGreaterThan(0.05);
      read++;
    }
    expect(read).toBe(3);
    // (the page's meshes, of level 17: a z 17 tile's two across, one or two down)
    expect(asked.every((u) => u.includes("/17/"))).toBe(true);
    expect(land.fine.asked).toBe(1);
  });

  test("negative: beyond its budget, without a mesh there, before the layer is known — none (NaN), the scene's own ground then", async () => {
    const land = new MeshGround(async (u) => meshOf(u), 14, urlOf, undefined, 17);
    expect(Number.isFinite(await land.fineGround(adolphe.lat, adolphe.lon, 1))).toBe(true);
    // (another tile, the budget of one spent)
    expect(await land.fineGround(adolphe.lat + 0.01, adolphe.lon, 1)).toBeNaN();
    const none = new MeshGround(
      async (u) => meshOf(u),
      14,
      () => null,
      undefined,
      17,
    );
    expect(await none.fineGround(adolphe.lat, adolphe.lon)).toBeNaN();
    const refused = new MeshGround(
      async () => {
        throw new Error("HTTP 503");
      },
      14,
      urlOf,
      undefined,
      17,
    );
    expect(await refused.fineGround(adolphe.lat, adolphe.lon)).toBeNaN();
    expect(refused.errors.length).toBeGreaterThan(0);
    const unknown = new MeshGround(
      async (u) => meshOf(u),
      14,
      urlOf,
      async () => false,
      17,
    );
    expect(await unknown.fineGround(adolphe.lat, adolphe.lon)).toBeNaN();
  });

  test("its finish runs on each tile once — the relief's own preparation (the inland water levelled)", async () => {
    const land = new MeshGround(async (u) => meshOf(u), 14, urlOf, undefined, 17);
    let ran = 0;
    land.fine.finish = async (_z, _x, _y, h) => {
      ran++;
      return h.map((v) => v - 2);
    };
    const { gx, gy, x, y } = pix(adolphe.lat, adolphe.lon);
    const tile = await pageTile(x, y);
    const page = sampleLevel((i, j) => tile[(j - y * FINE_N) * FINE_N + (i - x * FINE_N)]!, gx, gy, 0);
    expect(await land.fineGround(adolphe.lat, adolphe.lon)).toBeCloseTo(page - 2, 3);
    await land.fineGround(adolphe.lat + 0.000005, adolphe.lon);
    expect(ran).toBe(1);
  });
});

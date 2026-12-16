import { expect, test } from "bun:test";
import { RASTER_CEIL_BAND_M, RASTER_CEIL_M, rasterCeiling } from "../src/system/terrain-cache-layout";

// PLAN-REGLAGES-MACHINES D16 (Sam, 16 Dec 2026 — ANALYSE-ORBITE-TRACEE §3): the Earth's raster up to 100 km in a band, not a plain
// comparison each frame. A height walked up and down across 100 km by a few hundred metres — an orbit grazing it — switches the
// pipeline only once each way, at 102 km going up, 98 km coming down.

/** the pipeline each frame along heights [m], the band's state carried as the renderer carries it (terrainRasterWas) */
const walk = (hs: number[], ceil: (was: boolean) => number) => {
  let was = false;
  return hs.map((h) => (was = h < ceil(was)));
};

test("the band: 102 km to leave the raster, 98 km to enter it", () => {
  expect(rasterCeiling(true)).toBe(RASTER_CEIL_M + RASTER_CEIL_BAND_M);
  expect(rasterCeiling(false)).toBe(RASTER_CEIL_M - RASTER_CEIL_BAND_M);
  expect([rasterCeiling(true), rasterCeiling(false)]).toEqual([102_000, 98_000]);
});

test("an orbit grazing 100 km: one switch each way with the band; a switch every frame with a plain 100 km (negative witness)", () => {
  // (down from 105 km to 95, then grazing 100 km ± 300 m for 20 frames, then up to 105)
  const hs = [
    ...Array.from({ length: 11 }, (_, i) => 105_000 - i * 1_000),
    ...Array.from({ length: 20 }, (_, i) => 100_000 + (i % 2 ? 300 : -300)),
    ...Array.from({ length: 11 }, (_, i) => 95_000 + i * 1_000),
  ];
  const switches = (s: boolean[]) => s.slice(1).filter((x, i) => x !== s[i]).length;
  const band = walk(hs, rasterCeiling);
  expect(switches(band)).toBe(2);
  // (raster from 97 km on the way down — under 98 —, traced again from 102 km on the way up)
  expect(band[hs.indexOf(97_000)]).toBe(true);
  expect(band[hs.lastIndexOf(101_000)]).toBe(true);
  expect(band[hs.lastIndexOf(102_000)]).toBe(false);
  const plain = walk(hs, () => 100_000);
  expect(switches(plain)).toBeGreaterThanOrEqual(20);
});

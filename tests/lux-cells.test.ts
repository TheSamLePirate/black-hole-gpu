import { expect, test } from "bun:test";
import { NOTABLE_BRIDGES } from "../src/system/bridge-catalogue";
import { notableDeckAxis, notableParts } from "../src/system/bridge-notable";
import { CellSource, readHeader, readRecord, RecordFlag } from "../src/system/building-cells";
import { lurefToWgs84, wgs84ToLuref } from "../src/system/cog";
import { ForestCellFlag, readForestHeader, readForestWord } from "../src/system/forest-cells";
import { buildLuxBuildingCell } from "../src/system/lux-buildings";
import { buildLuxForestCell, luxCellOf } from "../src/system/lux-trees";
import { LUX_ZONE_SCHEMA, ZONE_PROFILES, ZONE_SCHEMA, zoneChains, zoneDuration, zoneEstimate, zoneSchemaFor } from "../src/system/zones";

test("lurefToWgs84: exact inverse of wgs84ToLuref across Luxembourg (< 1 cm)", () => {
  for (const [lat, lon] of [
    [49.6117, 6.1319], // Luxembourg-Ville
    [49.6233, 6.2044], // ELLX
    [50.1575, 6.0369], // Kneiff
    [49.4706, 6.3653], // Schengen
  ]) {
    const [e, n] = wgs84ToLuref(lat!, lon!);
    const [lat2, lon2] = lurefToWgs84(e, n);
    expect(Math.abs(lat2 - lat!)).toBeLessThan(1e-7);
    expect(Math.abs(lon2 - lon!)).toBeLessThan(1e-7);
  }
});

test("LU-4 buildLuxForestCell: packs real LiDAR 2024 trees into standard KFC1 cells with exact heights", () => {
  const [cx, cy] = luxCellOf(49.66, 6.19); // Grünewald forest
  const buf = buildLuxForestCell(cx, cy, [
    { lat: 49.66, lon: 6.19, height: 24.4, kind: "broadleaf" },
    { lat: 49.6602, lon: 6.1903, height: 18.2, kind: "conifer" },
    { lat: 49.6604, lon: 6.1906, height: 3.0, kind: "shrub" },
  ]);
  const h = readForestHeader(buf);
  expect(h).not.toBeNull();
  expect(h!.x).toBe(cx);
  expect(h!.y).toBe(cy);
  expect(h!.flags & ForestCellFlag.Canopy).toBe(ForestCellFlag.Canopy);
  expect(h!.candidates).toBe(3);

  const words = new Uint16Array(buf, 64);
  const heights: number[] = [];
  for (const w of words) if (w) heights.push(readForestWord(w).canopy);
  heights.sort((a, b) => a - b);
  expect(heights.length).toBe(3);
  expect(heights[0]).toBeCloseTo(3.0, 1);
  expect(heights[1]).toBeCloseTo(18.2, 1);
  expect(heights[2]).toBeCloseTo(24.4, 1);
});

test("LU-5 buildLuxBuildingCell: packs BD-L-Bati3D 2023 buildings into KBC1 with WGS84 ground + roof shape", () => {
  const [cx, cy] = luxCellOf(49.6203, 6.1462); // Kirchberg
  const { buf } = buildLuxBuildingCell(
    cx,
    cy,
    [
      {
        id: "KIRCH-01",
        ring: [
          [6.146, 49.6202],
          [6.1464, 49.6202],
          [6.1464, 49.6204],
          [6.146, 49.6204],
        ],
        groundMsl: 330.0,
        eave: 72.0,
        roof: 4.5,
      },
    ],
    () => 48.0,
  );
  const h = readHeader(buf);
  expect(h?.source).toBe(CellSource.LuxBati3D);
  expect(h?.count).toBe(1);
  const r0 = readRecord(buf, 0);
  expect(r0.ground).toBeCloseTo(378.0, 1); // 330 MSL + 48.0 N (WGS84)
  expect(r0.eave).toBeCloseTo(72.0, 1);
  expect(r0.roof).toBeCloseTo(4.5, 1);
  expect(r0.flags & RecordFlag.GroundKnown).toBe(RecordFlag.GroundKnown);
  expect(r0.roofShape).toBe("hipped");
});

test("LU-6 Luxembourg iconic bridges: Pont Rouge, Pont Adolphe, Passerelle generate valid viaduct solids", () => {
  const ids = ["pont-grande-duchesse-charlotte", "pont-adolphe", "viaduc-petrusse-passerelle"];
  const frame = {
    local: (lat: number, lon: number, h: number) => [lon * 72000, lat * 111200, h] as [number, number, number],
    ground: () => 250 + 48,
    geoid: () => 48,
  };
  for (const id of ids) {
    const nb = NOTABLE_BRIDGES.find((b) => b.id === id);
    expect(nb).toBeDefined();
    const axis = notableDeckAxis(nb!, frame);
    expect(axis.length).toBeGreaterThan(5);
    const parts = notableParts(nb!, frame);
    expect(parts.solids.length).toBeGreaterThan(5);
    expect(parts.cables.length).toBe(0);
  }
});

test("LU-7 offline zone over Luxembourg-Ville: ACT ortho & terrain meshes, no IGN, realistic estimate", () => {
  expect(ZONE_SCHEMA).toBe(2);
  expect(zoneSchemaFor({ lat: 48.8566, lon: 2.3522, radiusKm: 20 })).toBe(2); // Paris untouched
  expect(zoneSchemaFor({ lat: 49.6117, lon: 6.1319, radiusKm: 8 })).toBe(LUX_ZONE_SCHEMA); // Luxembourg -> 3
  const chains = zoneChains(49.6117, 6.1319, 3000, ZONE_PROFILES.low, { relief: true, ortho: true, hlod: false }, 1000);
  const flat = chains.flat();
  expect(flat.some((u) => u.includes("wmts1.geoportail.lu/opendata/wmts/ortho_latest"))).toBe(true);
  expect(flat.some((u) => u.includes("acts3.geoportail.lu/3d-data/3d-tiles/ACT2024_LiDAR_Terrain"))).toBe(true);
  expect(flat.some((u) => u.includes("tiles.mapterhorn.com"))).toBe(true);
  expect(zoneEstimate(chains)).toBeGreaterThan(1_000_000);
  expect(zoneDuration(chains)).toBeGreaterThan(1);
});

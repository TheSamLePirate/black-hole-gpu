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

test("LU-5 review #4: footprint-wide MNS measurement (flat industrial vs pitched residential) & J8-8 KBM1 near mesh parity", async () => {
  const { buildLuxMeshCell, measureLuxBuildingFromMns } = await import("../src/system/lux-buildings");
  const { readMeshHeader } = await import("../src/system/mesh-cells");

  // 1) Large industrial hall (ELLX hangar, 100×80 m = 8000 m²): flat roof, Industriels usage
  const hangarRing: [number, number][] = [
    [-50, -40],
    [50, -40],
    [50, 40],
    [-50, 40],
  ];
  const hangar = measureLuxBuildingFromMns(hangarRing, 370, 8000, () => 388);
  expect(hangar.measured).toBe(true);
  expect(hangar.roofShape).toBe("flat");
  expect(hangar.roof).toBe(0);
  expect(hangar.eave).toBeCloseTo(18, 1);
  expect(hangar.usage).toBe("Industriel");

  // 2) Small residential house (12×8 m = 96 m²) with pitched roof: ridge 3.5 m above eave 6 m
  const houseRing: [number, number][] = [
    [-6, -4],
    [6, -4],
    [6, 4],
    [-6, 4],
  ];
  const house = measureLuxBuildingFromMns(houseRing, 300, 96, (_x, y) => 306 + 3.5 * (1 - Math.abs(y) / 4));
  expect(house.measured).toBe(true);
  expect(house.roofShape).toBe("gabled");
  expect(house.roof).toBeGreaterThan(1.5);
  expect(house.usage).toBe("Résidentiel");

  // 3) KBC1 far cell and KBM1 near mesh cell share exact 1:1 count, source, and generation
  const [cx, cy] = luxCellOf(49.6268, 6.2121);
  const input = [
    {
      id: "ACT_ELLX_A",
      ring: [
        [6.212, 49.6268],
        [6.2125, 49.6268],
        [6.2125, 49.6271],
        [6.212, 49.6271],
      ] as [number, number][],
      groundMsl: 374,
      area: 1200,
      eave: 16,
      roof: 0,
      roofShape: "flat" as const,
      usage: "Commercial et services" as const,
    },
    {
      id: "ACT_ELLX_B",
      ring: [
        [6.213, 49.6268],
        [6.2132, 49.6268],
        [6.2132, 49.627],
        [6.213, 49.627],
      ] as [number, number][],
      groundMsl: 374,
      area: 120,
      eave: 7,
      roof: 2.5,
      roofShape: "gabled" as const,
      usage: "Résidentiel" as const,
    },
  ];
  const gen = 20240101;
  const far = buildLuxBuildingCell(cx, cy, input, () => 48.04, gen);
  const near = buildLuxMeshCell(cx, cy, input, [], () => 48.04, gen);
  const mh = readMeshHeader(near.buf);
  expect(mh).not.toBeNull();
  expect(mh!.source).toBe(CellSource.LuxBati3D);
  expect(mh!.generation).toBe(gen);
  expect(mh!.buildings).toBe(far.records.length);
  expect(near.triangles).toBeGreaterThan(20);
});

test("LU-5 review #5: border-straddling cell merges LuxBati3D inside Luxembourg + Overture outside without duplicates", async () => {
  const { cellStraddlesLuxBorder, mergeBorderBuildingRecords } = await import("../src/system/lux-buildings");
  const { cellOrigin, toCell } = await import("../src/system/building-cells");
  // Interior cell (Luxembourg-Ville) does not straddle
  const [ix, iy] = luxCellOf(49.6117, 6.1319);
  expect(cellStraddlesLuxBorder(ix, iy)).toBe(false);
  // Schengen border cell straddles Luxembourg / Germany / France
  const [bx, by] = luxCellOf(49.4706, 6.3653);
  expect(cellStraddlesLuxBorder(bx, by)).toBe(true);

  const origin = cellOrigin(bx, by);
  const pLux = toCell(origin, 49.4706, 6.363); // inside Luxembourg
  const pPerl = toCell(origin, 49.471, 6.373); // Perl (Germany, outside Luxembourg)
  const mkRec = (east: number, north: number, key: number) => ({
    east,
    north,
    ground: 200,
    eave: 8,
    roof: 2,
    halfLength: 6,
    halfWidth: 5,
    heading: 0,
    roofShape: "gabled" as const,
    flags: RecordFlag.GroundKnown,
    roofMaterial: 0,
    wallMaterial: 0,
    usage: "Résidentiel" as const,
    storeys: 2,
    rank: 0,
    sourceKey: key,
    roofColour: 0,
  });
  const luxRecs = [mkRec(pLux.east, pLux.north, 1001)];
  // Overture has BOTH a duplicate inside Luxembourg AND a foreign building in Perl
  const overtureRecs = [mkRec(pLux.east, pLux.north, 2001), mkRec(pPerl.east, pPerl.north, 2002)];
  const merged = mergeBorderBuildingRecords(bx, by, luxRecs, overtureRecs, 20240101);
  // Duplicate inside Luxembourg dropped; foreign Perl building kept; ranks sequential 0, 1
  expect(merged.records.length).toBe(2);
  expect(merged.records.map((r) => r.sourceKey)).toEqual([1001, 2002]);
  expect(merged.records.map((r) => r.rank)).toEqual([0, 1]);
});

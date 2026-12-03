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

test("LU-5 blocker #3: MNS slope decides roof shape (never area) — synthetic surfaces calibrated on IFD 0 measurements + KBM1 parity", async () => {
  const { buildLuxMeshCell, measureLuxBuildingFromMns } = await import("../src/system/lux-buildings");
  const { readMeshHeader } = await import("../src/system/mesh-cells");

  // 1) Cathédrale Notre-Dame (2453 m², real MNS: zmin=296, steep gothic slate roof slope ~1.8): PITCHED, NOT Industriels
  const cathedralRing: [number, number][] = [
    [-35, -18],
    [35, -18],
    [35, 18],
    [-35, 18],
  ];
  const cathedral = measureLuxBuildingFromMns(cathedralRing, 296, (_x, y) => 296 + 19.4 + 14.6 * (1 - Math.abs(y) / 18));
  expect(cathedral.measured).toBe(true);
  expect(cathedral.roofShape).not.toBe("flat");
  expect(cathedral.roof).toBeGreaterThan(3);
  expect(cathedral.usage).not.toBe("Industriel");

  // 2) Palais grand-ducal (1866 m², real MNS: zmin=301.4, pitched slate roof slope ~1.09): PITCHED, NOT Industriels
  const palaceRing: [number, number][] = [
    [-25, -18],
    [25, -18],
    [25, 18],
    [-25, 18],
  ];
  const palace = measureLuxBuildingFromMns(palaceRing, 301.4, (_x, y) => 301.4 + 21.5 + 4.5 * (1 - Math.abs(y) / 18));
  expect(palace.measured).toBe(true);
  expect(palace.roofShape).not.toBe("flat");
  expect(palace.roof).toBeGreaterThan(1.5);
  expect(palace.usage).not.toBe("Industriel");

  // 3) Hangar Cargolux at ELLX (35259 m², real MNS: flat roof slope ~0.06): FLAT
  const hangarRing: [number, number][] = [
    [-100, -60],
    [100, -60],
    [100, 60],
    [-100, 60],
  ];
  const hangar = measureLuxBuildingFromMns(hangarRing, 374.7, (x) => 374.7 + (x < 0 ? 9.1 : 13.9));
  expect(hangar.measured).toBe(true);
  expect(hangar.roofShape).toBe("flat");
  expect(hangar.roof).toBe(0);

  // 4) Ordinary house (Sandweiler 126 m², real MNS: pitched roof slope ~0.44): PITCHED
  const houseRing: [number, number][] = [
    [-6, -4],
    [6, -4],
    [6, 4],
    [-6, 4],
  ];
  const house = measureLuxBuildingFromMns(houseRing, 330.4, (_x, y) => 330.4 + 9.0 + 2.2 * (1 - Math.abs(y) / 4));
  expect(house.measured).toBe(true);
  expect(house.roofShape).toBe("gabled");
  expect(house.roof).toBeGreaterThan(1.0);

  // 5) Flat-roof stepped office tower (Kirchberg 8307 m², real MNS: podium 15 m + tower 32 m, slope50 ~0.11): FLAT, keeps height
  const towerRing: [number, number][] = [
    [-45, -45],
    [45, -45],
    [45, 45],
    [-45, 45],
  ];
  const tower = measureLuxBuildingFromMns(towerRing, 324, (x, y) => 324 + (Math.abs(x) < 25 && Math.abs(y) < 25 ? 31.7 : 15.0));
  expect(tower.measured).toBe(true);
  expect(tower.roofShape).toBe("flat");
  expect(tower.roof).toBe(0);
  expect(tower.eave).toBeGreaterThan(28);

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

test("LU-5 point C: real committed KBC1 cells classify Cathedral & Grand Ducal Palace as pitched and ELLX hangars as flat", async () => {
  const { readFileSync } = await import("node:fs");
  const { cellOf, cellOrigin, fromCell, readHeader, readRecord } = await import("../src/system/building-cells");
  const manifest = JSON.parse(readFileSync("assets/lux/manifest.json", "utf8")) as {
    buildings: Record<string, { file: string }>;
  };
  const nearestInCell = (lat: number, lon: number) => {
    const { x, y } = cellOf(lat, lon);
    const entry = manifest.buildings[`${x}/${y}`];
    expect(entry).toBeDefined();
    const buf = readFileSync(`assets/lux/buildings/${entry!.file}`);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const h = readHeader(ab)!;
    const orig = cellOrigin(x, y);
    let best = readRecord(ab, 0);
    let bestD = Infinity;
    for (let i = 0; i < h.count; i++) {
      const r = readRecord(ab, i);
      const p = fromCell(orig, r.east, r.north);
      const d = Math.hypot((p.lat - lat) * 111_195, (p.lon - lon) * 111_195 * Math.cos((lat * Math.PI) / 180));
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return { rec: best, distM: bestD };
  };

  // Real Cathédrale Notre-Dame (49.6096, 6.1314) -> pitched gabled roof, eave ~18.8 m, ridge +8.2 m
  const cathedrale = nearestInCell(49.6096, 6.1314);
  expect(cathedrale.distM).toBeLessThan(20);
  expect(cathedrale.rec.roofShape === "gabled" || cathedrale.rec.roofShape === "hipped").toBe(true);
  expect(cathedrale.rec.roof).toBeGreaterThan(4);

  // Real Palais grand-ducal (49.6106, 6.1324) -> pitched gabled roof, eave ~13.8 m, ridge +3.5 m
  const palais = nearestInCell(49.6106, 6.1324);
  expect(palais.distM).toBeLessThan(20);
  expect(palais.rec.roofShape === "gabled" || palais.rec.roofShape === "hipped").toBe(true);
  expect(palais.rec.roof).toBeGreaterThan(2);

  // Real flat-roofed ELLX Luxair/Cargo hall (49.63064, 6.20978) & Cargolux Cargo Center (49.63765, 6.22780)
  const ellxHall = nearestInCell(49.63064, 6.20978);
  expect(ellxHall.distM).toBeLessThan(15);
  expect(ellxHall.rec.roofShape).toBe("flat");
  expect(ellxHall.rec.roof).toBe(0);

  const cargolux = nearestInCell(49.63765, 6.2278);
  expect(cargolux.distM).toBeLessThan(15);
  expect(cargolux.rec.roofShape).toBe("flat");
  expect(cargolux.rec.roof).toBe(0);
});

test("LU-5 point 2 (CR5): all 38 committed KBM1 cells have 0 zero-area triangles, 0 NaN, 0 OOB, exact 5282 buildings", async () => {
  const { readFileSync } = await import("node:fs");
  const { meshViews, readMeshHeader } = await import("../src/system/mesh-cells");
  const manifest = JSON.parse(readFileSync("assets/lux/manifest.json", "utf8")) as {
    buildings: Record<string, { file: string; count?: number }>;
    meshes: Record<string, { file: string; count?: number }>;
  };
  const keys = Object.keys(manifest.meshes).sort();
  expect(keys.length).toBe(38);
  let totalBld = 0;
  let totalTris = 0;
  let degenTris = 0;
  let nanVerts = 0;
  let oobIdx = 0;
  let oobTags = 0;
  for (const k of keys) {
    const mEntry = manifest.meshes[k]!;
    const bEntry = manifest.buildings[k]!;
    expect(mEntry.count).toBe(bEntry.count);
    totalBld += mEntry.count ?? 0;
    const buf = readFileSync(`assets/lux/meshes/${mEntry.file}`);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const h = readMeshHeader(ab)!;
    expect(h).not.toBeNull();
    expect(h.buildings).toBe(mEntry.count!);
    const v = meshViews(ab, h);
    for (let i = 0; i < v.positions.length; i++) if (!Number.isFinite(v.positions[i]!)) nanVerts++;
    for (let i = 0; i < v.tags.length; i++) if (v.tags[i]! >= h.records) oobTags++;
    for (let t = 0; t < v.indices.length; t += 3) {
      totalTris++;
      const i0 = v.indices[t]!,
        i1 = v.indices[t + 1]!,
        i2 = v.indices[t + 2]!;
      if (i0 >= h.vertices || i1 >= h.vertices || i2 >= h.vertices) {
        oobIdx++;
        continue;
      }
      const p0 = i0 * 3,
        p1 = i1 * 3,
        p2 = i2 * 3;
      const ax = v.positions[p1]! - v.positions[p0]!,
        ay = v.positions[p1 + 1]! - v.positions[p0 + 1]!,
        az = v.positions[p1 + 2]! - v.positions[p0 + 2]!;
      const bx = v.positions[p2]! - v.positions[p0]!,
        by = v.positions[p2 + 1]! - v.positions[p0 + 1]!,
        bz = v.positions[p2 + 2]! - v.positions[p0 + 2]!;
      const cx = ay * bz - az * by,
        cy = az * bx - ax * bz,
        cz = ax * by - ay * bx;
      if (!Number.isFinite(cx + cy + cz) || cx * cx + cy * cy + cz * cz < 1e-12) degenTris++;
    }
  }
  // (5 239 footprints + 43 towers and spires over their blocks — LU-V V5, 3 Dec 2026; 54 before the strips along a wall were dropped)
  expect(totalBld).toBe(5282);
  expect(totalTris).toBeGreaterThan(250_000);
  expect(degenTris).toBe(0);
  expect(nanVerts).toBe(0);
  expect(oobIdx).toBe(0);
  expect(oobTags).toBe(0);
});

test("Point #8 magenta NaN detector: positive witness (injected magenta patch) & negative witness (clean PNG)", async () => {
  const { countMagentaPixels, writePng } = await import("./e2e/lib/png");
  const w = 16,
    h = 16;
  // Negative witness: neutral sky/ground RGB -> 0 magenta pixels
  const clean = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    clean[i * 3] = 80;
    clean[i * 3 + 1] = 110;
    clean[i * 3 + 2] = 90;
  }
  expect(countMagentaPixels(writePng(w, h, clean))).toBe(0);

  // Positive witness: inject a 4×3 neon-magenta patch (R=163, G=5, B=137, exact RGB of the old ellx-av-apron artifact)
  const dirty = clean.slice();
  for (let y = 4; y < 7; y++) {
    for (let x = 5; x < 9; x++) {
      const i = (y * w + x) * 3;
      dirty[i] = 163;
      dirty[i + 1] = 5;
      dirty[i + 2] = 137;
    }
  }
  expect(countMagentaPixels(writePng(w, h, dirty))).toBe(12);

  // Real-capture positive witness: 100×80 crop of the old 293b37dc ellx-av-apron.png artifact -> 108 magenta pixels
  const { readFileSync } = await import("node:fs");
  expect(countMagentaPixels(new Uint8Array(readFileSync("tests/fixtures/ellx-magenta-witness.png")))).toBeGreaterThanOrEqual(100);
});

test("LU-V V6: a building under a surveyed structure is not measured on its deck (the Pfaffenthal's tower under the Pont Rouge)", async () => {
  const { maskStructures, measureLuxBuildingFromMns } = await import("../src/system/lux-buildings");
  // a 20 × 9 m shed on the valley floor (292 m) under a deck whose underside is at 352 m and its top 359 m
  const ring: [number, number][] = [
    [-10, -4.5],
    [10, -4.5],
    [10, 4.5],
    [-10, 4.5],
  ];
  const mns = () => 359; // the first return: the deck
  const deck = [
    {
      ring: [
        [-40, -14],
        [40, -14],
        [40, 14],
        [-40, 14],
      ] as [number, number][],
      bottom: 352,
    },
  ];
  // the negative witness: unmasked, the deck read as the roof — the 66.9 m tower of the national pack
  expect(measureLuxBuildingFromMns(ring, 292, mns).eave).toBeGreaterThan(60);
  // masked: no sample left, the unmeasured default
  const masked = measureLuxBuildingFromMns(ring, 292, maskStructures(mns, deck));
  expect(masked.measured).toBe(false);
  expect(masked.eave).toBeLessThan(10);
  // a roof under the deck's underside is kept (a building whose own roof the pulse reached beside the deck)
  const low = measureLuxBuildingFromMns(
    ring,
    292,
    maskStructures(() => 300, deck),
  );
  expect(low.measured).toBe(true);
  expect(low.eave + low.roof).toBeLessThan(9);
  // a building beside the structure: untouched
  const beside = ring.map(([x, y]) => [x + 100, y] as [number, number]);
  expect(measureLuxBuildingFromMns(beside, 292, maskStructures(mns, deck)).eave).toBeGreaterThan(60);
});

test("LU-V V5: a tower over its block found in the LiDAR surface (the Spuerkeess, the cathedral's spires), a courtyard's tree not", async () => {
  const { luxTowersFromMns } = await import("../src/system/lux-buildings");
  // an 80 × 60 m block, 20 m high; a 10 × 10 m tower at (20, 10) rising to 45 m then a 15 m spire; a 6 × 6 m tree at (-20, -15) 30 m
  const ring: [number, number][] = [
    [-40, -30],
    [40, -30],
    [40, 30],
    [-40, 30],
  ];
  const surface = (x: number, y: number) => {
    const tx = Math.abs(x - 20),
      ty = Math.abs(y - 10);
    if (tx < 5 && ty < 5) return 300 + 45 + 15 * (1 - Math.max(tx, ty) / 5);
    if (Math.abs(x + 20) < 3 && Math.abs(y + 15) < 3) return 300 + 30;
    if (Math.abs(x) < 1 && Math.abs(y) < 1) return 300 + 40; // an antenna: too small
    return 320;
  };
  const tree = (x: number, y: number) => (Math.abs(x + 20) < 4 && Math.abs(y + 15) < 4 ? 30.5 : Number.NaN);
  // the negative witness: without the trees, the crown taken for a tower
  expect(luxTowersFromMns(ring, 300, surface, 20).length).toBe(2);
  const towers = luxTowersFromMns(ring, 300, surface, 20, tree);
  expect(towers.length).toBe(1);
  const t = towers[0]!;
  expect(t.roofShape).toBe("hipped");
  expect(t.eave + t.roof).toBeGreaterThan(57);
  expect(t.eave).toBeGreaterThan(44);
  const cx = t.ring.reduce((s, p) => s + p[0], 0) / 4,
    cy = t.ring.reduce((s, p) => s + p[1], 0) / 4;
  expect(Math.hypot(cx - 20, cy - 10)).toBeLessThan(1);
  // a plain block: nothing
  expect(luxTowersFromMns(ring, 300, () => 320, 20).length).toBe(0);
  // (3 Dec 2026, the Grund) the rock a block stands against, seen along its back wall: a 40 × 3.5 m strip 27 m up is no tower,
  // nor an L of terrace along two walls; the same strip 8 m deep (a real wing) is
  const strip = (depth: number) => (x: number, y: number) => (y > 30 - 1 - depth && Math.abs(x) < 20 ? 300 + 47 : 320);
  expect(luxTowersFromMns(ring, 300, strip(3.5), 20).length).toBe(0);
  const ell = (x: number, y: number) => ((y > 25 && x > -10) || (x > 35 && y > -10) ? 300 + 47 : 320);
  expect(luxTowersFromMns(ring, 300, ell, 20).length).toBe(0);
  expect(luxTowersFromMns(ring, 300, strip(8), 20).length).toBe(1);
});

test("LU-V V1: the grid's cells under a measured crown hold a tree too, never in place of one found there, across a cell's edge", async () => {
  const { LuxForestCellAccumulator, luxTreeTops } = await import("../src/system/lux-trees");
  const lat = 49.66,
    lon = 6.2;
  const [cx, cy] = luxCellOf(lat, lon);
  const count = (acc: InstanceType<typeof LuxForestCellAccumulator>) => acc.words.reduce((s, w) => s + (w ? 1 : 0), 0);
  // the negative witness: no crown, one cell
  const bare = new LuxForestCellAccumulator(cx, cy);
  bare.add(lat, lon, 27, "broadleaf");
  expect(count(bare)).toBe(1);
  // a beech 27 m high, its crown 8 m in radius (~4 cells of 7 m): its cell and the cells whose centre stands under the crown
  const acc = new LuxForestCellAccumulator(cx, cy);
  acc.add(lat, lon, 27, "broadleaf", 8);
  expect(count(acc)).toBeGreaterThanOrEqual(3);
  expect(count(acc)).toBeLessThanOrEqual(7);
  expect(acc.filled).toBe(count(acc) - 1);
  const tops = luxTreeTops(acc.encode());
  expect(tops(lat, lon)).toBeCloseTo(27, 0);
  // a tree found in a cell under the crown takes it whole
  const dLon = 7 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const before = acc.filled;
  const near = luxTreeTops(acc.encode())(lat, lon + dLon);
  if (Number.isFinite(near)) {
    acc.add(lat, lon + dLon, 12, "broadleaf");
    expect(acc.filled).toBe(before - 1);
    expect(luxTreeTops(acc.encode())(lat, lon + dLon)).toBeCloseTo(12, 0);
  }
  // a shrub's or a conifer-less crown under 4 m: nothing filled
  const shrub = new LuxForestCellAccumulator(cx, cy);
  shrub.add(lat, lon, 3, "shrub", 3);
  expect(shrub.filled).toBe(0);
  // across the edge: the neighbouring z 15 cell's grid filled by crownOnly
  const east = new LuxForestCellAccumulator(cx + 1, cy);
  const edgeLon = ((cx + 1) / 2 ** 15) * 360 - 180 - 2 / (111_320 * Math.cos((lat * Math.PI) / 180));
  east.crownOnly(lat, edgeLon, 25, 7);
  expect(east.filled).toBeGreaterThan(0);
});

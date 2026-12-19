import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { RecordFlag, readHeader, readRecord, toCell } from "../src/system/building-cells";
import { bdtopoOwned, prepareBdtopoCell } from "../src/system/cell-prep";
import { cellContact, contactIn, nearCellRecords } from "../src/system/near-meshes";
import {
  encodeMeshCell,
  MESH_HEADER_BYTES,
  MeshCellFlag,
  MeshFlag,
  meshCacheUrl,
  meshLayout,
  meshViews,
  readMeshBuilding,
  readMeshHeader,
  SKIRT_M,
} from "../src/system/mesh-cells";
import { lidarRoof } from "../src/system/building-mesh-prep";
import { prepareMeshCell, prepareOvertureMeshCells } from "../src/system/mesh-prep";
import { prepareOvertureCells } from "../src/system/cell-prep-overture";
import { type GeoTunnel, omtTunnels } from "../src/system/building-passages";

// IGN BD TOPO, Géoplateforme 15/16760/11885, 2026-12-19, Licence Ouverte 2.0. OpenMapTiles (OpenFreeMap) 14/8380/5942, 2026-11-17:
// © OpenStreetMap contributors, way 907700993 (tunnel=building_passage, brunnel "tunnel" there). Synthetic flat ground.
// Positive: the passage found from the tunnel alone (no cell named in the code), open at pedestrian height on its 11 points, a
// continuous soffit at the minor road's clearance, solid overhead (4.7 m) and beside the route. Negative: no tunnel read, the same
// points blocked — the blind wall of the first survey (19 Dec 2026).
test("Pomier: the passage under the buildings found from OpenStreetMap's tunnel, open, roofed, solid beside", async () => {
  const bytes = await Bun.file(new URL("./fixtures/bdtopo/15-16760-11885.pbf", import.meta.url)).bytes();
  const omt = await Bun.file(new URL("./fixtures/omt/14-8380-5942.pbf", import.meta.url)).bytes();
  const x = 16760,
    y = 11885;
  const tunnels = omtTunnels(omt, 8380, 5942);
  expect(tunnels.length).toBeGreaterThan(0);
  const made = prepareMeshCell(bytes, x, y, () => 0, undefined, tunnels);
  const { buf } = made;
  // (Pomier and two of the old village's footways — Overpass, 19 Dec 2026: the tile's seven others all tunnel=building_passage; the
  // five others east of this cell, opened by its neighbour's below: the z 14 tile's eight tunnels all under a building)
  expect(made.stats.passages).toBe(3);
  const h = readMeshHeader(buf)!;
  expect(h.flags & MeshCellFlag.Passages).toBeTruthy();
  const { owned } = bdtopoOwned(bytes);
  expect(h.buildings).toBe(owned.length);
  const contactOf = (b: ArrayBuffer) => {
    const hh = readMeshHeader(b)!;
    const grounds = new Float32Array(hh.buildings).fill(100);
    return { cell: cellContact(b, nearCellRecords(b, grounds)), origin: { lat: hh.originLat, lon: hh.originLon } };
  };
  const { cell, origin } = contactOf(buf);
  const route = Array.from({ length: 11 }, (_, i) => toCell(origin, 44.2353118 - (0.0000327 * i) / 10, 4.1331588 + (0.0000558 * i) / 10));
  for (const p of route) {
    expect(contactIn(cell, p.east, p.north, 100).blocked).toBe(false);
    expect(contactIn(cell, p.east, p.north, 100, 0.3, 4.7).blocked).toBe(true);
  }
  const side = toCell(origin, 44.235397, 4.133254);
  expect(contactIn(cell, side.east, side.north, 100).blocked).toBe(true);
  // (the soffit: one building's triangles all at the clearance or over it, some at it exactly)
  const v = meshViews(buf, h);
  let caps = 0;
  for (let t = 0; t < h.triangles; t++) {
    const z = [0, 1, 2].map((j) => v.positions[v.indices[t * 3 + j]! * 3 + 2]!);
    if (z.every((q) => Math.abs(q - 4.5) < 1e-4)) caps++;
  }
  expect(caps).toBeGreaterThan(0);
  // (negative: without the tunnels, the wall stands across the route)
  const blind = contactOf(prepareMeshCell(bytes, x, y, () => 0).buf);
  expect(route.filter((p) => contactIn(blind.cell, p.east, p.north, 100).blocked).length).toBeGreaterThan(5);
  // (the neighbour cell, IGN 15/16761/11885 of the same day, under the same z 14 tile: the old village's five other passages)
  const east = await Bun.file(new URL("./fixtures/bdtopo/15-16761-11885.pbf", import.meta.url)).bytes();
  expect(prepareMeshCell(east, x + 1, y, () => 0, undefined, tunnels).stats.passages).toBe(5);
  expect(meshCacheUrl("https://x", x, y, 1, false)).toEndWith("&r=5");
  expect(meshCacheUrl("https://x", x + 1, y, 1, false)).toEndWith("&r=5");
});

// IGN BD TOPO, Géoplateforme 15/16599/11272, 2026-12-19, Licence Ouverte 2.0; the street-level tunnels of OpenMapTiles (OpenFreeMap)
// 14/8299/5636 of the same day (© OpenStreetMap contributors), kept as JSON. The Marais: OSM way 1217890173 (highway=service,
// tunnel=building_passage, Overpass 19 Dec 2026) runs between two footprints, under none — the survey drew the buildings beside it, not
// the floors over it. Positive: a ceiling over the gap, open at walker height, solid at 4.7 m. Negative: without the tunnels, open sky.
test("the Marais: a passage between two IGN footprints roofed from OpenStreetMap's tunnel", async () => {
  const bytes = await Bun.file(new URL("./fixtures/bdtopo/15-16599-11272.pbf", import.meta.url)).bytes();
  const tunnels = (await Bun.file(new URL("./fixtures/omt/14-8299-5636-tunnels.json", import.meta.url)).json()) as GeoTunnel[];
  const x = 16599,
    y = 11272;
  const contactOf = (b: ArrayBuffer) => {
    const hh = readMeshHeader(b)!;
    const grounds = new Float32Array(hh.buildings).fill(100);
    return { cell: cellContact(b, nearCellRecords(b, grounds)), origin: { lat: hh.originLat, lon: hh.originLon } };
  };
  const made = prepareMeshCell(bytes, x, y, () => 0, undefined, tunnels);
  const { cell, origin } = contactOf(made.buf);
  // (the way's own line, OpenMapTiles' 48.8607728, 2.3646837 → 48.8607693, 2.3647964: five points of its middle)
  const under = [0.3, 0.4, 0.5, 0.6, 0.7].map((u) => toCell(origin, 48.8607728 - 0.0000035 * u, 2.3646837 + 0.0001127 * u));
  for (const p of under) {
    expect(contactIn(cell, p.east, p.north, 100).blocked).toBe(false);
    expect(contactIn(cell, p.east, p.north, 100, 0.3, 4.7).blocked).toBe(true);
  }
  const bare = contactOf(prepareMeshCell(bytes, x, y, () => 0).buf);
  for (const p of under) expect(contactIn(bare.cell, p.east, p.north, 100, 0.3, 4.7).blocked).toBe(false);
});

// PLAN-J8 J8-8 lot (1) — the near buildings' mesh cell (mesh-cells.ts, kerr-mesh-v1), agreed with the render session (17 Nov 2026):
// the J8-2 cell's buildings in its order (rank i here, rank i there), each its packScenery leaves and its parts' triangles, every
// height over its foot, its walls from SKIRT_M below; the identity table by rank; the sections each from a 16-byte boundary.

const FIX = "tests/fixtures/bdtopo/15-16971-12014.pbf";
const [X, Y] = [16971, 12014];

test("the bytes: written and read back — header, identity by rank, vertices, indices offset to the cell's, tags to each part's leaf", () => {
  const leaf = (k: number) => Array.from({ length: 8 }, (_, i) => k * 10 + i);
  const buf = encodeMeshCell({ source: 1, z: 15, x: 7, y: 9, flags: 1, generation: 20260301, originLat: 43.1, originLon: 5.9 }, [
    {
      leaves: [leaf(1), leaf(2), leaf(3)],
      parts: [
        { leaf: 0, positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], triangles: [0, 1, 2] },
        { leaf: 2, positions: [0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1], triangles: [0, 1, 2, 1, 3, 2] },
      ],
      flags: RecordFlag.GroundKnown,
      foot: 41.5,
    },
    { leaves: [], parts: [], flags: MeshFlag.Unplanned, foot: Number.NaN },
    { leaves: [leaf(4)], parts: [{ leaf: 0, positions: [5, 5, 5, 6, 5, 5, 5, 6, 5], triangles: [2, 1, 0] }], flags: 0, foot: 12 },
  ]);
  const h = readMeshHeader(buf)!;
  expect(h).toMatchObject({ x: 7, y: 9, z: 15, flags: 1, buildings: 3, generation: 20260301, vertices: 10, triangles: 4, records: 8 });
  const L = meshLayout(h);
  for (const at of [L.vertices, L.indices, L.tags, L.records]) expect(at % 16).toBe(0);
  expect(L.identity).toBe(MESH_HEADER_BYTES);
  expect(buf.byteLength).toBe(L.bytes);
  const v = meshViews(buf, h);
  // (the third building's triangle: its vertices after the first's seven, its tag its one leaf — after the first's three: 6 vec4)
  expect([...v.indices.slice(9, 12)]).toEqual([9, 8, 7]);
  expect([...v.tags]).toEqual([0, 4, 4, 6]);
  expect([...v.records.slice(16, 24)]).toEqual(leaf(3));
  expect(readMeshBuilding(buf, 0)).toMatchObject({
    firstRecord: 0,
    records: 3,
    firstTriangle: 0,
    triangles: 3,
    firstVertex: 0,
    foot: 41.5,
  });
  const u = readMeshBuilding(buf, 1);
  expect(u.records).toBe(0);
  expect(u.flags & MeshFlag.Unplanned).toBeTruthy();
  expect(Number.isNaN(u.foot)).toBe(true);
  expect(readMeshBuilding(buf, 2)).toMatchObject({ firstRecord: 6, records: 1, firstTriangle: 3, triangles: 1, firstVertex: 7 });
  // (another format, a cut buffer: not a mesh cell)
  expect(readMeshHeader(buf.slice(0, buf.byteLength - 4))).toBeNull();
  expect(meshCacheUrl("https://x", 7, 9, 20260301, true)).toBe("https://x/__mesh/1/15/7/9.kmc?g=20260301&c=1&r=5");
});

test("a real tile (Hyères, 250 buildings): J8-2's buildings in J8-2's order, every one planned, its triangles on its leaves", () => {
  const bytes = new Uint8Array(readFileSync(FIX));
  const geoid = () => 48.5;
  const cell = prepareBdtopoCell(bytes, X, Y, geoid);
  const m = prepareMeshCell(bytes, X, Y, geoid);
  const h = readMeshHeader(m.buf)!;
  const c = readHeader(cell.buf)!;
  expect(h.buildings).toBe(c.count);
  expect(h.generation).toBe(c.generation);
  expect([h.originLat, h.originLon]).toEqual([c.originLat, c.originLon]);
  expect(m.stats.unplanned).toBe(0);
  const v = meshViews(m.buf, h);
  let partsChecked = 0,
    under = 0;
  for (let r = 0; r < h.buildings; r++) {
    const b = readMeshBuilding(m.buf, r);
    const rec = readRecord(cell.buf, r);
    // (the same building: its flags J8-2's, its foot its record's ground)
    expect(b.flags & 0xff).toBe(rec.flags);
    if (rec.flags & RecordFlag.GroundKnown) expect(b.foot).toBeCloseTo(rec.ground, 3);
    else expect(Number.isNaN(b.foot)).toBe(true);
    // (its triangles' vertices within its own, their tags within its leaves; its leaves' first a part: bottom −SKIRT_M)
    expect(b.records).toBeGreaterThan(0);
    expect(v.records[b.firstRecord * 4]).toBeCloseTo(-SKIRT_M, 5);
    const next = r + 1 < h.buildings ? readMeshBuilding(m.buf, r + 1).firstVertex : h.vertices;
    const nextRecord = r + 1 < h.buildings ? readMeshBuilding(m.buf, r + 1).firstRecord : h.records;
    // (its walls from the skirt: its lowest vertex there — a roof's plane may reach lower, roofs.ts's own: counted, not failed)
    let low = Infinity;
    for (let i = b.firstVertex; i < next; i++) {
      low = Math.min(low, v.positions[i * 3 + 2]!);
      if (v.positions[i * 3 + 2]! < -SKIRT_M - 1e-3) under++;
    }
    if (b.triangles) expect(low).toBeLessThanOrEqual(-SKIRT_M + 1e-3);
    for (let t = b.firstTriangle; t < b.firstTriangle + b.triangles; t++) {
      for (let k = 0; k < 3; k++) {
        const i = v.indices[t * 3 + k]!;
        expect(i >= b.firstVertex && i < next).toBe(true);
        // (none far outside the cell — ±1 km, its buffer's buildings at most)
        expect(Math.abs(v.positions[i * 3]!)).toBeLessThan(1000);
      }
      expect(v.tags[t]! >= b.firstRecord && v.tags[t]! < nextRecord).toBe(true);
      // (a tag points at a part's leaf: a building's — its fourth word 1 —, its bottom the skirt)
      expect(v.records[v.tags[t]! * 4 + 3]).toBe(1);
      expect(v.records[v.tags[t]! * 4]).toBeCloseTo(-SKIRT_M, 5);
      partsChecked++;
    }
  }
  expect(partsChecked).toBe(h.triangles);
  expect(under).toBe(0);
  console.log(`  Hyères' tile: ${JSON.stringify({ ...m.stats, bytes: m.buf.byteLength, ms: Math.round(m.stats.ms), underSkirt: under })}`);
});

test("the roofs without a ridge measured by the canopy (B6, the scene's lidarRoof): the cell flagged Canopy, its measured buildings flagged", () => {
  // (lidarRoof: a 20 × 12 m footprint, the canopy 3 m over its 9 m eave inside it — the roof 3 m; no canopy: none)
  const box = [
    [
      [0, 0],
      [20, 0],
      [20, 12],
      [0, 12],
    ],
  ] as [number, number][][];
  expect(lidarRoof(box, 9, () => 12)).toBeCloseTo(3, 5);
  expect(lidarRoof(box, 9, () => Number.NaN)).toBeNull();
  // (the tile: the canopy 4 m over every building's eave — its 41 ridgeless roofs measured, none guessed)
  const bytes = new Uint8Array(readFileSync(FIX));
  const plain = prepareMeshCell(bytes, X, Y, () => 48.5);
  const m = prepareMeshCell(
    bytes,
    X,
    Y,
    () => 48.5,
    () => 14,
  );
  const h = readMeshHeader(m.buf)!;
  expect(h.flags & 1).toBe(1);
  expect(readMeshHeader(plain.buf)!.flags & 1).toBe(0);
  expect(plain.stats.guessed).toBeGreaterThan(0);
  expect(m.stats.guessed).toBeLessThan(plain.stats.guessed);
  expect(m.stats.measured).toBeGreaterThan(0);
  let flagged = 0;
  for (let r = 0; r < h.buildings; r++) if (readMeshBuilding(m.buf, r).flags & RecordFlag.Measured) flagged++;
  expect(flagged).toBe(m.stats.measured);
  console.log(`  canopy: guessed ${plain.stats.guessed} → ${m.stats.guessed}, measured ${m.stats.measured}`);
});

test("Overture's mesh cells (outside France, J8-7's): the four cells of Tarifa's z 14 tile — J8-2's buildings in its order, its parts' pieces under their building, no foot", () => {
  const bytes = new Uint8Array(readFileSync(new URL("./fixtures/overture/2026-10-21.0-14-7936-6432.mvt", import.meta.url)));
  const cells = prepareOvertureCells(bytes, 7936, 6432, "2026-10-21.0");
  const meshes = prepareOvertureMeshCells(bytes, 7936, 6432, "2026-10-21.0");
  expect(meshes.length).toBe(4);
  // Tarifa has one elevated quadrilateral. Its two ceiling triangles and the
  // contact record agree on 3.2 m above ground, independently of packing order.
  let ceiling = 0;
  let buildings = 0,
    triangles = 0;
  for (let k = 0; k < 4; k++) {
    const h = readMeshHeader(meshes[k]!.buf)!;
    const c = readHeader(cells[k]!.buf)!;
    expect([h.x, h.y, h.buildings, h.generation, h.source]).toEqual([c.x, c.y, c.count, c.generation, 2]);
    expect(meshes[k]!.stats.unplanned).toBe(0);
    const v = meshViews(meshes[k]!.buf, h);
    for (let t = 0; t < h.triangles; t++) {
      const offset = v.tags[t]! * 4;
      const firstPlane = offset + 16 + 4 * v.records[offset + 2]!;
      if (v.records[firstPlane + 3] !== -1) continue;
      const clearance = v.records[offset]!;
      expect(clearance).toBeCloseTo(3.2, 5);
      const z = (j: number) => v.positions[v.indices[t * 3 + j]! * 3 + 2]!;
      expect(Math.min(z(0), z(1), z(2))).toBeGreaterThanOrEqual(clearance);
      if (z(0) === clearance && z(1) === clearance && z(2) === clearance) ceiling++;
    }
    for (let r = 0; r < h.buildings; r++) {
      const b = readMeshBuilding(meshes[k]!.buf, r);
      expect(Number.isNaN(b.foot)).toBe(true);
      expect(b.records).toBeGreaterThan(0);
      expect(b.flags & 0xff).toBe(readRecord(cells[k]!.buf, r).flags & ~RecordFlag.Measured);
    }
    buildings += h.buildings;
    triangles += h.triangles;
  }
  expect(buildings).toBeGreaterThan(100);
  expect(ceiling).toBe(2);
  console.log(`  Tarifa's tile: ${buildings} buildings, ${triangles} triangles in four mesh cells`);
});

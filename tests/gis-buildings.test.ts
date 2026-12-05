import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type BuildingPick, BuildingSelection, resolveBuilding, rnbIds } from "../src/gis/buildings";
import { CellSource, encodeCell, readHeader, readRecord, sourceKey } from "../src/system/building-cells";
import { bdtopoOwned, prepareBdtopoCell } from "../src/system/cell-prep";
import { encodeMeshCell, meshViews, readMeshHeader } from "../src/system/mesh-cells";
import { buildingSpans, tintedVec4s } from "../src/system/near-meshes";
import { farTintWord } from "../src/system/building-far";
import { craftInstanceOf, craftSurfaceId, farRecordOf, farSurfaceId, packSurfaceId } from "../src/system/surface-id";

// PLAN-GIS-VIEWER-AAA G5, first lot — a game building named back to its source: a near mesh cell's leaf to its building (its records'
// span), its tint written over its walls' and roof's colours alone; its J8 record's key checked against the BD TOPO tile's full cleabs
// (the rank and the key agree; the tile changed — found elsewhere by its key —; a collision injected — none chosen —; gone; no cell).

/** a leaf as packScenery writes it: [bottom, top, edges, 1], its box, [wall rgb, packed — its planes' count at bits 14…17], its edges,
 *  [roof rgb, eave], its planes */
const leaf = (wall: number, roof: number, edges: number, planes: number) => [
  ...[0, 10, edges, 1],
  ...[0, 0, 5, 5],
  ...[wall, wall, wall, planes << 14],
  ...Array.from({ length: edges }, () => [1, 2, 3, 4]).flat(),
  ...[roof, roof, roof, 9],
  ...Array.from({ length: planes }, () => [0, 0, 1, 0]).flat(),
];
const meshCell = () =>
  encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 48.85, originLon: 2.3 }, [
    { leaves: [leaf(0.1, 0.2, 4, 0)], parts: [], flags: 0, foot: 0 },
    { leaves: [leaf(0.3, 0.4, 3, 2), leaf(0.5, 0.6, 4, 0)], parts: [], flags: 0, foot: 0 },
  ]);

test("a mesh cell's buildings: each one's records (first, vec4s, leaves) — a leaf's record named back to its building", () => {
  const buf = meshCell();
  const h = new DataView(buf);
  expect(h.getUint32(20, true)).toBe(2);
  // (its records as near-meshes.ts nearCellRecords leaves them, without grounds: the cell's own)
  const recs = new Float32Array(meshViews(buf, readMeshHeader(buf)!).records);
  const spans = buildingSpans(buf, recs);
  expect(Array.from(spans.firsts)).toEqual([0, 8]);
  expect(Array.from(spans.spans)).toEqual([8, 17]);
  expect(Array.from(spans.leaves)).toEqual([1, 2]);
  // (the tint: the walls' and roof's rgb of each leaf, their w kept — the packed word, the eave)
  const t = tintedVec4s(recs, 8, 2, { wall: [1, 0.5, 0], roof: [0, 0, 1] });
  expect(t.map(([at]) => at)).toEqual([10, 14, 19, 24]);
  expect(Array.from(t[0]![1])).toEqual([1, 0.5, 0, 2 << 14]);
  expect(Array.from(t[1]![1])).toEqual([0, 0, 1, 9]);
  // (the roof alone: the walls untouched)
  expect(tintedVec4s(recs, 0, 1, { roof: [1, 1, 1] }).map(([at]) => at)).toEqual([7]);
});

const FIX = "tests/fixtures/bdtopo/15-16971-12014.pbf";
const tileBytes = () => new Uint8Array(readFileSync(FIX)).buffer as ArrayBuffer;

test("a building taken back to its source: the rank and the full cleabs agree; RNB ids read; the attributes the tile's", async () => {
  const P = prepareBdtopoCell(tileBytes(), 16971, 12014, () => 50);
  const h = readHeader(P.buf)!;
  const owned = bdtopoOwned(tileBytes()).owned;
  const pick: BuildingPick = { x: 16971, y: 12014, rank: 5, generation: h.generation, source: CellSource.BdTopo };
  const c = await resolveBuilding(pick, { cell: async () => P.buf, tile: async () => tileBytes() });
  expect(c.state).toBe("ok");
  expect(c.cleabs).toBe(owned[5]!.id);
  expect(sourceKey(c.cleabs!)).toBe(readRecord(P.buf, 5).sourceKey);
  expect(c.keyed).toEqual([5]);
  expect(c.stale).toBe(false);
  expect(c.props.cleabs).toBe(owned[5]!.id);
  expect(Object.keys(c.props).length).toBeGreaterThan(5);
  expect(c.source).toBe("BD TOPO");
  // (the drawn cell of another generation: stale, still itself)
  const old = await resolveBuilding({ ...pick, generation: 1 }, { cell: async () => P.buf, tile: async () => tileBytes() });
  expect(old.state).toBe("ok");
  expect(old.stale).toBe(true);
});

test("the tile changed since the cell (another building at its rank): found by its key, said stale; a collision: none chosen", async () => {
  const P = prepareBdtopoCell(tileBytes(), 16971, 12014, () => 50);
  const h = readHeader(P.buf)!;
  const owned = bdtopoOwned(tileBytes()).owned;
  // (the cell's rank 5 holding rank 9's key: the source's order moved)
  const recs = P.records.map((r, i) => (i === 5 ? { ...r, sourceKey: sourceKey(owned[9]!.id) } : r));
  const moved = encodeCell(
    { source: CellSource.BdTopo, z: 15, x: 16971, y: 12014, generation: h.generation, originLat: h.originLat, originLon: h.originLon },
    recs,
  );
  const pick: BuildingPick = { x: 16971, y: 12014, rank: 5, generation: h.generation, source: CellSource.BdTopo };
  const m = await resolveBuilding(pick, { cell: async () => moved, tile: async () => tileBytes() });
  expect(m.state).toBe("moved");
  expect(m.cleabs).toBe(owned[9]!.id);
  expect(m.stale).toBe(true);
  // (a collision injected: rank 9's and rank 12's cleabs given the same key — the rank's own building another: none chosen)
  const a = owned[9]!.id,
    b = owned[12]!.id;
  const key = (id: string) => (id === b ? sourceKey(a) : sourceKey(id));
  const amb = await resolveBuilding(pick, { cell: async () => moved, tile: async () => tileBytes(), key });
  expect(amb.state).toBe("ambiguous");
  expect(amb.keyed).toEqual([9, 12]);
  expect(amb.cleabs).toBeNull();
  // (the same collision where the rank names its own building: the rank and the full cleabs decide — itself, the collision seen)
  const self = await resolveBuilding({ ...pick, rank: 9 }, { cell: async () => P.buf, tile: async () => tileBytes(), key });
  expect(self.state).toBe("ok");
  expect(self.cleabs).toBe(a);
  expect(self.keyed).toEqual([9, 12]);
});

test("gone from the source, the tile unread, no cell, a source without attributes", async () => {
  const P = prepareBdtopoCell(tileBytes(), 16971, 12014, () => 50);
  const h = readHeader(P.buf)!;
  const pick: BuildingPick = { x: 16971, y: 12014, rank: 3, generation: h.generation, source: CellSource.BdTopo };
  const gone = await resolveBuilding(pick, { cell: async () => P.buf, tile: async () => tileBytes(), key: () => 1 });
  expect(gone.state).toBe("missing");
  const unread = await resolveBuilding(pick, {
    cell: async () => P.buf,
    tile: async () => {
      throw new Error("offline");
    },
  });
  expect(unread.state).toBe("missing");
  expect(unread.error).toBe("offline");
  expect(unread.record?.rank).toBe(3);
  expect((await resolveBuilding(pick, { cell: async () => null, tile: async () => tileBytes() })).state).toBe("unsourced");
  const ov = encodeCell(
    { source: CellSource.Overture, z: 15, x: 1, y: 2, generation: 3, originLat: 0, originLon: 0 },
    P.records.slice(0, 4),
  );
  const o = await resolveBuilding({ ...pick, x: 1, y: 2 }, { cell: async () => ov, tile: async () => tileBytes() });
  expect(o.state).toBe("unsourced");
  expect(o.source).toBe("Overture");
  expect(o.record).not.toBeNull();
});

test("RNB ids; the selection tints at once, lets the last go, keeps only the last card", async () => {
  expect(rnbIds("ABCD1234EFGH/WXYZ98765432")).toEqual(["ABCD1234EFGH", "WXYZ98765432"]);
  expect(rnbIds(null)).toEqual([]);
  const log: string[] = [];
  const S = new BuildingSelection({ cell: async () => null, tile: async () => new ArrayBuffer(0) }, (p, on) =>
    log.push(`${on ? "+" : "-"}${p.rank}`),
  );
  const p = (rank: number): BuildingPick => ({ x: 1, y: 2, rank, generation: 0, source: 1 });
  const first = S.select(p(1));
  await S.select(p(2));
  await first;
  expect(S.pick?.rank).toBe(2);
  expect(S.card?.pick.rank).toBe(2);
  await S.select(null);
  expect(log).toEqual(["+1", "-1", "+2", "-2"]);
  expect(S.card).toBeNull();
});

test("(2nd lot) a far record's identity word: round trip to 2²¹ − 2, never a craft's, the others' generations wrapped below it", () => {
  for (const k of [0, 1, 255, 0xffffe, 0xfffff, 0x100000, 1_572_863, 0x1ffffe]) {
    const w = farSurfaceId(k);
    expect(farRecordOf(w)).toBe(k);
    expect(craftInstanceOf(w)).toBeNull();
  }
  // (a near leaf's, a craft's: no far record — whatever the generation, wrapped below the far's two)
  for (const g of [0, 1, 0xffd, 0xffe, 0xfff, 0x1000, 123456]) {
    expect(farRecordOf(packSurfaceId(42, g))).toBeNull();
    expect(farRecordOf(craftSurfaceId(0, g))).toBeNull();
    expect(craftInstanceOf(craftSurfaceId(3, g))).toBe(3);
  }
});

test("(2nd lot) a far tint's word: bit 31 and the roof's colour in 3-3-2 bits (the walls' alone when no roof)", () => {
  expect(farTintWord(null)).toBe(0);
  expect(farTintWord({})).toBe(0);
  expect(farTintWord({ roof: [1, 0.42, 0.05] })).toBe((0x80000000 | (7 << 5) | (3 << 2) | 0) >>> 0);
  expect(farTintWord({ wall: [0, 0, 1] })).toBe((0x80000000 | 3) >>> 0);
});

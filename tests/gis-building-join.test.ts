import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { cleabsOf, colouring, featurePoint, joinCounts, joinFeatures, rampAt, rnbOf } from "../src/gis/building-join";
import { type BuildingPick, BuildingPaint, rnbIds } from "../src/gis/buildings";
import type { Geometry, GisFeature } from "../src/gis/model";
import { CellSource, encodeCell, readHeader, sourceKey } from "../src/system/building-cells";
import { bdtopoOwned, prepareBdtopoCell } from "../src/system/cell-prep";

// PLAN-GIS-VIEWER-AAA G5, 3rd lot — a vector layer joined to the game's buildings: by cleabs (the key finds the records, the tile's
// full cleabs says which), by RNB id, by place (a point on a footprint; an area over several buildings: ambiguous); a collision
// injected (the right one still found; a key met only by another building's: not found); the cell made before the source changed
// (stale); no cell, a source without attributes; the colours by value; the selection's colour over the joins'.

const X = 16971,
  Y = 12014;
const FIX = "tests/fixtures/bdtopo/15-16971-12014.pbf";
const tileBytes = () => new Uint8Array(readFileSync(FIX)).buffer as ArrayBuffer;
const owned = bdtopoOwned(tileBytes()).owned;
const P = prepareBdtopoCell(tileBytes(), X, Y, () => 50);

/** a tile's units back to [lon, lat] */
const lonLat = (u: number, v: number, e: number): [number, number] => {
  const n = 2 ** 15;
  return [((X + u / e) / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (Y + v / e)) / n))) * 180) / Math.PI];
};
/** a building's outline as an area [lon, lat] */
const outline = (i: number): Geometry => ({
  type: "Polygon",
  c: [owned[i]!.polys[0]![0]!.map((v) => lonLat(v.x, v.y, owned[i]!.extent))],
});
const inside = (i: number): Geometry => ({ type: "Point", c: featurePoint(outline(i))! });
let fid = 0;
const feat = (props: Record<string, string>, geom: Geometry | null, fill?: string): GisFeature => ({
  id: `L#${fid++}`,
  layerId: "L",
  name: "",
  props,
  geom,
  alt: "clampToGround",
  style: fill ? { fill } : {},
  box: null,
});
const deps = (o: { cell?: ArrayBuffer | null; key?: (id: string) => number } = {}) => ({
  cell: async (x: number, y: number) => (x === X && y === Y ? (o.cell === undefined ? P.buf : o.cell) : null),
  tile: async (x: number, y: number) => {
    if (x !== X || y !== Y) throw new Error("no tile");
    return tileBytes();
  },
  key: o.key,
});

test("a feature's identity: its cleabs, its RNB id; its place inside an area", () => {
  expect(cleabsOf({ cleabs: "BATIMENT0000000074957260" })).toBe("BATIMENT0000000074957260");
  expect(cleabsOf({ id: " BATIMENT0000000074957260 ", n: "3" })).toBe("BATIMENT0000000074957260");
  expect(cleabsOf({ id: "BATIMENT12" })).toBeNull();
  expect(rnbOf({ rnb_id: "7ES7N75HXQTV" })).toBe("7ES7N75HXQTV");
  expect(rnbOf({ identifiants_rnb: "7ES7N75HXQTV/5BKZC5FBPMKE" })).toBe("7ES7N75HXQTV");
  expect(rnbOf({ name: "x" })).toBeNull();
  // (a U: its centroid outside it — the inner point found inside)
  const U: Geometry = {
    type: "Polygon",
    c: [
      [
        [0, 0],
        [3, 0],
        [3, 3],
        [2, 3],
        [2, 1],
        [1, 1],
        [1, 3],
        [0, 3],
      ],
    ],
  };
  const p = featurePoint(U)!;
  expect(!(p[0] > 1 && p[0] < 2 && p[1] > 1)).toBe(true);
});

test("joined by cleabs, by RNB id, by place: the same records, the tile's full cleabs checked", async () => {
  const rnb1 = rnbIds(owned[1]!.properties.identifiants_rnb)[0]!;
  const F = [
    feat({ cleabs: owned[5]!.id }, inside(5)),
    feat({ rnb: rnb1 }, inside(1)),
    feat({}, inside(7)),
    feat({ cleabs: owned[12]!.id }, null),
  ];
  const r = await joinFeatures(F, {}, deps());
  expect(r.hits.map((h) => [h.by, h.state, h.pick?.rank ?? null])).toEqual([
    ["cleabs", "ok", 5],
    ["rnb", "ok", 1],
    ["space", "ok", 7],
    // (no place: no tile to look in)
    ["cleabs", "missing", null],
  ]);
  expect(r.hits[1]!.cleabs).toBe(owned[1]!.id);
  expect(r.hits[0]!.pick).toEqual({ x: X, y: Y, rank: 5, generation: readHeader(P.buf)!.generation, source: CellSource.BdTopo });
  expect(joinCounts(r.hits)).toMatchObject({ ok: 3, missing: 1, coloured: 3 });
  // (by place forced on the first: the same building)
  const s = await joinFeatures([F[0]!], { by: "space" }, deps());
  expect(s.hits[0]!.pick?.rank).toBe(5);
});

test("ambiguity colours nothing: an area over several buildings, an RNB id of several", async () => {
  // (an area round two buildings' outlines: the box of 5 and 6)
  const pts = [...owned[5]!.polys[0]![0]!, ...owned[6]!.polys[0]![0]!];
  const x0 = Math.min(...pts.map((v) => v.x)) - 2,
    x1 = Math.max(...pts.map((v) => v.x)) + 2,
    y0 = Math.min(...pts.map((v) => v.y)) - 2,
    y1 = Math.max(...pts.map((v) => v.y)) + 2;
  const e = owned[5]!.extent;
  const area: Geometry = { type: "Polygon", c: [[lonLat(x0, y0, e), lonLat(x1, y0, e), lonLat(x1, y1, e), lonLat(x0, y1, e)]] };
  const r = await joinFeatures([feat({}, area)], {}, deps());
  expect(r.hits[0]!.state).toBe("ambiguous");
  expect(r.hits[0]!.candidates).toBeGreaterThanOrEqual(2);
  expect(r.hits[0]!.pick).toBeNull();
  // (an RNB id two buildings give, if the tile has one: none chosen)
  const seen = new Map<string, number>();
  for (const b of owned) for (const id of rnbIds(b.properties.identifiants_rnb)) seen.set(id, (seen.get(id) ?? 0) + 1);
  const shared = [...seen].find(([, n]) => n > 1)?.[0];
  if (shared) {
    const at = owned.findIndex((b) => rnbIds(b.properties.identifiants_rnb).includes(shared));
    const s = await joinFeatures([feat({ rnb: shared }, inside(at))], {}, deps());
    expect(s.hits[0]!.state).toBe("ambiguous");
  }
});

test("a hash collision injected: the right building still found by its full cleabs; a key met only by another's: not found", async () => {
  const k5 = sourceKey(owned[5]!.id);
  // (building 9's cleabs given building 5's key: two records share it)
  const key = (id: string) => (id === owned[9]!.id || id === "BATIMENT0000000000000001" ? k5 : sourceKey(id));
  const P2 = encodeCell(
    { ...readHeader(P.buf)!, source: CellSource.BdTopo },
    P.records.map((r, i) => (i === 9 ? { ...r, sourceKey: k5 } : r)),
  );
  const r = await joinFeatures(
    [
      feat({ cleabs: owned[5]!.id }, inside(5)),
      feat({ cleabs: owned[9]!.id }, inside(9)),
      feat({ cleabs: "BATIMENT0000000000000001" }, inside(5)),
    ],
    {},
    deps({ cell: P2, key }),
  );
  expect(r.hits.map((h) => [h.state, h.pick?.rank ?? null, h.keyed])).toEqual([
    ["ok", 5, 2],
    ["ok", 9, 2],
    // (its key is building 5's and 9's, its cleabs neither's: nothing coloured)
    ["missing", null, 2],
  ]);
});

test("stale: the cell made before the source changed — its record with the key at another rank; no cell; no attributes", async () => {
  const k9 = sourceKey(owned[9]!.id);
  const old = encodeCell(
    { ...readHeader(P.buf)!, source: CellSource.BdTopo },
    P.records.map((r, i) => (i === 5 ? { ...r, sourceKey: k9 } : i === 9 ? { ...r, sourceKey: 1 } : r)),
  );
  const f = feat({ cleabs: owned[9]!.id }, inside(9));
  expect((await joinFeatures([f], {}, deps({ cell: old }))).hits[0]!.state).toBe("stale");
  expect((await joinFeatures([f], {}, deps({ cell: null }))).hits[0]!.state).toBe("nocell");
  const ov = encodeCell({ ...readHeader(P.buf)!, source: CellSource.Overture }, P.records);
  expect((await joinFeatures([f], {}, deps({ cell: ov }))).hits[0]!.state).toBe("unsourced");
});

test("colours: a number field a ramp, a text field classes, else the fill, else the join's own", () => {
  const F = [feat({ v: "10" }, null), feat({ v: "30" }, null), feat({ v: "20,0" }, null), feat({}, null, "#ff0000")];
  const c = colouring(F, "v");
  expect(c.legend).toMatchObject({ kind: "ramp", min: 10, max: 30 });
  expect(c.colourOf(F[0]!)).toEqual(rampAt(0));
  expect(c.colourOf(F[1]!)).toEqual(rampAt(1));
  expect(c.colourOf(F[2]!)).toEqual(rampAt(0.5));
  expect(c.colourOf(F[3]!)).toBeNull();
  const k = colouring([feat({ u: "a" }, null), feat({ u: "b" }, null), feat({ u: "a" }, null)], "u");
  expect(k.legend.kind).toBe("classes");
  expect(k.legend.classes!.map((x) => x.value)).toEqual(["a", "b"]);
  const s = colouring(F, null);
  expect(s.colourOf(F[3]!)).toEqual([1, 0, 0]);
  expect(s.colourOf(F[0]!)).not.toBeNull();
});

test("the paint: the selection's colour over the joins', a later join's over an earlier; taken off, what else wins comes back", () => {
  const log: string[] = [];
  const paint = new BuildingPaint((p, t) => log.push(`${p.rank}:${t?.wall?.[0] ?? "-"}`));
  const p = (rank: number): BuildingPick => ({ x: 1, y: 2, rank, generation: 0, source: 1 });
  const c = (v: number) => ({ wall: [v, 0, 0] as [number, number, number], roof: [v, 0, 0] as [number, number, number] });
  paint.setJoin("a", [
    { pick: p(1), tint: c(0.1) },
    { pick: p(2), tint: c(0.1) },
  ]);
  paint.setJoin("b", [{ pick: p(2), tint: c(0.2) }]);
  paint.select(p(2), c(0.9));
  expect(log.splice(0)).toEqual(["1:0.1", "2:0.1", "2:0.2", "2:0.9"]);
  // (let go: the later join's colour back; the join b taken off: a's)
  paint.select(p(2), null);
  paint.setJoin("b", null);
  expect(log.splice(0)).toEqual(["2:0.2", "2:0.1"]);
  // (another selected: the first's colour given back to it)
  paint.select(p(1), c(0.9));
  paint.select(p(3), c(0.9));
  expect(log.splice(0)).toEqual(["1:0.9", "1:0.1", "3:0.9"]);
  paint.setJoin("a", null);
  expect(log.splice(0)).toEqual(["1:-", "2:-"]);
  expect(paint.counts()).toEqual({ selected: 1, joined: 0, joins: 0 });
});

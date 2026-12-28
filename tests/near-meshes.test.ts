import { expect, test } from "bun:test";
import { CellSource, cellOrigin, cellOf } from "../src/system/building-cells";
import { encodeMeshCell } from "../src/system/mesh-cells";
import {
  cellContact,
  cellMirrorIndex,
  mirrorBall,
  contactIn,
  MIRROR_BIN_M,
  NEAR_MESH_SLOTS,
  NO_RECORD,
  nearCellArrays,
  nearCellRecords,
  placeOfRecord,
  recordCuts,
  nearRegionLayout,
  NearMeshes,
} from "../src/system/near-meshes";
import { NEAR_REC_BLOCK, NEAR_VERT_BLOCK } from "../src/system/scenery-raster";

// PLAN-J8 J8-8 lot (2): a mesh cell's arrays for the GPU reserve — each building lifted by its own ground, the vertex indices mapped
// into the cell's vertex blocks, each triangle's record kept.

const square = (x: number, z0: number, z1: number) => ({
  positions: [x, 0, z0, x + 10, 0, z0, x + 10, 10, z1],
  triangles: [0, 1, 2],
});
const cell = () =>
  encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43.1, originLon: 5.9 }, [
    { leaves: [[1, 2, 3, 4]], parts: [{ leaf: 0, ...square(0, -3, 12) }], flags: 0, foot: Number.NaN },
    {
      leaves: [
        [5, 6, 7, 8],
        [9, 10, 11, 12],
      ],
      parts: [{ leaf: 1, ...square(100, -3, 20) }],
      flags: 0,
      foot: 55,
    },
  ]);

test("each building lifted by its own ground; its box given to the ground's sampling", () => {
  const boxes: number[][] = [];
  const a = nearCellArrays(cell(), [3], (rank, ...box) => {
    boxes.push([rank, ...box]);
    return rank === 0 ? 100 : 200;
  })!;
  expect(boxes).toEqual([
    [0, 0, 0, 10, 10],
    [1, 100, 0, 110, 10],
  ]);
  // (4 floats a vertex: east, north, height over the ellipsoid, 0)
  expect(Array.from(a.pos.subarray(0, 12))).toEqual([0, 0, 97, 0, 10, 0, 97, 0, 10, 10, 112, 0]);
  expect(a.pos[4 * 3 + 2]).toBe(197);
  expect(a.pos[4 * 5 + 2]).toBe(220);
});

test("the vertex indices into the cell's blocks; each triangle its leaf's record through the record blocks, none without", () => {
  const base = 3 * NEAR_VERT_BLOCK;
  const none = nearCellArrays(cell(), [3], () => 0)!;
  expect(Array.from(none.tris)).toEqual([base, base + 1, base + 2, NO_RECORD, base + 3, base + 4, base + 5, NO_RECORD]);
  const a = nearCellArrays(cell(), [3], () => 0, [5])!;
  expect(Array.from(a.tris)).toEqual([base, base + 1, base + 2, 5 * NEAR_REC_BLOCK, base + 3, base + 4, base + 5, 5 * NEAR_REC_BLOCK + 2]);
});

test("a cell's records lifted by their building's ground: bottom, top, walls' top, roof planes' heights", () => {
  // (a leaf: [bottom, top, edges, 1], its box, [wall rgb, packed], its edges, [roof rgb, walls' top], its planes)
  const packed = (np: number) => np << 14;
  const leaf = [0, 12, 1, 1, 9, 9, 9, 9, 0.5, 0.5, 0.5, packed(1), 1, 2, 3, 4, 0.3, 0.3, 0.3, 10, 0.1, 0.2, 12, 0];
  const buf = encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43.1, originLon: 5.9 }, [
    { leaves: [leaf], parts: [{ leaf: 0, ...square(0, -3, 12) }], flags: 0, foot: Number.NaN },
  ]);
  const r = Array.from(nearCellRecords(buf, [100]));
  expect(r).toEqual([
    100,
    112,
    1,
    1,
    9,
    9,
    9,
    9,
    0.5,
    0.5,
    0.5,
    packed(1),
    1,
    2,
    3,
    4,
    0.30000001192092896,
    0.30000001192092896,
    0.30000001192092896,
    110,
    0.10000000149011612,
    0.20000000298023224,
    112,
    0,
  ]);
});

test("the walker against a cell's building: its wall blocks, its roof carries, beside it nothing", () => {
  // (a 10 m square, walls 0–12 m over its foot, a flat roof at 12: no plane — its top)
  const edges = [0, 0, 10, 0, 10, 0, 10, 10, 10, 10, 0, 10, 0, 10, 0, 0];
  const leaf = [-3, 12, 4, 1, 5, 5, 5, 5, 0.5, 0.5, 0.5, 0, ...edges, 0.3, 0.3, 0.3, 12];
  const buf = encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43.1, originLon: 5.9 }, [
    { leaves: [leaf], parts: [{ leaf: 0, ...square(0, -3, 12) }], flags: 0, foot: Number.NaN },
  ]);
  const C = cellContact(buf, nearCellRecords(buf, [100]));
  // (at its foot, inside: the wall's)
  expect(contactIn(C, 5, 5, 100).blocked).toBe(true);
  // (on its roof: carried, 0 m up)
  const roof = contactIn(C, 5, 5, 112);
  expect(roof.blocked).toBe(false);
  expect(roof.support).toBeCloseTo(0, 5);
  // (beside it, 2 m off its wall)
  expect(contactIn(C, 12, 5, 100)).toEqual({ blocked: false, support: Number.NEGATIVE_INFINITY });
});

// (25 Nov 2026 — PROBLEMES « les reflets de la Seine »: the water's mirror of the near cells' buildings, trace.wgsl nearMirror) a cell's
// index: its leaves' boxes binned by MIRROR_BIN_M, each leaf in every bin its box touches, their records' places as recordAt gives them
test("a cell's mirror index: each leaf's box in every bin it touches, its bottom, top and record's place", () => {
  const sq = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
  // (a 10 m square at the origin; a block 70 m long from 40 to 110 m east — three bins of 32 m)
  const a = [-3, 12, 4, 1, 5, 5, 5, 5, 0.5, 0.5, 0.5, 0, ...sq(0, 0, 10, 10), 0.3, 0.3, 0.3, 12];
  const b = [-3, 20, 4, 1, 75, 5, 35, 5, 0.6, 0.5, 0.4, 0, ...sq(40, 0, 110, 10), 0.3, 0.3, 0.3, 20];
  const buf = encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43.1, originLon: 5.9 }, [
    { leaves: [a], parts: [{ leaf: 0, ...square(0, -3, 12) }], flags: 0, foot: Number.NaN },
    { leaves: [b], parts: [{ leaf: 0, ...square(40, -3, 20) }], flags: 0, foot: Number.NaN },
  ]);
  const rec = nearCellRecords(buf, [100, 50]);
  const idx = cellMirrorIndex(buf, rec, (o) => 1_000_000 + o)!;
  const u = new Uint32Array(idx.buffer);
  const [i0, j0, nx, ny, bin, binsAt, entriesAt, top] = Array.from(idx.subarray(0, 8));
  expect([i0, j0, nx, ny, bin]).toEqual([0, 0, 4, 1, MIRROR_BIN_M]);
  // (the cell's highest top: the square's, lifted by its ground — the walk leaves the cell once the ray is over it)
  expect(top).toBe(112);
  // (the square in bin 0; the block in bins 1, 2, 3 — a vec4 a bin: start, count, its leaves' highest top)
  const binOf = (k: number) => Array.from(idx.subarray(4 * (binsAt! + k), 4 * (binsAt! + k) + 3));
  expect([0, 1, 2, 3].map(binOf)).toEqual([
    [0, 1, 112],
    [1, 1, 70],
    [2, 1, 70],
    [3, 1, 70],
  ]);
  expect(entriesAt).toBe(binsAt! + 4);
  // (its ball — the walk's one-read test of a cell —: the grid's box, 0…128 m east, 0…32 m north, from the lowest bottom (47) to the
  // highest top (112), every corner inside)
  const [cx, cy, cz, rad] = mirrorBall(idx);
  expect([cx, cy, cz]).toEqual([64, 16, 79.5]);
  for (const x of [0, 128])
    for (const y of [0, 32]) for (const z of [47, 112]) expect(Math.hypot(x - cx, y - cy, z - cz)).toBeLessThanOrEqual(rad + 1e-9);
  const entry = (e: number) => {
    const at = 4 * (entriesAt! + 2 * e);
    return { box: Array.from(idx.subarray(at, at + 4)), lo: idx[at + 4], hi: idx[at + 5], rec: u[at + 6] };
  };
  // (its bottom and top lifted by its ground, its record's place: the leaf's first vec4 through recordAt)
  expect(entry(0)).toEqual({ box: [0, 0, 10, 10], lo: 97, hi: 112, rec: 1_000_000 });
  const second = 4 + 4;
  expect(entry(2)).toEqual({ box: [40, 0, 110, 10], lo: 47, hi: 70, rec: 1_000_000 + second });
  // (a cell without a leaf: none)
  const empty = encodeMeshCell(
    { source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43.1, originLon: 5.9 },
    [],
  );
  expect(cellMirrorIndex(empty, nearCellRecords(empty, []), (o) => o)).toBeNull();
});

test("the region's layout: the mirror's list right after the frames (trace.wgsl nearMirror finds it at NEAR_MESH_SLOTS · 4), its indexes, the table, the records", () => {
  const L = nearRegionLayout((48 * 1024 * 1024) / 16);
  expect(L.list).toBe(NEAR_MESH_SLOTS * 4);
  expect(L.index).toBeGreaterThan(L.list);
  expect(L.table).toBeGreaterThan(L.index);
  expect(L.records).toBeGreaterThan(L.table);
  expect(L.records + L.blocks * 1024).toBeLessThanOrEqual(L.tail);
});

// PLAN-GIS-VIEWER-AAA G4-3D: the buildings under an imported object left out (system/building-masks.ts) — their triangles degenerate,
// the walker does not meet them, the mirror does not hold them; the others untouched
test("a masked building: its triangles degenerate, not met by the walker, not in the mirror's index; its neighbour kept", () => {
  const base = 3 * NEAR_VERT_BLOCK;
  const masked = new Uint8Array([1, 0]);
  const a = nearCellArrays(cell(), [3], () => 0, null, masked)!;
  expect(Array.from(a.tris)).toEqual([base, base, base, NO_RECORD, base + 3, base + 4, base + 5, NO_RECORD]);
  // (witness: unmasked, the first triangle whole)
  expect(Array.from(nearCellArrays(cell(), [3], () => 0)!.tris.subarray(0, 3))).toEqual([base, base + 1, base + 2]);
  const edges = [0, 0, 10, 0, 10, 0, 10, 10, 10, 10, 0, 10, 0, 10, 0, 0];
  const leaf = [-3, 12, 4, 1, 5, 5, 5, 5, 0.5, 0.5, 0.5, 0, ...edges, 0.3, 0.3, 0.3, 12];
  const buf = encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43.1, originLon: 5.9 }, [
    { leaves: [leaf], parts: [{ leaf: 0, ...square(0, -3, 12) }], flags: 0, foot: Number.NaN },
  ]);
  const rec = nearCellRecords(buf, [100]);
  expect(contactIn(cellContact(buf, rec), 5, 5, 100).blocked).toBe(true);
  expect(contactIn(cellContact(buf, rec, new Uint8Array([1])), 5, 5, 100).blocked).toBe(false);
  expect(cellMirrorIndex(buf, rec, (o) => o)).not.toBeNull();
  expect(cellMirrorIndex(buf, rec, (o) => o, new Uint8Array([1]))).toBeNull();
});

test("facade floors start above the full cell skirt, preserving the one metre skirt on elevated parts", () => {
  const part = (bottom: number) => [bottom, 12, 1, 1, 0, 0, 0, 0, 0.4, 0.3, 0.2, 1 << 14, 0, 0, 8, 0, 0.2, 0.2, 0.2, 12, 0, 0, 12, 0];
  const buf = encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43, originLon: 6 }, [
    { leaves: [part(-3), part(4)], parts: [], flags: 0, foot: NaN },
  ]);
  const rec = nearCellRecords(buf, [104]);
  const floors = (r: Float32Array) => [0, 24].map((offset) => r[offset]! + 1 + r[offset + 23]!);
  expect(floors(rec)).toEqual([104, 109]);
  expect(rec[0]).toBe(101);
  rec[23] = 0;
  expect(floors(rec)).toEqual([102, 109]);
});

// (28 Dec 2026: the boulevard Haussmann's blocks hung over the street — their cell in before the survey, its ground read once)
test("a cell put on a coarse relief is put again once the relief under it is the finer one, and left alone after", () => {
  const c = cellOf(48.8716, 2.3368),
    at = cellOrigin(c.x, c.y);
  const buf = encodeMeshCell(
    { source: CellSource.BdTopo, z: 15, x: c.x, y: c.y, flags: 0, generation: 7, originLat: at.lat, originLon: at.lon },
    [{ leaves: [[1, 2, 3, 4]], parts: [{ leaf: 0, ...square(0, -3, 12) }], flags: 0, foot: Number.NaN }],
  );
  const uploads: number[] = [];
  let cleared = 0;
  const raster = {
    nearReady: true,
    nearOn: false,
    nearFrame: () => {},
    nearClear: () => void cleared++,
    nearUpload: (_v: number[], pos: Float32Array) => void uploads.push(pos[2]!),
  };
  let deliver: ((p: unknown) => void) | null = null;
  const done = new Set<string>();
  const pool = {
    listen: (f: (p: unknown) => void) => ((deliver = f), () => {}),
    want: (list: { x: number; y: number }[]) => {
      for (const w of list)
        if (w.x === c.x && w.y === c.y && !done.has("in")) {
          done.add("in");
          deliver!({ x: w.x, y: w.y, buf });
        }
    },
    forget: (x: number, y: number) => void (x === c.x && y === c.y && done.delete("in")),
  };
  const near = new NearMeshes(raster as never, () => pool as never);
  // (the raster ready from the start: its listener set by hand, as nearInit's callback does)
  pool.listen((p) => (near as unknown as { put(p: unknown): void }).put(p));
  let ground = 86;
  near.groundAt = () => ground;
  const eye = { lat: at.lat, lon: at.lon, heading: 0, speed: 0, halfFov: 0.8 };
  let t = 0;
  const frames = (n: number) => {
    for (let k = 0; k < n; k++) near.update(eye, at, (t += 100));
  };
  frames(20);
  expect(uploads).toEqual([83]);
  // (a tenth of a metre: nothing)
  ground = 85.9;
  frames(60);
  expect(uploads.length).toBe(1);
  // (the survey in: three metres lower)
  ground = 82.8;
  frames(60);
  expect(uploads.length).toBe(2);
  expect(uploads[1]).toBeCloseTo(79.8, 3);
  expect(cleared).toBe(1);
  frames(100);
  expect(uploads.length).toBe(2);
  expect(near.residentKeys().size).toBe(1);
  // (in a fast flight a metre is left alone, five are not)
  eye.speed = 150;
  ground = 81.8;
  frames(100);
  expect(uploads.length).toBe(2);
  ground = 77;
  frames(100);
  expect(uploads.length).toBe(3);
});

test("a leaf's record is never across two blocks: read straight through, its own whatever the blocks (BAT-EMISSIF)", () => {
  // (600 buildings of a leaf each, 3 to 40 edges: some twelve blocks' worth of records)
  const n = 600;
  const leaves = Array.from({ length: n }, (_, k) => {
    const edges = 3 + ((k * 7919) % 38);
    return [0, 12, edges, 1, 9, 9, 9, 9, 0.5, 0.4, 0.3, 0, ...Array.from({ length: 4 * edges }, (_, i) => 300 + k + i), 0.3, 0.2, 0.1, 10];
  });
  const buf = encodeMeshCell(
    { source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43, originLon: 6 },
    leaves.map((leaf, k) => ({ leaves: [leaf], parts: [{ leaf: 0, ...square(20 * k, -3, 12) }], flags: 0, foot: 0 })),
  );
  const rec = nearCellRecords(buf, new Float32Array(n));
  const { cuts, long } = recordCuts(buf);
  expect(long.size).toBe(0);
  expect(cuts[0]).toBe(0);
  expect(cuts.at(-1)).toBe(rec.length / 4);
  const N = cuts.length - 1;
  expect(N).toBeGreaterThan(8);
  // (its blocks as a pool that has served leaves them: none next to the one before)
  const blocks = Array.from({ length: N }, (_, b) => 2 * (N - b));
  const read = (put: (o: number) => number) => {
    const pool = new Float32Array(4 * (2 * N + 2) * NEAR_REC_BLOCK).fill(777);
    for (let o = 0; o < rec.length / 4; o++) pool.set(rec.subarray(4 * o, 4 * o + 4), 4 * put(o));
    let broken = 0,
      o = 0;
    for (const leaf of leaves) {
      const len = leaf.length / 4;
      const got = pool.subarray(4 * put(o), 4 * (put(o) + len));
      if (!rec.subarray(4 * o, 4 * (o + len)).every((x, i) => x === got[i])) broken++;
      o += len;
    }
    return broken;
  };
  expect(read((o) => placeOfRecord(cuts, blocks, o))).toBe(0);
  // (the witness: cut every 1024 as it was)
  expect(read((o) => blocks[Math.floor(o / NEAR_REC_BLOCK)]! * NEAR_REC_BLOCK + (o % NEAR_REC_BLOCK))).toBeGreaterThan(5);
  // (the triangles name those places)
  const a = nearCellArrays(
    buf,
    Array.from({ length: 64 }, (_, i) => i),
    () => 0,
    blocks,
  )!;
  const second = leaves[0]!.length / 4;
  expect(a.tris[4 * 1 + 3]).toBe(placeOfRecord(cuts, blocks, second));
});

test("a leaf longer than a block is drawn without its record", () => {
  const edges = 1100;
  const leaf = [0, 12, edges, 1, 9, 9, 9, 9, 0.5, 0.4, 0.3, 0, ...new Array(4 * edges).fill(5), 0.3, 0.2, 0.1, 10];
  const buf = encodeMeshCell({ source: CellSource.BdTopo, z: 15, x: 1, y: 2, flags: 0, generation: 7, originLat: 43, originLon: 6 }, [
    { leaves: [leaf], parts: [{ leaf: 0, ...square(0, -3, 12) }], flags: 0, foot: 0 },
  ]);
  const { cuts, long } = recordCuts(buf);
  expect([...long]).toEqual([0]);
  expect(cuts).toEqual([0, 1024, edges + 4]);
  expect(nearCellArrays(buf, [0], () => 0, [4, 2])!.tris[3]).toBe(NO_RECORD);
});

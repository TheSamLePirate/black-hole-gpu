// PLAN-RENDU-VIDEO-AAA RV8 (5 Dec 2026) — two waits a film over Paris held for no gain (studio-rv8):
// 1. a far building cell let go for a nearer one while still wanted stayed « missing » — the readiness waits for those — until the
//    layer's next want asked it again, only to refuse it: now kept as refused for the budget (building-far.ts put);
// 2. a world runway's level moving anywhere within 25 km made the near scene again (its key's `lv`): now only a level that grades
//    the scene's own ground does (scenery.ts levelGradesScene; sites.ts runwayLevelMovesSince).
import { expect, test } from "bun:test";
import { BuildingFar } from "../src/system/building-far";
import { CELL_FORMAT, CELL_MAGIC, CELL_Z, HEADER_BYTES, RECORD_BYTES, cellOf } from "../src/system/building-cells";
import { BLOCK_RECORDS, POOL_RECORD_BYTES } from "../src/system/building-layer";
import type { CellPool, CellPrepared, CellWant } from "../src/system/cell-pool";
import type { SceneryRaster } from "../src/system/scenery-raster";
import { levelGradesScene } from "../src/system/scenery";
import { runwayFrame, runwayLevelMovesSince, runwayLevelsMoved, runwayLevelsRev } from "../src/game/sites";

/** a cell's bytes: its header, `count` blank records (what the layer reads: their number) */
function cellBuf(x: number, y: number, count: number): ArrayBuffer {
  const buf = new ArrayBuffer(HEADER_BYTES + count * RECORD_BYTES);
  const v = new DataView(buf);
  v.setUint32(0, CELL_MAGIC, true);
  v.setUint16(4, CELL_FORMAT, true);
  v.setUint8(8, CELL_Z);
  v.setUint32(12, x, true);
  v.setUint32(16, y, true);
  v.setUint32(20, count, true);
  return buf;
}

test("a far cell let go for a nearer one while still wanted is kept as refused, not missing (the readiness does not wait for it)", () => {
  const raster = {
    farReady: true,
    farOn: false,
    farInit: async () => {},
    farParams: () => {},
    farFrame: () => {},
    farUpload: () => {},
    farClear: () => {},
    farRelease: () => {},
  } as unknown as SceneryRaster;
  let hand: ((c: CellPrepared) => void) | null = null;
  let asked: CellWant[] = [];
  const pool = {
    listen: (fn: (c: CellPrepared) => void) => {
      hand = fn;
      return () => {};
    },
    want: (l: readonly CellWant[]) => {
      asked = [...l];
    },
    forget: () => {},
  } as unknown as CellPool;
  // (a pool of two blocks: one cell of two blocks fills it)
  const far = new BuildingFar(raster, () => pool, 2 * BLOCK_RECORDS * POOL_RECORD_BYTES);
  // (its listener taken as the raster is ready — the layer's own way, through farInit)
  (far as unknown as { unlisten: unknown }).unlisten = pool.listen((c) => (far as unknown as { put: (c: CellPrepared) => void }).put(c));
  const eye = { lat: 48.8566, lon: 2.3522, heading: 0, speed: 0, halfFov: 0.6 };
  far.update(eye, { lat: eye.lat, lon: eye.lon }, 0, -1, 0);
  expect(asked.length).toBeGreaterThan(10);
  const c = cellOf(eye.lat, eye.lon);
  // (the farthest wanted, then the eye's own: the second needs the whole pool — the first let go)
  const farthest = [...asked].sort((a, b) => b.d - a.d)[0]!;
  hand!({ x: farthest.x, y: farthest.y, buf: cellBuf(farthest.x, farthest.y, 2 * BLOCK_RECORDS), cached: true, ms: 0 });
  expect(far.stats().cells).toBe(1);
  hand!({ x: c.x, y: c.y, buf: cellBuf(c.x, c.y, 2 * BLOCK_RECORDS), cached: true, ms: 0 });
  const s = far.stats();
  expect(s.cells).toBe(1);
  expect(s.evicted).toBe(1);
  expect(s.evictedWanted).toBe(1);
  // (every missing cell is either never handed — still asked — or refused; the one let go among the refused)
  expect(s.missingRefused).toBe(1);
  // (the witness: one handed and refused outright — no room, nothing worse to let go — counted the same way)
  const next = [...asked].sort((a, b) => b.d - a.d)[1]!;
  hand!({ x: next.x, y: next.y, buf: cellBuf(next.x, next.y, 2 * BLOCK_RECORDS), cached: true, ms: 0 });
  expect(far.stats().missingRefused).toBe(2);
  expect(far.stats().refused).toBe(1);
});

test("a runway's level moving grades a scene only within its box, the runway and the level's reach past its ends", () => {
  const paris = { lat: 48.8566, lon: 2.3522 };
  const frame = (lat: number, lon: number) =>
    runwayFrame({ body: "earth", name: "T", lat, lon, runway: true, rwy: 90, elev: 100 }, 1000, 20, 16);
  // (Chavenay, ~23 km west-south-west: the far reach's box — 12 km and 650 m each way — does not reach it; the funnel's would have)
  const chavenay = frame(48.8434, 1.982);
  const r = levelGradesScene(paris, 12_000, chavenay);
  expect(r.m).toBeGreaterThan(22_000);
  expect(r.grades).toBe(false);
  // (a runway in the scene's corner grades it; one just past the box's diagonal and the level's 900 m does not)
  expect(levelGradesScene(paris, 12_000, frame(48.8566 + 0.08, 2.3522)).grades).toBe(true);
  expect(levelGradesScene(paris, 3_000, chavenay).grades).toBe(false);
  // (unknown — no centre, no runway —: it does)
  expect(levelGradesScene(null, 3_000, chavenay).grades).toBe(true);
  expect(levelGradesScene(paris, 3_000, null).grades).toBe(true);
});

test("the levels' moves are told with their runway after a revision; one bumped without its runway is an unknown move", () => {
  const rev = runwayLevelsRev();
  const fr = runwayFrame({ body: "earth", name: "LFPX 05", lat: 48.84, lon: 1.98, runway: true, rwy: 50, elev: 121 }, 1000, 20, 16);
  runwayLevelsMoved(fr, 121, 122);
  const moves = runwayLevelMovesSince(rev);
  expect(moves.length).toBe(1);
  expect(moves[0]!.frame).toBe(fr);
  expect([moves[0]!.from, moves[0]!.to]).toEqual([121, 122]);
  runwayLevelsMoved();
  const after = runwayLevelMovesSince(rev);
  expect(after.length).toBe(2);
  expect(after.at(-1)!.frame).toBeNull();
  expect(runwayLevelMovesSince(runwayLevelsRev())).toEqual([]);
});

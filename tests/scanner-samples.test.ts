import { expect, test } from "bun:test";
import { scanInputs, SCAN_FLOATS } from "../src/scanner/pass";
import {
  latLonText,
  levelOf,
  readSamples,
  SCAN_GRID_X,
  SCAN_GRID_Y,
  SCAN_SAMPLE_FLOATS,
  SCAN_SAMPLES,
  type ScanSample,
  aimOf,
  sampleAt,
  scanBuildings,
  scanSummits,
} from "../src/scanner/samples";
import { holeFrame } from "../src/scanner/space";

// PLAN-SCANNER-AAA SC2, SC4, SC5, SC6 — the view's samples read back (scanner/samples.ts): their layout, the aimed point, the summits,
// the buildings; the hole's frame (scanner/space.ts holeFrame) and its uniform's slots (scanner/pass.ts scanInputs).

const N = SCAN_GRID_X * SCAN_GRID_Y;
const ground = (h: number, d = 5000, o: Partial<ScanSample> = {}): ScanSample => ({
  x: 0,
  y: 0,
  h,
  d,
  code: 3,
  id: 0,
  lat: 43,
  lon: 6,
  reliefZ: -1,
  orthoZ: -1,
  ...o,
});
const flat = (h = 100) => Array.from({ length: N }, () => ground(h)) as (ScanSample | null)[];
const at = (i: number, j: number) => j * SCAN_GRID_X + i;

test("the samples' layout: two vec4 each, the grid then the aimed point; the sky, the craft and off a body read as such", () => {
  const f = new Float32Array(SCAN_SAMPLES * SCAN_SAMPLE_FLOATS);
  const u = new Uint32Array(f.buffer);
  // (all sky: d -1, class -1)
  for (let i = 0; i < SCAN_SAMPLES; i++) f.set([0, -1, -1, 0, 1e9, 1e9, -1, -1], i * SCAN_SAMPLE_FLOATS);
  // (one building, its identity's bits; the aim on the ground, its tiles' levels)
  f.set([320, 900, 62, 0, 43.1, 6.2, 14.5, 17.4], at(3, 2) * SCAN_SAMPLE_FLOATS);
  u[at(3, 2) * SCAN_SAMPLE_FLOATS + 3] = 0x8000_1234;
  f.set([12, 1500, 2, 0, 43.0712, 6.321, 14.5, 17.4], N * SCAN_SAMPLE_FLOATS);
  const s = readSamples(f, u);
  expect(s.grid.length).toBe(N);
  expect(s.grid.filter(Boolean).length).toBe(1);
  expect(s.grid[at(3, 2)]).toMatchObject({ h: 320, d: 900, code: 62, id: 0x8000_1234, lat: expect.closeTo(43.1, 4) });
  expect(s.grid[at(3, 2)]!.x).toBeCloseTo(3.5 / SCAN_GRID_X, 9);
  expect(s.aim).toMatchObject({ x: 0.5, y: 0.5, d: 1500 });
  expect(levelOf(s.aim!.reliefZ)).toEqual({ z: 14, state: 5 });
  expect(levelOf(s.aim!.orthoZ)).toEqual({ z: 17, state: 4 });
  expect(levelOf(-1)).toBeNull();
  // (off a body: no place)
  f.set([5, 100, 0, 0, 1e9, 1e9, -1, -1], N * SCAN_SAMPLE_FLOATS);
  expect(Number.isNaN(readSamples(f, u).aim!.lat)).toBe(true);
  // (the craft: no sample)
  f.set([0, -1, -2, 0, 1e9, 1e9, -1, -1], N * SCAN_SAMPLE_FLOATS);
  expect(readSamples(f, u).aim).toBeNull();
  expect(sampleAt(N)).toEqual({ x: 0.5, y: 0.5 });
});

test("the summits: a peak over its eight neighbours, standing out; a plain none; a ridge's highest; the highest first, apart", () => {
  expect(scanSummits(flat())).toEqual([]);
  const g = flat();
  g[at(10, 5)] = ground(900);
  g[at(20, 8)] = ground(1400);
  // (a neighbour of the first, lower but standing out less than 20 m: still a summit, the neighbour not)
  g[at(11, 5)] = ground(890);
  const s = scanSummits(g);
  expect(s.map((p) => p.h)).toEqual([1400, 900]);
  // (a peak against the sky — its upper neighbours none — still one)
  const k = flat();
  for (let i = 0; i < SCAN_GRID_X; i++) k[at(i, 0)] = null;
  k[at(5, 1)] = ground(600);
  expect(scanSummits(k).map((p) => p.h)).toEqual([600]);
  // (too low over the sea, too far, or barely standing out: none)
  const lo = flat(0);
  lo[at(6, 6)] = ground(40);
  expect(scanSummits(lo)).toEqual([]);
  const far = flat();
  far[at(6, 6)] = ground(900, 120_000);
  expect(scanSummits(far)).toEqual([]);
  const bump = flat();
  bump[at(6, 6)] = ground(110);
  expect(scanSummits(bump)).toEqual([]);
  // (two within a cell of each other: the higher kept)
  const two = flat();
  two[at(6, 6)] = ground(700);
  two[at(8, 6)] = ground(650);
  expect(scanSummits(two).length).toBe(2);
  // (the highest only, asked for one)
  expect(scanSummits(two, 1).map((p) => p.h)).toEqual([700]);
});

test("the buildings: one a building's identity, its height over the ground beside it, the nearest first", () => {
  const g = flat(10);
  g[at(4, 4)] = ground(40, 800, { code: 62, id: 7 });
  g[at(4, 3)] = ground(46, 820, { code: 62, id: 7 });
  g[at(12, 9)] = ground(25, 300, { code: 60, id: 9 });
  const b = scanBuildings(g);
  expect(b.map((x) => x.id)).toEqual([9, 7]);
  expect(b[1]!.height).toBeCloseTo(36, 6);
  expect(b[0]!.height).toBeCloseTo(15, 6);
  // (no ground beside it: its height unknown; a tree is not a building)
  const s = Array.from({ length: N }, () => null) as (ScanSample | null)[];
  s[at(2, 2)] = ground(40, 500, { code: 62, id: 3 });
  s[at(5, 5)] = ground(40, 500, { code: 100, id: 4 });
  expect(scanBuildings(s)).toEqual([{ x: expect.any(Number), y: expect.any(Number), id: 3, d: 500, height: null }]);
});

test("the aimed point's place as the reticle says it", () => {
  expect(latLonText(43.07123, -6.321)).toBe("43.0712° N · 6.3210° W");
  expect(latLonText(-12.5, 170)).toBe("12.5000° S · 170.0000° E");
  expect(latLonText(Number.NaN, 0)).toBe("");
});

test("the hole's frame: the spin axis in the ZAMO's components, the shadow's mean impact; its uniform's slots", () => {
  const h = holeFrame(17, Math.PI / 2, 0.6);
  expect(h.axis[0]).toBeCloseTo(0, 12);
  expect(h.axis[1]).toBeCloseTo(-1, 12);
  expect(h.bCrit).toBeGreaterThan(4);
  expect(h.bCrit).toBeLessThan(6);
  // (Schwarzschild: 3√3)
  expect(holeFrame(10, 1, 0).bCrit).toBeCloseTo(3 * Math.sqrt(3), 6);
  const view = { mode: "space" as const, wave: null, held: 1, heldPhase: "on" as const, active: true };
  const base = { view, eye: null, craft: null, intensity: 1, depthW: 1, depthH: 1, mPerM: 1, flags: 0, time: 0, frame: 0 };
  const f = scanInputs({ ...base, hole: h });
  expect(f.length).toBe(SCAN_FLOATS);
  expect([...f.slice(44, 48)].map((x) => +x.toFixed(4))).toEqual([0.6, 17, +h.bCrit.toFixed(4), 1]);
  expect(f[49]).toBeCloseTo(-1, 6);
  expect(scanInputs(base)[47]).toBe(0);
});

test("the aimed point: the centre's surface, else the first ground straight under it; none over a sky alone", () => {
  const grid = Array.from({ length: N }, () => null) as (ScanSample | null)[];
  expect(aimOf({ grid, aim: null })).toBeNull();
  const i = SCAN_GRID_X >> 1;
  grid[at(i, SCAN_GRID_Y - 2)] = ground(5, 900);
  grid[at(i, SCAN_GRID_Y - 1)] = ground(4, 600);
  expect(aimOf({ grid, aim: null })!.d).toBe(900);
  expect(aimOf({ grid, aim: ground(10, 4000) })!.d).toBe(4000);
  // (the centre off a body — its place unknown —: the ground under it)
  expect(aimOf({ grid, aim: ground(10, 4000, { lat: Number.NaN }) })!.d).toBe(900);
});

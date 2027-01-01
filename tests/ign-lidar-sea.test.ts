import { expect, test } from "bun:test";
import { clearLidarEdge, coarseUnknown, judgedBy, lidarSuspect, lidarYields, overground } from "../src/system/earth-tiles";

// The LiDAR HD's terrain interpolated over the sea (the Calanques, 5 Nov 2026 — a ramp of 76 to 274 m across a z 16 tile where
// RGE ALTI has the sea at 0): a tile standing 40 m off the coarser levels is suspect (ignGround then takes RGE ALTI wherever
// they part by more than 15 m); no overground over the sea's level (the surface model's ramps over the water).

const T = 256;

test("a LiDAR ramp over a coarse sea: suspect; the same land as the coarse levels: not", () => {
  const ramp = new Float32Array(T * T).map((_, i) => 76 + (Math.floor(i / T) / T) * 200);
  const sea = new Float32Array(256).fill(0);
  expect(lidarSuspect(ramp, sea)).toBeTrue();
  const land = new Float32Array(T * T).fill(120);
  expect(lidarSuspect(land, new Float32Array(256).fill(110))).toBeFalse();
  expect(lidarSuspect(land, new Float32Array(256).fill(Number.NaN))).toBeFalse();
});

test("coarser levels that cannot judge (Giens, 10 Nov 2026 — a z 17 tile wholly interpolated over the sea, no hole): unknown", () => {
  expect(coarseUnknown(new Float32Array(256).fill(Number.NaN))).toBeTrue();
  const few = new Float32Array(256).fill(Number.NaN);
  few.fill(0, 0, 40);
  expect(coarseUnknown(few)).toBeTrue();
  expect(coarseUnknown(new Float32Array(256).fill(0))).toBeFalse();
});

test("no overground over the sea: a surface ramp over a ground at 0 adds nothing; over land it stays", () => {
  const ground = new Float32Array(T * T).fill(0);
  const surface = new Float32Array(T * T).map((_, i) => 50 + (Math.floor(i / T) / T) * 200);
  expect(Math.max(...overground(ground, surface, T))).toBe(0);
  const land = new Float32Array(T * T).fill(20);
  const trees = new Float32Array(T * T).fill(45);
  expect(Math.max(...overground(land, trees, T))).toBeCloseTo(25, 3);
});

test("a low LiDAR ramp across water (the étang des Pesquiers, 11 Nov 2026 — up to 14.7 m, under 15 and 40 m): suspect, and yields to RGE ALTI's sea; a dune stays", () => {
  // (a tile whose half over the coarse sea's cells stands 14.7 m up)
  const ramp = new Float32Array(T * T).map((_, i) => (i % T > T / 2 ? 14.7 : 0.8));
  expect(lidarSuspect(ramp, new Float32Array(256).fill(0))).toBeTrue();
  // (a dune: RGE ALTI has it too — the LiDAR kept; the same height over RGE ALTI's sea — given way; within a few metres: kept)
  expect(lidarYields(12, 11)).toBeFalse();
  expect(lidarYields(14.7, 0)).toBeTrue();
  expect(lidarYields(2.5, 0.2)).toBeFalse();
  expect(lidarYields(Number.NaN, 0)).toBeTrue();
  expect(lidarYields(40, 20)).toBeTrue();
  // (a land tile on a land's coarse cells: not suspect)
  expect(lidarSuspect(new Float32Array(T * T).fill(9), new Float32Array(256).fill(8))).toBeFalse();
});

test("a ramp over the sea while the coarsest relief alone is drawn, a hill of 16 m there (the Almanarre, 31 Dec 2026): judged by the tile's own coast", () => {
  const sea = (i: number) => i % T < T / 2;
  // (the tile: the beach at its east, 2 m up; the LiDAR's ramp of 13 m on the water at its west)
  const lidar = new Float32Array(T * T).map((_, i) => (sea(i) ? 13 : 2));
  const own = new Float32Array(T * T).map((_, i) => (sea(i) ? -0.9 : 2));
  const drawn = () => new Float32Array(256).fill(16);
  // (the witness: by what is drawn alone, land like any other)
  expect(lidarSuspect(lidar, drawn())).toBeFalse();
  expect(lidarSuspect(lidar, judgedBy(drawn(), own, true))).toBeTrue();
  // (its coast not in yet: nothing known there, checked)
  expect(coarseUnknown(judgedBy(drawn(), own, false))).toBeTrue();
  // (a land behind, a mountain: no more asked than before)
  const land = new Float32Array(T * T).fill(14);
  expect(lidarSuspect(land, judgedBy(drawn(), land, true))).toBeFalse();
  expect(coarseUnknown(judgedBy(new Float32Array(256).fill(900), new Float32Array(T * T).fill(900), false))).toBeFalse();
  expect(lidarSuspect(land, judgedBy(drawn(), null, false))).toBeFalse();
});

// The hills the LiDAR makes up at the edge of what was flown, over the sea, where RGE ALTI has no height to say no (the gulf of Porto, 50 m, 1 Jan
// 2027). A pass teaches that such a hill goes with its foot, and that a rock in a sea that was flown stays, and a cliff RGE ALTI knows, and what only
// reaches the tile's side.
test("a LiDAR hill against the edge of its own data goes, an islet stays", () => {
  const N = 256;
  /** the sea flown east of column 100 alone; cones [x, y, height, half width] on it */
  const tile = (...cones: [number, number, number, number][]) =>
    Float32Array.from({ length: N * N }, (_, i) => {
      const x = i % N,
        y = Math.floor(i / N);
      if (x < 100) return Number.NaN;
      return Math.max(0.1, ...cones.map(([cx, cy, h, w]) => h * (1 - Math.hypot(x - cx, y - cy) / w)));
    });
  const at = (h: Float32Array, x: number, y: number) => h[y * N + x]!;
  const h = tile([101, 60, 50, 30], [180, 150, 12, 14]);
  // (the witness: the rule there was before keeps the false one)
  expect(lidarYields(at(h, 102, 60), Number.NaN)).toBeFalse();
  expect(clearLidarEdge(h, null).gone).toBeGreaterThan(1000);
  for (const x of [100, 102, 115, 129]) expect(Number.isNaN(at(h, x, 60)), `the hill at ${x}`).toBeTrue();
  expect(at(h, 180, 150)).toBe(12);
  expect(at(h, 140, 60)).toBeCloseTo(0.1);
  // (a cliff at the LiDAR's edge, RGE ALTI's ground under a part of it)
  const cliff = tile([101, 60, 50, 30]),
    rge = new Float32Array(N * N).fill(Number.NaN);
  for (let x = 110; x < 115; x++) rge[60 * N + x] = 40;
  expect(clearLidarEdge(cliff, rge)).toEqual({ gone: 0, open: false });
  // (against the tile's side, not the LiDAR's edge: kept and told; then judged by what the nine tiles say, each point three texels wide)
  const beside = tile([255, 128, 40, 30]);
  expect(clearLidarEdge(beside, null)).toEqual({ gone: 0, open: true });
  const elsewhere = new Uint8Array(N * N);
  elsewhere[40 * N + 40] = 1;
  expect(clearLidarEdge(beside, null, elsewhere).gone).toBe(0);
  const there = new Uint8Array(N * N);
  there[Math.floor((256 + 128) / 3) * N + Math.floor((256 + 250) / 3)] = 1;
  expect(clearLidarEdge(beside, null, there).gone).toBeGreaterThan(1000);
});

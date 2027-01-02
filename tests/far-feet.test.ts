import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { cellOrigin, fromCell, RECORD_WORDS, RecordFlag } from "../src/system/building-cells";
import { DRAWN_RIM, type DrawnGrid, drawnGrid, drawnHeight, NODE_STEP_M, type NodeHeight, rad } from "../src/system/drawn-ground";
import { FarFeet, FEET_GLIDE_MS, FEET_MS, FEET_QUIET_MS } from "../src/system/far-feet";
import { TERRAIN_CACHE_N, TERRAIN_CACHE_ROUNDS } from "../src/system/terrain-cache-layout";

// The far buildings stand on the ground as it is drawn (src/system/far-feet.ts, drawn-ground.ts). Before (1 Jan 2027): one plane a cell of
// 900 m — round Zermatt 37 % of them over 5 m in the air, 52 % over 5 m under the ground.
const X = 17089,
  Y = 11650; // (Zermatt's valley)
const O = cellOrigin(X, Y);
/** a grid of a level about a place [°] */
const grid = (level: number, lat = O.lat, lon = O.lon): DrawnGrid => {
  const per = TERRAIN_CACHE_ROUNDS[level]! / (2 * Math.PI);
  const half = (TERRAIN_CACHE_N - 1) / 2;
  return { level, window: { i: Math.floor(rad(lon) * per) - half, j: Math.floor(rad(lat) * per) - half } };
};
/** a mountain's side: a valley, a slope of 35°, a shelf, ridges 300 m apart */
const relief = (lat: number, lon: number) => {
  const e = (lon - rad(O.lon)) * 4_430_000,
    n = (lat - rad(O.lat)) * 6_370_000;
  return 1600 + Math.max(0, 0.7 * e) + 60 * Math.sin((n * 2 * Math.PI) / 300) * Math.min(1, Math.abs(e) / 300);
};
/** its steepest slope, east and north together */
const STEEPEST = Math.hypot(0.7 + 60 / 300, (60 * 2 * Math.PI) / 300);
const node: NodeHeight = (lat, lon) => relief(lat, lon);
/** n buildings strewn over the cell, 6 × 4 m half-sides, 8 m high; `known`: with the source's own altitude */
function cell(n: number, known = false): Uint32Array {
  const w = new Uint32Array(n * RECORD_WORDS),
    f = new Float32Array(w.buffer);
  for (let i = 0; i < n; i++) {
    const o = i * RECORD_WORDS;
    f[o] = ((i * 137) % 800) - 400;
    f[o + 1] = ((i * 211) % 560) - 280;
    f[o + 2] = known ? 1234 : 0;
    f[o + 3] = 6;
    f[o + 4] = 2;
    w[o + 5] = 60 | (40 << 16);
    w[o + 6] = ((i * 9973) & 0xffff) | ((known ? RecordFlag.GroundKnown : 0) << 24);
    w[o + 11] = 7;
  }
  return w;
}
/** the gap between a record's foot and the drawn ground under its centre, and under its lowest corner [m] */
function gaps(w: Uint32Array, level: number): { centre: number; low: number }[] {
  const f = new Float32Array(w.buffer, w.byteOffset, w.length);
  const memo = new Map<number, number>();
  return Array.from({ length: w.length / RECORD_WORDS }, (_, i) => {
    const o = i * RECORD_WORDS;
    const a = ((w[o + 6]! & 0xffff) / 65535) * Math.PI;
    const at = (x: number, y: number) => {
      const p = fromCell(O, f[o]! + Math.cos(a) * x - Math.sin(a) * y, f[o + 1]! + Math.sin(a) * x + Math.cos(a) * y);
      return drawnHeight([grid(level)], 0, rad(p.lat), rad(p.lon), node, memo);
    };
    const low = Math.min(at(0, 0), at(6, 4), at(6, -4), at(-6, 4), at(-6, -4));
    return { centre: f[o + 2]! - at(0, 0), low: f[o + 2]! - low };
  });
}
/** a layer on a clock that only moves when told, each node read costing `cost` ms of it */
function rig(cost = 0, writeCost = 0) {
  let now = 1000,
    nodes = 0;
  const feet = new FarFeet(() => now);
  const writes: { key: string; first: boolean; at: number; words: Uint32Array }[] = [];
  const costly: NodeHeight = (a, b, s) => {
    nodes++;
    now += cost;
    return node(a, b, s);
  };
  const put = (key: string, words: Uint32Array) =>
    feet.add({ key, origin: O, words, write: (w, first) => ((now += writeCost), writes.push({ key, first, at: now, words: w.slice() })) });
  let changes: { z: number; lon0: number; lon1: number; lat0: number; lat1: number; seq: number }[] = [];
  const frame = (grids: DrawnGrid[], dt = 16, d = 5000, whole = false) => {
    now += dt;
    const t = now;
    feet.step(grids, changes, costly, () => d, 1e-3, whole);
    return now - t;
  };
  return { feet, writes, put, frame, nodes: () => nodes, change: (c: typeof changes) => (changes = c) };
}

test("the drawn ground: its nodes' own heights, flat triangles between them, the finest grid that holds the place", () => {
  const memo = new Map<number, number>();
  const L = 3,
    per = TERRAIN_CACHE_ROUNDS[L]! / (2 * Math.PI);
  const i = Math.floor(rad(O.lon) * per),
    j = Math.floor(rad(O.lat) * per);
  const at = (u: number, v: number) => drawnHeight([grid(L)], 0, (j + v) / per, (i + u) / per, node, memo);
  const h = (u: number, v: number) => relief((j + v) / per, (i + u) / per);
  expect(at(1e-6, 1e-6)).toBeCloseTo(h(0, 0), 2);
  // (the cell's diagonal, from its east corner to its north one: the mean of those two — not of the four)
  expect(at(0.5, 0.5)).toBeCloseTo((h(1, 0) + h(0, 1)) / 2, 4);
  expect(at(0.25, 0.25)).toBeCloseTo(0.5 * h(0, 0) + 0.25 * h(1, 0) + 0.25 * h(0, 1), 4);
  expect(at(0.75, 0.75)).toBeCloseTo(0.5 * h(1, 1) + 0.25 * h(1, 0) + 0.25 * h(0, 1), 4);
  expect(memo.size).toBe(4);
  expect(NODE_STEP_M[3]).toBeCloseTo(38.2, 1);
  // (38 m about the eye, 153 m past it; nowhere: −1)
  const two = [grid(3), grid(4)];
  // (nodes east of the grid's middle; the first of its rim left to the next)
  const half = (TERRAIN_CACHE_N - 1) / 2;
  const east = (nodes: number, level = 3) => rad(O.lon) + (nodes * 2 * Math.PI) / TERRAIN_CACHE_ROUNDS[level]!;
  expect([0, half - DRAWN_RIM[0] - 2, half, half + 9].map((k) => drawnGrid(two, rad(O.lat), east(k)))).toEqual([0, 0, 1, 1]);
  expect(drawnGrid(two, rad(O.lat), east(half + 9, 4))).toBe(-1);
});

test("the drawn ground serves what is drawn on it alone: no contact, no flight, no walker reads it", () => {
  const readers = (module: string) =>
    (readdirSync("src", { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && new RegExp(`from "[^"]*/${module}"`).test(readFileSync(`src/${f}`, "utf8")))
      .sort();
  expect(readers("drawn-ground")).toEqual(["renderer.ts", "system/building-far.ts", "system/far-feet.ts", "system/tree-feet.ts"]);
  expect(readers("far-feet")).toEqual(["system/building-far.ts"]);
  // (the trees': the scenery gives it their words, the page's own copy read, never written)
  expect(readers("tree-feet")).toEqual(["renderer.ts", "system/scenery.ts"]);
  expect(readFileSync("src/system/scenery.ts", "utf8")).toContain('import type { TreeScene } from "./tree-feet"');
  // (the renderer hands it to the far buildings, nothing else)
  const own = readFileSync("src/renderer.ts", "utf8");
  expect(own.match(/this\.drawnNode\b/g)).toHaveLength(1);
  expect(own.match(/this\.farGroundNow\(/g)).toHaveLength(1);
});

test("along a grid's edge it slides onto the next coarser one: no step where one takes over from the other", () => {
  const half = (TERRAIN_CACHE_N - 1) / 2;
  /** the largest step between two places a twentieth of a node apart, walking east out of the finer grid [m] */
  const walk = (rim: readonly [number, number]) => {
    return Math.max(...[0, 1, 2, 3].map((shift) => walkFrom(rim, shift)));
  };
  /** … the finer window so many nodes off: at one in four its edge falls on a node of both */
  const walkFrom = (rim: readonly [number, number], shift: number) => {
    const g = grid(3);
    const two: DrawnGrid[] = [{ ...g, window: { ...g.window, i: g.window.i + shift }, rim }, grid(4)];
    const memo = new Map<number, number>();
    const at = (nodes: number) => {
      const lat = rad(O.lat) + 1e-5,
        lon = rad(O.lon) + (nodes * 2 * Math.PI) / TERRAIN_CACHE_ROUNDS[3]!;
      // (a rough ground the coarser nodes cut: a slope and ridges every 300 m east)
      const rough: NodeHeight = (_, o) => 1600 + 60 * Math.sin(((o - rad(O.lon)) * 4_430_000 * 2 * Math.PI) / 300);
      return drawnHeight(two, drawnGrid(two, lat, lon), lat, lon, rough, memo);
    };
    let most = 0;
    for (let k = half - 30; k < half; k += 0.05) most = Math.max(most, Math.abs(at(k + 0.05) - at(k)));
    return most;
  };
  // (its steepest slope over that twentieth — 1.3 m —, and no more)
  expect(walk(DRAWN_RIM)).toBeLessThan(2);
  // (the witness: the same grids, no slide)
  expect(walk([8, 8])).toBeGreaterThan(10);
});

test("a cell without altitudes: every building on the ground drawn, its downhill side never over it — one plane left most off it", () => {
  for (const level of [3, 4]) {
    const R = rig();
    const words = cell(300);
    R.put("a", words);
    expect(R.feet.waits("a")).toBe(true);
    for (let k = 0; k < 5; k++) R.frame([grid(level), grid(5)]);
    expect(R.writes.map((w) => w.first)).toEqual([true]);
    expect(R.feet.waits("a")).toBe(false);
    for (const g of gaps(R.writes[0]!.words, level)) {
      expect(Math.abs(g.low)).toBeLessThan(0.02);
      expect(g.centre).toBeLessThan(0.02);
      // (and not buried: its foot at most its own half-diagonal down the steepest slope there, the side's and a ridge's)
      expect(g.centre).toBeGreaterThan(-STEEPEST * Math.hypot(6, 4));
    }
  }
  // (the witness: the old plane, its slopes over 300 m each way, over the same cell)
  const at = (e: number, n: number) => {
    const p = fromCell(O, e, n);
    return relief(rad(p.lat), rad(p.lon));
  };
  const plane = [at(0, 0), (at(300, 0) - at(-300, 0)) / 600, (at(0, 300) - at(0, -300)) / 600] as const;
  const w = cell(300),
    f = new Float32Array(w.buffer);
  for (let i = 0; i < 300; i++) f[i * RECORD_WORDS + 2] = plane[0] + plane[1] * f[i * RECORD_WORDS]! + plane[2] * f[i * RECORD_WORDS + 1]!;
  expect(gaps(w, 3).filter((g) => Math.abs(g.centre) > 9).length).toBeGreaterThan(150);
});

test("a record with its own altitude is left alone; a cell of them asks nothing", () => {
  expect(FarFeet.needed(cell(20, true))).toBe(false);
  const w = cell(20, true);
  w[6 + 3 * RECORD_WORDS] = w[6 + 3 * RECORD_WORDS]! & 0xffff; // (one without)
  expect(FarFeet.needed(w)).toBe(true);
  const R = rig();
  R.put("a", w);
  R.frame([grid(3)]);
  const f = new Float32Array(R.writes[0]!.words.buffer);
  for (let i = 0; i < 20; i++) i === 3 ? expect(f[i * RECORD_WORDS + 2]).not.toBe(1234) : expect(f[i * RECORD_WORDS + 2]).toBe(1234);
});

test("the source's own altitudes: kept under the 38 m grid, on the triangles past it, exact again on coming back", () => {
  const w = cell(300, true),
    f = new Float32Array(w.buffer);
  for (let i = 0; i < 300; i++) {
    const p = fromCell(O, f[i * RECORD_WORDS]!, f[i * RECORD_WORDS + 1]!);
    f[i * RECORD_WORDS + 2] = relief(rad(p.lat), rad(p.lon));
  }
  const own = Array.from({ length: 300 }, (_, i) => f[i * RECORD_WORDS + 2]!);
  const foot = (words: Uint32Array) =>
    Array.from({ length: 300 }, (_, i) => new Float32Array(words.buffer, words.byteOffset, words.length)[i * RECORD_WORDS + 2]!);
  // (the witness: left there, many hang over the wide triangles or lie under them)
  expect(gaps(w, 4).filter((g) => Math.abs(g.centre) > 5).length).toBeGreaterThan(60);
  expect(FarFeet.needed(w)).toBe(true);
  const R = rig();
  R.put("a", w);
  // (shown at once, as the source has it: nothing to wait for)
  expect(R.feet.waits("a")).toBe(false);
  for (let k = 0; k < 20; k++) R.frame([grid(3), grid(5)]);
  expect(R.writes.length).toBe(0);
  const until = (g: DrawnGrid[]) => {
    for (let k = 0; k < 400; k++) R.frame(g);
    return R.writes.at(-1)!.words;
  };
  for (const g of gaps(until([grid(4), grid(5)]), 4)) expect(Math.abs(g.low)).toBeLessThan(0.02);
  expect(foot(until([grid(3), grid(5)]))).toEqual(own);
});

test("never more than its share of a frame, the nearest first; nothing at all while nothing changes", () => {
  // (a node 0.05 ms: 40 cells would take some 200 ms at once)
  const R = rig(0.05);
  for (let k = 0; k < 40; k++) R.put(`c${k}`, cell(200));
  let worst = 0,
    frames = 0;
  while (R.feet.stats().waiting && frames < 2000) {
    worst = Math.max(worst, R.frame([grid(4), grid(5)]));
    frames++;
  }
  expect(frames).toBeGreaterThan(20);
  // (one building past the line, its own nodes: five places, three nodes each, some slid onto the coarser grid)
  expect(worst).toBeLessThan(FEET_MS + 1.5);
  const n = R.nodes(),
    w = R.writes.length;
  for (let k = 0; k < 500; k++) expect(R.frame([grid(4), grid(5)])).toBe(0);
  expect([R.nodes(), R.writes.length]).toEqual([n, w]);
});

test("a finer grid, or a newer relief, moves them: gliding, never in one step; only the cells under it", () => {
  const R = rig();
  R.put("a", cell(200));
  const coarse = [grid(4), grid(5)],
    fine = [grid(3), grid(4), grid(5)];
  for (let k = 0; k < 4; k++) R.frame(coarse);
  const foot = (w: Uint32Array) => Array.from({ length: 200 }, (_, i) => new Float32Array(w.buffer)[i * RECORD_WORDS + 2]!);
  const before = foot(R.writes[0]!.words);
  for (let k = 0; k < 80; k++) R.frame(fine);
  const steps = R.writes.slice(1).map((w) => foot(w.words));
  const end = steps[steps.length - 1]!;
  const travel = Math.max(...end.map((h, i) => Math.abs(h - before[i]!)));
  expect(travel).toBeGreaterThan(20);
  expect(steps.length).toBeGreaterThan(6);
  // (the longest step well under the whole way: no jump)
  let jump = 0;
  for (const [k, s] of steps.entries()) for (let i = 0; i < 200; i++) jump = Math.max(jump, Math.abs(s[i]! - (steps[k - 1] ?? before)[i]!));
  expect(jump).toBeLessThan(0.3 * travel);
  expect(R.writes[R.writes.length - 1]!.at - R.writes[1]!.at).toBeLessThan(FEET_GLIDE_MS + 100);
  for (const g of gaps(R.writes[R.writes.length - 1]!.words, 3)) expect(Math.abs(g.low)).toBeLessThan(0.02);

  // (a tile changed elsewhere: nothing; under the cell: placed again, once it is calm — to where it was: nothing written)
  const n = R.nodes(),
    w = R.writes.length;
  const box = (dLon: number, seq: number) => ({
    z: 14,
    lon0: rad(O.lon + dLon) - 1e-4,
    lon1: rad(O.lon + dLon) + 1e-4,
    lat0: rad(O.lat) - 1e-4,
    lat1: rad(O.lat) + 1e-4,
    seq,
  });
  R.change([box(1, 1)]);
  for (let k = 0; k < 40; k++) R.frame(fine);
  expect(R.nodes()).toBe(n);
  R.change([box(1, 1), box(0, 2)]);
  for (let k = 0; k < Math.floor(FEET_QUIET_MS / 16) - 1; k++) R.frame(fine);
  expect(R.nodes()).toBe(n);
  for (let k = 0; k < 10; k++) R.frame(fine);
  expect(R.nodes()).toBeGreaterThan(n);
  expect(R.writes.length).toBe(w);
});

test("a city gliding at once, each cell half a millisecond to write: the frame's share kept, and not one jump for having waited", () => {
  const R = rig(0, 0.5);
  for (let k = 0; k < 60; k++) R.put(`c${k}`, cell(40));
  while (R.feet.stats().waiting) R.frame([grid(4), grid(5)]);
  const at = new Map(R.writes.map((w) => [w.key, w.words]));
  const from = new Map(at);
  const n = R.writes.length;
  let worst = 0;
  for (let k = 0; k < 1500 && (k < 10 || R.feet.stats().due || R.feet.stats().gliding); k++)
    worst = Math.max(worst, R.frame([grid(3), grid(4), grid(5)]));
  expect(R.feet.stats()).toMatchObject({ due: 0, gliding: 0 });
  expect(worst).toBeLessThan(FEET_MS + 0.3);
  const foot = (w: Uint32Array, i: number) => new Float32Array(w.buffer)[i * RECORD_WORDS + 2]!;
  const end = new Map(R.writes.map((w) => [w.key, w.words]));
  let share = 0;
  for (const w of R.writes.slice(n)) {
    for (let i = 0; i < 40; i++) {
      const whole = Math.abs(foot(end.get(w.key)!, i) - foot(from.get(w.key)!, i));
      if (whole > 5) share = Math.max(share, Math.abs(foot(w.words, i) - foot(at.get(w.key)!, i)) / whole);
    }
    at.set(w.key, w.words);
  }
  expect(share).toBeGreaterThan(0.05);
  expect(share).toBeLessThan(0.25);
});

test("under a pixel it moves at once; a film places everything before its frame; a tint kept; a cell let go forgotten", () => {
  const R = rig();
  R.put("a", cell(200));
  for (let k = 0; k < 4; k++) R.frame([grid(4)], 16, 1e9);
  for (let k = 0; k < 4; k++) R.frame([grid(3), grid(4)], 16, 1e9);
  expect(R.writes.length).toBe(2);

  const F = rig(0.05);
  for (let k = 0; k < 40; k++) F.put(`c${k}`, cell(200));
  F.frame([grid(3), grid(4)], 16, 5000, true);
  expect(F.feet.stats()).toMatchObject({ waiting: 0, due: 0, gliding: 0 });

  const T = rig();
  T.put("a", cell(50));
  T.frame([grid(4)]);
  T.feet.word("a", 11, 99);
  for (let k = 0; k < 80; k++) T.frame([grid(3), grid(4)]);
  expect(T.writes[T.writes.length - 1]!.words[11]).toBe(99);
  T.feet.drop("a");
  const w = T.writes.length;
  for (let k = 0; k < 40; k++) T.frame([grid(4)]);
  expect(T.writes.length).toBe(w);
});

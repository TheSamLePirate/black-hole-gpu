import { beforeAll, expect, test } from "bun:test";
import { type DrawnGrid, rad } from "../src/system/drawn-ground";
import {
  FOREST_BLOCK,
  FOREST_HEADER,
  FOREST_SINK,
  ForestKind,
  forestBlocks,
  forestFrame,
  forestPlaceOf,
  forestVec4s,
  packCell,
} from "../src/system/forest";
import { localPoint, sceneryFrame } from "../src/system/scenery-data";
import { TERRAIN_CACHE_N, TERRAIN_CACHE_ROUNDS } from "../src/system/terrain-cache-layout";
import {
  cellsUnder,
  SLICE_CELLS,
  sliceRows,
  TREE_EXACT,
  TREE_FEET_WGSL,
  TreeFeet,
  type TreeGround,
  type TreeScene,
  treeUniform,
} from "../src/system/tree-feet";

// The trees on the ground as it is drawn (src/system/tree-feet.ts). Before (2 Jan 2027), past the 9.5 m grid: 7 % of Yosemite's far trees and
// 13 % of Chamonix's over 5 m in the air, as many and more under the ground. The kernel's own sums are counted on the real page (the journal);
// here, what the page gives it: where each tree is on each grid, how high the sea is there, which cells, when, and the words given back.
const PLACES: [string, number, number][] = [
  ["Yosemite", 37.7156, -119.677],
  ["Chamonix", 45.9237, 6.8694],
  ["Étretat", 49.7125, 0.1905],
  ["the antimeridian, Fiji", -16.8, 179.999],
  ["Lofoten", 68.1, 13.6],
];
const half = (TERRAIN_CACHE_N - 1) / 2;
const window = (level: number, lat: number, lon: number) => {
  const per = TERRAIN_CACHE_ROUNDS[level]! / (2 * Math.PI);
  return { i: Math.floor(rad(lon) * per) - half, j: Math.floor(rad(lat) * per) - half };
};
const grids = (lat: number, lon: number, first = 0): DrawnGrid[] =>
  [0, 1, 2, 3, 4, 5, 6].filter((l) => l >= first).map((level) => ({ level, window: window(level, lat, lon) }));
/** a sea's surface with a slope, as the geoid has (30 m over a few degrees) */
const sea = (lat: number, lon: number) => 40 + 300 * (lat - 0.7) - 200 * Math.sin(lon);
const make = (lat: number, lon: number, reach = 6300) => {
  const frame = sceneryFrame(lat, lon);
  return { frame, f: forestFrame(lat, lon, reach, (a, b) => localPoint(frame, a, b, 0)) };
};

/** the largest gaps between the kernel's places and the geodesy's: on a grid [nodes], in height [m] */
function worst(lat: number, lon: number, spoil: (u: Float32Array) => void = () => {}) {
  const { frame, f } = make(lat, lon);
  const u = treeUniform(f, frame, { grids: grids(lat, lon), sea, zoomShare: 0 }, 100)!;
  spoil(u);
  let nodes = 0,
    metres = 0;
  for (let n = 0; n < 2000; n++) {
    const i = ((n * 7919) % f.w) + 0.3,
      j = ((n * 104729) % f.h) + 0.6;
    const a = Math.fround(i - u[10]!),
      b = Math.fround(j - u[11]!);
    const dx = a * u[12]!,
      dy = b * (u[13]! + b * u[14]!);
    const [la, lo] = forestPlaceOf(f.i0 + i, f.j0 + j, f.columns);
    for (let l = TREE_EXACT; l <= 5; l++) {
      const o = 28 + 4 * (l - TREE_EXACT),
        round = TERRAIN_CACHE_ROUNDS[l]!,
        per = round / (2 * Math.PI),
        w = window(l, lat, lon);
      let x = rad(lo) * per - w.i;
      x -= Math.round((x - half) / round) * round;
      nodes = Math.max(nodes, Math.abs(u[o]! + dx * u[o + 2]! - x), Math.abs(u[o + 1]! + dy * u[o + 2]! - (rad(la) * per - w.j)));
    }
    const z = u[16]! + a * u[17]! + b * u[18]! + a * b * u[19]! + a * a * u[20]! + b * b * u[21]!;
    metres = Math.max(metres, Math.abs(z + FOREST_SINK - localPoint(frame, la, lo, sea(rad(la), rad(lo)))[2]));
  }
  return { nodes, metres };
}

test("a tree's place on every grid and the sea's height there are the geodesy's, wherever the forest is", () => {
  for (const [name, lat, lon] of PLACES) {
    const w = worst(lat, lon);
    // (a hundredth of a 9.5 m step; a tree's own word is in centimetres, its trunk sunk a metre)
    expect(w.nodes, name).toBeLessThan(0.03);
    expect(w.metres, name).toBeLessThan(0.1);
  }
});
test("… and the check sees a flat Earth, a latitude taken straight", () => {
  const [, lat, lon] = PLACES[1]!;
  expect(worst(lat, lon, (u) => u.fill(0, 20, 22)).metres).toBeGreaterThan(2);
  expect(worst(lat, lon, (u) => (u[14] = 0)).nodes).toBeGreaterThan(0.3);
});
test("a height over the sea, on a place's vertical, is the frame's height but for the tilt: centimetres over the trees' reach", () => {
  const [, lat, lon] = PLACES[0]!;
  const { frame, f } = make(lat, lon);
  const [la, lo] = forestPlaceOf(f.i0, f.j0, f.columns);
  const up = localPoint(frame, la, lo, 2500)[2] - localPoint(frame, la, lo, 0)[2];
  expect(Math.abs(up - 2500)).toBeLessThan(0.01 * 2500 * 0.1);
});

test("a grid not ready: nothing written; the finest read is never finer than the trees' own", () => {
  const [, lat, lon] = PLACES[1]!;
  const { frame, f } = make(lat, lon);
  const all = grids(lat, lon);
  const words = (g: DrawnGrid[]) => {
    const u = treeUniform(f, frame, { grids: g, sea, zoomShare: 0 }, 0);
    return u && new Uint32Array(u.buffer)[9];
  };
  expect(words(all)).toBe(TREE_EXACT);
  expect(words(all.filter((g) => g.level >= 3))).toBe(3);
  expect(words(all.filter((g) => g.level !== 4))).toBeNull();
});

test("the cells under the 9.5 m grid: every one of them, and not the whole forest", () => {
  for (const [name, lat, lon] of PLACES) {
    const { frame, f } = make(lat, lon);
    const u = treeUniform(f, frame, { grids: grids(lat, lon), sea, zoomShare: 0 }, 0)!;
    const [i0, j0, i1, j1] = cellsUnder(u, f, TREE_EXACT);
    const per = TERRAIN_CACHE_ROUNDS[TREE_EXACT]! / (2 * Math.PI),
      w = window(TREE_EXACT, lat, lon);
    let inside = 0;
    for (let j = 0; j < f.h; j += 3)
      for (let i = 0; i < f.w; i += 3) {
        const [la, lo] = forestPlaceOf(f.i0 + i + 0.5, f.j0 + j + 0.5, f.columns);
        let x = rad(lo) * per - w.i;
        x -= Math.round((x - half) / TERRAIN_CACHE_ROUNDS[TREE_EXACT]!) * TERRAIN_CACHE_ROUNDS[TREE_EXACT]!;
        const y = rad(la) * per - w.j;
        if (Math.min(x, y) < 0 || Math.max(x, y) > TERRAIN_CACHE_N - 1) continue;
        inside++;
        if (i < i0 || i >= i1 || j < j0 || j >= j1) throw new Error(`${name}: cell ${i}, ${j} left out of ${[i0, j0, i1, j1]}`);
      }
    expect(inside, name).toBeGreaterThan(1000);
    expect((i1 - i0) * (j1 - j0), name).toBeLessThan(0.45 * f.w * f.h);
  }
});

// ---- the passes: a device that keeps what it is asked
interface Written {
  buffer: unknown;
  offset: number;
  words: Uint32Array;
}
const written: Written[] = [];
const dispatched: [number, number][] = [];
const device = {
  createBuffer: (d: object) => ({ ...d, destroy() {} }),
  createShaderModule: () => ({}),
  createPipelineLayout: () => ({}),
  createBindGroupLayout: () => ({}),
  createBindGroup: () => ({}),
  createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
  queue: {
    writeBuffer(buffer: unknown, offset: number, data: Uint32Array | Float32Array | number[], from = 0, n?: number) {
      const a = data instanceof Uint32Array ? data : new Uint32Array(Float32Array.from(data).buffer);
      written.push({ buffer, offset, words: a.slice(from, n === undefined ? undefined : from + n) });
    },
  },
} as unknown as GPUDevice;
const pass = { setPipeline() {}, setBindGroup() {}, dispatchWorkgroups: (x: number, y = 1) => void dispatched.push([x, y]), end() {} };
const encoder = { beginComputePass: () => pass } as unknown as GPUCommandEncoder;
beforeAll(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 };
  g.GPUShaderStage ??= { COMPUTE: 4 };
});
/** a forest of its own, its feet to follow, a ground */
async function world() {
  const [, lat, lon] = PLACES[0]!;
  const { frame, f } = make(lat, lon);
  const cells = new Uint32Array(f.w * f.h);
  for (let k = 0; k < cells.length; k += 3) cells[k] = packCell(1000 + (k % 977), ForestKind.conifer, 18);
  const scene: TreeScene = { buffer: { size: forestVec4s(f) * 16 } as GPUBuffer, at: 50, forest: { frame: f, cells }, frame };
  const baked = [1, 1, 1, 1, 1, 1, 1],
    fading = [false, false, false, false, false, false, false];
  const ground = (north = 0): TreeGround => ({
    grids: grids(lat + north, lon),
    baked: [...baked],
    fading: [...fading],
    zoom: null,
    sea: () => 0,
  });
  const feet = new TreeFeet(device);
  await Bun.sleep(0);
  written.length = dispatched.length = 0;
  /** one frame: the rows its pass read, the bytes of words the page wrote */
  const frameOf = (g: TreeGround | null, whole = false) => {
    written.length = dispatched.length = 0;
    feet.encode(encoder, () => ({}), {} as GPUBuffer, scene, g, whole);
    const uniform = written.find((w) => w.words.length < 100 && w.buffer !== scene.buffer);
    const slice = dispatched.length ? Array.from(uniform!.words.subarray(uniform!.words.length - 4)) : null;
    return { slice, put: written.filter((w) => w.buffer === scene.buffer) };
  };
  return { feet, scene, f, cells, baked, fading, ground, frameOf };
}

test("the first time whole, then nothing while the ground stands still; a grid baked again: the forest once over, by slices", async () => {
  const w = await world();
  const total = Math.ceil((w.f.w * w.f.h) / 4),
    [bw, bh] = forestBlocks(w.f);
  const first = w.frameOf(w.ground());
  expect(first.slice).toEqual([0, total, 0, Math.ceil((bw * bh) / 2)]);
  for (let i = 0; i < 20; i++) expect(w.frameOf(w.ground()).slice).toBeNull();
  w.baked[4]!++;
  const seen = new Uint8Array(total),
    blocks = new Uint8Array(Math.ceil((bw * bh) / 2));
  let frames = 0;
  for (let i = 0; i < 40; i++) {
    const s = w.frameOf(w.ground()).slice;
    if (!s) continue;
    frames++;
    expect(4 * (s[1]! - s[0]!)).toBeLessThanOrEqual(SLICE_CELLS + FOREST_BLOCK * w.f.w);
    seen.fill(1, s[0], s[1]);
    blocks.fill(1, s[2], s[3]);
  }
  expect(seen.every((v) => v === 1)).toBe(true);
  expect(blocks.every((v) => v === 1)).toBe(true);
  expect(frames).toBe(Math.ceil(w.f.h / sliceRows(w.f)));
  expect(w.feet.counts.whole).toBe(1);
});
test("the ground changed while a round is under way: the whole forest again after it", async () => {
  const w = await world();
  w.frameOf(w.ground());
  w.baked[3]!++;
  w.frameOf(w.ground());
  w.frameOf(w.ground());
  w.baked[3]!++;
  const total = Math.ceil((w.f.w * w.f.h) / 4),
    seen = new Uint8Array(total);
  for (let i = 0; i < 40; i++) {
    const s = w.frameOf(w.ground()).slice;
    if (s) seen.fill(1, s[0], s[1]);
  }
  expect(seen.every((v) => v === 1)).toBe(true);
  expect(w.frameOf(w.ground()).slice).toBeNull();
});
test("a bake fading in: followed each frame to its end; a film's frame: the whole forest in it", async () => {
  const w = await world();
  w.frameOf(w.ground());
  w.fading[3] = true;
  for (let i = 0; i < 30; i++) expect(w.frameOf(w.ground()).slice).not.toBeNull();
  w.fading[3] = false;
  const total = Math.ceil((w.f.w * w.f.h) / 4);
  expect(w.frameOf(w.ground(), true).slice!.slice(0, 2)).toEqual([0, total]);
  expect(w.frameOf(w.ground(), true).slice).toBeNull();
});
test("the 9.5 m grid moves: the survey's own words back under it, and only there; not again while it stays", async () => {
  const w = await world();
  w.frameOf(w.ground());
  const north = 800 / 111_195;
  const { put } = w.frameOf(w.ground(north));
  const u = treeUniform(w.f, w.scene.frame, { grids: w.ground(north).grids, sea: () => 0, zoomShare: 0 }, 50)!;
  const [i0, j0, i1, j1] = cellsUnder(u, w.f, TREE_EXACT);
  const at = (50 + FOREST_HEADER) * 16,
    back = new Uint8Array(w.cells.length);
  for (const p of put) {
    const k = (p.offset - at) / 4;
    expect(p.words).toEqual(w.cells.slice(k, k + p.words.length));
    back.fill(1, k, k + p.words.length);
  }
  let missing = 0;
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (!back[j * w.f.w + i]) missing++;
  expect(missing).toBe(0);
  expect(back.reduce((n, v) => n + v, 0)).toBeLessThan(0.6 * w.cells.length);
  for (let i = 0; i < 12; i++) expect(w.frameOf(w.ground(north)).put.length).toBe(0);
});
test("the lever off, or the ground traced: every word the survey's again, once; the blocks' bounds too", async () => {
  const w = await world();
  w.frameOf(w.ground());
  const { put, slice } = w.frameOf(null);
  expect(slice).toBeNull();
  expect(put[0]!.offset).toBe((50 + FOREST_HEADER) * 16);
  expect(put[0]!.words).toEqual(w.cells);
  expect(put[1]!.offset).toBe((50 + FOREST_HEADER + Math.ceil((w.f.w * w.f.h) / 4)) * 16);
  expect(w.frameOf(null).put.length).toBe(0);
  // (a word is all it takes to see: the check is not blind)
  w.cells[3]! ^= 1;
  expect(put[0]!.words).not.toEqual(w.cells);
});
test("the kernel keeps a tree's kind and height, and leaves the survey's foot within the 9.5 m grid", () => {
  expect(TREE_FEET_WGSL).toContain("(word & 0xffc00000u)");
  expect(TREE_FEET_WGSL).toMatch(/if \(l == 2u && edge\(p\) >= 17\.0\) \{ continue; \}/);
});

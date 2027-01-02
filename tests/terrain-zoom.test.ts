// The ground's zoom grid (src/system/terrain-zoom.ts): nothing of it without a zoom, the ground touched never its, its joins exact.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import type { Vec3 } from "../src/math/vec3";
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { TERRAIN_CACHE_N, TERRAIN_CACHE_ROUNDS, type TerrainWindow } from "../src/system/terrain-cache-layout";
import { ringCut, terrainRasterShader } from "../src/system/terrain-raster";
import { terrainRasterMesh } from "../src/system/terrain-raster-mesh";
import { RASTER_GROUND_LAST, rasterGroundCode } from "../src/system/terrain-raster-hint";
import {
  TerrainZoom,
  windowHas,
  ZOOM_CODE,
  ZOOM_FADE_MS,
  ZOOM_HOLD,
  ZOOM_LEVEL,
  ZOOM_OFF_DEG,
  ZOOM_ON_DEG,
  ZOOM_OVER,
  ZOOM_RIM,
  ZoomPlace,
  zoomField,
  zoomHole,
  zoomRasterShader,
  zoomUniform,
} from "../src/system/terrain-zoom";

import { fadedIn } from "../src/frameclock";
import { gridFor, type SeenGround, seenAt } from "../src/system/terrain-zoom-sight";

const D = Math.PI / 180;
const LAST = TERRAIN_CACHE_N - 1;
const round = (level: number) => TERRAIN_CACHE_ROUNDS[level]!;
const centred = (level: number, lon: number, lat: number): TerrainWindow => ({
  i: Math.floor((lon * round(level)) / (2 * Math.PI)) - LAST / 2,
  j: Math.floor((lat * round(level)) / (2 * Math.PI)) - LAST / 2,
});
(globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage ??= { COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128 };
/** the GPU as far as it can be counted: what is made, compiled, written */
function device() {
  const made: string[] = [];
  const thing = (what: string) => (d?: { label?: string; size?: number }) => {
    made.push(`${what}:${d?.label ?? ""}`);
    return { size: d?.size ?? 0, destroy: () => made.push(`freed:${what}`), getBindGroupLayout: () => ({}) };
  };
  const d = {
    createBuffer: thing("buffer"),
    createShaderModule: thing("module"),
    createBindGroup: thing("group"),
    createRenderPipelineAsync: async (x: { label?: string }) => thing("pipeline")(x),
    queue: { writeBuffer: () => {} },
  };
  return { made, device: d as unknown as GPUDevice };
}
const cache = { bakeApart: () => true } as unknown as import("../src/system/terrain-cache").TerrainCache;
// (Zermatt's side of the Matterhorn: eye and summit some 9 km apart)
const AIM = { lon: 7.6585 * D, lat: 45.9764 * D, far: 9000 };
const over = [centred(4, 7.75 * D, 46.02 * D), centred(5, 7.75 * D, 46.02 * D)];

test("without a zoom, nothing of it exists: no buffer, no pipeline, no module, no pass", () => {
  const { made, device: d } = device();
  let asked = 0;
  const z = new TerrainZoom(d, () => (asked++, ""), []);
  for (let k = 0; k < 200; k++)
    expect(
      z.update(
        {} as GPUCommandEncoder,
        16 * k,
        null,
        over,
        cache,
        null,
        [],
        "",
        () => 0,
        () => ({}),
      ),
    ).toBe(false);
  expect(made).toEqual([]);
  expect([asked, z.bytes, z.bakes, z.frames]).toEqual([0, 0, 0, 0]);
  // (every field the game flies with is no zoom; and the witness: a narrow one is)
  let was = false;
  for (const fov of [110, 71.5, 60, 45, 40, 30, 21]) expect((was = zoomField(was, fov))).toBe(false);
  expect(zoomField(false, 9)).toBe(true);
});

test("a zoom makes it once, leaves it a minute, then gives it all back", async () => {
  const { made, device: d } = device();
  const z = new TerrainZoom(d, () => "", []);
  const step = (now: number, aim: typeof AIM | null) =>
    z.update(
      {} as GPUCommandEncoder,
      now,
      aim,
      over,
      cache,
      null,
      [],
      "",
      () => 0,
      () => ({}),
    );
  expect(step(0, AIM)).toBe(false);
  await Bun.sleep(1);
  expect(z.ready).toBe(true);
  let t = 16;
  for (; t < 3000; t += 16) expect(step(t, AIM)).toBe(true);
  expect(z.bakes).toBe(1);
  const buffers = made.filter((m) => m.startsWith("buffer")).length;
  expect(z.bytes).toBeGreaterThan(1e6);
  expect(z.bytes).toBeLessThan(4e6);
  // (the zoom left: it slides back onto the coarser ground, then is no more)
  const end = t + ZOOM_FADE_MS + 100;
  let drawn = 0;
  for (; t < end; t += 16) drawn += step(t, null) ? 1 : 0;
  expect(drawn).toBeGreaterThan(40);
  expect(step(t, null)).toBe(false);
  expect(z.bytes).toBeGreaterThan(0);
  step(t + 61_000, null);
  expect(z.bytes).toBe(0);
  expect(made.filter((m) => m === "freed:buffer").length).toBe(buffers);
});

test("the field's two thresholds: no blink between them", () => {
  let was = false,
    changes = 0;
  // (a field trembling across the first, then across the second)
  for (let k = 0; k < 200; k++) {
    const fov = (k < 100 ? ZOOM_ON_DEG : ZOOM_OFF_DEG) + (k % 2 ? 0.4 : -0.4);
    const now = zoomField(was, fov);
    if (now !== was) changes++;
    was = now;
  }
  expect(changes).toBe(2);
});

test("the height shown never jumps: in, moved, its data changed, out", () => {
  // The height drawn at a place, as the shader has it: before, now and the coarser ground, each told apart by its own number.
  const p = new ZoomPlace();
  const heights = [0, 0];
  let data = 100;
  const coarse = 40;
  const at = { lon: AIM.lon, lat: AIM.lat };
  const per = round(ZOOM_LEVEL) / (2 * Math.PI);
  const shown = () => {
    if (!p.window) return coarse;
    const rim = (w: TerrainWindow) => {
      const e = Math.min(at.lon * per - w.i, at.lat * per - w.j, LAST - (at.lon * per - w.i), LAST - (at.lat * per - w.j));
      return e < 0 ? 1 : Math.min(Math.max((ZOOM_RIM[1] - e) / (ZOOM_RIM[1] - ZOOM_RIM[0]), 0), 1);
    };
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const now = mix(heights[p.slot]!, coarse, rim(p.window));
    const was = p.old ? mix(heights[p.slot ? 0 : 1]!, coarse, rim(p.old)) : coarse;
    return mix(mix(now, was, p.share), coarse, p.gone);
  };
  let was = shown(),
    worst = 0,
    aim: { lon: number; lat: number } | null = null,
    bakes = 0;
  for (let t = 0; t < 30_000; t += 16) {
    // (looked at from 1 s; the view panning 60 nodes past it from 5 s; its data other at 12 s; the zoom left at 20 s)
    if (t >= 1000) aim = { ...at };
    if (t >= 5000) aim = { lon: at.lon + Math.min((t - 5000) / 50, 60) / per, lat: at.lat };
    const dirty = t >= 12_000 && data === 100;
    if (t >= 20_000) aim = null;
    if (p.step(t, aim, dirty)) {
      if (dirty && p.share === 1 && p.old && p.old.i === p.window!.i) data = 180;
      heights[p.slot] = data;
      bakes++;
    }
    worst = Math.max(worst, Math.abs(shown() - was));
    was = shown();
  }
  expect(bakes).toBeGreaterThan(2);
  expect(data).toBe(180);
  expect(p.window).toBeNull();
  // (140 m over 800 ms at 60 images a second: under 3 m an image; a jump would be 60)
  expect(worst).toBeLessThan(3.5);
});

test("a fast turn: the grid is elsewhere at once, from the coarser ground", () => {
  const p = new ZoomPlace();
  p.step(0, AIM, false);
  p.step(300, AIM, false);
  expect(p.share).toBeGreaterThan(0.5);
  expect(p.step(316, { lon: AIM.lon + 2 * D, lat: AIM.lat }, false)).toBe(true);
  expect([p.share, p.old]).toEqual([1, null]);
  // (and a small one waits for the fade under way)
  const q = new ZoomPlace();
  q.step(0, AIM, false);
  const near = { lon: AIM.lon + ((ZOOM_HOLD + 8) * 2 * Math.PI) / round(ZOOM_LEVEL), lat: AIM.lat };
  expect(q.step(300, near, false)).toBe(false);
  expect(q.step(ZOOM_FADE_MS + 10, near, false)).toBe(true);
  expect(q.old).not.toBeNull();
});

test("the clock steps back — a film begins, seconds behind the page's —: the fade goes on from where it was, never past its two ends", () => {
  // (2 Jan 2027: a film begun under a zoom had it at 7.9, the heights thrown that far past the two they should lie between)
  for (const back of [500, 5600, 600_000]) {
    const p = new ZoomPlace();
    p.step(600_000, AIM, false);
    p.step(600_200, AIM, false);
    const was = p.share;
    p.step(600_200 - back, AIM, false);
    expect(p.share).toBeCloseTo(was, 9);
    // (a film's steps, 24 a second: over within its own 0.8 s)
    let worst = 0;
    for (let k = 1; k <= 20; k++) {
      p.step(600_200 - back + (k * 1000) / 24, AIM, false);
      worst = Math.max(worst, p.share);
    }
    expect(worst).toBeLessThanOrEqual(was);
    expect(p.share).toBe(0);
  }
  // (settled, it stays so; going, it goes on going)
  const q = new ZoomPlace();
  q.step(10_000, AIM, false);
  q.step(20_000, AIM, false);
  q.step(3000, AIM, false);
  expect([q.share, q.gone]).toEqual([0, 0]);
  q.step(3400, null, false);
  q.step(100, null, false);
  expect(q.gone).toBeCloseTo(0.5, 9);
});
test("a fade-in kept by its share — the Moon's long shadows —: a clock that steps back leaves it where it was", () => {
  let share = 0,
    at = 9000;
  for (const now of [9300, 9600, 4000, 4300, 4300, 4600, 9000]) {
    const was = share;
    share = fadedIn(share, at, now, 1500);
    at = now;
    expect(share).toBeGreaterThanOrEqual(was);
    expect(share).toBeLessThanOrEqual(1);
  }
  expect(share).toBe(1);
  // (the witness: counted from its start, it went under nought — the shadows lit)
  expect(Math.min(1, (4000 - 9000) / 1500)).toBeLessThan(-3);
});
test("a film's first image: the ground settled in it, not half-way from the coarse one", () => {
  const p = new ZoomPlace();
  expect(p.step(0, AIM, false, true)).toBe(true);
  expect([p.share, p.gone]).toEqual([0, 0]);
  const q = new ZoomPlace();
  q.step(0, AIM, false);
  q.step(100, AIM, false, true);
  expect([q.share, q.gone, q.old]).toEqual([0, 0, null]);
  // (a zoom that ends there: gone at once)
  q.step(100, null, false, true);
  expect(q.window).toBeNull();
});

test("its nodes on the coarser grids are theirs, and the ring is cut only under its settled part", () => {
  const p = new ZoomPlace();
  p.step(0, AIM, false);
  const f = zoomUniform(p, over, (l) => l);
  for (const [k, level] of ZOOM_OVER.entries()) {
    const o = over[k]!,
      w = p.window!;
    const ratio = round(ZOOM_LEVEL) / round(level);
    expect([f[4 * k + 2]!, f[4 * k + 3]!]).toEqual([level, ratio]);
    // (the same place by the two lattices)
    for (const n of [0, 77, LAST]) {
      const there = (n + f[4 * k]!) / ratio;
      expect(((w.i + n) * 2 * Math.PI) / round(ZOOM_LEVEL)).toBeCloseTo(((o.i + there) * 2 * Math.PI) / round(level), 12);
    }
    // (a ring's triangle left out lies wholly within the grid; one that reaches its first nodes is kept, where the grid is the ring's ground)
    const { hole, ratio: r } = zoomHole(w, o, level);
    const mesh = terrainRasterMesh(o, level, new Float32Array(4));
    const far: [number, number] = [1e6, 1e6];
    const whole = ringCut(mesh, far, 4);
    const all = whole.kept.slice(0, whole.n);
    const cut = ringCut(mesh, far, 4, { hole, ratio: r });
    const kept = new Set<string>();
    for (let i = 0; i < cut.n; i += 3) kept.add(`${cut.kept[i]},${cut.kept[i + 1]},${cut.kept[i + 2]}`);
    let out = 0;
    for (let i = 0; i < all.length; i += 3) {
      if (kept.has(`${all[i]},${all[i + 1]},${all[i + 2]}`)) {
        // (kept: a corner of it at least is on the rim's whole part, or outside)
        const inside = [0, 1, 2].every((c) =>
          [0, 1].every((a) => {
            const x = mesh.vertices[3 * all[i + c]! + a]! * r + hole[a]!;
            return x > ZOOM_RIM[0] && x < LAST - ZOOM_RIM[0];
          }),
        );
        expect(inside).toBe(false);
        continue;
      }
      out++;
      for (let c = 0; c < 3; c++)
        for (let a = 0; a < 2; a++) {
          const x = mesh.vertices[3 * all[i + c]! + a]! * r + hole[a]!;
          expect(x > 0 && x < LAST).toBe(true);
        }
    }
    expect(out).toBeGreaterThan(level === 4 ? 4000 : 200);
  }
});

test("its mark is a ground's, of the patch's tolerance, and no other ground's", () => {
  expect(ZOOM_CODE).toBeLessThanOrEqual(RASTER_GROUND_LAST);
  // (the patch at any level it is drawn at with the grid, its rings, the far ground past them: terrainRings)
  for (let level = 0; level <= ZOOM_LEVEL; level++) {
    for (let lv = level; lv <= 7; lv++) expect(rasterGroundCode(lv - level, Math.max(0, lv - 4))).not.toBe(ZOOM_CODE);
  }
});

test("its module is the ground's with the heights read elsewhere; the ground's own is not touched", () => {
  const ground = terrainRasterShader(traceWGSL);
  expect(ground).not.toContain("zoom");
  const zoom = zoomRasterShader(ground);
  expect(zoom.match(/fn levelHeight\(/g)?.length).toBe(1);
  expect(zoom).toContain("@binding(10) var<storage, read> zoomBefore");
  expect(zoom.replace(/\n\/\/ \(near, far[\s\S]*?fn levelHeight[\s\S]*?\n}/, "").length).toBeLessThan(ground.length);
});

/** the coarse ground of a view, as places round some centres [nodes of the grid's lattice], `n` of them each */
const ground = (...at: [number, number, number][]): SeenGround[] => {
  const per = round(ZOOM_LEVEL) / (2 * Math.PI);
  return at.flatMap(([x, y, n]) =>
    Array.from({ length: n }, (_, k) => ({
      lon: AIM.lon + (x + 20 * Math.cos(2.4 * k)) / per,
      lat: AIM.lat + (y + 20 * Math.sin(2.4 * k)) / per,
      far: 9000 + x,
    })),
  );
};
const HALF = LAST / 2 - ZOOM_RIM[1];
const grid = (seen: SeenGround[], now: TerrainWindow | null = null) => gridFor(seen, 216, now, ZOOM_LEVEL, HALF);

test("the grid goes where the coarse ground fills the most of the image, wherever that is", () => {
  const nodes = (q: SeenGround) => ((q.lon - AIM.lon) * round(ZOOM_LEVEL)) / (2 * Math.PI);
  // (a sliver of a summit behind a wide ridge: the ridge; the ridge alone fine already, the sliver)
  expect(Math.abs(nodes(grid(ground([0, 0, 60], [600, 0, 15]))!))).toBeLessThan(25);
  expect(nodes(grid(ground([600, 0, 15]))!)).toBeGreaterThan(575);
  // (two slopes that one grid holds: both in it)
  const both = nodes(grid(ground([0, 0, 30], [110, 0, 20]))!);
  expect(both).toBeGreaterThan(30);
  expect(both).toBeLessThan(80);
  // (next to nothing, or only sky: none)
  expect(grid(ground([0, 0, 3]))).toBeNull();
  expect(grid([])).toBeNull();
});

test("the grid stays while it does nearly as well: a view that trembles does not move it, nor blink it", () => {
  const p = new ZoomPlace();
  const first = grid(ground([0, 0, 40]))!;
  p.step(0, first, false);
  const at = { ...p.window! };
  for (let k = 1; k < 60; k++) {
    // (its ground a little more, a little less, another slope nearly as large coming and going)
    const q = grid(ground([0, 0, 40 - (k % 5)], [500, 0, k % 2 ? 44 : 0]), p.window);
    expect(q).not.toBeNull();
    expect(p.step(1000 * k, q, false)).toBe(false);
  }
  expect(p.window).toEqual(at);
  // (kept down to its lower threshold, under the one that would have brought it; then gone)
  expect(grid(ground([0, 0, 2]), p.window)).not.toBeNull();
  expect(grid(ground([0, 0, 2]))).toBeNull();
  expect(grid(ground([0, 0, 1]), p.window)).toBeNull();
  // (the view turned to a slope twice as large: it goes there)
  expect(p.step(61_000, grid(ground([0, 0, 10], [500, 0, 40]), p.window), false)).toBe(true);
});

test("a place read off the image is the ground's own", () => {
  // (from 2 000 m over 46° N, looking north: a place 9 km on along the view's axis, then in a corner)
  const [la, lo] = [46 * D, 7 * D];
  const eye = geodeticToCart(WGS84_A, WGS84_F, la, lo, 2000) as Vec3;
  const up: Vec3 = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const fwd: Vec3 = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const right: Vec3 = [-Math.sin(lo), Math.cos(lo), 0];
  const view = { eye, right, up, fwd, tanX: 0.14, tanY: 0.08 };
  const mid = seenAt(view, 0, 0, 9000);
  expect((mid.lat - la) * 6_367_500).toBeCloseTo(9000, -2);
  expect(mid.lon).toBeCloseTo(lo, 9);
  const side = seenAt(view, 1, 0, 9000);
  expect(Math.abs((side.lon - lo) * 6_390_000 * Math.cos(la) - (9000 * 0.14) / Math.hypot(1, 0.14))).toBeLessThan(15);
});

test("a window holds a place by its rim", () => {
  const w = centred(ZOOM_LEVEL, AIM.lon, AIM.lat);
  expect(windowHas(w, ZOOM_LEVEL, AIM.lon, AIM.lat, 100)).toBe(true);
  expect(windowHas(w, ZOOM_LEVEL, AIM.lon + 2 * Math.PI, AIM.lat, 100)).toBe(true);
  expect(windowHas(w, ZOOM_LEVEL, AIM.lon + D, AIM.lat, 0)).toBe(false);
});

test("the ground touched never reads it: only the ground's drawing knows the grid", () => {
  const readers: string[] = [];
  for (const f of readdirSync("src", { recursive: true }) as string[]) {
    if (!/\.(ts|tsx|wgsl)$/.test(f) || /system\/terrain-zoom(-sight)?\.ts$/.test(f)) continue;
    if (/terrain-zoom|terrainZoom|zoomRasterShader/.test(readFileSync(`src/${f}`, "utf8"))) readers.push(f);
  }
  expect(readers.sort()).toEqual(["renderer.ts", "system/terrain-cache.ts", "system/terrain-raster.ts"]);
  // (and none of its heights comes back to the processor: no buffer of it can be copied from or mapped)
  // (terrain-zoom-sight.ts reads the image's distances, to place the grid: no height of it)
  const own = readFileSync("src/system/terrain-zoom.ts", "utf8");
  expect(own).not.toMatch(/COPY_SRC|MAP_READ|mapAsync/);
});

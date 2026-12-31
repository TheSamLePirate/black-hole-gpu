import { afterAll, expect, test } from "bun:test";
import { withGpuStubs } from "./lib/gpu-stubs";
import { published } from "./lib/published-tiles";
import { EarthTiles, isFine, markFine, TILE, Z0 } from "../src/system/earth-tiles";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { SEAM, seamed, seamSides, sideBit } from "../src/system/tile-seams";

// The survey's tiles joined to those still in the global data (src/system/tile-seams.ts): the Mer de Glace, 20.6 m lower in the IGN's
// survey than in the global data, stood in square pits walled at right angles while its tiles came (kerr-mini, 29 Dec 2026).

(globalThis as { GPUTextureUsage?: unknown }).GPUTextureUsage ??= { TEXTURE_BINDING: 4, COPY_DST: 2 };
const realFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
const device = () =>
  ({
    createTexture: (d: { size: number[] }) => ({ size: d.size, destroy() {} }),
    queue: { writeTexture() {}, onSubmittedWorkDone: () => Promise.resolve() },
  }) as unknown as GPUDevice;

const N = TILE;
const tile = (fine: boolean, f: (i: number, j: number) => number) => {
  const h = Float32Array.from({ length: N * N }, (_, k) => f(k % N, Math.floor(k / N)));
  markFine(h, fine);
  return h;
};
/** the largest step between two tiles along their common side [m] */
const across = (a: Float32Array, b: Float32Array) =>
  Math.max(...Array.from({ length: N }, (_, j) => Math.abs(a[j * N + N - 1]! - b[j * N]!)));

test("two sources that disagree by 20 m: joined at their side, its own heights past the join, its marks and overground kept", () => {
  const global = tile(false, (i, j) => 1900 + 0.05 * i + 0.1 * j);
  const survey = tile(true, (i, j) => 1880 + 0.05 * i + 0.1 * j + Math.sin(i) * 0.3);
  const both = new Float32Array(2 * N * N);
  both.set(survey);
  both.fill(7, N * N);
  const east = seamed(both, (dx, dy) => (dx === -1 && dy === 0 ? global : null), 1);
  // (the witness: as they come, a wall)
  expect(across(global, survey)).toBeGreaterThan(15);
  expect(across(global, east)).toBeLessThan(1);
  for (let j = 0; j < N; j += 17) for (let i = SEAM + 1; i < N; i += 13) expect(east[j * N + i]).toBe(survey[j * N + i]!);
  expect(isFine(east[0]!)).toBe(true);
  expect(east[N * N + 5]).toBe(7);
  // (nowhere a step of its own either: 20 m over the join, no more than its slope)
  let most = 0;
  for (let i = 1; i < N; i++) most = Math.max(most, Math.abs(east[i]! - east[i - 1]!));
  expect(most).toBeLessThan(1.5);
});

test("left as they are — the same array —: the same source, two that agree, the global data itself, no neighbour", () => {
  const s = tile(true, () => 100);
  expect(seamed(s, () => tile(true, () => 140), 1)).toBe(s);
  expect(seamed(s, () => tile(false, () => 101), 1)).toBe(s);
  expect(seamed(s, () => null, 1)).toBe(s);
  // (a far level's texel, 53 m: 40 m is under a pixel there; which neighbours, by the edges alone)
  const low = (dx: number, dy: number) => (dx === 1 && dy === 0 ? tile(false, () => 140) : null);
  expect(seamed(s, low, 53)).toBe(s);
  expect(seamSides(s, low, 53)).toBe(0);
  expect(seamSides(s, low, 1)).toBe(sideBit(1, 0));
  const g = tile(false, () => 100);
  expect(seamed(g, () => tile(true, () => 140), 1)).toBe(g);
});

test("a window's surveys come in any order: no wall between two tiles at any moment, their own heights once all are in", () => {
  const t = published(new EarthTiles(withGpuStubs(device()), true));
  t.update(geodeticToCart(1, WGS84_F, (45.905 * Math.PI) / 180, (6.942 * Math.PI) / 180, 2000 / WGS84_A), 1e-3);
  const z = 14;
  const L = (t as unknown as { levels: { pubKey: (string | null)[]; pubData: (Float32Array | null)[] }[] }).levels[z - Z0]!;
  const w = t.wanted().filter((q) => q[0] === z);
  expect(w.length).toBeGreaterThan(8);
  for (const [, x, y] of w)
    t.put(
      z,
      x,
      y,
      tile(false, () => 1900),
    );
  const drawn = (x: number, y: number) => {
    const s = L.pubKey.indexOf(`${z}/${x}/${y}`);
    return s < 0 ? null : L.pubData[s]!;
  };
  /** the worst step across a side of the window now [m] */
  const wall = () => {
    let most = 0;
    for (const [, x, y] of w) {
      const a = drawn(x, y)!;
      const e = drawn(x + 1, y),
        d = drawn(x, y + 1);
      for (let k = 0; k < N; k += 5) {
        if (e) most = Math.max(most, Math.abs(a[k * N + N - 1]! - e[k * N]!));
        if (d) most = Math.max(most, Math.abs(a[(N - 1) * N + k]! - d[k]!));
      }
    }
    return most;
  };
  // (a fixed shuffle)
  const order = w.map((q, i) => ({ q, r: (i * 7919 + 13) % 101 })).sort((a, b) => a.r - b.r);
  const survey = new Map(w.map((q) => [`${q[1]}/${q[2]}`, tile(true, () => 1860)]));
  let worst = 0;
  for (const { q } of order) {
    t.put(z, q[1], q[2], survey.get(`${q[1]}/${q[2]}`)!);
    t.publish(Number.POSITIVE_INFINITY);
    worst = Math.max(worst, wall());
  }
  console.log(`  ${w.length} tiles, 40 m apart: ${worst.toFixed(1)} m at the worst side; ${JSON.stringify(t.seamStats)}`);
  expect(worst).toBeLessThan(5);
  expect(t.seamStats.joined).toBeGreaterThan(0);
  for (const [, x, y] of w) expect(drawn(x, y)).toBe(survey.get(`${x}/${y}`)!);
});

test("the surveys that come together are held for one another and drawn once each: none joined, none drawn again; alone, held 0.4 s at most", () => {
  // (published an image's turn at a time, as in the game — not at each put)
  const t = new EarthTiles(withGpuStubs(device()), true);
  t.update(geodeticToCart(1, WGS84_F, (45.905 * Math.PI) / 180, (6.942 * Math.PI) / 180, 2000 / WGS84_A), 1e-3);
  const z = 14;
  const T = t as unknown as {
    levels: { pubKey: (string | null)[]; pubData: (Float32Array | null)[] }[];
    refining: Map<string, { L: unknown; surface: boolean; step: string }>;
    gen: number;
    holdForGroup(L: unknown, x: number, y: number, key: string, h: Float32Array, col: null, gen: number): boolean;
    putGroups(now: number): void;
  };
  const L = T.levels[z - Z0]!;
  const w = t.wanted().filter((q) => q[0] === z);
  for (const [, x, y] of w)
    t.put(
      z,
      x,
      y,
      tile(false, () => 1900),
    );
  t.publish(Number.POSITIVE_INFINITY);
  const drawn = (x: number, y: number) => L.pubData[L.pubKey.indexOf(`${z}/${x}/${y}`)];
  const survey = tile(true, () => 1860);
  for (const [, x, y] of w) expect(T.holdForGroup(L, x, y, `${z}/${x}/${y}`, survey, null, T.gen)).toBe(true);
  // (another of its level still coming: held; its time over, put)
  T.refining.set("other", { L, surface: false, step: "heights" });
  T.putGroups(performance.now());
  t.publish(Number.POSITIVE_INFINITY);
  expect(isFine(drawn(w[0]![1], w[0]![2])![0]!)).toBe(false);
  expect(t.anyPending).toBe(true);
  T.putGroups(performance.now() + EarthTiles.HOLD_MS);
  T.refining.clear();
  t.publish(Number.POSITIVE_INFINITY);
  for (const [, x, y] of w) expect(drawn(x, y)).toBe(survey);
  expect(t.seamStats).toEqual({ joined: 0, again: 0 });
  // (two sources that agree: never held)
  expect(T.holdForGroup(L, w[0]![1], w[0]![2], `${z}/${w[0]![1]}/${w[0]![2]}`, survey, null, T.gen)).toBe(false);
});

test("a neighbour's heights corrected in place — the sea's depths come in —: the tile joined to what they were is drawn again; its middle alone corrected: nothing", () => {
  const t = published(new EarthTiles(withGpuStubs(device()), true));
  t.update(geodeticToCart(1, WGS84_F, (43.07 * Math.PI) / 180, (6.128 * Math.PI) / 180, 9 / WGS84_A), 1e-3);
  const z = 15;
  const T = t as unknown as {
    levels: { pubKey: (string | null)[]; pubData: (Float32Array | null)[] }[];
    again(L: unknown, x: number, y: number, key: string, h: Float32Array): void;
  };
  const L = T.levels[z - Z0]!;
  const w = t.wanted().filter((q) => q[0] === z),
    has = (x: number, y: number) => w.some((q) => q[1] === x && q[2] === y);
  const [, x, y] = w.find((q) => has(q[1] - 1, q[2]) && has(q[1] + 1, q[2]) && has(q[1], q[2] - 1) && has(q[1], q[2] + 1))!;
  const drawn = () => L.pubData[L.pubKey.indexOf(`${z}/${x}/${y}`)]!;
  // the bay: the bed 2 m down everywhere, but for a hill of 16 m the global data has on the water, in the tile to the west; the survey's beside it
  const bed = () => tile(false, () => -2);
  const hill = tile(false, () => 16);
  for (const q of w) t.put(z, q[1], q[2], q[1] === x - 1 && q[2] === y ? hill : bed());
  t.publish(Number.POSITIVE_INFINITY);
  const survey = tile(true, () => -2);
  t.put(z, x, y, survey);
  t.publish(Number.POSITIVE_INFINITY);
  expect(drawn()[128 * N]!, "joined to the hill").toBeGreaterThan(10);
  // (the hill's middle: no side of it changed)
  hill.fill(-2, 100 * N, 101 * N - 1);
  hill[100 * N] = 16;
  T.again(L, x - 1, y, `${z}/${x - 1}/${y}`, hill);
  const before = t.seamStats.again;
  t.publish(Number.POSITIVE_INFINITY);
  expect(t.seamStats.again, "drawn again for its middle").toBe(before);
  // (earth-tiles.ts toCoast: the same array, brought to its coast)
  hill.set(bed());
  T.again(L, x - 1, y, `${z}/${x - 1}/${y}`, hill);
  t.publish(Number.POSITIVE_INFINITY);
  expect(drawn()[128 * N]!, "the survey, as it is").toBeCloseTo(-2, 3);
  expect(drawn() === survey).toBe(true);
});

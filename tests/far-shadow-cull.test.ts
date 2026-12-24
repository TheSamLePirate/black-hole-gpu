import { expect, test } from "bun:test";
import { cellOf } from "../src/system/building-cells";
import { cellFrameInScene } from "../src/system/building-layer";
import { FarShadowCull } from "../src/system/far-shadow-cull";
import { sceneryFrame } from "../src/system/scenery-data";

// The far buildings drawn into the buildings' shadow map: the blocks the cull leaves out hold no building that touches the map — judged
// against the shader's own placing (scenery-raster.ts farEnv, farCorner, sunClip), every corner of every building, over cities around
// the globe, the Sun from the zenith to the horizon. A wrong cull (a map half as wide) is seen by the same judge.

let seed = 7;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const HALF = 900;

function world(lat: number, lon: number) {
  const frame = sceneryFrame(lat, lon);
  const c = cellOf(lat, lon);
  const cull = new FarShadowCull(600, 100);
  const cells: { f: Float32Array; words: Uint32Array; blocks: number[] }[] = [];
  let b = 0,
    slot = 0;
  for (let j = -4; j <= 4; j++)
    for (let i = -4; i <= 4; i++) {
      const f = cellFrameInScene(c.x + i, c.y + j, frame);
      f[3] = rnd() < 0.1 ? -1 : rnd();
      f[7] = 40 + 900 * rnd();
      f[11] = 0.3 * (rnd() - 0.5);
      f[15] = 0.3 * (rnd() - 0.5);
      const n = Math.floor(rnd() * 700);
      const words = new Uint32Array(n * 12),
        v = new Float32Array(words.buffer);
      for (let k = 0; k < n; k++) {
        v[k * 12] = 1100 * (rnd() - 0.5);
        v[k * 12 + 1] = 1100 * (rnd() - 0.5);
        v[k * 12 + 2] = 40 + 900 * rnd();
        v[k * 12 + 3] = rnd() < 0.05 ? 0 : 3 + 60 * rnd() ** 4;
        v[k * 12 + 4] = v[k * 12 + 3] ? 5 * rnd() : 0;
        words[k * 12 + 5] = Math.floor(30 + 600 * rnd() ** 4) | (Math.floor(20 + 300 * rnd() ** 4) << 16);
        words[k * 12 + 6] = Math.floor(65535 * rnd()) | (rnd() < 0.5 ? 8 << 24 : 0);
      }
      const blocks: number[] = [];
      for (let k = 0; k < n; k += 256) {
        blocks.push(b);
        cull.upload(b++, words, k, Math.min(256, n - k), slot);
      }
      cull.frame(slot++, f);
      cells.push({ f, words, blocks });
    }
  return { cull, cells };
}
function sunView(elev: number, az: number, cam: number[], half = HALF) {
  const L = [Math.cos(elev) * Math.sin(az), Math.cos(elev) * Math.cos(az), Math.sin(elev)];
  const rl = Math.hypot(L[1]!, L[0]!) || 1;
  const r = rl < 1e-6 ? [1, 0, 0] : [L[1]! / rl, -L[0]! / rl, 0];
  const u = [r[1]! * L[2]! - r[2]! * L[1]!, r[2]! * L[0]! - r[0]! * L[2]!, r[0]! * L[1]! - r[1]! * L[0]!];
  return new Float32Array([...r, half, ...u, half, ...L, 3000, ...cam, 2]);
}
/** the pool's places whose building meets the map, as the shader places them (a triangle's box in the Sun's view, over its corners') */
function touching(cells: ReturnType<typeof world>["cells"], sun: Float32Array): number[] {
  const out: number[] = [];
  for (const { f, words, blocks } of cells) {
    if (f[3]! < 0) continue;
    const v = new Float32Array(words.buffer);
    for (let k = 0; k < words.length / 12; k++) {
      const o = k * 12;
      const top = v[o + 3]! + v[o + 4]!;
      if (top <= 0) continue;
      const e = v[o]!,
        n = v[o + 1]!;
      const g = (words[o + 6]! >>> 24) & 8 ? v[o + 2]! : f[7]! + f[11]! * e + f[15]! * n;
      const p = [0, 1, 2].map((a) => f[a]! + f[4 + a]! * e + f[8 + a]! * n + f[12 + a]! * g);
      const h = ((words[o + 6]! & 0xffff) / 65535) * Math.PI;
      const d = [0, 1].map((a) => f[4 + a]! * Math.cos(h) + f[8 + a]! * Math.sin(h));
      const t = Math.atan2(d[1]!, d[0]!);
      const L = (words[o + 5]! & 0xffff) * 0.1,
        W = (words[o + 5]! >>> 16) * 0.1;
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (const a of [-L, L])
        for (const b of [-W, W])
          for (const z of [0, top]) {
            const q = [
              p[0]! + Math.cos(t) * a - Math.sin(t) * b - sun[12]!,
              p[1]! + Math.sin(t) * a + Math.cos(t) * b - sun[13]!,
              p[2]! + z - sun[14]!,
            ];
            const x = (q[0]! * sun[0]! + q[1]! * sun[1]! + q[2]! * sun[2]!) / sun[3]!,
              y = (q[0]! * sun[4]! + q[1]! * sun[5]! + q[2]! * sun[6]!) / sun[7]!;
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
      if (x1 >= -1 && x0 <= 1 && y1 >= -1 && y0 <= 1) out.push(blocks[k >> 8]! * 256 + (k & 255));
    }
  }
  return out;
}
const missed = (runs: [number, number][], places: number[]) => places.filter((k) => !runs.some(([a, n]) => k >= a && k < a + n)).length;

test("no building that touches the map is left out; most of the pool is", () => {
  let seen = 0,
    drawn = 0,
    pool = 0,
    wrong = 0;
  for (const [lat, lon] of [
    [43.66, 7.21],
    [0.1, -78.5],
    [-54.8, -68.3],
    [69.65, 18.95],
    [35.68, 139.76],
  ] as const) {
    const { cull, cells } = world(lat, lon);
    for (const deg of [0.3, 3, 15, 45, 80, 90])
      for (let i = 0; i < 4; i++) {
        const cam = [4000 * (rnd() - 0.5), 4000 * (rnd() - 0.5), 1500 * rnd()];
        const el = (deg * Math.PI) / 180,
          az = 2 * Math.PI * rnd();
        const sun = sunView(el, az, cam);
        const places = touching(cells, sun);
        const runs = cull.runs(sun);
        expect(missed(runs, places)).toBe(0);
        seen += places.length;
        drawn += runs.reduce((s, r) => s + r[1], 0);
        pool += 600 * 256;
        // (the judge's witness: the cull of a map half as wide)
        wrong += missed(cull.runs(sunView(el, az, cam, HALF / 2)), places);
      }
  }
  expect(seen).toBeGreaterThan(10_000);
  expect(wrong).toBeGreaterThan(1000);
  expect(drawn).toBeLessThan(pool / 4);
});

test("a cleared block, a hidden cell: not drawn; neighbours in one run", () => {
  const cull = new FarShadowCull(4, 1);
  const words = new Uint32Array(300 * 12);
  const v = new Float32Array(words.buffer);
  for (let k = 0; k < 300; k++) v[k * 12 + 3] = 10;
  const f = new Float32Array([0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  cull.frame(0, f);
  cull.upload(1, words, 0, 256, 0);
  cull.upload(2, words, 256, 44, 0);
  const sun = sunView(1, 1, [0, 0, 0]);
  expect(cull.runs(sun)).toEqual([[256, 300]]);
  cull.clear(1);
  expect(cull.runs(sun)).toEqual([[512, 44]]);
  f[3] = -1;
  cull.frame(0, f);
  expect(cull.runs(sun)).toEqual([]);
});

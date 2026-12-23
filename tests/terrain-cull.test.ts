import { describe, expect, test } from "bun:test";
import type { Vec3 } from "../src/math/vec3";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import type { LocalPatch } from "../src/system/local-patch";
import { TERRAIN_CACHE_N, TERRAIN_CACHE_ROUNDS, terrainWindow } from "../src/system/terrain-cache-layout";
import { BLOCKS, blocksCasting, blocksSeen, drawSeen } from "../src/system/terrain-cull";
import { ringCut } from "../src/system/terrain-raster";
import { terrainRasterFrame } from "../src/system/terrain-raster-frame";
import { terrainRasterMesh } from "../src/system/terrain-raster-mesh";

// The raster's ground drawn only where the image may see it (terrain-cull.ts). What it must hold: a block left out has no ground at all
// inside the image, whatever its relief — else a hole —, for any place, height, heading, pitch and roll; the triangles are the same ones,
// each once; and a level view leaves most of the turn out — else it is worth nothing.

const RAD = Math.PI / 180;
const NONE = new Float32Array(4);

/** a level's frame from an eye at (lat, lon) [°], h [m], looking at an azimuth and an elevation [°], rolled; its half-angle fov / 2 */
function frameOf(level: number, lat: number, lon: number, h: number, az: number, el: number, roll: number, fov = 50) {
  const eye = geodeticToCart(WGS84_A, WGS84_F, lat * RAD, lon * RAD, h) as Vec3;
  const near = {
    centre: eye.map((x) => -x / WGS84_A) as Vec3,
    axes: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
  } as unknown as LocalPatch;
  const [sl, cl, sp, cp] = [Math.sin(lon * RAD), Math.cos(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD)];
  const [up, east, north] = [
    [cp * cl, cp * sl, sp],
    [-sl, cl, 0],
    [-sp * cl, -sp * sl, cp],
  ] as [Vec3, Vec3, Vec3];
  const sum = (a: number, b: number, c: number) => [0, 1, 2].map((k) => a * east[k]! + b * north[k]! + c * up[k]!) as Vec3;
  const [sa, ca, se, ce] = [Math.sin(az * RAD), Math.cos(az * RAD), Math.sin(el * RAD), Math.cos(el * RAD)];
  const [r0, u0] = [sum(ca, -sa, 0), sum(-sa * se, -ca * se, ce)];
  const [sr, cr] = [Math.sin(roll * RAD), Math.cos(roll * RAD)];
  const camera = {
    fwd: sum(sa * ce, ca * ce, se),
    right: r0.map((v, k) => cr * v + sr * u0[k]!) as Vec3,
    up: u0.map((v, k) => cr * v - sr * r0[k]!) as Vec3,
  };
  const window = terrainWindow(null, lon * RAD, lat * RAD, TERRAIN_CACHE_ROUNDS[level]!)!;
  const image = { width: 1800, height: 1169 };
  return { u: terrainRasterFrame(near, camera as never, window, level, image, image, "depth", fov, 1), window, eye };
}

/** how many of a block's ground points stand in the image: its nodes, one in 4 each way and its last, at heights from the lowest to the
 *  highest, lifted by the air or not */
function inImage(f: ReturnType<typeof frameOf>, level: number, block: number): number {
  const u = f.u;
  return pointsOf(f, level, block, (dot) => {
    const z = dot(u, 20);
    return z > 0.25 && Math.abs(dot(u, 12)) <= u[15]! * z && Math.abs(dot(u, 16)) <= u[19]! * z;
  });
}
/** how many of those points pass a test, given their coordinate along the axis at `k` of a uniform */
function pointsOf(
  f: ReturnType<typeof frameOf>,
  level: number,
  block: number,
  inside: (dot: (u: Float32Array, k: number) => number) => boolean,
): number {
  const node = (2 * Math.PI) / TERRAIN_CACHE_ROUNDS[level]!;
  const side = (TERRAIN_CACHE_N - 1) / BLOCKS;
  const [bi, bj] = [block % BLOCKS, Math.floor(block / BLOCKS)];
  let n = 0;
  for (let j = 0; j <= side + 1; j += j === side ? 1 : 4)
    for (let i = 0; i <= side + 1; i += i === side ? 1 : 4)
      for (const h of [-500, 0, 300, 2000, 4800, 8900]) {
        const lat = (f.window.j + bj * side + j) * node;
        const lon = (f.window.i + bi * side + i) * node;
        const at = (up: number) => geodeticToCart(WGS84_A, WGS84_F, lat, lon, up).map((v, k) => v - f.eye[k]!);
        const d = Math.hypot(...at(h));
        for (const lift of [0, (0.4 * d * d) / (2 * WGS84_A)]) {
          const p = at(h + lift);
          if (inside((u, k) => p[0]! * u[k]! + p[1]! * u[k + 1]! + p[2]! * u[k + 2]!)) n++;
        }
      }
  return n;
}

const VIEWS: [number, number, number, number, number, number][] = [];
for (const [lat, lon] of [
  [43.65, 7.2],
  [-54.8, -68.3],
  [0.02, 179.98],
  [66, -20],
] as const)
  for (const [h, el, roll] of [
    [12, 0, 0],
    [400, -6, 25],
    [1000, -30, 0],
    [3000, 3, -70],
    [11000, -12, 180],
    [9000, -89, 0],
    [60, 60, 10],
  ] as const)
    for (const az of [0, 77, 180, 301]) VIEWS.push([lat, lon, h, az, el, roll]);

describe("the raster's ground in blocks", () => {
  test("a block left out has no ground in the image", () => {
    let left = 0;
    for (const v of VIEWS)
      for (const level of [0, 2, 4, 6]) {
        const f = frameOf(level, ...v);
        const seen = blocksSeen(f.u);
        for (let k = 0; k < seen.length; k++)
          if (!seen[k]) {
            left++;
            const n = inImage(f, level, k);
            if (n) throw new Error(`level ${level}, view ${v}: block ${k} dropped, ${n} of its points in the image`);
          }
      }
    expect(left).toBeGreaterThan(20_000);
  });
  test("the check above sees a block dropped wrongly (its positive witness)", () => {
    let caught = 0;
    for (const v of VIEWS) {
      const f = frameOf(4, ...v);
      const seen = blocksSeen(f.u);
      for (let k = 0; k < seen.length; k++) if (seen[k] && inImage(f, 4, k)) caught++;
    }
    expect(caught).toBeGreaterThan(1000);
  });
  test("a level view leaves most of the turn out, whatever the heading", () => {
    for (const az of [0, 45, 133, 270])
      for (const level of [3, 4, 5, 6]) {
        const mesh = terrainRasterMesh({} as never, level, NONE);
        const drawn = drawSeen(mesh.starts, blocksSeen(frameOf(level, 43.65, 7.2, 1000, az, -10, 0).u), () => {});
        expect(drawn / mesh.indices.length).toBeLessThan(0.5);
        expect(drawn).toBeGreaterThan(0);
      }
  });
  test("a block left out of a shadow cascade has no ground over its box; most are", () => {
    let left = 0;
    let caught = 0;
    for (const [lat, lon] of [
      [43.65, 7.2],
      [-54.8, -68.3],
    ] as const)
      for (const [az, el] of [
        [0, 60],
        [120, 5],
        [240, 25],
      ] as const)
        for (const level of [2, 4, 5])
          for (const H of [1500, 10_000]) {
            const f = frameOf(level, lat, lon, 1200, 0, 0, 0);
            // (the Sun's axes: a view's looking at it — right, up —, its centre off the camera by less than the grid's step)
            const s = frameOf(level, lat, lon, 1200, az, el, 0).u;
            const sun = new Float32Array([...s.subarray(12, 15), H, ...s.subarray(16, 19), H, 0, 0, 0, 0, 0.05 * H, -0.04 * H, 0, 0]);
            const seen = blocksCasting(f.u, sun).slice();
            for (let k = 0; k < seen.length; k++) {
              const n = pointsOf(f, level, k, (dot) => Math.abs(dot(s, 12) - sun[12]!) <= H && Math.abs(dot(s, 16) - sun[13]!) <= H);
              if (!seen[k]) left++;
              if (n && seen[k]) caught++;
              if (n && !seen[k])
                throw new Error(`level ${level}, Sun ${az} ${el}, ±${H} m: block ${k} dropped, ${n} of its points in the box`);
            }
          }
    expect(left).toBeGreaterThan(4000);
    expect(caught).toBeGreaterThan(400);
  });
  test("the triangles are the mesh's, each once, in the runs drawn and in a ring's cut", () => {
    const mesh = terrainRasterMesh({} as never, 5, NONE);
    expect(mesh.starts[BLOCKS * BLOCKS]).toBe(mesh.indices.length);
    expect(mesh.indices.length).toBe(6 * (TERRAIN_CACHE_N - 1) ** 2);
    const keys = new Set<string>();
    for (let i = 0; i < mesh.indices.length; i += 3) keys.add([...mesh.indices.subarray(i, i + 3)].sort((a, b) => a - b).join());
    expect(keys.size).toBe(mesh.indices.length / 3);
    const { n, starts } = ringCut(mesh, [-96, -96], 2);
    expect(n).toBeLessThan(mesh.indices.length);
    expect(starts[BLOCKS * BLOCKS]).toBe(n);
    for (const [s, total] of [
      [mesh.starts, mesh.indices.length],
      [starts, n],
    ] as const) {
      const all = new Uint8Array(BLOCKS * BLOCKS).fill(1);
      const runs: number[][] = [];
      expect(drawSeen(s, all, (count, first) => runs.push([first, count]))).toBe(total);
      expect(runs).toEqual([[0, total]]);
      // (one block in two: as many draws as runs, none twice)
      let end = 0;
      const half = all.map((_, k) => k & 1);
      drawSeen(s, half, (count, first) => {
        expect(first).toBeGreaterThanOrEqual(end);
        end = first + count;
      });
    }
  });
  test("each triangle stands in its block, a cell past it at most", () => {
    const mesh = terrainRasterMesh({} as never, 5, NONE);
    const side = (TERRAIN_CACHE_N - 1) / BLOCKS;
    for (let k = 0; k < BLOCKS * BLOCKS; k++)
      for (let i = mesh.starts[k]!; i < mesh.starts[k + 1]!; i++) {
        const [x, y] = [mesh.vertices[3 * mesh.indices[i]!]!, mesh.vertices[3 * mesh.indices[i]! + 1]!];
        const [bx, by] = [(k % BLOCKS) * side, Math.floor(k / BLOCKS) * side];
        if (x < bx || x > bx + side + 1 || y < by || y > by + side + 1) throw new Error(`block ${k}: a corner at ${x}, ${y}`);
      }
  });
});

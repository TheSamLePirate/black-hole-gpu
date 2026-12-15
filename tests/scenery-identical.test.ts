import { expect, test } from "bun:test";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { localPoint, sceneryFrame } from "../src/system/scenery-data";
import { polygonPrimitive, rasterDecals } from "../src/system/scenery-geometry";

// PLAN-REGLAGES-MACHINES M2 (9 Dec 2026, Sam: « travail évité, image identique »): the scene worker's hot helpers rewritten to allocate
// less must give the same bits. Each against the code it replaced (kept here as the reference), over many points; a negative witness
// proves the comparison sees a one-ulp change.

const D = Math.PI / 180;
type Vec3 = [number, number, number];
function localPointBefore(frame: ReturnType<typeof sceneryFrame>, lat: number, lon: number, h: number): Vec3 {
  const p = geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, h).map((v, i) => v - frame.origin[i]!) as Vec3;
  return [frame.east, frame.north, frame.up].map((v) => v[0] * p[0] + v[1] * p[1] + v[2] * p[2]) as Vec3;
}
function polygonBefore(rings: Vec3[][], bottom: number, top: number, kind: number, color: number[]) {
  const edges: number[] = [];
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const ring of rings)
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i]!,
        b = ring[i + 1]!;
      edges.push(a[0], a[1], b[0], b[1]);
      x0 = Math.min(x0, a[0], b[0]);
      y0 = Math.min(y0, a[1], b[1]);
      x1 = Math.max(x1, a[0], b[0]);
      y1 = Math.max(y1, a[1], b[1]);
    }
  if (!edges.length) return null;
  return {
    min: [x0, y0, bottom],
    max: [x1, y1, top],
    data: [bottom, top, edges.length / 4, kind, x0, y0, x1, y1, ...color, (rings[0]?.length ?? 1) - 1, ...edges],
  };
}
// (a seeded draw: the same points each run)
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

test("localPoint: the same bits as before, round KLAX, Paris and the poles' edge", () => {
  for (const [lat0, lon0] of [
    [33.9425, -118.4081],
    [48.8566, 2.3522],
    [-33.9, 151.2],
    [84.9, 179.9],
  ] as const) {
    const frame = sceneryFrame(lat0, lon0);
    for (let i = 0; i < 20_000; i++) {
      const lat = lat0 + (rnd() - 0.5) * 0.06,
        lon = lon0 + (rnd() - 0.5) * 0.06,
        h = (rnd() - 0.2) * 400;
      const a = localPoint(frame, lat, lon, h),
        b = localPointBefore(frame, lat, lon, h);
      if (!same(a, b)) throw new Error(`differs at ${lat}, ${lon}, ${h}: ${a} vs ${b}`);
    }
  }
});

test("polygonPrimitive: the same record as before, value for value (rings with holes, colours, degenerate)", () => {
  for (let k = 0; k < 3000; k++) {
    const rings: Vec3[][] = [];
    const nr = 1 + Math.floor(rnd() * 3);
    for (let r = 0; r < nr; r++) {
      const n = Math.floor(rnd() * 12);
      const ring: Vec3[] = [];
      for (let i = 0; i < n; i++) ring.push([(rnd() - 0.5) * 2000, (rnd() - 0.5) * 2000, 0]);
      if (ring.length) ring.push(ring[0]!);
      rings.push(ring);
    }
    const color = k % 3 === 0 ? [] : [rnd(), rnd(), rnd()];
    const a = polygonPrimitive(rings, 0, 1 + k, k % 5, color),
      b = polygonBefore(rings, 0, 1 + k, k % 5, color);
    if (!a || !b) {
      expect(a).toBe(b as null);
      continue;
    }
    if (!same(a.data, b.data) || !same(a.min, b.min) || !same(a.max, b.max)) throw new Error(`differs at ${k}`);
  }
});

test("the comparison sees a one-ulp change (negative witness)", () => {
  const frame = sceneryFrame(33.9425, -118.4081);
  const a = localPoint(frame, 33.95, -118.4, 10);
  const b = [...a];
  b[0] = b[0]! + Math.abs(b[0]!) * Number.EPSILON;
  expect(same(a, b)).toBe(false);
});

test("rasterDecals: a raster after a bigger one is the same as alone (the kept ranks zeroed)", () => {
  const sq = (x: number, y: number, s: number, c: number) =>
    polygonPrimitive(
      [
        [
          [x, y, 0],
          [x + s, y, 0],
          [x + s, y + s, 0],
          [x, y + s, 0],
          [x, y, 0],
        ],
      ],
      0,
      1,
      1,
      [c, c, c],
    )!;
  const small = [sq(-50, -50, 100, 0.2), sq(0, 0, 30, 0.6)];
  const colour = (c: number[]) => 1 + Math.round(c[0]! * 10);
  const alone = rasterDecals(small, 200, 4, colour);
  rasterDecals([sq(-900, -900, 1800, 0.9)], 1000, 2, colour);
  const after = rasterDecals(small, 200, 4, colour);
  expect(Buffer.from(after).equals(Buffer.from(alone))).toBe(true);
  expect(alone.some((v) => v > 0)).toBe(true);
});

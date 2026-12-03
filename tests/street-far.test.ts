import { expect, test } from "bun:test";
import { BridgeKind, Crossed, encodeStreetCell, type RoadSegmentRecord, readStreetHeader, SegmentFlag } from "../src/system/street-cells";
import { farBridges, farCars, liftOver, onNotableBridge } from "../src/system/street-far";
import { ROAD_TRAFFIC, trafficRunwayMask } from "../src/system/traffic";

// PLAN-J8 J8-L: the far cars of a street cell — on its busy roads only, each way allowed, spaced by their class, none in a tunnel.

const seg = (cls: RoadSegmentRecord["cls"], len: number, flags = 0, roadId = 7): RoadSegmentRecord => ({
  a: [0, 0],
  b: [len, 0],
  width: 7,
  lanes: 2,
  cls,
  flags,
  level: 0,
  speed: 13,
  s0: 0,
  roadId,
});
const cell = (segments: RoadSegmentRecord[]) =>
  encodeStreetCell({ z: 15, x: 1, y: 2, generation: 20261116, originLat: 48.85, originLon: 2.35 }, [], segments, []);

test("cars on the busy roads, each way, spaced by their class; none on a minor road nor in a tunnel", () => {
  const buf = cell([seg("motorway", 210), seg("minor", 250), seg("primary", 240, SegmentFlag.Tunnel)]);
  const h = readStreetHeader(buf)!;
  const c = farCars(buf, h.segmentCount);
  const n = c.length / 8;
  // (a motorway of 210 m: 3 a way (70 m), both ways)
  expect(n).toBe(2 * Math.floor(210 / ROAD_TRAFFIC.motorway!.spacing));
  for (let i = 0; i < n; i++) {
    const [sx, , rx, , phase, speed] = Array.from(c.subarray(8 * i, 8 * i + 6));
    expect(Math.abs(rx!)).toBeCloseTo(210, 3);
    expect(sx === 0 ? rx! > 0 : rx! < 0).toBe(true);
    expect(phase!).toBeGreaterThanOrEqual(0);
    expect(phase!).toBeLessThan(1);
    expect(speed!).toBeGreaterThan(0.84 * ROAD_TRAFFIC.motorway!.speed);
    expect(speed!).toBeLessThan(1.16 * ROAD_TRAFFIC.motorway!.speed);
  }
});

test("a one way: its cars one way only", () => {
  const along = cell([seg("primary", 240, SegmentFlag.OnewayAlong)]);
  const c = farCars(along, 1);
  expect(c.length / 8).toBe(Math.floor(240 / ROAD_TRAFFIC.primary!.spacing));
  for (let i = 0; i < c.length / 8; i++) expect(c[8 * i + 2]!).toBeGreaterThan(0);
});

test("the far layer drops road traffic across the runway and keeps the parallel road outside it", () => {
  const buf = cell([
    { ...seg("motorway", 210), a: [0, -100], b: [0, 110] },
    { ...seg("motorway", 210), a: [70, -100], b: [70, 110] },
  ]);
  const mask = trafficRunwayMask(
    { origin: [0, 0, 0], east: [1, 0, 0], north: [0, 1, 0] },
    [{ origin: [0, 0, 0], along: [0, 1, 0], across: [1, 0, 0], len: 500, halfWidth: 25, flags: 0, elev: 0 }],
    2500,
  );
  const cars = farCars(buf, 2, mask);
  expect(cars.length / 8).toBe(6);
  for (let i = 0; i < cars.length; i += 8) expect(cars[i]).toBe(70);
});

test("RP7: a cell's bridges as far decks among its cars — each segment's run, its half-width and height; a bridge from another cell's first point left out", () => {
  const bridge = (id: number, start: [number, number]) => ({
    id,
    kind: BridgeKind.Road,
    flags: 0,
    width: 14,
    layer: 1,
    crossed: Crossed.Water,
    clearance: 7,
    length: 160,
    points: [start, [start[0] + 80, start[1]] as [number, number], [start[0] + 160, start[1]] as [number, number]],
  });
  const buf = encodeStreetCell(
    { z: 15, x: 1, y: 2, generation: 0, originLat: 48.86, originLon: 2.3 },
    [],
    [],
    [],
    [],
    0,
    [],
    [],
    [],
    [bridge(1, [0, 0]), bridge(2, [5000, 0])],
  );
  const d = farBridges(buf, (e) => Math.abs(e) < 600);
  expect(d.length).toBe(2 * 8);
  expect(Array.from(d.slice(0, 7))).toEqual([0, 0, 80, 0, 0.5, 0, 7]);
  expect(d[7]).toBeCloseTo(7.6, 5);
});

// (3 Dec 2026 — promo-bridges, promo-poi: Millau's and the Golden Gate's far slabs and cars hung at the cell's plane's height, mid-valley
// under their decks; the far cars over a valley in the air, over a hill under it)
test("the far layer on the relief: a car at its segment's ground over the cell's plane; none on a bridge's segment", () => {
  const buf = cell([seg("motorway", 200), seg("motorway", 200, SegmentFlag.Bridge)]);
  // (the ground 40 m under the plane everywhere: a valley's floor)
  const cars = farCars(buf, 2, undefined, () => -40);
  expect(cars.length).toBeGreaterThan(0);
  for (let i = 0; i < cars.length; i += 8) {
    expect(cars[i + 1]).toBe(0);
    expect(cars[i + 7]).toBe(-40);
  }
  // (the bridge's segment's cars left out: their count the plain road's alone, as without a lift its own)
  expect(cars.length).toBe(farCars(cell([seg("motorway", 200)]), 1).length);
});

test("liftOver: the relief over the plane, bilinear between its samples; exact on a plane and on a ramp", () => {
  const plane: [number, number, number] = [100, 0.01, -0.02];
  const ramp = (e: number, n: number) => 100 + 0.01 * e - 0.02 * n + 0.05 * e;
  const L = liftOver(ramp, plane, -600, -600, 600, 600);
  expect(L(0, 0)).toBeCloseTo(0, 4);
  expect(L(300, -200)).toBeCloseTo(15, 3);
  expect(L(-600, 600)).toBeCloseTo(-30, 3);
  // (outside: held at the edge)
  expect(L(900, 0)).toBeCloseTo(30, 3);
});

test("an unsurveyed far deck from one end's ground to the other's; a famous bridge's left to its own structure", () => {
  const br = {
    id: 1,
    kind: BridgeKind.Road,
    flags: 0,
    width: 14,
    layer: 1,
    crossed: Crossed.Road,
    clearance: 7,
    length: 2000,
    points: [[0, 0] as [number, number], [1000, 0] as [number, number], [2000, 0] as [number, number]],
  };
  const buf = encodeStreetCell(
    { z: 15, x: 1, y: 2, generation: 0, originLat: 44.08, originLon: 3.02 },
    [],
    [],
    [],
    [],
    0,
    [],
    [],
    [],
    [br],
  );
  // (its ends' ground over the plane: +100 m and +140 m — the valley's rims —, the floor between them far under)
  const lift = (e: number) => (e <= 0 ? 100 : e >= 2000 ? 140 : -150);
  const d = farBridges(buf, () => true, undefined, lift);
  expect(d.length).toBe(2 * 8);
  // (each slab at the rims' line at its middle, its clearance and 0.6 over it — not over the floor nor the plane)
  expect(d[7]).toBeCloseTo(100 + 40 * 0.25 + 7.6, 4);
  expect(d[15]).toBeCloseTo(100 + 40 * 0.75 + 7.6, 4);
  expect(
    farBridges(
      buf,
      () => true,
      undefined,
      lift,
      () => true,
    ).length,
  ).toBe(0);
  // (Millau's viaduct and the Golden Gate's main span are famous bridges; Paris's centre is not)
  expect(onNotableBridge(44.08, 3.0227)).toBe(true);
  expect(onNotableBridge(37.8199, -122.4786)).toBe(true);
  expect(onNotableBridge(48.8566, 2.3522)).toBe(false);
});

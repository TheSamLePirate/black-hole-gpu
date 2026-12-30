// A hull on drawn waves (src/game/shiptypes.ts rideWaves; docs/PLAN-MER-PROCHE-AAA.md MP11): level on a flat sea, up a slope as the sea
// goes, a long ship steadier than a boat.
import { expect, test } from "bun:test";
import { rideWaves } from "../src/game/shiptypes";

const LAT = 0.75,
  R = 6_371_000;
/** a swell going north, so many metres high, so many long */
const swell =
  (high: number, long: number, at = 0) =>
  (lat: number) =>
    (high / 2) * Math.sin((2 * Math.PI * ((lat - LAT) * R - at)) / long);

test("a flat sea at the tide's level: there, upright; no water known: nothing", () => {
  const m = rideWaves(() => 1.7, LAT, 0.1, 0.6, 100, 15)!;
  expect(m.level).toBeCloseTo(1.7, 9);
  expect(Math.abs(m.pitch) + Math.abs(m.roll)).toBeLessThan(1e-9);
  expect(rideWaves(() => null, LAT, 0.1, 0.6, 100, 15)).toBeNull();
  // (one end past what is drawn)
  expect(rideWaves((lat) => (lat > LAT ? 0 : null), LAT, 0.1, 0, 100, 15)).toBeNull();
});
test("up the wave ahead: its bow up; the wave from port: its port side up, starboard down", () => {
  const north = rideWaves(swell(2, 200), LAT, 0.1, 0, 20, 5)!;
  expect(north.pitch).toBeGreaterThan(0.02);
  expect(Math.abs(north.roll)).toBeLessThan(1e-6);
  const south = rideWaves(swell(2, 200), LAT, 0.1, Math.PI, 20, 5)!;
  expect(south.pitch).toBeCloseTo(-north.pitch, 6);
  // (going east, the water rises to the north: on its port side)
  const east = rideWaves(swell(2, 200), LAT, 0.1, Math.PI / 2, 20, 5)!;
  expect(east.roll).toBeGreaterThan(0.02);
});
test("on a crest a boat stands on it, a ship three waves long hardly rises", () => {
  const crest = swell(3, 60, -15);
  const boat = rideWaves(crest, LAT, 0.1, 0, 8, 3)!,
    ship = rideWaves(crest, LAT, 0.1, 0, 190, 28)!;
  expect(boat.level).toBeGreaterThan(1.3);
  expect(Math.abs(ship.level)).toBeLessThan(0.75);
  expect(Math.abs(ship.pitch)).toBeLessThan(0.02);
});

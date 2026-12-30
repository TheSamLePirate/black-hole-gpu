import { expect, test } from "bun:test";
import { shadeLeft } from "../src/sea/near-sea";
import { imagedInSea } from "../src/ship";

// The craft's images in the sea (ship.ts imagedInSea): drawn below the surface, they are for an eye over it.
const sea = (flown: boolean, under: boolean) => ({ n: [0, 1, 0] as [number, number, number], d: -2, hs: 0.5, t: 0, flown, under });

test("over the water: a ship's image always, an aircraft's when it is low over the sea", () => {
  expect(imagedInSea(sea(false, false), true)).toBe(true);
  expect(imagedInSea(sea(true, false))).toBe(true);
  expect(imagedInSea(sea(false, false))).toBe(false);
  expect(imagedInSea(sea(true, false), false)).toBe(false);
});

test("under the water, or no sea about: none — a sail stood upside down on the seabed", () => {
  expect(imagedInSea(sea(true, true), true)).toBe(false);
  expect(imagedInSea(sea(true, true))).toBe(false);
  expect(imagedInSea(null, true)).toBe(false);
});

test("on the near sea none of the flat image: its own water mirrors what stands there; past its reach the image is drawn as before (Sam, 30 Dec 2026)", () => {
  const near = { ...sea(true, false), near: 700 };
  expect(imagedInSea(near, true, 60)).toBe(false);
  expect(imagedInSea(near, undefined, 120)).toBe(false);
  expect(imagedInSea(near, true, 900)).toBe(true);
  // (no near sea drawn: as before, however close)
  expect(imagedInSea(sea(true, false), true, 60)).toBe(true);
});

test("a craft's shadow leaves the water the sky's light and what comes in beside: never black, none under a covered sky", () => {
  expect(shadeLeft(0.2, 0.8)).toBeCloseTo(0.44, 6);
  expect(shadeLeft(1, 0)).toBe(1);
  expect(shadeLeft(0, 5)).toBeCloseTo(0.3, 6);
  expect(shadeLeft(1, 0.05)).toBeGreaterThan(0.95);
});

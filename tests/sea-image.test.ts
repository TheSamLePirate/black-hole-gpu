import { expect, test } from "bun:test";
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

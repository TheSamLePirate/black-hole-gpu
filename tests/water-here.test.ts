// What a craft comes down on (src/sea/water-here.ts): the sea with its depth, a low ground that may be a polder, a runway by the sea, dry
// land; Edmunds's water and its shore. Its surface: the drawn waves', over the geoid on the Earth, over 0 on Edmunds.
import { afterEach, expect, test } from "bun:test";
import { surfaceHere, waterHere } from "../src/sea/water-here";
import { geoidDeg } from "../src/system/geoid";
import { setGroundRelief, setSeaBed, setSeaWave } from "../src/system/our-surface";

const D = Math.PI / 180;
const SEA = [43 * D, 6.25 * D] as const;
const N = geoidDeg(43, 6.25);
afterEach(() => {
  setGroundRelief("earth", null);
  setSeaBed(null);
  setSeaWave(null);
});

test("the sea, its bed measured: water, so deep, and sure; its relief not in yet: nothing said", () => {
  expect(waterHere("earth", ...SEA)).toBeNull();
  setGroundRelief("earth", () => N);
  setSeaBed(() => -12);
  expect(waterHere("earth", ...SEA)).toEqual({ level: N, depth: 12, sure: true });
});

test("low ground nothing is known of: perhaps water, never sure; high ground, a runway: none", () => {
  setGroundRelief("earth", () => N);
  expect(waterHere("earth", ...SEA)).toMatchObject({ depth: null, sure: false });
  setGroundRelief("earth", () => N + 3);
  expect(waterHere("earth", ...SEA)).toBeNull();
  // (Edwards's, put at the sea's level with a bed under it)
  setGroundRelief("earth", () => geoidDeg(34.9053, -117.8837));
  setSeaBed(() => -12);
  expect(waterHere("earth", 34.9053 * D, -117.8837 * D)).toBeNull();
});

test("Edmunds: its water off the turquoise coast, its land behind it", () => {
  const w = waterHere("edmunds", 0, 195.7035 * D)!;
  expect(w).toMatchObject({ level: 0, sure: true });
  expect(w.depth!).toBeGreaterThan(1);
  expect(waterHere("edmunds", 0, 195.70235 * D)).toBeNull();
  expect(waterHere("mars", 0, 0)).toBeNull();
});

test("its surface: the drawn wave's, each world its own; none drawn, none said", () => {
  expect(surfaceHere("earth", ...SEA)).toBeNull();
  setSeaWave((id) => (id === "earth" ? 0.7 : 0.4));
  expect(surfaceHere("earth", ...SEA)).toBeCloseTo(N + 0.7, 6);
  expect(surfaceHere("edmunds", ...SEA)).toBe(0.4);
});

import { expect, test } from "bun:test";
import { STREETS_FIRST_M, streetsFirstMissing } from "../src/system/scenery";
import { tilesWithin } from "../src/system/ign-canopy";

// PLAN-REGLAGES-MACHINES M2 — lightSceneryOnce (Sam's decision of 9 Dec 2026, small machines only): a full scene waits for the street
// cells about its centre. Positive witness: cells the pool lacks are counted, the nearest first to go; negative: all handed, none waited.

const KLAX = [34.015, -118.17595] as const;

test("the street cells about a full scene's centre: those not handed counted (positive)", () => {
  const all = tilesWithin(15, KLAX[0], KLAX[1], STREETS_FIRST_M);
  // (the roads' square of ±2.5 km, z 15 cells ~1 km at 34°: some fifty cells)
  expect(all.length).toBeGreaterThan(30);
  expect(all.length).toBeLessThan(90);
  expect(streetsFirstMissing(KLAX[0], KLAX[1], () => false)).toBe(all.length);
  const handed = new Set(all.slice(0, 10).map((c) => `${c.x}/${c.y}`));
  expect(streetsFirstMissing(KLAX[0], KLAX[1], (x, y) => handed.has(`${x}/${y}`))).toBe(all.length - 10);
});

test("all handed: nothing waited for (negative)", () => {
  expect(streetsFirstMissing(KLAX[0], KLAX[1], () => true)).toBe(0);
});

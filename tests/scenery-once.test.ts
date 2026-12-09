import { expect, test } from "bun:test";
import { STREETS_FIRST_M, streetsFirstMissing } from "../src/system/scenery";
import { tilesWithin } from "../src/system/ign-canopy";

// PLAN-REGLAGES-MACHINES M2 — lightSceneryOnce (Sam's decision of 9 Dec 2026, small machines only): a full scene waits for the street
// cells about its centre that are still to come (CellPool.coming). Positive witness: those coming are counted; negative: none coming
// (all handed, or never wanted by the pool), none waited for.

const KLAX = [34.015, -118.17595] as const;

test("the street cells about a full scene's centre: those still coming counted (positive)", () => {
  const all = tilesWithin(15, KLAX[0], KLAX[1], STREETS_FIRST_M);
  // (the roads' square of ±2.5 km, z 15 cells ~1 km at 34°: some fifty cells)
  expect(all.length).toBeGreaterThan(30);
  expect(all.length).toBeLessThan(90);
  expect(streetsFirstMissing(KLAX[0], KLAX[1], () => true)).toBe(all.length);
  const coming = new Set(all.slice(0, 10).map((c) => `${c.x}/${c.y}`));
  expect(streetsFirstMissing(KLAX[0], KLAX[1], (x, y) => coming.has(`${x}/${y}`))).toBe(10);
});

test("none coming: nothing waited for (negative)", () => {
  expect(streetsFirstMissing(KLAX[0], KLAX[1], () => false)).toBe(0);
});

import { expect, test } from "bun:test";
import { SPACE_DARK_HI, SPACE_DARK_LO, SPACE_EYE_H0, SPACE_EYE_H1, spaceDarkRatio, spaceRaise } from "../src/system/space-eye";

// (the calibrated night's numbers — renderer.ts: the night's floor 1e-7, the eye's adaptation 1e-5)
const EYE = 1e-5;
const DAY = 1 + EYE;
const NIGHT = 1e-7 + EYE;
const M = 0.4; // (the incident meter's exposure for a sunlit camera)

test("in the shadow or low in the air: no raise (negative witness)", () => {
  expect(spaceDarkRatio(1000e3, NIGHT, NIGHT)).toBe(1);
  expect(spaceDarkRatio(SPACE_EYE_H0, DAY, NIGHT)).toBe(1);
  expect(spaceDarkRatio(10e3, DAY, NIGHT)).toBe(1);
  expect(spaceRaise(M, 1, 0)).toBe(M);
});

test("sunlit camera above the air, the night side alone: the shadow's exposure (positive witness)", () => {
  const r = spaceDarkRatio(SPACE_EYE_H1, DAY, NIGHT);
  expect(r).toBeCloseTo(DAY / NIGHT, 3);
  // (nothing lit; the cities at 2·10⁻⁵ of a sunlit white — 1e-5 as the incident meter draws them —: the shadow's exposure)
  expect(spaceRaise(M, r, 0)).toBeCloseTo(M * r, 6);
  expect(spaceRaise(M, r, 1e-5 / M)).toBeCloseTo(M * r, 6);
  // (weighed in continuously through the air's top)
  const mid = spaceDarkRatio((SPACE_EYE_H0 + SPACE_EYE_H1) / 2, DAY, NIGHT);
  expect(mid).toBeGreaterThan(1);
  expect(mid).toBeLessThan(r);
});

test("the day side in view: the incident meter's exposure, unchanged", () => {
  const r = spaceDarkRatio(400e3, DAY, NIGHT);
  // (sunlit clouds at 0.8, a dark sea at 0.02 as the incident meter draws them: no rise)
  expect(spaceRaise(M, r, 0.8 / M)).toBe(M);
  expect(spaceRaise(M, r, 0.02 / M)).toBe(M);
  expect(spaceRaise(M, r, SPACE_DARK_HI / M)).toBe(M);
});

test("between: in proportion, monotonic, continuous", () => {
  const r = 1e5;
  let prev = Number.POSITIVE_INFINITY;
  for (let e = Math.log10(SPACE_DARK_LO) - 0.5; e <= Math.log10(SPACE_DARK_HI) + 0.5; e += 0.05) {
    const m = spaceRaise(M, r, 10 ** e / M);
    expect(m).toBeLessThanOrEqual(prev * 1.0000001);
    expect(m).toBeGreaterThanOrEqual(M);
    expect(m).toBeLessThanOrEqual(M * r);
    prev = m;
  }
  expect(spaceRaise(M, r, SPACE_DARK_LO / M)).toBeCloseTo(M * r, 6);
  expect(spaceDarkRatio(400e3, Number.NaN, NIGHT)).toBe(1);
  expect(spaceDarkRatio(400e3, DAY, 0)).toBe(1);
});

test("the rim held under white above the air, only ever less, nothing low in the air", async () => {
  const { RIM_LEVEL, rimCap } = await import("../src/system/space-eye");
  // (Sam's ring at 59 445 km: 6–9 EV over the night's exposure — its brightest at 2^8 as displayed)
  const m = 1;
  expect(rimCap(m, 256, 59_445e3)).toBeCloseTo(RIM_LEVEL / 256, 9);
  // (nothing brighter than the sky's reference, or the rim already under white: unchanged)
  expect(rimCap(m, 0, 59_445e3)).toBe(m);
  expect(rimCap(m, 0.5, 59_445e3)).toBe(m);
  // (in the air: the night's floor and rules as they were)
  expect(rimCap(m, 256, 10e3)).toBe(m);
  // (through the air's top, between)
  const mid = rimCap(m, 256, (SPACE_EYE_H0 + SPACE_EYE_H1) / 2);
  expect(mid).toBeLessThan(m);
  expect(mid).toBeGreaterThan(RIM_LEVEL / 256);
});

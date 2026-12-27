import { expect, test } from "bun:test";
import {
  CRAFT_SHARE_HI,
  craftHold,
  craftShare,
  DAY_RAISE_HDR,
  DAY_RAISE_SDR,
  dayRaise,
  SPACE_DARK_HI,
  SPACE_DARK_LO,
  SPACE_EYE_H0,
  SPACE_EYE_H1,
  spaceDarkRatio,
  spaceRaise,
} from "../src/system/space-eye";

// (the calibrated night's numbers — renderer.ts: the night's floor 1e-7, the eye's adaptation 1e-5)
const EYE = 1e-5;
const DAY = 1 + EYE;
const NIGHT = 1e-7 + EYE;
const M = 0.4; // (the incident meter's exposure for a sunlit camera)

test("the day's landscape alone is raised, by the curve that darkens it, less in the extended range", () => {
  expect(dayRaise(1, "AgX punchy", false)).toBe(DAY_RAISE_SDR);
  expect(dayRaise(1, "AgX punchy", true)).toBe(DAY_RAISE_HDR);
  expect(DAY_RAISE_HDR).toBeLessThan(DAY_RAISE_SDR);
  // (dusk to noon: rising, no step)
  let last = 0;
  for (let day = 0; day <= 1.0001; day += 0.05) {
    const e = dayRaise(day, "AgX punchy", false);
    expect(e).toBeGreaterThanOrEqual(last);
    expect(e - last).toBeLessThan(0.05);
    last = e;
  }
  // (negative witnesses: night, orbit, a totality — weight 0 —; the other curves)
  for (const hdr of [false, true]) expect(dayRaise(0, "AgX punchy", hdr)).toBe(0);
  for (const t of ["AgX", "ACES", "clamp", "Film"]) expect(dayRaise(1, t, false)).toBe(0);
});

test("in the shadow or low in the air: no raise (negative witness)", () => {
  expect(spaceDarkRatio(1000e3, NIGHT, NIGHT)).toBe(1);
  expect(spaceDarkRatio(SPACE_EYE_H0, DAY, NIGHT)).toBe(1);
  expect(spaceDarkRatio(10e3, DAY, NIGHT)).toBe(1);
  expect(spaceRaise(M, 1, 0)).toBe(M);
});

test("a sunlit craft in view holds the exposure as it grows in the frame; a dot, or none, leaves the night's", () => {
  const up = M * 1e5;
  // (the Shuttle at 130 m, the image 60° high: its sphere of 20 m)
  const near = craftShare(20 / 130 / Math.tan(Math.PI / 6));
  expect(near).toBeGreaterThan(CRAFT_SHARE_HI);
  expect(craftHold(up, M, near)).toBeCloseTo(M, 9);
  expect(craftHold(up, M, 0)).toBeCloseTo(up, 3);
  expect(craftHold(up, M, craftShare(20 / 2000 / Math.tan(Math.PI / 6)))).toBeCloseTo(up, 3);
  // (never under the incident meter's, nor over the raise; falling as it grows)
  let last = up;
  for (let s = 0; s < 0.004; s += 1e-4) {
    const m = craftHold(up, M, s);
    expect(m).toBeLessThanOrEqual(last * (1 + 1e-12));
    expect(m).toBeGreaterThanOrEqual(M * (1 - 1e-12));
    last = m;
  }
  expect(craftHold(M / 2, M, near)).toBe(M / 2);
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
  const { RIM_LEVEL, rimCap, rimWeight } = await import("../src/system/space-eye");
  // (Sam's ring at 59 445 km: 6–9 EV over the night's exposure — its brightest at 2^8 as displayed —, a night side of few lights)
  const m = 1;
  // (the ring seen from the Earth's shadow)
  const w = rimWeight(59_445e3, true);
  expect(w).toBe(1);
  expect(rimCap(m, 256, w)).toBeCloseTo(RIM_LEVEL / 256, 9);
  // (nothing lit, or the rim already under white: unchanged)
  expect(rimCap(m, 0, w)).toBe(m);
  expect(rimCap(m, 0.5, w)).toBe(m);
  // (in the air: the night's floor and rules as they were)
  expect(rimWeight(10e3, true)).toBe(0);
  // (through the air's top, between)
  const mid = rimCap(m, 256, rimWeight((SPACE_EYE_H0 + SPACE_EYE_H1) / 2, true));
  expect(mid).toBeLessThan(m);
  expect(mid).toBeGreaterThan(RIM_LEVEL / 256);
});

test("sunlit over the night side (the exposure raised for the cities): a limb's sliver does not pull it down", async () => {
  const { rimCap, rimWeight } = await import("../src/system/space-eye");
  // (1 393 km, the camera sunlit, a wide frame with the sunlit limb in a corner — its cells far over white)
  expect(rimWeight(1393e3, false)).toBe(0);
  expect(rimCap(1, 4096, rimWeight(1393e3, false))).toBe(1);
});

// abutReach (bridge-ports.ts, 20 Dec 2026): a data deck's closed end carried on to its bank — the witnesses: a deck ending over the
// riverbed reaches the bank at its surveyed top, one on an abutment's face reaches the face's top (positive); a deck ending on a road's
// ordinary grade, or in the air by its data, stays where it is (negative).
import { describe, expect, test } from "bun:test";
import { ABUT_M, abutReach } from "../src/system/bridge-ports";

describe("abutReach — a deck's end on its bank", () => {
  test("positive: over the riverbed (Saint-Jean-de-Valériscle's footbridge), it goes on to the bank at its top's height", async () => {
    // (the river's level 194.8 to 4 m out, then the bank rising 0.45 m a metre to 196.6 and on gently)
    const ground = (m: number) => (m < 4 ? 194.8 : Math.min(196.6, 194.8 + 0.45 * (m - 4)) + 0.02 * Math.max(0, m - 8));
    const r = await abutReach(ground, 195.7);
    expect(r.m).toBeGreaterThan(4);
    expect(r.m).toBeLessThanOrEqual(ABUT_M);
    expect(r.h).toBeGreaterThanOrEqual(195.6);
    // (and the face beyond climbed to its top: no step left past the end)
    expect(ground(r.m + 0.5) - r.h).toBeLessThanOrEqual(0.15 + 1e-9);
  });

  test("positive: on an abutment's face (Pomier's track, 3 m in 5), it climbs to the face's top", async () => {
    const ground = (m: number) => 205.1 + Math.min(1, m / 3) * 1.0 + 0.03 * m;
    const r = await abutReach(ground, 205.0);
    expect(r.m).toBeGreaterThanOrEqual(2.5);
    expect(r.h).toBeGreaterThan(205.9);
  });

  test("negative: a road's ordinary grade beyond the end (8 %) leaves the end where it is", async () => {
    const r = await abutReach((m) => 300 + 0.08 * m, 300.05);
    expect(r).toEqual({ m: 0, h: 300 });
  });

  test("negative: a deck ending in the air by its data (its top 6 m over a ground that never reaches it) stays", async () => {
    const r = await abutReach((m) => 100 + 0.05 * m, 106);
    expect(r).toEqual({ m: 0, h: 100 });
  });

  test("negative: a level ground, no survey: nothing moves", async () => {
    expect(await abutReach(() => 50, undefined)).toEqual({ m: 0, h: 50 });
  });
});

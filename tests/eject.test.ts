import { describe, expect, test } from "bun:test";
import { chuteRate, EJECT, ejectStep, startEject } from "../src/game/eject";

// The F-35's ejection (docs/PLAN-GUERRE-AAA.md, W5): the US16E's sequence — the canopy, the rocket, the drogue, the main canopy held
// back above 4 500 m —, the descent at some 7 m/s, the landing on the ground or the sea; the seat falling on its own.

type V3 = [number, number, number];
// (a flat Earth for the test: z up, the ground at z = ground, the sea where x > 0)
const R = 6_378_137;
const env = (ground = 0) => ({
  normal: (): V3 => [0, 0, 1],
  height: (p: V3) => p[2] - ground,
  alt: (p: V3) => p[2],
  rho: (h: number) => 1.225 * Math.exp(-h / 8500),
  water: (p: V3) => p[0] > 0,
});
void R;

/** ejected at `h` m, `v` m/s level along y; flown until landed or `cap` s; its phases' times */
function fly(h: number, v: number, cap = 900, ground = 0, x = -100) {
  const E = startEject({ p: [x, 0, h], v: [0, v, 0], fwd: [0, 1, 0], up: [0, 0, 1] });
  const at: Record<string, number> = {};
  let rateAt1000 = 0;
  while (E.landedAt === null && E.t < cap) {
    for (const ph of ejectStep(E, 0.05, env(ground))) at[ph] = E.t;
    if (E.mainAt !== null && E.p[2] < 1000 && !rateAt1000) rateAt1000 = -E.v[2];
  }
  return { E, at, rateAt1000 };
}

describe("the sequence", () => {
  test("low and slow (1 000 m, 150 m/s): canopy, rocket, drogue at once, the main canopy out by 2 s; the pilot thrown clear above", () => {
    const { E, at } = fly(1000, 150);
    expect(Math.abs(at.rocket! - EJECT.canopy)).toBeLessThan(0.06);
    expect(Math.abs(at.drogue! - EJECT.drogue)).toBeLessThan(0.06);
    expect(E.mainAt).not.toBeNull();
    expect(E.mainAt!).toBeLessThan(2.5);
    // (the rocket's 15 g, the seat clear of the fin: some tens of metres up)
    expect(E.gPeak).toBeGreaterThan(14);
    expect(E.landedAt).not.toBeNull();
  });
  test("high (9 000 m): the main canopy held back until under 4 500 m — the drogue's fall first", () => {
    const { E, at } = fly(9000, 220);
    expect(at.main).toBeGreaterThan(30);
    expect(E.seat?.down).toBeTrue();
    expect(E.landedAt).not.toBeNull();
  });
  test("the canopy filled: some 7 m/s down near the sea; its opening's shock within a seat's 25 g", () => {
    const { E, rateAt1000 } = fly(3000, 200);
    expect(rateAt1000).toBeGreaterThan(5.5);
    expect(rateAt1000).toBeLessThan(8.5);
    expect(chuteRate(1.225)).toBeCloseTo(Math.sqrt((2 * 105 * 9.80665) / (1.225 * 28.8)), 6);
    expect(E.gPeak).toBeLessThan(25);
  });
  test("over the sea: landed in the water; over the land: on the ground", () => {
    expect(fly(800, 150, 900, 0, 200).E.water).toBeTrue();
    expect(fly(800, 150, 900, 0, -200).E.water).toBeFalse();
  });
  test("the zero-zero: on the runway, stopped — the rocket carries him high enough for the canopy to fill before the ground", () => {
    const E = startEject({ p: [-100, 0, 0.5], v: [0, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] });
    let top = 0,
      filled = false;
    while (E.landedAt === null && E.t < 120) {
      for (const ph of ejectStep(E, 0.02, env(0))) if (ph === "chute") filled = true;
      top = Math.max(top, E.p[2]);
    }
    console.log(`  zero-zero: apogee ${top.toFixed(0)} m, landed at ${E.landedAt?.toFixed(1)} s`);
    expect(top).toBeGreaterThan(45);
    expect(filled).toBeTrue();
  });
});

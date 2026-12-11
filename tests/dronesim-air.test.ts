// PLAN-DRONE-SIM-AAA DS5: the air at each rotor (src/drone/air.ts) against the figures of its sources
// (docs/analyse-drone-sim/AIR-DS5-SOURCES-2026-12-11.md): the ground effect (Kan et al. 2019: 1,07–1,19 at z = R, under 3 % past
// 5R, nothing a metre up), the vortex ring's loss (Veismann et al. 2021: at most 20 %, its peak at 0,65–1,36 vh of descent; none in
// climb nor blown away past 0,95 vh — Johnson), its lag (Johnson: ~39 ms at the 5″'s hover), the propwash's fluctuation (0 in hover
// and climb, 0,10 at the core), seeded.
import { describe, expect, test } from "bun:test";
import {
  GROUND_END_R,
  groundGain,
  inducedVh,
  newAirState,
  ringFactor,
  ringLag,
  rotorAir,
  VRS_LOSS_MAX,
  WASH_SIGMA_MAX,
  washSigma,
} from "../src/drone/air";

const R = 0.0635;
const VH = inducedVh(1.594, R, 1.225);

describe("the 5″'s reference (AIR-DS5 §1)", () => {
  test("its hover induced velocity 7,17 m/s; Johnson's lag ≈ 39 ms there", () => {
    expect(VH).toBeCloseTo(7.17, 2);
    expect(ringLag(R, VH)).toBeCloseTo(0.039, 3);
    // (a rotor near idle: its lag bounded, its vh at least 0,3 m/s)
    expect(inducedVh(0, R, 1.225)).toBe(0.3);
    // (a rotor windmilling — its J-law thrust below 0 —: an idle rotor's, never NaN)
    expect(inducedVh(-0.5, R, 1.225)).toBe(0.3);
    expect(ringLag(R, 0.3)).toBe(0.5);
    expect(ringLag(R, 0)).toBe(0.5);
  });
});

describe("the ground effect (AIR-DS5 §4)", () => {
  test("1,07–1,19 at z = R (Kan's table: the multirotors' models); 1,32 at R/2; under 3 % at 5R; nothing from 10R — a metre up", () => {
    const g1 = groundGain(R, R, 0, VH);
    expect(g1).toBeGreaterThan(1.07);
    expect(g1).toBeLessThan(1.19);
    expect(groundGain(R / 2, R, 0, VH)).toBeCloseTo(1.316, 2);
    const g5 = groundGain(5 * R, R, 0, VH);
    expect(g5).toBeGreaterThan(1);
    expect(g5).toBeLessThan(1.03);
    expect(groundGain(GROUND_END_R * R, R, 0, VH)).toBe(1);
    // (the taper from 5R to 10R: half Kan's term at 7,5R, continuous at both ends)
    expect(groundGain(7.5 * R, R, 0, VH)).toBeCloseTo(1 / (1 - (0.5 * 3) / (25 * 7.5)), 9);
    expect(groundGain(5 * R, R, 0, VH)).toBeCloseTo(1 / (1 - 3 / 125), 9);
    expect(groundGain(GROUND_END_R * R * 0.999, R, 0, VH)).toBeLessThan(1.0001);
    expect(groundGain(1, R, 0, VH)).toBe(1);
    expect(groundGain(Number.POSITIVE_INFINITY, R, 0, VH)).toBe(1);
    // (on the surface: held at R/2's — no measure below, the formulas diverge)
    expect(groundGain(0, R, 0, VH)).toBe(groundGain(R / 2, R, 0, VH));
  });
  test("it fades with the in-plane speed (Cheeseman & Bennett's form): at vh, half its term", () => {
    const still = groundGain(R, R, 0, VH) - 1;
    const moving = groundGain(R, R, VH, VH);
    expect(1 - 1 / moving).toBeCloseTo((1 - 1 / (1 + still)) / 2, 9);
    // (monotone: lower, more)
    expect(groundGain(2 * R, R, 0, VH)).toBeLessThan(g(R));
    function g(z: number) {
      return groundGain(z, R, 0, VH);
    }
  });
});

describe("the vortex ring (AIR-DS5 §5)", () => {
  test("no loss in climb, in hover, nor past Johnson's band; at most 20 %, its peak between 0,65 and 1,36 vh of descent", () => {
    expect(ringFactor(-1, 0)).toBe(1);
    expect(ringFactor(0, 0)).toBe(1);
    expect(ringFactor(0.45, 0)).toBe(1);
    expect(ringFactor(2, 0)).toBe(1);
    let worst = 1,
      at = 0;
    for (let x = 0; x <= 2.5; x += 0.005) {
      const f = ringFactor(x, 0);
      if (f < worst) [worst, at] = [f, x];
    }
    expect(worst).toBeCloseTo(1 - VRS_LOSS_MAX, 4);
    expect(at).toBeGreaterThan(0.65);
    expect(at).toBeLessThan(1.36);
  });
  test("blown away by the in-plane speed: none from 0,95 vh (Johnson's VxM)", () => {
    expect(ringFactor(1.2, 0.95)).toBe(1);
    expect(ringFactor(1.2, 2)).toBe(1);
    expect(ringFactor(1.2, 0.5)).toBeGreaterThan(ringFactor(1.2, 0));
  });
  test("the propwash's fluctuation: none in hover and climb; 0,10 at the core; ~0,025 at the ring's entry (Veismann)", () => {
    expect(washSigma(0, 0)).toBe(0);
    expect(washSigma(-2, 0)).toBe(0);
    expect(washSigma(1.2, 0)).toBeCloseTo(WASH_SIGMA_MAX, 6);
    expect(washSigma(0.45, 0)).toBeGreaterThan(0.015);
    expect(washSigma(0.45, 0)).toBeLessThan(0.035);
    expect(washSigma(1.2, 0.95)).toBe(0);
  });
});

describe("one rotor's air, stepped (rotorAir)", () => {
  const dt = 1 / 8000;
  test("its ring factor follows the descent with its lag: 63 % of the way after one τ", () => {
    const a = newAirState(1);
    const T = 1.594;
    const want = ringFactor(1.2, 0);
    const tau = ringLag(R, VH);
    let k = 0;
    for (; k * dt < tau; k++) rotorAir(a, 0, -1.2 * VH, 0, Number.POSITIVE_INFINITY, T, R, 1.225, dt);
    expect((1 - a.ring[0]!) / (1 - want)).toBeCloseTo(1 - Math.exp(-1), 1);
  });
  test("its fluctuation: σ of the thrust's factor at the core ≈ 0,10, none in hover; the same seed, the same flight", () => {
    const run = (vAxial: number, seed: number) => {
      const a = newAirState(1, seed);
      const xs: number[] = [];
      for (let k = 0; k < 8000 * 20; k++) xs.push(rotorAir(a, 0, vAxial, 0, Number.POSITIVE_INFINITY, 1.594, R, 1.225, dt));
      const tail = xs.slice(8000);
      const m = tail.reduce((s, x) => s + x, 0) / tail.length;
      const sd = Math.sqrt(tail.reduce((s, x) => s + (x - m) ** 2, 0) / tail.length);
      return { m, sd, xs };
    };
    const core = run(-1.2 * VH, 7);
    expect(core.m).toBeCloseTo(1 - VRS_LOSS_MAX, 1);
    expect(core.sd / core.m).toBeGreaterThan(0.08);
    expect(core.sd / core.m).toBeLessThan(0.12);
    const hover = run(0, 7);
    expect(hover.sd).toBe(0);
    expect(hover.m).toBe(1);
    expect(run(-1.2 * VH, 7).xs.slice(0, 50)).toEqual(core.xs.slice(0, 50));
    expect(run(-1.2 * VH, 8).xs.slice(0, 50)).not.toEqual(core.xs.slice(0, 50));
  });
  test("the ground's gain over it, and nothing from NaN", () => {
    const a = newAirState(1);
    expect(rotorAir(a, 0, 0, 0, R, 1.594, R, 1.225, dt)).toBeCloseTo(groundGain(R, R, 0, VH), 9);
    const b = newAirState(1);
    expect(Number.isFinite(rotorAir(b, 0, Number.NaN, Number.NaN, Number.NaN, Number.NaN, R, 1.225, dt))).toBe(true);
    expect(Number.isFinite(rotorAir(b, 0, 0, 0, Number.POSITIVE_INFINITY, 1.594, R, 1.225, dt))).toBe(true);
  });
});

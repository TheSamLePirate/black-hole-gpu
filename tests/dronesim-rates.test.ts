// The flown drone's rates and throttle curve against Betaflight's own functions, bit for bit (PLAN-DRONE-SIM-AAA DS0, DS-S2).
// The vectors were printed by Betaflight's src/main/fc/rc.c (master e1187fde5) compiled outside this repository with
// -ffp-contract=off (the harness: ~/Documents/DEV/betaflight-sitl/kerr-harness/rates_vectors.c, never in this GPL-free repo).
import { describe, expect, test } from "bun:test";
import {
  applyRates,
  clampRatesProfile,
  defaultRatesProfile,
  lookupThrottle,
  maxRate,
  RATES_TYPES,
  type RatesType,
  setpointRate,
  stickToCommand,
  throttleTable,
} from "../src/drone/fc/rates";
import vectors from "./fixtures/dronesim/betaflight-rates-vectors.json";

interface RateCase {
  type: RatesType;
  rcRate: number;
  expo: number;
  rate: number;
  quickRcExpo: number;
  out: [number, number][];
}
const cases = vectors.rates as RateCase[];

describe("Betaflight rates, bit for bit", () => {
  test("the vectors cover the five kinds and Quick's both expo modes", () => {
    expect(new Set(cases.map((c) => c.type))).toEqual(new Set(RATES_TYPES));
    expect(cases.filter((c) => c.type === "quick" && c.quickRcExpo === 1).length).toBeGreaterThan(0);
    expect(cases.reduce((n, c) => n + c.out.length, 0)).toBeGreaterThan(1500);
  });
  for (const c of cases) {
    test(`${c.type} rc ${c.rcRate} expo ${c.expo} rate ${c.rate}${c.type === "quick" ? ` rcExpo ${c.quickRcExpo}` : ""}`, () => {
      const axis = { rcRate: c.rcRate, expo: c.expo, rate: c.rate };
      const bad: string[] = [];
      for (const [x, want] of c.out) {
        const got = applyRates(c.type, axis, x, c.quickRcExpo === 1);
        if (got !== Math.fround(want)) bad.push(`${x} → ${got}, Betaflight ${want}`);
      }
      expect(bad).toEqual([]);
    });
  }
});

describe("stick deadband and throttle curve, bit for bit", () => {
  test("deadband", () => {
    const bad: string[] = [];
    for (const [db, x, want] of vectors.deadband as [number, number, number][]) {
      const got = stickToCommand(x, db);
      if (got !== Math.fround(want)) bad.push(`db ${db} x ${x} → ${got}, Betaflight ${want}`);
    }
    expect(bad).toEqual([]);
  });
  for (const t of vectors.throttle as { mid: number; expo: number; hover: number; table: number[]; out: [number, number][] }[]) {
    test(`throttle mid ${t.mid} expo ${t.expo} hover ${t.hover}`, () => {
      const table = throttleTable(t.mid, t.expo, t.hover);
      expect(Array.from(table)).toEqual(t.table.map(Math.fround));
      const bad: string[] = [];
      for (const [x, want] of t.out) {
        const got = lookupThrottle(table, x);
        if (got !== Math.fround(want)) bad.push(`${x} → ${got}, Betaflight ${want}`);
      }
      expect(bad).toEqual([]);
    });
  }
});

describe("profile and limits", () => {
  test("Betaflight's defaults: Actual, 70 °/s at centre slope, 670 °/s full stick", () => {
    const p = defaultRatesProfile();
    expect(p.type).toBe("actual");
    for (const a of [0, 1, 2] as const) expect(maxRate(p, a)).toBe(670);
    // the centre slope: d(rate)/d(stick) at 0 is the centre sensitivity (Actual without expo adds (max − centre)·|x|·x)
    expect(setpointRate(p, 0, 1e-5) / 1e-5).toBeCloseTo(70, 1);
  });
  test("the setpoint is held to the axis's rate limit", () => {
    const p = clampRatesProfile({
      ...defaultRatesProfile(),
      axes: [
        { rcRate: 20, expo: 0, rate: 200 },
        { rcRate: 20, expo: 0, rate: 200 },
        { rcRate: 20, expo: 0, rate: 200 },
      ],
      rateLimit: [1000, 1998, 1998],
    });
    expect(maxRate(p, 0)).toBe(2000);
    expect(setpointRate(p, 0, 1)).toBe(1000);
    expect(setpointRate(p, 1, -1)).toBe(-1998);
  });
  test("clamping follows Betaflight's per-kind limits, integers, never NaN", () => {
    const p = clampRatesProfile({
      type: "kiss",
      axes: [
        { rcRate: 999, expo: -5, rate: 150.7 },
        { rcRate: Number.NaN, expo: 101, rate: 0 },
        { rcRate: 0, expo: 50.4, rate: 98.6 },
      ],
      quickRcExpo: false,
      rateLimit: [100, 5000, Number.POSITIVE_INFINITY],
      thrMid: 120,
      thrExpo: -1,
      thrHover: 33.3,
    });
    expect(p.axes[0]).toEqual({ rcRate: 255, expo: 0, rate: 99 });
    expect(p.axes[1]).toEqual({ rcRate: 1, expo: 100, rate: 0 });
    expect(p.axes[2]).toEqual({ rcRate: 1, expo: 50, rate: 99 });
    expect(p.rateLimit).toEqual([200, 1998, 200]);
    expect([p.thrMid, p.thrExpo, p.thrHover]).toEqual([100, 0, 33]);
  });
  test("no NaN nor runaway on any input, every kind at its limits", () => {
    const xs = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -2, -1, -0.5, 0, 0.5, 1, 2];
    for (const type of RATES_TYPES) {
      for (const [rc, ex, ra] of [
        [1, 0, 0],
        [255, 100, 255],
        [7, 0, 67],
      ] as const) {
        const p = clampRatesProfile({
          ...defaultRatesProfile(),
          type,
          axes: [
            { rcRate: rc, expo: ex, rate: ra },
            { rcRate: rc, expo: ex, rate: ra },
            { rcRate: rc, expo: ex, rate: ra },
          ],
        });
        for (const x of xs) {
          const v = setpointRate(p, 0, x);
          expect(Number.isFinite(v)).toBe(true);
          expect(Math.abs(v)).toBeLessThanOrEqual(1998);
        }
      }
    }
    const t = throttleTable(50, 0, 50);
    for (const x of xs) expect(Number.isFinite(lookupThrottle(t, x))).toBe(true);
    for (const x of xs) expect(Number.isFinite(stickToCommand(x, 10))).toBe(true);
  });
});

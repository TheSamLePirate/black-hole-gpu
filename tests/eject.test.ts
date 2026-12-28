import { afterAll, describe, expect, test } from "bun:test";
import { fallAir } from "../src/controller/eject";
import { chuteRate, EJECT, ejectStep, startEject } from "../src/game/eject";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { daysOf } from "../src/system/solar";
import { meanWindSpeed, windFrom } from "../src/wind";
import { overPlace, resetFlights } from "./helpers/flight";

afterAll(resetFlights);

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

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe("the sequence", () => {
  test("each phase entered once, in its order, at its time; the seat on the ground after him", () => {
    const { E, at } = fly(6000, 200);
    expect(Object.keys(at)).toEqual(["rocket", "drogue", "main", "chute", "landed"]);
    for (const [ph, t] of [
      ["rocket", EJECT.canopy],

      ["drogue", EJECT.drogue],
      ["chute", at.main! + EJECT.fill],
    ] as const)
      expect([ph, Math.abs(at[ph]! - t) < 0.08]).toEqual([ph, true]);
    // (let go high, falling faster than he does; low, he is down first and it goes on)
    expect(E.seat!.down).toBe(true);
    const low = startEject({ p: [0, 0, 60], v: [0, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1] });
    low.mainAt = low.seatOffAt = 0;
    low.t = 5;
    low.seat = { p: [0, 0, 400], v: [0, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1], down: false };
    while (low.landedAt === null) ejectStep(low, 0.05, env());
    expect(low.seat.down).toBe(false);
    for (let i = 0; i < 400; i++) ejectStep(low, 0.05, env());
    expect(low.seat.down).toBe(true);
  });
  test("the way he faces: the drogue behind him, then upright under the canopy, his face to his drift; landed, standing still on the ground", () => {
    const E = startEject({ p: [-100, 0, 7000], v: [0, 200, 0], fwd: [1, 0, 0], up: [0, 0, 1] });
    const wind: V3 = [6, 0, 0];
    const e = { ...env(120), wind: () => wind };
    let drogue = 1,
      canopy = 1;
    while (E.landedAt === null) {
      ejectStep(E, 0.05, e);
      expect(Math.abs(dot(E.up, E.fwd))).toBeLessThan(1e-9);
      expect(dot(E.up, E.up)).toBeCloseTo(1, 9);
      const air: V3 = [E.v[0] - wind[0], E.v[1], E.v[2]];
      if (E.phase === "drogue" && E.t > 6) drogue = Math.min(drogue, -dot(E.up, air) / Math.hypot(...air));
      if (E.mainAt !== null && E.t - E.mainAt > 12 && E.landedAt === null) canopy = Math.min(canopy, E.up[2]);
    }
    expect(drogue).toBeGreaterThan(0.99);
    expect(canopy).toBeGreaterThan(0.999);
    expect(E.p[2]).toBeCloseTo(120, 9);
    expect(E.v).toEqual([0, 0, 0]);
    expect(E.up).toEqual([0, 0, 1]);
    // (drifting with the wind: carried its way)
    expect(E.p[0]).toBeGreaterThan(1000);
  });
  test("under the canopy he turns to the way he drifts through the air, his face at the horizon", () => {
    const E = startEject({ p: [-100, 0, 2000], v: [0, 30, 0], fwd: [1, 0, 0], up: [0, 0, 1] });
    E.mainAt = E.seatOffAt = 0;
    E.t = 0.1;
    for (let i = 0; i < 40; i++) ejectStep(E, 0.05, env());
    expect(E.fwd[1]).toBeGreaterThan(0.7);
    for (let i = 0; i < 400; i++) ejectStep(E, 0.05, env());
    // (his drift through the air gone: as he was turned by then)
    expect(E.fwd[1]).toBeGreaterThan(0.8);
    expect(Math.abs(E.fwd[2])).toBeLessThan(1e-3);
  });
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

test("the game's wind carries him under his canopy: as strong as a craft's mean wind there, level, downwind; a calm: none", () => {
  const { c, s } = overPlace("earth", 48.7, 2.3, 1, false, "f35");
  Object.assign(s, { weather: "fair", wind: 2 });
  const D = Math.PI / 180;
  const p = geodeticToCart(WGS84_A, WGS84_F, 48.7 * D, 2.3 * D, 900) as V3;
  const env = fallAir(c);
  const w = env.wind!(p);
  const h = env.height(p);
  expect(Math.hypot(...w)).toBeCloseTo(meanWindSpeed(2, h), 6);
  const n = env.normal(p);
  expect(Math.abs(w[0] * n[0] + w[1] * n[1] + w[2] * n[2])).toBeLessThan(1e-9);
  // (from the way the wind blows from: the angle of what it pushes to, from the north)
  const east = [-Math.sin(2.3 * D), Math.cos(2.3 * D), 0];
  const north = [n[1] * east[2]! - n[2] * east[1]!, n[2] * east[0]! - n[0] * east[2]!, n[0] * east[1]! - n[1] * east[0]!];
  const on = (a: number[]) => w[0] * a[0]! + w[1] * a[1]! + w[2] * a[2]!;
  const from = windFrom(48.7, 2.3, daysOf(c.nowTime()));
  expect(Math.cos(Math.atan2(on(east), on(north)) - from)).toBeCloseTo(-1, 6);
  s.wind = 0;
  expect(fallAir(c).wind).toBeUndefined();
  expect(fallAir().wind).toBeUndefined();
});

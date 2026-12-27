import { describe, expect, test } from "bun:test";
import type { FxSource } from "../src/a320/effects";
import type { FlightPhase } from "../src/game/phase";
import { GEARS } from "../src/gear";
import { ShuttleFx, type ShuttleFxIn } from "../src/shuttle/effects";
import { hintsFor } from "../src/ui/keyhints";

// What the Shuttle shows of the air and the ground as it lands (src/shuttle/effects.ts, docs/PLAN-NAVETTE-HELICOPTERES.md N17): its tyres'
// smoke once a touchdown, its tips' vortices in the sea's air alone, a wet runway's spray, its power units' breath; the keys told then.

const base = (o: Partial<ShuttleFxIn> = {}): ShuttleFxIn => ({
  dt: 1 / 30,
  cl: 0.3,
  rho: 1.2,
  T: 295,
  speed: 105,
  humidity: 0.5,
  onGround: false,
  gs: 105,
  vz: -0.6,
  wet: 0,
  legs: null,
  apus: [0, 0, 0],
  ...o,
});
const of = (s: FxSource[], k: string) => s.filter((x) => x.key.startsWith(`sts-${k}`));

describe("the Shuttle's effects", () => {
  test("the mains' smoke at the touchdown, four wheels, under a second; not again on a skip; the nose's after", () => {
    const F = new ShuttleFx();
    for (let i = 0; i < 60; i++) expect(F.step(base())).toEqual([]);
    const down = base({ onGround: true, legs: [0, 3e5, 3e5] });
    const first = F.step(down);
    expect(of(first, "s").map((x) => x.key)).toEqual(["sts-s10", "sts-s11", "sts-s20", "sts-s21"]);
    // (where the wheels are, on the ground; full at two hundred knots)
    for (const x of first) {
      expect(Math.abs(x.q[0])).toBeWithin(2.9, 4);
      expect(x.q[1]).toBeCloseTo(GEARS.shuttle!.legs[1]!.at[1] + 0.2, 6);
      expect(x.str).toBeLessThan(0.1);
      expect(x.kind).toBe(8);
    }
    // (thin at both ends, thick between)
    let n = 1,
      most = 0;
    for (let s = first; s.length && n < 200; n++) (s = of(F.step(down), "s")), (most = Math.max(most, s[0]?.str ?? 0));
    expect(most).toBeWithin(0.75, 1.01);
    expect(n / 30).toBeWithin(0.9, 1.3);
    // (a half-second's skip, its wheels still turning)
    for (let i = 0; i < 15; i++) F.step(base());
    expect(of(F.step(down), "s")).toEqual([]);
    const nose = of(F.step(base({ onGround: true, gs: 80, legs: [1e5, 3e5, 3e5] })), "s");
    expect(nose.map((x) => x.key)).toEqual(["sts-s00", "sts-s01"]);
    // (set down at a walk: none)
    const G = new ShuttleFx();
    G.step(base());
    expect(of(G.step(base({ onGround: true, gs: 5, legs: [1e5, 3e5, 3e5] })), "s")).toEqual([]);
  });
  test("its tips' vortices: at the flare in humid air; none dry, high, frozen or flat", () => {
    const F = new ShuttleFx();
    const flare = base({ cl: 0.62, humidity: 0.9 });
    const v = of(F.step(flare), "t");
    expect(v.map((x) => [Math.sign(x.q[0]), x.kind])).toEqual([
      [1, 3],
      [-1, 3],
    ]);
    expect(v[0]!.str).toBeGreaterThan(0.9);
    for (const o of [{ humidity: 0.4 }, { rho: 0.4 }, { T: 250 }, { cl: 0.2 }, { onGround: true }])
      expect(of(F.step({ ...flare, ...o }), "t")).toEqual([]);
  });
  test("the spray behind the wheels that are down, on a wet runway", () => {
    const F = new ShuttleFx();
    const wet = base({ onGround: true, gs: 70, wet: 0.6, legs: [0, 3e5, 3e5] });
    expect(of(F.step(wet), "w").map((x) => x.key)).toEqual(["sts-w1", "sts-w2"]);
    expect(of(F.step({ ...wet, wet: 0 }), "w")).toEqual([]);
    expect(of(F.step({ ...wet, gs: 3 }), "w")).toEqual([]);
  });
  test("its power units' breath: a puff a second each while they run, out by the fin's foot, none in thin air", () => {
    const F = new ShuttleFx();
    const run = base({ onGround: true, gs: 0, apus: [1, 1, 0] });
    const lit = [0, 0, 0];
    let puffs = 0,
      was = false;
    for (let i = 0; i < 330; i++) {
      const s = of(F.step(run), "a");
      for (const x of s) {
        lit[Number(x.key.at(-1))]!++;
        expect(x.q[1]).toBeWithin(5.8, 7.5);
        expect(x.str).toBeLessThanOrEqual(0.3);
      }
      const on = s.some((x) => x.key === "sts-a0");
      if (on && !was) puffs++;
      was = on;
    }
    expect(lit[2]).toBe(0);
    expect(lit[0]! / 330).toBeWithin(0.28, 0.42);
    expect(puffs).toBeWithin(9, 11);
    for (const o of [{ rho: 0.1 }, { gs: 90 }, { onGround: false }])
      for (let i = 0; i < 40; i++) expect(of(F.step({ ...run, ...o }), "a")).toEqual([]);
  });
});

test("the keys told in the Shuttle: a glider's in the air and on its wheels, no full throttle, no automatic take-off", () => {
  const say = (p: Partial<FlightPhase>, kind: "glider" | null) => hintsFor(p as FlightPhase, kind).map(([, t]) => t.en);
  expect(say({ mode: "landed" }, "glider")).toContain("drag chute");
  for (const p of [{ mode: "landed" }, { mode: "flight", stage: "approach", control: "hand" }] as unknown as Partial<FlightPhase>[]) {
    expect(say(p, "glider").some((x) => /throttle|take-off/.test(x))).toBe(false);
    expect(say(p, "glider").length).toBeWithin(3, 5);
  }
  // (on its autopilot, in orbit: a ship's)
  expect(say({ mode: "flight", stage: "entry", control: "auto" } as Partial<FlightPhase>, "glider")).toContain("take the controls");
  expect(say({ mode: "landed" }, null)).toContain("automatic take-off");
});

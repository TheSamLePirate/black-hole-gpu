// The Space Shuttle's entry guidance (src/shuttle/entry-guidance.ts: NASA TM-81093's equations) and the entries it flies, by the orbiter's
// own aerodynamics: from 122 km to Mach 2.5 on the terminal area's circle, its load, its heat and its S-turns as the orbiter's.
import { describe, expect, test } from "bun:test";
import type { AeroOut, V3 } from "../src/aero";
import { type EntryCraft, type EntryEnv, type EntryState, predictEntry } from "../src/entry";
import { solarBody } from "../src/system/solar";
import { entryAlpha, V_TAEM } from "../src/shuttle/entry-guidance";
import {
  entryBrake,
  entryWay,
  flyEntry,
  forecast,
  planShuttleDeorbit,
  type RunwayAim,
  SHUTTLE_REACH,
  ShuttleEntryLaw,
} from "../src/shuttle/entry-law";
import { add } from "../src/math/vec3";
import { HAC } from "../src/shuttle/taem";
import { VESSELS } from "../src/vessels";

const mu = 3.986004418e14,
  R = 6371e3,
  W = 7.2921159e-5,
  D = Math.PI / 180;
const rot = (p: V3, a: number): V3 => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];
const earth: EntryEnv = {
  R,
  atm: solarBody("earth")!.atmosphere!,
  gravity: (x) => {
    const r = Math.hypot(...x);
    const k = -mu / (r * r * r);
    return [x[0] * k, x[1] * k, x[2] * k];
  },
  ground: (x) => [-W * x[1], W * x[0], 0],
  carry: (p, dt) => rot(p, W * dt),
};
const craft: EntryCraft = { aero: VESSELS.shuttle.aero, mass: 90e3, alpha: 40 * D };
/** the entry interface: 122 km up over the equator, eastwards, 7.86 km/s in space, 1.35° down */
const start: EntryState = (() => {
  const g = -1.35 * D;
  return { x: [R + 121.9e3, 0, 0], v: [7860 * Math.sin(g), 7860 * Math.cos(g), 0] };
})();
/** a place `down` m along the equator and `across` m north of it, its runway heading `psi`° from the track, now */
const runway = (down: number, across: number, psi = 0): RunwayAim => {
  const at = (d: number, a: number): V3 => [
    R * Math.cos(a / R) * Math.cos(d / R),
    R * Math.cos(a / R) * Math.sin(d / R),
    R * Math.sin(a / R),
  ];
  return { p: at(down, across), ahead: at(down + 1e4 * Math.cos(psi * D), across - 1e4 * Math.sin(psi * D)) };
};
const enter = (aim: RunwayAim | null, canned = false) => {
  const law = new ShuttleEntryLaw(canned);
  const phases: string[] = [];
  const log: { t: number; h: number; ve: number; drag: number; dref: number; bank: number; range: number; delaz: number; ph: string }[] =
    [];
  const r = predictEntry(earth, craft, start, () => 0, {
    handoverV: V_TAEM,
    tMax: 4000,
    fly: (t, x, v, out: AeroOut | null, h) => {
      const g = earth.ground(x);
      const va: V3 = [v[0] - g[0], v[1] - g[1], v[2] - g[2]];
      const now = aim && { p: earth.carry(aim.p, t), ahead: earth.carry(aim.ahead, t) };
      const u = law.step({ t, x, va, v, h, out, mass: craft.mass }, now);
      const ph = law.cmd!.phase;
      if (phases.at(-1) !== ph) phases.push(ph);
      log.push({
        t,
        h,
        ve: Math.hypot(...va),
        drag: (out?.D ?? 0) / craft.mass,
        dref: law.cmd!.dref,
        bank: u.bank / D,
        range: law.range,
        delaz: law.delaz / D,
        ph,
      });
      return u;
    },
  });
  if (process.env.TRACE)
    for (const q of log.filter((_, i) => i % 40 === 0))
      console.log(
        `t ${q.t.toFixed(0)} ${q.ph} h ${(q.h / 1e3).toFixed(1)} V ${q.ve.toFixed(0)} D ${q.drag.toFixed(2)}/${q.dref.toFixed(2)} bank ${q.bank.toFixed(0)} range ${(q.range / 1e3).toFixed(0)} az ${q.delaz.toFixed(1)}`,
      );
  return { r, law, phases, log };
};

describe("the angle of attack's programme", () => {
  test("40° above Mach 14, 14° to 15° at Mach 2.5, no step between its pieces", () => {
    expect(entryAlpha(7000) / D).toBe(40);
    expect(entryAlpha(V_TAEM) / D).toBeWithin(13, 16);
    for (let v = 700; v < 7000; v += 1) expect(Math.abs(entryAlpha(v + 1) - entryAlpha(v)) / D).toBeLessThan(0.03);
  });
});

describe("the way round the cone", () => {
  test("straight in: the distance to the threshold; the course's error is the turn to it", () => {
    const aim = runway(1000e3, 0);
    const g = entryWay([R, 0, 0], [0, 7000, 0], aim, { side: 1, start: HAC.far, turns: 0 });
    expect(g.range).toBeWithin(999e3, 1003e3);
    expect(Math.abs(g.delaz)).toBeLessThan(0.02);
    // (heading 10° to the right of it — south of east —: the cone to the left)
    const h = entryWay([R, 0, 0], [0, 7000 * Math.cos(10 * D), -7000 * Math.sin(10 * D)], aim, { side: 1, start: HAC.far, turns: 0 });
    expect(h.delaz / D).toBeWithin(9, 11);
  });
});

describe("entries", () => {
  const nominal = enter(null, true);
  test("the nominal: its phases in order, as far as the orbiter's 7 500 to 8 500 km", () => {
    if (process.env.TRACE)
      console.log(nominal.phases.join(" "), nominal.r.t, nominal.r.gPeak, nominal.r.heatPeak / 1e4, nominal.r.shieldPeak);
    expect(nominal.r.handover).toBe(true);
    expect(nominal.phases).toEqual(["preentry", "temperature", "equilibrium", "constant", "transition"]);
  });
  const CASES: [string, number, number, number][] = [
    ["straight ahead", 7900e3, 0, 0],
    ["600 km further", 8500e3, 0, 90],
    ["500 km short", 7400e3, 0, 180],
    ["700 km to the left", 7800e3, 700e3, 45],
    ["1 000 km to the right", 7700e3, -1000e3, -60],
  ];
  for (const [name, down, across, psi] of CASES)
    test(`a runway ${name}: handed over on the way to its cone`, () => {
      const { r, law, log } = enter(runway(down, across, psi));
      const q = log.at(-1)!;
      if (process.env.TRACE)
        console.log(
          name,
          "end range",
          (q.range / 1e3).toFixed(1),
          "az",
          q.delaz.toFixed(1),
          "h",
          (q.h / 1e3).toFixed(1),
          "g",
          r.gPeak.toFixed(2),
          "K",
          r.shieldPeak.toFixed(0),
          "W",
          (r.heatPeak / 1e4).toFixed(0),
          "rev",
          law.guid.reversals,
          "t",
          r.t.toFixed(0),
        );
      expect(r.handover).toBe(true);
      // (NASA's terminal area interface: 25 km up, 90 to 110 km of way left, the cone ahead)
      expect(q.range).toBeWithin(85e3, 110e3);
      expect(q.h).toBeWithin(22e3, 28e3);
      expect(Math.abs(q.delaz)).toBeLessThan(18);
      expect(r.gPeak).toBeLessThan(2);
      expect(r.shieldPeak).toBeWithin(1500, craft.aero.shield!.tMax);
      expect(law.guid.reversals).toBeWithin(2, 9);
      // (the drag held on its reference from the pull-out's end to the hand-over)
      for (const p of log.filter((p) => p.ve < 6800 && p.ve > 1000)) expect(Math.abs(p.drag / p.dref - 1)).toBeLessThan(0.35);
    }, 60_000);
  test("the negative witness: its sides never changed, the entry ends far aside", () => {
    const aim = runway(7900e3, 0);
    const law = new ShuttleEntryLaw();
    const r = predictEntry(earth, craft, start, () => 0, {
      handoverV: V_TAEM,
      fly: (t, x, v, out, h) => {
        const g = earth.ground(x);
        const va: V3 = [v[0] - g[0], v[1] - g[1], v[2] - g[2]];
        const u = law.step({ t, x, va, v, h, out, mass: craft.mass }, { p: earth.carry(aim.p, t), ahead: earth.carry(aim.ahead, t) });
        return { alpha: u.alpha, bank: Math.abs(u.bank) };
      },
    });
    const p = earth.carry(aim.p, r.t);
    const d = R * Math.acos((p[0] * r.end.x[0] + p[1] * r.end.x[1] + p[2] * r.end.x[2]) / (Math.hypot(...p) * Math.hypot(...r.end.x)));
    expect(d).toBeGreaterThan(400e3);
  }, 60_000);
});

describe("the deorbit planned with its own entry", () => {
  const orbit = (km: number, inc: number): EntryState => {
    const r = R + km * 1e3,
      v = Math.sqrt(mu / r);
    return { x: [r, 0, 0], v: [0, v * Math.cos(inc * D), v * Math.sin(inc * D)] };
  };
  /** the coast to the burn (leapfrog, 1 s), the burn against the motion over the ground */
  const burnt = (s: EntryState, t: number, dv: number): EntryState => {
    let { x, v } = s;
    for (let i = 0; i < t; i++) {
      const h = Math.min(1, t - i);
      v = add(v, earth.gravity(x, v), h / 2) as V3;
      x = add(x, v, h) as V3;
      v = add(v, earth.gravity(x, v), h / 2) as V3;
    }
    const va = add(v, earth.ground(x), -1);
    return { x, v: add(v, va, -dv / Math.hypot(...va)) as V3 };
  };
  for (const [km, inc, lat, lon] of [
    [280, 51.6, 35, 80],
    [400, 51.6, 28, -120],
    [560, 28.5, 28, 10],
  ] as const)
    test(`from ${km} km at ${inc}°: its guidance brings it to the runway's terminal area`, () => {
      const at = (d: number): V3 => [
        R * Math.cos((lat + d) * D) * Math.cos(lon * D),
        R * Math.cos((lat + d) * D) * Math.sin(lon * D),
        R * Math.sin((lat + d) * D),
      ];
      const aim: RunwayAim = { p: at(0), ahead: at(0.09) };
      const s0 = orbit(km, inc);
      const plan = planShuttleDeorbit(earth, craft, s0, aim)!;
      expect(plan).not.toBeNull();
      expect(plan.trim).toBeNull();
      expect(plan.dv).toBeWithin(80, 200);
      expect(Math.abs(plan.miss.across)).toBeLessThan(SHUTTLE_REACH);
      const law = new ShuttleEntryLaw();
      const r = flyEntry(earth, craft, burnt(s0, plan.t, plan.dv), aim, law, { t0: plan.t });
      expect(r.handover).toBe(true);
      expect(law.range).toBeWithin(85e3, 110e3);
      expect(r.gPeak).toBeLessThan(2);
      // (a law taken up where it was, as the planner's worker does: the same end)
      const half = new ShuttleEntryLaw();
      let mid: { t: number; s: EntryState; f: ReturnType<ShuttleEntryLaw["fields"]> } | null = null;
      const b = burnt(s0, plan.t, plan.dv);
      const whole = predictEntry(earth, craft, b, () => 0, {
        handoverV: V_TAEM,
        tMax: 8000,
        fly: (t, x, v, out, h) => {
          const u = half.step(
            { t, x, va: add(v, earth.ground(x), -1) as V3, v, h, out, mass: craft.mass },
            { p: earth.carry(aim.p, plan.t + t), ahead: earth.carry(aim.ahead, plan.t + t) },
          );
          if (!mid && h < 70e3) mid = { t, s: { x, v }, f: half.fields() };
          return u;
        },
      });
      const now = { p: earth.carry(aim.p, plan.t + mid!.t), ahead: earth.carry(aim.ahead, plan.t + mid!.t) };
      const F = forecast(earth, craft, mid!.s, now, mid!.f, mid!.t);
      const e = F.path.at(-1)!;
      expect(Math.hypot(...(add(e, whole.end.x, -1) as V3))).toBeLessThan(5e3);
      expect(Math.abs(mid!.t + F.t - whole.t)).toBeLessThan(10);
      expect(F.miss.dist).toBeLessThan(10e3);
    }, 60_000);
  test("the speed brake's schedule: shut to Mach 10, 81 % at Mach 6, 65 % at Mach 2.5", () => {
    expect(entryBrake(3100)).toBe(0);
    expect(entryBrake(2000)).toBeCloseTo(0.81, 6);
    expect(entryBrake(V_TAEM)).toBeCloseTo(0.65, 6);
  });
  test("the margin before a reversal: none left past the deadband on the bank's far side", () => {
    const law = new ShuttleEntryLaw();
    law.cmd = { phase: "constant", alpha: 0, bank: 1, dref: 1, hdotRef: 0 };
    law.delaz = 5 * D;
    expect(law.margin(4000) / D).toBeWithin(5, 13);
    law.delaz = 20 * D;
    expect(law.margin(4000)).toBeLessThan(0);
    law.cmd.bank = -1;
    expect(law.margin(4000) / D).toBeGreaterThan(25);
  });
});

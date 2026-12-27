import { describe, expect, test } from "bun:test";
import {
  type Flame,
  flameExposure,
  flameGive,
  flameLight,
  flameShape,
  FLOOD_LUX,
  type FxInput,
  LaunchFx,
  LC39_FLOW,
  MAX_PUFFS,
  MAX_TRAIL,
  puffAt,
  trailAt,
  windAloft,
} from "../src/launch/fx";
import { MLP, type V3 } from "../src/launch/layout";
import { LEAN_MOST, leaned, STACK, STACK_FOOT, stackLean } from "../src/launch/parts";

// A launch's effects without a screen (docs/PLAN-NAVETTE-HELICOPTERES.md N6c, N6d — src/launch/fx.ts): what is born of the flames, where it
// goes, that a frame of any length gives the same cloud, that it ends; the flames' light, what a camera exposes for; the stack's lean.

const ground = () => -14;
const down: V3 = [0, 0, -1];
const srb = (u: number, level = 1): Flame[] => [-6.35, 6.35].map((e) => ({ at: [e, 4, u], dir: down, r: 1.9, level, kind: "srb" }));
const ssme = (u: number, level = 1): Flame[] => [-2, 0, 2].map((e) => ({ at: [e, -4, u], dir: down, r: 1.2, level, kind: "ssme" }));
const input = (t: number, o: Partial<FxInput> = {}): FxInput => ({
  t,
  standing: true,
  deluge: false,
  sparks: false,
  flames: [...ssme(19), ...srb(19)],
  wind: [3, -2, 0],
  air: 1,
  ...o,
});
/** `s` seconds in frames of `dt`, the vehicle climbing at 12 m/s² from `rise` on */
const run = (s: number, dt: number, o: (t: number) => Partial<FxInput> = () => ({}), fx = new LaunchFx(LC39_FLOW, ground)) => {
  const n = Math.round(s / dt);
  const t0 = Math.max(fx.t, 0);
  for (let i = 1; i <= n; i++) fx.step(input(t0 + i * dt, o(t0 + i * dt)), dt);
  return fx;
};
const climb = (t: number): Partial<FxInput> => {
  const u = 19 + 6 * t * t;
  return { standing: false, flames: [...ssme(u), ...srb(u)] };
};

describe("the smoke about the pad", () => {
  test("the same cloud whatever the frames: 0.1 s or 1/60 s", () => {
    const [a, b] = [run(4, 0.1), run(4, 1 / 60)];
    expect(a.puffs.length).toBeGreaterThan(200);
    expect(Math.abs(a.puffs.length - b.puffs.length)).toBeLessThanOrEqual(6);
    a.puffs.slice(0, 200).forEach((q, i) => {
      const p = b.puffs[i]!;
      expect(Math.abs(q.born - p.born)).toBeLessThan(0.051);
      q.at.forEach((x, k) => expect(x).toBeCloseTo(p.at[k]!, 6));
      q.v.forEach((x, k) => expect(x).toBeCloseTo(p.v[k]!, 6));
    });
  });
  test("the boosters' goes north out of the trench, the main engines' south", () => {
    const at = (flames: Flame[]) => {
      const fx = run(3, 0.05, () => ({ flames }));
      const P = fx.puffs.map((q) => puffAt(q, fx.t, [0, 0, 0], ground)!).filter(Boolean);
      return P.reduce((a, p) => a + p.p[1], 0) / P.length;
    };
    expect(at(srb(19))).toBeGreaterThan(40);
    expect(at(ssme(19))).toBeLessThan(-40);
  });
  test("nothing of engines shut down, nor of a flame that does not point at the pad", () => {
    expect(run(2, 0.05, () => ({ flames: [...srb(19, 0), ...ssme(19, 0)] })).puffs).toEqual([]);
    expect(run(2, 0.05, () => ({ flames: srb(19).map((f) => ({ ...f, dir: [1, 0, 0] as V3 })) })).puffs).toEqual([]);
    expect(run(2, 0.05, () => ({ flames: srb(900) })).puffs).toEqual([]);
  });
  test("a puff: never under the ground, wider and thinner with age, carried by the wind, gone at its end", () => {
    const fx = run(2, 0.05);
    for (const q of fx.puffs.slice(0, 80)) {
      const all = [1, 5, 20, 40].map((a) => puffAt(q, q.born + a, [6, 0, 0], ground)).filter((p) => p !== null);
      all.forEach((p, i) => {
        expect(p.p[2]).toBeGreaterThanOrEqual(ground() + 0.5 * p.r - 1e-9);
        if (i) expect(p.r).toBeGreaterThan(all[i - 1]!.r);
        if (i) expect(p.sig).toBeLessThan(all[i - 1]!.sig);
      });
      const still = puffAt(q, q.born + 20, [0, 0, 0], ground)!,
        blown = puffAt(q, q.born + 20, [6, 0, 0], ground)!;
      expect(blown.p[0] - still.p[0]).toBeGreaterThan(80);
      expect(puffAt(q, q.born - 0.01, [0, 0, 0], ground)).toBeNull();
      expect(puffAt(q, q.born + q.life + 0.01, [0, 0, 0], ground)).toBeNull();
    }
  });
  test("no more of them than there is room for, the oldest let go; all of it over in the end", () => {
    const fx = run(120, 0.1, (t) => (t < 100 ? {} : climb(t - 100)));
    expect(fx.puffs.length).toBeLessThanOrEqual(MAX_PUFFS);
    expect(fx.trail.length).toBeLessThanOrEqual(MAX_TRAIL);
    expect(fx.puffs.at(-1)!.born).toBeGreaterThan(fx.puffs[0]!.born);
    expect(fx.still).toBe(false);
    run(300, 0.5, () => ({ flames: [] }), fx);
    expect(fx.still).toBe(true);
    fx.clear();
    expect(fx).toMatchObject({ puffs: [], trail: [], water: null, spark: null, input: null });
  });
});

describe("the trail", () => {
  test("a point every few metres of the way, whatever the frames; it starts above the pad's own cloud", () => {
    for (const dt of [1 / 60, 0.5]) {
      const fx = run(20, dt, climb);
      const T = fx.trail;
      expect(T.length).toBeGreaterThan(100);
      T.forEach((q, i) => {
        expect(q.p[2]).toBeGreaterThan(ground() + 10);
        if (!i) return;
        expect(q.s).toBeGreaterThan(T[i - 1]!.s);
        expect(q.born).toBeGreaterThanOrEqual(T[i - 1]!.born);
        expect(q.s - T[i - 1]!.s).toBeLessThan(15);
      });
      expect(T.at(-1)!.s).toBeCloseTo(T.at(-1)!.p[2] - T[0]!.p[2], 0);
      const shown = fx.trailNow(120);
      expect(shown.length).toBeLessThanOrEqual(120);
      expect(shown.length).toBeGreaterThan(20);
    }
  });
  test("none from the main engines alone; wider and thinner with age, and in thin air", () => {
    expect(run(10, 0.1, (t) => ({ ...climb(t), flames: ssme(19 + 6 * t * t) })).trail).toEqual([]);
    const q = { p: [0, 0, 0] as V3, born: 0, s: 0, k: 1, air: 1 };
    expect(trailAt(q, 60).r).toBeGreaterThan(trailAt(q, 5).r);
    expect(trailAt(q, 60).sig).toBeLessThan(trailAt(q, 5).sig);
    expect(trailAt({ ...q, air: 0.1 }, 5).r).toBeGreaterThan(2 * trailAt(q, 5).r);
    expect(trailAt(q, 400).sig).toBe(0);
  });
  test("the wind aloft: as measured at 10 m, then stronger, veering to the right", () => {
    expect(windAloft([0, 5, 0], 10)[1]).toBeCloseTo(5, 1);
    const w = windAloft([0, 5, 0], 1500);
    expect(Math.hypot(...w)).toBeGreaterThan(8);
    expect(w[0]).toBeGreaterThan(0);
  });
});

describe("the water, the sparks, the ice", () => {
  test("opened and shut by the count; what falls off the tank, at the first engine", () => {
    const fx = run(1, 0.1, () => ({ flames: [], deluge: true, sparks: true }));
    expect(fx.water).toEqual({ from: 0.1, to: null });
    expect(fx.spark).toEqual({ from: 0.1, to: null });
    expect(fx.puffs.length).toBeGreaterThan(0);
    expect(fx.shaken).toBeNull();
    run(1, 0.1, () => ({ flames: ssme(19) }), fx);
    expect(fx.water!.to).toBeCloseTo(1.1, 6);
    expect(fx.shaken).toBeCloseTo(1.1, 6);
    expect(fx.foot).toBe(19);
    run(5, 0.1, () => ({ flames: ssme(19) }), fx);
    expect(fx.water).toBeNull();
    expect(fx.spark).toBeNull();
    run(0.1, 0.1, () => ({ flames: [] }), fx);
    expect(fx.shaken).toBeNull();
  });
});

describe("the flames' light", () => {
  test("a flame: longer and wider in thin air; a booster's a hundred times a main engine's", () => {
    const [f] = srb(19);
    expect(flameShape(f!, 0.05).len).toBeGreaterThan(flameShape(f!, 1).len);
    expect(flameShape(f!, 0.05).r1).toBeGreaterThan(3 * flameShape(f!, 1).r1);
    expect(flameLight(f!, 1) / flameLight(ssme(19)[0]!, 1)).toBeGreaterThan(50);
    expect(flameLight({ ...f!, level: 0 }, 1)).toBe(0);
  });
  test("out of the trench's mouth and the deck's holes while the vehicle stands, from the flames alone once it is gone", () => {
    const north = (fx: LaunchFx) => fx.lights().some((l) => l[1] > 60);
    const fx = run(1, 0.1);
    expect(north(fx)).toBe(true);
    expect(fx.lights().length).toBeLessThanOrEqual(8);
    fx.lights().forEach((l, i, a) => i && expect(l[3]).toBeLessThanOrEqual(a[i - 1]![3]));
    expect(north(run(1, 0.1, () => ({ flames: ssme(19) })))).toBe(false);
    expect(north(run(1, 0.1, () => ({ flames: srb(MLP.top + 120), standing: false })))).toBe(false);
    expect(new LaunchFx(LC39_FLOW, ground).lights()).toEqual([]);
  });
  test("a camera looking at them exposes for them, less from far off; looking elsewhere, or at engines shut down, not at all", () => {
    const F = srb(100);
    const near = flameExposure(F, 1, [600, 0, 60], [-1, 0, 0]);
    expect(near).toBeGreaterThan(4000);
    expect(flameExposure(F, 1, [600, 0, 60], [1, 0, 0])).toBe(0);
    expect(flameExposure(srb(100, 0), 1, [600, 0, 60], [-1, 0, 0])).toBe(0);
    expect(flameExposure(F, 1, [40_000, 0, 60], [-1, 0, 0])).toBeLessThan(near / 50);
    expect(flameExposure([], 1, [600, 0, 60], [-1, 0, 0], FLOOD_LUX)).toBeCloseTo(200, 0);
    expect(flameExposure([], 1, [600, 0, 60], [1, 0, 0], FLOOD_LUX)).toBe(0);
  });
  test("let burn less and less by day, held to five stops by night, no step between", () => {
    expect([1, 0.03].map(flameGive)).toEqual([1.6, 1.6]);
    expect(flameGive(3e-5)).toBeCloseTo(40, 9);
    expect(flameGive(0)).toBeCloseTo(40, 9);
    // (sunrise, 400 lux: two stops)
    expect(flameGive(4e-3)).toBeGreaterThan(3.5);
    expect(flameGive(4e-3)).toBeLessThan(5);
    for (let e = -6; e < 0; e += 0.01) expect(flameGive(10 ** e) / flameGive(10 ** (e + 0.01))).toBeLessThan(1.02);
  });
});

describe("the stack's lean at the ignition", () => {
  test("none before, none at the release, 0.65 m at its nose in between, towards the tank", () => {
    expect([-3, 0, 6.6, 9].map((s) => stackLean(s, 6.6))).toEqual([0, 0, 0, 0]);
    const all = Array.from({ length: 660 }, (_, i) => stackLean(i / 100, 6.6));
    const top = Math.max(...all);
    expect(top).toBeGreaterThan(0.95 * LEAN_MOST);
    expect(top).toBeLessThan(1.08 * LEAN_MOST);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
    // (no jump from a hundredth of a second to the next)
    all.forEach((x, i) => i && expect(Math.abs(x - all[i - 1]!)).toBeLessThan(2e-4));
    // the tank's tip, 56 m over the boosters' feet
    const tip = [0, -10, 56 - STACK_FOOT];
    const q = leaned(tip, LEAN_MOST);
    expect(tip[1]! - q[1]).toBeGreaterThan(0.6);
    expect(tip[1]! - q[1]).toBeLessThan(0.7);
  });
  test("a turn about the boosters' feet: they stay, nothing is stretched, a direction only turns", () => {
    const foot = [6.35, STACK[1]!.at[1], -STACK_FOOT];
    leaned(foot, 0.01).forEach((x, i) => expect(x).toBeCloseTo(foot[i]!, 9));
    const [a, b] = [leaned([1, 2, 3], 0.01), leaned([4, -6, 30], 0.01)];
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeCloseTo(Math.hypot(3, 8, 27), 9);
    expect(Math.hypot(...leaned([0, 0, 1], 0.01, true))).toBeCloseTo(1, 12);
    leaned([5, 6, 7], 0).forEach((x, i) => expect(x).toBeCloseTo(5 + i, 12));
  });
});

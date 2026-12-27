// The Space Shuttle's terminal guidance (src/shuttle/taem.ts), pure: its nominal descent whole, its circles' geometry, the way chosen by the
// energy, its speed brake. The flights: tests/shuttle-glide.test.ts.
import { describe, expect, test } from "bun:test";
import { HAC, newTaem, nominal, SHUTTLE_LANDING, shuttleProfile, type TaemIn, taemStep, wayFor, wayFrom } from "../src/shuttle/taem";

const at = (o: Partial<TaemIn>): TaemIn => {
  const h = o.h ?? 12e3;
  return { along: -40e3, across: 0, h, agl: h, chi: 0, gam: -0.3, speed: 280, air: 280, eas: 135, mach: 0.93, dt: 1 / 30, ...o };
};

describe("the nominal descent", () => {
  test("continuous, its slope its height's own, its energy rising with the way left", () => {
    for (let s = 200; s < 160e3; s += 100) {
      const a = nominal(s),
        b = nominal(s + 100);
      expect(b.h - a.h).toBeWithin(-1e-6, 60);
      expect(Math.abs((b.h - a.h) / 100 - (a.slope + b.slope) / 2)).toBeLessThan(0.01);
      if (s > 5e3) expect(b.e).toBeGreaterThan(a.e);
    }
  });
  test("the real one's marks: 25 km up at 110 km and Mach 2.5, the 20° slope aimed 2.2 km short, the touchdown 760 m in", () => {
    expect(nominal(110e3).h).toBeWithin(23e3, 27e3);
    expect(nominal(110e3).v).toBeWithin(700, 780);
    expect(shuttleProfile(-10e3).aim).toBeWithin(-2400, -2100);
    expect((Math.atan(-shuttleProfile(-10e3).slope) * 180) / Math.PI).toBeCloseTo(20, 1);
    expect(shuttleProfile(SHUTTLE_LANDING.td).h).toBe(0);
  });
  test("the way an energy is worth: the nominal's, read back", () => {
    for (const s of [20e3, 45e3, 110e3]) expect(wayFor(nominal(s).e)).toBeCloseTo(s, -1);
  });
});

describe("the alignment cone", () => {
  test("on the axis at its start, heading down it: nothing left to turn; a half turn before, its arc left", () => {
    for (const side of [1, -1] as const) {
      const w = { side, start: HAC.far, turns: 0 as const };
      const end = wayFrom(w, { along: -HAC.far, across: 0, chi: 0, speed: 200 }, true);
      expect(Math.min(end.psi, 2 * Math.PI - end.psi)).toBeLessThan(1e-6);
      const half = wayFrom(w, { along: -HAC.far, across: side * 2 * HAC.r, chi: Math.PI, speed: 200 }, true);
      expect(half.psi).toBeCloseTo(Math.PI, 6);
      expect(half.toGo).toBeWithin(HAC.far + Math.PI * HAC.r, HAC.far + Math.PI * HAC.r + 1500);
    }
  });
  test("straight at its tangent from outside: the course to it, then along the circle", () => {
    // (80 km before the runway on the axis: all but straight in, whichever side)
    for (const side of [1, -1] as const) {
      const g = wayFrom({ side, start: HAC.far, turns: 0 }, { along: -80e3, across: 0, chi: 0, speed: 600 });
      expect(Math.abs(g.course)).toBeLessThan(0.01);
      expect(g.toGo).toBeWithin(79e3, 82e3);
    }
  });
  test("the energy chooses: a whole turn more with 25 km too much, the shorter side with too little", () => {
    // (35 km before the runway: 36 to fly straight in, some 75 round the circle)
    const go = (h: number) => taemStep(newTaem(), at({ along: -35e3, across: 3e3, h, agl: h, mach: 1.4, speed: 420, air: 420 })).toGo;
    expect(go(24e3)).toBeWithin(65e3, 85e3);
    expect(go(8e3)).toBeWithin(35e3, 40e3);
    // (heading back past the runway: short of energy, the circle on the craft's own side)
    const poor = newTaem();
    taemStep(poor, at({ along: 5e3, across: 9e3, chi: Math.PI, h: 7e3, agl: 7e3, speed: 230, air: 230 }));
    expect(poor.way).toMatchObject({ side: 1, turns: 0 });
  });
  test("the speed brake: out with energy to lose, shut without", () => {
    const g = (h: number) => taemStep(newTaem(), at({ along: -40e3, across: 0, h, agl: h })).brake;
    expect(g(19e3)).toBe(1);
    expect(g(9e3)).toBe(0);
  });
  test("on the final: down the slope, the wings level on the axis, the bank back to it from beside", () => {
    const R = newTaem();
    const o = taemStep(R, at({ along: -9e3, h: shuttleProfile(-9e3).h, agl: 3e3, speed: 175, air: 175, eas: 155, mach: 0.5 }));
    expect(o.leg).toBe("final");
    expect(Math.abs(o.bank)).toBeLessThan(0.01);
    expect((o.gRef * 180) / Math.PI).toBeCloseTo(-20, 0);
    expect(taemStep(R, at({ along: -9e3, across: 300, h: 2.9e3, agl: 2.9e3 })).bank).toBeLessThan(-0.1);
  });
});

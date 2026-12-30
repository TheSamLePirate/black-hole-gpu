import { afterEach, describe, expect, test } from "bun:test";
import { secondsPerM } from "../src/clock";
import type { CameraController } from "../src/controls";
import { abortRefused, acrossTo, returnStep } from "../src/controller/aborts";
import { type Ascent, place } from "../src/controller/ascent";
import { fleet } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { MASS } from "../src/shuttle/ascent";
import { fullStack, stackPush } from "../src/shuttle/stack";
import { ourState } from "../src/system/our-side";
import { groundVelocity } from "../src/system/our-surface";
import { C_MPS, M_METRES } from "../src/units";
import { flight, resetFlights } from "./helpers/flight";

// The Space Shuttle's climb, rule by rule (src/controller/ascent.ts, aborts.ts): what its guidance chooses with one engine, with none, what is let
// go and who has it then, what each way back refuses. No climb is flown here: she is put where each rule asks its question. The climbs themselves:
// shuttle-launch-flight.test.ts, shuttle-aborts.test.ts, shuttle-aborts-landing.test.ts.

afterEach(resetFlights);
// biome-ignore lint/suspicious/noExplicitAny: the controller's own fields, written as they are
type Any = Record<string, any>;

/** The Shuttle at `h` m over the ocean east of Kennedy, flown due east at `v` m/s (inertial), climbing `vr`: the boosters gone, `tank` kg left. */
function aloft(o: { v?: number; vr?: number; h?: number; tank?: number; lon?: number } = {}) {
  const { v = 5000, vr = 60, h = 110e3, tank = 200e3, lon = -72 } = o;
  const g = ourGroundPose("earth", 28.6, lon, 0);
  const X = g.X.map((x, k) => x + (g.up[k]! * h) / M_METRES) as [number, number, number];
  const E = ourState("earth", 0);
  const turn = groundVelocity("earth", X, 0).map((x, k) => x - E.vel[k]!);
  const l = Math.hypot(...turn);
  const vel = E.vel.map((x, k) => x + ((turn[k]! / l) * v + g.up[k]! * vr) / C_MPS) as [number, number, number];
  const run = flight({ X, fwd: turn.map((x) => x / l), up: g.up, vel } as never, false, "shuttle");
  const { c } = run;
  const radio: string[] = [];
  c.onRadio = (m) => radio.push(m);
  if (!Number.isFinite(c.time)) c.time = c.nowTime();
  c.launchGoal = { altKm: 300, incDeg: 28.6 };
  c.ascentStart();
  run.msgs.length = 0;
  const A = c.ascent!;
  Object.assign(A, { t: 420, next: 0 });
  fleet.stack = { ...fullStack(), boost: null, tank };
  const heard = (x: RegExp) => radio.filter((m) => x.test(m)).length;
  return { ...run, c, any: c as unknown as Any, A, radio, heard };
}
/** the flight computer's frame with nothing burnt, `sec` seconds */
const burnt = (c: CameraController, sec: number) => c.ascentBurnt({ att: null, push: { F: 0, flow: 0 } as never, level: 0, rate: 0 }, sec);
const on = (A: Ascent) => ({ mode: A.abort?.mode ?? null, chosen: A.chosen });
const ONE = { out: { engine: 0, t: 300 }, out2: { engine: 1, t: 310 } };

describe("the climb begun", () => {
  test("away from the Earth: refused, nothing begun; its clock starts at the boosters' ignition", () => {
    const { c, any } = aloft();
    expect(c.orbiter.liftoff).toBeCloseTo(c.time * secondsPerM(c.s) - 0.3, 6);
    c.ascentEnd();
    any.ourNav = () => null;
    expect(c.ascentStart()).toMatch(/from the Earth/);
    expect([c.ascent, fleet.stack]).toEqual([null, null]);
    // (nor is anything let go from nowhere)
    const n = c.loose.length;
    expect(() => c.ascentDrop("shuttle-srb")).not.toThrow();
    expect(c.loose.length).toBe(n);
  });
});

describe("the guidance's look", () => {
  test("one engine left: enough for the orbit, said; for the low one it was on its way to, too; chosen once", () => {
    const w = aloft();
    Object.assign(w.A, ONE);
    w.c.ascentStep(1 / 30);
    expect([on(w.A), w.heard(/last engine takes you to your orbit/)]).toEqual([{ mode: null, chosen: true }, 1]);
    const low = aloft();
    low.c.ascentAbort("ato");
    Object.assign(low.A, { ...ONE, chosen: false });
    low.c.ascentStep(1 / 30);
    expect([on(low.A), low.heard(/last engine takes you there/)]).toEqual([{ mode: "ato", chosen: true }, 1]);
  });

  test("nothing left to one engine: the contingency; the speed come after all, out of it by itself", () => {
    const w = aloft({ v: 3000, tank: MASS.left + 30e3 });
    Object.assign(w.A, ONE);
    w.c.ascentStep(1 / 30);
    expect(on(w.A)).toEqual({ mode: "contingency", chosen: true });
    w.A.able = null;
    w.A.next = 0;
    w.c.ascentStep(1 / 30);
    // (looked at again every two seconds)
    expect(w.A.able).toMatchObject({ ato: false, tal: false });
    expect(w.A.next).toBeCloseTo(w.A.t + 2, 6);
    expect(on(w.A).mode).toBe("contingency");
    const fast = aloft();
    Object.assign(fast.A, { ...ONE, chosen: true, abort: { mode: "contingency", site: null, leg: "out", steer: fast.A.steer, from: 311 } });
    fast.c.ascentStep(1 / 30);
    expect(["ato", "tal"]).toContain(on(fast.A).mode as string);
  });

  test("late in the climb, one alone would do: across, then to the orbit, said by Houston once", () => {
    const w = aloft();
    w.c.ascentStep(1 / 30);
    expect([w.heard(/one alone would do/), w.heard(/single engine across/i), w.heard(/single engine press/i)]).toEqual([2, 1, 1]);
    w.A.next = 0;
    w.c.ascentStep(1 / 30);
    expect(w.heard(/one alone would do/)).toBe(2);
    // (its tank too light, even for two: nothing said of one)
    const slow = aloft({ tank: 100e3 });
    slow.c.ascentStep(1 / 30);
    expect(slow.heard(/one alone would do/)).toBe(0);
  });
});

describe("engines lost", () => {
  test("the second: one left, its way to be chosen anew; the third: cut, the glide alone — but under the boosters, not yet", () => {
    const w = aloft();
    w.A.chosen = true;
    w.c.ascentOut(0);
    w.A.chosen = true;
    w.c.ascentOut(1);
    expect([w.A.out2?.engine, w.A.chosen, w.heard(/second engine out/i)]).toEqual([1, false, 1]);
    w.A.now.peri = -1000;
    w.c.ascentOut(2);
    expect([w.A.cut, w.heard(/last engine lost/i), on(w.A).mode]).toEqual([w.A.t, 1, "contingency"]);

    const under = aloft();
    fleet.stack!.boost = 60;
    Object.assign(under.A, { ...ONE, t: 60 });
    under.A.now.peri = -1000;
    under.c.ascentOut(2);
    expect([under.A.cut, on(under.A).mode]).toEqual([60, null]);
    // (the boosters burnt out: no engine to go on with, the glide from there)
    under.A.t = 123.3;
    burnt(under.c, 0.5);
    expect([under.A.cut, on(under.A).mode]).toEqual([under.A.t, "contingency"]);
  });

  test("the boosters let go, the engines running: on with them; the crew's button, once", () => {
    const w = aloft();
    fleet.stack!.boost = 121;
    Object.assign(w.A, { t: 121, sep: "boosters" });
    w.A.now.peri = -1000;
    burnt(w.c, 0.1);
    expect([fleet.stack!.boost, w.A.sep, w.A.cut, on(w.A).mode]).toEqual([null, null, null, null]);
  });
});

describe("the tank let go", () => {
  const over = (set: (w: ReturnType<typeof aloft>) => void, o: Parameters<typeof aloft>[0] = {}) => {
    const w = aloft(o);
    w.A.cut = w.A.t;
    set(w);
    burnt(w.c, 60);
    expect(w.c.ascent).toBeNull();
    return w;
  };
  const site = { body: "earth", name: "Edwards", lat: 34.9, lon: -117.9, rwy: 220, elev: 700, runway: true };

  test("once around: its orbit made round, its runway kept for after; by hand, its runway alone", () => {
    const by = over((w) => Object.assign(w.A, { altKm: 195, abort: { mode: "aoa", site, leg: "out", steer: w.A.steer, from: 0 } }));
    expect([by.c.onceHome, by.c.entrySite]).toEqual([site, site] as never);
    expect(by.c.heightGoal).toEqual({ body: "earth", altKm: 195 });
    expect(["circularize", "node"]).toContain(by.c.pilot.auto);
    const hand = over((w) => {
      w.c.pilot.auto = "none";
      w.any.heightGoal = null;
      w.any.onceHome = site;
      Object.assign(w.A, { abort: { mode: "aoa", site, leg: "out", steer: w.A.steer, from: 0 } });
    });
    expect([hand.c.onceHome, hand.c.entrySite, hand.c.pilot.auto, hand.any.heightGoal]).toEqual([null, site, "none", null] as never);
  });

  test("bound for the station: on to it; for nowhere, or abandoned: no longer", () => {
    expect(over((w) => (w.A.to = "iss")).c.toStation).toBe(true);
    expect(over((w) => (w.c.toStation = true)).c.toStation).toBe(false);
  });

  test("two engines lost: the runway its glide reaches, or the sea — said", () => {
    const lost = (w: ReturnType<typeof aloft>) =>
      Object.assign(w.A, { ...ONE, abort: { mode: "contingency", site: null, leg: "out", steer: w.A.steer, from: 0 } });
    const sea = over(lost, { v: 2500, lon: -60 });
    expect([sea.heard(/bail out over the sea/), sea.c.entrySite?.name]).toEqual([1, "Open sea"]);
    expect(sea.c.pilot.auto).toBe("entry");
  });

  test("the crew's button, once the engines are cut: no longer asked after", () => {
    const w = aloft();
    Object.assign(w.A, { cut: w.A.t, sep: "tank" });
    burnt(w.c, 0.1);
    expect([w.c.ascent, w.A.sep]).toEqual([null, null]);
  });
});

describe("the ways back", () => {
  test("a contingency: no other way, but one the last look allows", () => {
    const { A } = aloft();
    const B = { ...A, abort: { mode: "contingency" }, able: { ato: true, tal: false, rtls: false, aoa: true, meco: false } } as never;
    expect(abortRefused(B, "tal", false)).toMatch(/no other way/i);
    expect(abortRefused(B, "ato", false)).toBeNull();
  });

  test("begun: the height aimed over its orbit forgotten", () => {
    const { c, A } = aloft();
    A.lift = 5000;
    c.ascentAbort("ato");
    expect(A.lift).toBe(0);
  });

  test("back to Kennedy: looked at when its time comes, every two seconds; the nose brought down in the last ones", () => {
    const { c, A } = aloft({ v: 2500, tank: 350e3, lon: -77 });
    c.ascentAbort("rtls");
    const p = place(c)!;
    const e = { power: 109, n: 2 as const };
    const step = (back: (d: number) => number) => returnStep(A, p, 480e3, 350e3, e as never, 10, 1 / 30, back);
    A.next = A.t;
    step(() => 2000);
    expect(A.next).toBe(A.t + 2);
    Object.assign(A.abort!, { leg: "back", down: undefined });
    A.next = A.t + 1;
    step(() => 5000);
    expect(A.abort!.down).toBeFalsy();
    // (the speed wanted back all but met)
    step(() => -5000);
    expect(A.abort!.down).toBe(true);
  });

  test("across the ocean: the runway nearest its plane; of two as near, the first of the list", () => {
    const { c, A } = aloft();
    const p = place(c)!;
    const best = acrossTo(p, A.N);
    const twin = { ...best.site, name: "twin" };
    expect(acrossTo(p, A.N, [best.site, twin]).site.name).toBe(best.site.name);
    expect(acrossTo(p, A.N, [twin, best.site]).site.name).toBe("twin");
  });

  test("nothing left to burn: no push, its way still a way", () => {
    expect(stackPush({ ...fullStack(), tank: 0, boost: null }, 0, 0, 0, [0, 0, 1])).toMatchObject({ F: 0, dir: [0, 0, 1] });
  });
});

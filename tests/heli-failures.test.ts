import { afterAll, describe, expect, test } from "bun:test";
import { heliApi } from "../src/heli/api";
import { HOIST, HOOK, LOADS } from "../src/heli/line";
import { BURNS, FAIL_IDS, FAILURES, freshSystems, helpOf, lampsOf, mayRun, setFailure, stepSystems } from "../src/heli/systems";
import { ourGroundPose } from "../src/game/place";
import { t, tf } from "../src/i18n";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

// H5 (docs/PLAN-NAVETTE-HELICOPTERES.md): the H145 in trouble and at work — what breaks, what it takes away, what puts it right; its engines
// started on their starter; its hook's load, its hoist, in the game (src/controller/heliflight.ts heliFail, heliLine).
const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND = 702;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});
const step = (S: ReturnType<typeof freshSystems>, s: number, o: Partial<Parameters<typeof stepSystems>[1]> = {}) => {
  for (let k = 0; k < s * 10; k++)
    stepSystems(S, { dt: 0.1, fuel: 360, drank: 0, engines: [true, true], torque: [0.6, 0.6], nr: 1, onGround: false, oat: 15, ...o });
  return S;
};

describe("what each failure takes away", () => {
  test("an engine, burning too long or flamed out; mended, it may run", () => {
    const S = freshSystems();
    setFailure(S, "engine1");
    expect([mayRun(S, 0), mayRun(S, 1)]).toEqual([false, true]);
    setFailure(S, "engine1", false);
    setFailure(S, "fire2");
    step(S, BURNS - 5);
    expect([S.fire, mayRun(S, 1)]).toEqual([[false, true], true]);
    step(S, 10);
    expect(mayRun(S, 1)).toBe(false);
    setFailure(S, "fire2", false);
    expect([S.fire[1], mayRun(S, 1)]).toEqual([false, true]);
  });
  test("a generator: the other feeds both buses; the two, the battery, its lamp", () => {
    const S = freshSystems();
    setFailure(S, "generator1");
    step(S, 5);
    expect([S.volts.gen[0] < 1, S.volts.bus[0] > 28]).toEqual([true, true]);
    const i = { engines: [true, true] as [boolean, boolean], nr: 1, onGround: false, held: true };
    expect(lampsOf(S, i).batt).toBe(false);
    setFailure(S, "generator2");
    step(S, 5);
    expect([lampsOf(S, i).batt, S.volts.bus[0]! < 25]).toEqual([true, true]);
  });
  test("the hydraulics: one is enough, none, the arms alone; the gearbox dry: its lamp within a quarter of a minute, hotter", () => {
    const S = freshSystems();
    setFailure(S, "hydraulics1");
    step(S, 5);
    expect([S.hyd[0] < 1, helpOf(S)]).toEqual([true, 1]);
    setFailure(S, "hydraulics2");
    step(S, 5);
    expect(helpOf(S)).toBeLessThan(0.05);
    setFailure(S, "gearbox");
    step(S, 15);
    expect(S.mgb.p).toBeLessThan(1);
    const was = S.mgb.t;
    step(S, 120);
    expect(S.mgb.t).toBeGreaterThan(was + 10);
  });
});

const flown = (air = true) => {
  resetFlights();
  setGroundRelief("earth", () => GROUND);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const R = flight({ ...g, landed: g.landed }, false, "f35");
  R.c.onJetStart = () => {};
  R.s.wind = 0;
  R.fly(0.1);
  const api = heliApi(R.c);
  api.fly();
  if (air) api.air({ ...EDWARDS, h: GROUND + 40, hdg: 90, speed: 0 });
  return { R, api, run: R.c.heliRun!, F: R.c.heliRun!.flight };
};

describe("its engines started", () => {
  test("on the starter some fifteen seconds, hotter than in flight; said; then it carries", () => {
    const { R, api, run } = flown(false);
    api.engine(1, false);
    R.fly(20);
    expect(run.sys.n1[0]).toBeLessThan(3);
    expect(api.engine(1, true)).toBe(tf("Engine {0} starting", 1));
    expect(api.state()!.engines[0]).toBe(false);
    let hot = 0,
      s = 0;
    for (; s < 40 && !api.state()!.engines[0]; s += 0.5) {
      R.fly(0.5);
      hot = Math.max(hot, run.sys.tot[0]!);
    }
    expect(s).toBeWithin(9, 25);
    expect(hot).toBeGreaterThan(650);
    expect(R.msgs).toContain(tf("Engine {0} running", 1));
    // (its switch off while it turns up: given up)
    api.engine(1, false);
    R.fly(20);
    api.switch("engine1", 2);
    R.fly(3);
    expect(api.switch("engine1", 0)).toContain("OFF");
    R.fly(30);
    expect(api.state()!.engines[0]).toBe(false);
  });
  test("no current, or broken: it will not start, said", () => {
    const { R, api } = flown(false);
    api.engine(1, false);
    api.engine(2, false);
    api.switch("battery", 0);
    R.fly(10);
    expect(api.engine(1, true)).toContain(tf("Engine {0}: no current for its starter", 1));
    api.switch("engine1", 0);
    api.switch("battery", 1);
    R.fly(0.2);
    api.fail("engine1");
    expect(api.engine(1, true)).toContain(tf("Engine {0} will not start", 1));
    api.fail("engine1", false);
    api.switch("engine1", 0);
    expect(api.engine(1, true)).toBe(tf("Engine {0} starting", 1));
  });
});

describe("in trouble, in the game", () => {
  test("each said by its name, listed, mended; none known by another; set down again: whole", () => {
    const { api, run } = flown();
    for (const id of FAIL_IDS) expect(api.fail(id)).toBe(tf("Failure: {0}", t(FAILURES[id])));
    expect(api.failures().every((f) => f.on)).toBe(true);
    expect(api.fail("tail", false)).toBe(tf("Mended: {0}", t(FAILURES.tail)));
    expect(run.sys.failed.tail).toBe(false);
    expect(api.fail("nothing" as never)).toBe(tf("No such failure: {0}", "nothing"));
    api.relaunch();
    expect(api.failures().some((f) => f.on)).toBe(false);
  });
  test("an engine out in the hover: the other carries it; the tail's drive broken: it turns to the right on itself", () => {
    const { R, api, F } = flown();
    api.fail("engine2");
    R.fly(6);
    const s = api.state()!;
    expect([s.engines, s.lost, Math.abs(s.climb) < 2.5]).toEqual([[true, false], null, true]);
    expect(R.msgs).toContain(tf("Engine {0} shut down", 2));
    api.fail("tail");
    R.fly(1.5);
    expect(F.state.w[2]!).toBeLessThan(-0.5);
  });
  test("its autopilot's computers: damped, said; asked for more: why not; a leak empties it; no hydraulics: heavy", () => {
    const { R, api, F } = flown();
    api.fail("autopilot");
    R.fly(0.1);
    expect(api.state()!.mode).toBe("sas");
    expect(api.mode("gtc")).toBe(t("Its autopilot computers have failed: damped at the best"));
    api.mode();
    api.mode();
    expect(["sas", "off"]).toContain(api.state()!.mode);
    api.fail("autopilot", false);
    api.mode("gtc");
    const was = F.state.fuel;
    api.fail("fuelLeak");
    R.fly(4);
    expect(was - F.state.fuel).toBeGreaterThan(0.95);
    api.fail("hydraulics1");
    api.fail("hydraulics2");
    R.fly(3);
    expect(F.helped).toBeLessThan(0.1);
  });
});

describe("what flies itself, in trouble", () => {
  test("both engines out: its way let go, said; lost: nothing held; its computers failed: no way taken", () => {
    const { R, api, F } = flown();
    api.go({ lat: EDWARDS.lat + 0.03, lon: EDWARDS.lon, name: "THERE" });
    R.fly(1);
    expect(api.state()!.go).not.toBeNull();
    api.engine(1, false);
    api.engine(2, false);
    R.fly(0.2);
    expect(api.state()!.go).toBeNull();
    expect(R.msgs).toContain(t("Autopilot off — both engines out"));
    api.air({ ...EDWARDS, h: GROUND + 300, speed: 40 });
    api.ap({ hdg: 90 });
    F.lost = "rotor";
    R.fly(0.1);
    expect(api.state()!.ap).toBeNull();
    api.relaunch();
    api.air({ ...EDWARDS, h: GROUND + 300, speed: 40 });
    api.fail("autopilot");
    R.fly(0.1);
    const why = t("Its autopilot computers have failed: damped at the best");
    expect([api.ap({ hdg: 90 }), api.go({ lat: 35, lon: -117.8 }), api.takeoff()]).toEqual([why, why, why]);
    expect([api.state()!.ap, api.state()!.go]).toEqual([null, null]);
  });
});

describe("at work", () => {
  test("a crate on the hook: lifted, let go, lying where it fell, taken again; the hook not armed, kept", () => {
    const { R, api, run } = flown();
    expect(api.hook()).toBe(t("The hook: a hover under 15 m, still"));
    expect(api.drop()).toBe(t("Nothing on the hook"));
    api.air({ ...EDWARDS, h: GROUND + 12, speed: 0 });
    expect(api.hook()).toContain(String(LOADS.crate.mass));
    expect(run.sys.sw.hook).toBe(1);
    expect(api.hook()).toBe(t("A load hangs from the hook already"));
    expect(api.hoist("out")).toBe(t("A load hangs from the hook already"));
    R.fly(1);
    api.ap({ crht: 25 });
    R.fly(15);
    const L = api.state()!.line!;
    expect([L.from, L.kind, L.down]).toEqual(["hook", "crate", false]);
    expect(L.pull).toBeGreaterThan(LOADS.crate.mass * 9);
    api.switch("hook", 0);
    expect(api.drop()).toBe(t("The hook is not armed: its switch first"));
    api.switch("hook", 1);
    expect(api.drop()).toBe(t("The load let go"));
    R.fly(8);
    const s = api.state()!;
    expect([s.line, s.lying.length, s.lying[0]!.kind]).toEqual([null, 1, "crate"]);
    expect(s.lying[0]!.h).toBeCloseTo(GROUND, 0);
    api.ap({ crht: 11 });
    R.fly(12);
    api.hook("bucket");
    // (the one lying there, not another)
    expect([api.state()!.line!.kind, api.state()!.lying.length]).toEqual(["crate", 0]);
  });
  test("too heavy: refused, by how much; too much of a pull: the sling breaks", () => {
    const { R, api, F } = flown();
    api.air({ ...EDWARDS, h: GROUND + 11, speed: 0 });
    F.load = 900;
    expect(api.hook("bucket")).toMatch(/\d/);
    expect(F.line).toBeNull();
    F.load = 260;
    api.hook("bucket");
    api.ap({ crht: 30 });
    R.fly(10);
    expect(F.line).not.toBeNull();
    F.line!.v = [0, 0, -60];
    R.fly(0.4);
    expect(R.msgs).toContain(t("The sling broke"));
  });
  test("the hoist: its door opened, the rescuer down to the ground, up, aboard; cut, it is no more", () => {
    const { R, api } = flown();
    const run = () => R.c.heliRun!;
    api.air({ ...EDWARDS, h: GROUND + 22, speed: 0 });
    expect(api.hoist("in")).toBe(t("The hoist's cable is not out"));
    api.relaunch();
    expect(api.hoist("out")).toBe(t("The hoist: in a hover, over 4 m"));
    api.air({ ...EDWARDS, h: GROUND + 22, speed: 0 });
    expect(api.hoist("stop")).toBe(t("The hoist's cable is not out"));
    expect(api.hoist("cut")).toBe(t("The hoist's cable is not out"));
    expect(api.hoist("sideways" as never)).toContain("sideways");
    expect(api.hoist("out")).toBe(t("The rescuer goes down on the hoist"));
    R.fly(4);
    expect(run().asked[3]).toBe(1);
    expect(api.hook()).toBe(t("The hoist's cable is out: the hook waits"));
    api.hoist("stop");
    const at = run().flight.line!.length;
    R.fly(2);
    expect(run().flight.line!.length).toBeCloseTo(at, 2);
    expect(at).toBeCloseTo(HOIST.stowed + 4, 0);
    api.hoist("out");
    R.fly(24);
    expect(api.state()!.line!.down).toBe(true);
    expect(api.state()!.agl).toBeWithin(18, 24);
    api.hoist("in");
    R.fly(40);
    expect(api.state()!.line).toBeNull();
    expect(R.msgs).toContain(t("The hoist is home, the rescuer aboard"));
    api.hoist("out");
    R.fly(5);
    api.hoist("cut");
    R.fly(5);
    expect([api.state()!.line, api.hoist("out"), run().sys.sw.cableCutter]).toEqual([null, t("The hoist's cable was cut"), 1] as never);
    api.air({ ...EDWARDS, h: GROUND + 200, speed: 45 });
    R.c.heliRun!.cut = false;
    expect(api.hoist("out")).toBe(t("The hoist: under 110 km/h only"));
    for (const k of ["battery", "generator1", "generator2"] as const) api.switch(k, 0);
    R.fly(4);
    expect(api.hoist("out")).toBe(t("The hoist: no current"));
    expect(HOOK.line).toBe(10);
  });
});

import { afterAll, describe, expect, test } from "bun:test";
import { heliApi } from "../src/heli/api";
import { HeliDeck, type HeliDeckState } from "../src/heli/deck";
import { freshPages, PAGES, pressKey, rangeStep, touchGtn } from "../src/heli/du/pages";
import { goStep, newGo } from "../src/heli/nav";
import { freshSystems, lampsOf, setSwitch, stepSystems, SWITCHES } from "../src/heli/systems";
import { ourGroundPose } from "../src/game/place";
import { t, tf } from "../src/i18n";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

// The H145's cockpit's controls (src/heli/deck.ts), each on what it must ask of the game and on nothing else — what the mutation bench
// (scripts/mutate.ts, domain heli) showed unseen: a knob, a key, a glass whose order is lost; its systems' slow figures; its switches' words.
const D = 180 / Math.PI;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});

const bench = (o: Partial<HeliDeckState> | null = {}) => {
  const asked: string[] = [];
  const said: string[] = [];
  const sys = freshSystems();
  const at: HeliDeckState = {
    ...{ sys, engines: [true, true], nr: 1, onGround: false, mode: "gtc", holds: { place: false }, ap: null },
    ...{ heading: 90, air: 40, alt: 600, agl: 300, blades: { collective: 0.5, fore: 0, left: 0 } },
  };
  Object.assign(at, o);
  const ask = (what: string) => (asked.push(what), `said ${what}`);
  let glass: { u: number; v: number } | null = null;
  const deck = new HeliDeck({
    now: () => (o ? at : null),
    switch: (id, v) => ask(`${id} ${v}`),
    fire: (k, b) => ask(`${b ? "bottle" : "fire"} ${k}`),
    ap: (a) => ask(`ap ${JSON.stringify(a, (_, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v))}`),
    mode: (m) => ask(`mode ${m ?? "next"}`),
    order: (w) => ask(`order ${w}`),
    light: () => void asked.push("light"),
    touched: () => glass,
    silence: () => void asked.push("silence"),
    say: (w) => void said.push(w),
    obc: (w) => void asked.push(`obc ${w}`),
  });
  /** what was asked and said since */
  const took = () => {
    const r = [asked.splice(0), said.splice(0)] as const;
    return r;
  };
  return {
    deck,
    at,
    took,
    call: (fn: string, ...args: (string | number)[]) => deck.call({ fn, args }),
    touch: (g: typeof glass) => void (glass = g),
  };
};
const both = (...w: string[]) => [w, w.map((x) => `said ${x}`)];

describe("the cockpit's controls, each on its order", () => {
  test("a switch: to the game, said", () => {
    const { deck, took } = bench();
    expect(deck.changed(SWITCHES.battery.prop, 0)).toBe(true);
    expect(took()).toEqual(both("battery 0") as never);
    expect([deck.changed("heli/audio/vhf1", 0.5), deck.changed("elsewhere", 1)]).toEqual([true, false]);
    expect(took()).toEqual([[], []]);
  });
  test("AP1, AP2, A.TRIM say OFF, in yellow: lit off, dark once engaged, dark with no current (lit the other way round, 29 Dec 2026)", () => {
    const lamps = (o: Partial<HeliDeckState>) => {
      const { deck, at } = bench(o);
      at.sys.volts.bus = at.sys.volts.bus.map(() => (o.nr === 0 ? 0 : 28)) as typeof at.sys.volts.bus;
      const P = deck.step();
      return ["ap1", "ap2", "atrim"].map((k) => P[`heli/ap/${k}`]);
    };
    expect(lamps({ mode: "gtc" })).toEqual([0, 0, 0]);
    expect(lamps({ mode: "off" })).toEqual([1, 1, 1]);
    expect(lamps({ mode: "off", nr: 0 })).toEqual([0, 0, 0]);
  });
  test("a knob of the autopilot's: by its notch from what the craft has, said; round the compass; held, it follows", () => {
    const { deck, at, took } = bench();
    const said = (k: string, v: number) => {
      deck.changed(`heli/ap/${k}-knob`, v);
      return took()[1];
    };
    expect(said("hdg", 3)).toEqual(["HDG 093°"]);
    expect(said("hdg", -90)).toEqual(["HDG 000°"]);
    expect(said("hdg", -91)).toEqual(["HDG 359°"]);
    expect(said("hdg", -90)).toEqual(["HDG 000°"]);
    expect(deck.set.hdg).toBe(0);
    expect(said("ias", 2)).toEqual(["IAS 80 kt"]);
    expect(said("alta", 1)).toEqual(["ALT.A 2,100 ft"]);
    expect(said("vs", 2)).toEqual(["V/S 200 ft/min"]);
    expect(said("crht", 1)).toEqual(["CR.HT 990 ft"]);
    at.ap = { hdg: 120, ias: null, alt: null, vs: null, crht: null };
    deck.changed("heli/ap/hdg-knob", -88);
    expect(took()).toEqual(both('ap {"hdg":122}') as never);
    // (pushed: held let go, another held)
    deck.call({ fn: "heli.hold", args: ["hdg"] });
    deck.call({ fn: "heli.hold", args: ["ias"] });
    deck.call({ fn: "heli.hold", args: ["alt"] });
    expect(took()[0]).toEqual(['ap {"hdg":null}', 'ap {"ias":41.16}', 'ap {"alt":600}']);
    // (no such figure: nothing asked)
    deck.call({ fn: "heli.hold", args: ["nothing"] });
    expect(took()).toEqual([[], []]);
  });
  test("no helicopter: its knobs, their push, nothing", () => {
    const { deck, call, took } = bench(null);
    expect(() => deck.changed("heli/ap/hdg-knob", 3)).not.toThrow();
    expect(call("heli.hold", "hdg")).toBe(true);
    expect(took()).toEqual([[], []]);
  });
  test("a display's knob: the heading on the flight display; the map's range, eight again when pushed", () => {
    const { deck, call, took } = bench();
    deck.changed("heli/mfd[0]/knob", 2);
    expect(took()[1]).toEqual(["HDG 092°"]);
    expect(deck.pages.mfd[0].range).toBe(8);
    call("heli.mfd", 0, "KNOB");
    expect(took()).toEqual(both('ap {"hdg":92}') as never);
    deck.pages.mfd[2].page = "NAVD";
    expect(deck.changed("heli/mfd[2]/knob", 1)).toBe(true);
    expect(deck.pages.mfd[2].range).toBe(rangeStep(8, 1));
    call("heli.mfd", 2, "KNOB");
    expect([deck.pages.mfd[2].range, took()]).toEqual([8, [[], []]]);
    deck.changed("heli/mfd/knob", 1);
    expect(took()[1]).toEqual(["HDG 093°"]);
  });
  test("a bezel's key: what its page asks of the game", () => {
    const { deck, at, call, took } = bench();
    at.sys.sw.baro = 1010;
    for (const k of ["R1", "R2", "R3", "B1", "B2", "B3", "B4", "B5", "B6"]) call("heli.mfd", 0, k);
    const asked = ["baro 1013", "baro 1011", "baro 1009", "mode next", "order ap", "order takeoff", "mode gtc", "order land", "order plan"];
    expect(took()).toEqual(both(...asked) as never);
    expect(call("heli.mfd", 0, "T3")).toBe(true);
    expect([deck.pages.mfd[0].page, took()]).toEqual([PAGES[2], [[], []]]);
    expect(call("heli.mfd", 0, "B1")).toBe(false);
  });
  test("the on-board computer on any of the three displays: started by its page's key, its console, its picture; nothing asked before", () => {
    const { deck, call, took } = bench();
    for (const d of [0, 1, 2]) {
      expect(call("heli.mfd", d, "T5")).toBe(true);
      expect([deck.pages.mfd[d as 0].page, took()]).toEqual(["OBC", [["obc boot"], []]]);
      for (const k of ["B1", "B3"]) call("heli.mfd", d, k);
      expect(took()[0]).toEqual(["obc tui", "obc fb"]);
      expect(call("heli.mfd", d, "B2")).toBe(false);
      call("heli.mfd", d, "T1");
      call("heli.mfd", d, "B4");
      expect(took()[0]).toEqual(["mode gtc"]);
    }
  });
  test("the panel's other keys", () => {
    const { deck, at, call, took } = bench();
    call("heli.light");
    call("heli.fire", 1);
    call("heli.bottle", 0);
    call("heli.std");
    call("heli.apOff");
    call("heli.atrim");
    call("heli.ap", 1);
    call("heli.vent", 0);
    call("heli.key", "hld");
    at.mode = "off";
    call("heli.ap", 1);
    call("heli.atrim");
    at.sys.sw.prime2 = 1;
    call("heli.vent", 1);
    const now = ["mode att", "mode off", "prime1 1", "mode gtc", "mode gtc", "mode gtc", "prime2 0"];
    expect(took()[0]).toEqual(["light", "fire 1", "bottle 0", "baro 1013", "order apOff", ...now]);
    const map = deck.pages.mfd[1];
    call("heli.map");
    expect(map.page).toBe("DMAP");
    call("heli.map");
    expect(map.page).toBe("VMS");
  });
  test("the stick's keys: the message read, the force trim released then back, a marker lit then out", () => {
    const { deck, at, call, took } = bench();
    deck.props["heli/key/msg"] = 1;
    call("heli.key", "msg");
    expect([took(), deck.props["heli/key/msg"]]).toEqual([[["silence"], []], 0]);
    call("heli.key", "ftr");
    expect([took(), deck.props["heli/key/ftr"]]).toEqual([both("mode sas"), 1] as never);
    at.mode = "sas";
    call("heli.key", "ftr");
    expect([took(), deck.props["heli/key/ftr"]]).toEqual([both("mode att"), 0] as never);
    call("heli.key", "mkr");
    expect(deck.props["heli/key/mkr"]).toBe(1);
    call("heli.key", "mkr");
    expect([deck.props["heli/key/mkr"], took()]).toEqual([0, [[], []]]);
  });
  test("a navigator: tuned, its frequencies swapped, its glass touched where the pointer is, the plan flown from it", () => {
    const { deck, call, took, touch } = bench();
    const g = deck.pages.gtn[1];
    const was = g.com[1];
    deck.changed("heli/gtn[1]/mhz", 1);
    expect(g.com[1]).toBeCloseTo(was + 1, 6);
    deck.changed("heli/gtn[1]/khz", 2);
    expect(g.com[1]).toBeCloseTo(was + 1.05, 6);
    const [a, b] = g.com;
    call("heli.swap", 1);
    expect(g.com).toEqual([b, a]);
    expect(call("heli.touch", 1)).toBe(false);
    touch({ u: 0.5, v: 0.8 });
    expect(call("heli.touch", 1)).toBe(true);
    expect(took()).toEqual(both("order plan") as never);
    touch({ u: 0.01, v: 0.95 });
    call("heli.touch", 1);
    expect([g.page, took()]).toEqual(["MAP", [[], []]]);
  });
});

test("a display's contrast; a navigator's two radios", () => {
  const m = freshPages().mfd[0];
  pressKey(m, "CTRS");
  expect(m.bright).toBe(0.5);
  pressKey(m, "CTRS");
  expect(m.bright).toBe(1);
  const g = freshPages().gtn[0];
  touchGtn(g, 0.99, 0.95);
  const was = [[...g.com], [...g.nav]];
  touchGtn(g, 0.5, 0.6);
  expect([g.com, g.nav]).toEqual([was[0]!, [...was[1]!].reverse()] as never);
  touchGtn(g, 0.5, 0.84);
  expect([g.com, g.nav]).toEqual([was[0]!, [...was[1]!].reverse()] as never);
});

describe("its systems' slow figures", () => {
  const step = (S: ReturnType<typeof freshSystems>, s: number, o: Partial<Parameters<typeof stepSystems>[1]> = {}) => {
    for (let k = 0; k < s * 10; k++)
      stepSystems(S, { dt: 0.1, fuel: 360, drank: 0, engines: [true, true], torque: [0.6, 0.6], nr: 1, onGround: false, oat: 15, ...o });
    return S;
  };
  test("its clock; the last of the main tank to one supply tank, not twice", () => {
    const S = step(freshSystems(), 2);
    expect(S.t).toBeCloseTo(2, 6);
    S.supply = [10, 10];
    step(S, 0.1, { fuel: 20.01 });
    expect(S.supply[0]).toBeCloseTo(10.01, 6);
    expect(S.supply[1]).toBeCloseTo(10, 6);
  });
  test("the battery charged by a generator, by the ground's unit", () => {
    const S = freshSystems();
    S.battery = 0.5;
    step(S, 600);
    expect(S.battery).toBeWithin(0.6, 1);
    const G = freshSystems();
    G.battery = 0.5;
    setSwitch(G, "groundPower", 1);
    step(G, 600, { engines: [false, false], torque: [0, 0], nr: 0, onGround: true });
    expect(G.battery).toBeWithin(0.6, 1);
  });
  test("the oils: hot at work, cold and without pressure once stopped; the gearbox's lamp then", () => {
    const S = step(freshSystems(), 900, { torque: [0.9, 0.9] });
    expect(S.oilT[0]).toBeWithin(86, 93);
    expect(S.mgb.t).toBeWithin(82, 90);
    step(S, 900, { engines: [false, false], torque: [0, 0], nr: 0 });
    expect(S.oilT[1]).toBeLessThan(20);
    expect([S.oilP[0] < 0.1, S.mgb.p < 0.1]).toEqual([true, true]);
    S.volts.bus = [28, 28];
    const i = { engines: [true, true] as [boolean, boolean], nr: 1, onGround: false, held: true };
    expect(lampsOf(S, i).oilp).toBe(true);
    S.supply = [23, 40];
    expect([lampsOf(S, i).fuel1, lampsOf(S, i).fuel2]).toEqual([true, false]);
  });
});

test("the relief ahead unknown: not taken for the sea's level", () => {
  const o = { east: 0, north: 4000, there: -400, height: -100, radar: 300, ve: 0, vn: 40, heading: 0, onGround: false };
  const G = newGo({ phase: "cruise", v: 40 });
  const blind = goStep(G, { ...o, ahead: () => null }, 0.03);
  const seen = goStep(newGo({ phase: "cruise", v: 40 }), { ...o, ahead: () => -400 }, 0.03);
  expect(blind.climb).toBeLessThan(0);
  expect(seen.climb).toBeLessThan(0);
});

describe("in the game", () => {
  const flown = () => {
    resetFlights();
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const R = flight({ ...g, landed: g.landed }, false, "f35");
    R.c.onJetStart = () => {};
    R.s.wind = 0;
    R.fly(0.1);
    const api = heliApi(R.c);
    api.fly();
    return { R, api, c: R.c };
  };
  test("taken again where it was left, nothing of the craft between stays: its throttle, its turn", () => {
    const { c } = flown();
    c.heliLeave();
    c.pilot.throttle = 0.7;
    c.pilot.omega = [0.2, 0, 0.1];
    expect(c.heliStart()).toBeNull();
    expect([c.pilot.throttle, [...c.pilot.omega]]).toEqual([0, [0, 0, 0]]);
  });
  test("its lights: the game's own at once; its words", () => {
    const { R, api, c } = flown();
    R.s.navLights = R.s.strobeLights = true;
    R.fly(0.1);
    api.switch("strobe", 0);
    expect([R.s.navLights, R.s.strobeLights]).toEqual([true, false]);
    api.switch("position", 0);
    expect([R.s.navLights, R.s.strobeLights]).toEqual([false, false]);
    R.s.strobeLights = true;
    api.switch("battery", 1);
    expect(R.s.navLights).toBe(false);
    R.fly(0.1);
    expect(c.heliRun!.sys.sw.strobe).toBe(1);
    expect(c.heliFire(2 as never)).toBe(tf("No such engine: {0}", "3"));
    expect(c.heliRun!.sys.emer).toEqual([false, false]);
    expect(c.heliFire(0, true)).toBe(t("Its emergency switch first"));
    expect(c.heliFire(0)).toBe(tf("Engine {0}: fuel and air cut", 1));
    expect(c.heliFire(0, true)).toBe(tf("Fire bottle into engine {0}: {1} left", 1, 1));
    expect(c.heliRun!.sys.emer[0]).toBe(true);
    R.fly(0.1);
    expect(R.msgs).toContain(tf("Engine {0} shut down", 1));
  });
  test("the doors: open refused fast, shut at any speed; a plan of one place flown to it", () => {
    const { R, api, c } = flown();
    api.air({ lat: 34.905, lon: -117.884, h: 1500, speed: 50 });
    expect(api.doors()).toBe(t("The sliding doors: under 110 km/h only"));
    c.heliRun!.asked[2] = c.heliRun!.asked[3] = 1;
    expect(api.doors()).toBe(t("Sliding doors closing"));
    expect(c.heliRun!.asked).toEqual([0, 0, 0, 0, 0, 0]);
    c.nav.route.wps = [{ lat: 35 / D, lon: -117.8 / D, name: "ONE" }] as never;
    c.heliSystem("plan");
    expect(c.heliRun!.go).not.toBeNull();
    R.fly(0.1);
  });
});

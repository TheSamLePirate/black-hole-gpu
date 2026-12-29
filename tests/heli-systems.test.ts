import { afterAll, describe, expect, test, setDefaultTimeout } from "bun:test";
import { gunzipSync } from "bun";
import { parseDeck } from "../src/a320/deck";
import { DeckControls } from "../src/a320/deckctl";
import { condition } from "../src/a320/rig";
import { heliApi } from "../src/heli/api";
import { HeliDeck, heliTip, nameOf } from "../src/heli/deck";
import { freshPages, keysOf, PAGES, pressKey, rangeStep, touchGtn, tune } from "../src/heli/du/pages";
import { cellAt, forgetRelief, N, reliefAround, reliefColour } from "../src/heli/du/relief";
import {
  freshSystems,
  hasSwitch,
  HYD_BAR,
  LAMPS,
  lampsOf,
  mayRun,
  placeOf,
  pressBottle,
  pressFire,
  SAY,
  setSwitch,
  stepSystems,
  SUPPLY,
  SWITCH_IDS,
  SWITCHES,
} from "../src/heli/systems";
import { ourGroundPose } from "../src/game/place";
import { setLang, t } from "../src/i18n";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

// (a real flight: 1 to 2 s alone, over bun's 5 s when four sessions share the machine — 29 Dec 2026)
setDefaultTimeout(60_000);

// H4 (docs/PLAN-NAVETTE-HELICOPTERES.md): the H145's systems and its cockpit — its switches and what hangs on them (src/heli/systems.ts), the
// cockpit as built (assets/h145/h145-cockpit.bin): every control does something in the game, is named in both languages; its displays' keys.
const D = 180 / Math.PI;
const EDWARDS = { lat: 34.905, lon: -117.884 };
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
  setLang("en");
});
const inp = (o: Partial<Parameters<typeof stepSystems>[1]> = {}) => ({
  ...{ dt: 0.1, fuel: 360, drank: 0.006, engines: [true, true] as [boolean, boolean], torque: [0.6, 0.6] as [number, number] },
  ...{ nr: 1, onGround: false, oat: 15 },
  ...o,
});
const run = (S: ReturnType<typeof freshSystems>, s: number, o: Partial<Parameters<typeof stepSystems>[1]> = {}) => {
  for (let k = 0; k < s * 10; k++) stepSystems(S, inp(o));
  return S;
};

describe("its current", () => {
  test("two generators; one lost, the tie feeds its bus; both, the battery, for a time; none, nothing", () => {
    const S = run(freshSystems(), 5);
    expect(S.volts.bus).toEqual([S.volts.gen[0], S.volts.gen[1]]);
    expect(S.volts.bus[0]).toBeGreaterThan(28);
    setSwitch(S, "generator1", 0);
    run(S, 5);
    expect(S.volts.gen[0]).toBeLessThan(1);
    expect(S.volts.bus[0]).toBeGreaterThan(28);
    expect(S.amps[1]).toBeGreaterThan(S.amps[0] + 40);
    // (the tie open: the battery alone would feed nothing there either)
    setSwitch(S, "busTie1", 0);
    run(S, 5);
    expect(S.volts.bus[0]).toBeLessThan(1);
    setSwitch(S, "busTie1", 1);
    setSwitch(S, "generator2", 0);
    run(S, 5);
    expect(S.volts.bus[0]).toBeWithin(20, 25);
    const was = S.battery;
    run(S, 600);
    expect(S.battery).toBeLessThan(was - 0.2);
    run(S, 6000);
    expect(S.volts.bus[0]).toBeLessThan(5);
    // (on the ground, a ground power unit)
    setSwitch(S, "groundPower", 1);
    expect(run(S, 1).volts.bus[0]).toBeLessThan(5);
    expect(run(S, 1, { onGround: true }).volts.bus[0]).toBe(28);
  });
  test("a generator needs its engine", () => {
    const S = run(freshSystems(), 30, { engines: [false, true], torque: [0, 1] });
    expect(S.volts.gen[0]).toBeLessThan(1);
    expect(S.volts.gen[1]).toBeGreaterThan(28);
  });
});

describe("its fuel", () => {
  test("the pumps keep the supply tanks full; off, they empty: their engine may not run; never more than is aboard", () => {
    const S = run(freshSystems(), 60);
    expect(S.supply[0]).toBeCloseTo(SUPPLY[0], 1);
    setSwitch(S, "transferAft", 0);
    setSwitch(S, "transferFwd", 0);
    run(S, 600, { drank: 0.006 });
    expect(S.supply[0]).toBeCloseTo(SUPPLY[0] - 18, 0);
    expect(lampsOf(S, { engines: [true, true], nr: 1, onGround: false, held: true }).fuel1).toBe(false);
    run(S, 1500);
    expect([mayRun(S, 0), mayRun(S, 1)]).toEqual([false, false]);
    const L = freshSystems();
    run(L, 1, { fuel: 30 });
    expect(L.supply[0] + L.supply[1]).toBeCloseTo(30, 1);
  });
  test("the engine that works harder drinks its own", () => {
    const S = freshSystems();
    setSwitch(S, "transferAft", 0);
    setSwitch(S, "transferFwd", 0);
    run(S, 100, { torque: [0.9, 0.3] });
    expect(SUPPLY[0] - S.supply[0]).toBeCloseTo(3 * (SUPPLY[1] - S.supply[1]), 2);
  });
});

describe("its engines, its oils, its hydraulics", () => {
  test("harder worked: faster, hotter; stopped: it runs down", () => {
    const soft = run(freshSystems(), 60, { torque: [0.3, 0.3], drank: 0.0055 }),
      hard = run(freshSystems(), 60, { torque: [0.95, 0.95], drank: 0.0125 });
    expect(hard.n1[0]).toBeGreaterThan(soft.n1[0] + 5);
    expect(hard.tot[0]).toBeWithin(700, 800);
    expect(hard.flow[0]).toBeGreaterThan(soft.flow[0]);
    // (what the gauges say is what the tank loses — kg an hour of both —, one engine or two: 29 Dec 2026, a fifth less was said on the EC130)
    expect(hard.flow[0] + hard.flow[1]).toBeCloseTo((0.0125 / 0.1) * 3600, 0);
    const out = run(freshSystems(), 90, { engines: [false, true], torque: [0, 1.2] });
    expect(out.n1[0]).toBeLessThan(1);
    expect(out.tot[0]).toBeLessThan(100);
  });
  test("the hydraulics' test cuts one system, on the ground only; the rotor stopped, both", () => {
    const S = freshSystems();
    setSwitch(S, "hydraulicsTest", -1);
    expect(run(S, 5).hyd[0]).toBeCloseTo(HYD_BAR, 0);
    run(S, 5, { onGround: true });
    expect(S.hyd[0]).toBeLessThan(5);
    expect(S.hyd[1]).toBeCloseTo(HYD_BAR, 0);
    expect(run(freshSystems(), 9, { nr: 0 }).hyd[1]).toBeLessThan(5);
  });
  test("the emergency switch cuts an engine; the bottle only after it, two in all", () => {
    const S = freshSystems();
    S.fire[0] = true;
    expect(pressBottle(S, 0)).toBe(false);
    expect(pressFire(S, 0)).toBe(true);
    expect(mayRun(S, 0)).toBe(false);
    expect(pressBottle(S, 0)).toBe(true);
    expect([S.fire[0], S.bottles]).toEqual([false, 1]);
    expect([pressBottle(S, 0), pressBottle(S, 0)]).toEqual([true, false]);
    expect(pressFire(S, 0)).toBe(false);
    expect(mayRun(S, 0)).toBe(true);
  });
  test("its lamps: what is wrong, no other; all at the test; none without current", () => {
    const i = { engines: [true, true] as [boolean, boolean], nr: 1, onGround: false, held: true };
    const lit = (S: ReturnType<typeof freshSystems>, o = {}) => LAMPS.filter((k) => lampsOf(S, { ...i, ...o })[k]);
    const S = run(freshSystems(), 2);
    expect(lit(S)).toEqual([]);
    expect(lit(S, { engines: [false, true] })).toEqual(["fail1"]);
    expect(lit(S, { nr: 0.9 })).toEqual(["rpm"]);
    expect(lit(S, { held: false })).toEqual(["ap"]);
    setSwitch(S, "fireTest2", 2);
    expect(lit(S)).toEqual(["fire2", "ext2"]);
    setSwitch(S, "fireTest2", 0);
    pressFire(S, 1);
    expect(lit(S)).toEqual(["ext2", "active2"]);
    pressBottle(S, 1);
    expect(lit(S)).toEqual(["ext2", "bot2", "active2"]);
    setSwitch(S, "warningTest", 1);
    expect(lit(S)).toEqual([...LAMPS]);
    S.volts.bus = [0, 0];
    expect(lit(S)).toEqual([]);
  });
});

describe("its switches", () => {
  test("each keeps within its range, whole but for what turns; each place has its name", () => {
    const S = freshSystems();
    for (const id of SWITCH_IDS.filter((id) => hasSwitch(S, id))) {
      const d = SWITCHES[id];
      expect(setSwitch(S, id, 1e9)).toBe(d.max);
      expect(setSwitch(S, id, -1e9)).toBe(d.min);
      expect(setSwitch(S, id, Number.NaN)).toBe(d.min);
      const names = SAY[id].length - 1;
      if (names) expect(names).toBe(d.max - d.min + 1);
      expect(placeOf(S, id)).toMatch(/\S/);
    }
    expect(setSwitch(S, "instrumentLevel", 0.35)).toBe(0.35);
    expect(setSwitch(S, "battery", 0.6)).toBe(1);
  });
});

const mesh = parseDeck(gunzipSync(await Bun.file("assets/h145/h145-cockpit.bin").arrayBuffer()).buffer as ArrayBuffer);
const flown = () => {
  resetFlights();
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const R = flight({ ...g, landed: g.landed }, false, "f35");
  R.c.onJetStart = () => {};
  R.s.wind = 0;
  R.fly(0.1);
  const api = heliApi(R.c);
  api.fly();
  const said: string[] = [];
  let glass = { u: 0.5, v: 0.95 };
  const deck = new HeliDeck({
    now: () => {
      const s = R.c.heliNow();
      return s && { ...s, sys: R.c.heliRun!.sys, alt: s.h + 32 };
    },
    switch: (id, v) => R.c.heliSwitch(id, v),
    fire: (k, b) => R.c.heliFire(k, b),
    ap: (ask) => R.c.heliAp(ask ?? undefined),
    mode: (m) => R.c.heliMode(m),
    order: (w) => (w === "apOff" ? api.apOff() : R.c.heliSystem(w)),
    light: () => void (R.s.landingLights = !R.s.landingLights),
    touched: () => glass,
    silence: () => void said.push("silence"),
    say: (w) => void said.push(w),
  });
  deck.load(mesh);
  const ctl = new DeckControls(mesh, deck.props, {
    ...{ ray: () => null, mats: () => null, picker: () => null },
    call: (c) => deck.call(c),
    changed: (p, v) => deck.changed(p, v),
  });
  return { R, api, deck, ctl, said, touch: (u: number, v: number) => void (glass = { u, v }) };
};

describe("the cockpit as built", () => {
  test("every switch of its systems is on it, and shown where the game has it", () => {
    const { deck, api } = flown();
    const props = new Set(mesh.nodes.map((n) => n.prop));
    const clicked = new Set(mesh.controls.flatMap((c) => c.actions.flatMap((a) => a.bindings.map((b) => b.property))));
    for (const id of SWITCH_IDS.filter((id) => hasSwitch(freshSystems(), id)))
      expect([id, clicked.has(SWITCHES[id].prop)]).toEqual([id, !["prime1", "prime2"].includes(id) || clicked.has(SWITCHES[id].prop)]);
    for (const id of ["battery", "engine1", "generator2", "transferFwd", "wiper"] as const) expect(props.has(SWITCHES[id].prop)).toBe(true);
    api.switch("battery", 0);
    expect(deck.step()[SWITCHES.battery.prop]).toBe(0);
  });
  test("every control does something the game takes: pressed, turned either way", () => {
    const { R, api, deck, ctl, touch } = flown();
    api.air({ ...EDWARDS, h: 1500, hdg: 90, speed: 45 });
    R.fly(0.5);
    const dead: string[] = [];
    mesh.controls.forEach((c, i) => {
      deck.step();
      touch(0.2, 0.95);
      for (const m of deck.pages.mfd) m.on = true;
      const C = ctl as unknown as { press(i: number, b: number): unknown; turn(i: number, d: number): boolean };
      ctl.live.delete(i);
      if (c.type === "knob") {
        C.turn(i, 1);
        C.turn(i, -1);
      }
      C.press(i, 0);
      if (!ctl.live.has(i)) dead.push(c.objects[0]!);
    });
    // (the bezels' keys with nothing on them on this page)
    const keys = dead.filter((o) => /^mfd\d\.[TLRB]\d$/.test(o));
    expect(dead.filter((o) => !keys.includes(o))).toEqual([]);
    expect(keys.length).toBeLessThan(60);
  });
  test("each control has its name in both languages, its place as the panel has it", () => {
    const P = flown().deck;
    for (const c of mesh.controls) {
      setLang("en");
      const en = heliTip(c, P.props, P.pages);
      setLang("fr");
      const fr = heliTip(c, P.props, P.pages);
      setLang("en");
      expect(en.name).toMatch(/\S/);
      if (!/^mfd\d\.[TLRB]\d$/.test(c.objects[0]!) || en.name.length > 8) expect([en.name, fr.name !== en.name]).toEqual([en.name, true]);
    }
    expect(nameOf("Engine 2 main switch")).toBe("Engine 2 main switch");
    expect(nameOf("VHF 1 volume, left seat")).toBe("VHF 1 volume, left seat");
  });
  test("each lamp is two pieces, one shown", () => {
    const { deck } = flown();
    const P = deck.step();
    const lamps = mesh.nodes.filter((n) => n.type === "select" && n.objects?.[0]?.includes("#"));
    expect(lamps.length).toBeGreaterThan(50);
    const by = new Map<string, number>();
    for (const n of lamps) {
      const k = n.objects![0]!.split("#")[0]!;
      by.set(k, (by.get(k) ?? 0) + (condition(n.cond!, P) ? 1 : 0));
    }
    for (const [k, n] of by) expect([k, n]).toEqual([k, 1]);
  });
  test("the autopilot's panel: turned, set; pushed, held — turned then, it follows —; pushed again, let go", () => {
    const { R, api, deck, said } = flown();
    api.air({ ...EDWARDS, h: 1500, hdg: 90, speed: 45 });
    R.fly(0.5);
    deck.changed("heli/ap/hdg-knob", 10);
    expect(deck.set.hdg).toBeWithin(97, 104);
    expect(api.state()!.ap).toBeNull();
    deck.call({ fn: "heli.hold", args: ["hdg"] });
    expect(api.state()!.ap!.hdg).toBeCloseTo(deck.set.hdg!, 3);
    const at = deck.set.hdg!;
    deck.changed("heli/ap/hdg-knob", 13);
    expect(api.state()!.ap!.hdg).toBeCloseTo(at + 3, 3);
    expect(deck.step()["heli/ap/hdg-on"]).toBe(1);
    deck.call({ fn: "heli.hold", args: ["hdg"] });
    expect(api.state()!.ap).toBeNull();
    deck.call({ fn: "heli.hold", args: ["alt"] });
    expect(api.state()!.ap!.alt).not.toBeNull();
    deck.call({ fn: "heli.hold", args: ["off"] });
    expect(api.state()!.ap).toBeNull();
    deck.call({ fn: "heli.ap", args: [1] });
    expect(api.state()!.mode).toBe("off");
    deck.call({ fn: "heli.ap", args: [1] });
    expect(api.state()!.mode).toBe("gtc");
    expect(said.length).toBeGreaterThan(5);
    expect(deck.call({ fn: "heli.nothing", args: [] })).toBe(false);
  });
});

describe("in flight", () => {
  test("its main switch: off, its engine stops; idle, the other carries it; its emergency switch; dry, it stops, said", () => {
    const { R, api } = flown();
    api.air({ ...EDWARDS, h: 1500, speed: 40 });
    expect(api.switch("engine1", 1)).toContain("IDLE");
    R.fly(4);
    expect(api.state()!.torque[0]).toBeLessThan(0.05);
    expect(api.state()!.torque[1]).toBeGreaterThan(0.5);
    expect(api.state()!.nr).toBeGreaterThan(0.95);
    api.switch("engine1", 2);
    R.fly(3);
    expect(Math.abs(api.state()!.torque[0]! - api.state()!.torque[1]!)).toBeLessThan(0.05);
    expect(api.fire(2)).toBe(t("Engine 2: fuel and air cut").replace("{0}", "2"));
    R.fly(0.2);
    expect(api.state()!.engines).toEqual([true, false]);
    api.fire(2);
    // (lit again on its starter)
    api.switch("engine2", 2);
    expect(api.state()!.engines).toEqual([true, false]);
    R.fly(25);
    expect(api.state()!.engines).toEqual([true, true]);
    R.c.heliRun!.sys.supply[0] = 0;
    api.switch("transferAft", 0);
    api.switch("transferFwd", 0);
    R.fly(0.2);
    expect(api.state()!.engines[0]).toBe(false);
    // (set down again: whole)
    api.relaunch();
    expect(api.state()!.engines).toEqual([true, true]);
    expect(api.systems()!.supply[0]).toBeCloseTo(SUPPLY[0], 3);
  });
  test("on the ground, both on idle: its rotor turns three quarters as fast", () => {
    const { R, api } = flown();
    api.switch("engine1", 1);
    api.switch("engine2", 1);
    R.fly(25);
    expect(api.state()!.nr).toBeWithin(0.68, 0.82);
  });
  test("put in the air, it is whole: its switches on flight, its lines open, its tanks filled from what is aboard; set down, its lever down", () => {
    const { R, api } = flown();
    api.switch("engine1", 0);
    api.switch("engine2", 0);
    api.fire(1);
    R.c.heliRun!.sys.supply = [1, 1];
    api.air({ ...EDWARDS, h: 1500, speed: 40 });
    const S = R.c.heliRun!.sys;
    expect([S.sw.engine1, S.sw.engine2, S.emer, S.supply]).toEqual([2, 2, [false, false], [...SUPPLY]]);
    expect(R.c.pilot.throttle).toBeGreaterThan(0.1);
    R.fly(1);
    expect(api.state()!.engines).toEqual([true, true]);
    // (little left: shared)
    R.c.heliRun!.flight.state.fuel = 45;
    R.c.airFlight.failure = "broken";
    api.fire(1);
    R.c.heliSet(R.c.heliRun!.home);
    const T = R.c.heliRun!.sys;
    expect(T.supply[0] + T.supply[1]).toBeCloseTo(45, 6);
    expect([T.emer[0], R.c.pilot.throttle, R.c.airFlight.failure]).toEqual([false, 0, null] as never);
  });
  test("no current: its control system lets go, said; its lights are the game's own", () => {
    const { R, api } = flown();
    api.air({ ...EDWARDS, h: 1500, speed: 40 });
    api.ap({ hdg: 90 });
    for (const k of ["battery", "generator1", "generator2"] as const) api.switch(k, 0);
    R.fly(3);
    expect([api.state()!.mode, api.state()!.ap]).toEqual(["off", null]);
    expect(R.msgs).toContain(t("No current: its control system lets go"));
    api.switch("position", 0);
    expect(R.s.navLights).toBe(false);
    R.s.navLights = true;
    R.fly(0.1);
    expect(R.c.heliRun!.sys.sw.position).toBe(1);
    expect(api.switch("nothing" as never)).toContain("nothing");
    R.s.vessel = "f35";
    R.fly(0.2);
    expect([api.switch("battery", 1), api.fire(1), api.systems(), api.switches()]).toEqual([
      t("No helicopter flown"),
      t("No helicopter flown"),
      null,
      [],
    ] as never);
  });
});

describe("its displays' keys", () => {
  test("a page a key; the maps' range within its bounds; what a key asks; off, nothing", () => {
    const m = freshPages().mfd[0];
    PAGES.forEach((p, k) => {
      expect(pressKey(m, `T${k + 1}`)).toBe(p === "OBC" ? "obc:boot" : null);
      expect(m.page).toBe(p);
    });
    pressKey(m, "T4");
    for (let k = 0; k < 20; k++) pressKey(m, "L1");
    expect(m.range).toBe(60);
    for (let k = 0; k < 20; k++) pressKey(m, "L2");
    expect(m.range).toBe(2);
    pressKey(m, "R1");
    expect(m.terrain).toBe(false);
    pressKey(m, "T1");
    expect([pressKey(m, "R1"), pressKey(m, "B3"), pressKey(m, "L6")]).toEqual(["std", "takeoff", false]);
    for (let k = 0; k < 20; k++) pressKey(m, "LUM");
    expect(m.bright).toBeCloseTo(0.2, 6);
    pressKey(m, "PWR");
    expect([m.on, pressKey(m, "T2")]).toEqual([false, false]);
    expect(Object.keys(keysOf({ ...m, page: "VMS" }))).toEqual(["T1", "T2", "T3", "T4", "T5"]);
    expect(rangeStep(8, -9)).toBe(2);
  });
  test("a navigator touched: its pages, its range, its frequencies; tuned by its knobs, in the band", () => {
    const g = freshPages().gtn[0];
    expect(touchGtn(g, 0.5, 0.95)).toBe("page");
    expect([g.page, touchGtn(g, 0.5, 0.8)]).toEqual(["PLAN", "plan"]);
    touchGtn(g, 0.9, 0.95);
    const [a, b] = g.com;
    expect(touchGtn(g, 0.5, 0.3)).toBe("swap");
    expect(g.com).toEqual([b, a]);
    touchGtn(g, 0.1, 0.95);
    touchGtn(g, 0.95, 0.4);
    expect(g.range).toBe(15);
    g.com = [118, 136.975];
    tune(g, 1, 1);
    expect(g.com[1]).toBe(118);
    tune(g, 0, -1);
    expect(g.com[1]).toBe(118.975);
  });
});

test("the ground of its map: read a few rows a frame, about the craft, made again as it moves on; coloured by the height left", () => {
  forgetRelief();
  setGroundRelief("earth", () => 100);
  const at = { lat: 45, lon: 6 };
  const read = (la: number) => (la * D - 45) * 1000;
  let R = reliefAround(at.lat, at.lon, 8, read)!;
  expect(R.rows).toBe(10);
  for (let k = 0; k < 20; k++) R = reliefAround(at.lat, at.lon, 8, read)!;
  expect(R.rows).toBe(N);
  const [la] = cellAt(R, 5, 20);
  expect(R.h[20 * N + 5]).toBeCloseTo((la - 45) * 1000, 2);
  // (moved within it: the same; near its edge: another, the old one shown until it is whole)
  expect(reliefAround(45.005, 6, 8, read)).toBe(R);
  const later = reliefAround(45.06, 6, 8, read)!;
  expect(later).toBe(R);
  for (let k = 0; k < 20; k++) reliefAround(45.06, 6, 8, read);
  expect(reliefAround(45.06, 6, 8, read)!.lat).toBe(45.06);
  const red = reliefColour(-10, 0, false),
    green = reliefColour(250, 0, false);
  expect(red[0]).toBeGreaterThan(3 * red[1]);
  expect(green[1]).toBeGreaterThan(green[0]);
  expect(reliefColour(500, 0, true)[2]).toBeGreaterThan(40);
  forgetRelief();
});

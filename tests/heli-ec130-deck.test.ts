import { afterAll, describe, expect, test } from "bun:test";
import { gunzipSync } from "bun";
import { parseDeck } from "../src/a320/deck";
import { DeckControls } from "../src/a320/deckctl";
import { condition } from "../src/a320/rig";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { Deck130, legOf, tip130, VEMD_PAGES } from "../src/heli/deck130";
import { type HeliDuData, heliDuData } from "../src/heli/du/data";
import { type Data130, fuelIn, HeliDu130, hoverMass, limits, lit130 } from "../src/heli/du/ec130";
import { PLATE, plateOf, SWITCH_IDS, SWITCHES, freshSystems, hasSwitch, stepSystems } from "../src/heli/systems";
import { setLang, t } from "../src/i18n";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

// H8 (docs/PLAN-NAVETTE-HELICOPTERES.md): the EC130's cockpit as built (assets/ec130/ec130-cockpit.bin) on a real flight of it: every control does
// something in the game and is named in both languages; its needles read the flight; its breakers cut what is behind them; its one-engined systems.
const EDWARDS = { lat: 34.905, lon: -117.884 };
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
  setLang("en");
});
const mesh = parseDeck(gunzipSync(await Bun.file("assets/ec130/ec130-cockpit.bin").arrayBuffer()).buffer as ArrayBuffer);
const flown = (air = true) => {
  resetFlights();
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const R = flight({ ...g, landed: g.landed }, false, "f35");
  R.c.onJetStart = () => {};
  R.s.wind = 0;
  R.fly(0.1);
  const api = heliApi(R.c);
  expect(api.fly("ec130")).toBeNull();
  const said: string[] = [];
  let glass: { u: number; v: number } | null = { u: 0.6, v: 0.4 };
  let landing = false;
  const deck = new Deck130({
    now: () => {
      const s = R.c.heliNow();
      return s && { ...s, sys: R.c.heliRun!.sys, alt: s.h + 32 };
    },
    switch: (id, v) => R.c.heliSwitch(id, v),
    fire: (k, b) => R.c.heliFire(k, b),
    ap: (ask) => R.c.heliAp(ask ?? undefined),
    mode: (m) => R.c.heliMode(m),
    order: (w) => (w === "apOff" ? api.apOff() : R.c.heliSystem(w)),
    light: () => void (landing = !landing),
    landing: () => landing,
    search: () => R.c.heliSystem("search"),
    genReset: () => R.c.heliFail("generator1", false),
    touched: () => glass,
    silence: () => void said.push("silence"),
    say: (w) => void said.push(w),
    obc: (w) => void said.push(`obc ${w}`),
  });
  deck.load(mesh);
  const ctl = new DeckControls(mesh, deck.props, {
    ...{ ray: () => null, mats: () => null, picker: () => null },
    call: (c) => deck.call(c),
    changed: (p, v) => deck.changed(p, v),
  });
  if (air) {
    api.air({ ...EDWARDS, h: 1500, hdg: 90, speed: 45 });
    R.fly(2);
  }
  const step = () => {
    deck.seen = heliDuData(R.c, deck.pages, new Date("2026-07-10T15:20:30Z"), 0);
    return deck.step();
  };
  step();
  return { R, api, deck, ctl, said, step, touch: (g: { u: number; v: number } | null) => void (glass = g), landing: () => landing };
};

describe("the cockpit as built", () => {
  test("every switch the craft has is on it", () => {
    const S = freshSystems(true);
    const clicked = new Set(mesh.controls.flatMap((c) => c.actions.flatMap((a) => a.bindings.map((b) => b.property))));
    // (by a call of the deck's: its tests, its vents' and its hook's: the game's own keys)
    const other = ["warningTest", "fireTest1", "hydraulicsTest", "ventCockpit", "hook"];
    for (const id of SWITCH_IDS.filter((id) => hasSwitch(S, id)))
      expect([id, clicked.has(SWITCHES[id].prop) || other.includes(id)]).toEqual([id, true]);
  });
  test("every control does something the game takes; none is without its name, in both languages", () => {
    const { deck, ctl, step, touch } = flown();
    const dead: string[] = [];
    const C = ctl as unknown as { press(i: number, b: number): unknown; turn(i: number, d: number): boolean };
    mesh.controls.forEach((c, i) => {
      step();
      touch({ u: 0.6, v: 0.4 });
      ctl.live.delete(i);
      if (c.type === "knob") {
        C.turn(i, 1);
        C.turn(i, -1);
      }
      C.press(i, 0);
      if (!ctl.live.has(i)) dead.push(c.objects[0]!);
      const en = tip130(c, deck.props).name;
      setLang("fr");
      const fr = tip130(c, deck.props).name;
      setLang("en");
      expect(en).toMatch(/\S/);
      if (!/VEMD|VHF 1|Horizon$/.test(en)) expect([en, fr !== en]).toEqual([en, true]);
    });
    expect(dead).toEqual([]);
  });
  test("every property its nodes read is one the game writes, or one a control turns", () => {
    const { deck, step } = flown();
    const P = step();
    const turned = new Set(mesh.controls.flatMap((c) => c.actions.flatMap((a) => a.bindings.map((b) => b.property))));
    const missing = mesh.nodes.flatMap((n) => (n.prop && !(n.prop in P) && !turned.has(n.prop) ? [n.prop] : []));
    expect(missing).toEqual([]);
    // (each lamp of its plate has its light)
    for (const k of PLATE) {
      const n = mesh.nodes.find((x) => x.type === "select" && x.objects?.[0] === `${k}#1`)!;
      expect([k, condition(n.cond!, { ...deck.props, [`heli/warn/${k}`]: 1 })]).toEqual([k, true]);
      expect([k, condition(n.cond!, { ...deck.props, [`heli/warn/${k}`]: 0 })]).toEqual([k, false]);
    }
  });
});

describe("what it shows", () => {
  test("its needles read the flight; the horizon stopped stays as it was", () => {
    const { R, deck, step, api } = flown();
    const P = step();
    const d = deck.seen!;
    expect(P["heli/ind/ias"]).toBeCloseTo(d.ias, 6);
    expect(P["heli/ind/alt"]).toBeCloseTo(d.alt, 6);
    expect(Number(P["heli/ind/nr"])).toBeWithin(370, 400);
    // 15:20:30 UTC: the hour's hand a third past the three
    expect(Number(P["heli/ind/hour"]) % 360).toBeCloseTo(100.25, 1);
    expect(P["heli/ind/minute"]).toBeCloseTo(123, 1);
    expect(P["heli/ind/second"]).toBe(180);
    api.switch("horizon", 0);
    step();
    const roll = Number(deck.props["heli/ind/roll"]);
    deck.seen = { ...d, roll: roll + 30 };
    deck.step();
    expect(deck.props["heli/ind/roll"]).toBe(roll);
    api.switch("horizon", 1);
    deck.step();
    expect(deck.props["heli/ind/roll"]).toBe(roll + 30);
    // (its compass card the same, its flag out)
    api.switch("gyro", 0);
    R.fly(0.1);
    const card = deck.props["heli/ind/card"];
    deck.seen = { ...d, heading: 200 };
    deck.step();
    expect(deck.props["heli/ind/card"]).toBe(card);
    expect(deck.props["heli/ind/gyro-ok"]).toBe(0);
  });
  test("the leg flown: off it to the right, its needle to the left", () => {
    const wp = (lat: number, lon: number) => ({ name: "A", lat, lon, field: false });
    const at = { lat: 45.5, lon: 6.01, nd: { route: [wp(45, 6), wp(46, 6)], active: 1 } as never } as Pick<
      HeliDuData,
      "nd" | "lat" | "lon"
    >;
    const leg = legOf(at)!;
    expect(((leg.course + 180) % 360) - 180).toBeCloseTo(0, 1);
    expect(leg.off).toBeWithin(700, 860);
    expect(legOf({ ...at, lon: 5.99 })!.off).toBeLessThan(-700);
    expect(legOf({ ...at, nd: null })).toBeNull();
  });
  test("its warning panel: the engine out, the generator with it; tested, all lit; a dead bus, none", () => {
    const S = freshSystems(true);
    const i = { engine: true, fuel: 200, limit: false, doors: false, landing: false };
    const on = (o = {}) => Object.entries(plateOf(S, { ...i, ...o })).flatMap(([k, v]) => (v ? [k] : []));
    expect(on()).toEqual([]);
    expect(on({ fuel: 40, doors: true, landing: true, limit: true })).toEqual(["LIGHT", "fuel", "door", "LIMITwarn"]);
    S.sw.engine1 = 0;
    for (let k = 0; k < 300; k++)
      stepSystems(S, { ...{ dt: 0.1, fuel: 200, drank: 0, engines: [false, false], torque: [0, 0], nr: 1, onGround: false, oat: 10 } });
    expect(on({ engine: false }).sort()).toEqual(["GEN", "engp", "fuelp"]);
    S.sw.warningTest = 1;
    expect(on().length).toBe(PLATE.length);
    S.sw.battery = 0;
    for (let k = 0; k < 20; k++)
      stepSystems(S, { ...{ dt: 0.1, fuel: 200, drank: 0, engines: [false, false], torque: [0, 0], nr: 1, onGround: false, oat: 10 } });
    expect(on()).toEqual([]);
  });
  test("the first limit: the nearest of three; the fuel's units; what it hovers with", () => {
    const { deck } = flown();
    const d = deck.seen!;
    expect(limits({ ...d, torque: [100, 0] }).name).toBe("TRQ");
    expect(limits({ ...d, torque: [100, 0] }).v).toBeCloseTo(10, 6);
    expect(limits({ torque: [10, 0], sys: { ...d.sys, tot: [925, 0], n1: [60, 0] } }).name).toBe("T4");
    expect(fuelIn(212.5, "%")).toEqual(["50", "%"]);
    expect(fuelIn(100, "kg")).toEqual(["100", "kg"]);
    expect(Number(fuelIn(425, "L")[0])).toBe(540);
    // (its published ceilings at 2 500 kg: 3 429 m in the ground effect, 2 957 m out of it)
    expect(hoverMass(2957, 15 - 0.0065 * 2957)[1]).toBeCloseTo(2500, 0);
    expect(hoverMass(0, 15)).toEqual([2500, 2500]);
    const [ige, oge] = hoverMass(4500, -14);
    expect(oge).toBeLessThan(ige);
    expect(oge).toBeWithin(2000, 2200);
  });
});

describe("its keys", () => {
  test("a breaker pulled: what is behind it goes dark; another flight, all in again", () => {
    const { deck, api, step, said, landing } = flown();
    const d = () => ({ ...deck.seen!, pages: deck.pages }) as Data130;
    expect(["VEMD1", "GPS", "RADIO", "XPDR", "NR"].map((n) => lit130(d(), n))).toEqual([true, true, true, true, true]);
    for (const k of [5, 14, 15]) deck.props[`heli/cb/${k}`] = 1;
    step();
    expect(["VEMD1", "VEMD2", "GPS", "RADIO", "XPDR"].map((n) => lit130(d(), n))).toEqual([false, false, false, false, true]);
    deck.call({ fn: "heli.light", args: [] });
    expect(landing()).toBe(true);
    deck.changed("heli/cb/12", 1);
    expect(landing()).toBe(false);
    deck.props["heli/start-guard"] = 1;
    api.relaunch();
    step();
    expect(deck.props["heli/cb/14"]).toBe(0);
    expect(deck.props["heli/start-guard"]).toBe(0);
    expect(lit130(d(), "VEMD1")).toBe(true);
    api.switch("avionics1", 0);
    step();
    expect(["VEMD1", "GPS", "RADIO", "XPDR", "BARO"].map((n) => lit130(d(), n))).toEqual([true, false, false, false, true]);
    expect(said).toEqual([]);
  });
  test("the transponder: four octal figures; cleared, visual, off", () => {
    const { deck } = flown();
    const x = deck.pages.xpdr;
    const type = (s: string) => [...s].forEach((k) => deck.call({ fn: "heli.xpdr", args: [k] }));
    type("7689");
    expect([x.code, x.typed]).toEqual(["7000", "76"]);
    deck.call({ fn: "heli.xpdr", args: ["clr"] });
    type("712");
    expect([x.code, x.typed]).toEqual(["7712", ""]);
    deck.call({ fn: "heli.xpdr", args: ["vfr"] });
    expect(x.code).toBe("7000");
    deck.call({ fn: "heli.xpdr", args: ["ident"] });
    expect(x.ident).toBeGreaterThan(17);
    deck.call({ fn: "heli.xpdr", args: ["off"] });
    type("1");
    expect([x.mode, x.typed]).toEqual(["OFF", ""]);
    deck.call({ fn: "heli.xpdr", args: ["stby"] });
    expect(x.mode).toBe("STBY");
  });
  test("the heading's knob, set then held; the grip, the selector; the VEMD's pages; the navigator's", () => {
    const { deck, api, step, said } = flown();
    deck.changed("heli/ap/hdg-knob", 12);
    const was = Math.round(api.state()!.heading);
    expect(api.state()!.ap).toBeNull();
    deck.call({ fn: "heli.hold", args: ["hdg"] });
    expect(api.state()!.ap!.hdg).toBeCloseTo((was + 12) % 360, 3);
    deck.changed("heli/ap/hdg-knob", 14);
    expect(api.state()!.ap!.hdg).toBeCloseTo((was + 14) % 360, 3);
    deck.call({ fn: "heli.hold", args: ["hdg"] });
    expect(api.state()!.ap).toBeNull();
    deck.call({ fn: "heli.grip", args: [] });
    expect(step()["heli/grip"]).toBe(1);
    expect(step()["heli/warn/twtgrip"]).toBe(1);
    deck.call({ fn: "heli.grip", args: [] });
    expect(step()["heli/grip"]).toBe(0);
    for (const p of [...VEMD_PAGES.slice(1), VEMD_PAGES[0]]) {
      deck.call({ fn: "heli.vemd", args: ["scroll"] });
      expect(deck.pages.vemd.page).toBe(p);
    }
    for (const k of ["off1", "off2", "select"]) deck.call({ fn: "heli.vemd", args: [k] });
    expect([deck.pages.vemd.on, deck.pages.vemd.swapped]).toEqual([[false, false], true]);
    deck.call({ fn: "heli.vemd", args: ["minus"] });
    expect(deck.pages.vemd.fuel).toBe("L");
    for (let k = 0; k < 20; k++) deck.call({ fn: "heli.vemd", args: ["brtmin"] });
    expect(deck.pages.vemd.bright).toBeCloseTo(0.2, 6);
    deck.changed("heli/nav/mhz", 9);
    expect(deck.pages.gtn[0].nav[1]).toBeWithin(108, 117.96);
    deck.changed("heli/gps/large", 1);
    expect(deck.pages.gtn[0].page).toBe("PLAN");
    deck.call({ fn: "heli.gps", args: ["obs"] });
    expect(deck.pages.gps.needle).toBe("OBS");
    deck.call({ fn: "heli.gps", args: ["cdi"] });
    expect(said.at(-1)).toBe(t("Course needle: the flight plan"));
    // (the on-board computer's page: nothing started by the knob passing over it, its programs by the two keys, which are the map's again after)
    const words = said.length;
    // (its knob's own count, a notch more each time: PLAN → COM → OBC)
    for (const n of [2, 3]) deck.changed("heli/gps/large", n);
    expect([deck.pages.gtn[0].page as string, said.length]).toEqual(["OBC", words]);
    for (const k of ["cdi", "range"]) deck.call({ fn: "heli.gps", args: [k] });
    expect(said.slice(words)).toEqual(["obc tui", "obc fb"]);
    deck.changed("heli/gps/large", 4);
    expect<string>(deck.pages.gtn[0].page).toBe("MAP");
    deck.call({ fn: "heli.gps", args: ["range"] });
    expect(said.length).toBe(words + 2);
    expect(deck.call({ fn: "heli.nothing", args: [] })).toBe(false);
  });
});

describe("one engine", () => {
  test("no hoist, no second engine; a rescue asks for the H145", () => {
    const { api } = flown();
    expect(api.hoist("out")).toBe(t("No hoist on this helicopter"));
    expect(api.task("glacier" as never)).not.toContain("—");
    expect(api.engine(2)).toContain("2");
    expect(api.switches().some((s) => s.id === "engine2" || s.id === "cableCutter")).toBe(false);
    expect(api.switches().some((s) => s.id === "rotorBrake")).toBe(true);
    expect(api.failures().some((f) => f.id === "engine2")).toBe(false);
  });
  test("on the ground, its engine off, its rotor braked: still in twenty seconds; turned dry, it does not light", () => {
    const { R, api } = flown(false);
    api.switch("engine1", 0);
    R.fly(60);
    api.switch("rotorBrake", 1);
    R.fly(25);
    expect(R.c.heliRun!.flight.state.heli.rotor.omega).toBeLessThan(0.1);
    api.switch("crank", 1);
    R.fly(12);
    const S = R.c.heliRun!.sys;
    expect(S.n1[0]).toBeWithin(15, 25);
    expect(S.tot[0]).toBeLessThan(200);
    expect(api.state()!.engines).toEqual([false]);
  });
});

test("each display draws from a real flight's figures", () => {
  const { deck } = flown();
  const made: string[] = [];
  const ctx = new Proxy({ canvas: {} } as Record<string, unknown>, {
    get: (o, k) =>
      k in o
        ? o[k as string]
        : k === "measureText"
          ? () => ({ width: 10 })
          : k === "createImageData"
            ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
            : (...a: unknown[]) => (k === "fillText" ? void made.push(String(a[0])) : undefined),
    set: (o, k, v) => ((o[k as string] = v), true),
  });
  const G = globalThis as { OffscreenCanvas?: unknown };
  const was = G.OffscreenCanvas;
  G.OffscreenCanvas = class {
    constructor(
      public width: number,
      public height: number,
    ) {}
    getContext = () => ctx;
  };
  try {
    const du = new HeliDu130(mesh.screens, 4096);
    const data = { ...deck.seen!, pages: deck.pages } as Data130;
    return Promise.resolve().then(() => {
      const names = new Set<string>();
      let now = 0;
      const errors: unknown[] = [];
      const log = console.error;
      console.error = (...a: unknown[]) => void errors.push(a);
      for (const page of VEMD_PAGES)
        for (const nav of ["MAP", "PLAN"] as const) {
          deck.pages.vemd.page = page;
          deck.pages.gtn[0].page = nav;
          for (let k = 0; k < 4; k++) {
            du.frame((now += 5), data);
            du.drawn.forEach((n) => names.add(n));
          }
        }
      console.error = log;
      G.OffscreenCanvas = was;
      expect(errors).toEqual([]);
      expect([...names].sort()).toEqual(["BARO", "GPS", "NR", "RADIO", "VEMD1", "VEMD2", "XPDR"]);
      expect(made).toContain("FLI");
      expect(made).toContain("HOVER, OUT OF IT");
      expect(made).toContain("7000");
    });
  } finally {
    if (G.OffscreenCanvas === undefined) G.OffscreenCanvas = was;
  }
});

import { afterAll, afterEach, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { putDeck } from "../src/controller/carriers";
import { heliTaskThings } from "../src/controller/helitask";
import { type Collider, cylinder, prism } from "../src/drone/colliders";
import { CARRIER, readDeck } from "../src/game/carrier";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { Deck130, type Deck130Host } from "../src/heli/deck130";
import { HeliFlight } from "../src/heli/flight";
import { H145 } from "../src/heli/h145";
import { HOIST } from "../src/heli/line";
import { type GoSensed, goStep, newGo } from "../src/heli/nav";
import { freshSystems, pressBottle, pressFire, setFailure, stepSystems, SWITCHES } from "../src/heli/systems";
import { heliTaskOf, TaskRun, type TaskSample } from "../src/heli/tasks";
import { clearSpot, discDepth } from "../src/heli/world";
import { t, tf } from "../src/i18n";
import type { Vec3 } from "../src/math/vec3";
import { geoidUnder } from "../src/system/geoid";
import { setGroundRelief } from "../src/system/our-surface";
import { setNearBuildingsSolids } from "../src/system/scenery-contact";
import { flight, resetFlights } from "./helpers/flight";

// The helicopters' small orders, one by one (27 Dec 2026: what the mutation bench found nobody looked at — docs/progress/verification/
// mutation-heli.json): each key of the EC130's radios and navigator, each answer of the game's switches, what a frame of its flight puts
// back, what a loss, a ship gone, a load too many leave behind.
setDefaultTimeout(60_000);
const LAND = { lat: 34.905, lon: -117.884 };
const SEA = { lat: 42.6, lon: 6.1 };
const GROUND = 702;
const M = 111_195;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});
afterEach(() => setNearBuildingsSolids(null));
beforeAll(async () => putDeck("ford", readDeck(await Bun.file("assets/carriers/ford.deck.bin").arrayBuffer())));

function taken(o: { at?: { lat: number; lon: number }; ground?: (q: Vec3) => number; craft?: "h145" | "ec130"; agl?: number } = {}) {
  resetFlights();
  const at = o.at ?? LAND;
  setGroundRelief("earth", o.ground ?? (() => GROUND));
  const g = ourGroundPose("earth", at.lat, at.lon, 0);
  const R = flight({ ...g, landed: g.landed }, false, "f35");
  R.c.onJetStart = () => {};
  R.s.wind = 0;
  R.fly(0.1);
  const api = heliApi(R.c);
  expect(api.fly(o.craft ?? "h145")).toBeNull();
  if (o.agl) api.air({ ...at, h: GROUND + o.agl, hdg: 90, speed: 0 });
  return { R, api, c: R.c, run: () => R.c.heliRun!, F: () => R.c.heliRun!.flight };
}

describe("the EC130's cockpit, key by key", () => {
  const made = () => {
    const S = freshSystems(true);
    const did: string[] = [];
    const now = { sys: S, heading: 10, ap: null as { hdg: number | null } | null };
    const at = { glass: null as { u: number; v: number } | null, flown: true };
    const host = {
      now: () => (at.flown ? now : null),
      switch: (id: string, v: number) => (did.push(`${id} ${v}`), `${id} is ${v}`),
      order: (w: string) => `order ${w}`,
      ap: (x: { hdg?: number }) => `ap ${x.hdg}`,
      touched: () => at.glass,
      silence: () => void did.push("silence"),
      say: (w: string) => void did.push(w),
      landing: () => false,
    };
    const deck = new Deck130(host as unknown as Deck130Host);
    const call = (fn: string, ...args: string[]) => {
      did.length = 0;
      expect(deck.call({ fn: `heli.${fn}`, args })).toBe(true);
      return [...did];
    };
    const turned = (prop: string, v: number) => {
      did.length = 0;
      expect(deck.changed(prop, v)).toBe(true);
      return [...did];
    };
    return { S, at, now, deck, call, turned, g: deck.pages.gtn[0] };
  };
  test("a switch says what it is now; its test keys press and let go", () => {
    const { S, call, turned } = made();
    expect(turned(SWITCHES.horn.prop, 0)).toEqual(["horn 0", "horn is 0"]);
    expect(call("test", "lamps")[0]).toBe("warningTest 1");
    expect(call("test", "fire")[0]).toBe("fireTest1 2");
    expect(call("test", "hydraulics")[0]).toBe("hydraulicsTest -1");
    Object.assign(S.sw, { warningTest: 1, fireTest1: 2, hydraulicsTest: -1 });
    expect([call("test", "lamps")[0], call("test", "fire")[0], call("test", "hydraulics")[0]]).toEqual([
      "warningTest 0",
      "fireTest1 0",
      "hydraulicsTest 0",
    ]);
  });
  test("the heading's and the course's knobs: turned, said; no helicopter flown, nothing", () => {
    const { at, deck, turned } = made();
    expect(turned("heli/ap/hdg-knob", 3)).toEqual(["HDG 013°"]);
    expect(turned("heli/ap/hdg-knob", -13)).toEqual(["HDG 357°"]);
    expect(turned("heli/obs-knob", 45)).toEqual(["CRS 045°"]);
    expect(turned("heli/obs-knob", 44)).toEqual(["CRS 044°"]);
    expect(deck.pages.gps).toEqual({ needle: "OBS", course: 44 });
    at.flown = false;
    expect(turned("heli/ap/hdg-knob", 9)).toEqual([]);
  });
  test("its radios: the standby tuned, by the megahertz and by its steps; swapped, by a key and by a touch", () => {
    const { at, g, call, turned } = made();
    const [on, by] = g.com;
    turned("heli/gtn/mhz", 1);
    expect(g.com[1]).toBeCloseTo(by + 1, 4);
    turned("heli/gtn/khz", 1);
    expect(g.com[1]).toBeCloseTo(by + 1.025, 4);
    call("swap", "com");
    expect(g.com).toEqual([expect.closeTo(by + 1.025, 4), on]);
    const nav = [...g.nav];
    call("swap", "nav");
    expect(g.nav).toEqual([nav[1]!, nav[0]!]);
    // (its glass: up on the left the radio's, under it the navigation's)
    at.glass = { u: 0.1, v: 0.2 };
    call("touch");
    expect([g.com[0], g.nav[0]]).toEqual([on, nav[1]!]);
    at.glass = { u: 0.1, v: 0.8 };
    call("touch");
    expect([g.com[0], g.nav[0], g.page]).toEqual([on, nav[0]!, "MAP"]);
  });
  test("its navigator's glass: nowhere touched, nothing; the page, the next one; the plan's foot, flown", () => {
    const { at, g, call } = made();
    expect([call("touch"), g.page]).toEqual([[], "MAP"]);
    at.glass = { u: 0.6, v: 0.9 };
    expect([call("touch"), g.page]).toEqual([[], "PLAN"]);
    expect([call("touch"), g.page]).toEqual([["order plan"], "PLAN"]);
    at.glass = { u: 0.6, v: 0.4 };
    expect([call("touch"), g.page]).toEqual([[], "COM"]);
  });
  test("its navigator's keys: the range, the pages, the messages, the course, the approach, the plan", () => {
    const { at, g, deck, call, turned } = made();
    const was = g.range;
    turned("heli/gps/small", 1);
    const wider = g.range;
    expect(wider).toBeGreaterThan(was);
    at.glass = { u: 0.8, v: 0.5 };
    call("gps", "range");
    expect(g.range).toBe(was);
    at.glass = { u: 0.2, v: 0.5 };
    call("gps", "range");
    expect(g.range).toBe(wider);
    // (its key alone: wider and wider, then round again)
    at.glass = null;
    const seen = new Set<number>();
    for (let k = 0; k < 9; k++) {
      call("gps", "range");
      seen.add(g.range);
    }
    expect([seen.has(2), Math.max(...seen) < 60, seen.size > 3]).toEqual([true, true, true]);
    call("gps", "fpl");
    expect(g.page).toBe("PLAN");
    call("gps", "menu");
    expect(g.page).toBe("COM");
    call("gps", "clr");
    expect(g.page).toBe("MAP");
    expect(call("gps", "msg")).toEqual(["silence"]);
    expect(call("gps", "proc")).toEqual(["order land"]);
    expect(call("gps", "dto")).toEqual(["order plan"]);
    deck.seen = { nd: { active: 0, brg: 87.4, route: [] } } as never;
    expect(call("gps", "obs")).toEqual(["CRS 087°"]);
    expect(deck.pages.gps).toEqual({ needle: "OBS", course: 87 });
    deck.seen = { nd: { active: -1, brg: 200, route: [] } } as never;
    expect(call("gps", "obs")).toEqual(["CRS 087°"]);
  });
  test("its engine's display: home by « enter »; what went over its limits forgotten, its light as it was", () => {
    const { deck, call } = made();
    const V = deck.pages.vemd;
    call("vemd", "scroll");
    expect(V.page).not.toBe("VEHICLE");
    call("vemd", "enter");
    expect(V.page).toBe("VEHICLE");
    V.most = { torque: 107, tot: 940 };
    call("vemd", "reset");
    expect([V.most, V.bright]).toEqual([{ torque: 0, tot: 0 }, 1]);
  });
});

describe("its systems", () => {
  const i = { dt: 0.1, fuel: 40, drank: 0, engines: [true, true], torque: [0.5, 0.5], nr: 1, onGround: false, oat: 15 } as Parameters<
    typeof stepSystems
  >[1];
  test("a bottle puts the fire out for good; nothing of a second engine breaks on one", () => {
    const S = freshSystems();
    setFailure(S, "fire2");
    pressFire(S, 1);
    expect([pressBottle(S, 1), S.fire[1], S.failed.fire2]).toEqual([true, false, false]);
    const one = freshSystems(true);
    setFailure(one, "fire2");
    setFailure(one, "engine2");
    expect([one.fire[1], !!one.failed.engine2, !!one.failed.fire2]).toEqual([false, false, false]);
  });
  test("one tank feeds one engine: what is left in it; a starter lets go once lit, or its switch off", () => {
    const one = freshSystems(true);
    stepSystems(one, { ...i, fuel: 20 });
    expect(one.supply).toEqual([20, 0]);
    stepSystems(one, { ...i, fuel: 0 });
    expect(one.supply).toEqual([0, 0]);
    const S = freshSystems();
    S.cranking = [true, true];
    S.sw.engine2 = 0;
    stepSystems(S, { ...i, engines: [true, false] });
    expect(S.cranking).toEqual([false, false]);
  });
});

describe("what the game answers", () => {
  test("a searchlight with no current; no second engine; an engine shut down, started", () => {
    const { R, api, c, run } = taken({ craft: "ec130" });
    expect(api.engine(2)).toBe(tf("No such engine: {0}", "2"));
    expect(c.heliSystem("engine1")).toBe(tf("Engine {0} shut down", 1));
    R.fly(20);
    expect(c.heliSystem("engine1")).toBe(tf("Engine {0} starting", 1));
    c.heliSystem("engine1");
    c.heliSystem("search");
    expect(run().search).toBe(true);
    api.switch("battery", 0);
    R.fly(10);
    expect(run().search).toBe(false);
    expect(c.heliSystem("search")).toBe(t("The searchlight: no current"));
    expect(run().search).toBe(false);
  });
  test("one key for the hook, one for the hoist: taken, let go; out, stopped, reeled in, home", () => {
    const { R, c, F } = taken({ agl: 12 });
    expect(c.heliSystem("hook")).toContain("kg");
    expect(c.heliSystem("hook")).toBe(t("The load let go"));
    R.fly(6);
    expect(F().line).toBeNull();
    expect(c.heliSystem("ship")).toBe(t("No carrier at sea: send one first"));
    expect(c.heliSystem("hoist")).toBe(t("The rescuer goes down on the hoist"));
    R.fly(3);
    expect(c.heliSystem("hoist")).toContain(tf("The hoist stopped: {0} of cable", "").slice(0, 12));
    R.fly(0.2);
    expect(c.heliSystem("hoist")).toBe(t("The hoist reels in"));
    // (stopped again hardly out of its door: paid out, not reeled in)
    const L = F().line!;
    L.length = L.asked = HOIST.stowed + 0.05;
    expect(c.heliSystem("hoist")).toBe(t("The hoist pays out"));
  });
  test("lost: nothing hung from it any more, said", () => {
    const { c, F } = taken({ agl: 12 });
    F().lost = "rotor";
    expect(c.heliLine("hook")).toBe(t("⇧X sets it down again where it took off."));
  });
  test("a sling too hard pulled gives; the loads lying are six, the oldest gone; one still in the air is not one", () => {
    const { R, api, c, run, F } = taken({ agl: 12 });
    run().lying = Array.from({ length: 6 }, (_, k) => ({ kind: "crate" as const, lat: 0.5, lon: k / 100, h: 0, heading: 0 }));
    c.heliLine("hook");
    c.heliLine("drop");
    R.fly(6);
    expect([run().lying.length, run().lying[0]!.lon]).toEqual([6, 0.01]);
    c.heliLine("hook");
    const L = F().line!;
    api.ap({ crht: 25 });
    R.fly(12);
    expect(L.free).toBe(false);
    L.v = [0, 0, -60];
    for (let k = 0; k < 30 && !L.free; k++) R.fly(1 / 60);
    expect([L.free, R.msgs.filter((m) => m === t("The sling broke")).length]).toEqual([true, 1]);
    // (let go over a cliff: gone from sight, lying nowhere)
    const n = run().lying.map((x) => x.lon);
    F().floorAt = () => null;
    L.down = false;
    L.r[2] = -500;
    R.fly(1 / 60);
    expect([F().line, run().lying.map((x) => x.lon)]).toEqual([null, n]);
  });
  test("its rotor in the leaves: said once", () => {
    const { R, F } = taken({ agl: 40 });
    F().twigs = 0.3;
    R.fly(0.5);
    expect(R.msgs.filter((m) => m === t("The rotor cuts into the leaves: out of there")).length).toBe(1);
  });
  test("put in the air after a loss: the others told it is back, its floats, its starters, its warnings as new", () => {
    const { R, c, F, run } = taken({ agl: 40 });
    let back = 0;
    c.onCraftBack = () => void back++;
    c.heliAir({ ...LAND, h: GROUND + 60 });
    expect(back).toBe(0);
    F().lost = "tail";
    run().swelling = run().told.twigs = true;
    run().sys.cranking = [true, true];
    run().about.in = run().about.far.in = 9;
    c.heliAir({ ...LAND, h: GROUND + 60 });
    expect([back, run().swelling, run().told.twigs, run().sys.cranking]).toEqual([1, false, false, [false, false]]);
    expect([run().about.in, run().about.far.in]).toEqual([0, 0]);
    R.fly(0.5);
    expect(F().floats).toBe(0);
  });
  test("an engine lit from its starter: said once", () => {
    const { R, c } = taken();
    c.heliSystem("engine1");
    R.fly(25);
    c.heliSystem("engine1");
    R.fly(40);
    expect(R.msgs.filter((m) => m === tf("Engine {0} running", 1)).length).toBe(1);
    expect(c.heliRun!.sys.cranking[0]).toBe(false);
  });
});

describe("its way, flown by itself", () => {
  test("a ship gone while it flies to it: its hover held, said; a deck not read yet: said", () => {
    const { R, c, api, run } = taken({ at: SEA, ground: (q) => geoidUnder(q) });
    c.carrierSpawn("ford", { lat: SEA.lat + 4000 / M, lon: SEA.lon, heading: 70, speed: 12, seed: 3 });
    R.fly(0.2);
    expect(api.ship()).toContain(CARRIER.ford.name);
    R.fly(5);
    const F = run().flight;
    // (told from the ship's way: level, whatever the Earth's roundness and the swell say)
    expect(Math.hypot(F.follow![0], F.follow![1])).toBeWithin(11, 13);
    expect(F.follow![2]).toBe(0);
    c.carriers = [];
    R.fly(0.1);
    expect([run().go, R.msgs.includes(t("The ship is not at sea any more: the hover held"))]).toEqual([null, true]);
  });
  test("what stands about it is read twice a second, not at each frame; the far, less often; its frame moved, again", () => {
    const { R, api, F } = taken({ agl: 60 });
    const W = F().world.solids!;
    let near = 0,
      far = 0;
    F().world.solids = (...a) => {
      if (a[2] === 150) near++;
      else if (a[2]! > 200) far++;
      return W.apply(F().world, a);
    };
    api.go({ lat: LAND.lat + 2500 / M, lon: LAND.lon, name: "THERE" });
    R.fly(1);
    near = far = 0;
    R.fly(6);
    expect(near).toBeWithin(9, 26);
    expect(far).toBeWithin(3, 7);
  });
  test("what is read of the ground there: once from afar, once over it; the way there straight on", () => {
    const there = { lat: LAND.lat + 400 / M, lon: LAND.lon };
    const { R, api, run } = taken({ agl: 40 });
    // (a mast where it lands)
    const seg = Float32Array.of(-0.3, 2, 0.3, 2, 0.3, 2, 0.3, 2.6, 0.3, 2.6, -0.3, 2.6, -0.3, 2.6, -0.3, 2);
    setNearBuildingsSolids(() => [{ origin: there, leaves: [{ seg, bottom: GROUND, top: GROUND + 14 }] }]);
    api.go({ ...there, name: "THERE", land: true });
    const phases = new Set<string>();
    for (let k = 0; k < 400 && run().go; k++) {
      R.fly(0.25);
      if (run().go) phases.add(run().go!.at.phase);
    }
    expect(run().go).toBeNull();
    expect(R.msgs.filter((m) => m.startsWith("Something stands there")).length).toBeWithin(1, 2);
    expect(api.state()).toMatchObject({ onGround: true, lost: null });
  });
  const G = (o: Partial<GoSensed> = {}): GoSensed =>
    ({
      ...{ east: 0, north: 900, there: 0, height: 60, radar: 60, ve: 0, vn: 30, heading: 0, onGround: false, ahead: () => 0 },
      ...o,
    }) as GoSensed;
  test("a tower on its way: slower, until it is over it", () => {
    const speedOver = (tops?: GoSensed["tops"]) => {
      const g = newGo({ land: false, hover: 12, through: false, phase: "cruise", v: 40 });
      for (let k = 0; k < 200; k++) goStep(g, G({ tops }), 0.1);
      return g.v;
    };
    const clear = speedOver(() => Number.NEGATIVE_INFINITY);
    expect(clear).toBe(speedOver());
    expect(speedOver((x) => (x > 100 && x < 130 ? 300 : 0))).toBeLessThan(clear * 0.5);
    expect(speedOver((x) => (x > 100 && x < 130 ? 20 : 0))).toBe(clear);
  });
});

describe("what stands about it", () => {
  test("no floor known there: beside it, not on it; a mast by its middle", () => {
    expect(clearSpot([], 0, 0, () => 5)).toEqual([0, 0]);
    expect(clearSpot([], 0, 0, (x, y) => (Math.hypot(x, y) < 0.1 ? null : 0))).not.toEqual([0, 0]);
    // (its depth in the mast, not in the disc's edge past it)
    const mast = cylinder(3, 0, 0.4, -10, 10, "wood");
    const edge = cylinder(5.5, 0, 0.4, -10, 10, "wood");
    expect(discDepth(mast, [0, 0, 0], [0, 0, 1])).toBeCloseTo(0.45, 1);
    expect(discDepth(edge, [0, 0, 0], [0, 0, 1])).toBeWithin(0.2, 0.42);
  });
  const block = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) =>
    prism([x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0], z0, z1);
  const AT = { lat: 0.75, lon: 0.1, heading: Math.PI / 2 };
  const LET_GO = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
  let solids: Collider[] = [];
  const flown = () => {
    solids = [];
    const F = new HeliFlight(AT, () => 100);
    F.world = { solids: () => solids };
    return F;
  };
  test("set down again: still, its rotor at its speed, both engines whole and out of their idle", () => {
    const F = flown();
    F.placeAir({ ...AT, h: 160 }, 30);
    F.state.w.set([0.4, 0.3, 0.2]);
    F.state.heli.rotor.omega = 5;
    F.state.idle = [true, true];
    F.place(AT);
    expect([[...F.state.v], [...F.state.w], F.state.idle]).toEqual([
      [0, 0, 0],
      [0, 0, 0],
      [false, false],
    ]);
    expect(F.state.heli.rotor.omega).toBeGreaterThan(30);
    for (let k = 0; k < 60; k++) F.advance(1 / 60, LET_GO);
    expect(Math.hypot(F.state.p[0]!, F.state.p[1]!)).toBeLessThan(0.05);
  });
  test("set down on a roof: on it at once", () => {
    const F = flown();
    solids = [block(-20, -20, 20, 20, -2, 12)];
    F.place(AT);
    expect([F.floored, F.onGround]).toEqual([true, true]);
    expect(F.state.p[2]! + H145.skids[0]![2]).toBeCloseTo(12, 0);
  });
  test("a finer relief come in under it, standing: it goes with it, its skids where they were; in the air, it stays", () => {
    let h: number | null = 100;
    const F = new HeliFlight(AT, () => h);
    for (let k = 0; k < 120; k++) F.advance(1 / 60, LET_GO);
    const z = F.state.p[2]!;
    h = 103;
    F.advance(1 / 60, LET_GO);
    expect(F.state.p[2]! - z).toBeCloseTo(3, 1);
    let fast = 0;
    for (let k = 0; k < 60; k++) {
      F.advance(1 / 60, LET_GO);
      fast = Math.max(fast, Math.hypot(...F.state.v));
    }
    // (its skids' hold moved with it: nothing pulls it back)
    expect(fast).toBeLessThan(0.1);
    F.placeAir({ ...AT, h: 140 }, 0);
    const up = F.state.p[2]!;
    h = 101;
    F.advance(1 / 60, LET_GO);
    expect(Math.abs(F.state.p[2]! - up)).toBeLessThan(0.1);
    // (no ground known yet: held there; it comes: on it)
    h = null;
    const W = new HeliFlight(AT, () => h);
    W.advance(1 / 60, LET_GO);
    expect([W.onGround, Math.hypot(...W.state.v)]).toEqual([false, 0]);
    h = 250;
    W.state.v.set([1, 1, 1]);
    W.advance(1 / 60, LET_GO);
    expect(W.onGround).toBe(true);
    expect(W.geodetic().h + H145.skids[0]![2]).toBeCloseTo(250, 0);
  });
  /** hovering, going east at `v` m/s towards what stands `x` metres ahead */
  const towards = (what: Collider[], v: number, s: number, each: (F: HeliFlight) => void = () => {}) => {
    const F = flown();
    solids = what;
    F.placeAir({ ...AT, h: 160 }, v);
    F.afcs.ahead = v;
    for (let k = 0; k < s * 60 && !F.lost; k++) {
      F.advance(1 / 60, LET_GO);
      each(F);
    }
    return F;
  };
  test("a skid against a post's side: lost; the same post lower than a step: stepped over", () => {
    // (under its hull's points, on its left skid's way alone)
    const post = (top: number) => [block(9, 0.9, 9.4, 1.7, -4, top)];
    expect(towards(post(-0.75), 3, 4)).toMatchObject({ lost: "hull", struck: "structure" });
    expect(towards(post(-1.5), 3, 4).lost).toBeNull();
    // (come into view round it: not struck)
    expect(towards([block(1.9, 1, 2.3, 1.5, -4, -0.75)], 0, 1).lost).toBeNull();
  });
  test("its blades' tips in the leaves: held back, shaken; lost further in", () => {
    const wood = (r: number) => [cylinder(12, 5.2 + r, r, -3, 5, "foliage")];
    let shaken = 0;
    const clear = towards([], 4, 3);
    const F = towards(wood(2), 4, 3, (x) => void (shaken = Math.max(shaken, Math.abs(x.state.w[0]!), Math.abs(x.state.w[1]!))));
    expect(F.lost).toBeNull();
    expect(F.twigs).toBeGreaterThan(0.1);
    expect(shaken).toBeGreaterThan(0.004);
    expect(clear.state.p[0]! - F.state.p[0]!).toBeGreaterThan(0.05);
    expect(towards([cylinder(12, 3, 2, -3, 5, "foliage")], 4, 3)).toMatchObject({ lost: "rotor", struck: "tree" });
  });
  test("what its speeds are told from changes: what it asks flies it on as it did, no place held", () => {
    const F = flown();
    F.placeAir({ ...AT, h: 160 }, 0);
    for (let k = 0; k < 240; k++) F.advance(1 / 60, LET_GO);
    expect(F.afcs.place).not.toBeNull();
    F.follow = [10, 0, 0];
    F.advance(1 / 60, LET_GO);
    expect(F.afcs.ahead).toBeWithin(-10.5, -9.5);
    expect(F.afcs.place).toBeNull();
  });
  test("a ship's side as tall as a step and more, its skid in it: lost", () => {
    const F = flown();
    F.placeAir({ ...AT, h: 160 }, 0);
    F.advance(1 / 60, LET_GO);
    expect(F.lost).toBeNull();
    // (its own points clear of it, then its skids, a step up, in it)
    let asked = 0;
    F.world = { hull: () => ++asked > H145.frail.length };
    F.advance(1 / 60, LET_GO);
    expect([F.lost, F.struck]).toEqual(["hull", "ship"]);
  });
  test("on a roof, the ground's relief finer under it: it stays on its roof; the ground come under it in the air: no jump", () => {
    let h: number | null = 100;
    const roof = [block(-20, -20, 20, 20, -2, 12)];
    const F = new HeliFlight(AT, () => h, { solids: () => roof });
    for (let k = 0; k < 60; k++) F.advance(1 / 60, LET_GO);
    const z = F.state.p[2]!;
    h = 102;
    for (let k = 0; k < 6; k++) F.advance(1 / 60, LET_GO);
    expect([F.lost, F.floored]).toEqual([null, true]);
    expect(F.state.p[2]!).toBeCloseTo(z, 1);
    h = null;
    const A = new HeliFlight(AT, () => h);
    A.placeAir({ ...AT, h: 160 }, 0);
    A.advance(1 / 60, LET_GO);
    h = 100;
    A.advance(1 / 60, LET_GO);
    expect([A.lost, Math.abs(A.geodetic().h - 160) < 0.2]).toEqual([null, true]);
    // (set down again where nothing is known yet: it waits, it does not fall)
    h = null;
    A.place(AT);
    for (let k = 0; k < 30; k++) A.advance(1 / 60, LET_GO);
    expect([A.onGround, Math.hypot(...A.state.v)]).toEqual([false, 0]);
  });
});

describe("an exercise's marks", () => {
  const calm: TaskSample = {
    ...{ dt: 0.1, onGround: false, agl: 3, east: 0, north: 0, dist: 0, speed: 0, climb: 0, turned: 0, nr: 1, engines: 2, touch: 0 },
    ...{ hook: false, hoist: false, lean: 0, crate: null, person: "found", lost: false },
  };
  test("its load's lean only with a load; its rotor's least and its slide only in the air; its last touch", () => {
    const r = new TaskRun(heliTaskOf("hover")!);
    r.stepWith({ ...calm, lean: 40 });
    expect(r.lean).toBe(0);
    r.stepWith({ ...calm, lean: 12, hook: true });
    r.stepWith({ ...calm, lean: 7, hoist: true });
    expect(r.lean).toBe(12);
    r.stepWith({ ...calm, nr: 0.9, speed: 6 });
    r.stepWith({ ...calm, onGround: true, nr: 0.5, speed: 1, touch: 0.7 });
    expect([r.nr, r.slide, r.touch]).toEqual([0.9, 6, 0.7]);
  });
  const task = () => {
    const w = taken();
    return { ...w, T: () => w.c.heliTask! };
  };
  test("begun: its fuel at least, its cabin's load, nothing lying from before; left: what it says; failed: said once", () => {
    const { R, api, c, run, F } = task();
    F().state.fuel = 50;
    F().load = 900;
    run().lying = [{ kind: "crate", lat: 0.6, lon: -2, h: 0, heading: 0 }];
    api.task("hover");
    expect([F().state.fuel >= 400, F().load, run().lying]).toEqual([true, 260, []]);
    R.fly(1);
    R.msgs.length = 0;
    F().lost = "tail";
    R.fly(1);
    const failed = R.msgs.filter((m) => m.includes("not this time"));
    expect([failed.length, R.msgs.some((m) => m.includes("/100"))]).toEqual([1, false]);
    expect(c.heliTask!.run.state).toBe("failed");
  });
  test("begun over the water: refused, none left begun", () => {
    const { api, c, R } = taken({ at: SEA, ground: (q) => geoidUnder(q) });
    R.fly(1);
    c.heliTask = { task: heliTaskOf("hover")! } as never;
    expect(api.task("hover")).toBe(t("Over the water: an exercise begins on land"));
    expect(c.heliTask ?? null).toBeNull();
  });
  test("its crate lies on the ground that has come since; its pad's height read often until the lift-off, then every two seconds", () => {
    const { R, api, c, run } = task();
    api.task("sling");
    expect(run().lying.map((x) => x.kind)).toEqual(["crate"]);
    run().lying[0]!.h = 0;
    R.fly(0.1);
    expect(run().lying[0]!.h).toBeCloseTo(GROUND, 0);
    const pad = c.heliTask!.pad;
    expect(pad.h).toBeCloseTo(GROUND, 0);
    // (standing on it: the fine relief comes in under it then — a pad left 2.3 m up at the DZ des Bois, 29 Dec 2026)
    expect(c.heliTask!.run.step).toBe(0);
    expect(pad.in).toBeLessThanOrEqual(0.2);
    pad.h = 5;
    R.fly(0.3);
    expect(pad.h).toBeCloseTo(GROUND, 0);
    // (under way)
    c.heliTask!.run.step = 1;
    pad.in = 0;
    R.fly(0.1);
    expect(pad.in).toBeGreaterThan(1.5);
    pad.h = 5;
    R.fly(1);
    expect(pad.h).toBe(5);
    R.fly(2);
    expect(pad.h).toBeCloseTo(GROUND, 0);
  });
  test("one that begins in the air where it cannot fly: said why, not begun", () => {
    const { api, c } = task();
    c.heliAir = () => "no";
    expect(api.task("autorotation")).toBe("no");
    expect(c.heliTask ?? null).toBeNull();
  });
  test("one at sea waits on a raft, both drawn; on land, alone", () => {
    const at = { lat: 0.6, lon: -2 };
    const X = (on?: string) =>
      ({
        ...{
          task: { person: { at: "p", on }, places: {} },
          places: { p: at },
          person: "waiting",
          pad: { h: null, in: 0 },
          at: { heading: 0 },
        },
      }) as never;
    setGroundRelief("earth", () => GROUND);
    expect(heliTaskThings(X("raft")).map((x) => x.id)).toEqual(["heli-raft", "heli-castaway"]);
    expect(heliTaskThings(X()).map((x) => x.id)).toEqual(["heli-victim"]);
  });
});

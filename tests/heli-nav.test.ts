import { afterAll, describe, expect, test } from "bun:test";
import { freshAfcs, type Sensed, stepAfcs } from "../src/heli/afcs";
import { heliApi } from "../src/heli/api";
import { H145 } from "../src/heli/h145";
import { HeliFlight } from "../src/heli/flight";
import { type Go, GO, goStep, newGo } from "../src/heli/nav";
import { fleet } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { t, tf } from "../src/i18n";
import { geoidN } from "../src/system/geoid";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

// H3 (docs/PLAN-NAVETTE-HELICOPTERES.md): the H145's autopilot — its upper modes, each on its own axis (src/heli/afcs.ts), its flights to a
// place over the relief (src/heli/nav.ts), its orders in the game (src/controller/heliflight.ts heliAp, heliGo).
const LET_GO = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
const D = 180 / Math.PI;
const M = 6_370_000;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});

describe("its flights to a place", () => {
  /** flown there over a relief told in metres north of its start; what it kept on the way */
  const go = (relief: (n: number) => number, north: number, o: Partial<Go> = {}, wind = [0, 0, 0]) => {
    const at = { lat: 0.8, lon: 0.12, heading: 2 };
    const F = new HeliFlight(at, (lat) => relief((lat - at.lat) * M));
    F.wind.set(wind);
    const G = newGo({ land: true, ...o });
    const T = { lat: at.lat + north / M, lon: at.lon };
    let least = Number.POSITIVE_INFINITY,
      fast = 0,
      sink = 0,
      s = 0;
    for (; s < 600 && G.phase !== "done" && !F.lost; s += 1 / 30) {
      const [e, n] = F.offsetTo(T.lat, T.lon);
      const S = F.sensed();
      const d = Math.hypot(e, n);
      F.afcs.guide = goStep(
        G,
        {
          ...{ east: e, north: n, there: F.groundAt(e, n), height: S.height + H145.skids[0]![2], radar: S.radar },
          ...{ ve: F.state.v[0]!, vn: F.state.v[1]!, heading: S.heading, onGround: S.onGround },
          ahead: (x) => F.groundAt((e / Math.max(d, 1)) * x, (n / Math.max(d, 1)) * x),
        },
        1 / 30,
      );
      F.advance(1 / 30, LET_GO);
      if (d > 700 && north - d > 900) least = Math.min(least, S.radar);
      fast = Math.max(fast, Math.hypot(S.ahead, S.right));
      if (S.radar < 60) sink = Math.min(sink, S.climb);
    }
    const [e, n] = F.offsetTo(T.lat, T.lon);
    return { F, G, s, least, fast, sink, off: Math.hypot(e, n) };
  };
  test("over flat ground: climbs, cruises, comes to the place and sets down on it, gently", () => {
    const r = go(() => 100, 5000);
    expect([r.G.phase, r.F.lost, r.F.onGround]).toEqual(["done", null, true]);
    expect(r.off).toBeLessThan(2.5);
    expect(r.F.touch).toBeLessThan(1);
    expect(r.fast).toBeWithin(55, 68);
    expect(r.least).toBeGreaterThan(45);
    expect(r.s).toBeLessThan(200);
  });
  test("over a ridge 700 m high and down in the valley behind: always 40 m clear, no fall in its own wash", () => {
    const r = go((n) => 400 + 700 * Math.exp(-(((n - 4000) / 900) ** 2)) - 200 * Math.exp(-(((n - 9000) / 1200) ** 2)), 9000);
    expect([r.G.phase, r.F.lost]).toEqual(["done", null]);
    expect(r.least).toBeGreaterThan(40);
    expect(r.off).toBeLessThan(2.5);
    expect(r.s).toBeLessThan(400);
  });
  test("in 12 m/s of wind across: the place still found, held", () => {
    const r = go(() => 0, 2500, { land: false, hover: 20 }, [12, 0, 0]);
    expect(r.G.phase).toBe("done");
    expect(r.off).toBeLessThan(2.5);
    expect(r.F.overGround()! + H145.skids[0]![2]).toBeWithin(17, 23);
  });
  test("where it stands: straight up to its hover, its heading kept", () => {
    const r = go(() => 50, 0, { land: false, hover: 12, heading: 2 });
    expect(r.G.phase).toBe("done");
    expect(r.off).toBeLessThan(2.5);
    expect(r.F.sensed().heading).toBeCloseTo(2, 1);
    expect(r.s).toBeLessThan(30);
  });
  test("the ground there not known: it goes on, over the ground it knows", () => {
    const G = newGo({ phase: "cruise", v: 40 });
    const i = {
      east: 3000,
      north: 0,
      there: null,
      height: 300,
      radar: 80,
      ve: 40,
      vn: 0,
      heading: 1.57,
      onGround: false,
      ahead: () => null,
    };
    const g = goStep(G, i, 0.1);
    expect(g.east).toBeWithin(39, 41);
    expect(g.climb).toBeWithin(-GO.down, 0);
    expect(g.heading).toBeCloseTo(Math.PI / 2, 5);
    // (its speed eased, never jumped to)
    expect(goStep(newGo({ phase: "cruise", v: 10 }), i, 0.1).east).toBeCloseTo(10.26, 2);
  });
});

describe("its upper modes, on the real flight", () => {
  const air = (h: number, v: number) => {
    const F = new HeliFlight({ lat: 0.75, lon: 0.1, heading: 1 }, () => 100);
    expect(F.placeAir({ lat: 0.75, lon: 0.1, heading: 1, h }, v)).toBe(true);
    return F;
  };
  const fly = (F: HeliFlight, s: number, u: Partial<typeof LET_GO> = {}) => {
    for (let k = 0; k < s * 60; k++) F.advance(1 / 60, { ...LET_GO, ...u });
    return F.sensed();
  };
  test("a heading, an airspeed, a height: each reached and held, together", () => {
    const F = air(900, 40);
    const z = F.height() - F.anchor.h;
    Object.assign(F.afcs.up, { hdg: 2.6, ias: 58, alt: z + 120 });
    const s = fly(F, 60);
    expect(s.heading).toBeCloseTo(2.6, 1);
    expect(s.air).toBeWithin(56.5, 59.5);
    expect(s.height - z).toBeWithin(117, 123);
    expect(Math.abs(s.bank)).toBeLessThan(0.08);
    // (a turn of 25° at most on the way)
    const G = air(900, 50);
    G.afcs.up.hdg = -1.8;
    let most = 0;
    for (let k = 0; k < 40; k++) most = Math.max(most, Math.abs(fly(G, 0.5).bank));
    expect(most).toBeWithin(0.3, 0.5);
  });
  test("a climb held; a height over the ground held as the ground rises", () => {
    const F = air(900, 45);
    F.afcs.up.vs = 3;
    expect(fly(F, 12).climb).toBeWithin(2.6, 3.4);
    // (down: it levels off 15 m over the ground)
    F.afcs.up.vs = -5;
    const low = fly(F, 220);
    expect(low.radar).toBeWithin(11, 22);
    expect(F.lost).toBeNull();
    const N = 6_388_000 * Math.cos(0.75);
    const H = new HeliFlight({ lat: 0.75, lon: 0.1, heading: Math.PI / 2 }, (_, lon) => 100 + 0.05 * (lon - 0.1) * N);
    H.placeAir({ lat: 0.75, lon: 0.1, heading: Math.PI / 2, h: 200 }, 40);
    H.afcs.up.crht = 80;
    expect(fly(H, 30).radar).toBeWithin(74, 86);
  });
  test("in « att » an upper mode holds its axis only, the stick the others; a hand on an axis takes it back alone", () => {
    const F = air(900, 45);
    F.afcs.mode = "att";
    const z = F.height() - F.anchor.h;
    F.afcs.up.alt = z;
    F.afcs.up.hdg = 1;
    const s = fly(F, 10, { pitch: 0.05, lever: 0 });
    expect(Math.abs(s.height - z)).toBeLessThan(8);
    expect([F.afcs.up.alt !== null, F.afcs.up.hdg]).toEqual([true, 1]);
    fly(F, 0.1, { roll: 0.3 });
    expect([F.afcs.up.hdg, F.afcs.up.alt !== null] as unknown[]).toEqual([null, true]);
    F.afcs.up.ias = 45;
    fly(F, 0.1, { climb: 0.5 });
    expect([F.afcs.up.alt, F.afcs.up.ias] as unknown[]).toEqual([null, 45]);
    fly(F, 0.1, { pitch: -0.5 });
    expect(F.afcs.up.ias).toBeNull();
  });
  test("the guide flies all four; any hand lets it go", () => {
    const still: Sensed = {
      ...{ bank: 0, pitch: 0, heading: 0, p: 0, q: 0, r: 0, ahead: 0, right: 0, climb: 0, air: 0, slip: 0, east: 0, north: 0, height: 50 },
      ...{ radar: 50, antiTorque: 0, torque: 0.5, nr: 1, onGround: false },
    };
    for (const k of ["roll", "pitch", "yaw", "climb"] as const) {
      const A = freshAfcs();
      A.guide = { east: 3, north: 0, heading: 0, climb: 0 };
      stepAfcs(A, still, LET_GO, 1 / 240);
      expect(A.guide).not.toBeNull();
      expect(A.right).toBe(3);
      stepAfcs(A, still, { ...LET_GO, [k]: 0.4 }, 1 / 240);
      expect(A.guide).toBeNull();
    }
  });
});

describe("its orders in the game", () => {
  const EDWARDS = { lat: 34.905, lon: -117.884 };
  const taken = () => {
    resetFlights();
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.s.wind = 0;
    run.fly(0.1);
    const api = heliApi(run.c);
    api.fly();
    return { run, api };
  };
  test("not flown, or on the ground: refused, said why", () => {
    const { run, api } = taken();
    expect(api.ap()).toBe(t("The autopilot holds it in flight only"));
    expect(api.ap({ hdg: 90 })).toBe(t("The autopilot holds it in flight only"));
    expect(api.land()).toBe(t("Already on the ground"));
    expect(api.plan()).toBe(t("No flight plan: a place chosen on the map, or a plan first"));
    run.s.vessel = "f35";
    run.fly(0.2);
    expect(fleet.active).toBe("f35");
    for (const said of [api.ap(), api.go({ lat: 1, lon: 1 }), api.takeoff(), api.land()]) expect(said).toBe(t("No helicopter flown"));
    expect([run.c.heliApOff(), run.c.heliGoOff()]).toEqual([false, false]);
  });
  test("the key: what it has is held — its height told over the sea —, pressed again let go", () => {
    const { run, api } = taken();
    api.air({ ...EDWARDS, h: 1500, hdg: 120, speed: 45 });
    run.fly(1);
    api.ap();
    const a = api.state()!.ap!;
    expect(a.hdg).toBeWithin(115, 125);
    expect(a.ias).toBeWithin(43, 47);
    expect(a.alt).toBeWithin(1500 - geoidN(EDWARDS.lat / D, EDWARDS.lon / D) - 4, 1500 - geoidN(EDWARDS.lat / D, EDWARDS.lon / D) + 4);
    expect(api.ap()).toBe(t("Autopilot off"));
    expect(api.state()!.ap).toBeNull();
    // (slow, no airspeed is held)
    api.air({ ...EDWARDS, h: 1500, speed: 3 });
    run.fly(1);
    api.ap();
    expect(api.state()!.ap!.ias).toBeNull();
  });
  test("asked in figures: one on the lever at a time, within its limits; null lets one go; from « sas » the hover is taken", () => {
    const { run, api } = taken();
    api.air({ ...EDWARDS, h: 1500, speed: 40 });
    api.mode("sas");
    api.ap({ hdg: 270, ias: 400, vs: 50 });
    let a = api.state()!.ap!;
    expect(api.state()!.mode).toBe("gtc");
    expect(a.hdg).toBeCloseTo(270, 5);
    expect(a.ias).toBeLessThan(78);
    expect(a.vs).toBe(7);
    api.ap({ crht: 1 });
    a = api.state()!.ap!;
    expect([a.vs, a.crht, a.alt] as unknown[]).toEqual([null, 3, null]);
    api.ap({ alt: 20_000, hdg: null });
    a = api.state()!.ap!;
    expect([a.hdg, a.crht]).toEqual([null, null]);
    expect(a.alt).toBeCloseTo(6095, 0);
    expect(api.ap({ hdg: Number.NaN })).toBe(t("The autopilot: a number is needed"));
    // (bare: nothing held any more)
    api.mode("off");
    expect(api.state()!.ap).toBeNull();
    run.fly(0.1);
  });
  test("up to a hover, then to a place, then down: said, done; the stick takes it back", () => {
    const { run, api } = taken();
    expect(api.takeoff()).toBe(t("Taking off to a hover"));
    run.fly(20);
    expect(run.msgs.at(-1)).toBe(tf("Over {0}: the hover held", t("here")));
    let s = api.state()!;
    expect(s.agl).toBeWithin(10, 14);
    expect([s.go, s.holds.place]).toEqual([null, true]);
    expect(api.go({ lat: EDWARDS.lat + 0.018, lon: EDWARDS.lon, name: "North", land: true })).toBe(
      tf("Flying to {0}, to land there", "North"),
    );
    s = api.state()!;
    expect([s.go!.name, s.go!.land, s.go!.left]).toEqual(["North", true, 1]);
    expect(s.go!.dist).toBeWithin(1900, 2100);
    run.fly(150);
    expect(run.msgs.at(-1)).toBe(tf("Landed at {0}", "North"));
    s = api.state()!;
    expect([s.onGround, s.lost, s.go]).toEqual([true, null, null]);
    expect(Math.abs(s.lat - EDWARDS.lat - 0.018) * 111_000).toBeLessThan(3);
    api.go({ lat: EDWARDS.lat, lon: EDWARDS.lon });
    run.fly(15);
    run.c.codes.add("KeyS");
    run.fly(0.2);
    run.c.codes.clear();
    expect(run.msgs.at(-1)).toBe(t("Autopilot off — the stick"));
    expect(api.state()!.go).toBeNull();
    // (left there: it stops and holds, or keeps the speed it has — never flown on by what was asked)
    expect(run.c.heliRun!.flight.afcs.guide).toBeNull();
  }, 20_000);
  test("landing where it is: over where it can stop; its engines off or lost, refused", () => {
    const { run, api } = taken();
    api.air({ ...EDWARDS, h: 760, hdg: 0, speed: 20 });
    const lat = api.state()!.lat;
    expect(api.land()).toBe(t("Landing here"));
    run.fly(60);
    const s = api.state()!;
    expect([s.onGround, s.lost]).toEqual([true, null]);
    // (v²/2a: 285 m ahead)
    expect((s.lat - lat) * 111_000).toBeWithin(240, 330);
    api.engine(1, false);
    api.engine(2, false);
    expect(api.takeoff()).toBe(t("Its engines are off"));
    run.c.heliRun!.flight.lost = "tail";
    expect(api.takeoff()).toBe(t("⇧X sets it down again where it took off."));
  });
  test("along the flight plan: from point to point, down at the last", () => {
    const { run, api } = taken();
    const at = (n: number, e: number, name: string) => ({ name, lat: EDWARDS.lat + n / 111_000, lon: EDWARDS.lon + e / 91_000 });
    run.c.nav.route.wps = [at(0, 0, "PPOS"), at(1500, 0, "ONE"), at(1500, 1500, "TWO")];
    run.c.nav.lnav = null;
    expect(api.plan()).toBe(tf("Flying to {0}", "ONE"));
    expect(api.state()!.go!.left).toBe(2);
    run.fly(170);
    expect(run.msgs).toContain(tf("Flying to {0}, to land there", "TWO"));
    expect(run.msgs.at(-1)).toBe(tf("Landed at {0}", "TWO"));
    // (the map's « fly to »)
    expect(run.c.routeFlyTo("HOME", EDWARDS.lat, EDWARDS.lon)).toBe(tf("Flying to {0}", "HOME"));
    expect(run.c.releaseFlight()).toContain(t("autopilot"));
    expect(api.state()!.go).toBeNull();
  }, 20_000);
});

describe("what a step of its flight asks", () => {
  const sensed = (o: Partial<Parameters<typeof goStep>[1]> = {}) => ({
    ...{ east: 0, north: 1000, there: 100, height: 160, radar: 60, ve: 0, vn: 40, heading: 0.4, onGround: false },
    ahead: () => 100 as number | null,
    ...o,
  });
  const cruise = (o: Partial<Go> = {}) => newGo({ phase: "cruise", v: 40, ...o });
  test("the relief past the place is none of its business; where it is not known, it says nothing", () => {
    // (140 m off: a cliff behind it)
    const near = sensed({ north: 140, height: 112, ahead: (d: number) => (d > 140 ? 900 : 100) });
    expect(goStep(cruise(), near, 0.03).climb).toBeLessThan(1);
    const blind = goStep(cruise(), sensed({ ahead: () => null }), 0.03);
    expect([blind.climb, blind.north].every(Number.isFinite)).toBe(true);
    expect(blind.climb).toBeLessThan(0);
  });
  test("high over the place it slows for the time to come down; one only passed, it does not", () => {
    const high = sensed({ north: 900, height: 900, radar: 800 });
    const [G, P] = [cruise(), cruise({ through: true })];
    for (let k = 0; k < 900; k++) [goStep(G, high, 0.03), goStep(P, high, 0.03)];
    expect(G.v).toBeLessThan(15);
    expect(P.v).toBeGreaterThan(45);
  });
  test("lifting off it goes nowhere first; then its phases say what it does", () => {
    const G = newGo();
    const up = goStep(G, sensed({ height: 101, radar: 1 }), 0.03);
    expect([up.north, G.v, G.phase]).toEqual([0, 0, "climb"]);
    expect(up.climb).toBeGreaterThan(3);
    goStep(G, sensed(), 0.03);
    expect(G.phase).toBe("cruise");
    const S = cruise({ v: 45 });
    goStep(S, sensed(), 0.03);
    expect(S.phase).toBe("slow");
    // (there, still, at its height: over it, the heading it came with kept)
    const over = goStep(S, sensed({ north: 1, height: 112, radar: 12, vn: 0 }), 0.03);
    expect([S.phase, S.heading, over.heading]).toEqual(["done", 0.4, 0.4]);
  });
});

describe("its orders let go", () => {
  const EDWARDS = { lat: 34.905, lon: -117.884 };
  const taken = () => {
    resetFlights();
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    run.s.wind = 0;
    run.fly(0.1);
    const api = heliApi(run.c);
    api.fly();
    return { run, api };
  };
  test("no place, or one that is not a place: refused, nothing flown", () => {
    const { run, api } = taken();
    for (const p of [
      { lat: Number.NaN, lon: 1 },
      { lat: 1, lon: Number.POSITIVE_INFINITY },
      { lat: 91, lon: 0 },
    ])
      expect(api.go(p)).toBe(t("The autopilot: a place is needed"));
    expect(run.c.heliGo([])).toBe(t("The autopilot: a place is needed"));
    expect(api.state()!.go).toBeNull();
  });
  test("the key of the autopilot touches no engine; a flight let go keeps the speed it has; left, it goes nowhere", () => {
    const { run, api } = taken();
    api.air({ ...EDWARDS, h: 1500, hdg: 0, speed: 40 });
    run.fly(1);
    run.c.heliSystem("ap");
    expect(api.state()!.engines).toEqual([true, true]);
    expect(api.state()!.ap).not.toBeNull();
    api.go({ lat: EDWARDS.lat + 0.2, lon: EDWARDS.lon });
    run.fly(8);
    const v = api.state()!.ahead;
    expect(api.apOff()).toBe(t("Autopilot off"));
    expect(run.c.heliRun!.flight.afcs.ahead).toBeCloseTo(v, 1);
    api.go({ lat: EDWARDS.lat + 0.2, lon: EDWARDS.lon });
    run.s.vessel = "f35";
    run.fly(0.2);
    expect(run.c.heliRun!.go).toBeNull();
    expect(api.apOff()).toBe(t("No helicopter flown"));
  });
});

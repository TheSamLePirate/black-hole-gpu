import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { CameraController } from "../src/controls";
import { fleet } from "../src/fleet";
import { HeldCraft, WORLD_FIELDS } from "../src/game/heldcraft";
import { cannotHold, CLEAR, fighting, HeldGuard, holdNow, reliefAhead } from "../src/game/heldpilot";
import { mountVesselNow, setMountVessel } from "../src/mounts";
import { bodyFixedOf, fromBodyFixed, groundVelocity, setGroundRelief } from "../src/system/our-surface";
import { ourState } from "../src/system/our-side";
import { defaultSettings } from "../src/settings";
import { C_MPS, M_SECONDS } from "../src/units";
import type { VesselId } from "../src/vessels";
import { resetFlights } from "./helpers/flight";
import { teardownWorld, WORLDS } from "./verify/flight-world";

// Our craft held while another player is followed (src/game/heldcraft.ts, heldpilot.ts), rule by rule and without a room: what goes with our
// craft and what stays with the page, what each kind is given to fly by, what is watched for it. The whole of it flown, in every order, is
// tests/verify/room-held-explore.test.ts's; here each rule is asked alone, in milliseconds — the mutation bench's first judge.

// biome-ignore lint/suspicious/noExplicitAny: a controller stood in for, its fields read as they are
type Any = Record<string, any>;
beforeEach(() => resetFlights());
afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
});

describe("what goes with our craft, what stays with the page", () => {
  /** an F-35 in the air on the real controller, and what holds it */
  const held = (f: (x: { c: CameraController; H: HeldCraft; lost: string[]; any: Any }) => void) => {
    const run = WORLDS.find((w) => w.id === "air-B")!.setup();
    const lost: string[] = [];
    const H = new HeldCraft({ camera: () => run.c, lost: (w) => void lost.push(w), say: () => {}, key: () => "⇧K" });
    try {
      f({ c: run.c, H, lost, any: run.c as unknown as Any });
    } finally {
      teardownWorld(run);
    }
  };

  test("held once: asked again, the same; nothing of ours flying — on no craft, or another's puppet —: nothing held", () =>
    held(({ c, H }) => {
      c.piloting = false;
      expect([H.begin(), H.c]).toEqual([false, null]);
      c.piloting = true;
      c.puppet = () => null;
      expect([H.begin(), H.c]).toEqual([false, null]);
      c.puppet = null;
      expect(H.begin()).toBe(true);
      const h = H.c;
      expect(H.begin()).toBe(true);
      expect(H.c).toBe(h);
      expect(H.how).toBe("auto");
    }));

  test("not held: a frame, a return, do nothing", () =>
    held(({ c, H }) => {
      expect(() => H.step(1 / 30, c.time)).not.toThrow();
      expect(H.end()).toBe(false);
    }));

  test("the eye that looked round ours comes back to it first; a room's free fight stays the page's", () =>
    held(({ H, any }) => {
      any.spectator = {};
      let stopped = 0;
      any.stopSpectator = () => void (stopped++, (any.spectator = null));
      any.combat = { net: {}, status: "run", free: true };
      H.begin();
      expect(stopped).toBe(1);
      expect(H.c!.combat).toBeNull();
      expect(H.c!.scripted).toBe(true);
    }));

  test("no pad, no screen, no camera of its own: its radar's picture drawn only for an intercept or a crew", () => {
    const radar = spyOn(CameraController.prototype, "radarStep").mockImplementation(() => {});
    const mount = spyOn(CameraController.prototype, "stepMount").mockImplementation(() => {});
    try {
      held(({ H }) => {
        H.begin();
        radar.mockClear();
        mount.mockClear();
        H.c!.radarStep(0.1);
        H.c!.stepMount(0.1 as never);
        expect([radar.mock.calls.length, mount.mock.calls.length]).toEqual([0, 0]);
        H.watched = true;
        H.c!.radarStep(0.1);
        expect(radar.mock.calls.length).toBe(1);
      });
      held(({ H, any }) => {
        any.icpt = {};
        H.begin();
        radar.mockClear();
        H.c!.radarStep(0.1);
        expect(radar.mock.calls.length).toBe(1);
      });
    } finally {
      radar.mockRestore();
      mount.mockRestore();
    }
  });

  test("the page flies on, aboard, in a flight that is none of ours, the world's things with it; our radar's sources aside, then back", () =>
    held(({ c, H }) => {
      const own = c.radarSources;
      own.set("x", (() => []) as never);
      const world = WORLD_FIELDS.map((k) => (c as unknown as Any)[k]);
      H.begin();
      expect([c.piloting, c.flightGen]).toEqual([true, -1]);
      expect(WORLD_FIELDS.map((k) => (c as unknown as Any)[k])).toEqual(world);
      expect(H.c!.radarSources).not.toBe(own);
      expect([H.c!.radarSources.size, c.radarSources === own]).toEqual([0, false]);
      H.end();
      expect(c.radarSources).toBe(own);
      H.begin();
      expect(c.flightGen).toBe(-2);
    }));

  test("lost while held: told once, kept; forgotten when it is held anew; lost before: not told again", () => {
    held(({ H, lost }) => {
      H.begin();
      const guard = (H as unknown as Any).guard;
      H.c!.onCraftLost!("struck" as never);
      H.c!.onCraftLost!("again" as never);
      expect([H.why, lost]).toEqual(["struck", ["struck"]]);
      H.end();
      H.begin();
      expect(H.why).toBeNull();
      // (what it was told and what it watched are the new flight's)
      expect((H as unknown as Any).guard).not.toBe(guard);
    });
    held(({ H, lost, any }) => {
      any.airFlight.failure = { why: "x" };
      H.begin();
      H.c!.onCraftLost!("struck" as never);
      expect([H.why, lost]).toEqual([null, []]);
    });
  });

  test("what counts beyond the moment reaches the page's own listener; a report taken off the screen is none", () =>
    held(({ H, any }) => {
      const told: unknown[][] = [];
      any.onFlightReport = (...x: unknown[]) => void told.push(x);
      H.begin();
      (H.c as unknown as Any).onFlightReport("mark", 2);
      (H.c as unknown as Any).onFlightReport(null);
      expect(told).toEqual([["mark", 2]]);
    }));

  test("his fleet is his: what he burns, drops or docks is not ours, ours not his; the ones we left stay, his own never stood", () =>
    held(({ c, H }) => {
      const F = fleet as unknown as Any;
      const mine = fleet.active;
      F.free = { lander: { X: [1, 2, 3], V: [0, 0, 0] } };
      F.links = [
        { a: mine, b: "lander", kept: 0 },
        { a: "endurance", b: "ranger", kept: 1 },
      ];
      F.stack = { tank: 5 };
      F.cargo = { kg: 7 };
      setMountVessel("endurance");
      H.begin();
      expect(F.links.map((l: Any) => l.kept)).toEqual([1]);
      expect([F.stack, F.cargo]).toEqual([null, null]);
      const parts = ["config", "systems", "hole", "spent", "fuel", "payload"];
      for (const k of parts) F[k].witness = 1;
      F.shuttle.witness = 1;
      F.free.lander.X[0] = 99;
      F.free.ranger = { X: [0, 0, 0], V: [0, 0, 0] };
      setMountVessel("lander");
      const ours = H.run(() => ({
        ...{ active: fleet.active, links: F.links.length, stack: F.stack, cargo: F.cargo, x: F.free.lander.X[0], mounts: mountVesselNow() },
        ...{ seen: [...parts, "shuttle"].filter((k) => "witness" in F[k]), pose: fleet.activePose?.() },
      }))!;
      expect(ours).toMatchObject({ active: mine, links: 2, stack: { tank: 5 }, cargo: { kg: 7 }, x: 1, seen: [] });
      expect([ours.mounts, mountVesselNow()]).toEqual(["endurance", "lander"]);
      expect(ours.pose).toEqual(H.run((h) => h.activePoseNow()) as never);
      H.c!.update = () => true;
      H.step(1 / 30, c.time);
      expect(Object.keys(F.free)).toEqual(["lander"]);
      const now = { marker: true } as never;
      H.end();
      c.activePoseNow = () => now;
      expect(fleet.activePose?.()).toBe(now);
      expect([F.links.length, F.stack, F.free.lander.X[0]]).toEqual([2, { tank: 5 }, 1]);
    }));

  test("its frame: flown on, the page's settings with it, not his craft's; watched", () =>
    held(({ c, H }) => {
      H.begin();
      const h = H.c!;
      const flown: unknown[][] = [];
      h.update = (...x: unknown[]) => flown.push(x) > 0;
      const kind = h.s.vessel;
      c.s.vessel = "a320";
      c.s.sound = !h.s.sound;
      let watched = 0;
      (H as unknown as Any).guard = { step: () => void watched++ };
      H.step(1 / 30, 12);
      expect([flown, watched]).toEqual([[[1 / 30, 12]], 1]);
      expect([h.s.vessel, h.s.sound]).toEqual([kind, c.s.sound]);
    }));

  test("back: the page follows no one, its clock where it has come to, the pads as heard meanwhile, our craft's settings", () =>
    held(({ c, H }) => {
      const kind = c.s.vessel;
      H.begin();
      c.puppet = () => null;
      c.followsOther = true;
      c.s.vessel = "a320";
      const pads = c.pads.room;
      (c as unknown as Any).prevTime = 41;
      c.time = 42;
      expect(H.end()).toBe(true);
      expect([H.c, c.puppet, c.followsOther, c.time, (c as unknown as Any).prevTime, c.s.vessel]).toEqual([
        null,
        null,
        false,
        42,
        41,
        kind,
      ]);
      expect(c.pads.room).toBe(pads);
    }));

  test("the pilot ejected: the craft he left falls with ours, the page's hand off it; back, placed again, the eye on him if he is seen", () => {
    for (const onPilot of [true, false])
      held(({ c, H, any }) => {
        const wreck = { p: bodyFixedOf("earth", 34.9, -117.9, 900), v: [0, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1], end: null };
        any.ejection = { wreck, onPilot };
        c.puppet = () => null;
        let eye = 0;
        c.onEjectView = () => void eye++;
        expect(H.begin()).toBe(true);
        expect([H.how, !!c.puppet]).toEqual(["ejected", false]);
        expect(H.run((h) => h.puppet?.())).toBeTruthy();
        H.end();
        expect(c.puppet?.()).toBeTruthy();
        expect(eye).toBe(onPilot ? 1 : 0);
      });
  });
});

// ── what flies it, what is watched: on a controller that says what it is asked ──
const T0 = 0;
type Asked = [string, ...unknown[]][];
/** A craft 1 000 m over the plain west of Edwards, flying east at `kt` m/s, as heldpilot.ts reads it; `asked`: what it was asked. */
function craft(kind: VesselId, over: Any = {}, speed = 100, h = 1000) {
  fleet.active = kind;
  const asked: Asked = [];
  const say =
    (k: string) =>
    (...x: unknown[]) => (asked.push([k, ...x]), "");
  const q = bodyFixedOf("earth", 34.9, -118.5, h);
  const X = fromBodyFixed("earth", q, T0);
  const E = ourState("earth", T0);
  const up = [0, 1, 2].map((k) => X[k]! - E.pos[k]!);
  const g = groundVelocity("earth", X, T0);
  // (east: along the ground's own turning)
  const spin = [0, 1, 2].map((k) => g[k]! - E.vel[k]!);
  const l = Math.hypot(...spin);
  const V = [0, 1, 2].map((k) => g[k]! + ((spin[k]! / l) * speed) / C_MPS);
  const nav = { ref: "earth", X, V, refPos: E.pos, t: T0 };
  const c: Any = {
    ...{
      s: defaultSettings(),
      landed: null,
      rolling: false,
      ourLanded: null,
      pads: { on: null },
      docked: false,
      ejection: null,
      form: null,
    },
    ...{ airFlight: { inAir: true, failure: null }, stovl: { on: false }, jetModes: { alt: null, hdg: null }, nav: { on: { v: false } } },
    ...{ combat: null, ascent: null, entryRun: null, tfAgl: null, droneRun: null, heliRun: null, a320Fmgc: null, a320FmgcIn: null },
    pilot: { auto: "none", hold: "none", throttle: 0.2, setAuto: say("setAuto") },
    flownHeli: () => null,
    flownDrone: () => null,
    geoNow: () => ({ alt: h, track: Math.PI / 2 }),
    ourNav: () => nav,
    activePoseNow: () => ({ X, V, ax: [], t: T0 }),
    up,
    ...Object.fromEntries(["apSet", "formOff", "heliGoOff", "heliMode", "heliAp", "droneSetMode", "droneSystem"].map((k) => [k, say(k)])),
    heliGo: (...x: unknown[]) => (asked.push(["heliGo", ...x]), "landing by itself"),
    ...over,
  };
  return { c: c as CameraController, any: c, asked, nav };
}
const heliOf = (over: Any = {}) => ({
  ...{ onGround: false, height: () => 300, anchor: { h: 700 }, sensed: () => ({ ahead: 30, right: 0 }) },
  ...{ afcs: { up: { alt: 300, hdg: null } } },
  ...over,
});
/** a helicopter's run, its craft */
const heli = (H = heliOf(), run: Any = {}) => ({ flownHeli: () => H, heliRun: { go: null, tour: null, ...run } });

describe("left to itself, or not", () => {
  const war = (over: Any = {}) => ({ status: "run", free: false, net: null, world: { targets: [], missiles: [] }, ...over });
  const foe = { alive: true, friendly: false, kind: "fighter" };
  const missile = { alive: true, owner: "red" };
  test.each([
    ["no fight", null, {}, null],
    ["over", war({ status: "won", net: {} }), {}, null],
    ["a room's free one", war({ free: true, net: {} }), {}, null],
    ["on the ground", war({ net: {} }), { landed: {} }, null],
    ["ejected", war({ net: {} }), { ejection: {} }, null],
    ["a match", war({ net: {} }), {}, "match"],
    ["a foe alive", war({ world: { targets: [foe], missiles: [] } }), {}, "war"],
    ["a missile about", war({ world: { targets: [], missiles: [missile] } }), {}, "war"],
    ["none left", war({ world: { targets: [{ ...foe, alive: false }], missiles: [{ ...missile, alive: false }] } }), {}, null],
  ] as [string, unknown, Any, string | null][])("a fight: %s", (_, combat, over, want) => {
    const { c } = craft("f35", { combat, ...over });
    expect(fighting(c)).toBe(want as never);
    const no = cannotHold(c);
    if (want === "match") expect(no).toContain("In a match");
    else if (want) expect(no).toContain("In a fight");
    else expect(no).toBeNull();
  });

  test("the Shuttle gliding by hand is not left; under its autopilot, standing, or in orbit, it is", () => {
    expect(cannotHold(craft("shuttle").c)).toContain("glides by hand");
    for (const over of [{ entryRun: {} }, { pilot: { auto: "land" } }, { landed: {} }, { airFlight: { inAir: false } }])
      expect(cannotHold(craft("shuttle", over).c)).toBeNull();
    expect(cannotHold(craft("ranger").c)).toBeNull();
  });
});

describe("what it is given to fly by", () => {
  const given = (kind: VesselId, over: Any = {}, speed?: number, h?: number) => {
    const w = craft(kind, over, speed, h);
    return [holdNow(w.c), w.asked, w.any.pilot.throttle] as [string, Asked, number];
  };
  test("on another player's wing: let go first; on a traffic airliner's, kept", () => {
    expect(given("f35", { form: { slot: 3 } })[1][0]).toEqual(["formOff"]);
    expect(given("f35", { form: { slot: -1 } })[1].some(([k]) => k === "formOff")).toBe(false);
  });
  test("ejected, standing: nothing asked", () => {
    expect(given("f35", { ejection: {} })).toEqual(["ejected", [], 0.2]);
    for (const over of [{ landed: {} }, { rolling: true }, { ourLanded: {} }, { pads: { on: "lc39a" } }, { docked: true }])
      expect(given("f35", over)).toEqual(["ground", [], 0.2]);
    expect(given("h145", heli(heliOf({ onGround: true })))).toEqual(["ground", [], 0.2]);
  });
  test("an aircraft: hands off, its autopilot whole; a hold engaged, its autothrust alone; a guidance, nothing", () => {
    expect(given("f35")).toEqual(["auto", [["apSet", { ap: true, athr: true }]], 0.2]);
    expect(given("f35", { jetModes: { alt: 900, hdg: null } })).toEqual(["auto", [["apSet", { athr: true }]], 0.2]);
    expect(given("f35", { orbitRun: {}, jetModes: { alt: 900, hdg: null }, ilsRun: {} })).toEqual(["auto", [], 0.2]);
    expect(given("f35", { stovl: { on: true } })).toEqual(["auto", [], 0.2]);
    expect(given("a320", { a320FmgcIn: { ias: 250 } })[1][0]).toEqual(["apSet", { alt: 1000, ap: true, athr: true, spd: 250 * 0.514444 }]);
  });
  test("a helicopter: fast, its autopilot; slow, over its place; what it is already asked kept; off another's wing", () => {
    const free = { afcs: { up: { alt: null, hdg: null } } };
    expect(given("h145", heli(heliOf(free)))).toEqual(["auto", [["heliAp"]], 0.2]);
    expect(given("h145", heli(heliOf({ ...free, sensed: () => ({ ahead: 3, right: 3 }) })))).toEqual(["auto", [["heliMode", "gtc"]], 0.2]);
    expect(given("h145", heli(heliOf()))).toEqual(["auto", [], 0.2]);
    expect(given("h145", heli(heliOf(free), { go: { to: [{}] } }))).toEqual(["auto", [], 0.2]);
    expect(given("h145", heli(heliOf(free), { tour: {} }))).toEqual(["auto", [], 0.2]);
    expect(given("h145", heli(heliOf(free), { go: { to: [{ wing: 2 }] } }))[1]).toEqual([["heliGoOff"]]);
  });
  test("a drone: over its place if it can; else level, its height held, its stick centred", () => {
    const drone = (nav: unknown, altHold: boolean) => ({
      flownDrone: () => ({}),
      droneRun: { flight: { nav, onGround: false }, radio: { switches: { altHold } } },
    });
    expect(given("drone", drone({}, false))).toEqual(["auto", [], 0.2]);
    const level = ["droneSetMode", "angle"] as [string, string];
    expect(given("drone", drone(null, false))).toEqual(["drift", [level, ["droneSystem", "althold"]], 0.5]);
    expect(given("drone", drone(null, true))).toEqual(["drift", [level], 0.5]);
  });
  test("a spacecraft: its autopilot or its hold kept; falling, a hover; the Endurance and an orbit left alone", () => {
    expect(given("ranger", { pilot: { auto: "land", hold: "none" } })[0]).toBe("auto");
    expect(given("ranger", { pilot: { auto: "none", hold: "prograde" } }).slice(0, 2)).toEqual(["orbit", []]);
    expect(given("ranger", { ascent: {} }).slice(0, 2)).toEqual(["auto", []]);
    expect(given("ranger")).toEqual(["auto", [["setAuto", "hover"]], 0.2]);
    expect(given("endurance").slice(0, 2)).toEqual(["orbit", []]);
    expect(given("ranger", {}, 8000 - 380, 500_000).slice(0, 2)).toEqual(["orbit", []]);
  });
});

/** the plain level at the ellipsoid, a plateau of `m` metres from `lon` east on */
const ridge = (m: number, lon = -118.45) => setGroundRelief("earth", (q) => ((Math.atan2(q[1], q[0]) * 180) / Math.PI > lon ? m : 0));

describe("what is watched for it", () => {
  const watch = (w: ReturnType<typeof craft>, times = [0], G = new HeldGuard()) => {
    const said: string[] = [];
    for (const s of times) G.step(w.c, s / M_SECONDS, (x) => void said.push(x), "⇧K");
    return { said, G };
  };

  test("the relief ahead: how much higher, in how long; none about the Sun or a gas giant", () => {
    ridge(0);
    const flat = reliefAhead(craft("f35", {}, 200, 1200).c, 300)!;
    expect(flat.up).toBeWithin(-905, -890);
    ridge(1500);
    const w = craft("f35", {}, 200, 1200);
    const R = reliefAhead(w.c, 300)!;
    expect(R.up - flat.up).toBeWithin(1490, 1510);
    expect(R.s).toBeWithin(20, 26);
    for (const nav of [null, { ...w.nav, ref: "sun" }, { ...w.nav, ref: "jupiter" }])
      expect(reliefAhead(craft("f35", { ourNav: () => nav }).c, 300)).toBeNull();
  });

  // (at 1 200 m, a plateau 4.6 km ahead: 23 s at 200 m/s)
  const fly = (kind: VesselId, plateau: number, over: Any = {}) => {
    ridge(plateau);
    return craft(kind, { jetModes: { alt: 1200, hdg: 1 }, ...over }, 200, 1200);
  };
  const turns = expect.stringContaining("it turns back");

  test("an aircraft raised over what is ahead, by fifty metres; clear of it or already asked higher, left alone", () => {
    const up = fly("f35", 1500);
    expect(watch(up).said).toEqual([]);
    expect(up.asked).toHaveLength(1);
    const alt = (up.asked[0]![1] as Any).alt as number;
    expect(alt % 50).toBe(0);
    expect(alt).toBeWithin(1500 + CLEAR.plane - 10, 1500 + CLEAR.plane + 60);
    for (const w of [fly("f35", 1500, { jetModes: { alt: 3000, hdg: 1 } }), fly("f35", 0)]) {
      if (w.any.jetModes.alt === 3000) ridge(1500);
      else ridge(0);
      expect(watch(w).said).toEqual([]);
      expect(w.asked).toEqual([]);
    }
    // (the A320's altitude is asked of its FMGC: told again each time)
    const bus = fly("a320", 1000, { jetModes: { alt: 3000, hdg: 1 }, a320Fmgc: { ap: true } });
    watch(bus);
    expect(bus.asked.map(([k, x]) => [k, Object.keys(x as Any)])).toEqual([["apSet", ["alt"]]]);
  });

  test("too steep: turned back, said once until it is clear; then again", () => {
    const w = fly("f35", 6000);
    const { said, G } = watch(w, [0, 1, 2]);
    expect(said).toEqual([turns]);
    const back = w.asked.filter(([, x]) => "hdg" in (x as Any));
    expect(back.map(([k, x]) => [k, (x as Any).hdg])).toEqual([["apSet", expect.closeTo(1.5 * Math.PI, 9)]]);
    ridge(0);
    watch(w, [3], G);
    ridge(6000);
    expect(watch(w, [4], G).said).toEqual([turns]);
  });

  test("a guidance, a route or the terrain following fly their own heights; an orbit is watched; on the ground or no place known, nothing", () => {
    for (const over of [
      { ilsRun: {} },
      { nav: { on: { v: true } } },
      { tfAgl: 60 },
      { airFlight: { inAir: false } },
      { geoNow: () => undefined },
      { ourNav: () => null },
    ]) {
      const w = fly("f35", 1500, over);
      expect(watch(w).said).toEqual([]);
      expect([Object.keys(over), w.asked]).toEqual([Object.keys(over), []]);
    }
    // (nor is an altitude that is none asked of the A320, told its own each time)
    const bus = fly("a320", 1000, { a320Fmgc: { ap: true }, geoNow: () => undefined });
    watch(bus);
    expect(bus.asked).toEqual([]);
    const o = fly("f35", 1500, { orbitRun: {} });
    watch(o);
    expect(o.asked).toHaveLength(1);
    const ship = fly("ranger", 1500);
    watch(ship);
    expect(ship.asked).toEqual([]);
  });

  test("a helicopter: a hundred metres to spare, turned back by its own autopilot; on a route or its height free, left alone", () => {
    const at = (alt: number | null, run: Any = {}) => heli(heliOf({ height: () => 1200, anchor: { h: 0 }, afcs: { up: { alt } } }), run);
    const up = fly("h145", 1150, at(1200));
    expect(watch(up).said).toEqual([]);
    expect(up.asked).toEqual([["heliAp", { alt: expect.any(Number) }]]);
    expect((up.asked[0]![1] as Any).alt).toBeWithin(1245, 1260);
    const steep = fly("h145", 3000, at(1200));
    expect(watch(steep).said).toEqual([turns]);
    expect(steep.asked[0]).toEqual(["heliAp", { hdg: expect.closeTo(270, 9) }]);
    // (asked already, its climb under way; its height free; on its way somewhere)
    for (const over of [at(1300), at(null), at(1200, { go: { to: [{}] } })]) {
      const w = fly("h145", 1150, over);
      watch(w);
      expect(w.asked).toEqual([]);
    }
  });

  test("its fuel: said at ten minutes, then at three; a helicopter then lands; filled meanwhile, counted anew", () => {
    ridge(0);
    const burn = (kind: VesselId, over: Any, kgs: (number | undefined)[], step = 30) => {
      const w = craft(kind, { jetModes: { alt: 1000, hdg: 1 }, ...over });
      const G = new HeldGuard();
      const said = kgs.map((kg, i) => {
        (fleet.fuel as Any)[kind] = kg;
        return watch(w, [i * step], G).said.join("|");
      });
      return { said: said.map((x) => x.replace(/^.*: (\d+) min of fuel left/, "$1 min")), asked: w.asked };
    };
    // (a kilogram a second)
    expect(burn("f35", {}, [660, 630, 600, 570, 540]).said).toEqual(["", "", "", "10 min", ""]);
    // (ten times that at once: both passed, said once)
    expect(burn("f35", {}, [930, 900, 870, 570, 540]).said).toEqual(["", "", "", "1 min", ""]);
    const H = burn("h145", heli(), [220, 190, 160, 130]);
    expect(H.said).toEqual(["", "3 min", "3 min|landing by itself", ""]);
    expect(H.asked).toEqual([["heliGo", null, true]]);
    // (looked at every twenty seconds, no oftener)
    expect(burn("f35", {}, [600, 595, 590, 585], 5).said).toEqual(["", "", "", ""]);
    // (filled meanwhile: what it burns is counted from there; a craft whose fuel is not counted)
    expect(burn("f35", {}, [300, 9000, 8999, 8998]).said).toEqual(["", "", "", ""]);
    expect(burn("f35", {}, [undefined, undefined]).said).toEqual(["", ""]);
  });
});

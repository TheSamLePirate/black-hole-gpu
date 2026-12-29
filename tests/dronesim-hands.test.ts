// The drone by hand, the defects the guides found (29 Dec 2026, docs/PROBLEMES-A-REGLER.md): a finger's lever that climbs in ALT HOLD and on a
// photo drone, ⇧X that no longer sets a flying drone down at the first press, each model's own camera tilt, its own wheel — on the real
// controller (tests/helpers/flight.ts).
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { droneSprung } from "../src/controller/droneflight";
import { droneApi } from "../src/drone/api";
import { gentlePlace } from "../src/drone/flight";
import { AIRFRAME_PRESETS } from "../src/drone/presets";
import { camTiltTaken, type DronePresetId } from "../src/drone/tuning";
import { ourGroundPose } from "../src/game/place";
import { WGS84_A } from "../src/system/ellipsoid";
import { setGroundRelief } from "../src/system/our-surface";
import { droneWheel, type DroneWheelActions, type DroneWheelState } from "../src/ui/dronewheel";
import type { WheelItem } from "../src/ui/wheel";
import { flight, resetFlights } from "./helpers/flight";

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

/** a drone taken at Edwards, booted, armed on the ground */
function drone(preset: DronePresetId, tilt?: number) {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  Object.assign(run.c.s, { wind: 0, dronePreset: preset, ...(tilt === undefined ? {} : { droneCamTilt: tilt }) });
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  run.c.droneArm(true);
  run.fly(0.3);
  expect(d.state()!.armed).toBe(true);
  return { run, c: run.c, d, R: run.c.droneRun! };
}

describe("a finger's lever", () => {
  test("a photo drone: up it climbs, down it comes down, let go it holds its height", () => {
    const { run, c, d, R } = drone("photo-720");
    expect(droneSprung(R)).toBe(true);
    c.touchInput.climb = 1;
    run.fly(4);
    expect(d.state()!.climbMs).toBeWithin(5.4, 6.6);
    c.touchInput.climb = -1;
    run.fly(1.5);
    expect(d.state()!.climbMs).toBeLessThan(-3);
    c.touchInput.climb = 0;
    run.fly(3);
    const h = d.state()!.agl!;
    run.fly(2);
    expect(Math.abs(d.state()!.agl! - h)).toBeLessThan(0.5);
  });
  test("an FPV drone: the lever is its throttle, and climbs about its middle once ALT HOLD flies", () => {
    const { run, c, d, R } = drone("fpv5-freestyle");
    expect(droneSprung(R)).toBe(false);
    c.pilot.throttle = 0.45;
    run.fly(2);
    d.altHold(true);
    run.fly(1);
    expect([d.state()!.altHold!.flying, droneSprung(R)]).toEqual([true, true]);
    run.fly(3);
    const h0 = d.state()!.agl!;
    c.touchInput.climb = 1;
    run.fly(2);
    const h1 = d.state()!.agl!;
    expect(h1).toBeGreaterThan(h0 + 1);
    c.touchInput.climb = 0;
    run.fly(3);
    const h2 = d.state()!.agl!;
    run.fly(2);
    expect(Math.abs(d.state()!.agl! - h2)).toBeLessThan(1);
  });
});

describe("⇧X, its throttle held by the same ⇧", () => {
  test("in the air: the throttle cut, still flying; pressed again, set down at its start; on the ground, at once", () => {
    const { run, c, d } = drone("fpv5-freestyle");
    c.pilot.throttle = 0.6;
    run.fly(1.5);
    expect(d.state()!.onGround).toBe(false);
    expect(c.droneRelaunchKey()).toContain("Throttle cut");
    expect([c.pilot.throttle, d.state()!.armed, d.state()!.onGround]).toEqual([0, true, false]);
    run.fly(0.1);
    c.droneRelaunchKey();
    run.fly(0.1);
    expect([d.state()!.armed, d.state()!.onGround]).toEqual([false, true]);
    // (down: the first press does it)
    c.droneRun!.flight.state.battery.voltage = 1;
    c.droneRelaunchKey();
    expect(d.state()!.battery.voltage).toBeGreaterThan(10);
  });
});

describe("the FPV camera's tilt", () => {
  test("each model its own, until the player has set one", () => {
    const own = Object.fromEntries(AIRFRAME_PRESETS.map((a) => [a.id, a.camera.tiltDeg]));
    expect(new Set(Object.values(own)).size).toBeGreaterThan(2);
    for (const a of AIRFRAME_PRESETS)
      if (a.family !== "photo") {
        expect(camTiltTaken(null, a.id, own["fpv5-freestyle"]!)).toBe(own[a.id]!);
        for (const b of AIRFRAME_PRESETS) if (b.family !== "photo") expect(camTiltTaken(b.id, a.id, own[b.id]!)).toBe(own[a.id]!);
        // (his own)
        expect([camTiltTaken(null, a.id, 42), camTiltTaken("fpv5-freestyle", a.id, 42)]).toEqual([42, 42]);
      } else expect(camTiltTaken("fpv5-freestyle", a.id, 30)).toBe(30);
  });
  test("in the game: a whoop taken flies its own; another model taken, that one's; the player's 42° stays", () => {
    const whoop = AIRFRAME_PRESETS.find((a) => a.id.startsWith("whoop"))!;
    const { c, d, R } = drone(whoop.id as DronePresetId);
    expect([R.flight.af.camera.tiltDeg, c.s.droneCamTilt]).toEqual([whoop.camera.tiltDeg, whoop.camera.tiltDeg]);
    c.s.dronePreset = "fpv5-freestyle";
    d.relaunch();
    expect(c.s.droneCamTilt).toBe(30);
    c.s.droneCamTilt = 42;
    c.s.dronePreset = whoop.id as DronePresetId;
    d.relaunch();
    expect([c.droneRun!.flight.af.id, c.s.droneCamTilt]).toEqual([whoop.id, 42]);
  });
});

describe("set down on a slope", () => {
  const D = 180 / Math.PI;
  const at = { lat: 45.9794 / D, lon: 6.8908 / D, heading: 187 / D };
  const north = (lat: number) => (lat - at.lat) * WGS84_A;
  test("too steep: the nearest gentle ground, never a lake's face; gentle, or steep all round: where it was asked", () => {
    const hill = (deg: number) => (lat: number) => 2352 + north(lat) * Math.tan(deg / D);
    expect(gentlePlace(hill(15), at)).toEqual(at);
    expect(gentlePlace(hill(45), at)).toEqual(at);
    expect(gentlePlace(() => null, at)).toEqual(at);
    // (no gentle ground in reach, but some less steep: there)
    const eased = gentlePlace((lat) => 2352 + (north(lat) > -10 ? north(lat) : -10 + (north(lat) + 10) * Math.tan(18 / D)), at);
    expect(north(eased.lat)).toBeLessThan(-10);
    // (a 45° side; a shelf of 5° from 10 m south; a lake from 8 m north)
    const shelf = (lat: number) => {
      const n = north(lat);
      return n > 8 ? 2360 : n > -10 ? 2352 + n : 2342 + (n + 10) * Math.tan(5 / D);
    };
    const p = gentlePlace(shelf, at);
    expect(north(p.lat)).toBeLessThan(-10);
    expect(Math.hypot(north(p.lat), (p.lon - at.lon) * WGS84_A * Math.cos(at.lat))).toBeLessThan(25);
    expect(p.heading).toBe(at.heading);
  });
  test("a 52° side in the game: level enough to arm once set down (it lay on its back, 29 Dec 2026)", () => {
    const { c, d, run } = drone("fpv5-freestyle");
    const k = Math.tan(52 / D);
    setGroundRelief("earth", (q) => {
      // (the ellipsoid's normal there: its geodetic latitude)
      const n = north(Math.asin(q[2] / Math.hypot(...q)));
      return n > -10 ? 2352 + n * k : 2352 - 10 * k + (n + 10) * Math.tan(5 / D);
    });
    c.droneArm(false);
    run.fly(0.2);
    c.droneSetDown(at);
    run.fly(0.5);
    const S = d.state()!;
    expect(Math.max(Math.abs(S.rollDeg), Math.abs(S.pitchDeg))).toBeLessThan(15);
    run.fly(1);
    expect(d.state()!.armingDisabled).not.toContain("ANGLE");
  });
  test("the fine relief come after it was set down: moved to gentle ground, armed there; once armed, never moved", () => {
    const { c, d, run, R } = drone("photo-720");
    const k = Math.tan(30 / D);
    const fine = (q: ArrayLike<number>) => {
      const n = north(Math.asin(q[2]! / Math.hypot(q[0]!, q[1]!, q[2]!)));
      return n > -10 ? 2352 + n * k : 2352 - 10 * k + (n + 10) * Math.tan(5 / D);
    };
    // (the coarse relief first: level all round)
    setGroundRelief("earth", () => 2352);
    c.droneArm(false);
    run.fly(0.2);
    c.droneSetDown(at);
    run.fly(1);
    expect(north(R.home.lat)).toBeCloseTo(0, 6);
    setGroundRelief("earth", fine);
    run.fly(2);
    expect(north(R.home.lat)).toBeLessThan(-10);
    expect(d.state()!.armingDisabled).toEqual([]);
    c.droneArm(true);
    run.fly(0.3);
    expect(d.state()!.armed).toBe(true);
    const home = R.home;
    setGroundRelief("earth", (q) => {
      const n = north(Math.asin(q[2] / Math.hypot(...q)));
      return 2352 + n * k;
    });
    run.fly(1);
    expect(R.home).toBe(home);
  });
});

describe("its wheel", () => {
  const state = (o: Partial<DroneWheelState> = {}): DroneWheelState => ({
    ...{
      armed: false,
      photo: false,
      mode: "angle",
      altHold: false,
      turtle: false,
      model: "a",
      lesson: null,
      race: null,
      demo: false,
      map: false,
    },
    models: [
      { id: "a", name: { fr: "A", en: "A" } },
      { id: "b", name: { fr: "B", en: "B" } },
    ],
    lessons: [{ id: "hover", name: { fr: "Tenir", en: "Hover" } }],
    races: [{ id: "bourget", name: { fr: "Le Bourget", en: "Le Bourget" } }],
    ...{ vessels: [{ id: "h145", name: "H145" }], room: false },
    ...o,
  });
  const said: string[] = [];
  const acts = new Proxy({} as DroneWheelActions, {
    get:
      (_, k) =>
      (...a: unknown[]) =>
        said.push([String(k), ...a.map((x) => JSON.stringify(x))].join(" ")),
  });
  const at = (it: WheelItem[], ...path: string[]): WheelItem => {
    const x = it.find((q) => q.label.en === path[0]);
    if (!x) throw new Error(`no « ${path[0]} » among ${it.map((q) => q.label.en).join(", ")}`);
    return path.length > 1 ? at(x.sub ?? [], ...path.slice(1)) : x;
  };
  const all = (it: WheelItem[]): WheelItem[] => it.flatMap((x) => [x, ...all(x.sub ?? [])]);
  const does = (S: DroneWheelState, ...path: string[]) => {
    said.length = 0;
    at(droneWheel(S, acts), ...path).run!();
    return said.join(" · ");
  };

  test("nothing of a spacecraft's; every leaf does something, every ring can be drawn", () => {
    for (const S of [
      state(),
      state({ photo: true, mode: "sport", altHold: null }),
      state({ race: "bourget", lesson: "hover", room: true }),
    ]) {
      const items = all(droneWheel(S, acts));
      const words = items.flatMap((x) => [x.label.fr, x.label.en]);
      expect(words.filter((w) => !w || /orbit|dock|prograde|\bSAS|\bOMS|undefined|NaN/i.test(w))).toEqual([]);
      for (const x of items) expect([x.label.en, !!x.run !== !!x.sub?.length]).toEqual([x.label.en, true]);
    }
  });
  test("armed or not, its modes, its models, its school and its races: each its own order", () => {
    expect(does(state(), "Arm")).toBe("arm");
    expect(does(state({ armed: true }), "Disarm")).toBe("arm");
    expect(does(state(), "Flight mode", "Acro")).toBe('mode "acro"');
    expect(at(droneWheel(state(), acts), "Flight mode", "Angle").on).toBe(true);
    expect(does(state({ photo: true, mode: "slow" }), "Flight mode", "Sport")).toBe('mode "sport"');
    // (no height hold without a barometer, neither it nor the turtle on a photo drone)
    expect(() => at(droneWheel(state({ altHold: null }), acts), "Flight mode", "Height hold")).toThrow();
    expect(() => at(droneWheel(state({ photo: true, altHold: null }), acts), "Flight mode", "Turtle")).toThrow();
    expect(does(state(), "Model", "B")).toBe('model "b"');
    expect(does(state(), "School", "Hover")).toBe('lesson "hover"');
    expect(does(state({ lesson: "hover" }), "School", "Leave the lesson")).toBe("lesson null");
    expect(does(state(), "Races", "Le Bourget")).toBe('race "bourget"');
    expect(() => at(droneWheel(state(), acts), "Races", "Demonstration")).toThrow();
    expect(does(state({ race: "bourget" }), "Races", "Demonstration")).toBe("demo");
    expect(does(state(), "Elsewhere", "H145")).toBe('vessel "h145"');
  });
});

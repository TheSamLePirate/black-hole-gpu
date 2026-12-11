// PLAN-DRONE-SIM-AAA DS10b: the drone's lessons in the game — the real controller (helpers/flight.ts): a lesson begun by __bh.drone
// (the panel's and TARS's same handle) where the drone is, flown without a pause by a test pilot through the pad — the sticks a
// player's —: each step said on the OSD and judged on the live flight, the next said at once, the marks at its end, the best kept;
// the square's gates and the landing pad set round where it began; ⇧X begins it again, leaving the drone or a race ends it.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { lessonBests } from "../src/controller/dronelesson";
import { droneApi } from "../src/drone/api";
import { angleStick, RacePilot } from "../src/drone/racepilot";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { osdModel } from "../src/ui/drone-osd";
import { unitsFor } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";

const D = Math.PI / 180;
const G0 = 9.80665;
const mem = new Map<string, string>();
const realLs = (globalThis as { localStorage?: unknown }).localStorage;
beforeAll(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});
afterEach(() => {
  resetFlights();
  mem.clear();
});
afterAll(() => {
  setGroundRelief("earth", null);
  (globalThis as { localStorage?: unknown }).localStorage = realLs;
});

const M = unitsFor({ units: "metric" } as never);
const pad = (o: Partial<{ roll: number; pitch: number; yaw: number; throttle: number }> = {}) => ({
  roll: 0,
  pitch: 0,
  yaw: 0,
  throttle: 0,
  climb: 0,
  gimbal: 0,
  pressed: [] as never[],
  ...o,
});

/** the 5″ taken at Edwards (a flat ground everywhere: 702 m), its boot grace waited out */
function taken() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  return { run, d };
}

/** A test pilot through the pad, in Angle: to a place (east, north from the lesson's start [m]) and a height over the ground [m] —
 *  its tilt from the place's error and the speed, its climb from the height's (a gentle sink: `sink` m/s at most) —; the hover's
 *  throttle found by an integral. */
function holder(run: ReturnType<typeof taken>["run"]) {
  let hover = 0.3;
  return (to: { east: number; north: number; agl: number }, sink = 0.6) => {
    const c = run.c;
    const R = c.droneRun!;
    const F = R.flight;
    const L = c.droneLesson!;
    const g = F.geodetic();
    const east = (g.lon / D - L.at.lon) * D * 6_371_008.8 * Math.cos(L.at.lat * D),
      north = (g.lat / D - L.at.lat) * D * 6_371_008.8;
    const v = F.state.v;
    const agl = F.heightOverGround() ?? 0;
    const ae = Math.max(-3, Math.min(3, 0.8 * (to.east - east) - 1.6 * v[0]!)),
      an = Math.max(-3, Math.min(3, 0.8 * (to.north - north) - 1.6 * v[1]!));
    const [f] = R.view.axes;
    const hb = Math.atan2(f[0], f[1]);
    const fwd = ae * Math.sin(hb) + an * Math.cos(hb),
      right = ae * Math.cos(hb) - an * Math.sin(hb);
    const vzWant = Math.max(-sink, Math.min(1.5, 1.2 * (to.agl - agl)));
    hover = Math.max(0.1, Math.min(0.8, hover + 0.08 * (vzWant - v[2]!) * (1 / 30)));
    const thr = Math.max(0.02, Math.min(0.9, hover + 0.12 * (vzWant - v[2]!)));
    c.dronePadOut = pad({
      roll: angleStick(F.fc.config, 0, Math.atan2(right, G0) / D),
      pitch: angleStick(F.fc.config, 1, Math.atan2(fwd, G0) / D),
      throttle: thr,
    });
    return { east, north, agl };
  };
}

describe("the drone's lessons in the game (DS10b)", () => {
  test("listed with their mode and steps; refused without the drone flown, for a photo drone, for no such lesson", () => {
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const run = flight({ ...g, landed: g.landed }, false, "f35");
    run.c.onJetStart = () => {};
    const d = droneApi(run.c);
    expect(d.lesson("hover")).toMatch(/no drone/i);
    // (the controller's own action — __bh's checks first —: refused too)
    expect(run.c.droneLessonStart("hover")).toMatch(/fly the drone first/i);
    expect(run.c.droneLessonObjects(run.c, { hasDynamic: () => false, setDynamicMesh: () => {} })).toEqual([]);
    const L = d.lessons();
    expect(L.map((l) => l.id)).toEqual(["hover", "square", "slalom", "flip", "land"]);
    expect(L.find((l) => l.id === "land")!.graded).toBe(true);
    expect(L.every((l) => l.best === null)).toBe(true);
    d.fly();
    run.fly(0.5);
    // (taken from the F-35's seat: set down past its nose, not under it — DRONE_CLEAR_M)
    const s0 = d.state()!;
    const off = Math.hypot((s0.lat - 34.905) * D * 6.371e6, (s0.lon + 117.884) * D * 6.371e6 * Math.cos(34.905 * D));
    expect(off).toBeGreaterThan(9);
    expect(d.lesson("nope")).toMatch(/no such lesson/i);
    expect(d.lesson(null)).toMatch(/no lesson/i);
    run.c.s.dronePreset = "photo-250";
    d.relaunch();
    run.fly(0.2);
    expect(d.lesson("hover")).toMatch(/photo drone/i);
    expect(d.state()!.lesson).toBeNull();
  });

  test("« take off and hold your place », flown: each step said and shown, the next at once; its marks, the best kept", () => {
    const { run, d } = taken();
    expect(d.lesson("hover")).toMatch(/Arm/);
    const st0 = d.state()!;
    expect([st0.lesson!.step, st0.lesson!.steps, st0.armed, st0.onGround]).toEqual([1, 5, false, true]);
    expect(osdModel(run.c.droneOsdState()!, M).race).toBe("LESSON 1/5");
    expect(osdModel(run.c.droneOsdState()!, M).raceSub).toMatch(/^Arm/);
    const hold = holder(run);
    d.mode("angle");
    run.c.dronePadOut = pad();
    run.fly(0.2);
    d.arm(true);
    run.fly(0.2);
    expect(d.state()!.lesson!.step).toBe(2);
    // (the next step said at once)
    expect(run.msgs.at(-1)).toBe("Climb to 2 m");
    // (up to 2 m, held there 8 s on the spot)
    run.fly(25, () => {
      hold({ east: 0, north: 0, agl: 2 });
      return d.state()!.lesson!.step >= 4;
    });
    expect(d.state()!.lesson!.step).toBe(4);
    // (down, softly)
    run.fly(15, () => {
      const at = hold({ east: 0, north: 0, agl: -0.5 }, 0.4);
      if (at.agl < 0.05) run.c.dronePadOut = pad();
      return d.state()!.lesson!.step >= 5;
    });
    expect(d.state()!.lesson!.step).toBe(5);
    // (its touch's sink read from the climb before it: a real one, not nothing)
    expect(run.c.droneLesson!.run.touchSink).toBeGreaterThan(0.05);
    d.arm(false);
    run.fly(0.2);
    const L = d.state()!.lesson!;
    expect(L.done).toBe(true);
    expect(L.marks).toBeGreaterThan(60);
    expect(L.parts!.place! + L.parts!.touch!).toBe(L.marks!);
    expect(run.msgs.filter((m) => /^Take off and hold your place: \d+\/100 · best$/.test(m)).length).toBe(1);
    expect(lessonBests().hover).toBe(L.marks!);
    expect(d.lessons().find((l) => l.id === "hover")!.best).toBe(L.marks!);
    expect(osdModel(run.c.droneOsdState()!, M).race).toBe(`LESSON ${L.marks}/100`);
  }, 60_000);

  test("« the square »: its four gates set round the start, flown in order and back through the first — its time and marks", () => {
    const { run, d } = taken();
    d.lesson("square");
    const R = run.c.droneRace!;
    expect(R.course.id).toBe("lesson:square");
    expect(R.course.gates.length).toBe(4);
    d.mode("angle");
    run.c.dronePadOut = pad();
    run.fly(0.2);
    d.arm(true);
    run.fly(0.3);
    const F = () => run.c.droneRun!.flight;
    const P = new RacePilot(F().fc.config, { speed: 4, maxTiltDeg: 25 });
    const radio = { roll: 0, pitch: 0, yaw: 0, throttle: -1, switches: { ...run.c.droneRun!.radio.switches }, link: true };
    run.fly(90, () => {
      const race = run.c.droneRace!;
      const fr = race.frames;
      if (!fr) return false;
      const k = race.judge.next;
      const g = F().geodetic();
      P.fly(
        {
          p: F().position(),
          v: F().velocity(),
          axes: F().axes(),
          lat: g.lat,
          lon: g.lon,
          gate: fr[k]!,
          after: fr[(k + 1) % fr.length]!,
          agl: F().heightOverGround() ?? undefined,
        },
        1 / 30,
        radio,
      );
      run.c.dronePadOut = pad({ roll: radio.roll, pitch: radio.pitch, yaw: radio.yaw, throttle: (radio.throttle + 1) / 2 });
      return !!d.state()!.lesson!.done;
    });
    const L = d.state()!.lesson!;
    expect(L.done).toBe(true);
    expect(L.marks).toBeGreaterThan(30);
    expect(L.parts!.clean).toBe(30);
    // (a lesson's course: off the board, no ghost kept)
    expect(mem.get("kerr.droneRaces") ?? null).toBeNull();
    expect([...mem.keys()].some((k) => k.startsWith("kerr.droneGhost."))).toBe(false);
    // (another lesson begun from the air, away from where the first began: set down there — where the drone is —, disarmed;
    // the first let go, not begun again)
    const before = d.state()!;
    const L0 = run.c.droneLesson!.at;
    const away = Math.hypot((before.lat - L0.lat) * D * 6.371e6, (before.lon - L0.lon) * D * 6.371e6 * Math.cos(L0.lat * D));
    expect(away).toBeGreaterThan(3);
    expect(before.onGround).toBe(false);
    d.lesson("land");
    run.fly(0.1);
    const after = d.state()!;
    expect([after.armed, after.onGround]).toEqual([false, true]);
    const moved = Math.hypot((after.lat - before.lat) * D * 6.371e6, (after.lon - before.lon) * D * 6.371e6 * Math.cos(L0.lat * D));
    expect(moved).toBeLessThan(1);
    expect(run.msgs.filter((m) => /^The square — /.test(m)).length).toBe(0);
  }, 60_000);

  test("« land on the pad » (graded): its pad drawn 12 m ahead; landed on it — near its centre, softly —, marked", () => {
    const { run, d } = taken();
    d.lesson("land");
    const made: string[] = [];
    const meshes = { hasDynamic: (k: string) => made.includes(k), setDynamicMesh: (k: string) => void made.push(k) };
    // (its ground not read yet: no pad drawn at a guessed height)
    setGroundRelief("earth", () => Number.NaN);
    expect(run.c.droneLessonObjects(run.c, meshes)).toEqual([]);
    setGroundRelief("earth", () => 702);
    const o = run.c.droneLessonObjects(run.c, meshes);
    expect(o.map((x) => x.id as string)).toEqual(["lesson:pad:1"]);
    expect(made).toEqual(["lesson:pad:1"]);
    run.c.droneLessonObjects(run.c, meshes);
    expect(made.length).toBe(1);
    const L0 = run.c.droneLesson!;
    const [pe, pn] = L0.pad!;
    expect(Math.hypot(pe, pn)).toBeCloseTo(12, 6);
    const hold = holder(run);
    d.mode("angle");
    run.c.dronePadOut = pad();
    run.fly(0.2);
    d.arm(true);
    run.fly(0.2);
    // (up, across to the pad, down on it)
    run.fly(30, () => {
      const at = hold({ east: pe, north: pn, agl: 2.5 });
      return Math.hypot(at.east - pe, at.north - pn) < 0.3 && Math.abs(at.agl - 2.5) < 0.3;
    });
    run.fly(20, () => {
      const at = hold({ east: pe, north: pn, agl: -0.5 }, 0.4);
      if (at.agl < 0.05) run.c.dronePadOut = pad();
      return !!d.state()!.lesson!.done;
    });
    const L = d.state()!.lesson!;
    expect(L.done).toBe(true);
    expect(L.parts!.spot).toBeGreaterThan(40);
    expect(L.parts!.soft).toBeGreaterThan(20);
    expect(L.marks).toBe(L.parts!.spot! + L.parts!.soft! + L.parts!.still!);
  }, 60_000);

  test("⇧X begins the lesson again; a race begun or the drone left ends it", () => {
    const { run, d } = taken();
    d.lesson("hover");
    d.mode("angle");
    run.c.dronePadOut = pad();
    run.fly(0.2);
    d.arm(true);
    run.fly(0.3);
    expect(d.state()!.lesson!.step).toBe(2);
    // (what the frames read — a touch, the climb, the strikes — made stale, to see the relaunch clear them)
    Object.assign(run.c.droneLesson!, { touchSink: 1, wasGround: false, lastClimb: 3, hits0: 99 });
    const said = run.msgs.length;
    d.relaunch();
    const L = run.c.droneLesson!;
    expect([L.touchSink, L.wasGround, L.lastClimb, L.hits0]).toEqual([null, true, 0, run.c.droneRun!.flight.hits.count]);
    expect(run.msgs.slice(said)).toContain("Take off and hold your place — Arm (U, or A on the pad), in Angle");
    run.fly(0.1);
    expect(d.state()!.lesson!.step).toBe(1);
    expect(d.state()!.armed).toBe(false);
    // (a race: the lesson let go)
    d.race("bourget");
    run.fly(0.1);
    expect(d.state()!.lesson).toBeNull();
    expect(d.state()!.race!.course).toBe("bourget");
    d.race(null);
    d.lesson("square");
    expect(run.c.droneRace!.course.id).toBe("lesson:square");
    expect(run.c.switchVessel("f35")).toBeFalsy();
    expect(run.c.droneLesson ?? null).toBeNull();
    expect(run.c.droneRace ?? null).toBeNull();
  }, 30_000);
});

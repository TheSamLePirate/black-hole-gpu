import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readTaskTold, RoomTasks, roomSmokes, taskTold } from "../src/controller/helinet";
import { heliTaskThings } from "../src/controller/helitask";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { geoidUnder } from "../src/system/geoid";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { setGroundRelief } from "../src/system/our-surface";
import type { Vec3 } from "../src/math/vec3";
import { M_METRES } from "../src/units";
import { flight, resetFlights, type Run } from "./helpers/flight";

// A helicopter's rescue as the room sees it (docs/PLAN-RESEAU-APPAREILS.md A4 — src/controller/helinet.ts): what our page says of ours, read by
// another's, stood on its ground: the one waiting, the raft, the smoke, the lamp, the pad; gone with the exercise, with the player; what is not
// that refused.

setDefaultTimeout(120_000);
const D = 180 / Math.PI;
const GROUND = 120;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});
let run: Run;
let api: ReturnType<typeof heliApi>;
beforeEach(() => {
  resetFlights();
  // (flat ground; the sea about the raft)
  setGroundRelief("earth", (q: Vec3) => {
    const g = cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]);
    return g.lat * D < 43.06 && g.lat * D > 42 ? geoidUnder(q) : GROUND;
  });
  run = flight({ ...ourGroundPose("earth", 44.5, 5, 0) }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.1);
  api = heliApi(
    run.c,
    () => {},
    () => {},
  );
  expect(api.fly()).toBeNull();
  run.fly(1);
});
const over = (x: unknown) => JSON.parse(JSON.stringify(x)) as unknown;
/** our helicopter put beside a place [°] */
const near = (lat: number, lon: number) => api.air({ lat, lon, h: 500, hdg: 0, speed: 0 });

describe("a rescue told", () => {
  test("nothing flown for it: nothing said; begun: the climber, his smoke; read whole by another page", () => {
    expect(taskTold(run.c)).toBeNull();
    expect(api.task("mountain")).toContain("—");
    const v = taskTold(run.c)!;
    expect(v.id).toBe("mountain");
    expect(v.things.map((q) => q.id)).toEqual(["heli-victim"]);
    expect(v.smoke).not.toBeNull();
    expect(v.lamp).toBeNull();
    expect(readTaskTold(over(v))).toEqual(over(v) as never);
    // (gone with it)
    api.task(null as never);
    run.c.heliTaskStop();
    expect(taskTold(run.c)).toBeNull();
  });
  test("the raft at sea; by night her lamp, no smoke, the pad on its roof", () => {
    api.task("sea");
    expect(taskTold(run.c)!.things.map((q) => q.id)).toEqual(["heli-raft", "heli-castaway"]);
    api.task("night");
    run.fly(1);
    const v = taskTold(run.c)!;
    expect([!!v.lamp, v.smoke]).toEqual([true, null]);
    expect(v.things.some((q) => q.id === "heli-pad")).toBe(true);
    // (aboard: no one waits there any more, no lamp; the raft of the other rescue stays)
    run.c.heliTask!.person = "aboard";
    expect(taskTold(run.c)!.lamp).toBeNull();
    expect(taskTold(run.c)!.things.map((q) => q.id)).toEqual(["heli-pad"]);
  });
  test("the crate it left on the ground, no exercise flown: still seen", () => {
    run.c.heliRun!.lying.push({ kind: "crate", lat: 44.5 / D, lon: 5 / D, h: GROUND, heading: 1 });
    const v = taskTold(run.c)!;
    expect(v.id).toBeNull();
    expect(v.things.map((q) => q.id)).toEqual(["heli-crate"]);
    expect(v.things[0]!.h).toBeGreaterThan(GROUND);
    expect(readTaskTold(over(v))).toEqual(over(v) as never);
  });
});

describe("another's, on our page", () => {
  test("stood on the ground where it is, upright, its smoke blown; far from there: nothing drawn; it leaves: nothing left", () => {
    api.task("mountain");
    const v = readTaskTold(over(taskTold(run.c)))!;
    const own = heliTaskThings(run.c.heliTask)[0]!;
    run.c.heliTaskStop();
    run.c.roomTasks.hear(3, v);
    // (the DZ is 5.2 km from him: he is seen from there; farther off, not)
    near(44.5, 5);
    run.fly(0.1);
    expect(run.c.roomTaskShips()).toEqual([]);
    near(own.lat * D, own.lon * D);
    run.fly(0.1);
    const [s, ...more] = run.c.roomTaskShips();
    expect(more).toEqual([]);
    expect(s!.id).toBe("heli-victim");
    const d = Math.hypot(...s!.rel);
    // (we are 500 m over the ellipsoid, the ground 120)
    expect(d).toBeGreaterThan(360);
    expect(d).toBeLessThan(400);
    // (its top away from the Earth, its axes square)
    const [x, y, z] = s!.axes as [Vec3, Vec3, Vec3];
    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (const [a, b] of [
      [x, y],
      [y, z],
      [z, x],
    ] as const)
      expect(Math.abs(dot(a, b))).toBeLessThan(1e-3);
    expect(dot(y, s!.rel)).toBeLessThan(-0.99 * d);
    const [m] = roomSmokes(run.c);
    expect(m!.slot).toBe(3);
    expect(Math.hypot(...m!.to.map((q, k) => q - m!.p[k]!))).toBeGreaterThan(20);
    run.c.roomTasks.hear(3, null);
    expect([run.c.roomTaskShips(), roomSmokes(run.c)]).toEqual([[], []]);
  });
  test("her lamp blinks: seen a part of the time, a quarter or so", () => {
    api.task("night");
    const v = readTaskTold(over(taskTold(run.c)))!;
    run.c.heliTaskStop();
    run.c.roomTasks.hear(1, v);
    near(v.lamp!.lat * D, v.lamp!.lon * D);
    // (after the scene's time nought, and before it: most of the game's dates)
    for (const from of [0, -1e6]) {
      run.c.time = run.c.shipTime = from;
      near(v.lamp!.lat * D, v.lamp!.lon * D);
      let on = 0;
      for (let k = 0; k < 140; k++) {
        run.fly(1 / 30);
        on += run.c.roomTaskGlares().length;
      }
      expect(on).toBeGreaterThan(20);
      expect(on).toBeLessThan(55);
    }
  });
  test("its exercise in its name's tag", () => {
    const R = new RoomTasks();
    R.hear(2, { id: "sea", things: [], smoke: null, lamp: null });
    expect(R.title(2)).toBeTruthy();
    expect(R.title(1)).toBeNull();
    R.clear();
    expect(R.title(2)).toBeNull();
  });
  test("what is not a rescue refused", () => {
    const thing = { id: "heli-raft", lat: 0.7, lon: 0.1, h: 0, heading: 0 };
    const good = { id: "sea", things: [thing], smoke: null, lamp: null };
    expect(readTaskTold(good)).not.toBeNull();
    for (const bad of [
      ...[null, 4, {}, { ...good, id: "war" }, { ...good, things: null }, { ...good, things: Array(9).fill(thing) }],
      ...[{ id: "shuttle" }, { lat: 9 }, { lon: "x" }, { h: 1e6 }, { heading: Number.NaN }].map((o) => ({
        ...good,
        things: [{ ...thing, ...o }],
      })),
      ...[
        { ...good, smoke: { lat: 9, lon: 0 } },
        { ...good, lamp: 1 },
        { ...good, smoke: undefined },
      ],
    ])
      expect({ bad, read: readTaskTold(bad) }).toEqual({ bad, read: null });
  });
});

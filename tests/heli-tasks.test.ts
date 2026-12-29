import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { heliTaskThings, heliTasks, heliTaskSmoke } from "../src/controller/helitask";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { HELI_TASKS, type HeliTask, type HeliTaskId, heliTaskOf, TaskRun, type TaskSample } from "../src/heli/tasks";
import { hungNow } from "../src/heli/hung";
import { geoidUnder } from "../src/system/geoid";
import { setGroundHere, setGroundRelief } from "../src/system/our-surface";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { M_METRES } from "../src/units";
import type { Vec3 } from "../src/math/vec3";
import { flight, resetFlights, type Run } from "./helpers/flight";

// H7 (docs/PLAN-NAVETTE-HELICOPTERES.md): the H145's lessons and rescues — src/heli/tasks.ts, src/controller/helitask.ts —: each one flown to its
// end on the real controller, by its autopilot and the pilot's own entries; what fails them; what stands on the ground for them.
setDefaultTimeout(120_000);
const GROUND = 120;
const D = 180 / Math.PI;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});
// (the best marks kept: a browser's storage)
const kept = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: () => {} },
  configurable: true,
});
let run: Run;
let api: ReturnType<typeof heliApi>;
let said: string[] = [];
let dates: string[] = [];
/** the ground flat, the sea south of 43.06° N */
const relief = (q: Vec3) => {
  const g = cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]);
  return g.lat * D < 43.06 && g.lat * D > 42 ? geoidUnder(q) : GROUND;
};
beforeEach(() => {
  resetFlights();
  setGroundRelief("earth", relief);
  const g = ourGroundPose("earth", 44.5, 5, 0);
  run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  said = [];
  dates = [];
  run.c.onPilotMessage = (m) => void said.push(m);
  run.fly(0.1);
  api = heliApi(
    run.c,
    () => {},
    (iso) => void dates.push(iso),
  );
  expect(api.fly()).toBeNull();
  run.fly(1);
});
const S = () => api.state()!;
const T = () => S().task!;
const until = (s: number, done: () => boolean, each: () => void = () => {}) => {
  for (let k = 0; k < s * 2 && !done(); k++) {
    each();
    run.fly(0.5);
  }
  return done();
};
const keys = (...a: string[]) => {
  run.c.keys.clear();
  run.c.codes.clear();
  for (const k of a) (k.startsWith("Arrow") ? run.c.keys : run.c.codes).add(k);
};
const step = () => T().step;
/** where its step is [°] */
const place = () => {
  const c = run.c.heliTaskCue()!;
  return { lat: c.lat, lon: c.lon };
};

describe("their steps and marks (pure)", () => {
  const calm: TaskSample = {
    ...{ dt: 0.1, onGround: false, agl: 5, east: 0, north: 0, dist: 0, speed: 0, climb: 0, turned: 0, nr: 1, engines: 2 },
    ...{ touch: 0, hook: false, hoist: false, lean: 0, crate: null, person: "found", lost: false },
  };
  const fly = (r: TaskRun, s: number, o: Partial<TaskSample> = {}) => {
    const out = [];
    for (let k = 0; k < s * 10; k++) out.push(...r.stepWith({ ...calm, ...o }));
    return out;
  };
  test("the hover: a step ends once held long enough; its marks from the place kept, the touch", () => {
    const r = new TaskRun(heliTaskOf("hover")!);
    expect(fly(r, 1.5)).toEqual([]);
    expect(fly(r, 1).map((e) => e.kind)).toEqual(["step"]);
    // (out of its place: the ten seconds begin again)
    fly(r, 6);
    fly(r, 0.2, { dist: 4 });
    expect(r.held).toBe(0);
    fly(r, 10.2, { dist: 1 });
    expect(r.step).toBe(2);
    fly(r, 2, { turned: 9 });
    expect(r.step).toBe(3);
    const end = fly(r, 0.2, { onGround: true, touch: 0.6, dist: 1 });
    expect(end.map((e) => e.kind)).toEqual(["done"]);
    expect(r.state).toBe("done");
    expect(r.result!.parts.spot).toBe(25);
    expect(r.result!.parts.touch).toBe(35);
    expect(r.result!.marks).toBeWithin(80, 101);
    expect(fly(r, 1)).toEqual([]);
  });
  test("lost, or the one on the cable lost: failed, once", () => {
    for (const o of [{ lost: true }, { person: "lost" as const }]) {
      const r = new TaskRun(heliTaskOf("mountain")!);
      expect(fly(r, 1, o)).toEqual([{ kind: "failed" }]);
      expect(r.state).toBe("failed");
    }
  });
  test("each: its places named, its steps' among them, no more than 100 marks, both languages", () => {
    const perfect = Object.assign(new TaskRun(HELI_TASKS[0]!), { t: 1, touch: 0, end: 0, crate: 0, nr: 1, slide: 0, lean: 0 });
    perfect.keep(0, 1);
    for (const x of HELI_TASKS as readonly HeliTask[]) {
      for (const s of x.steps) {
        if (s.at) expect(Object.keys(x.places)).toContain(s.at);
        expect(s.say.fr).not.toBe(s.say.en);
      }
      if (x.pad) expect(Object.keys(x.places)).toContain(x.pad);
      const all = Object.values(x.marks(perfect)).reduce((a, b) => a + b, 0);
      expect([x.id, all]).toEqual([x.id, 100]);
      const none = Object.values(x.marks(Object.assign(new TaskRun(x), { t: 9999, touch: 9, nr: 0, slide: 99, lean: 90 })));
      expect([x.id, none.reduce((a, b) => a + b, 0)]).toEqual([x.id, 0]);
    }
    expect(heliTasks().map((x) => x.id)).toEqual(HELI_TASKS.map((x) => x.id));
  });
});

describe("the lessons, flown", () => {
  const begin = (id: HeliTaskId) => {
    expect(api.task(id)).toContain("—");
    run.fly(0.5);
    expect(T()).toMatchObject({ id, step: 1, state: "flown" });
  };
  const done = (least: number) => {
    expect([T().state, S().lost]).toEqual(["done", null]);
    console.log(`  ${T().id}: ${T().marks}/100 in ${T().time.toFixed(0)} s ${JSON.stringify(T().parts)}`);
    expect(T().marks!).toBeGreaterThanOrEqual(least);
  };
  test("the hover, by the keys", () => {
    begin("hover");
    keys("ArrowUp");
    until(20, () => S().agl > 4.2);
    keys();
    expect(until(40, () => step() === 3)).toBe(true);
    keys("KeyD");
    expect(until(30, () => step() === 4)).toBe(true);
    keys();
    run.fly(2);
    keys("ArrowDown");
    until(40, () => T().state !== "flown");
    done(70);
    expect(said.at(-1)).toMatch(/The hover: \d+\/100 · best/);
    expect(heliTasks()[0]!.best).toBe(T().marks);
  });
  test("out, round and stop, by its autopilot", () => {
    const told: unknown[] = [];
    run.c.onHeliTaskDone = (...a) => told.push(a);
    begin("circuit");
    api.takeoff();
    until(30, () => step() === 2);
    for (const [k, land] of [
      [2, false],
      [4, false],
      [5, true],
    ] as const) {
      expect(step()).toBeGreaterThanOrEqual(k);
      api.go({ ...place(), land, hover: 15 });
      until(150, () => (land ? T().state !== "flown" : step() > k + (k === 2 ? 1 : 0)));
    }
    done(50);
    // (its end told once, with its marks: the room's board)
    expect(told).toEqual([["circuit", T().title, T().marks]]);
  });
  test("on the H: its pad stands there, its landing marked", () => {
    begin("pad");
    expect(heliTaskThings(run.c.heliTask).map((x) => x.id)).toEqual(["heli-pad"]);
    expect(run.c.heliTask!.pad.h).toBeCloseTo(GROUND, 0);
    api.takeoff();
    until(30, () => step() === 2);
    api.go({ ...place(), land: true });
    until(150, () => T().state !== "flown");
    done(75);
  });
  test("the fine relief come in lower under it, before the lift-off: its pad goes down with the ground at once (29 Dec 2026)", () => {
    let ground = GROUND + 2.3;
    setGroundRelief("earth", () => ground);
    api.task("mountain");
    run.fly(1);
    expect(run.c.heliTask!.pad.h!).toBeCloseTo(GROUND + 2.3, 1);
    ground = GROUND;
    run.fly(0.4);
    expect(run.c.heliTask!.pad.h!).toBeCloseTo(GROUND, 1);
  });
  test("the autorotation: the engines out by themselves; flown down by hand, whole", () => {
    begin("autorotation");
    expect(S().agl).toBeGreaterThan(380);
    until(10, () => step() === 2);
    run.fly(0.5);
    expect(S().engines).toEqual([false, false]);
    expect(said).toContain(HELI_TASKS.find((x) => x.id === "autorotation")!.steps[1]!.say.en);
    // (the lever down for the rotor, the nose at 34 m/s; 20° up from 36 m, level again under 7.5 as the lever comes up)
    api.mode("sas");
    const F = run.c.flownHeli()!;
    const stick = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
    Object.defineProperty(run.c, "pilotInput", { value: () => stick, configurable: true });
    const clamp = (x: number) => Math.max(-1, Math.min(1, x));
    let lever = 0.3;
    for (let k = 0; k < 60 * 90 && T().state === "flown"; k++) {
      const X = F.sensed(),
        h = X.radar;
      const nose = h > 36 ? 0.02 * (X.ahead - 34) : h > 7.5 ? 0.36 : 0;
      stick.pitch = clamp(8 * (nose - X.pitch));
      stick.roll = clamp(-2.5 * X.bank - 0.6 * X.p);
      // (over the ground the sink a third of the height left: the lever up as it takes)
      const sink = -0.7 - 0.45 * Math.max(h, 0) - X.climb;
      if (X.onGround) lever -= 0.4 / 60;
      else if (h < 8) lever += Math.max(-1, Math.min(2.5, 1.4 * sink)) / 60;
      else lever += (X.nr > 1.03 ? 0.3 : -1) / 60;
      run.c.pilot.throttle = lever = Math.max(0, Math.min(h < 8 ? 1 : 0.3, lever));
      run.fly(1 / 60);
    }
    console.log(`  autorotation: ${T().state} ${JSON.stringify(T().parts)} touch ${F.touch.toFixed(1)} m/s, lost ${F.lost}`);
    expect([T().state, F.lost]).toEqual(["done", null]);
    expect(F.touch).toBeLessThan(4);
    expect(T().marks!).toBeGreaterThan(40);
  });
  test("the crate: hooked, carried, set down on the H", () => {
    begin("sling");
    expect(S().lying.map((x) => x.kind)).toEqual(["crate"]);
    api.takeoff();
    until(30, () => step() === 2 && !S().go);
    api.go({ ...place(), hover: 9 });
    until(60, () => !S().go);
    expect(api.hook()).toMatch(/600/);
    run.fly(1);
    expect(step()).toBe(3);
    api.ap({ crht: 25 });
    until(40, () => step() === 4);
    api.go({ ...place(), hover: 22 });
    until(90, () => step() === 5);
    until(30, () => !S().go);
    api.ap({ crht: 11.2 });
    until(40, () => !!S().line?.down);
    api.drop();
    until(20, () => T().state !== "flown");
    done(60);
  });
});

describe("the rescues, flown", () => {
  const rescue = (id: HeliTaskId, o: { dark?: boolean } = {}) => {
    api.task(id);
    expect(dates).toEqual([heliTaskOf(id)!.start!.date]);
    run.fly(1);
    const seen = () => hungNow(run.c.heliRun, heliTaskThings(run.c.heliTask)).map((x) => x.id);
    api.takeoff();
    until(30, () => step() === 2);
    if (id === "sea") api.switch("floats", 1);
    api.go({ ...place(), hover: 25 });
    until(400, () => step() === 3);
    if (o.dark) {
      expect(T().person).toBe("waiting");
      // (her lamp blinks)
      const lit = Array.from({ length: 15 }, () => (run.fly(0.1), run.c.heliTaskGlares().length));
      expect([Math.min(...lit), Math.max(...lit)]).toEqual([0, 1]);
      api.search(true);
      // (the pilot's look on her)
      const X = run.c.heliTask!;
      const p = X.places.person!;
      const F = run.c.flownHeli()!;
      expect(until(10, () => step() === 4)).toBe(false);
      const real = run.c.camAxesHome.bind(run.c);
      run.c.camAxesHome = () => {
        const [e, n] = F.offsetTo(p.lat, p.lon);
        const g = F.geodeticAt([e, n, 0]);
        void g;
        return look(F, [e, n, -(F.overGround() ?? 0)]);
      };
      expect(until(20, () => step() === 4)).toBe(true);
      run.c.camAxesHome = real;
      expect(said).toContain("There she is, in the beam");
    }
    const hover = step();
    expect(T().person).toBe("found");
    expect(seen().some((x) => x === "heli-victim" || x === "heli-castaway")).toBe(true);
    expect(heliTaskSmoke(run.c) !== null).toBe(!o.dark);
    api.go({ ...place(), hover: 15 });
    until(120, () => step() === hover + 1);
    until(20, () => !S().go);
    api.hoist("out");
    expect(until(60, () => T().person === "harnessed")).toBe(true);
    expect(S().line!.kind).toBe("survivor");
    expect(heliTaskSmoke(run.c)).toBeNull();
    api.hoist("in");
    expect(until(60, () => T().person === "aboard")).toBe(true);
    expect(run.c.flownHeli()!.load).toBeGreaterThan(300);
    expect(seen().some((x) => x === "heli-victim" || x === "heli-castaway")).toBe(false);
    api.go({ ...place(), land: true });
    until(400, () => T().state !== "flown");
    expect([T().state, T().person, S().lost]).toEqual(["done", "safe", null]);
    console.log(`  ${id}: ${T().marks}/100 in ${T().time.toFixed(0)} s ${JSON.stringify(T().parts)}`);
    expect(T().marks!).toBeGreaterThan(55);
    expect(run.c.flownHeli()!.load).toBe(260);
  };
  const look = (F: NonNullable<ReturnType<Run["c"]["flownHeli"]>>, l: [number, number, number]) => {
    // (a local direction in the home frame: through the Earth's axes, as the controller reads it back)
    const { bodyAxes, solarBody } = require("../src/system/solar") as typeof import("../src/system/solar");
    const A = bodyAxes(solarBody("earth")!, run.c.nowTime());
    const m = Math.hypot(...l);
    const a = F.anchor;
    const e = [0, 1, 2].map((k) => (a.e[k]! * l[0] + a.n[k]! * l[1] + a.u[k]! * l[2]) / m);
    const f = [0, 1, 2].map((i) => e[0]! * A[0]![i]! + e[1]! * A[1]![i]! + e[2]! * A[2]![i]!) as Vec3;
    return [f, f, f] as [Vec3, Vec3, Vec3];
  };
  test("the climber on the Mer de Glace", () => rescue("mountain"));
  test("the raft off Porquerolles", () => rescue("sea"));
  test("the night in the calanques: found in the beam first", () => rescue("night", { dark: true }));
  test("far away, its ground still coming in: held on what comes, not begun, the autopilot refused; then on its roof, begun", () => {
    let here = false;
    let ground = 900;
    setGroundRelief("earth", () => ground);
    setGroundHere("earth", () => here);
    try {
      api.task("mountain");
      run.fly(1);
      expect(S()).toMatchObject({ waits: true, onGround: true });
      expect(api.takeoff()).toContain("waits for the ground");
      ground = GROUND;
      run.fly(2);
      expect(Math.abs(S().h - GROUND)).toBeLessThan(2);
      expect(T()).toMatchObject({ time: 0, step: 1 });
      here = true;
      run.fly(1);
      expect(S().waits).toBe(false);
      expect(T().time).toBeGreaterThan(0.5);
      // (never in: so long, then as it is)
      here = false;
      api.task("sea");
      run.fly(20);
      expect(S().waits).toBe(true);
      run.fly(8);
      expect(S().waits).toBe(false);
    } finally {
      setGroundHere("earth", null);
    }
  });
  test("lost, begun again: the page told, once", () => {
    let back = 0;
    run.c.onCraftBack = () => void back++;
    api.task("mountain");
    expect(back).toBe(0);
    run.c.flownHeli()!.lost = "hull";
    run.fly(0.5);
    api.relaunch();
    expect([back, S().lost, T().state]).toEqual([1, null, "flown"]);
  });
  test("the cable cut with someone on it: failed; ⇧X begins it again", () => {
    api.task("mountain");
    api.takeoff();
    until(30, () => step() === 2);
    const p = run.c.heliTask!.places.person!;
    api.air({ lat: p.lat * D, lon: p.lon * D, h: GROUND + 17, hdg: 0, speed: 0 });
    run.fly(3);
    api.hoist("out");
    expect(until(60, () => T().person === "harnessed")).toBe(true);
    api.hoist("cut");
    until(5, () => T().state !== "flown");
    expect([T().state, T().person]).toEqual(["failed", "lost"]);
    expect(api.relaunch()).toContain("—");
    run.fly(0.5);
    expect(T()).toMatchObject({ state: "flown", step: 1, person: "found" });
  });
  test("let go, left for another craft, over the water: none", () => {
    expect(api.task("nothing" as never)).toContain("nothing");
    api.task("pad");
    expect(api.task(null)).toContain("Exercise left");
    expect(S().task).toBeNull();
    expect(api.task(null)).toBe("No exercise");
    api.task("sea");
    run.s.vessel = "f35";
    run.fly(0.5);
    expect(run.c.heliTask).toBeNull();
    expect(run.c.heliTaskCue()).toBeNull();
    expect(api.task("pad")).toBe("No helicopter flown");
  });
});

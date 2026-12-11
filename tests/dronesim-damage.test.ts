// PLAN-DRONE-SIM-AAA DS4c: the flown drone's world in the game (the real controller, tests/helpers/flight.ts): its turtle by the keys'
// action (G), the pad's B, __bh.drone.turtle() — one switch, a radio's own when plugged —; its solids listed (__bh.drone.solids, TARS);
// a strike said to the pilot once, its props on the OSD and in its state; the relaunch's new props.
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { prism } from "../src/drone/colliders";
import { droneApi } from "../src/drone/api";
import { ourGroundPose } from "../src/game/place";
import { DronePad } from "../src/input/dronepad";
import { osdModel } from "../src/ui/drone-osd";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

/** a 10 m-wide wall 4 m east of the drone, in its flight's frame */
const wall = (x: number) => [prism([x, -5, x + 1, -5, x + 1, -5, x + 1, 5, x + 1, 5, x, 5, x, 5, x, -5], -1, 20)];

function taken(world?: Parameters<typeof droneApi>[3]) {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c, () => {}, undefined, world);
  d.fly();
  run.fly(0.1);
  return { run, d, F: run.c.droneRun!.flight };
}

describe("the turtle, one switch", () => {
  test("G (droneSystem turtle) and __bh.drone.turtle() set the same switch; said; off again", () => {
    const { run, d } = taken();
    const sw = run.c.droneRun!.radio.switches;
    expect(run.c.droneSystem("turtle")).toBe("Turtle on: arm, then the roll or pitch stick flips it over");
    expect(sw.crashflip).toBe(true);
    expect(d.turtle(true)).toBe("Turtle on");
    expect(d.turtle(false)).toBe("Turtle off");
    expect(sw.crashflip).toBe(false);
    expect(d.turtle()).toContain("Turtle on");
  });
  test("the pad's B is the turtle (A arm, X mode, Y relaunch)", () => {
    const P = new DronePad();
    expect(P.step([0, 0, 0, 0], [0, 1, 0, 0], 2, "trigger").pressed).toEqual(["turtle"]);
    // (held: once)
    expect(P.step([0, 0, 0, 0], [0, 1, 0, 0], 2, "trigger").pressed).toEqual([]);
  });
  /** upside down, its turtle on by G, armed by `arm` (U or a radio), then turned upright as the flip leaves it */
  function flipped(arm: (run: ReturnType<typeof taken>["run"]) => void) {
    const t = taken();
    t.F.state.q.set([0, 1, 0, 0]);
    // (on its back, past its 5 s boot grace)
    t.run.fly(5.5);
    t.run.c.droneSystem("turtle");
    arm(t.run);
    t.run.fly(0.2);
    expect(t.F.fc.arming.armed).toBe(true);
    expect(t.F.fc.arming.crashFlip).toBe(true);
    t.F.state.q.set([1, 0, 0, 0]);
    t.run.fly(0.5);
    return t;
  }
  test("its end by G: disarmed, the keys' arm switch lowered with it — one U arms again (Betaflight's CRASHFLIP refusal lifted)", () => {
    const { run, F } = flipped((r) => r.c.droneSystem("arm"));
    expect(run.c.droneSystem("turtle")).toBe("Turtle off: disarmed, U arms it again");
    expect(run.c.droneRun!.radio.switches.arm).toBe(false);
    run.fly(0.1);
    expect(F.fc.arming.armed).toBe(false);
    expect(F.fc.arming.reasons()).not.toContain("CRASHFLIP");
    run.c.droneSystem("arm");
    run.fly(0.2);
    expect(F.fc.arming.armed).toBe(true);
    expect(F.fc.arming.crashFlip).toBe(false);
  });
  test("witness: its arm switch left up (a radio's: the pilot's), Betaflight refuses to arm — CRASHFLIP — and G says to lower it", () => {
    const { run, F } = flipped((r) => {
      r.c.radioRead = () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0, switches: { arm: true } });
    });
    expect(run.c.droneSystem("turtle")).toBe("Turtle off: lower your radio's arm switch, then arm again");
    run.fly(0.5);
    expect(F.fc.arming.armed).toBe(false);
    expect(F.fc.arming.reasons()).toContain("CRASHFLIP");
  });
  test("a radio holding the turtle's switch: G says it is the radio's, the switch untouched", () => {
    const { run } = taken();
    run.c.radioRead = () => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0, switches: { arm: false, crashflip: false } });
    run.fly(0.05);
    expect(run.c.droneSystem("turtle")).toBe("On your radio: its turtle switch");
    expect(run.c.droneRun!.radio.switches.crashflip).toBe(false);
  });
});

describe("the solids round it", () => {
  test("listed nearest first, its kind and offsets; none without the world", () => {
    const { d, F } = taken((_a, p) => [...wall(p[0]! + 4), prism([p[0]! - 30, -2, p[0]! - 20, -2, p[0]! - 20, 2, p[0]! - 30, 2], 8, 9)]);
    const S = d.solids(40);
    expect(S.map((s) => s.kind)).toEqual(["building", "deck"]);
    expect(S[0]!.dist).toBeCloseTo(4, 1);
    expect(S[0]!.east).toBeCloseTo(4.5, 6);
    expect(S[1]!.bottom).toBeGreaterThan(F.ground.h + 2);
    expect(taken().d.solids()).toEqual([]);
  });
});

describe("a strike in the game", () => {
  test("thrown at a wall: the props broken, said once to the pilot, on the OSD and in its state; the relaunch puts new props on", () => {
    const { run, d, F } = taken();
    F.collect = () => wall(4);
    F.state.p[2] = 3;
    F.state.v.set([10, 0, 0]);
    run.msgs.length = 0;
    run.fly(0.6);
    const st = d.state()!;
    expect(st.hits.broken).toBeGreaterThan(0);
    expect(st.props.filter((h) => h === 0).length).toBe(st.hits.broken);
    expect(run.msgs.filter((m) => m.startsWith("A prop broke off")).length).toBe(1);
    const osd = osdModel(run.c.droneOsdState()!, { alt: (m: number) => m, altName: "M", spd: (v: number) => v, spdName: "M/S" } as never);
    expect(osd.warning).toContain("PROP BROKEN");
    expect(osd.alarm).toBe(true);
    d.relaunch();
    run.fly(0.1);
    expect(d.state()!.props).toEqual([1, 1, 1, 1]);
    expect(d.state()!.hits.count).toBe(0);
  });
});

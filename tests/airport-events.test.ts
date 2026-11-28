import { expect, test } from "bun:test";
import { AircraftEvents, type AircraftActionState } from "../src/traffic/events";
import { trafficPresentation, trafficAnimation, trafficRig, trafficFlapAngle, type TrafficCraft } from "../src/controller/traffic";
const state: AircraftActionState = {
  phase: "approach",
  gnd: false,
  gear: 1,
  gearWanted: 1,
  flap: 1,
  spoiler: 0,
  rev: 0,
  nose: false,
  pitch: 0,
};
test("events initialize silently, debounce phases/contact, and do not repeat at the same time", () => {
  const j = new AircraftEvents();
  expect(j.step(state, 0)).toHaveLength(0);
  j.step({ ...state, phase: "landing" }, 1);
  j.step({ ...state, phase: "approach" }, 1.1);
  expect(j.history).toHaveLength(0);
  j.step({ ...state, phase: "landing" }, 2);
  j.step({ ...state, phase: "landing" }, 2.7);
  const ground = { ...state, phase: "landing", gnd: true };
  j.step(ground, 3);
  j.step(ground, 3.1);
  expect(j.history.some((e) => e.key === "touchdown")).toBe(false);
  j.step(ground, 3.3);
  j.step(ground, 3.3);
  j.step(ground, 3.8);
  expect(j.history.filter((e) => e.key === "touchdown")).toHaveLength(1);
  j.step({ ...ground, nose: true, spoiler: 1, rev: 1 }, 4);
  expect(j.history.map((e) => e.key)).toEqual(["landing", "touchdown", "nose-down", "spoilers", "reverse"]);
  expect(j.step(ground, 1)).toHaveLength(0); // seek backwards is a new baseline
  expect(j.step({ ...state, gear: 0 }, 40)).toHaveLength(0); // missing interval is not a replay
});
test("rotation, liftoff, gear movement and go-around remain distinct actions", () => {
  const j = new AircraftEvents(),
    ground = { ...state, phase: "takeoff", gnd: true, flap: 0.25 };
  j.step(ground, 0);
  j.step({ ...ground, pitch: 5 }, 1);
  j.step({ ...ground, pitch: 6 }, 1.1);
  const air = { ...ground, gnd: false, phase: "climb", gearWanted: 0 };
  j.step(air, 2);
  j.step({ ...air, gear: 0.5 }, 2.4);
  j.step({ ...air, gear: 0 }, 3);
  expect(j.history.map((e) => e.key)).toContain("liftoff");
  expect(j.history.filter((e) => e.key === "rotation")).toHaveLength(1);
  expect(j.history.map((e) => e.key)).toContain("gear-up");
  expect(j.history.map((e) => e.key)).toContain("gear-stowed");
  const go = new AircraftEvents();
  go.step(state, 0);
  go.step({ ...state, phase: "climb" }, 1);
  go.step({ ...state, phase: "climb" }, 2);
  expect(go.history.map((e) => e.key)).toContain("go-around");
});
test("surface, effects and UI read the same actuator positions without advancing them twice", () => {
  const c = {
    id: "shared-pose-test",
    type: "A320",
    len: 37.6,
    phase: "approach",
    gnd: false,
    over: 400,
    msl: 400,
    alpha: 0,
    bank: 0,
    pitch: 0,
    gear: 1,
    gearWanted: 1,
    sinceTd: NaN,
    v: [70, 0, 0],
  } as unknown as TrafficCraft;
  const first = trafficPresentation(c, 100);
  expect(first.pose.flap).toBe(1);
  const climb = { ...c, phase: "climb" as const, over: 1500, gearWanted: 0 as const };
  const next = trafficPresentation(climb, 101);
  expect(next.pose.flap).toBeCloseTo(1 - 1 / 30);
  expect(trafficAnimation(climb, 101)).toBe(next.pose);
  const rig = trafficRig(climb, 101);
  expect(rig.props["sim/multiplay/generic/float[12]"]).toBeCloseTo(trafficFlapAngle(next.pose.flap) / 40);
  expect(rig.props["engines/engine[0]/reverser-pos-norm"]).toBe(next.pose.rev);
  expect(next.journal.history.map((e) => e.key)).toContain("gear-up");
});

test("one flap action per travel, not one notification per animation step", () => {
  const j = new AircraftEvents();
  j.step({ ...state, flap: 0, flapWanted: 0 }, 0);
  for (let i = 1; i < 30; i++) j.step({ ...state, flap: i / 30, flapWanted: 1 }, i * 0.1);
  j.step({ ...state, flap: 1, flapWanted: 1 }, 3);
  expect(j.history.map((e) => e.key)).toEqual(["flaps-out", "flaps-set"]);
});

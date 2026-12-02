import { expect, test } from "bun:test";
import type { Arrival } from "../src/controller/airportview";
import type { TrafficCraft } from "../src/controller/traffic";
import { airlineName, typeName } from "../src/traffic/airlines";
import { LIVERY_AIRLINES } from "../src/traffic/livery";
import { countdown, movementStatus } from "../src/ui/airportstatus";

// The airport view's words for a movement (PLAN-AEROPORT-AAA AAA-3, 2 Dec 2026): its status, its steps, its countdown — the strap, the
// board and the tags read the same; the airlines and aircraft named as a board names them.

const craft = (o: Partial<TrafficCraft>): TrafficCraft =>
  ({
    id: "a",
    cs: "DAL2662",
    reg: "N375NC",
    type: "A320",
    mesh: "a320t",
    len: 37.6,
    span: 34,
    p: [6_378_137, 0, 0],
    v: [0, 70, 0],
    fwd: [0, 1, 0],
    up: [1, 0, 0],
    right: [0, 0, -1],
    alt: 300,
    msl: 300,
    gnd: false,
    bank: 0,
    age: 2,
    over: 300,
    alpha: 0,
    pitch: 0,
    sinceTd: Number.NaN,
    phase: "approach",
    gear: 1,
    gearWanted: 1,
    runway: null,
    landing: null,
    ...o,
  }) as TrafficCraft;
const move = (c: TrafficCraft, eta: number, dep = false): Arrival =>
  ({ c, way: { name: "KATL 08L" }, eta, a: -1000, cross: 0, ...(dep ? { dep: true } : {}) }) as unknown as Arrival;

test("an arrival's steps: approach far out, final, touchdown, rollout, vacating — its countdown to the touchdown, then since", () => {
  const far = movementStatus(craft({}), move(craft({}), 120));
  expect([far.step, far.tone, countdown(far)]).toEqual([0, "other", "2:00"]);
  const fin = movementStatus(craft({}), move(craft({}), 17));
  expect([fin.step, fin.tone, countdown(fin)]).toEqual([1, "final", "0:17"]);
  expect(movementStatus(craft({}), move(craft({}), 2)).step).toBe(2);
  // (in the air long past its touchdown's time: no « FINAL 0:00 »)
  const late = movementStatus(craft({}), move(craft({}), -30));
  expect([late.tone, late.eta]).toEqual(["other", null]);
  const roll = craft({ gnd: true, over: 0, v: [0, 50, 0] });
  const r = movementStatus(roll, move(roll, -12));
  expect([r.step, r.tone, countdown(r)]).toEqual([3, "roll", "−0:12"]);
  const slow = craft({ gnd: true, over: 0, v: [0, 8, 0] });
  expect(movementStatus(slow, move(slow, -40)).step).toBe(4);
  expect(movementStatus(slow, move(slow, -40)).steps.length).toBe(5);
});

test("a departure's steps: lined up with no number made up, the roll to its rotation, airborne since", () => {
  const still = craft({ gnd: true, over: 0, v: [0, 0, 0], phase: "taxi" });
  const s = movementStatus(still, move(still, 50, true));
  expect([s.step, s.tone, s.eta, countdown(s)]).toEqual([0, "wait", null, "—"]);
  // (creeping onto the runway, its phase the taxi's: lined up still — no « rotation in 0:49 » made up)
  const creep = craft({ gnd: true, over: 0, v: [0, 5, 0], phase: "taxi" });
  expect(movementStatus(creep, move(creep, 49, true)).eta).toBeNull();
  const rolling = craft({ gnd: true, over: 0, v: [0, 40, 0], phase: "takeoff" });
  const r = movementStatus(rolling, move(rolling, 9, true));
  expect([r.step, r.tone, countdown(r)]).toEqual([1, "roll", "0:09"]);
  const up = craft({ over: 20, phase: "climb" });
  expect(movementStatus(up, move(up, -3, true)).step).toBe(2);
  const climb = craft({ over: 400, phase: "climb" });
  const c = movementStatus(climb, move(climb, -30, true));
  expect([c.step, c.tone, countdown(c)]).toEqual([3, "done", "−0:30"]);
});

test("one in no movement: its own phase, no steps", () => {
  const s = movementStatus(craft({ gnd: true, phase: "parked" }), null);
  expect(s.steps).toEqual([]);
  expect(s.tone).toBe("done");
  expect(s.eta).toBeNull();
});

test("every airline painted has its name; a regional names its brands; a registration as callsign: no airline", () => {
  // (named — KLM and SAS are their own names)
  for (const icao of LIVERY_AIRLINES) expect(icao === "KLM" || icao === "SAS" || airlineName(`${icao}1`)?.name !== icao).toBeTrue();
  expect(airlineName("DAL2662")?.name).toBe("Delta Air Lines");
  expect(airlineName("SKW3884")?.brands).toContain("Delta Connection");
  expect(airlineName("N375NC")).toBeNull();
  expect(airlineName("ZZZ12")?.name).toBe("ZZZ");
  expect(typeName("B738")).toBe("Boeing 737-800");
  expect(typeName("E75L")).toBe("Embraer 175");
  expect(typeName("XX99")).toBe("XX99");
});

import { afterEach, expect, test } from "bun:test";
import { fleet } from "../src/fleet";
import { guidanceOn } from "../src/verify/flight-state";
import { overPlace, resetFlights } from "./helpers/flight";
import { FLIGHT_ACTIONS, teardownWorld, WORLDS } from "./verify/flight-world";

// The spacecraft's holds and autopilots as every input asks them (controller/pilotcmd.ts — V10) and the A320's FMGC let go
// at a change of craft (Fmgc.letGo). What FLT-3 and FLT-7 do not see on their own: a spacecraft still served, an aircraft's
// « land » still its ILS, and the FMGC let go silently and whole (the mutation bench's guidance domain runs this file).

afterEach(() => resetFlights());

const act = (id: string) => FLIGHT_ACTIONS.find((a) => a.id === id)!;

test("a spacecraft is served: its hold and its autopilot engage", () => {
  const run = overPlace("moon", 0.674, 23.473, 15, false, "ranger");
  expect(run.c.pilotHoldCmd("prograde")).toMatch(/Hold/);
  expect(run.c.pilot.hold).toBe("prograde");
  expect(run.c.pilotAutoCmd("hover").said).toMatch(/Autopilot/);
  expect(run.c.pilot.auto).toBe("hover");
  // (letting go: the same again)
  run.c.pilotAutoCmd("hover");
  expect(run.c.pilot.auto).toBe("none");
});

test("an aircraft: « land » is its ILS, an orbital autopilot and a hold refused — said", () => {
  // (the A320 at Edwards — no carrier near: the F-35's « land » would go to the deck first)
  const w = WORLDS.find((x) => x.id === "air-A320")!;
  const run = w.setup();
  try {
    const r = run.c.pilotAutoCmd("land");
    console.log(`  land → « ${r.answer} »`);
    expect(r.answer).toBeDefined();
    expect(guidanceOn(run.c)).toContain("ils");
    expect(run.c.pilotAutoCmd("hover").said).toMatch(/Not on the A320/);
    expect(run.c.pilotHoldCmd("prograde")).toMatch(/Not on the A320/);
    expect(run.c.pilot.auto).toBe("none");
    expect(run.c.pilot.hold).toBe("none");
  } finally {
    teardownWorld(run);
  }
});

test("the A320 left with AP1 and NAV armed: its FMGC let go whole, and silently", () => {
  const w = WORLDS.find((x) => x.id === "air-A320")!;
  const run = w.setup();
  try {
    act("ap").run(run);
    act("navto").run(run);
    const F = run.c.a320Fmgc!;
    expect(F.ap1 || F.ap2).toBe(true);
    act("switch:f35").run(run);
    expect(fleet.active).toBe("f35");
    expect(F.ap1 || F.ap2 || F.athr || F.athrActive).toBe(false);
    expect(F.lat === "NAV" || F.latArmed === "NAV" || F.apprArm || F.locArm).toBe(false);
    // (no « ap off » left to sound when the A320 is taken again)
    expect((F as unknown as { event: string }).event).toBe("");
  } finally {
    teardownWorld(run);
  }
});

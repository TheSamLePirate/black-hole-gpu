import { afterEach, describe, expect, test } from "bun:test";
import { machineExplains, VerifyMonitor } from "../../src/verify/runtime";
import type { Run } from "../helpers/flight";
import { f35World, teardownWorld } from "./flight-world";

// The monitor behind __bh.verify (docs/PLAN-VERIFICATION-REELLE.md V3), on the game's real controller: quiet on a sound flight
// (negative witness), loud on a real state broken behind the arbiter's back and on its own built-in witness (positive).

let run: Run | null = null;
afterEach(() => {
  if (run) teardownWorld(run);
  run = null;
});

describe("__bh.verify's monitor", () => {
  test("negative witness: an F-35 flying an orbit then an ILS approach, every frame watched — nothing reported", () => {
    run = f35World();
    const M = new VerifyMonitor();
    const { c } = run;
    for (let i = 0; i < 10; i++) run.fly(1 / 30), M.tick(c);
    c.orbitStart();
    for (let i = 0; i < 30; i++) run.fly(1 / 30), M.tick(c);
    c.ilsStart();
    for (let i = 0; i < 30; i++) run.fly(1 / 30), M.tick(c);
    const r = M.report(c);
    expect(r.violations).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.frames).toBe(70);
    expect(r.steps).toBeGreaterThanOrEqual(2);
    expect(r.state).toBe("f35:ils");
  }, 60_000);

  test("positive witness: two automations set behind the arbiter's back are reported, with their frames", () => {
    run = f35World();
    const M = new VerifyMonitor();
    const { c } = run;
    c.ilsStart();
    M.tick(c);
    // (the 7 Dec kind of bug: a start that forgets the others — here written straight into the state)
    const R = 4000;
    c.orbitMode = { lat: 34.9, lon: -117.8, R, dir: 1 };
    for (let i = 0; i < 5; i++) M.tick(c);
    const r = M.report(c);
    expect(r.ok).toBe(false);
    const v = r.violations.find((x) => x.id === "FLT-1:ONE-GUIDANCE");
    expect(v?.why).toContain("ils + orbit");
    expect(v?.frames).toBe(5);
    expect(r.violations.some((x) => x.id === "MCH:guidance")).toBe(false);
    M.reset();
    expect(M.report(c).violations).toEqual([]);
  }, 60_000);

  test("its built-in witness (the Labo's button) catches both kinds without writing to the game", () => {
    run = f35World();
    const M = new VerifyMonitor();
    const { c } = run;
    const w = M.witness(c);
    expect(w.caught).toBe(true);
    expect(c.ilsRun).toBeFalsy();
    expect(c.orbitMode).toBeFalsy();
    M.tick(c);
    expect(M.report(c).ok).toBe(true);
  }, 60_000);

  test("a step no order explains is flagged; the machine's own steps are not", () => {
    expect(machineExplains("f35:orbit", "f35:ils")).toBe(true);
    expect(machineExplains("f35:aar", "f35:idle")).toBe(true);
    expect(machineExplains("a320:idle", "f35:aar")).toBe(false);
    expect(machineExplains("ejected", "f35:ils")).toBe(false);
    // (a craft the machine does not cover — the Ranger — is not judged)
    expect(machineExplains("ranger:idle", "f35:ils")).toBe(true);
  });
});

import { describe, expect, test } from "bun:test";
import { verifyActivitiesGraph } from "../src/activities/graph/verify";

describe("Pillar 7 — Activities Graph: Missions, Lessons, Challenges, Aerobatics (ACTV-1..5)", () => {
  test("negative witness: real Activities graph passes ALL 5 invariants with 0 violations and 0 BFS counterexamples", () => {
    const r = verifyActivitiesGraph();
    expect(r.violations).toEqual([]);
    expect(r.modelCheck.states).toBeGreaterThan(10);
    expect(r.modelCheck.counterexamples).toEqual([]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
  });

  test("positive witness (règle 3): injected overlapping activities are caught by BFS model-checker", () => {
    const r = verifyActivitiesGraph({ injectModelBug: true });
    expect(r.summary["ACTV-5:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES"].pass).toBe(false);
    expect(r.modelCheck.counterexamples.some((c) => c.includes("A-P1"))).toBe(true);
  });
});

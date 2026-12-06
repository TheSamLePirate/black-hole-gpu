import { describe, expect, test } from "bun:test";
import { verifyNetGraph } from "../src/net/graph/verify";

describe("Pillar 8 — Network, Multiplayer, Coop & Crew Graph (NET-1..6)", () => {
  test("negative witness: real Network graph passes ALL 6 invariants with 0 violations and 0 BFS counterexamples", () => {
    const r = verifyNetGraph();
    expect(r.violations).toEqual([]);
    expect(r.modelCheck.states).toBeGreaterThan(15);
    expect(r.modelCheck.counterexamples).toEqual([]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
  });

  test("positive witness (règle 3): injected room-clock freeze bug is caught by BFS model-checker", () => {
    const r = verifyNetGraph({ injectModelBug: true });
    expect(r.summary["NET-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES"].pass).toBe(false);
    expect(r.modelCheck.counterexamples.some((c) => c.includes("N-P1"))).toBe(true);
  });
});

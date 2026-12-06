import { describe, expect, test } from "bun:test";
import { verifyWarGraph } from "../src/war/graph/verify";

describe("Pillar 6 — War, Formation, Intercept, Hijack & AAR Graph (WAR-1..6)", () => {
  test("negative witness: real War graph passes ALL 6 invariants with 0 violations and 0 BFS counterexamples", () => {
    const r = verifyWarGraph();
    expect(r.violations).toEqual([]);
    expect(r.modelCheck.states).toBeGreaterThan(15);
    expect(r.modelCheck.counterexamples).toEqual([]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
  });

  test("positive witness (règle 3): injected simultaneous form+aar conflict is caught by BFS model-checker", () => {
    const r = verifyWarGraph({ injectModelBug: true });
    expect(r.summary["WAR-6:BFS-MODEL-CHECK-ZERO-COUNTEREXAMPLES"].pass).toBe(false);
    expect(r.modelCheck.counterexamples.some((c) => c.includes("W-P1"))).toBe(true);
  });
});

import { describe, expect, test } from "bun:test";
import { verifyCompletenessGraph } from "../src/systems/graph/completeness";
import { type SystemPillarId, verifySystemPillar } from "../src/systems/graph/verify";

const PILLARS: SystemPillarId[] = [
  "maneuvers-graph",
  "eva-foot-graph",
  "maps-wheels-graph",
  "f35-avionics-graph",
  "a320-avionics-graph",
  "avoidance-protections-graph",
];

describe("Formal Verification Pillar 0 (AST Meta-Completeness: Code <= Graph)", () => {
  test("negative witness: 100% of controllers, state props, input listeners & settings are mapped (0 violations)", () => {
    const rep = verifyCompletenessGraph();
    expect(rep.violations).toEqual([]);
    expect(rep.stats.controllerFiles).toBeGreaterThanOrEqual(89);
    expect(rep.stats.controllerStateProps).toBeGreaterThanOrEqual(86);
    expect(rep.stats.inputListeners).toBeGreaterThanOrEqual(50);
    // (the AST of ~90 files: ~2 s alone, 6.7 s seen with the other files in parallel and the GPU busy — 9 Dec 2026)
  }, 30_000);

  test("positive witness (règle 3): injected unowned controller & state prop are caught by META-1 & META-2", () => {
    const rep = verifyCompletenessGraph({ injectBug: true });
    expect(rep.violations.some((v) => v.invariant.startsWith("META-1"))).toBe(true);
    expect(rep.violations.some((v) => v.invariant.startsWith("META-2"))).toBe(true);
  }, 30_000);
});

describe("Formal Verification Pillars 10–15 (Maneuvers, EVA, Maps/Wheels, F-35, A320, Avoidance)", () => {
  for (const pillar of PILLARS) {
    test(`negative witness: ${pillar} passes all invariants with 0 violations`, () => {
      const rep = verifySystemPillar(pillar);
      expect(rep.violations).toEqual([]);
      // (a hand-written model explores its states; a pillar whose claims the explorers prove names them instead — V10)
      if (rep.proofs) expect(rep.proofs.every((p) => p.issues.length === 0) && rep.proofs.length > 0).toBe(true);
      else expect(rep.bfsStates).toBeGreaterThanOrEqual(5);
      expect(rep.mermaid).toContain("flowchart LR");
    });

    test(`positive witness (règle 3): ${pillar} detects injected BFS state violation`, () => {
      const rep = verifySystemPillar(pillar, { injectBug: true });
      expect(rep.violations.length).toBeGreaterThan(0);
    });
  }
});

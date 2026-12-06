import { describe, expect, test } from "bun:test";
import { type SystemPillarId, verifySystemPillar } from "../src/systems/graph/verify";

const PILLARS: SystemPillarId[] = [
  "maneuvers-graph",
  "eva-foot-graph",
  "maps-wheels-graph",
  "f35-avionics-graph",
  "a320-avionics-graph",
  "avoidance-protections-graph",
];

describe("Formal Verification Pillars 10–15 (Maneuvers, EVA, Maps/Wheels, F-35, A320, Avoidance)", () => {
  for (const pillar of PILLARS) {
    test(`negative witness: ${pillar} passes all invariants with 0 violations`, () => {
      const rep = verifySystemPillar(pillar);
      expect(rep.violations).toEqual([]);
      expect(rep.bfsStates).toBeGreaterThanOrEqual(5);
      expect(rep.mermaid).toContain("flowchart LR");
    });

    test(`positive witness (règle 3): ${pillar} detects injected BFS state violation`, () => {
      const rep = verifySystemPillar(pillar, { injectBug: true });
      expect(rep.violations.length).toBeGreaterThan(0);
    });
  }
});

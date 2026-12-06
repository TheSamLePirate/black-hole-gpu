import { describe, expect, test } from "bun:test";
import { CURRENT_SIM_GRAPH } from "../src/sim/graph/current";
import { groundSimGraph } from "../src/sim/graph/grounding";
import { runSimModelCheck } from "../src/sim/graph/model-check";
import { diffSimBaseline, verifySimGraph } from "../src/sim/graph/verify";

// Ratchet: known simulation system violations captured on 2026-12-06 (Step S0).
// - Adding a NEW violation fails tests immediately.
// - Fixing a violation in S1..S5 requires removing its ID here, driving the count down to 0.
const SIM_BASELINE_VIOLATION_IDS = [
  // SYS-2..SYS-11 — ALL RESOLVED TO 0 BY LOTS S1..S4!
  // SYS-12: TARS 100% coverage (Lot S5)
  "sys12:tars-missing:ac-a320-easy-to",
  "sys12:tars-missing:ac-a320-ground",
  "sys12:tars-missing:sc-recover-rcs",
  "sys12:tars-missing:sc-docking-ring",
  "s5:tars-missing-a320-and-space-tools",
] as const;

describe("Unified Simulation Systems Graph (Step S0)", () => {
  test("100% grounded in real source files and code anchors", async () => {
    const issues = await groundSimGraph(CURRENT_SIM_GRAPH);
    expect(issues).toEqual([]);
  });

  test("SYS-1: zero dangling references or duplicate IDs", () => {
    const report = verifySimGraph(CURRENT_SIM_GRAPH);
    expect(report.byInvariant["SYS-1:GRAPH-INTEGRITY"]).toEqual([]);
  });

  test("ratchet: zero new violations beyond 2026-12-06 baseline", () => {
    const report = verifySimGraph(CURRENT_SIM_GRAPH);
    const diff = diffSimBaseline(report, SIM_BASELINE_VIOLATION_IDS);
    expect(diff.newViolations).toEqual([]);
    expect(diff.resolvedBaselineIds).toEqual([]);
    expect(diff.stillOpenCount).toBe(SIM_BASELINE_VIOLATION_IDS.length);
  });

  test("exhaustive cross-domain model-checker proves S-P1..S-P6 with 0 counterexamples", () => {
    const mc = runSimModelCheck();
    expect(mc.statesExplored).toBeGreaterThan(200);
    expect(mc.counterexamples).toEqual([]);
    expect(mc.properties).toEqual({
      "S-P1": true,
      "S-P2": true,
      "S-P3": true,
      "S-P4": true,
      "S-P5": true,
      "S-P6": true,
    });
  });

  test("positive witnesses (règle 3): injected A320 release bug & room-pause bug are caught", () => {
    const b1 = runSimModelCheck({ injectReleaseBug: true });
    expect(b1.properties["S-P1"]).toBe(false);
    expect(b1.counterexamples.length).toBeGreaterThan(0);

    const b2 = runSimModelCheck({ injectRoomPauseBug: true });
    expect(b2.properties["S-P5"]).toBe(false);
    expect(b2.counterexamples.length).toBeGreaterThan(0);
  });
});

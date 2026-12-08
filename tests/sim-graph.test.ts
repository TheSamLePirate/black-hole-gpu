import { describe, expect, test } from "bun:test";
import { CURRENT_SIM_GRAPH } from "../src/sim/graph/current";
import { groundSimGraph } from "../src/sim/graph/grounding";
import { runSimModelCheck } from "../src/sim/graph/model-check";
import type { SimGraph, SimMachine } from "../src/sim/graph/schema";
import { diffSimBaseline, verifySimGraph } from "../src/sim/graph/verify";

// Ratchet (V10, 8 Dec 2026 — docs/PLAN-VERIFICATION-REELLE.md §5 terdecies). Until V10 every machine set its own
// `clearedOnRelease` / `resetOnVesselSwitch` / `craftGuarded` to true and the ratchet read 0: a count of flags, not of proofs.
// Now each obligation names the explorer that proves it on the real controller; these are the ones none proves yet.
const SIM_BASELINE_VIOLATION_IDS = [
  "sys2:release-unproved:cam-spectator-free",
  "sys2:release-unproved:cam-airport-iss",
  "sys3:guard-unproved:ac-a320-ground",
  "sys3:guard-unproved:sc-pilot-holds",
  "sys3:guard-unproved:sc-pilot-autos",
  "sys3:guard-unproved:sc-recover-rcs",
  "sys3:guard-unproved:sc-docking-ring",
  "sys3:guard-unproved:cc-combat-war-eject",
] as const;

describe("Unified Simulation Systems Graph", () => {
  test("100% grounded in real source files, code anchors and the explorers its proofs name", async () => {
    const issues = await groundSimGraph(CURRENT_SIM_GRAPH);
    expect(issues).toEqual([]);
  });

  test("SYS-1: zero dangling references or duplicate IDs", () => {
    const report = verifySimGraph(CURRENT_SIM_GRAPH);
    expect(report.byInvariant["SYS-1:GRAPH-INTEGRITY"]).toEqual([]);
  });

  test("ratchet: no new unproved obligation, none proved without leaving the baseline", () => {
    const report = verifySimGraph(CURRENT_SIM_GRAPH);
    const diff = diffSimBaseline(report, SIM_BASELINE_VIOLATION_IDS);
    expect(diff.newViolations).toEqual([]);
    expect(diff.resolvedBaselineIds).toEqual([]);
    expect(diff.stillOpenCount).toBe(SIM_BASELINE_VIOLATION_IDS.length);
  });

  const machine = (id: string) => CURRENT_SIM_GRAPH.machines.find((m) => m.id === id)!;
  const withMachine = (m: SimMachine): SimGraph => ({
    ...CURRENT_SIM_GRAPH,
    machines: CURRENT_SIM_GRAPH.machines.map((x) => (x.id === m.id ? m : x)),
  });

  test("positive witness: a proof taken away, or named on an invariant no explorer checks, is caught", async () => {
    // (the proof of Backspace on the F-35's modes dropped: SYS-2 sees an unproved obligation)
    const { release: _r, ...noProof } = machine("ac-f35-modes");
    const v = verifySimGraph(withMachine(noProof as SimMachine)).violations.map((x) => x.id);
    expect(v).toContain("sys2:release-unproved:ac-f35-modes");
    // (a proof that names an invariant the explorer does not have, a file that is not there, a test that does not import it)
    const m = machine("ac-f35-modes");
    const bad = withMachine({
      ...m,
      release: { test: "tests/verify/flight-explore.test.ts", invariant: "FLT-9:NOWHERE", definedIn: "src/verify/flight-invariants.ts" },
      vesselSwitch: { test: "tests/verify/no-such-explorer.test.ts", invariant: "FLT-4:SWITCH-CLEARS" },
      guard: { test: "tests/verify/vessel-explore.test.ts", invariant: "FLT-3:CRAFT-GUARD", definedIn: "src/verify/flight-invariants.ts" },
    });
    const issues = (await groundSimGraph(bad)).map((i) => `${i.subject}: ${i.detail}`);
    console.log(`  caught: ${issues.join(" · ")}`);
    expect(issues.some((i) => i.startsWith("ac-f35-modes.release:") && i.includes("FLT-9:NOWHERE"))).toBe(true);
    expect(issues.some((i) => i.startsWith("ac-f35-modes.vesselSwitch:") && i.includes("not found"))).toBe(true);
    expect(issues.some((i) => i.startsWith("ac-f35-modes.guard:") && i.includes("does not import"))).toBe(true);
  });

  test("negative witness: the graph as it is grounds clean twice (A/A)", async () => {
    expect(await groundSimGraph(CURRENT_SIM_GRAPH)).toEqual(await groundSimGraph(CURRENT_SIM_GRAPH));
  });

  // (what is left of the hand-written model — a MODEL, not the code: S-P1, S-P2, S-P6 retired at V10, proved by the explorers)
  test("hand-written model: S-P3 and S-P5 hold over every state it reaches", () => {
    const mc = runSimModelCheck();
    expect(mc.statesExplored).toBeGreaterThan(40);
    expect(mc.counterexamples).toEqual([]);
    expect(mc.properties).toEqual({ "S-P3": true, "S-P5": true });
  });

  test("positive witnesses (règle 3): injected ISS-camera leak & room-pause bug are caught", () => {
    const b1 = runSimModelCheck({ injectIssLeakBug: true });
    expect(b1.properties["S-P3"]).toBe(false);
    const b2 = runSimModelCheck({ injectRoomPauseBug: true });
    expect(b2.properties["S-P5"]).toBe(false);
  });
});

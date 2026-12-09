import { describe, expect, test } from "bun:test";
import { CURRENT_SIM_GRAPH } from "../src/sim/graph/current";
import { groundSimGraph } from "../src/sim/graph/grounding";
import { proofRefIssues } from "../src/verify/proof-ref";
import type { SimGraph, SimMachine } from "../src/sim/graph/schema";
import { diffSimBaseline, verifySimGraph } from "../src/sim/graph/verify";

// Ratchet (V10, 8 Dec 2026 — docs/PLAN-VERIFICATION-REELLE.md §5 terdecies). Until V10 every machine set its own
// `clearedOnRelease` / `resetOnVesselSwitch` / `craftGuarded` to true and the ratchet read 0: a count of flags, not of proofs.
// Now each obligation names the explorer that proves it on the real controller; these are the ones none proves yet — none since
// V10 lot 12 (9 Dec 2026): Backspace's camera part (camera-release-explore, CAM-RELEASE), the docking kept to the spacecraft
// (craft-guards-explore, DOCK-GUARD), combat and the ejection with a spacecraft flown (combat-explore, CMB-2/CMB-4).
const SIM_BASELINE_VIOLATION_IDS = [] as const;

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

  // (the hand-written model's last two — S-P1, S-P2, S-P6 retired at V10 lot 1 — retired at lot 12, 9 Dec 2026: S-P3 measured in the
  //  real page, S-P5 explored on the real session)
  test("S-P3 and S-P5 name the proofs that hold them where the code runs", async () => {
    const read = async (rel: string) => {
      const f = Bun.file(`${import.meta.dir}/../${rel}`);
      return (await f.exists()) ? await f.text() : null;
    };
    const texts = new Map<string, string | null>();
    for (const rel of ["tests/e2e/ui-explore.e2e.test.ts", "tests/verify/session-explore.test.ts"]) texts.set(rel, await read(rel));
    const r = (rel: string) => texts.get(rel) ?? null;
    expect(proofRefIssues({ test: "tests/e2e/ui-explore.e2e.test.ts", invariant: "ISS-SHIP" }, r)).toEqual([]);
    expect(proofRefIssues({ test: "tests/verify/session-explore.test.ts", invariant: "SES-1" }, r)).toEqual([]);
    // (witness: a name nobody writes is caught)
    expect(proofRefIssues({ test: "tests/verify/session-explore.test.ts", invariant: "SES-99" }, r).length).toBe(1);
  });

  test("a reference through a helper of the explorer's folder it imports (9 Dec 2026: flight-explore-lib.ts) — and only one it imports", () => {
    const files: Record<string, string> = {
      "tests/verify/x-explore.test.ts": 'import { spec } from "./x-lib";\ntest("x", () => {});\n',
      "tests/verify/x-lib.ts": 'import { v } from "../../src/verify/x-invariants";\nexport const id = "X-1:HOLDS";\n',
      "tests/verify/y-lib.ts": 'export const id = "Y-1:ELSEWHERE";\n',
      "src/verify/x-invariants.ts": 'export const v = "X-2:DEFINED";\n',
    };
    const r = (rel: string) => files[rel] ?? null;
    const T = "tests/verify/x-explore.test.ts";
    expect(proofRefIssues({ test: T, invariant: "X-1:HOLDS" }, r)).toEqual([]);
    expect(proofRefIssues({ test: T, invariant: "X-2:DEFINED", definedIn: "src/verify/x-invariants.ts" }, r)).toEqual([]);
    // (witnesses: an id written only in a helper it does not import; the invariants' module not imported by it nor its helpers)
    expect(proofRefIssues({ test: T, invariant: "Y-1:ELSEWHERE" }, r)).toEqual([`Invariant "Y-1:ELSEWHERE" not written in ${T}`]);
    files["tests/verify/x-lib.ts"] = 'export const id = "X-1:HOLDS";\n';
    expect(proofRefIssues({ test: T, invariant: "X-2:DEFINED", definedIn: "src/verify/x-invariants.ts" }, r)).toEqual([
      `${T} does not import src/verify/x-invariants.ts`,
    ]);
  });
});

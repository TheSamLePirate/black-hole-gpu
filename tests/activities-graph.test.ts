import { describe, expect, test } from "bun:test";
import { verifyActivitiesGraph } from "../src/activities/graph/verify";

describe("Pillar 7 — Activities Graph: Missions, Lessons, Challenges, Aerobatics (ACTV-1..6)", () => {
  test("negative witness: real Activities graph passes ALL 6 invariants, its 3 references to the explorer real", () => {
    const r = verifyActivitiesGraph();
    expect(r.violations).toEqual([]);
    expect(r.proofs.map((p) => p.issues)).toEqual([[], [], []]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
  });

  // (the behaviour's own witnesses — mutants of the real controller — are the explorer's: tests/verify/activities-explore)
  test("positive witness (règle 3): a reference to an invariant the explorer does not check is refused", () => {
    const r = verifyActivitiesGraph({
      proofs: { mutex: { test: "tests/verify/activities-explore.test.ts", invariant: "ACT-99:NOWHERE" } },
    });
    expect(r.summary["ACTV-2:MUTUAL-EXCLUSION-OF-ACTIVITIES"].pass).toBe(false);
    const g = verifyActivitiesGraph({ proofs: { leave: { test: "tests/verify/nowhere.test.ts", invariant: "ACT-2:LEAVE-ALL" } } });
    expect(g.summary["ACTV-5:LEAVE-ALL-ON-THE-REAL-CODE"].pass).toBe(false);
  });
});

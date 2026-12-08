import { describe, expect, test } from "bun:test";
import { verifyWarGraph, WAR_PROOFS } from "../src/war/graph/verify";

// (V10, 8 Dec 2026: the hand-written BFS — W-P1..W-P4 — retired; WAR-6 checks that the explorers proving them on the real
//  controller are there. WAR-2/3/4/5/7 stay what they are: textual guards.)
describe("Pillar 6 — War, Formation, Intercept, Hijack & AAR Graph (WAR-1..7)", () => {
  test("negative witness: the real graph passes, every claim of the old BFS proved by a real explorer", () => {
    const r = verifyWarGraph();
    expect(r.violations).toEqual([]);
    expect(r.proofs.length).toBe(WAR_PROOFS.length);
    for (const p of r.proofs) expect(p.issues).toEqual([]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
  });

  test("positive witness (règle 3): a claim pointing at an invariant no explorer checks is caught", () => {
    const r = verifyWarGraph({
      proofs: [
        ...WAR_PROOFS,
        { claim: "a claim nobody proves", proof: { test: "tests/verify/flight-explore.test.ts", invariant: "FLT-99:NOWHERE" } },
      ],
    });
    expect(r.summary["WAR-6:PROVED-BY-EXPLORERS"].pass).toBe(false);
    expect(r.violations.some((v) => v.message.includes("FLT-99:NOWHERE"))).toBe(true);
  });

  test("positive witness (V7): WAR-7 sees the fight's end sent to an invariant the combat explorer does not check", () => {
    const r = verifyWarGraph({ endProof: { test: "tests/verify/combat-explore.test.ts", invariant: "CMB-99:NOWHERE" } });
    expect(r.summary["WAR-7:COMBAT-END-FULL-RESET"].pass).toBe(false);
    expect(r.violations.map((v) => v.id)).toEqual(["war7-proof"]);
  });
});

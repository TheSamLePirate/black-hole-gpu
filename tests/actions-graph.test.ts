import { describe, expect, test } from "bun:test";
import { remappables } from "../src/input/bindings";
import { verifyActionsGraph } from "../src/actions/graph/verify";

describe("Actions & Controls Graph (Pilier 4 — ACT-1..ACT-5)", () => {
  test("negative witness: real Actions & Controls graph passes ALL 5 invariants with 0 violations", () => {
    const r = verifyActionsGraph();
    expect(r.totalRemappables).toBeGreaterThanOrEqual(130);
    expect(r.totalBindings).toBeGreaterThanOrEqual(110);
    expect(r.violations).toEqual([]);
    for (const s of Object.values(r.summary)) expect(s.pass).toBe(true);
  });

  test("positive witness (règle 3): detects key conflict, missing label, and flight-action mode leak", () => {
    const base = remappables();
    const mutated = [
      ...base,
      {
        id: "flight:bogusConflict::KeyW",
        label: { fr: "", en: "Bogus" },
        group: "fly" as const,
        now: { code: "KeyW" },
        def: { code: "KeyW" },
        ctx: ["fly" as const, "free" as const],
      },
    ];
    const r = verifyActionsGraph({ actions: mutated, skipGrounding: true });
    expect(r.summary["ACT-1:UNIQUE-IDS-AND-BILINGUAL-LABELS"].pass).toBe(false);
    expect(r.summary["ACT-2:ZERO-KEY-CONFLICTS"].pass).toBe(false);
    expect(r.summary["ACT-5:MODE-COHERENCE"].pass).toBe(false);
  });
});

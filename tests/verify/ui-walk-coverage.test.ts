import { describe, expect, test } from "bun:test";
import { CURRENT_UI_GRAPH } from "../../src/ui/graph/current";
import { UI_WALK_HOLES } from "./coverage-baseline";

// The interface's transitions in the product graph's count (docs/PLAN-VERIFICATION-REELLE.md V11 — « les transitions de l'UI
// dans le même compte »): the last run of the e2e ui-walk (tests/e2e/ui-walk.e2e.test.ts — each transition of the UI graph,
// src/ui/graph/current.ts, fired by its real trigger in the real page: the button clicked, the key pressed, the wheel's entry),
// committed in docs/progress/verification/ui-walk.json. A transition walked: its « from » reached, its trigger fired, its « to »
// shown. The others are holes, each with its reason, held to a dated baseline (tests/verify/coverage-baseline.ts UI_WALK_HOLES):
// a hole may be walked one day, no walked transition may become a hole, and every transition of the graph is in the walk.
// Refresh: E2E_HEADED=0 bun run e2e ui-walk (it copies its report here).

interface Walk {
  id: string;
  shown: boolean;
  reached: boolean;
  why?: string;
}
const report = (await Bun.file(`${import.meta.dir}/../../docs/progress/verification/ui-walk.json`).json()) as {
  walks: Walk[];
  errors: unknown[];
};

/** The walk against the graph and the baseline: what is wrong. */
export function walkIssues(walks: readonly Walk[], ids: readonly string[], baseline: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const by = new Map(walks.map((w) => [w.id, w]));
  for (const id of ids) {
    const w = by.get(id);
    if (!w) out.push(`${id}: in the graph, not in the walk (run ui-walk again)`);
    else if (!w.shown && !baseline.has(id)) out.push(`${id}: not walked — ${w.why ?? "?"} (not a known hole)`);
  }
  for (const w of walks) if (!ids.includes(w.id)) out.push(`${w.id}: in the walk, not in the graph any more`);
  return out;
}

describe("V11 — the interface's transitions walked by their real triggers, counted with the machines' edges", () => {
  const ids = CURRENT_UI_GRAPH.transitions.map((t) => t.id);

  test("every transition of the UI graph walked, or a known hole with its reason", () => {
    const walked = report.walks.filter((w) => w.shown).length;
    const holes = report.walks.filter((w) => !w.shown);
    console.log(
      `  UI transitions: ${walked}/${ids.length} walked by their trigger; ${holes.length} hole(s)` +
        holes.map((w) => `\n    ${w.id}: ${w.why}`).join(""),
    );
    expect(report.errors).toEqual([]);
    expect(walkIssues(report.walks, ids, UI_WALK_HOLES)).toEqual([]);
    // (the ratchet's other way: a known hole now walked leaves the baseline — said, so it is taken out)
    const healed = [...UI_WALK_HOLES].filter((id) => report.walks.find((w) => w.id === id)?.shown);
    expect(healed).toEqual([]);
  });

  test("witnesses: a walked transition lost, a transition missing from the walk, are caught; the walk as is, not", () => {
    const walked = report.walks.find((w) => w.shown)!;
    const lost = report.walks.map((w) => (w.id === walked.id ? { ...w, shown: false, why: "injected" } : w));
    expect(walkIssues(lost, ids, UI_WALK_HOLES).some((x) => x.startsWith(`${walked.id}: not walked`))).toBe(true);
    const missing = report.walks.filter((w) => w.id !== walked.id);
    expect(walkIssues(missing, ids, UI_WALK_HOLES).some((x) => x.startsWith(`${walked.id}: in the graph, not in the walk`))).toBe(true);
    expect(walkIssues(report.walks, ids, UI_WALK_HOLES)).toEqual([]);
  });
});

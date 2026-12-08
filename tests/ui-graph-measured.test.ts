import { describe, expect, test } from "bun:test";
import type { UiSurface } from "../src/ui/graph/schema";
import { CURRENT_UI_GRAPH } from "../src/ui/graph/current";

// The interface's graph (src/ui/graph/current.ts, written by hand) held to what the real page measured
// (docs/PLAN-VERIFICATION-REELLE.md V5d): the last run of the e2e ui-explore on kerr-mini, committed in
// docs/progress/verification/ui-explore.json. Until V5c the graph was checked only against itself (INV-1..15) and by the census
// against the DOM; here each surface the registry __bh.ui opens must have, in the graph, the z the browser computed and the
// Escape it showed — a graph that says what the page does not do fails. Refresh: run ui-explore, copy its report.json here.

interface Probe {
  id: string;
  opened: boolean;
  z: number | null;
  closedByEscape: boolean;
}
const report = (await Bun.file(`${import.meta.dir}/../docs/progress/verification/ui-explore.json`).json()) as { probes: Probe[] };

/** What the graph says that the page did not do, surface by surface. */
export function measuredMismatches(surfaces: readonly UiSurface[], probes: readonly Probe[]): string[] {
  const byId = new Map(surfaces.map((s) => [s.id, s]));
  const out: string[] = [];
  for (const p of probes) {
    const s = byId.get(p.id);
    if (!s) {
      out.push(`${p.id}: in the registry __bh.ui, not in the graph`);
      continue;
    }
    if (p.z !== null && s.zIndex !== null) {
      const ok = s.windowing.bringToFront ? p.z >= s.zIndex && p.z <= s.zIndex + 99 : p.z === s.zIndex;
      if (!ok) out.push(`${p.id}: graph z ${s.zIndex}${s.windowing.bringToFront ? " (brought forward)" : ""}, measured ${p.z}`);
    }
    if (p.opened && (s.escape === "stack") !== p.closedByEscape)
      out.push(`${p.id}: graph escape "${s.escape}", measured ${p.closedByEscape ? "closed by Escape" : "not closed by Escape"}`);
  }
  // (the other way: what the graph says __bh.ui opens, the registry has)
  const ids = new Set(probes.map((p) => p.id));
  for (const s of surfaces)
    if (s.automation?.bh === "__bh.ui" && !ids.has(s.id)) out.push(`${s.id}: graph says __bh.ui, not in the registry`);
  return out;
}

describe("the interface's graph against the real page's measures (ui-explore)", () => {
  test("every surface of __bh.ui: the graph's z and Escape are the measured ones", () => {
    expect(report.probes.length).toBeGreaterThanOrEqual(40);
    expect(measuredMismatches(CURRENT_UI_GRAPH.surfaces, report.probes)).toEqual([]);
  });

  test("witnesses: a z, an Escape, a surface changed in the graph are caught; the graph as is, not", () => {
    const S = CURRENT_UI_GRAPH.surfaces;
    const atlas = S.find((s) => s.id === "atlas")!;
    const z = S.map((s) => (s.id === "atlas" ? { ...s, zIndex: (atlas.zIndex ?? 0) + 7 } : s));
    expect(measuredMismatches(z, report.probes).some((x) => x.startsWith("atlas: graph z"))).toBe(true);
    const esc = S.map((s) => (s.id === "atlas" ? { ...s, escape: "none" as UiSurface["escape"] } : s));
    expect(measuredMismatches(esc, report.probes).some((x) => x.startsWith("atlas: graph escape"))).toBe(true);
    expect(
      measuredMismatches(
        S.filter((s) => s.id !== "atlas"),
        report.probes,
      ),
    ).toContain("atlas: in the registry __bh.ui, not in the graph");
  });
});

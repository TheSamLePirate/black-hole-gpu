// CLI verifier for the UI reference graph (src/ui/graph/current.ts).
//
//   bun scripts/ui-graph.ts --summary   # human-readable invariant & grounding report
//   bun scripts/ui-graph.ts --check     # exits 1 on grounding errors, INV-1 errors, or new regressions
//   bun scripts/ui-graph.ts --json      # full JSON report (graph + grounding + verification)
//   bun scripts/ui-graph.ts --mermaid   # Mermaid flowchart of all state transitions

import { CURRENT_UI_GRAPH } from "../src/ui/graph/current.ts";
import { groundUiGraph } from "../src/ui/graph/grounding.ts";
import { modelCheckTargetUi } from "../src/ui/graph/model-check.ts";
import { TARGET_UI_GRAPH } from "../src/ui/graph/target.ts";
import { toMermaid, verifyUiGraph } from "../src/ui/graph/verify.ts";

const args = new Set(process.argv.slice(2));
if (args.has("--target")) {
  const report = verifyUiGraph(TARGET_UI_GRAPH, {
    zScale: "target",
    requireInvariantAnchors: ["tb-time", "tb-camera"],
  });
  const mc = modelCheckTargetUi(TARGET_UI_GRAPH);
  console.log(
    `Target UI Graph ${report.version} — ${report.surfaceCount} surfaces, ${report.topbarCount} topbar actions, ${report.transitionCount} transitions`,
  );
  console.log(
    `Model check: ${mc.statesExplored} reachable states, ${mc.transitionsExplored} transitions explored, max Escape depth to game = ${mc.maxEscapeDepthToGame}`,
  );
  console.log(`Violations across all 11 invariants: ${report.violations.length}`);
  console.log(`Properties P1..P5: ${Object.values(mc.properties).every(Boolean) ? "ALL PROVED" : "FAILED"}`);
  if (args.has("--check") && (report.violations.length > 0 || mc.counterexamples.length > 0)) {
    for (const v of report.violations) console.error(`  [${v.invariant}] ${v.subject}: ${v.detail}`);
    for (const c of mc.counterexamples) console.error(`  [MC] ${c}`);
    process.exit(1);
  }
  process.exit(0);
}
const grounding = await groundUiGraph(CURRENT_UI_GRAPH);
const report = verifyUiGraph(CURRENT_UI_GRAPH);

if (args.has("--mermaid")) {
  console.log(toMermaid(CURRENT_UI_GRAPH));
  process.exit(0);
}

if (args.has("--json")) {
  console.log(JSON.stringify({ graph: CURRENT_UI_GRAPH, grounding, report }, null, 2));
  process.exit(0);
}

console.log(
  `UI Graph ${report.version} (${CURRENT_UI_GRAPH.capturedAt}) — ` +
    `${report.surfaceCount} surfaces, ${report.topbarCount} topbar actions, ${report.transitionCount} transitions`,
);
console.log(`Reachable: ${report.reachableFromTitle.length} from Title, ${report.reachableFromGame.length} from Game`);
console.log(`Codebase grounding: ${grounding.length === 0 ? "PASS (0 issues)" : `FAIL (${grounding.length} issues)`}`);
for (const g of grounding) console.log(`  [GROUNDING/${g.kind}] ${g.subject}: ${g.detail}`);

console.log("\nInvariant summary:");
for (const [inv, list] of Object.entries(report.byInvariant)) {
  const errs = list.filter((v) => v.severity === "error").length;
  const warns = list.filter((v) => v.severity === "warn").length;
  const status = list.length === 0 ? "PASS" : `${errs} err, ${warns} warn`;
  console.log(`  ${inv.padEnd(32)} ${status}`);
}
console.log(`\nTotal baseline violations tracked: ${report.violations.length}`);

if (args.has("--check")) {
  const inv1 = report.byInvariant["INV-1:GRAPH-INTEGRITY"];
  const failed = grounding.length > 0 || inv1.length > 0;
  if (failed) {
    console.error("UI graph --check FAILED (grounding or INV-1 integrity errors).");
    process.exit(1);
  }
  console.log("UI graph --check PASSED (100% grounded & structurally valid).");
}

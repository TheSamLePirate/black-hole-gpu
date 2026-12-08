#!/usr/bin/env bun
// CLI for Unified Simulation Systems Graph verification & model checking (Step S0).
// Usage:
//   bun scripts/sim-graph.ts --check

import { CURRENT_SIM_GRAPH } from "../src/sim/graph/current";
import { groundSimGraph } from "../src/sim/graph/grounding";
import { runSimModelCheck } from "../src/sim/graph/model-check";
import { ALL_SIM_INVARIANTS, SIM_JUDGED, verifySimGraph } from "../src/sim/graph/verify";

const issues = await groundSimGraph(CURRENT_SIM_GRAPH);
const report = verifySimGraph(CURRENT_SIM_GRAPH);
const mc = runSimModelCheck();

console.log(`Sim Graph ${report.version} (${CURRENT_SIM_GRAPH.capturedAt}) — ${report.machineCount} coupled state machines`);
console.log(`Codebase grounding: ${issues.length === 0 ? "PASS (0 issues)" : `FAIL (${issues.length} issues)`}`);
for (const i of issues) console.log(`  [${i.kind}] ${i.subject}: ${i.detail}`);

console.log("\nInvariant summary (SYS-1..SYS-12):");
for (const inv of ALL_SIM_INVARIANTS) {
  const vs = report.byInvariant[inv];
  const errs = vs.filter((v) => v.severity === "error").length;
  const warns = vs.filter((v) => v.severity === "warn").length;
  const how = SIM_JUDGED[inv];
  if (!how) console.log(`  ${inv.padEnd(36)} — no rule (nothing checked)`);
  else console.log(`  ${inv.padEnd(36)} ${vs.length === 0 ? "PASS" : `${errs} err, ${warns} warn`} [${how}]`);
}
console.log(`\nTotal open violations tracked: ${report.violations.length}`);
console.log(
  `Hand-written model (S-P3, S-P5 — a model, not the code): ${mc.statesExplored} states, ${mc.transitionsExplored} transitions, counterexamples: ${mc.counterexamples.length}`,
);

if (issues.length > 0 || report.byInvariant["SYS-1:GRAPH-INTEGRITY"].length > 0 || mc.counterexamples.length > 0) {
  process.exit(1);
}

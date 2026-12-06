#!/usr/bin/env bun
/**
 * Actions & Controls Graph Verifier CLI (Pilier 4 — docs/VERIFICATION-FORMELLE.md).
 *
 * Usage:
 *   bun scripts/actions-graph.ts --check   # Verify ACT-1..ACT-5 (exit 1 on any violation)
 *   bun scripts/actions-graph.ts --json    # Output structured JSON report (for Dashboard)
 */
import { verifyActionsGraph } from "../src/actions/graph/verify";

const AS_JSON = process.argv.includes("--json");
const CHECK = process.argv.includes("--check");

const report = verifyActionsGraph();

if (AS_JSON) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(CHECK && report.violations.length > 0 ? 1 : 0);
}

console.log(`Actions & Controls Graph — ${report.totalRemappables} remappable actions, ${report.totalBindings} keymap bindings`);
console.log(
  `By group: ${Object.entries(report.byGroup)
    .map(([g, n]) => `${g}=${n}`)
    .join(", ")}`,
);
console.log("\nInvariant summary (ACT-1..ACT-5):");
for (const [inv, s] of Object.entries(report.summary)) {
  console.log(`  ${inv.padEnd(40)} ${s.pass ? "PASS" : `FAIL (${s.errors} err)`}`);
}
console.log(`\nTotal open violations tracked: ${report.violations.length}`);
if (report.violations.length > 0) {
  for (const v of report.violations) console.log(`  [${v.invariant}] ${v.message}`);
}
if (CHECK) {
  process.exit(report.violations.length === 0 ? 0 : 1);
}

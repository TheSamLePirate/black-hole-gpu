#!/usr/bin/env bun
/**
 * Settings Graph Verifier CLI (Pilier 3 — docs/VERIFICATION-FORMELLE.md).
 *
 * Usage:
 *   bun scripts/settings-graph.ts --check   # Verify SET-1..SET-6 (exit 1 on any violation)
 *   bun scripts/settings-graph.ts --json    # Output structured JSON report (for Dashboard)
 */
import { verifySettingsGraph } from "../src/settings/graph/verify";

const AS_JSON = process.argv.includes("--json");
const CHECK = process.argv.includes("--check");

const report = verifySettingsGraph();

if (AS_JSON) {
  console.log(
    JSON.stringify(
      {
        totalKeys: report.totalKeys,
        counts: report.counts,
        byKind: report.byKind,
        summary: report.summary,
        violations: report.violations,
      },
      null,
      2,
    ),
  );
  process.exit(CHECK && report.violations.length > 0 ? 1 : 0);
}

console.log(
  `Settings Graph — ${report.totalKeys} keys (Settings: ${report.counts["player-settings"]}, Lab: ${report.counts.lab}, Dedicated UI: ${report.counts["dedicated-ui"]}, Internal: ${report.counts["internal-state"]})`,
);
console.log(`By kind: scene=${report.byKind.scene}, pref=${report.byKind.pref}, carried=${report.byKind.carried}`);
console.log("\nInvariant summary (SET-1..SET-6):");
for (const [inv, s] of Object.entries(report.summary)) {
  console.log(`  ${inv.padEnd(36)} ${s.pass ? "PASS" : `FAIL (${s.errors} err)`}`);
}
console.log(`\nTotal open violations tracked: ${report.violations.length}`);
if (report.violations.length > 0) {
  for (const v of report.violations) console.log(`  [${v.invariant}] ${v.message}`);
}
if (CHECK) {
  process.exit(report.violations.length === 0 ? 0 : 1);
}

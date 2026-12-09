#!/usr/bin/env bun
// CLI for Unified Simulation Systems Graph verification & model checking (Step S0).
// Usage:
//   bun scripts/sim-graph.ts --check

import { readFileSync } from "node:fs";
import { CURRENT_SIM_GRAPH } from "../src/sim/graph/current";
import { groundSimGraph } from "../src/sim/graph/grounding";
import { ALL_SIM_INVARIANTS, SIM_JUDGED, verifySimGraph } from "../src/sim/graph/verify";
import { proofRefIssues } from "../src/verify/proof-ref";

const issues = await groundSimGraph(CURRENT_SIM_GRAPH);
const report = verifySimGraph(CURRENT_SIM_GRAPH);
// (the hand-written model of S-P3/S-P5 retired at V10 lot 12, 9 Dec 2026: each now proved where the code runs)
const read = (rel: string) => {
  try {
    return readFileSync(`${import.meta.dir}/../${rel}`, "utf8");
  } catch {
    return null;
  }
};
const PROPS = [
  { id: "S-P3", what: "an ISS camera never on the ship's view", ref: { test: "tests/e2e/ui-explore.e2e.test.ts", invariant: "ISS-SHIP" } },
  { id: "S-P5", what: "in a room no menu holds the flight", ref: { test: "tests/verify/session-explore.test.ts", invariant: "SES-1" } },
];
const propIssues = PROPS.flatMap((p) => proofRefIssues(p.ref, read).map((i) => `${p.id}: ${i}`));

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
for (const p of PROPS) console.log(`${p.id} ${p.what}: ${p.ref.test} « ${p.ref.invariant} »`);
for (const i of propIssues) console.log(`  ✗ ${i}`);

if (issues.length > 0 || report.byInvariant["SYS-1:GRAPH-INTEGRITY"].length > 0 || propIssues.length > 0) {
  process.exit(1);
}

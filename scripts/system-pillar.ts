#!/usr/bin/env bun
/**
 * Unified CLI for Formal Proof Pillars 10–14 (`maneuvers-graph`, `eva-foot-graph`,
 * `maps-wheels-graph`, `f35-avionics-graph`, `a320-avionics-graph`).
 *
 *   bun scripts/system-pillar.ts --pillar maneuvers-graph --check
 */
import { type SystemPillarId, verifySystemPillar } from "../src/systems/graph/verify";

const argv = process.argv.slice(2);
const idx = argv.indexOf("--pillar");
const pillar = (idx >= 0 ? argv[idx + 1] : "maneuvers-graph") as SystemPillarId;
const report = verifySystemPillar(pillar);

if (argv.includes("--mermaid")) {
  console.log(report.mermaid);
  process.exit(0);
}
if (argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log(`${report.title} — BFS: ${report.bfsStates} states, ${report.bfsTransitions} transitions`);
for (const [inv, st] of Object.entries(report.summary)) {
  console.log(`  ${st.pass ? "✓" : "✗"} ${inv.padEnd(36)} ${st.pass ? "PASS" : `${st.errors} err`}`);
}
if (argv.includes("--check") && report.violations.length > 0) {
  for (const v of report.violations) console.error(`  [${v.invariant}] ${v.message}`);
  process.exit(1);
}

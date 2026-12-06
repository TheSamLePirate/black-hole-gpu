#!/usr/bin/env bun
/**
 * Pillar 7 — Activities Graph Verifier CLI (Missions, Lessons, Challenges, Aerobatics, Exceptional Flights).
 */
import { verifyActivitiesGraph } from "../src/activities/graph/verify";

const AS_JSON = process.argv.includes("--json");
const CHECK = process.argv.includes("--check");
const r = verifyActivitiesGraph();

if (AS_JSON) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(CHECK && r.violations.length > 0 ? 1 : 0);
}

console.log(
  `Activities Graph — ${r.machines} coupled machines, BFS: ${r.modelCheck.states} states / ${r.modelCheck.transitions} transitions / ${r.modelCheck.counterexamples.length} counterexamples`,
);
console.log("\nInvariant summary (ACTV-1..ACTV-5):");
for (const [inv, s] of Object.entries(r.summary)) {
  console.log(`  ${inv.padEnd(44)} ${s.pass ? "PASS" : `FAIL (${s.errors} err)`}`);
}
console.log(`\nTotal open violations tracked: ${r.violations.length}`);
for (const v of r.violations) console.log(`  [${v.invariant}] ${v.message}`);
if (CHECK) process.exit(r.violations.length === 0 ? 0 : 1);

#!/usr/bin/env bun
/**
 * Pillar 6 — War, Formation, Interception, Hijack & AAR Graph Verifier CLI.
 */
import { verifyWarGraph } from "../src/war/graph/verify";

const AS_JSON = process.argv.includes("--json");
const CHECK = process.argv.includes("--check");
const r = verifyWarGraph();

if (AS_JSON) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(CHECK && r.violations.length > 0 ? 1 : 0);
}

console.log(`War & Tactical Flight Graph — ${r.machines} declared machines (WAR-2/3/4/5/7: textual guards)`);
console.log("Proved on the real controller (WAR-6 checks the references; the explorers run in check:explore):");
for (const p of r.proofs) console.log(`  ${p.issues.length ? "✗" : "✓"} ${p.claim} → ${p.ref.invariant} (${p.ref.test})`);
console.log("\nInvariant summary (WAR-1..WAR-7):");
for (const [inv, s] of Object.entries(r.summary)) {
  console.log(`  ${inv.padEnd(44)} ${s.pass ? "PASS" : `FAIL (${s.errors} err)`}`);
}
console.log(`\nTotal open violations tracked: ${r.violations.length}`);
for (const v of r.violations) console.log(`  [${v.invariant}] ${v.message}`);
if (CHECK) process.exit(r.violations.length === 0 ? 0 : 1);

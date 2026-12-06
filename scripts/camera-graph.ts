#!/usr/bin/env bun
/**
 * Camera System Formal Graph CLI (Pilier 9 — CAM-1..CAM-8).
 *
 *   bun scripts/camera-graph.ts --check
 *   bun scripts/camera-graph.ts --summary
 *   bun scripts/camera-graph.ts --mermaid
 *   bun scripts/camera-graph.ts --json
 */
import { cameraGraphToMermaid, verifyCameraGraph } from "../src/camera/graph/verify";

const args = new Set(process.argv.slice(2));
const report = verifyCameraGraph();

if (args.has("--mermaid")) {
  console.log(cameraGraphToMermaid());
  process.exit(0);
}
if (args.has("--json")) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log(
  `Camera Graph (Pilier 9) — ${report.driversCount} pose drivers, ${report.mountsCount} mounts, ` +
    `${report.directorShotsCount} director shots, ${report.airportModesCount} airport modes`,
);
console.log(`BFS state space: ${report.bfsStates} reachable states, ${report.bfsTransitions} transitions`);
for (const [inv, st] of Object.entries(report.summary)) {
  console.log(`  ${st.pass ? "✓" : "✗"} ${inv.padEnd(34)} ${st.pass ? "PASS" : `${st.errors} err, ${st.warns} warn`}`);
}

if (args.has("--check") && report.violations.some((v) => v.severity === "error")) {
  for (const v of report.violations) console.error(`  [${v.invariant}] ${v.subject}: ${v.message}`);
  process.exit(1);
}

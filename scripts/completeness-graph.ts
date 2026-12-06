#!/usr/bin/env bun
/**
 * Pilier 0 — Meta-Preuve de Complétude AST (`completeness-graph`).
 * Usage: bun scripts/completeness-graph.ts [--check] [--json]
 */
import { verifyCompletenessGraph } from "../src/systems/graph/completeness";

const check = process.argv.includes("--check");
const asJson = process.argv.includes("--json");
const rep = verifyCompletenessGraph();

if (asJson) {
  console.log(JSON.stringify(rep, null, 2));
} else {
  const s = rep.stats;
  console.log(
    `${rep.title}\n  ${s.controllerFiles} contrôleurs · ${s.systemFiles} fichiers systèmes · ${s.controllerStateProps} états CameraController · ${s.inputListeners} listeners (${s.inputListenerFiles} fichiers) · ${s.settingsKeys} réglages`,
  );
  for (const [inv, info] of Object.entries(rep.summary)) {
    console.log(`  ${info.pass ? "✓" : "✗"} ${inv} (${info.errors} errors)`);
  }
  for (const v of rep.violations) {
    console.error(`  - [${v.invariant}] ${v.id}: ${v.message}`);
  }
}

if (check && rep.violations.length > 0) process.exit(1);

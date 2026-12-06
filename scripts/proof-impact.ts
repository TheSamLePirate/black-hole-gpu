#!/usr/bin/env bun
/**
 * Diff-Based Proof & Test Impact Selector (P5 — docs/VERIFICATION-FORMELLE.md).
 *
 * Reads changed files (from `git diff --name-only HEAD` or CLI args) and prints
 * the exact fast proof verifiers, unit tests, and E2E gates required to prove
 * the change without wasting time or missing a critical check.
 *
 * Usage:
 *   bun scripts/proof-impact.ts                 # Inspect working tree vs HEAD
 *   bun scripts/proof-impact.ts --base main     # Inspect diff vs branch/ref
 *   bun scripts/proof-impact.ts src/main.ts ... # Inspect explicit file list
 *   bun scripts/proof-impact.ts --json          # Structured JSON output
 */

export interface ImpactPlan {
  files: string[];
  proofs: string[];
  unitTests: string[];
  e2eGates: string[];
  wgsl: boolean;
  pipelineInventory: boolean;
}

const RULES: {
  match: RegExp;
  proofs?: string[];
  unitTests?: string[];
  e2eGates?: string[];
  wgsl?: boolean;
  pipelineInventory?: boolean;
}[] = [
  {
    match: /^src\/ui\//,
    proofs: ["ui-graph", "ui-target"],
    unitTests: ["tests/ui-graph.test.ts", "tests/ui-graph-target.test.ts", "tests/pause-menu.test.ts"],
    e2eGates: ["ui-graph-census"],
  },
  {
    match: /^src\/(settings\.ts|settings\/|ui\/schema\.ts|ui\/settings\/)/,
    proofs: ["settings-graph"],
    unitTests: ["tests/settings-graph.test.ts", "tests/settings-menu.test.ts"],
  },
  {
    match: /^src\/input\//,
    proofs: ["actions-graph"],
    unitTests: ["tests/actions-graph.test.ts"],
  },
  {
    match: /^src\/(controller\/|game\/|pilot\.ts|ship\.ts|camera\/|character\/|audio\/|obc\/|sim\/)/,
    proofs: ["sim-graph"],
    unitTests: ["tests/sim-graph.test.ts"],
    e2eGates: ["ui-graph-census"],
  },
  {
    match: /^src\/ai\//,
    proofs: ["sim-graph", "actions-graph"],
    unitTests: ["tests/tars-tools.test.ts", "tests/sim-graph.test.ts", "tests/actions-graph.test.ts"],
  },
  {
    match: /^src\/main\.ts$/,
    proofs: ["ui-graph", "sim-graph", "actions-graph"],
    unitTests: ["tests/ui-graph.test.ts", "tests/sim-graph.test.ts", "tests/actions-graph.test.ts"],
    e2eGates: ["ui-graph-census"],
  },
  {
    match: /\.wgsl$|^src\/(renderer|shaders|system\/terrain|system\/scenery|system\/earth)/,
    wgsl: true,
    pipelineInventory: true,
  },
];

export function computeImpact(files: string[]): ImpactPlan {
  const proofs = new Set<string>();
  const unitTests = new Set<string>();
  const e2eGates = new Set<string>();
  let wgsl = false;
  let pipelineInventory = false;

  for (const f of files) {
    for (const r of RULES) {
      if (!r.match.test(f)) continue;
      for (const p of r.proofs ?? []) proofs.add(p);
      for (const u of r.unitTests ?? []) unitTests.add(u);
      for (const e of r.e2eGates ?? []) e2eGates.add(e);
      if (r.wgsl) wgsl = true;
      if (r.pipelineInventory) pipelineInventory = true;
    }
  }

  return {
    files,
    proofs: [...proofs],
    unitTests: [...unitTests],
    e2eGates: [...e2eGates],
    wgsl,
    pipelineInventory,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const asJson = args.includes("--json");
  const baseIdx = args.indexOf("--base");
  const base = baseIdx >= 0 ? args[baseIdx + 1] : null;
  const explicit = args.filter((a, i) => a !== "--json" && a !== "--base" && i !== baseIdx + 1);

  let files = explicit;
  if (files.length === 0) {
    const cmd = base ? ["git", "diff", "--name-only", `${base}...HEAD`] : ["git", "diff", "--name-only", "HEAD"];
    const out = Bun.spawnSync(cmd).stdout.toString().trim();
    files = out ? out.split("\n").filter(Boolean) : [];
  }

  const plan = computeImpact(files);
  if (asJson) {
    console.log(JSON.stringify(plan, null, 2));
    process.exit(0);
  }

  console.log(`Proof Impact Analysis (${plan.files.length} changed file${plan.files.length === 1 ? "" : "s"}):`);
  if (plan.proofs.length) console.log(`  Proofs : bun run check:proofs  (${plan.proofs.join(", ")})`);
  if (plan.unitTests.length) console.log(`  Unit   : bun test ${plan.unitTests.join(" ")}`);
  if (plan.wgsl) console.log("  WGSL   : bun scripts/check-wgsl.ts");
  if (plan.pipelineInventory) console.log("  Pipe   : bun scripts/pipeline-inventory.ts --check");
  if (plan.e2eGates.length) console.log(`  E2E    : bun run e2e ${plan.e2eGates.join(" ")}`);
  if (!plan.proofs.length && !plan.unitTests.length && !plan.wgsl && !plan.e2eGates.length) {
    console.log("  (no formal proof / shader / E2E gate impacted — standard biome + tsc check suffices)");
  }
}

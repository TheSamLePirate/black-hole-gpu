#!/usr/bin/env bun
// The loadings' graph checked against the code (docs/lore/PLAN-VERIFICATION-CHARGEMENTS.md, VC3): grounding (files, anchors),
// LOAD-0…LOAD-7 against the sites the syntax tree finds (scripts/load-inventory.ts), the ratchet (LOAD_BASELINE).
//
//   bun scripts/load-graph.ts            the report
//   bun scripts/load-graph.ts --check    the same, exit 1 on a grounding issue, an error, a gap outside the baseline or a
//                                        baseline entry no longer violated
//   bun scripts/load-graph.ts --baseline the ratchet's ids as they stand today (to paste in src/load/graph/current.ts)
//
// Not wired into `bun run check` nor the pre-push yet (Sam, 15 Dec 2026: « when it has proved itself »).
import { CURRENT_LOAD_GRAPH, LOAD_BASELINE } from "../src/load/graph/current";
import { groundLoadGraph } from "../src/load/graph/grounding";
import { ALL_LOAD_INVARIANTS, diffLoadBaseline, LOAD_JUDGED, verifyLoadGraph } from "../src/load/graph/verify";
import { SETTING_KIND } from "../src/settings";
import { featureSettings, inventory, keyBit } from "./load-inventory";

const ROOT = new URL("..", import.meta.url).pathname;
const args = new Set(process.argv.slice(2));
const texts = new Map<string, string | null>();
const read = (rel: string) => {
  if (!texts.has(rel)) {
    try {
      texts.set(rel, require("node:fs").readFileSync(ROOT + rel, "utf8") as string);
    } catch {
      texts.set(rel, null);
    }
  }
  return texts.get(rel)!;
};

const { sites } = await inventory();
const issues = groundLoadGraph(CURRENT_LOAD_GRAPH, read);
const report = verifyLoadGraph(CURRENT_LOAD_GRAPH, {
  sites,
  settingNames: Object.keys(SETTING_KIND),
  featureSettings: featureSettings(read("src/renderer.ts") ?? ""),
  keyBit,
});
const diff = diffLoadBaseline(report, LOAD_BASELINE);

if (args.has("--baseline")) {
  console.log(
    JSON.stringify(
      report.violations.filter((v) => v.severity === "ratchet").map((v) => v.id),
      null,
      2,
    ),
  );
  process.exit(0);
}

const c = report.counts;
console.log(
  `Loadings' graph ${report.version} — ${c.transitions} transitions, ${c.works} works, ${c.anticipations} anticipations; ${c.sites} sites in the code`,
);
console.log(`Grounding: ${issues.length ? `FAIL (${issues.length})` : "PASS"}`);
for (const i of issues) console.log(`  [${i.kind}] ${i.subject}: ${i.detail}`);
console.log("");
for (const inv of ALL_LOAD_INVARIANTS) {
  const vs = report.byInvariant[inv];
  const errs = vs.filter((v) => v.severity === "error").length;
  const gaps = vs.length - errs;
  console.log(
    `  ${inv.padEnd(40)} ${errs ? `${errs} error(s)` : "no error"}${gaps ? `, ${gaps} held by the ratchet` : ""} — ${LOAD_JUDGED[inv]}`,
  );
}
for (const v of diff.errors) console.log(`  ✗ ${v.id}: ${v.detail}`);
for (const v of diff.newViolations) console.log(`  ✗ new, not in the baseline — ${v.id}: ${v.detail}`);
for (const id of diff.resolvedBaselineIds) console.log(`  ✓ no longer violated, take it out of LOAD_BASELINE — ${id}`);

if (args.has("--check") && (issues.length || diff.errors.length || diff.newViolations.length || diff.resolvedBaselineIds.length))
  process.exit(1);

// PLAN-REGLAGES-MACHINES RM13 — the machine kit: what a new machine needs to get its profile, in one command run ON it
// (here, or `bun scripts/remote.ts [--host louis-pc] run -- bun scripts/machine-kit.ts --label louis-pc`):
//   1. the cost bench (tests/e2e/probes/env-cost.e2e.test.ts) on a few environments — no IGN by default: orbit, relief, Gargantua —,
//      its sheet with the machine as the game saw it (fingerprint, class) in docs/progress/reglages-machines/kit/<label>-<date>.json;
//   2. the class the game recognised it as, or a proposed one (quality/profiles.ts proposeClass) to write into MACHINE_CLASSES by hand
//      with the floor and aim Sam sets for it;
//   3. the profile the optimiser gives in each environment measured, under that class.
// Then: the class added, the sheet copied into couts-env/, `bun scripts/profiles.ts --write`, and D's big e2e (profile-floor) on it.
//
//   bun scripts/machine-kit.ts [--label <name>] [--envs orbit,relief,gargantua] [--sheet <file>]   (--sheet: step 1 skipped)
//
// --sheet also reads a volunteer's machine sheet (EW4, D31: `kerr-machine-sheet-….json`, exported from the game by the player —
// Labo ⋯ › Machine sheet): its class recognised or proposed, its 15 s measure against the floor, its compiles; no profile (no costs).
//
// --sheet also reads a Kerr Bench report (kerr-bench/3, 17 Dec 2026: `kerr-bench-….json`, the player's #bench page): through its schema
// (src/bench/report.ts readReport), each environment's verdict against the floor; its complete run's costs are a cost sheet — the
// profiles are optimised from them as from the e2e's, and `--write-sheet` writes it into couts-env/ (then `bun scripts/profiles.ts
// --write` takes it, once its class is in MACHINE_CLASSES).

import { resolve } from "node:path";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { costSheetOf, readReport, SCHEMA as BENCH_SCHEMA } from "../src/bench/report";
import type { EnvId } from "../src/quality/environment";
import { ENV_PLACES } from "../src/quality/env-places";
import { cleanSheet, judgeSheet, SHEET_FORMAT } from "../src/quality/machine-sheet";
import { type EnvCosts, MACHINE_CLASSES, type MachineFingerprint, optimise, proposeClass, recogniseMachine } from "../src/quality/profiles";

// (a path, not a URL's pathname: on Windows that is "/C:/…" — the machine kit failed there, 22 Dec 2026)
const ROOT = `${resolve(import.meta.dir, "..")}/`;
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const label = arg("--label") ?? hostname().replace(/\.local$/, "");
const envs = arg("--envs") ?? "orbit,relief,gargantua";
const OUT = `${ROOT}docs/progress/reglages-machines/kit`;
/** the views' environments as the plan names them (src/quality/env-places.ts) */
const ENV_OF: Record<string, EnvId> = Object.fromEntries(ENV_PLACES.map((p) => [p.id, p.env]));

let sheetFile = arg("--sheet");
if (!sheetFile) {
  mkdirSync(OUT, { recursive: true });
  console.log(`machine kit: the cost bench on ${envs} (${label})…`);
  const p = Bun.spawn([process.execPath, "test", "tests/e2e/probes/env-cost.e2e.test.ts", "--timeout", "3600000"], {
    cwd: ROOT,
    env: { ...process.env, E2E: "1", ENVS: envs, COST_MACHINE: label, COST_OUT: OUT },
    stdout: "inherit",
    stderr: "inherit",
  });
  await p.exited;
  const day = new Date().toISOString().slice(0, 10);
  sheetFile = readdirSync(OUT).includes(`${label}-${day}.json`) ? `${OUT}/${label}-${day}.json` : undefined;
  if (!sheetFile) {
    console.error(`machine kit: no sheet written in ${OUT} (the bench failed — its output above)`);
    process.exit(1);
  }
}
// (EW4, D31 — a volunteer's machine sheet, made in the game — Labo ⋯ › Machine sheet, __bh.machine.measureSheet, TARS's machine_sheet
// —: read through the game's own schema (quality/machine-sheet.ts cleanSheet: what it does not name is dropped and said), its class
// recognised or proposed, its measure against that class's floor. No cost sheet in it: no profile to optimise — the cost bench on the
// machine itself (step 1) gives one)
let raw = await Bun.file(sheetFile).json();
// (a Kerr Bench report, kerr-bench/3: its verdicts said, its costs made a cost sheet)
if ((raw as { schema?: string })?.schema === BENCH_SCHEMA || /^kerr-bench\//.test(String((raw as { schema?: string })?.schema))) {
  const read = readReport(raw);
  if (read.kind === "legacy") {
    console.error(`machine kit: an older Kerr Bench report (${read.schema}, the tracer's scenes): nothing for the profiles`);
    process.exit(1);
  }
  const r = read.report;
  console.log(`machine kit: a Kerr Bench report (${sheetFile}) — ${r.depth}, ${r.date}, build ${r.build ?? "dev"}\n`);
  if (read.dropped.length) console.log(`  dropped (not in the report's schema): ${read.dropped.join(", ")}\n`);
  console.log(`  class: ${r.class ? `${r.class.id} (${r.class.recognised ? "recognised" : "proposed"}), floor ${r.class.floorFps}` : "?"}`);
  console.log(
    `  Kerr Score ${r.score.kerrScore ?? "—"}${r.score.partial ? " (partial)" : ""}; floor held in ${r.score.held}/${r.score.measured}`,
  );
  for (const e of r.envs)
    console.log(
      `    ${e.id.padEnd(10)} ${e.verdict.padEnd(7)} ${e.play ? `${e.play.fps} images/s, p95 ${e.play.p95} ms, GPU ${e.play.gpuP50} ms` : e.status}; kernels ${(e.waits.kernelsMs / 1000).toFixed(1)} s, data ${(e.waits.dataMs / 1000).toFixed(1)} s${e.missing.length ? ` — ${e.missing.join("; ")}` : ""}`,
    );
  if (r.journey?.play)
    console.log(`    J0 flight  ${r.journey.verdict.padEnd(7)} ${r.journey.play.fps} images/s, p95 ${r.journey.play.p95} ms`);
  const cs = costSheetOf(r, label);
  if (!cs) {
    console.log("\n  no costs in it (only the complete run measures them): no profile optimised");
    process.exit(0);
  }
  if (process.argv.includes("--write-sheet")) {
    const dir = `${ROOT}docs/progress/reglages-machines/couts-env`;
    const f = `${dir}/${cs.machine}-${r.date.slice(0, 10)}.json`;
    writeFileSync(f, JSON.stringify(cs, null, 1));
    console.log(`\n  cost sheet written: ${f}`);
  }
  raw = cs;
}
if ((raw as { format?: string })?.format === SHEET_FORMAT) {
  const { sheet: v, dropped } = cleanSheet(raw);
  console.log(`machine kit: a volunteer's machine sheet (${sheetFile})\n`);
  if (dropped.length) console.log(`  dropped (not in the sheet's schema): ${dropped.join(", ")}\n`);
  const j = judgeSheet(v);
  for (const l of j.lines) console.log(`  ${l}`);
  const p = j.proposed;
  if (p)
    console.log(`\n  a class to add to MACHINE_CLASSES (src/quality/profiles.ts), its floor and aim Sam's to set:\n
  {
    id: "${p.id}",
    label: "${p.label}",
    floorFps: ${p.floorFps},
    aimFps: ${p.aimFps},
    match: { ${p.match.vendor ? `vendor: ${p.match.vendor}, ` : ""}cores: ${p.match.cores}, dpr: ${p.match.dpr} },
  },`);
  console.log("\n  no cost sheet in a volunteer's sheet: no profile optimised (the cost bench, step 1, on the machine gives one)");
  process.exit(0);
}
const sheet = raw as {
  seen: { fingerprint: MachineFingerprint | null; class: string | null } | null;
  envs: { id: string; base: EnvCosts["base"]; costs: EnvCosts["costs"]; missing: string[] }[];
};
const fp = sheet.seen?.fingerprint;
if (!fp) {
  console.error("machine kit: the sheet has no fingerprint (an older bench)");
  process.exit(1);
}
console.log(`\n  fingerprint: ${JSON.stringify(fp)}`);
const known = recogniseMachine(fp);
const cls = known ?? proposeClass(fp, label);
if (known) console.log(`  recognised: ${known.id} (floor ${known.floorFps}, aim ${known.aimFps} images/s)`);
else {
  const m = cls.match;
  console.log(`  not recognised — a class to add to MACHINE_CLASSES (src/quality/profiles.ts), its floor and aim Sam's to set:\n`);
  console.log(`  {
    id: "${cls.id}",
    label: "${cls.label}",
    floorFps: ${cls.floorFps},
    aimFps: ${cls.aimFps},
    match: { ${m.vendor ? `vendor: ${m.vendor}, ` : ""}cores: ${m.cores}, dpr: ${m.dpr} },
  },`);
  // (the proposal recognises this fingerprint, and none of the classes already there does)
  if (!recogniseMachine(fp, [cls])) console.log("  (warning: the proposal does not recognise its own fingerprint)");
}
console.log(`\n  the profiles under it (floor ${cls.floorFps}, aim ${cls.aimFps}):`);
for (const e of sheet.envs) {
  const env = ENV_OF[e.id];
  if (!env) continue;
  if (e.missing.length) {
    console.log(`    ${e.id}: not settled (${e.missing.join("; ")}) — left out`);
    continue;
  }
  const p = optimise({ id: e.id, env, base: e.base, costs: e.costs }, cls, sheetFile);
  console.log(`    ${env} (${e.id}): p95 ${p.p95} ms → est. ${p.p95Estimated} ms — ${JSON.stringify(p.settings)}`);
}
console.log(
  `\n  sheet: ${sheetFile}${MACHINE_CLASSES.some((c) => c.id === label) ? "" : "\n  next: the class added, the sheet copied into couts-env/, bun scripts/profiles.ts --write, then profile-floor on it"}`,
);

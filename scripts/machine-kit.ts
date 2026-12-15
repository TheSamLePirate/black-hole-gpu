// PLAN-REGLAGES-MACHINES RM13 — the machine kit: what a new machine needs to get its profile, in one command run ON it
// (here, or `bun scripts/remote.ts [--host kerr-pc] run -- bun scripts/machine-kit.ts --label kerr-pc`):
//   1. the cost bench (tests/e2e/probes/env-cost.e2e.test.ts) on a few environments — no IGN by default: orbit, relief, Gargantua —,
//      its sheet with the machine as the game saw it (fingerprint, class) in docs/progress/reglages-machines/kit/<label>-<date>.json;
//   2. the class the game recognised it as, or a proposed one (quality/profiles.ts proposeClass) to write into MACHINE_CLASSES by hand
//      with the floor and aim Sam sets for it;
//   3. the profile the optimiser gives in each environment measured, under that class.
// Then: the class added, the sheet copied into couts-env/, `bun scripts/profiles.ts --write`, and D's big e2e (profile-floor) on it.
//
//   bun scripts/machine-kit.ts [--label <name>] [--envs orbit,relief,gargantua] [--sheet <file>]   (--sheet: step 1 skipped)

import { mkdirSync, readdirSync } from "node:fs";
import { hostname } from "node:os";
import type { EnvId } from "../src/quality/environment";
import { type EnvCosts, MACHINE_CLASSES, type MachineFingerprint, optimise, proposeClass, recogniseMachine } from "../src/quality/profiles";

const ROOT = new URL("..", import.meta.url).pathname;
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const label = arg("--label") ?? hostname().replace(/\.local$/, "");
const envs = arg("--envs") ?? "orbit,relief,gargantua";
const OUT = `${ROOT}docs/progress/reglages-machines/kit`;
/** the views' environments as the plan names them (scripts/profiles.ts ENV_OF) */
const ENV_OF: Record<string, EnvId> = {
  orbit: "E-ORB",
  high: "E-HAUT",
  relief: "E-RELIEF",
  j0: "E-VILLE",
  sea: "E-MER",
  night: "E-NUIT",
  storm: "E-METEO",
  moon: "E-ASTRE",
  jupiter: "E-ASTRE",
  gargantua: "E-ESP",
};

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
const sheet = (await Bun.file(sheetFile).json()) as {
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

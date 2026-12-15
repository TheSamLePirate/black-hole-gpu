// PLAN-REGLAGES-MACHINES D3 (RM5) — the profiles written from D2's cost sheets: for each machine class whose sheet is kept in
// docs/progress/reglages-machines/couts-env/ (its latest), each environment measured, the optimiser's choice (src/quality/profiles.ts
// optimise) — the budget the governors aim at, then the cheapest precision losses that bring the frame's p95 under it.
//
//   bun scripts/profiles.ts            the profiles on stdout, with what each measured and estimates
//   bun scripts/profiles.ts --write    regenerate src/quality/profiles-data.ts
//   bun scripts/profiles.ts --check    profiles-data.ts as the sheets give it

import { readdirSync } from "node:fs";
import { classifyEnv, type EnvId, type EnvSignals } from "../src/quality/environment";
import { type EnvCosts, MACHINE_CLASSES, optimise, type Profile } from "../src/quality/profiles";

const ROOT = new URL("..", import.meta.url).pathname;
const DIR = `${ROOT}docs/progress/reglages-machines/couts-env`;
const DATA = `${ROOT}src/quality/profiles-data.ts`;
const args = new Set(process.argv.slice(2));

/** the matrix's views (tests/e2e/lib/environments.ts) and the environment each stands for */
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

/** the kin whose sheet an environment borrows when it has none settled (the heaviest of them measured) */
const KIN: Partial<Record<EnvId, EnvId[]>> = {
  "E-VILLE": ["E-RELIEF", "E-MER"],
  "E-RELIEF": ["E-VILLE", "E-MER"],
  "E-MER": ["E-VILLE", "E-RELIEF"],
  "E-METEO": ["E-VILLE", "E-MER"],
  "E-NUIT": ["E-VILLE", "E-METEO", "E-RELIEF"],
  "E-PISTE": ["E-VILLE", "E-RELIEF"],
  "E-SOL": ["E-VILLE", "E-RELIEF"],
  "E-ASTRE": ["E-ESP"],
  "E-ESP": ["E-ASTRE"],
};

/** the environments D's big e2e saw the game read on a machine, by view (docs/progress/reglages-machines/profils/, its latest) */
async function seenOn(machine: string): Promise<Map<string, string>> {
  const dir = `${ROOT}docs/progress/reglages-machines/profils`;
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((n) => new RegExp(`^${machine}-\\d{4}-\\d{2}-\\d{2}\\.json$`).test(n));
  } catch {}
  const last = names.sort().at(-1);
  if (!last) return new Map();
  const s = (await Bun.file(`${dir}/${last}`).json()) as { envs: { id: string; env: string | null; signals?: EnvSignals | null }[] };
  // (read again from the signals it recorded, by today's classifier — its thresholds may have moved since; a run without signals: not used)
  return new Map(s.envs.filter((r) => r.signals).map((r) => [r.id, classifyEnv(r.signals!)]));
}

interface Sheet {
  machine: string;
  commit: string;
  at: string;
  envs: { id: string; seen?: string | null; base: { p50: number; p95: number }; costs: EnvCosts["costs"]; missing: string[] }[];
}

const files = (() => {
  try {
    return readdirSync(DIR).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
})();
const latest = new Map<string, string>();
for (const f of files.sort()) {
  const m = f.match(/^(.+)-\d{4}-\d{2}-\d{2}\.json$/);
  if (m) latest.set(m[1]!, f);
}

const profiles: Profile[] = [];
for (const [machine, f] of latest) {
  const cls = MACHINE_CLASSES.find((c) => c.id === machine);
  if (!cls) {
    console.log(`  ${f}: no machine class « ${machine} » (src/quality/profiles.ts MACHINE_CLASSES) — left out`);
    continue;
  }
  const sheet = (await Bun.file(`${DIR}/${f}`).json()) as Sheet;
  // (the environment the game itself reads at each view — the one it will look its profile up by —: the cost sheet's own when it has
  // it, else the one D's big e2e recorded on this machine (profils/), else the plan's. 15 Dec 2026: kerr-mini read the Alps at
  // 2 500 m, the sea and the storm at Tarifa as E-VILLE — their profile the relief's, too light: under the floor)
  const seenAt = await seenOn(machine);
  // (two views for one environment — the Moon and Jupiter for E-ASTRE —: the heavier frame's, the profile holding both)
  const byEnv = new Map<EnvId, Sheet["envs"][number]>();
  for (const e of sheet.envs) {
    const env = (e.seen ?? seenAt.get(e.id) ?? ENV_OF[e.id]) as EnvId | undefined;
    if (!env) continue;
    // (measured before its data or kernels settled — the loads in the frame —: no profile from it, the machine's budget alone)
    if (e.missing.length) {
      console.log(`  ${machine} ${e.id}: measured with ${e.missing.join("; ")} — left out`);
      continue;
    }
    const had = byEnv.get(env);
    if (!had || had.base.p95 < e.base.p95) byEnv.set(env, e);
  }
  // (an environment with no settled view of its own borrows its kin's sheet — the same pipeline at the same height — said in its source:
  // the game read the Alps at 2 500 m as E-VILLE, the buildings resident over the valleys, while J0's view was not settled; D's big e2e,
  // 15 Dec 2026)
  const borrowed = new Map<EnvId, string>();
  for (const [env, kin] of Object.entries(KIN) as [EnvId, EnvId[]][]) {
    if (byEnv.has(env)) continue;
    // (the heaviest kin measured: the floor held at its cost — kerr-mini's J0 on the relief's lighter profile ran at 21 images/s)
    const k = kin.filter((x) => byEnv.has(x)).sort((a, b) => byEnv.get(b)!.base.p95 - byEnv.get(a)!.base.p95)[0];
    if (!k) continue;
    byEnv.set(env, byEnv.get(k)!);
    borrowed.set(env, k);
  }
  for (const [env, e] of byEnv) {
    const from = borrowed.get(env);
    const p = optimise(
      { id: e.id, env, base: e.base, costs: e.costs },
      cls,
      `${f} (${sheet.commit}, ${sheet.at.slice(0, 10)})${from ? ` — borrowed from ${from}` : ""}`,
    );
    profiles.push(p);
    console.log(`  ${machine} ${env} (${e.id}): p95 ${p.p95} ms → est. ${p.p95Estimated} ms — ${JSON.stringify(p.settings)}`);
  }
}

const text = `// GENERATED by \`bun scripts/profiles.ts --write\` from docs/progress/reglages-machines/couts-env/ — do not edit by hand.
// PLAN-REGLAGES-MACHINES D3: each machine class's profile in each environment measured (src/quality/profiles.ts optimise).

import type { Profile } from "./profiles";

export const PROFILES: readonly Profile[] = ${JSON.stringify(profiles, null, 2)};
`;
if (args.has("--write")) {
  await Bun.write(DATA, text);
  Bun.spawnSync(["bunx", "biome", "format", "--write", DATA]);
  console.log(`  written: src/quality/profiles-data.ts (${profiles.length} profiles)`);
} else if (args.has("--check")) {
  const fmt = Bun.spawnSync(["bunx", "biome", "format", "--stdin-file-path", DATA], { stdin: new TextEncoder().encode(text) });
  const want = fmt.stdout.toString() || text;
  if ((await Bun.file(DATA).text()) !== want) {
    console.error("  src/quality/profiles-data.ts is not what the sheets give: bun scripts/profiles.ts --write");
    process.exit(1);
  }
  console.log(`  profiles-data.ts up to date (${profiles.length} profiles)`);
}

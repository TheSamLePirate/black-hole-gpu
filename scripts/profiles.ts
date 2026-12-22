// PLAN-REGLAGES-MACHINES D3 (RM5) — the profiles written from D2's cost sheets: for each machine class whose sheet is kept in
// docs/progress/reglages-machines/couts-env/ (its latest), each environment measured, the optimiser's choice (src/quality/profiles.ts
// optimise) — the budget the governors aim at, then the cheapest precision losses that bring the frame's p95 under it.
//
//   bun scripts/profiles.ts            the profiles on stdout, with what each measured and estimates
//   bun scripts/profiles.ts --write    regenerate src/quality/profiles-data.ts
//   bun scripts/profiles.ts --check    profiles-data.ts as the sheets give it

import { resolve } from "node:path";
import { readdirSync } from "node:fs";
import { classifyEnv, type EnvId, type EnvSignals } from "../src/quality/environment";
import { ENV_PLACES } from "../src/quality/env-places";
import type { Settings } from "../src/settings";
import { type EnvCosts, MACHINE_CLASSES, optimise, type Profile } from "../src/quality/profiles";

// (a path, not a URL's pathname: on Windows that is "/C:/…" — the machine kit failed there, 22 Dec 2026)
const ROOT = `${resolve(import.meta.dir, "..")}/`;
const DIR = `${ROOT}docs/progress/reglages-machines/couts-env`;
const DATA = `${ROOT}src/quality/profiles-data.ts`;
const args = new Set(process.argv.slice(2));

/** the matrix's views (src/quality/env-places.ts) and the environment each stands for */
const ENV_OF: Record<string, EnvId> = Object.fromEntries(ENV_PLACES.map((p) => [p.id, p.env]));

/**
 * RM6 back to RM5 — the values an environment takes over the optimiser's, where D's big e2e found it under its floor with the
 * estimated profile and found what held it (FLOOR_INJECT): applied as they were played, never loosened by a script — each entry with
 * the run that failed and the one that held. Precision only (D6; the profiles' test checks it).
 */
const TIGHTEN: Record<string, Partial<Record<EnvId, Partial<Settings>>>> = {
  "kerr-mini": {
    // (sea at Tarifa: p95 66.6 ms with ratio 0.75, scale 0.6 — run 20261215-221737; ratio 0.6 held it, 49.4 ms — run -231605; with
    // the profile then, 57.8 images/s, p95 46.1 — run -234425)
    "E-MER": { pixelRatio: 0.6 },
    // (the storm: with ratio 0.6 its p95 went 54, 66, 54 ms over three runs — -231605, -234425, -235410 —; the clouds' detail at
    // « performance » over it held 47 images/s, p95 51 ms — run -235402)
    "E-METEO": { pixelRatio: 0.6, cloudDetail: "performance" },
  },
  m1max: {
    // (the city at its native Retina screen — 18 Dec 2026, « Fais le profil ville Retina »: the Game's ratio 1.25 there (dpr 2) held
    // J0 fresh, 59.9 images/s, and fell hot, 38.9, p95 51.6 ms — run remote-results/inject-ab/2026-12-18T0130 —, the Kerr Bench's
    // native reference 17.1 under Heavy/Trapping uncapped; ratio 1 held it fresh and hot, 60.2 / 43.7 images/s, p95 27.5 / 37.4 ms
    // — run -2026-12-18T0151 —; the shading at a quarter bought nothing measurable over it. On a 1:1 screen ratio 1 changes nothing)
    "E-VILLE": { pixelRatio: 1 },
  },
};

/**
 * Sam's choices after his blind votes (RM4) — the values an environment takes over the optimiser's and TIGHTEN's, where he picked a finer
 * image once its cost at the floor was measured: each entry with its decision and the run that measured it. Precision only (D6).
 */
const CHOSEN: Record<string, Partial<Record<EnvId, Partial<Settings>>>> = {
  m1max: {
    // (D33, Q30 — 16 Dec 2026: the night over Paris, ratio 0.8 and the full shading — the two levers the votes preferred: 60.2 / 50.8
    // images/s fresh / hot against the profile's 61.2 / 55.6; the game off its profile 34.6 / 14, under the floor — run
    // remote-results/inject-ab/2026-12-16T0618, docs/progress/reglages-machines/couts-reglages.md)
    "E-NUIT": { pixelRatio: 0.8, earthRasterShading: "every" },
  },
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
// (a machine's sheets — the day's whole one, a partial one beside it tagged `-<tag>`, COST_TAG —: a view's frame and what was missing
// from its first sheet, its probes from all of them, the newest's for a knob measured twice at the same value. A partial sheet adds
// probes, it does not move the base: the M1 Max's ladder sheet measured the sea after J0's load still streaming, 68 ms for 17)
const sheetsOf = new Map<string, { f: string; s: Sheet }[]>();
for (const f of files) {
  const m = f.match(/^(.+?)-\d{4}-\d{2}-\d{2}(?:-[a-z0-9]+)?\.json$/);
  if (!m) continue;
  const list = sheetsOf.get(m[1]!) ?? [];
  list.push({ f, s: (await Bun.file(`${DIR}/${f}`).json()) as Sheet });
  sheetsOf.set(m[1]!, list);
}
const merged = new Map<string, { f: string; sheet: Sheet }>();
for (const [machine, list] of sheetsOf) {
  list.sort((a, b) => a.s.at.localeCompare(b.s.at));
  const views = new Map<string, Sheet["envs"][number]>();
  for (const { s } of list)
    for (const e of s.envs) {
      const had = views.get(e.id);
      if (!had) {
        views.set(e.id, { ...e, costs: [...e.costs] });
        continue;
      }
      for (const k of e.costs) {
        const i = had.costs.findIndex((x) => x.key === k.key && x.light === k.light);
        if (i >= 0) had.costs[i] = k;
        else had.costs.push(k);
      }
    }
  const last = list.at(-1)!;
  merged.set(machine, {
    f: list.map((x) => x.f).join(" + "),
    sheet: { ...last.s, envs: [...views.values()] },
  });
}

const profiles: Profile[] = [];
for (const [machine, { f, sheet }] of merged) {
  const cls = MACHINE_CLASSES.find((c) => c.id === machine);
  if (!cls) {
    console.log(`  ${f}: no machine class « ${machine} » (src/quality/profiles.ts MACHINE_CLASSES) — left out`);
    continue;
  }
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
    const tight = TIGHTEN[machine]?.[env];
    if (tight) {
      Object.assign(p.settings, tight);
      p.source += " — tightened by D's big e2e (scripts/profiles.ts TIGHTEN)";
    }
    const chosen = CHOSEN[machine]?.[env];
    if (chosen) {
      Object.assign(p.settings, chosen);
      p.source += " — Sam's choice after the votes (scripts/profiles.ts CHOSEN)";
    }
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

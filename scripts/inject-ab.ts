#!/usr/bin/env bun
// PLAN-REGLAGES-MACHINES RM5 (on the quality — Sam's votes, RM4): a setting's cost at the floor, on this machine, interleaved — D's
// big e2e (tests/e2e/probes/profile-floor.e2e.test.ts) played once per variant, each variant a FLOOR_INJECT over the machine's
// profile, in a mirrored order (A B C … C B A) so that the machine's drift falls on every variant alike.
//   bun scripts/inject-ab.ts "base=" "dynoff=dynamicResolution=false" "sub2=realtimeSubsampling=2"
//   (env: ENVS — the environments, e.g. night,orbit —, SECONDS_EACH, FLOOR_MACHINE; results in remote-results/inject-ab/<run>/<label><n>/)
// Executable alone so the remote runner can name it (it passes no spaces): bun scripts/remote.ts run -- ENVS=night,orbit
//   bun scripts/inject-ab.ts base= dynoff=dynamicResolution=false
// Each variant's settings as « k=v,k=v » (profile-floor's FLOOR_INJECT form); an empty one: the profile as it is.

import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

const variants = process.argv.slice(2).map((a) => {
  const i = a.indexOf("=");
  if (i < 0) throw new Error(`a variant is label=k=v,k=v (or label= for the profile as it is), not ${a}`);
  return { label: a.slice(0, i), inject: a.slice(i + 1) };
});
if (variants.length < 2) throw new Error("two variants at least");
const order = [...variants, ...[...variants].reverse()];
const run = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
const root = join("remote-results", "inject-ab", run);
const rows: {
  label: string;
  n: number;
  envs: { id: string; fps: number; ivP95: number; gpuP50: number; gpuP95: number; holds: boolean }[];
}[] = [];
for (const [n, v] of order.entries()) {
  const out = join(root, `${v.label}${n + 1}`);
  mkdirSync(out, { recursive: true });
  console.log(`== ${v.label} (${n + 1}/${order.length})${v.inject ? ` — ${v.inject}` : " — the profile"}`);
  const env: Record<string, string> = { ...(process.env as Record<string, string>), E2E: "1", FLOOR_OUT: out };
  if (v.inject) env.FLOOR_INJECT = v.inject;
  else delete env.FLOOR_INJECT;
  await $`bun test ./tests/e2e/probes/profile-floor.e2e.test.ts --timeout 1800000`.env(env).nothrow();
  const sheet = Bun.spawnSync(["ls", out])
    .stdout.toString()
    .split("\n")
    .find((f) => f.endsWith(".json"));
  if (!sheet) {
    console.log(`  ${v.label}: no sheet`);
    continue;
  }
  const s = JSON.parse(readFileSync(join(out, sheet), "utf8")) as {
    envs: { id: string; holds: boolean; play: { fps: number; ivP95: number; gpuP50: number; gpuP95: number } }[];
  };
  rows.push({ label: v.label, n: n + 1, envs: s.envs.map((e) => ({ id: e.id, holds: e.holds, ...e.play })) });
}
console.log("\nvariant (run)  environment  images/s  interval p95  GPU p50/p95  floor");
for (const r of rows)
  for (const e of r.envs)
    console.log(
      `${`${r.label} (${r.n})`.padEnd(14)} ${e.id.padEnd(12)} ${String(e.fps).padStart(8)}  ${String(e.ivP95).padStart(10)} ms  ${e.gpuP50}/${e.gpuP95} ms  ${e.holds ? "held" : "UNDER"}`,
    );
await Bun.write(join(root, "inject-ab.json"), JSON.stringify({ run, variants, rows }, null, 1));
console.log(`written: ${join(root, "inject-ab.json")}`);

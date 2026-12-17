#!/usr/bin/env bun
// PLAN-REGLAGES-MACHINES B1 — the reachable kernel keys, generated (src/load/reachable-keys.ts) from the explorer's world
// (tests/verify/key-world.ts: the game's settings, scenes and bodies, writeParams's conditions, composeKernelKey).
//
//   bun scripts/reachable-keys.ts            the list, summarised (nothing written)
//   bun scripts/reachable-keys.ts --write    regenerate src/load/reachable-keys.ts
//   bun scripts/reachable-keys.ts --check    exit 1 when src/load/reachable-keys.ts is not what the world gives
import { CALIBRATION_MAX } from "../src/load/calibration";
import { firstLaunchKeys } from "../src/load/reachable";
import { describeKernelKey } from "../src/system/kernel-key";
import { reachableList, renderReachable, startKeys } from "../tests/verify/key-world";

const ROOT = new URL("..", import.meta.url).pathname;
const DATA = `${ROOT}src/load/reachable-keys.ts`;
const args = new Set(process.argv.slice(2));

const t0 = performance.now();
const r = reachableList();
const text = renderReachable(r.list, r.bySettings, startKeys());
const kernels = new Set(r.list.map((k) => k.kernel)).size;
console.log(
  `  ${r.list.length} keys the journeys reach (${kernels} kernels), ${r.bySettings.length} more by the black hole's settings — ${r.states} states explored, ${r.closed ? "closed" : "NOT closed (depth reached)"}, ${Math.round(performance.now() - t0)} ms`,
);
if (r.violations.length || r.thrown.length) {
  console.error(`  ${r.violations.length} violations, ${r.thrown.length} thrown: the explorer's test says which`);
  process.exit(1);
}
if (!r.closed) {
  console.error("  the exploration did not close: its depth is too small");
  process.exit(1);
}
const format = (t: string) =>
  Bun.spawnSync(["bunx", "biome", "format", "--stdin-file-path", DATA], { stdin: new TextEncoder().encode(t) }).stdout.toString() || t;

if (args.has("--write")) {
  await Bun.write(DATA, format(text));
  console.log(`  written: src/load/reachable-keys.ts`);
} else if (args.has("--check")) {
  if ((await Bun.file(DATA).text()) !== format(text)) {
    console.error("  src/load/reachable-keys.ts is not what the explorer's world gives: bun scripts/reachable-keys.ts --write");
    process.exit(1);
  }
  console.log("  src/load/reachable-keys.ts up to date");
} else {
  for (const k of r.list.slice(0, 40))
    console.log(
      `  ${k.key} hint #${k.hint} no-hint #${k.noHint} kernel ${k.kernel} — ${describeKernelKey(k.key).join(", ")}  ⟵ ${k.via.slice(0, 90)}`,
    );
  for (const hint of [true, false])
    console.log(
      `  first launch, ${hint ? "with" : "without"} the hint: ${firstLaunchKeys(r.list, { rasterHint: hint }, CALIBRATION_MAX).join(", ")}`,
    );
}

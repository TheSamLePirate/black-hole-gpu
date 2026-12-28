#!/usr/bin/env bun
// What stands between a push and the site (Sam, 28 Dec 2026, docs/PLAN-VERIFICATION-RAPIDE.md D1, D4): every unit test, and the
// explorers the change touches. The others are proved beside (.github/workflows/proofs.yml: every one, on main), a red there said by
// the next push's hook, the site not held for it.
//
//   bun scripts/gate.ts --base <rev>          the explorers the changes since then touch, those left to the proofs
//   bun scripts/gate.ts --base <rev> --json   the ones left, as JSON (.github/workflows/pages.yml, the job « gate »)
//
// Touched: its test file, whatever it really imports, step after step, or what it declares to guard (src/verify/explorers.ts — written
// by hand, it misses some: orbiter-explore guards 9 files and loads 579). A file nobody can follow — an asset, a lock file — touches
// them all. In doubt, held.
import { resolve } from "node:path";
import { EXPLORERS, guardMatches } from "../src/verify/explorers";
import { importsOf } from "./push-tests";

const ROOT = resolve(import.meta.dir, "..");

/** Files whose effect the imports and the guards show, or that no explorer can read. */
const FOLLOWED =
  /\.tsx?$|\.md$|\.(wgsl|css|html)$|^(docs|scripts|pwa|deploy|\.claude|\.github|\.githooks)\/|^\.git\w+$|^tests\/[^/]+\.json$/;

export interface Touch {
  touched: string[];
  later: string[];
  /** the file that touches every explorer, if one does */
  all?: string;
}

/** The explorers (their files' names) a change touches; `imports`: the repository's files a file imports. */
export function touchedExplorers(
  changed: readonly string[],
  imports: (file: string) => string[] = importsOf,
  explorers: readonly { file: string; guards: readonly string[] }[] = EXPLORERS,
): Touch {
  const names = explorers.map((e) => e.file);
  const all = changed.find((f) => !FOLLOWED.test(f));
  if (all) return { touched: names, later: [], all };
  const memo = new Map<string, string[]>();
  const from = (f: string) => {
    let r = memo.get(f);
    if (!r) memo.set(f, (r = imports(f)));
    return r;
  };
  const change = new Set(changed);
  const isTouched = (e: { file: string; guards: readonly string[] }) => {
    if (changed.some((f) => e.guards.some((g) => guardMatches(g, f)))) return true;
    const seen = new Set<string>();
    const stack = [`tests/verify/${e.file}`];
    for (let f = stack.pop(); f; f = stack.pop()) {
      if (seen.has(f)) continue;
      if (change.has(f)) return true;
      seen.add(f);
      stack.push(...from(f));
    }
    return false;
  };
  const touched = explorers.filter(isTouched).map((e) => e.file);
  return { touched, later: names.filter((n) => !touched.includes(n)) };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const base = args[args.indexOf("--base") + 1];
  if (!args.includes("--base") || !base) throw new Error("bun scripts/gate.ts --base <rev> [--json]");
  const diff = Bun.spawnSync(["git", "diff", "--name-only", base, "HEAD"], { cwd: ROOT });
  // (no base to compare with: everything is held — the caller sees the failure and gives no list)
  if (!diff.success) throw new Error(diff.stderr.toString());
  const t = touchedExplorers(diff.stdout.toString().split("\n").filter(Boolean));
  const say = args.includes("--json") ? console.error : console.log;
  say(
    `gate: ${t.touched.length} explorers held before the site${t.all ? ` (${t.all} touches them all)` : ""}, ${t.later.length} left to the proofs`,
  );
  if (t.touched.length && t.later.length) say(`  held: ${t.touched.map((f) => f.replace(/(-explore)?\.test\.ts$/, "")).join(", ")}`);
  if (args.includes("--json")) console.log(JSON.stringify(t.later));
}

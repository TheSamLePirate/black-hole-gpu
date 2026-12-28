#!/usr/bin/env bun
// The unit suite in parts of equal time, one per machine of the CI (.github/workflows/pages.yml, the job « tests »). Before
// 27 Dec 2026 the whole suite ran on one runner, 173 min of tests on its 4 cores: 56 min before each deployment. Bun's own
// `--shard` deals the files by their number, not their time, and an explorer weighs a thousand small tests.
//
//   bun scripts/test-parts.ts 3/8              the 3rd part of 8 run (what follows is given to `bun test`)
//   bun scripts/test-parts.ts 3/8 --list       its files only
//   bun scripts/test-parts.ts 1/4 --explorers  the explorers alone (.github/workflows/proofs.yml)
//   TESTS_LATER='["x-explore.test.ts"]' …      those explorers left out: the change does not touch them (scripts/gate.ts)
//   bun scripts/test-parts.ts --learn <dir>    the times read again from a run's junit files (its artifacts: `gh run download`)
//
// The files are Bun's (every *.test.ts of the tree), each in exactly one part (tests/test-parts.test.ts); a file with no known
// time counts for `UNKNOWN`, so a new test needs nothing written here.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { EXPLORERS } from "../src/verify/explorers";

const ROOT = resolve(import.meta.dir, "..");
const TIMES = "docs/progress/verification/test-times.json";
/** seconds: a file whose time is not known — its imports, mostly */
export const UNKNOWN = 0.5;
/** seconds: under it, a file's time is not worth a line */
const KEPT = 2;

/** The files `bun test` finds from the root. */
export const testFiles = (root = ROOT) =>
  [...new Bun.Glob("**/*{.test,_test,.spec,_spec}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}").scanSync({ cwd: root })]
    .filter((f) => !/(^|\/)(node_modules|remote-results|_site)\//.test(f))
    .sort();

/** The files dealt in `n` parts: the longest first, each to the part with the least to do; a part's own, the longest first. */
export function deal(files: string[], times: Record<string, number>, n: number): string[][] {
  const of = (f: string) => times[f] ?? UNKNOWN;
  const parts = Array.from({ length: n }, () => ({ files: [] as string[], s: 0 }));
  for (const f of [...files].sort((a, b) => of(b) - of(a) || (a < b ? -1 : 1))) {
    const p = parts.reduce((least, x) => (x.s < least.s ? x : least));
    p.files.push(f);
    p.s += of(f);
  }
  return parts.map((p) => p.files);
}

const EXPLORER_FILES = new Set(EXPLORERS.map((e) => `tests/verify/${e.file}`));

/** The files to deal: all of them but the explorers left for later, or the explorers alone. Only an explorer can be left for later. */
export function chosen(files: string[], o: { explorers?: boolean; later?: string } = {}): string[] {
  if (o.explorers) return files.filter((f) => EXPLORER_FILES.has(f));
  const later = new Set((o.later ? (JSON.parse(o.later) as string[]) : []).map((f) => `tests/verify/${f}`));
  return files.filter((f) => !(EXPLORER_FILES.has(f) && later.has(f)));
}

export const knownTimes = (): Record<string, number> =>
  existsSync(join(ROOT, TIMES)) ? (JSON.parse(readFileSync(join(ROOT, TIMES), "utf8")).seconds as Record<string, number>) : {};

/** The seconds of the longest test of each file, the last time the CI's reports were read. */
export const longestTests = (): Record<string, number> =>
  existsSync(join(ROOT, TIMES)) ? ((JSON.parse(readFileSync(join(ROOT, TIMES), "utf8")).longest ?? {}) as Record<string, number>) : {};

/** The seconds of each file in a junit report: its tests' (a suite's own time is 0 in a `--parallel` run, but its first level's). */
export function junitTimes(xml: string, join = (a: number, b: number) => a + b): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [, attrs] of xml.matchAll(/<testcase\b([^>]*)>/g)) {
    const file = / file="([^"]*)"/.exec(attrs!)?.[1];
    if (file) out[file] = join(out[file] ?? 0, Number(/ time="([^"]*)"/.exec(attrs!)?.[1] ?? 0));
  }
  return out;
}

if (import.meta.main) {
  const [first, ...given] = process.argv.slice(2);
  const explorers = given.includes("--explorers");
  const rest = given.filter((a) => a !== "--explorers");
  if (first === "--learn") {
    const dir = resolve(rest[0]!);
    // (a run no longer proves every explorer — scripts/gate.ts —: the times it does not have are kept, for the files that still exist)
    const here = new Set(testFiles());
    const still = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([f]) => here.has(f)));
    const seconds = still(knownTimes());
    const longest = still(longestTests());
    let read = 0;
    for (const f of new Bun.Glob("**/*.xml").scanSync({ cwd: dir })) {
      const xml = readFileSync(join(dir, f), "utf8");
      const most = junitTimes(xml, Math.max);
      for (const [file, s] of Object.entries(junitTimes(xml))) {
        delete seconds[file];
        delete longest[file];
        if (s < KEPT) continue;
        seconds[file] = Math.round(s);
        longest[file] = Math.round(most[file]!);
        read++;
      }
    }
    if (!read) throw new Error(`no junit file with a time in ${dir}`);
    const byTime = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).sort((a, b) => b[1] - a[1]));
    const sorted = byTime(seconds);
    writeFileSync(
      join(ROOT, TIMES),
      `${JSON.stringify({ note: "scripts/test-parts.ts --learn", date: new Date().toISOString(), seconds: sorted, longest: byTime(longest) }, null, 1)}\n`,
    );
    console.log(`${Object.keys(sorted).length} files of ${KEPT} s and more → ${TIMES}`);
    process.exit(0);
  }
  const [k, n] = (first ?? "").split("/").map(Number) as [number, number];
  if (!(k >= 1 && k <= n)) throw new Error("bun scripts/test-parts.ts <k>/<n> [bun test's flags]");
  const times = knownTimes();
  const files = deal(chosen(testFiles(), { explorers, later: process.env.TESTS_LATER }), times, n)[k - 1]!;
  const s = files.reduce((a, f) => a + (times[f] ?? UNKNOWN), 0);
  console.log(
    `part ${k}/${n}: ${files.length} files, ${(s / 60).toFixed(1)} min of tests, the longest ${files[0]} (${times[files[0]!] ?? "?"} s)`,
  );
  if (rest.includes("--list")) {
    for (const f of files) console.log(`  ${f}`);
    process.exit(0);
  }
  // (« ./ »: a path, not a filter — a filter would take every file whose name contains it)
  const p = Bun.spawn(["bun", "test", ...rest, ...files.map((f) => `./${f}`)], { cwd: ROOT, stdio: ["inherit", "inherit", "inherit"] });
  process.exit(await p.exited);
}

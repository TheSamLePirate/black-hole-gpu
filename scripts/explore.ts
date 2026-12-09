#!/usr/bin/env bun
// The behaviour's proofs run (docs/VERIFICATION-FORMELLE.md, docs/PLAN-VERIFICATION-REELLE.md): the explorers of tests/verify/ —
// the REAL game's code driven through every sequence of its actions, judged by its invariants —, every one or those a change
// touches, their result kept.
//
//   bun run check:explore                      every explorer (≈ 25 min on the M1 Max): the proof before a milestone, a plan's end
//   bun run check:impact                       the explorers the working tree's change touches (src/verify/explorers.ts guards)
//   bun scripts/explore.ts --impact --base origin/main      … the change since a ref
//   bun scripts/explore.ts formation-explore aar-law        … named ones (a file's name, with or without .test.ts)
//   bun scripts/explore.ts --plan [--impact …]              what would run, and its time — nothing run
//
// bun test's own output streams as it goes (the dashboard's Live view reads it). Its JUnit report is read after, and each file's
// result — its tests, failures, time, the revision — is merged into docs/progress/verification/explore-last.json (committed: what
// the dashboard's « Proofs & Graphs » view and the next session read), the whole run kept in remote-results/proofs/. Exit: bun
// test's (1 on any failure).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { EXPLORERS, type ExplorerEntry, impactedExplorers } from "../src/verify/explorers";

const ROOT = resolve(import.meta.dir, "..");
export const LAST = "docs/progress/verification/explore-last.json";
const RUNS = "remote-results/proofs";

export interface FileResult {
  file: string;
  tests: number;
  failures: number;
  skipped: number;
  /** [s] */
  time: number;
  at: string;
  rev: string;
  /** the failing tests: their names and the first lines of their message */
  failed: { name: string; message: string }[];
}
export interface ExploreLast {
  /** the last complete run (every explorer) */
  full: { at: string; rev: string; files: number; tests: number; failures: number; time: number } | null;
  files: Record<string, FileResult>;
}

/** The helpers of tests/verify/ an explorer imports (its worlds, the explorer's engine): their names. */
export function importsOf(file: string): string[] {
  const p = join(ROOT, "tests/verify", file);
  if (!existsSync(p)) return [];
  const t = new Bun.Transpiler({ loader: "ts" });
  return t
    .scanImports(readFileSync(p, "utf8"))
    .map((i) => i.path)
    .filter((s) => s.startsWith("./"))
    .map((s) => `${s.slice(2).replace(/\.ts$/, "")}.ts`);
}

/** The files changed: the working tree against HEAD (staged, unstaged and new), or since a ref. */
export function changedFiles(base: string | null): string[] {
  const run = (cmd: string[]) => Bun.spawnSync(cmd, { cwd: ROOT }).stdout.toString().trim().split("\n").filter(Boolean);
  if (base) return run(["git", "diff", "--name-only", `${base}...HEAD`]).concat(run(["git", "diff", "--name-only", "HEAD"]));
  return [...new Set(run(["git", "diff", "--name-only", "HEAD"]).concat(run(["git", "ls-files", "--others", "--exclude-standard"])))];
}

/** The explorers named: by file, with or without « .test.ts ». Unknown names: thrown, said. */
export function named(names: string[]): ExplorerEntry[] {
  return names.map((n) => {
    const f = n.replace(/^tests\/verify\//, "").replace(/(\.test)?(\.ts)?$/, ".test.ts");
    const e = EXPLORERS.find((x) => x.file === f);
    if (!e) throw new Error(`no explorer « ${n} » (src/verify/explorers.ts lists ${EXPLORERS.length})`);
    return e;
  });
}

/** Bun's JUnit report read: each file's tests, failures, time and failing tests. */
export function parseJunit(xml: string, at: string, rev: string): FileResult[] {
  const out = new Map<string, FileResult>();
  const unesc = (s: string) =>
    s
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  const attr = (tag: string, k: string) => new RegExp(`\\s${k}="([^"]*)"`).exec(tag)?.[1];
  // (a test case: self-closed when it passed, with a <failure>/<skipped> child otherwise)
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const tag = m[1]!;
    const body = m[3] ?? "";
    const file = (attr(tag, "file") ?? "").replace(/^tests\/verify\//, "");
    if (!file) continue;
    const r = out.get(file) ?? { file, tests: 0, failures: 0, skipped: 0, time: 0, at, rev, failed: [] };
    r.tests++;
    r.time += Number(attr(tag, "time") ?? 0);
    if (/<failure\b/.test(body)) {
      r.failures++;
      const msg = /<failure\b[^>]*message="([^"]*)"/.exec(body)?.[1] ?? /<failure\b[^>]*>([\s\S]*?)<\/failure>/.exec(body)?.[1] ?? "";
      r.failed.push({ name: unesc(attr(tag, "name") ?? "?"), message: unesc(msg).split("\n").slice(0, 6).join("\n").slice(0, 600) });
    } else if (/<skipped\b/.test(body)) r.skipped++;
    out.set(file, r);
  }
  for (const r of out.values()) r.time = Math.round(r.time * 100) / 100;
  return [...out.values()];
}

export const readLast = (): ExploreLast => {
  try {
    return JSON.parse(readFileSync(join(ROOT, LAST), "utf8")) as ExploreLast;
  } catch {
    return { full: null, files: {} };
  }
};

/** A run's estimate from the last results [s] (an explorer never run: 50 s — the full run, ≈ 25 min for 31 files on the M1 Max, 9 Dec 2026). */
export const estimateOf = (list: readonly ExplorerEntry[], last = readLast()) =>
  list.reduce((s, e) => s + (last.files[e.file]?.time ?? 50), 0);

const fmt = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);

if (import.meta.main) {
  const args = process.argv.slice(2);
  const flag = (k: string) => args.includes(k);
  const bi = args.indexOf("--base");
  const base = bi >= 0 ? (args[bi + 1] ?? null) : null;
  const names = args.filter((a, i) => !a.startsWith("--") && !(bi >= 0 && i === bi + 1));
  const list = names.length ? named(names) : flag("--impact") ? impactedExplorers(changedFiles(base), importsOf) : [...EXPLORERS];
  const full = !names.length && !flag("--impact");
  const last = readLast();
  console.log(
    `explore: ${list.length} explorer(s)${full ? " — every one" : ""}, ≈ ${fmt(estimateOf(list, last))} by the last results` +
      (list.length && list.length <= 12 ? `\n  ${list.map((e) => e.file.replace(/\.test\.ts$/, "")).join(" · ")}` : ""),
  );
  if (flag("--plan")) process.exit(0);
  if (!list.length) {
    console.log("explore: no explorer guards what changed — nothing to run (the full check:explore before a milestone)");
    process.exit(0);
  }
  // (the register and the folder agree: an explorer not registered would never be selected by a change — said, not run silently)
  const onDisk = readdirSync(join(ROOT, "tests/verify")).filter((f) => f.endsWith(".test.ts"));
  const missing = onDisk.filter((f) => !EXPLORERS.some((e) => e.file === f));
  if (missing.length) console.log(`explore: ⚠ not in src/verify/explorers.ts: ${missing.join(", ")} (tests/verify-register.test.ts fails)`);
  const junit = join(tmpdir(), `kerr-explore-${process.pid}.xml`);
  const t0 = Date.now();
  const proc = Bun.spawn(["bun", "test", ...list.map((e) => `tests/verify/${e.file}`), "--reporter=junit", `--reporter-outfile=${junit}`], {
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await proc.exited;
  const at = new Date().toISOString();
  const rev = Bun.spawnSync(["git", "rev-parse", "--short=9", "HEAD"], { cwd: ROOT }).stdout.toString().trim();
  const dirty = Bun.spawnSync(["git", "status", "--porcelain", "--untracked-files=no"], { cwd: ROOT }).stdout.toString().trim()
    ? "+changes"
    : "";
  const results = existsSync(junit) ? parseJunit(readFileSync(junit, "utf8"), at, rev + dirty) : [];
  const L = readLast();
  for (const r of results) L.files[r.file] = r;
  const tests = results.reduce((s, r) => s + r.tests, 0);
  const failures = results.reduce((s, r) => s + r.failures, 0);
  const time = Math.round((Date.now() - t0) / 1000);
  if (full) L.full = { at, rev: rev + dirty, files: results.length, tests, failures, time };
  writeFileSync(join(ROOT, LAST), `${JSON.stringify(L, null, 1)}\n`);
  mkdirSync(join(ROOT, RUNS), { recursive: true });
  writeFileSync(
    join(ROOT, RUNS, `explore-${at.replace(/[:.]/g, "-")}.json`),
    JSON.stringify({ at, rev: rev + dirty, full, code, results }, null, 1),
  );
  // (each file's result as bun's console prints a test's — `(pass) name [t s]` under its file —: the dashboard's log parser counts
  // them; bun itself prints no passing test when an agent runs it)
  console.log(
    `\nexplore: by file\n${results
      .map(
        (r) =>
          `tests/verify/${r.file}:\n(${r.failures ? "fail" : "pass"}) ${r.file.replace(/\.test\.ts$/, "")} — ${r.tests - r.failures - r.skipped}/${r.tests} tests [${r.time.toFixed(2)}s]`,
      )
      .join("\n")}\n`,
  );
  console.log(
    `explore: ${results.length} file(s), ${tests} test(s), ${failures} failure(s), ${fmt(time)} — ${code === 0 ? "proved" : "NOT proved"}` +
      results
        .filter((r) => r.failures)
        .map((r) => `\n  ✗ ${r.file}: ${r.failed.map((f) => f.name).join(" · ")}`)
        .join("") +
      `\n  kept: ${LAST}`,
  );
  process.exit(code);
}

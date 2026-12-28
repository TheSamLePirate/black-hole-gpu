#!/usr/bin/env bun
// The behaviour's proofs run (docs/VERIFICATION-FORMELLE.md, docs/PLAN-VERIFICATION-REELLE.md): the explorers of tests/verify/ —
// the REAL game's code driven through every sequence of its actions, judged by its invariants —, every one or those a change
// touches, their result kept.
//
//   bun run check:explore                      every explorer, the files side by side (--parallel): the proof before a milestone
//   bun run check:impact                       the explorers whose inputs changed since their last proof (below), or never proved
//   bun scripts/explore.ts formation-explore aar-law        … named ones (a file's name, with or without .test.ts)
//   bun scripts/explore.ts --plan [--impact …]              what would run, and its time — nothing run
//   bun scripts/explore.ts --fresh [--base <rev>]           the pre-push's check: the explorers the commits touch are proved on
//                                                           exactly this code (their inputs' digest), passing — else exit 1
//   … --coverage                                            the lines the explorers execute, kept (explore-coverage.json)
//   … --serial                                              one file after another (the old way; a timing's reference)
//
// An explorer's inputs: the files its guards take (src/verify/explorers.ts), its test file and the helpers of tests/verify/ it
// imports. Their digest (sha1 over paths and contents, the repository's files — tracked or new, not ignored) is kept with its
// result: the proof holds while the digest is the same — on any machine, at the very revision pushed (the pre-push checks a
// worktree of it). bun test's own output streams as it goes (the dashboard's Live view reads it); its JUnit report is read after,
// each file's result merged into docs/progress/verification/explore-last.json (committed with the lot), the run kept in
// remote-results/proofs/. Exit: bun test's (1 on any failure).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { EXPLORERS, type ExplorerEntry, guardMatches, impactedExplorers } from "../src/verify/explorers";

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
  /** its inputs' digest when it ran (inputsOf, digestOf), and how many files */
  digest?: string;
  inputs?: number;
}
export interface ExploreLast {
  /** the last complete run (every explorer) */
  full: { at: string; rev: string; files: number; tests: number; failures: number; time: number; workers?: number } | null;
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

/** The repository's files a digest reads: tracked or new, not ignored (git's own list). */
export function listFiles(root = ROOT): string[] {
  return Bun.spawnSync(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard", "src", "server", "tests/verify", "docs/progress/verification"],
    {
      cwd: root,
    },
  )
    .stdout.toString()
    .split("\n")
    .filter((f) => f && existsSync(join(root, f)));
}

/** The helpers of tests/verify/ an explorer imports, followed through one another (its worlds, the engine). */
function helpersOf(file: string, root: string): Set<string> {
  const seen = new Set<string>();
  const t = new Bun.Transpiler({ loader: "ts" });
  const walk = (f: string) => {
    const p = join(root, "tests/verify", f);
    if (!existsSync(p)) return;
    for (const i of t.scanImports(readFileSync(p, "utf8"))) {
      if (!i.path.startsWith("./")) continue;
      const h = `${i.path.slice(2).replace(/\.ts$/, "")}.ts`;
      if (seen.has(h)) continue;
      seen.add(h);
      walk(h);
    }
  };
  walk(file);
  return new Set([...seen].map((h) => `tests/verify/${h}`));
}

/** An explorer's inputs: what its guards take, its test file, its helpers. */
export function inputsOf(e: ExplorerEntry, root = ROOT, listing = listFiles(root)): string[] {
  const helpers = helpersOf(e.file, root);
  return listing.filter((f) => f === `tests/verify/${e.file}` || helpers.has(f) || e.guards.some((g) => guardMatches(g, f))).sort();
}

/** The inputs' digest: sha1 over each path and its content. */
export function digestOf(files: readonly string[], root = ROOT): string {
  const h = new Bun.CryptoHasher("sha1");
  for (const f of files) {
    h.update(f);
    h.update("\0");
    h.update(readFileSync(join(root, f)));
    h.update("\0");
  }
  return h.digest("hex").slice(0, 16);
}

/** Why each explorer's last proof does not hold on the code now (none: it holds) — never proved, failing, or its inputs changed. */
export function staleness(root = ROOT, last = readLast(root), list: readonly ExplorerEntry[] = EXPLORERS): Map<string, string> {
  const listing = listFiles(root);
  const out = new Map<string, string>();
  for (const e of list) {
    const r = last.files[e.file];
    if (!r) out.set(e.file, "never proved");
    else if (r.failures) out.set(e.file, `failing (${r.failures} test(s))`);
    else if (!r.digest) out.set(e.file, "proved before the digests (9 Dec 2026)");
    else {
      const files = inputsOf(e, root, listing);
      const d = digestOf(files, root);
      if (d !== r.digest) out.set(e.file, `its inputs changed (${files.length} files now, ${r.inputs ?? "?"} then)`);
    }
  }
  return out;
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

export const readLast = (root = ROOT): ExploreLast => {
  try {
    return JSON.parse(readFileSync(join(root, LAST), "utf8")) as ExploreLast;
  } catch {
    return { full: null, files: {} };
  }
};

/** A run's estimate from the last results [s] (an explorer never run: 50 s — the full run, ≈ 25 min for 31 files on the M1 Max, 9 Dec 2026). */
export const estimateOf = (list: readonly ExplorerEntry[], last = readLast()) =>
  list.reduce((s, e) => s + (last.files[e.file]?.time ?? 50), 0);

const fmt = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);

export const COVERAGE = "docs/progress/verification/explore-coverage.json";
/** The lines the explorers execute, per file of src/ (bun's lcov): found (lf) and hit (lh). */
export interface ExploreCoverage {
  at: string;
  rev: string;
  files: Record<string, { lf: number; lh: number }>;
}
export function parseLcov(text: string): Record<string, { lf: number; lh: number }> {
  const out: Record<string, { lf: number; lh: number }> = {};
  let cur: string | null = null;
  for (const l of text.split("\n")) {
    if (l.startsWith("SF:")) cur = l.slice(3).replace(/^.*?\b(src\/)/, "$1");
    else if (cur && l.startsWith("LF:")) out[cur] = { lf: Number(l.slice(3)), lh: out[cur]?.lh ?? 0 };
    else if (cur && l.startsWith("LH:")) out[cur] = { lf: out[cur]?.lf ?? 0, lh: Number(l.slice(3)) };
    else if (l === "end_of_record") cur = null;
  }
  // (src/ only: the tests' own files are not what is proved)
  for (const k of Object.keys(out)) if (!k.startsWith("src/")) delete out[k];
  return out;
}

// (its usage, nothing run: « --help » used to start every explorer)
if (import.meta.main && process.argv.includes("--help")) {
  console.log(
    (await Bun.file(import.meta.path).text())
      .split("\n")
      .filter((l) => /^\/\/ {3}(bun|…) /.test(l))
      .join("\n"),
  );
  process.exit(0);
}
if (import.meta.main) {
  const args = process.argv.slice(2);
  const flag = (k: string) => args.includes(k);
  const bi = args.indexOf("--base");
  const base = bi >= 0 ? (args[bi + 1] ?? null) : null;
  const names = args.filter((a, i) => !a.startsWith("--") && !(bi >= 0 && i === bi + 1));

  // ---- the pre-push's check: the explorers the commits touch, proved on exactly this code
  if (flag("--fresh")) {
    const range = base ? `${base}..HEAD` : "HEAD~1..HEAD";
    const diff = Bun.spawnSync(["git", "diff", "--name-only", range], { cwd: ROOT }).stdout.toString().split("\n").filter(Boolean);
    const touched = impactedExplorers(diff, importsOf);
    if (!touched.length) {
      console.log(`explore --fresh: no explorer guards what ${range} changes`);
      process.exit(0);
    }
    const stale = staleness(ROOT, readLast(), touched);
    if (!stale.size) {
      console.log(`explore --fresh: the ${touched.length} explorer(s) ${range} touches are proved on this very code`);
      process.exit(0);
    }
    console.log(`explore --fresh: ${stale.size} of the ${touched.length} explorer(s) ${range} touches not proved on this code:`);
    for (const [f, why] of stale) console.log(`  ✗ ${f.replace(/\.test\.ts$/, "")} — ${why}`);
    console.log(
      `  → bun run check:impact, then commit ${LAST} with the lot (KERR_SKIP_PROOFS=1 git push: an emergency, said aloud — the CI runs them)`,
    );
    process.exit(process.env.KERR_SKIP_PROOFS === "1" ? 0 : 1);
  }

  const last = readLast();
  const stale = flag("--impact") ? staleness(ROOT, last) : null;
  const list = names.length ? named(names) : stale ? EXPLORERS.filter((e) => stale.has(e.file)) : [...EXPLORERS];
  const full = !names.length && !flag("--impact");
  console.log(
    `explore: ${list.length} explorer(s)${full ? " — every one" : ""}, ≈ ${fmt(estimateOf(list, last))} one after another by the last results` +
      (list.length && list.length <= 12
        ? `\n  ${list.map((e) => `${e.file.replace(/\.test\.ts$/, "")}${stale ? ` (${stale.get(e.file)})` : ""}`).join("\n  ")}`
        : ""),
  );
  if (flag("--plan")) process.exit(0);
  if (!list.length) {
    console.log("explore: every explorer's proof holds on the code now — nothing to run (the full check:explore before a milestone)");
    process.exit(0);
  }
  // (the register and the folder agree: an explorer not registered would never be selected by a change — said, not run silently)
  const onDisk = readdirSync(join(ROOT, "tests/verify")).filter((f) => f.endsWith(".test.ts"));
  const missing = onDisk.filter((f) => !EXPLORERS.some((e) => e.file === f));
  if (missing.length) console.log(`explore: ⚠ not in src/verify/explorers.ts: ${missing.join(", ")} (tests/verify-register.test.ts fails)`);
  // (the inputs' digests taken before the run: what the proof is a proof of)
  const listing = listFiles();
  const digests = new Map(
    list.map((e) => {
      const files = inputsOf(e, ROOT, listing);
      return [e.file, { digest: digestOf(files), inputs: files.length }] as const;
    }),
  );
  // (side by side, the longest first so that none starts last: --parallel's workers take the files in this order)
  const order = [...list].sort((a, b) => (last.files[b.file]?.time ?? 50) - (last.files[a.file]?.time ?? 50));
  const workers = flag("--serial") ? 1 : Math.min(Number(process.env.EXPLORE_WORKERS ?? 8), order.length);
  const junit = join(tmpdir(), `kerr-explore-${process.pid}.xml`);
  const covDir = join(tmpdir(), `kerr-explore-cov-${process.pid}`);
  const t0 = Date.now();
  const proc = Bun.spawn(
    [
      "bun",
      "test",
      ...order.map((e) => `tests/verify/${e.file}`),
      ...(workers > 1 ? [`--parallel=${workers}`, "--parallel-delay=0"] : []),
      ...(flag("--coverage") ? ["--coverage", "--coverage-reporter=lcov", `--coverage-dir=${covDir}`] : []),
      "--reporter=junit",
      `--reporter-outfile=${junit}`,
    ],
    { cwd: ROOT, stdout: "inherit", stderr: "inherit" },
  );
  const code = await proc.exited;
  const at = new Date().toISOString();
  const rev = Bun.spawnSync(["git", "rev-parse", "--short=9", "HEAD"], { cwd: ROOT }).stdout.toString().trim();
  const dirty = Bun.spawnSync(["git", "status", "--porcelain", "--untracked-files=no"], { cwd: ROOT }).stdout.toString().trim()
    ? "+changes"
    : "";
  const results = existsSync(junit) ? parseJunit(readFileSync(junit, "utf8"), at, rev + dirty) : [];
  for (const r of results) Object.assign(r, digests.get(r.file));
  const L = readLast();
  for (const r of results) L.files[r.file] = r;
  const tests = results.reduce((s, r) => s + r.tests, 0);
  const failures = results.reduce((s, r) => s + r.failures, 0);
  const time = Math.round((Date.now() - t0) / 1000);
  if (full) L.full = { at, rev: rev + dirty, files: results.length, tests, failures, time, workers };
  writeFileSync(join(ROOT, LAST), `${JSON.stringify(L, null, 1)}\n`);
  if (flag("--coverage") && existsSync(join(covDir, "lcov.info"))) {
    const cov: ExploreCoverage = { at, rev: rev + dirty, files: parseLcov(readFileSync(join(covDir, "lcov.info"), "utf8")) };
    writeFileSync(join(ROOT, COVERAGE), `${JSON.stringify(cov, null, 1)}\n`);
    rmSync(covDir, { recursive: true, force: true });
    console.log(`explore: the lines executed kept in ${COVERAGE} (${Object.keys(cov.files).length} files of src/)`);
  }
  mkdirSync(join(ROOT, RUNS), { recursive: true });
  writeFileSync(
    join(ROOT, RUNS, `explore-${at.replace(/[:.]/g, "-")}.json`),
    JSON.stringify({ at, rev: rev + dirty, full, workers, code, results }, null, 1),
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
    `explore: ${results.length} file(s), ${tests} test(s), ${failures} failure(s), ${fmt(time)} on ${workers} worker(s) — ${code === 0 ? "proved" : "NOT proved"}` +
      results
        .filter((r) => r.failures)
        .map((r) => `\n  ✗ ${r.file}: ${r.failed.map((f) => f.name).join(" · ")}`)
        .join("") +
      `\n  kept: ${LAST}`,
  );
  process.exit(code);
}

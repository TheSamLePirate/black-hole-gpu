#!/usr/bin/env bun
// The unit suite in parts of equal time, one per machine of the CI (.github/workflows/pages.yml, the job « tests »). Before
// 27 Dec 2026 the whole suite ran on one runner, 173 min of tests on its 4 cores: 56 min before each deployment. Bun's own
// `--shard` deals the files by their number, not their time, and an explorer weighs a thousand small tests.
//
//   bun scripts/test-parts.ts 3/8              the 3rd part of 8 run (what follows is given to `bun test`)
//   bun scripts/test-parts.ts 3/8 --list       its files only
//   bun scripts/test-parts.ts 1/4 --explorers  the explorers alone (.github/workflows/proofs.yml)
//   TESTS_LATER='["x-explore.test.ts"]' …      those explorers left out: the change does not touch them (scripts/gate.ts)
//   bun scripts/test-parts.ts --learn          the times read again from main's last green runs (gh); or from their folders, named
//                     … --learn --into <file> <folder>   on the CI, after each green run: written there, kept in its cache for the next one
//   bun scripts/test-parts.ts --seen <folder>  every file dealt is in the reports of one machine (a folder each); else named (exit 1)
//   bun scripts/test-parts.ts --pieces <file>  its long tests run apart, to see whether they stand alone (APART)
//
// The files are Bun's (every *.test.ts of the tree), each in exactly one part (tests/test-parts.test.ts); a file with no known
// time counts for `UNKNOWN`, a new explorer for what explorers take, so a new test needs nothing written here.
//
// The times (1 Jan 2027, docs/PLAN-ORCHESTRATEUR-E2E.md CI1): the table committed was four days old, 20 of the 52 explorers not in it, each
// counted half a second and put in a batch of small files — 212 s for one of them. Each green run now leaves its own times in the CI's cache,
// and the next one deals with them. TEST_TIMES_JSON carries the table: one job reads the cache and hands the SAME text to every machine —
// two machines with two tables would both leave a file to the other. Empty: the committed table, for all of them.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { EXPLORERS } from "../src/verify/explorers";

const ROOT = resolve(import.meta.dir, "..");
const TIMES = "docs/progress/verification/test-times.json";
/** seconds: a file whose time is not known — its imports, mostly */
export const UNKNOWN = 0.5;
/** seconds: under it, a file's time is not worth a line */
const KEPT = 2;
const EXPLORER_FILES = new Set(EXPLORERS.map((e) => `tests/verify/${e.file}`));

/** The times to deal with: an explorer nobody has timed yet counts for the middle one of those known — run alone, never in a batch. */
export function weighed(
  files: readonly string[],
  times: Record<string, number>,
  explorers: ReadonlySet<string> = EXPLORER_FILES,
): Record<string, number> {
  const known = [...explorers].flatMap((f) => (times[f] ? [times[f]] : [])).sort((a, b) => a - b);
  const middle = Math.max(ALONE, known[known.length >> 1] ?? 0);
  const fresh = files.filter((f) => explorers.has(f) && !times[f]);
  return fresh.length ? { ...times, ...Object.fromEntries(fresh.map((f) => [f, middle])) } : times;
}

/** The files `bun test` finds from the root. */
export const testFiles = (root = ROOT) =>
  [...new Bun.Glob("**/*{.test,_test,.spec,_spec}.{ts,tsx,js,jsx,mjs,cjs,mts,cts}").scanSync({ cwd: root })]
    .filter((f) => !/(^|\/)(node_modules|remote-results|_site)\//.test(f))
    .sort();

/** Files that run several processes of their own: what they take from a machine, in times their duration. */
export const HEAVY: Record<string, number> = { "tests/verify/flight-explore.test.ts": 3 };

/** The files dealt in `n` parts: the longest first, each to the part with the least to do; a part's own, the longest first. */
export function deal(files: string[], times: Record<string, number>, n: number): string[][] {
  const of = (f: string) => (times[f] ?? UNKNOWN) * (HEAVY[f] ?? 1);
  const parts = Array.from({ length: n }, () => ({ files: [] as string[], s: 0 }));
  for (const f of [...files].sort((a, b) => of(b) - of(a) || (a < b ? -1 : 1))) {
    const p = parts.reduce((least, x) => (x.s < least.s ? x : least));
    p.files.push(f);
    p.s += of(f);
  }
  return parts.map((p) => p.files);
}

/** [s]: a file this long is run by itself; the shorter ones by batches of about as much */
export const ALONE = 20;

/**
 * Files whose tests do not know each other: their long tests are run apart, side by side. A file enters here once its pieces have passed
 * alone (`bun scripts/test-parts.ts --pieces <file>`).
 */
export const APART = new Set<string>([
  "tests/a320-approach-join.test.ts",
  "tests/a320-published-arrival.test.ts",
  "tests/entry.test.ts",
  "tests/shuttle-auto.test.ts",
  "tests/shuttle-docking.test.ts",
  "tests/shuttle-return.test.ts",
  "tests/shuttle-school.test.ts",

  "tests/verify/drone-explore.test.ts",
  "tests/verify/flight-orders-explore.test.ts",
  "tests/verify/heli-explore.test.ts",
  "tests/verify/orbiter-explore.test.ts",
  "tests/verify/shuttle-arm-explore.test.ts",
  "tests/verify/shuttle-dock-explore.test.ts",
]);

/**
 * Long tests that a later one of their file judges: never run apart from it. drone-explore's coverage reads the steps DSIM-1…5 walked —
 * cut from them, it failed on the CI's trial of 28 Dec 2026 (run 52352942678); every other file explored the same states as whole.
 */
export const TOGETHER: Record<string, RegExp> = { "tests/verify/drone-explore.test.ts": /^DSIM-1…5/ };

/** What a worker runs: files, or one file's tests picked by name (`-t`). */
export interface Run {
  files: string[];
  only?: string;
  /** [s], as far as known */
  s: number;
}

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** The filter that runs one test by its name. */
const onlyOf = (name: string) => `(?:^| )${literal(name)}$`;

/**
 * A file's long tests each in its run, then all the others — those not known yet among them: the last run takes whatever the first do not
 * name, so a test added or renamed is never lost. Two tests of one name go together.
 */
export function pieces(file: string, tests: Record<string, number>, whole: number): Run[] {
  const long = Object.entries(tests)
    .filter(([name]) => !TOGETHER[file]?.test(name))
    .sort((a, b) => b[1] - a[1]);
  if (!long.length) return [{ files: [file], s: whole }];
  const rest = Math.max(1, whole - long.reduce((s, [, t]) => s + t, 0));
  return [
    ...long.map(([name, s]) => ({ files: [file], only: onlyOf(name), s })),
    { files: [file], only: `^(?!(?:.* )?(?:${long.map(([name]) => literal(name)).join("|")})$)`, s: rest },
  ];
}

/**
 * A machine's part as the runs its workers take one after the other, the longest first. Bun's own --parallel starts the files by name:
 * the longest of all, `verify/shuttle-…`, began last and ended alone — 16 min on that machine, 7 to 12 on the seven others (28 Dec 2026).
 */
export function runsOf(files: string[], times: Record<string, number>, tests: Record<string, Record<string, number>> = {}): Run[] {
  const of = (f: string) => times[f] ?? UNKNOWN;
  const sorted = [...files].sort((a, b) => of(b) - of(a) || (a < b ? -1 : 1));
  const out: Run[] = sorted.filter((f) => of(f) >= ALONE).flatMap((f) => pieces(f, APART.has(f) ? (tests[f] ?? {}) : {}, of(f)));
  let batch: Run | null = null;
  for (const f of sorted.filter((x) => of(x) < ALONE)) {
    if (!batch || batch.s + of(f) > ALONE) out.push((batch = { files: [], s: 0 }));
    batch.files.push(f);
    batch.s += of(f);
  }
  return out.sort((a, b) => b.s - a.s);
}

/** What a stream says, as it comes. */
function heard(stream: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder();
  let text = "";
  const over = (async () => {
    const reader = stream.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) text += decoder.decode(r.value, { stream: true });
  })();
  return { over, text: () => text };
}

type Asked = Pick<Run, "files" | "only"> & Partial<Pick<Run, "s">>;

/**
 * [s] A run longer than this is hung: three times its known time, 15 min at least (a file whose time is not known yet has them). A test's own
 * limit does not always end it — a loop that never yields, a child process that never answers —: on 30 Dec 2026 flight-explore held the
 * site's deployment 45 min without a word, its log unreadable until the end (run 52844502055; the same commit's proofs took 575 s).
 */
export const LEAST_LIMIT = 900;
export const limitOf = (run: Asked): number => Math.max(LEAST_LIMIT, 3 * (run.s ?? 0));

/** A run that passed: what it ran, and its process's time from start to end [s]. */
export interface Took {
  files: string[];
  only?: string;
  s: number;
}

/** The runs done by `workers` at a time, in their order; the output of each said whole at its end, or once it is ended for being hung.
 *  Those that failed. */
export async function runAll(
  runs: Asked[],
  flags: string[],
  workers: number,
  cwd = ROOT,
  limit: (r: Asked) => number = limitOf,
): Promise<Asked[]> {
  const failed: Asked[] = [];
  const took: Took[] = [];
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < runs.length) {
      const i = next++;
      const t0 = performance.now();
      // (each file in its own world, as under --parallel: --parallel=1 is that, one at a time; its own report)
      const own = flags.map((a) =>
        a === "--parallel" ? "--parallel=1" : a.startsWith("--reporter-outfile=") ? a.replace(/(\.xml)?$/, `-${i + 1}.xml`) : a,
      );
      // (« ./ »: a path, not a filter — a filter would take every file whose name contains it)
      const { files, only } = runs[i]!;
      const what = (files.length === 1 ? files[0] : `${files.length} files from ${files[0]}`) + (only ? ` -t '${only}'` : "");
      // (said as it starts too: a job cancelled halfway says what was running)
      console.log(`▶ ${i + 1}/${runs.length} ${what}`);
      // (a group of its own: a hung run is ended with all it started)
      const p = Bun.spawn(["bun", "test", ...own, ...(only ? ["-t", only] : []), ...files.map((f) => `./${f}`)], {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
        // (the table handed to this machine deals its files; the tests judge the committed one, here as everywhere)
        env: { ...process.env, TEST_TIMES_JSON: undefined },
      });
      const end = () => {
        try {
          process.kill(-p.pid, "SIGKILL");
        } catch {
          // (gone)
        }
      };
      process.on("exit", end);
      const s = limit(runs[i]!);
      let hung = false;
      const guard = setTimeout(() => {
        hung = true;
        end();
      }, s * 1000);
      // (what it said until then is kept; a child that outlives it with its output open does not hold the run)
      const said1 = heard(p.stdout);
      const said2 = heard(p.stderr);
      const code0 = await p.exited;
      clearTimeout(guard);
      const quiet = await Promise.race([Promise.all([said1.over, said2.over]).then(() => true), Bun.sleep(10_000).then(() => false)]);
      if (!quiet) end();
      process.off("exit", end);
      const out = said1.text();
      const err =
        said2.text() +
        (hung ? `\n(fail) ${what} — hung: ended after ${s} s (scripts/test-parts.ts limitOf), what it had said is above\n` : "");
      const exit = hung ? 1 : code0;
      // (a test of that name no longer there: it is in the file's last run, under its new one)
      const gone = !!only && /matched 0 tests/.test(out + err) && !/^\(fail\)|^# Unhandled/m.test(out + err);
      const code = gone ? 0 : exit;
      if (code) failed.push(runs[i]!);
      else took[i] = { files, ...(only ? { only } : {}), s: Math.round((performance.now() - t0) / 100) / 10 };
      console.log(
        `\n──── ${++done}/${runs.length} ${code ? "✗" : "✓"} ${what}, ${((performance.now() - t0) / 1000).toFixed(0)} s\n${out}${err}`,
      );
      if (code) for (const l of new Set(`${out}\n${err}`.match(/^\(fail\) .*$/gm) ?? [])) said.push(l);
    }
  };
  const said: string[] = [];
  await Promise.all(Array.from({ length: Math.min(workers, runs.length) }, worker));
  // (beside its junit reports, what each process took from start to end: they leave out a file's imports and preparation)
  const report = flags.find((a) => a.startsWith("--reporter-outfile="))?.slice("--reporter-outfile=".length);
  if (report) writeFileSync(resolve(cwd, report.replace(/(\.xml)?$/, "-runs.json")), JSON.stringify(took));
  if (failed.length)
    console.log(`\n${failed.length} of ${runs.length} runs failed:\n${said.join("\n") || failed.flatMap((r) => r.files).join("\n")}`);
  return failed;
}

/** The files to deal: all of them but the explorers left for later, or the explorers alone. Only an explorer can be left for later. */
export function chosen(files: string[], o: { explorers?: boolean; later?: string } = {}): string[] {
  if (o.explorers) return files.filter((f) => EXPLORER_FILES.has(f));
  const later = new Set((o.later ? (JSON.parse(o.later) as string[]) : []).map((f) => `tests/verify/${f}`));
  return files.filter((f) => !(EXPLORER_FILES.has(f) && later.has(f)));
}

export interface Table {
  seconds: Record<string, number>;
  longest: Record<string, number>;
  tests: Record<string, Record<string, number>>;
}

/** A table read: what is not a time is left out — a table may be wrong, never a reason not to run. */
export function tableOf(text: string): Table {
  const times = (r: unknown) =>
    Object.fromEntries(
      Object.entries(r && typeof r === "object" ? r : {}).filter(([, s]) => Number.isFinite(s) && (s as number) > 0),
    ) as Record<string, number>;
  let t: Partial<Record<keyof Table, unknown>> = {};
  try {
    t = JSON.parse(text) ?? {};
  } catch {
    // (none then)
  }
  return {
    seconds: times(t.seconds),
    longest: times(t.longest),
    tests: Object.fromEntries(Object.entries(t.tests && typeof t.tests === "object" ? t.tests : {}).map(([f, r]) => [f, times(r)])),
  };
}

/** The times to go by: those handed to this machine (TEST_TIMES_JSON), else the committed table. */
export const table = (): Table =>
  tableOf(process.env.TEST_TIMES_JSON || (existsSync(join(ROOT, TIMES)) ? readFileSync(join(ROOT, TIMES), "utf8") : "{}"));

export const knownTimes = (): Record<string, number> => table().seconds;

/** The long tests of the files run apart (APART), by name [s], the last time the CI's reports were read. */
export const longTests = (): Record<string, Record<string, number>> => table().tests;

/** The seconds of the longest test of each file, the last time the CI's reports were read. */
export const longestTests = (): Record<string, number> => table().longest;

const plain = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e]!);

/** A junit report's tests: the seconds of each, by file and by name (two of one name together), added to `into`. */
export function testTimes(xml: string, into: Record<string, Record<string, number>> = {}): Record<string, Record<string, number>> {
  for (const [, attrs] of xml.matchAll(/<testcase\b([^>]*)>/g)) {
    const a = (k: string) => plain(new RegExp(` ${k}="([^"]*)"`).exec(attrs!)?.[1] ?? "");
    if (!a("file")) continue;
    const by = (into[a("file")] ??= {});
    by[a("name")] = (by[a("name")] ?? 0) + Number(a("time") || 0);
  }
  return into;
}

export interface Reports {
  tests: Record<string, Record<string, number>>;
  /** each process that passed, with the sum of its tests' times by file */
  runs: (Took & { by: Record<string, number> })[];
}

/** One run's reports put together (a file's tests may be in several), and its processes' times where it left them (`-runs.json`). */
export function reportsOf(dir: string): Reports {
  const out: Reports = { tests: {}, runs: [] };
  for (const f of new Bun.Glob("**/*.xml").scanSync({ cwd: dir })) testTimes(readFileSync(join(dir, f), "utf8"), out.tests);
  for (const f of new Bun.Glob("**/*-runs.json").scanSync({ cwd: dir }))
    for (const [i, r] of (JSON.parse(readFileSync(join(dir, f), "utf8")) as (Took | null)[]).entries()) {
      const xml = join(dir, f.replace(/-runs\.json$/, `-${i + 1}.xml`));
      if (!r || !existsSync(xml)) continue;
      const by = Object.fromEntries(Object.entries(testTimes(readFileSync(xml, "utf8"))).map(([k, t]) => [k, total(t)]));
      out.runs.push({ ...r, by });
    }
  return out;
}

/** The machines' reports, a folder each, against the files that were to run: those in no report, those in two machines'. */
export function astray(dir: string, files: string[]): { lost: string[]; twice: string[] } {
  const by = new Map<string, Set<string>>();
  for (const f of new Bun.Glob("*/**/*.xml").scanSync({ cwd: dir }))
    for (const file of Object.keys(testTimes(readFileSync(join(dir, f), "utf8"))))
      by.set(file, (by.get(file) ?? new Set()).add(f.split("/")[0]!));
  return { lost: files.filter((f) => !by.has(f)), twice: [...by].filter(([, m]) => m.size > 1).map(([f]) => f) };
}

const total = (r: Record<string, number>) => Object.values(r).reduce((x, y) => x + y, 0);

/** The table with what these runs took, the last one's times winning; `read`: the files seen. A file they did not run keeps its own, for as
 *  long as it exists. */
export function learned(before: Table, all: Reports[], here: ReadonlySet<string>): { table: Table; read: number } {
  // (a run no longer proves every explorer — scripts/gate.ts —: the times it does not have are kept, for the files that still exist)
  const still = <T>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([f]) => here.has(f)));
  const t: Table = { seconds: still(before.seconds), longest: still(before.longest), tests: still(before.tests) };
  let read = 0;
  for (const { tests, runs } of all) {
    // (what a process took over its tests' own times — its start, its imports —: shared by its files)
    const over: Record<string, number> = {};
    const piece: Record<string, Record<string, number>> = {};
    for (const r of runs) {
      const more = Math.max(0, r.s - total(r.by)) / r.files.length;
      for (const f of r.files) over[f] = (over[f] ?? 0) + more;
      if (r.only) for (const f of r.files) (piece[f] ??= {})[r.only] = r.s;
    }
    for (const [file, by] of Object.entries(tests)) {
      if (!here.has(file)) continue;
      for (const r of [t.seconds, t.longest, t.tests]) delete r[file];
      const s = total(by) + (over[file] ?? 0);
      if (s < KEPT) continue;
      t.seconds[file] = Math.round(s);
      t.longest[file] = Math.round(Math.max(...Object.values(by)));
      const long = Object.entries(by).filter(([, x]) => x >= ALONE);
      if (APART.has(file) && long.length)
        t.tests[file] = Object.fromEntries(long.map(([name, x]) => [name, Math.round(piece[file]?.[onlyOf(name)] ?? x)]));
      read++;
    }
  }
  return { table: t, read };
}

/** The reports of main's last green runs, brought by gh: the proofs first (every explorer), then the site's (its times win). */
function lastRuns(): string[] {
  const gh = (...args: string[]) => {
    const p = Bun.spawnSync(["gh", ...args], { cwd: ROOT, stdout: "pipe", stderr: "inherit" });
    if (p.exitCode) throw new Error(`gh ${args.join(" ")}: exit ${p.exitCode}`);
    return p.stdout.toString().trim();
  };
  return ["proofs.yml", "pages.yml"].flatMap((w) => {
    const id = gh(
      "run",
      "list",
      "--workflow",
      w,
      "--branch",
      "main",
      "--status",
      "success",
      "--limit",
      "1",
      "--json",
      "databaseId",
      "-q",
      ".[0].databaseId",
    );
    if (!id) return [];
    const dir = mkdtempSync(join(tmpdir(), "junit-"));
    gh("run", "download", id, "-p", "junit-*", "-D", dir);
    return [dir];
  });
}

if (import.meta.main) {
  const [first, ...given] = process.argv.slice(2);
  const explorers = given.includes("--explorers");
  const rest = given.filter((a) => a !== "--explorers");
  if (first === "--learn") {
    const at = rest.indexOf("--into");
    const into = at < 0 ? join(ROOT, TIMES) : resolve(rest.splice(at, 2)[1]!);
    const dirs = rest.length ? rest.map((d) => resolve(d)) : lastRuns();
    // (on the CI: what its cache had, else the committed table)
    const before = tableOf(readFileSync(existsSync(into) ? into : join(ROOT, TIMES), "utf8"));
    const { table: t, read } = learned(before, dirs.map(reportsOf), new Set(testFiles()));
    if (!read) throw new Error(`no junit file with a time in ${dirs.join(", ")}`);
    const byTime = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).sort((a, b) => b[1] - a[1]));
    writeFileSync(
      into,
      `${JSON.stringify({ note: "scripts/test-parts.ts --learn", date: new Date().toISOString(), seconds: byTime(t.seconds), longest: byTime(t.longest), tests: t.tests }, null, 1)}\n`,
    );
    console.log(`${Object.keys(t.seconds).length} files of ${KEPT} s and more → ${into}`);
    process.exit(0);
  }
  if (first === "--seen") {
    const files = chosen(testFiles(), { explorers, later: process.env.TESTS_LATER });
    const { lost, twice } = astray(resolve(rest[0]!), files);
    if (lost.length) console.log(`in no report, run by no machine:\n${lost.join("\n")}`);
    if (twice.length) console.log(`run by two machines:\n${twice.join("\n")}`);
    if (!lost.length && !twice.length) console.log(`${files.length} files, each in one machine's report`);
    process.exit(lost.length || twice.length ? 1 : 0);
  }
  if (first === "--pieces") {
    // (a file tried apart, before it enters APART: --pieces <file> <its long tests' shortest time, 20 s by default>)
    const file = rest[0]!;
    const xml = join(mkdtempSync(join(tmpdir(), "pieces-")), "whole.xml");
    const known = longTests()[file];
    if (!known) {
      console.log(`${file}: its tests timed first, whole`);
      await runAll([{ files: [file] }], ["--parallel", "--timeout", "1800000", "--reporter=junit", `--reporter-outfile=${xml}`], 1);
    }
    const by = known ?? testTimes(readFileSync(xml.replace(".xml", "-1.xml"), "utf8"))[file] ?? {};
    const long = Object.fromEntries(Object.entries(by).filter(([, t]) => t >= Number(rest[1] ?? ALONE)));
    const runs = pieces(
      file,
      long,
      Object.values(by).reduce((x, y) => x + y, 0),
    );
    process.exit((await runAll(runs, ["--parallel", "--timeout", "1800000"], 4)).length ? 1 : 0);
  }
  const [k, n] = (first ?? "").split("/").map(Number) as [number, number];
  if (!(k >= 1 && k <= n)) throw new Error("bun scripts/test-parts.ts <k>/<n> [bun test's flags]");
  const every = chosen(testFiles(), { explorers, later: process.env.TESTS_LATER });
  const times = weighed(every, knownTimes());
  const files = deal(every, times, n)[k - 1]!;
  const s = files.reduce((a, f) => a + (times[f] ?? UNKNOWN), 0);
  console.log(
    `part ${k}/${n}: ${files.length} files, ${(s / 60).toFixed(1)} min of tests, the longest ${files[0]} (${times[files[0]!] ?? "?"} s)`,
  );
  if (rest.includes("--list")) {
    for (const f of files) console.log(`  ${f}`);
    process.exit(0);
  }
  const failed = await runAll(runsOf(files, times, longTests()), rest, cpus().length);
  process.exitCode = failed.length ? 1 : 0;
}

#!/usr/bin/env bun
// The unit tests a push must pass here, before the CI: the guards (an inventory, a catalogue, a dictionary — seconds, and half of the
// CI's red runs from 14 Nov to 28 Dec 2026: 90 of 232 failed on guards alone, docs/PLAN-VERIFICATION-RAPIDE.md) and the tests nearest
// to what changed, in the CI's own mode (`--parallel`: a module that awaits at its top passed without it, and broke main on 28 Dec).
//
//   bun scripts/push-tests.ts --base origin/main     the guards, and the tests the commits since then (and the working tree) touch
//   bun scripts/push-tests.ts --guards               the guards alone (the CI's first step)
//   … --list                                         what would run, nothing run
//   … --budget <s>                                   the touched tests' share, in the CI's seconds (default 120)
//
// What is touched: a test file changed; then those whose imports reach a changed file, the nearest first. The budget cuts the list —
// said, never silent —: the whole suite and the explorers stay the CI's (scripts/gate.ts); `bun run check:impact` runs those here.
import { existsSync, readFileSync, statSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { dropGitEnv } from "./lib/git-env";
import { knownTimes, testFiles, UNKNOWN } from "./test-parts";
import { afterMeasure } from "./lib/calm";

const ROOT = resolve(import.meta.dir, "..");
const BUDGET = 120;

/** The guards: what they read is the repository's text, so any change may break them. */
export const GUARDS = [
  // (it reads the build as text and imports nothing: never « touched » by the worker added that broke main on 30 Dec 2026)
  "tests/build-entries.test.ts",
  "tests/bun-version.test.ts",
  "tests/flight-clock.test.ts",
  "tests/gate.test.ts",
  "tests/git-env.test.ts",
  "tests/heli-both.test.ts",
  "tests/i18n.test.ts",
  "tests/knobs.test.ts",
  "tests/mutate.test.ts",
  "tests/netmatch-classes.test.ts",
  "tests/win-heat.test.ts",
  "tests/pre-push.test.ts",
  "tests/push-tests.test.ts",
  "tests/rooms-deploy.test.ts",
  "tests/sound-console.test.ts",
  "tests/tars-tools.test.ts",
  "tests/test-parts.test.ts",
  "tests/test-limits.test.ts",
  "tests/title-credits.test.ts",
  "tests/verify-register.test.ts",
  "tests/e2e-banner-guard.test.ts",
  "tests/e2e-catalogue.test.ts",
  "tests/e2e-emit.test.ts",
  "tests/e2e-flight-guard.test.ts",
  "tests/e2e-honesty.test.ts",
  "tests/e2e-skip.test.ts",
  "tests/e2e-ui-guard.test.ts",
  "tests/e2e-waits.test.ts",
];

const ts = new Bun.Transpiler({ loader: "ts" });
const tsx = new Bun.Transpiler({ loader: "tsx" });

/** The repository's files a file imports (read as text or as a file too: a shader, a table). */
export function importsOf(file: string, root = ROOT): string[] {
  if (!/\.tsx?$/.test(file)) return [];
  let found: string[];
  try {
    found = (file.endsWith("x") ? tsx : ts).scanImports(readFileSync(join(root, file), "utf8")).map((i) => i.path);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const p of found) {
    if (!p.startsWith(".")) continue;
    const at = resolve(root, dirname(file), p);
    const hit = [at, `${at}.ts`, `${at}.tsx`, `${at}/index.ts`].find((c) => existsSync(c) && statSync(c).isFile());
    if (hit) out.push(relative(root, hit));
  }
  return out;
}

/** How many imports away each file is from the changed ones (0: changed itself), walked against the imports. */
export function distances(files: string[], changed: string[], importsFrom: (file: string) => string[]): Map<string, number> {
  const readers = new Map<string, string[]>();
  const seen = new Set<string>();
  const stack = [...files];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const i of importsFrom(f)) {
      const r = readers.get(i);
      if (r) r.push(f);
      else readers.set(i, [f]);
      stack.push(i);
    }
  }
  const far = new Map(changed.map((f) => [f, 0]));
  let front = [...changed];
  for (let d = 1; front.length; d++) {
    const next: string[] = [];
    for (const f of front)
      for (const r of readers.get(f) ?? [])
        if (!far.has(r)) {
          far.set(r, d);
          next.push(r);
        }
    front = next;
  }
  return far;
}

/** The touched tests kept: the nearest first, then the shortest, while the budget holds; the rest named. */
export function pick(far: Map<string, number>, tests: string[], times: Record<string, number>, budget: number) {
  const of = (f: string) => times[f] ?? UNKNOWN;
  const touched = tests.filter((f) => far.has(f)).sort((a, b) => far.get(a)! - far.get(b)! || of(a) - of(b) || (a < b ? -1 : 1));
  const kept: string[] = [];
  const left: string[] = [];
  let s = 0;
  for (const f of touched) {
    if (s + of(f) > budget) left.push(f);
    else {
      kept.push(f);
      s += of(f);
    }
  }
  return { kept, left, s };
}

const git = (args: string[], root: string) =>
  Bun.spawnSync(["git", ...args], { cwd: root })
    .stdout.toString()
    .split("\n")
    .filter(Boolean);

/** The files changed since a revision: its commits', and the working tree's. */
const changedSince = (base: string, root: string) => [
  ...new Set([
    ...git(["diff", "--name-only", `${base}...HEAD`], root),
    ...git(["diff", "--name-only", "HEAD"], root),
    ...git(["ls-files", "--others", "--exclude-standard"], root),
  ]),
];

/** What a push runs: the guards, and the touched tests within the budget. */
export function plan(changed: string[], root = ROOT, budget = BUDGET) {
  const files = testFiles(root);
  // (an explorer is proved by the CI, or here by `check:impact`; an e2e file changed is loaded — it skips without E2E=1 —, one only
  // touched is not: its import says nothing its own test does not)
  const own = (f: string) => !/-explore\.test\.ts$/.test(f) && !GUARDS.includes(f);
  const e2e = (f: string) => /\.e2e\.test\.ts$/.test(f);
  const memo = new Map<string, string[]>();
  const from = (f: string) => {
    let r = memo.get(f);
    if (!r) memo.set(f, (r = importsOf(f, root)));
    return r;
  };
  const tests = files.filter((f) => own(f) && (!e2e(f) || changed.includes(f)));
  const far = distances(tests, changed, from);
  return { guards: GUARDS.filter((f) => files.includes(f)), ...pick(far, tests, knownTimes(), budget) };
}

/** The files whose only failures are time limits; null as soon as one failure is something else (or nothing says what failed). */
export function onlyTimedOut(output: string): string[] | null {
  const files = new Set<string>();
  let file = "";
  const lines = output.split("\n");
  for (const [i, l] of lines.entries()) {
    // (bun says the failures a second time at the end; a broken import is no time limit)
    if (/^\d+ tests? failed:$/.test(l.trim())) break;
    if (/^# Unhandled error/.test(l)) return null;
    file = /^(\S+\.test\.ts):$/.exec(l)?.[1] ?? file;
    if (!/^\(fail\) /.test(l)) continue;
    if (!/timed out after/.test(lines[i + 1] ?? "")) return null;
    files.add(file);
  }
  return files.size ? [...files] : null;
}

/** `bun test` on these files, its output shown and kept. */
async function runFiles(files: string[], workers: number): Promise<{ code: number; out: string }> {
  const run = Bun.spawn(["bun", "test", `--parallel=${workers}`, "--timeout", "120000", "--only-failures", ...files.map((f) => `./${f}`)], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, E2E: "" },
  });
  let out = "";
  const pump = async (from: ReadableStream<Uint8Array>, to: NodeJS.WriteStream) => {
    const text = new TextDecoder();
    for await (const c of from as unknown as AsyncIterable<Uint8Array>) {
      const t = text.decode(c, { stream: true });
      out += t;
      to.write(t);
    }
  };
  await Promise.all([pump(run.stdout, process.stdout), pump(run.stderr, process.stderr)]);
  return { code: await run.exited, out };
}

if (import.meta.main) {
  dropGitEnv();
  const args = process.argv.slice(2);
  const after = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const base = after("--base");
  if (!base && !args.includes("--guards")) throw new Error("bun scripts/push-tests.ts --base <rev> | --guards  [--list] [--budget <s>]");
  const changed = base ? changedSince(base, ROOT) : [];
  const p = base ? plan(changed, ROOT, Number(after("--budget") ?? BUDGET)) : { guards: GUARDS, kept: [], left: [], s: 0 };
  console.log(
    `push-tests: ${p.guards.length} guards, ${p.kept.length} tests touched by ${changed.length} changed files (${Math.round(p.s)} s on the CI)` +
      (p.left.length ? `; ${p.left.length} further ones left to the CI` : ""),
  );
  if (args.includes("--list")) {
    for (const f of p.kept) console.log(`  ${f}`);
    for (const f of p.left) console.log(`  (left to the CI) ${f}`);
    process.exit(0);
  }
  await afterMeasure("push-tests");
  // (half the cores: other sessions work on this machine)
  const workers = process.env.CI ? cpus().length : Math.max(2, cpus().length >> 1);
  let r = await runFiles([...p.guards, ...p.kept], workers);
  // (a time limit met on a Mac that other sessions load says nothing of the code: those files once more, one at a time — they must pass)
  const late = r.code ? onlyTimedOut(r.out) : null;
  if (late) {
    console.log(`push-tests: only time limits, no defect found — ${late.join(", ")} again, one at a time`);
    r = await runFiles(late, 1);
  }
  process.exitCode = r.code;
}

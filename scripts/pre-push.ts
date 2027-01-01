// The checks before a push (audit 2026-11-10, QA-01): the CI's fast verifications — Biome, types, the shaders
// compiled by Chrome's WebGPU, the binaries' budget — run on the EXACT revision being pushed, not on the working
// tree. Several sessions share this checkout: another session's unfinished file must neither fail nor pass a push
// that does not contain it. Each pushed commit is checked out alone (a detached worktree in the temporary
// directory, its LFS binaries cloned from the checkout's own store), the checkout's node_modules lent.
//
//   git push                                   (.githooks/pre-push runs it: git config core.hooksPath — bun run hooks)
//   bun scripts/pre-push.ts --rev <sha>        (by hand: one revision, against origin/main)
//   KERR_SKIP_CHECKS=1 git push                (an emergency: said aloud, the CI still judges)
//
// The whole suite is left to the CI; the guards and the tests nearest to the change run here since 28 Dec 2026 (scripts/push-tests.ts:
// half of the CI's 232 red runs of the six weeks before were a guard or Biome). Exit 1 on any failure, every failing check's whole
// output printed, and their names on the last line. The explorers are proved by
// the CI since 28 Dec 2026 (Sam: docs/PLAN-VERIFICATION-RAPIDE.md D4), no longer asked of this machine: those the site will wait for are
// named (scripts/gate.ts), and what is red on main said. The proofs' map must hold (scripts/proof-map.ts --check).
import { $ } from "bun";
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { LAB_DIR } from "./lib/chrome-lock";
import { dropGitEnv } from "./lib/git-env";
import { afterMeasure } from "./lib/calm";

const ZERO = /^0+$/;
/** the checkout this script lives in: its node_modules are lent to the revision's worktree */
const HOME = resolve(import.meta.dir, "..");

export interface PushedRef {
  localRef: string;
  localSha: string;
  remoteRef: string;
  remoteSha: string;
}

/** git's pre-push standard input: one line per ref, "<local ref> <local sha> <remote ref> <remote sha>" */
export function parsePushLines(input: string): PushedRef[] {
  const out: PushedRef[] = [];
  for (const line of input.split("\n")) {
    const [localRef, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/);
    if (!localRef || !localSha || !remoteRef || !remoteSha) continue;
    out.push({ localRef, localSha, remoteRef, remoteSha });
  }
  return out;
}

/** the revisions to check (a deletion pushes nothing), each with the base its new binaries are counted from */
export function revisionsToCheck(refs: PushedRef[], fallbackBase: string | undefined): { sha: string; base?: string }[] {
  const seen = new Map<string, string | undefined>();
  for (const r of refs) {
    if (ZERO.test(r.localSha) || seen.has(r.localSha)) continue;
    seen.set(r.localSha, ZERO.test(r.remoteSha) ? fallbackBase : r.remoteSha);
  }
  return [...seen].map(([sha, base]) => ({ sha, base }));
}

interface Check {
  name: string;
  cmd: string[];
}

/** a check's time limit [s]: each takes 2–17 s; one hung 12 minutes asleep, without a child, on 10 Nov (check-repo-size,
 * not reproduced by hand) — a hook that hangs in silence is worse than one that fails saying why */
const LIMIT_S = Number(process.env.KERR_CHECK_LIMIT_S ?? 240);

async function run(c: Check, cwd: string) {
  const t0 = performance.now();
  // (stdin closed: a check never reads the hook's pipe)
  const p = Bun.spawn(c.cmd, {
    cwd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    p.kill();
  }, LIMIT_S * 1000);
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  clearTimeout(timer);
  const note = timedOut ? `\n(stopped after ${LIMIT_S} s — hung; run it by hand: ${c.cmd.join(" ")})` : "";
  return { ...c, code: timedOut ? 124 : code, out: out + err + note, s: (performance.now() - t0) / 1000 };
}

/** the checkout's own tools — never `bunx`: without node_modules it fetched a registry package named "tsc" (5.0.2, no
 * import attributes) and failed every push with parse errors (10 Nov) — and a pre-push hook must not run downloaded code */
const BIN = (tool: string) => join(HOME, "node_modules", ".bin", tool);

/** The revision's LFS binaries put in its worktree, cloned from the checkout's store (no byte copied on APFS): the tests read them. */
function lendBinaries(wt: string): { lent: number; missing: string[] } {
  // (Bun.spawnSync: Bun.$'s buffered commands sometimes never end beside other processes)
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(["git", ...args], { cwd: wt });
    if (!r.success) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString()}`);
    return r.stdout.toString();
  };
  const store = join(git("rev-parse", "--path-format=absolute", "--git-common-dir").trim(), "lfs", "objects");
  const missing: string[] = [];
  let lent = 0;
  for (const line of git("lfs", "ls-files", "--long").split("\n")) {
    const m = /^([0-9a-f]{64}) [*-] (.+)$/.exec(line);
    if (!m) continue;
    const from = join(store, m[1]!.slice(0, 2), m[1]!.slice(2, 4), m[1]!);
    if (!existsSync(from)) missing.push(m[2]!);
    else {
      copyFileSync(from, join(wt, m[2]!), constants.COPYFILE_FICLONE);
      lent++;
    }
  }
  return { lent, missing };
}

/** what tsc knew after the last push that passed (tsconfig.json: incremental — it re-checks what changed, 5 to 15 s for 30; the CI
 *  starts from nothing): lent to the worktree, kept again when it passes */
const TSC = join(LAB_DIR, "pre-push.tsbuildinfo");
const keepTsc = (wt: string) => {
  if (!existsSync(join(wt, ".tsbuildinfo"))) return;
  mkdirSync(LAB_DIR, { recursive: true });
  copyFileSync(join(wt, ".tsbuildinfo"), `${TSC}.${process.pid}`);
  renameSync(`${TSC}.${process.pid}`, TSC);
};

/** the checks that failed: their names, for the hook's last line */
const refusedBy: string[] = [];

async function checkRevision(sha: string, base: string | undefined): Promise<boolean> {
  for (const tool of ["biome", "tsc"])
    if (!existsSync(BIN(tool))) {
      console.log(`pre-push: ${BIN(tool)} missing — run \`bun install --frozen-lockfile\` in ${HOME}, then push again`);
      return false;
    }
  const short = sha.slice(0, 8);
  const dir = mkdtempSync(join(tmpdir(), `kerr-prepush-${short}-`));
  const wt = join(dir, "wt");
  const t0 = performance.now();
  try {
    await $`git worktree add --detach -q ${wt} ${sha}`.env({ ...process.env, GIT_LFS_SKIP_SMUDGE: "1" }).quiet();
    symlinkSync(join(HOME, "node_modules"), join(wt, "node_modules"));
    console.log(`pre-push: ${short} checked out alone (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
    // (Biome first: the cheapest and the most frequent red; then the three slow ones side by side)
    const first = await run({ name: "biome ci", cmd: [BIN("biome"), "ci", ".", "--colors=off", "--diagnostic-level=error"] }, wt);
    const results = [first];
    if (first.code === 0) {
      const sizeArgs = base ? ["--base", base] : [];
      const lent = lendBinaries(wt);
      if (existsSync(TSC)) copyFileSync(TSC, join(wt, ".tsbuildinfo"));
      if (lent.missing.length)
        console.log(
          `pre-push: ! ${lent.missing.length} LFS binaries not in this checkout (git lfs pull): ${lent.missing.slice(0, 3).join(", ")}…`,
        );
      results.push(
        ...(await Promise.all([
          run({ name: "tsc", cmd: [BIN("tsc"), "--noEmit"] }, wt),
          run({ name: "check-wgsl", cmd: ["bun", "scripts/check-wgsl.ts"] }, wt),
          // (the parameters' layout generated from the WGSL — PLAN-J1 J1-0 —: up to date with the struct)
          run({ name: "gen-layouts", cmd: ["bun", "scripts/gen-layouts.ts", "--check"] }, wt),
          ...(existsSync(join(wt, "scripts/check-proofs.ts"))
            ? [run({ name: "check-proofs", cmd: ["bun", "scripts/check-proofs.ts"] }, wt)]
            : []),
          ...(existsSync(join(wt, "scripts/check-repo-size.ts"))
            ? [run({ name: "check-repo-size", cmd: ["bun", "scripts/check-repo-size.ts", ...sizeArgs] }, wt)]
            : []),

          ...(existsSync(join(wt, "scripts/proof-map.ts"))
            ? [run({ name: "proof-map", cmd: ["bun", "scripts/proof-map.ts", "--check"] }, wt)]
            : []),
          // (the explorers the site will wait for: said, proved by the CI and no longer here — Sam, 28 Dec 2026)
          ...(base && existsSync(join(wt, "scripts/gate.ts"))
            ? [run({ name: "gate", cmd: ["bun", "scripts/gate.ts", "--base", base] }, wt)]
            : []),
          // (the CI's most frequent reds: its guards, and the unit tests nearest to the change, in its own mode)
          ...(existsSync(join(wt, "scripts/push-tests.ts"))
            ? [run({ name: "tests", cmd: ["bun", "scripts/push-tests.ts", ...(base ? ["--base", base] : ["--guards"])] }, wt)]
            : []),
        ])),
      );
    }
    if (results.some((r) => r.name === "tsc" && r.code === 0)) keepTsc(wt);
    let ok = true;
    for (const r of results) {
      const verdict = r.code === 0 ? "✓" : "✗";
      console.log(`pre-push: ${verdict} ${r.name} (${r.s.toFixed(1)} s)`);
      if (r.code !== 0) {
        ok = false;
        refusedBy.push(r.name);
        console.log(`----- ${r.name} on ${short}: whole output -----\n${r.out.trimEnd()}\n----- end of ${r.name} -----`);
      }
      // (check-wgsl passes without a WebGPU adapter: say it, nothing was compiled — QA-26)
      if (r.name === "check-wgsl" && r.code === 0 && !/shaders compile/.test(r.out))
        console.log(`pre-push: ! check-wgsl compiled nothing (no WebGPU adapter?):\n${r.out.trimEnd()}`);
      if (r.name === "gate" && r.code === 0) for (const l of r.out.trim().split("\n")) console.log(`pre-push:   ${l.trim()}`);
      if (r.name === "check-repo-size") for (const l of r.out.split("\n")) if (/^!|✗/.test(l)) console.log(`pre-push:   ${l}`);
    }
    if (first.code !== 0) console.log("pre-push: tsc, check-wgsl and check-repo-size not run (Biome failed first)");
    console.log(`pre-push: ${short} ${ok ? "passes" : "FAILS"} (${((performance.now() - t0) / 1000).toFixed(1)} s in all)`);
    return ok;
  } finally {
    await $`git worktree remove --force ${wt}`.quiet().nothrow();
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface MainRun {
  workflowName: string;
  conclusion: string;
  url: string;
  displayTitle: string;
  createdAt: string;
}

/** What main's last finished runs say, a line for each workflow left red (newest first; none: green, or nobody to ask). Said, never a
 *  refusal: the push may be the repair. Two red runs in three (149 of 232, 14 Nov to 28 Dec 2026) were pushes over a main already red,
 *  unseen. */
export function redRuns(runs: MainRun[], now = Date.now()): string[] {
  const what: Record<string, string> = {
    "Deploy to GitHub Pages": "MAIN IS RED on the CI: nothing goes online until it is repaired, before any other push",
    Proofs: "THE PROOFS ARE RED on main: an explorer the site did not wait for found a defect",
    "Mutation bench": "the mutation bench fell under a floor, or judged nothing (bun scripts/mutate.ts --fetch)",
  };
  return Object.entries(what).flatMap(([name, said]) => {
    // (a run cancelled by the next push judged nothing)
    const run = runs.find((r) => r.workflowName === name && r.conclusion !== "cancelled");
    if (run?.conclusion !== "failure") return [];
    const min = Math.round((now - Date.parse(run.createdAt)) / 60_000);
    const age = min < 120 ? `${min} min` : `${Math.round(min / 60)} h`;
    return [`pre-push: ! ${said} — ${age} ago, « ${run.displayTitle.slice(0, 80)} »: gh run view --log-failed ${run.url.split("/").pop()}`];
  });
}

/** What the bench's last red night said of all its domains: its own line (scripts/mutate.ts --night, an annotation of its `score` job); a
 *  night without it: its jobs that failed. */
export function benchSaid(jobs: { name: string; conclusion: string }[], notes: string[]): string | null {
  const line = notes.find((n) => n.startsWith("mutation bench: "));
  if (line) return `pre-push:   ${line}`;
  const failed = jobs.flatMap((j) => (j.conclusion === "failure" ? [/^mutate \((.+)\)$/.exec(j.name)?.[1] ?? j.name] : []));
  return failed.length ? `pre-push:   mutation bench, the jobs that failed: ${failed.join(", ")}` : null;
}

/** The tests' times on the CI, which share them between its machines, grown old: said past ten days (null: recent enough). */
export function staleTimes(date: string, now = Date.now()): string | null {
  const days = Math.floor((now - Date.parse(date)) / 86_400_000);
  return days > 10
    ? `pre-push: ! the tests' times were read ${days} days ago, the CI's machines share them badly: bun scripts/test-parts.ts --learn`
    : null;
}

function mainRuns(): MainRun[] {
  const fields = "workflowName,conclusion,url,displayTitle,createdAt";
  const cmd = ["gh", "run", "list", "--branch", "main", "--status", "completed", "--limit", "80", "--json", fields];
  const r = Bun.spawnSync(cmd, { cwd: HOME, timeout: 6000, stderr: "ignore" });
  return r.success ? (JSON.parse(r.stdout.toString()) as MainRun[]) : [];
}

/** That night read (gh, a few seconds at most). */
function benchNight(runs: MainRun[]): string | null {
  const run = runs.find((r) => r.workflowName === "Mutation bench" && r.conclusion !== "cancelled");
  if (run?.conclusion !== "failure") return null;
  const gh = (...a: string[]) => {
    const r = Bun.spawnSync(["gh", ...a], { cwd: HOME, timeout: 6000, stderr: "ignore" });
    return r.success ? r.stdout.toString() : "[]";
  };
  const id = run.url.split("/").pop()!;
  const jobs = JSON.parse(gh("run", "view", id, "--json", "jobs", "-q", ".jobs")) as {
    databaseId: number;
    name: string;
    conclusion: string;
  }[];
  const score = jobs.find((j) => j.name === "score");
  const notes = score
    ? JSON.parse(gh("api", `repos/{owner}/{repo}/check-runs/${score.databaseId}/annotations`, "-q", "[.[].message]"))
    : [];
  return benchSaid(jobs, notes as string[]);
}

async function main() {
  // (before anything else is started: git's own view of the pushed repository is not the checks')
  dropGitEnv();
  if (process.env.KERR_SKIP_CHECKS === "1") {
    console.log("pre-push: KERR_SKIP_CHECKS=1 — checks skipped; the CI will judge this push (no push on a red CI)");
    return 0;
  }
  const i = process.argv.indexOf("--rev");
  const originMain = (await $`git rev-parse --verify -q origin/main`.quiet().nothrow()).stdout.toString().trim() || undefined;
  const revs =
    i > 0 && process.argv[i + 1]
      ? [{ sha: (await $`git rev-parse ${process.argv[i + 1]!}`.quiet().text()).trim(), base: originMain }]
      : revisionsToCheck(parsePushLines(await Bun.stdin.text()), originMain);
  if (!revs.length) return 0;
  await afterMeasure("pre-push");
  let ok = true;
  for (const r of revs) ok = (await checkRevision(r.sha, r.base)) && ok;
  try {
    const runs = mainRuns();
    for (const red of redRuns(runs)) console.log(red);
    const bench = benchNight(runs);
    if (bench) console.log(bench);
    const table = join(HOME, "docs/progress/verification/test-times.json");
    const old = existsSync(table) ? staleTimes(JSON.parse(readFileSync(table, "utf8")).date) : null;
    if (old) console.log(old);
  } catch {
    // (gh absent: nothing to say)
  }
  // (one line, the last: 60 of 91 refusals were read through `tail`, the failing check cut off, the push run again to see it)
  if (!ok)
    console.log(
      `pre-push: PUSH REFUSED by ${refusedBy.join(", ") || "a missing tool"} — its output is above, between ----- lines (Biome: bunx biome check --write .; KERR_SKIP_CHECKS=1 only in an emergency)`,
    );
  return ok ? 0 : 1;
}

if (import.meta.main) process.exit(await main());

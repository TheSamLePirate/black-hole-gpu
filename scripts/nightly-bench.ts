// (30 Dec 2026, Sam: no automatic night tests on the Macs, they are worked on by night too. Its LaunchAgent is off until further notice — do not run
// `install` —, and the bench is started by hand, at any hour, in an agreed slot: `run --pull`, 25 to 31 min. docs/E2E.md.)
//
// The nightly bench (audit 2026-11-10, QA-12 — Sam, 14 Nov 2026: « banc de nuit sur le mini »): no performance regression was caught by
// anything automatic — the tools existed (bench, trace-ab, ab-commit), all run by hand. Each night on kerr-mini, in its own clone of
// main: J0's measured flight (tests/e2e/probes/j0-reference.e2e.test.ts, J0_PHASES=flight — the way in cold, then the flight), the machine
// rested first (its thermal pressure Nominal, waited for); its figures appended to a history; a night whose GPU p50 passes the last
// nights' median by more than 10 % written to the alerts.
//
//   bun scripts/nightly-bench.ts run [--pull] [--dry]   (on the mini: --pull updates its clone to origin/main first; --dry all
//                                                        but J0 — the way launchd runs it checked without the GPU)
//   bun scripts/nightly-bench.ts install [--dry-now]     (on the mini, over ssh: its own clone ~/kerr-nightly/black-hole-gpu,
//                                                        its LaunchAgent each night at 03:30; --dry-now: a dry run by launchd now)
//   bun scripts/nightly-bench.ts fetch [--host kerr-mini]   (here: its history and alerts into docs/perf/nightly-mini.jsonl, the
//                                                        contracts' nights into docs/progress/verification/nightly-contracts.jsonl,
//                                                        their reports into remote-results/nightly-<host>/)
//   bun scripts/nightly-bench.ts contracts [--only ui-walk,settings-parity]   (the page's contract e2e alone, as each night runs them)
//
// After J0, under the same GPU lock, the page's contract e2e (9 Dec 2026, the proof map's lot 5 — VERIFICATION-FORMELLE §4.3):
// ui-walk, ui-explore, settings-parity, topbar-map, topbar-states, ui-graph-census, each night on main — their verdicts and reports
// kept (contracts.jsonl, contracts/<name>.json), so that the dashboard's Proofs view says how old each contract's proof is.
//
// Its history and alerts: ~/.kerr-lab/nightly/ on the machine that runs it (history.jsonl, alerts.md, progress.log, the runs'
// j0.json and log).
//
// (15 Nov 2026: its first night never ran — launchd's bun, its working folder in ~/Documents, waited in getcwd on macOS's privacy
// consent (TCC), a dialog no one saw; ssh has the access, launchd not. Its own clone outside ~/Documents since, the remote runner's
// GPU lock taken while J0 flies — the other sessions' night jobs on the same GPU —, each step written to progress.log.)

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { $ } from "bun";
import { thermalLine, thermalNow, thermalWarning } from "./lib/thermal";

export interface NightRow {
  /** when it ran (ISO), the commit measured, whether J0's flight was measured */
  at: string;
  commit: string;
  ok: boolean;
  /** J0's flight: the GPU's time per frame (p50, p95) [ms], the frame time's (p50, p95) [ms], images a second */
  gpuP50?: number;
  gpuP95?: number;
  p50?: number;
  p95?: number;
  imagesPerS?: number;
  /** the thermal state before, as the lab's monitor wrote it; why it did not run */
  thermal?: string;
  note?: string;
}

/** The GPU p50 the night is judged against: the median of the last `n` measured nights before it (null: fewer than 3). */
export function baseline(rows: NightRow[], n = 7): number | null {
  const v = rows
    .filter((r) => r.ok && Number.isFinite(r.gpuP50))
    .slice(-n)
    .map((r) => r.gpuP50!)
    .sort((a, b) => a - b);
  if (v.length < 3) return null;
  return v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
}

/** A night's verdict: its GPU p50 against the baseline — over by more than `limit` (0.10: 10 %): a regression said. */
export function judge(row: NightRow, before: NightRow[], limit = 0.1): { base: number | null; over: number | null; regressed: boolean } {
  const base = baseline(before);
  if (!row.ok || base === null || !Number.isFinite(row.gpuP50)) return { base, over: null, regressed: false };
  const over = row.gpuP50! / base - 1;
  return { base, over, regressed: over > limit };
}

const DIR = join(homedir(), ".kerr-lab", "nightly");
const HISTORY = join(DIR, "history.jsonl");
const ALERTS = join(DIR, "alerts.md");
const ROOT = join(import.meta.dir, "..");
const PROGRESS = join(DIR, "progress.log");
/** the nightly's own clone: outside ~/Documents, which launchd's processes may not read without a consent no one gives at night */
const CLONE = join(homedir(), "kerr-nightly", "black-hole-gpu");
/** the remote runner's GPU lock (scripts/remote-runner.ts takeGpu): one renderer at a time on the machine */
const GPU_LOCK = join(homedir(), "kerr-runner", "gpu.lock");
const say = (what: string) => {
  try {
    mkdirSync(DIR, { recursive: true });
    appendFileSync(PROGRESS, `${new Date().toISOString()} ${what}\n`);
  } catch {}
};
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/** The runner's GPU lock taken (a dead holder's taken over), `maxMs` at most: true when held. */
async function takeGpu(maxMs: number): Promise<boolean> {
  if (!existsSync(dirname(GPU_LOCK))) return true;
  // (run as a remote runner's job — scripts/remote.ts: the runner holds the lock for it already; waiting on it was a deadlock)
  if (process.env.KERR_REMOTE_JOB) return true;
  const t0 = Date.now();
  for (;;) {
    try {
      mkdirSync(GPU_LOCK);
      writeFileSync(join(GPU_LOCK, "owner"), JSON.stringify({ id: "nightly", pid: process.pid }));
      return true;
    } catch {
      try {
        const o = JSON.parse(readFileSync(join(GPU_LOCK, "owner"), "utf8")) as { pid: number };
        if (!alive(o.pid)) rmSync(GPU_LOCK, { recursive: true, force: true });
      } catch {}
      if (Date.now() - t0 > maxMs) return false;
      await Bun.sleep(5000);
    }
  }
}
function dropGpu() {
  try {
    if ((JSON.parse(readFileSync(join(GPU_LOCK, "owner"), "utf8")) as { pid: number }).pid === process.pid)
      rmSync(GPU_LOCK, { recursive: true, force: true });
  } catch {}
}

/** The real page's contract e2e (E2E.md class `contract`): each night after J0. `report`: what it leaves (none: its verdict is all). */
export const CONTRACTS: readonly { name: string; file: string; report: string | null }[] = [
  { name: "ui-walk", file: "tests/e2e/ui-walk.e2e.test.ts", report: "remote-results/ui-walk/report.json" },
  { name: "ui-explore", file: "tests/e2e/ui-explore.e2e.test.ts", report: "remote-results/ui-explore/report.json" },
  { name: "settings-parity", file: "tests/e2e/settings-parity.e2e.test.ts", report: "remote-results/settings-parity/report.json" },
  { name: "topbar-map", file: "tests/e2e/topbar-map.e2e.test.ts", report: "remote-results/topbar-map/report.json" },
  { name: "topbar-states", file: "tests/e2e/topbar-states.e2e.test.ts", report: "remote-results/topbar-states/report.json" },
  { name: "ui-graph-census", file: "tests/e2e/ui-graph-census.e2e.test.ts", report: null },
];

/** A contract's night: its verdict, its tests' counts, its first failure. */
export interface ContractNight {
  at: string;
  commit: string;
  host: string;
  name: string;
  ok: boolean;
  pass: number;
  fail: number;
  ms: number;
  note?: string;
}

/** bun test's last lines read: its counts (« 12 pass », « 1 fail ») and its first failure's line. */
export function verdictOf(out: string, code: number): { ok: boolean; pass: number; fail: number; note?: string } {
  const n = (re: RegExp) => Number(out.match(re)?.[1] ?? 0);
  const pass = n(/^\s*(\d+) pass\b/m);
  const fail = n(/^\s*(\d+) fail\b/m);
  const first = out.split("\n").find((l) => /^\(fail\)|^error:/.test(l.trim()));
  const ok = code === 0 && fail === 0 && pass > 0;
  return { ok, pass, fail, ...(ok ? {} : { note: (first ?? `exit ${code}, ${pass} pass`).trim().slice(0, 240) }) };
}

/** the PATH an e2e gets: this bun's folder first (the test starts the page's server with `bun`; an ssh session's PATH has none) */
const BUN_PATH = `${dirname(process.execPath)}:${process.env.PATH ?? "/usr/bin:/bin"}`;
const CONTRACTS_LOG = join(DIR, "contracts.jsonl");
const CONTRACTS_DIR = join(DIR, "contracts");

const LFS_CACHE = join(DIR, "lfs");
/** A Git LFS pointer's object id and size (null: not a pointer). */
export function lfsPointer(text: string): { oid: string; size: number } | null {
  if (!text.startsWith("version https://git-lfs.github.com/spec/v1")) return null;
  const oid = text.match(/^oid sha256:([0-9a-f]{64})$/m)?.[1];
  const size = Number(text.match(/^size (\d+)$/m)?.[1]);
  return oid && Number.isFinite(size) ? { oid, size } : null;
}

/**
 * The clone's LFS files made real for the e2e (9 Dec 2026: the mini has no git-lfs, its clone holds pointers — the first night's
 * topbar-states failed on « bad a320.bin »): each object fetched once from the public repository's LFS batch API into
 * ~/.kerr-lab/nightly/lfs/<oid> (its sha-256 checked), copied in place. The paths written: put back as pointers after.
 */
async function lfsReal(): Promise<string[]> {
  mkdirSync(LFS_CACHE, { recursive: true });
  const files = (await $`git -C ${ROOT} ls-files -z`.quiet().text()).split("\0").filter(Boolean);
  const want = new Map<string, { oid: string; size: number; paths: string[] }>();
  for (const f of files) {
    const p = join(ROOT, f);
    try {
      if (statSync(p).size > 400) continue;
      const ptr = lfsPointer(readFileSync(p, "utf8"));
      if (!ptr) continue;
      const w = want.get(ptr.oid) ?? { ...ptr, paths: [] };
      w.paths.push(f);
      want.set(ptr.oid, w);
    } catch {}
  }
  const missing = [...want.values()].filter((w) => !existsSync(join(LFS_CACHE, w.oid)));
  const url = (await $`git -C ${ROOT} remote get-url origin`.quiet().text())
    .trim()
    .replace(/\/?$/, "")
    .replace(/(\.git)?$/, ".git");
  let got = 0;
  for (let i = 0; i < missing.length; i += 100) {
    const batch = missing.slice(i, i + 100);
    const r = await fetch(`${url}/info/lfs/objects/batch`, {
      method: "POST",
      headers: { Accept: "application/vnd.git-lfs+json", "Content-Type": "application/vnd.git-lfs+json" },
      body: JSON.stringify({ operation: "download", transfers: ["basic"], objects: batch.map(({ oid, size }) => ({ oid, size })) }),
    });
    if (!r.ok) throw new Error(`LFS batch: HTTP ${r.status}`);
    const j = (await r.json()) as {
      objects: { oid: string; actions?: { download?: { href: string; header?: Record<string, string> } } }[];
    };
    for (const o of j.objects) {
      const d = o.actions?.download;
      if (!d) continue;
      const body = new Uint8Array(await (await fetch(d.href, { headers: d.header })).arrayBuffer());
      const sha = new Bun.CryptoHasher("sha256").update(body).digest("hex");
      if (sha !== o.oid) throw new Error(`LFS ${o.oid}: its content's sha-256 is ${sha}`);
      writeFileSync(join(LFS_CACHE, o.oid), body);
      got++;
    }
  }
  const written: string[] = [];
  for (const w of want.values())
    if (existsSync(join(LFS_CACHE, w.oid)))
      for (const f of w.paths) {
        writeFileSync(join(ROOT, f), readFileSync(join(LFS_CACHE, w.oid)));
        written.push(f);
      }
  say(`LFS: ${want.size} objects, ${got} fetched, ${written.length} files made real`);
  return written;
}

/** The contracts run one after the other (a page each, headless), their nights appended; the clone's tracked reports put back —
 *  ui-walk and settings-parity copy theirs into docs/progress/verification, and the next night's fast-forward must find it clean. */
async function contracts(commit: string, only: string[] | null) {
  mkdirSync(CONTRACTS_DIR, { recursive: true });
  // (the night's clone: its LFS files real for the page — the A320's model, the textures —, its pointers put back at the end)
  const real = ROOT === CLONE ? await lfsReal().catch((e) => (say(`LFS: ${e}`), [] as string[])) : [];
  try {
    await runContracts(commit, only);
  } finally {
    for (let i = 0; i < real.length; i += 200) await $`git -C ${ROOT} checkout -- ${real.slice(i, i + 200)}`.nothrow().quiet();
  }
}

async function runContracts(commit: string, only: string[] | null) {
  const host = (await $`hostname -s`.nothrow().quiet().text()).trim();
  for (const c of CONTRACTS.filter((x) => !only || only.includes(x.name))) {
    say(`contract ${c.name}`);
    const t0 = Date.now();
    // (the bun running this one: an ssh session's PATH has none — 9 Dec 2026, the first run on kerr-mini)
    const p = Bun.spawn([process.execPath, "test", c.file, "--timeout", "900000"], {
      cwd: ROOT,
      env: { ...process.env, PATH: BUN_PATH, E2E: "1", E2E_HEADED: "0" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [o, e] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
    const code = await p.exited;
    writeFileSync(join(CONTRACTS_DIR, `${c.name}.log`), o + e);
    if (c.report && existsSync(join(ROOT, c.report)))
      writeFileSync(join(CONTRACTS_DIR, `${c.name}.json`), readFileSync(join(ROOT, c.report)));
    const row: ContractNight = { at: new Date().toISOString(), commit, host, name: c.name, ...verdictOf(o + e, code), ms: Date.now() - t0 };
    appendFileSync(CONTRACTS_LOG, `${JSON.stringify(row)}\n`);
    say(`contract ${c.name}: ${row.ok ? "pass" : "FAIL"} ${row.pass}/${row.pass + row.fail} in ${Math.round(row.ms / 1000)} s`);
    console.log(`nightly contract ${c.name}: ${row.ok ? "pass" : `FAIL — ${row.note}`} (${Math.round(row.ms / 1000)} s)`);
  }
  // (and the reports a contract copies there that the repository does not track — settings-parity.json —: removed)
  if (ROOT === CLONE) {
    await $`git -C ${ROOT} checkout -- docs/progress/verification`.nothrow().quiet();
    await $`git -C ${ROOT} clean -fq -- docs/progress/verification`.nothrow().quiet();
  }
}

/**
 * PLAN-REGLAGES-MACHINES RM13 — the profiles' night: D's big e2e (tests/e2e/probes/profile-floor.e2e.test.ts) on a few environments,
 * the game as the player has it (Game, automatic, the machine's profile), each environment's images a second kept. Judged against its
 * own last nights: under the floor where it held, or a fifth of its rate lost — an alert. `--inject pixelRatio=2`: a regression
 * set by hand on top of the profile (its positive witness), its rows marked and never a baseline.
 */
export const PROFILE_ENVS = ["orbit", "high", "night", "gargantua"] as const;
export interface ProfileNight {
  at: string;
  commit: string;
  host: string;
  env: string;
  /** the environment the game read, the images a second (median of the intervals), their p95 [ms], the floor held */
  seen: string | null;
  fps: number;
  ivP95: number;
  holds: boolean;
  /** the regression injected (a witness): never a baseline */
  inject?: string;
}
const PROFILES_LOG = join(DIR, "profiles.jsonl");

/** The night's alerts: each environment against the median of its last seven nights (not injected) — under the floor where it held
 *  the last time, or `limit` (0.15) of its rate lost. Fewer than three nights: only the floor. */
export function judgeProfiles(night: ProfileNight[], before: ProfileNight[], limit = 0.15): string[] {
  const out: string[] = [];
  for (const r of night) {
    const past = before.filter((b) => b.env === r.env && !b.inject).slice(-7);
    const last = past.at(-1);
    if (!r.holds && (!last || last.holds)) out.push(`${r.env}: under the floor, ${r.fps} images/s (p95 ${r.ivP95} ms)`);
    if (past.length < 3) continue;
    const v = past.map((b) => b.fps).sort((a, b) => a - b);
    const base = v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
    if (r.fps < base * (1 - limit))
      out.push(`${r.env}: ${r.fps} images/s against ${base} the last nights (${((r.fps / base - 1) * 100).toFixed(0)} %)`);
  }
  return out;
}

/** The profiles' step: the e2e run, its sheet read, its rows appended, judged; the alerts written. Returns the alerts. */
async function profilesNight(commit: string, inject: string | null): Promise<string[]> {
  const host = (await $`hostname -s`.nothrow().quiet().text()).trim();
  const out = join(DIR, "profiles-run");
  rmSync(out, { recursive: true, force: true });
  say(`profiles${inject ? ` (injected ${inject})` : ""}`);
  const p = Bun.spawn([process.execPath, "test", "tests/e2e/probes/profile-floor.e2e.test.ts", "--timeout", "1800000"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PATH: BUN_PATH,
      E2E: "1",
      E2E_HEADED: "0",
      ENVS: PROFILE_ENVS.join(","),
      SECONDS_EACH: "15",
      FLOOR_MACHINE: "nightly",
      FLOOR_OUT: out,
      ...(inject ? { FLOOR_INJECT: inject } : {}),
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [o, e] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  await p.exited;
  writeFileSync(join(DIR, "profiles.log"), o + e);
  const sheet = existsSync(out) ? (readdirSync(out).find((f) => f.endsWith(".json")) ?? null) : null;
  if (!sheet) {
    say("profiles: no sheet written");
    return ["profiles: the e2e wrote no sheet (profiles.log)"];
  }
  const s = JSON.parse(readFileSync(join(out, sheet), "utf8")) as {
    envs: { id: string; env: string | null; holds: boolean; play: { fps: number; ivP95: number } }[];
  };
  const at = new Date().toISOString();
  const rows: ProfileNight[] = s.envs.map((r) => ({
    at,
    commit,
    host,
    env: r.id,
    seen: r.env,
    fps: r.play.fps,
    ivP95: r.play.ivP95,
    holds: r.holds,
    ...(inject ? { inject } : {}),
  }));
  const before = existsSync(PROFILES_LOG)
    ? readFileSync(PROFILES_LOG, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as ProfileNight)
    : [];
  appendFileSync(PROFILES_LOG, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const alerts = judgeProfiles(rows, before);
  for (const a of alerts) appendFileSync(ALERTS, `- ${at} ${commit} profiles${inject ? ` (injected ${inject})` : ""}: ${a}\n`);
  say(`profiles: ${rows.map((r) => `${r.env} ${r.fps}`).join(", ")}; ${alerts.length} alert(s)`);
  console.log(`nightly profiles: ${rows.map((r) => `${r.env} ${r.fps}${r.holds ? "" : "✗"}`).join(", ")}`);
  for (const a of alerts) console.log(`  ALERT ${a}`);
  return alerts;
}

const readRows = (file: string): NightRow[] =>
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as NightRow)
    : [];

async function run(pull: boolean, dry = false) {
  mkdirSync(DIR, { recursive: true });
  say(`start in ${ROOT}${dry ? " (dry)" : ""}`);
  if (pull) {
    await $`git -C ${ROOT} -c core.hooksPath=/dev/null fetch -q origin main && git -C ${ROOT} -c core.hooksPath=/dev/null merge -q --ff-only origin/main`.nothrow();
    await $`bun install --frozen-lockfile`.cwd(ROOT).quiet().nothrow();
  }
  // (a remote job's copy has no .git: remote.ts gives it the commit it was sent from)
  const commit = (await $`git -C ${ROOT} rev-parse --short HEAD`.nothrow().quiet().text()).trim() || process.env.KERR_COMMIT || "unknown";
  say(`at ${commit}`);
  const at = new Date().toISOString();
  if (dry) {
    say(`dry: J0 not flown — the way checked; thermal ${thermalLine(thermalNow(120))}`);
    console.log(`nightly (dry): ${commit} in ${ROOT}, ${thermalLine(thermalNow(120))}`);
    return;
  }
  // (the GPU the remote runner's jobs share: waited for, 90 min at most — then the machine rested after them)
  const held = await takeGpu(90 * 60_000);
  say(held ? "GPU lock taken" : "GPU lock not free in 90 min");
  // (the machine rested: its pressure Nominal — waited for, 20 min at most —, else the night skipped, said)
  let th = thermalNow(120);
  for (let i = 0; held && i < 40 && thermalWarning(th); i++) {
    await Bun.sleep(30_000);
    th = thermalNow(120);
  }
  const row: NightRow = { at, commit, ok: false, thermal: thermalLine(th) };
  say(`thermal: ${thermalLine(th)}`);
  if (!held) {
    row.note = "skipped: the GPU busy all night (the remote runner's lock)";
  } else if (thermalWarning(th)) {
    row.note = `skipped: ${thermalWarning(th)}`;
  } else {
    const out = join(DIR, `run-${at.slice(0, 10)}`);
    const log = join(DIR, "log.txt");
    // (J0's flight, its output kept in log.txt — Bun.spawn: Bun's shell takes no « > file 2>&1 »)
    say("J0 flying");
    const p = Bun.spawn([process.execPath, "test", "tests/e2e/probes/j0-reference.e2e.test.ts", "--timeout", "900000"], {
      cwd: ROOT,
      env: { ...process.env, PATH: BUN_PATH, E2E: "1", E2E_HEADED: "0", J0_PHASES: "flight", J0_MACHINE: "nightly", J0_OUT: out },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [o, e] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
    const r = { exitCode: await p.exited };
    writeFileSync(log, o + e);
    const file = join(out, "j0.json");
    if (existsSync(file)) {
      // (j0.json's flight: its whole flight's statistics — scripts/j0-fiche.ts reads the same)
      const j = JSON.parse(readFileSync(file, "utf8")) as {
        flight?: { stats?: { all?: { gpuP50: number; gpuP95: number; p50: number; p95: number; imagesPerS: number } } };
      };
      const f = j.flight?.stats?.all;
      if (f) Object.assign(row, { ok: true, gpuP50: f.gpuP50, gpuP95: f.gpuP95, p50: f.p50, p95: f.p95, imagesPerS: f.imagesPerS });
    }
    if (!row.ok) row.note = `J0's flight not measured (exit ${r.exitCode}; ${log})`;
  }
  // (the contracts, the GPU still held — the machine's warmth does not matter to a verdict)
  if (held) await contracts(commit, null);
  // (RM13: the profiles played — after the contracts, the machine warm as a player's would be)
  if (held) await profilesNight(commit, null).catch((e) => (say(`profiles: ${e}`), []));
  dropGpu();
  say(row.ok ? `measured: GPU p50 ${row.gpuP50} ms` : `not measured: ${row.note}`);
  const before = readRows(HISTORY);
  appendFileSync(HISTORY, `${JSON.stringify(row)}\n`);
  const v = judge(row, before);
  const said = row.ok
    ? `${at} ${commit}: GPU p50 ${row.gpuP50!.toFixed(2)} ms` +
      (v.base !== null ? ` (the last nights' ${v.base.toFixed(2)} ms: ${((v.over ?? 0) * 100).toFixed(1)} %)` : " (no baseline yet)")
    : `${at} ${commit}: ${row.note}`;
  console.log(`nightly: ${said}`);
  if (v.regressed) {
    appendFileSync(ALERTS, `- ${said} — over the 10 % limit\n`);
    process.exit(2);
  }
  process.exit(row.ok || row.note?.startsWith("skipped") ? 0 : 1);
}

async function install(dryNow: boolean) {
  const bun = process.execPath;
  const label = dryNow ? "org.samlepirate.kerr-nightly-dry" : "org.samlepirate.kerr-nightly";
  const plist = join(homedir(), "Library", "LaunchAgents", `${label}.plist`);
  mkdirSync(DIR, { recursive: true });
  // (its own clone, from this one — hard links, quick —, its origin the remote's: the nights never read ~/Documents)
  if (existsSync(join(CLONE, ".git"))) {
    const url = (await $`git -C ${ROOT} remote get-url origin`.quiet().text()).trim();
    await $`git -C ${CLONE} remote set-url origin ${url}`.nothrow();
  } else {
    mkdirSync(dirname(CLONE), { recursive: true });
    const url = (await $`git -C ${ROOT} remote get-url origin`.quiet().text()).trim();
    // (no hooks: the mini's Git has no git-lfs, its LFS hook failed the clone — the files stay pointers, as in its other clone)
    await $`git -c core.hooksPath=/dev/null clone -q ${ROOT} ${CLONE}`.nothrow();
    await $`git -C ${CLONE} remote set-url origin ${url}`;
    // (the LFS files kept as their pointers, as the mini's other clone has them: its global filter names a git-lfs it does not have,
    // the checkout stopped at the first one — J0 needs none of them)
    for (const [k, v] of [
      ["filter.lfs.process", ""],
      ["filter.lfs.smudge", "cat"],
      ["filter.lfs.clean", "cat"],
      ["filter.lfs.required", "false"],
      ["core.hooksPath", "/dev/null"],
    ])
      await $`git -C ${CLONE} config ${k} ${v}`;
    await $`git -C ${CLONE} checkout -q -f HEAD`.nothrow();
    await $`bun install --frozen-lockfile`.cwd(CLONE).quiet().nothrow();
  }
  const args = ["scripts/nightly-bench.ts", "run", "--pull", ...(dryNow ? ["--dry"] : [])];
  writeFileSync(
    plist,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${bun}</string>${args.map((a) => `<string>${a}</string>`).join("")}</array>
  <key>WorkingDirectory</key><string>${CLONE}</string>
  <key>ProcessType</key><string>Interactive</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${join(homedir(), ".bun/bin")}:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string></dict>
  ${dryNow ? "<key>RunAtLoad</key><true/>" : "<key>StartCalendarInterval</key><dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>30</integer></dict>"}
  <key>StandardOutPath</key><string>${join(DIR, "agent.out")}</string>
  <key>StandardErrorPath</key><string>${join(DIR, "agent.err")}</string>
</dict></plist>
`,
  );
  await $`launchctl unload ${plist}`.nothrow().quiet();
  await $`launchctl load ${plist}`.nothrow();
  console.log(`nightly: ${plist} loaded — ${dryNow ? "a dry run now" : "each night at 03:30"}, in ${CLONE}`);
}

async function fetchHistory(host: string) {
  const text =
    await $`ssh -o ConnectTimeout=10 -o BatchMode=yes ${host} ${"cat ~/.kerr-lab/nightly/history.jsonl 2>/dev/null; echo '---'; cat ~/.kerr-lab/nightly/alerts.md 2>/dev/null"}`
      .nothrow()
      .quiet()
      .text();
  const [hist = "", alerts = ""] = text.split("---\n");
  const theirs = hist
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as NightRow);
  const file = join(ROOT, "docs", "perf", `nightly-${host.replace(/^kerr-/, "")}.jsonl`);
  const ours = readRows(file);
  const seen = new Set(ours.map((r) => r.at));
  const fresh = theirs.filter((r) => !seen.has(r.at));
  if (fresh.length) appendFileSync(file, fresh.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`nightly: ${fresh.length} new nights from ${host} into ${file} (${ours.length + fresh.length} in all)`);
  for (const r of [...ours, ...fresh].slice(-7))
    console.log(`  ${r.at.slice(0, 16)} ${r.commit} ${r.ok ? `GPU p50 ${r.gpuP50?.toFixed(2)} ms, p95 ${r.gpuP95?.toFixed(2)}` : r.note}`);
  if (alerts.trim()) console.log(`  alerts:\n${alerts.trim()}`);
  await fetchContracts(host);
  await fetchProfiles(host);
}

/** RM13 — the profiles' nights (profiles.jsonl) appended to docs/progress/reglages-machines/nightly-profiles.jsonl. */
async function fetchProfiles(host: string) {
  const text = await $`ssh -o ConnectTimeout=10 -o BatchMode=yes ${host} ${"cat ~/.kerr-lab/nightly/profiles.jsonl 2>/dev/null"}`
    .nothrow()
    .quiet()
    .text();
  const theirs = text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ProfileNight);
  const file = join(ROOT, "docs", "progress", "reglages-machines", "nightly-profiles.jsonl");
  const ours = existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as ProfileNight)
    : [];
  const key = (r: ProfileNight) => `${r.at} ${r.env}`;
  const had = new Set(ours.map(key));
  const fresh = theirs.filter((r) => !had.has(key(r)));
  if (fresh.length) appendFileSync(file, fresh.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`nightly: ${fresh.length} new profile rows from ${host} into ${file}`);
}

/** The contracts' nights (contracts.jsonl) appended to docs/progress/verification/nightly-contracts.jsonl — what the dashboard reads —,
 *  their reports copied into remote-results/nightly-<host>/ (not committed: the condensed maps stay a session's to write). */
export async function fetchContracts(host: string, quiet = false) {
  const text = await $`ssh -o ConnectTimeout=10 -o BatchMode=yes ${host} ${"cat ~/.kerr-lab/nightly/contracts.jsonl 2>/dev/null"}`
    .nothrow()
    .quiet()
    .text();
  const theirs = text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ContractNight);
  const file = join(ROOT, "docs", "progress", "verification", "nightly-contracts.jsonl");
  const ours = existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as ContractNight)
    : [];
  const seen = new Set(ours.map((r) => `${r.at} ${r.name}`));
  const fresh = theirs.filter((r) => !seen.has(`${r.at} ${r.name}`));
  if (fresh.length) appendFileSync(file, fresh.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const into = join(ROOT, "remote-results", `nightly-${host.replace(/^kerr-/, "")}`);
  mkdirSync(into, { recursive: true });
  await $`scp -q -o ConnectTimeout=10 -o BatchMode=yes ${`${host}:.kerr-lab/nightly/contracts/*.json`} ${into}/`.nothrow().quiet();
  if (quiet) return fresh.length;
  console.log(`nightly: ${fresh.length} new contract nights from ${host} into ${file}; reports in ${into}`);
  const last = new Map([...ours, ...fresh].map((r) => [r.name, r]));
  for (const r of last.values())
    console.log(`  ${r.name.padEnd(16)} ${r.ok ? "pass" : "FAIL"} ${r.at.slice(0, 16)} ${r.commit}${r.note ? ` — ${r.note}` : ""}`);
  return fresh.length;
}

if (import.meta.main) {
  const [cmd = "run"] = process.argv.slice(2);
  const hostAt = process.argv.indexOf("--host");
  if (cmd === "run") await run(process.argv.includes("--pull"), process.argv.includes("--dry"));
  else if (cmd === "install") await install(process.argv.includes("--dry-now"));
  else if (cmd === "fetch") await fetchHistory(hostAt > 0 ? process.argv[hostAt + 1]! : "kerr-mini");
  else if (cmd === "contracts") {
    const at = process.argv.indexOf("--only");
    const commit = (await $`git -C ${ROOT} rev-parse --short HEAD`.nothrow().quiet().text()).trim() || "unknown";
    if (!(await takeGpu(30 * 60_000))) {
      console.error("nightly-bench contracts: the GPU lock not free in 30 min");
      process.exit(1);
    }
    try {
      await contracts(commit, at > 0 ? process.argv[at + 1]!.split(",") : null);
    } finally {
      dropGpu();
    }
  } else if (cmd === "profiles") {
    const at = process.argv.indexOf("--inject");
    const commit = (await $`git -C ${ROOT} rev-parse --short HEAD`.nothrow().quiet().text()).trim() || process.env.KERR_COMMIT || "unknown";
    if (!(await takeGpu(30 * 60_000))) {
      console.error("nightly-bench profiles: the GPU lock not free in 30 min");
      process.exit(1);
    }
    try {
      // (--inject pixelRatio=2,earthRasterScale=1: the settings a witness night sets by hand, numbers read as numbers)
      const inject =
        at > 0
          ? JSON.stringify(
              Object.fromEntries(
                process.argv[at + 1]!.split(",").map((kv) => {
                  const [k, v = ""] = kv.split("=");
                  return [k, v === "true" ? true : v === "false" ? false : Number.isFinite(Number(v)) ? Number(v) : v];
                }),
              ),
            )
          : null;
      const alerts = await profilesNight(commit, inject);
      process.exitCode = alerts.length ? 2 : 0;
    } finally {
      dropGpu();
    }
  } else {
    console.error(
      "nightly-bench: run [--pull] [--dry] | install [--dry-now] | fetch [--host kerr-mini] | contracts [--only a,b] | profiles [--inject k=v,…]",
    );
    process.exit(1);
  }
}

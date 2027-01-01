// One Chrome at a time on a machine — every browser this repository starts (the e2e tests and the flight
// lab through tests/e2e/lib/cdp.ts, the shaders' check, the benches, the galleries) takes this lock first:
// two renderers on one GPU halve each other (the measures with them), and parallel agents, scripts and
// remote jobs once ran four Chromes at once on this Mac.
//
// The lock is ~/.kerr-lab/chrome.lock (a directory: made atomically), its holder in owner.json — pid, what it
// is (its label: the command), where (cwd), since when. A waiter registers in ~/.kerr-lab/wait/ and takes its
// turn in arrival order; a holder or a waiter whose process is gone is cleared. scripts/lab-monitor.ts shows
// all of it, here and on the other Mac.
//
// A program started inside a lab-run (scripts/lab-run.ts) that still holds the lock passes: the Mac is already its packet's.
// KERR_CHROME_LOCK=0 skips it (a deliberate exception, e.g. a GPU-free Linux CI runner of its own).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { alive, killTree, orphaned, type Proc, processes } from "./procs";

export const LAB_DIR = join(homedir(), ".kerr-lab");
export const LOCK = join(LAB_DIR, "chrome.lock");
export const WAIT = join(LAB_DIR, "wait");

/**
 * This machine's own choices for the lab — ~/.kerr-lab/config.json, e.g. {"chrome": "window"}: how its
 * Chromes show ("headless": none; "window": an ordinary window to watch while working beside it; "kiosk":
 * full screen). The lab: "headless" on the main Mac, "kiosk" on kerr-mini (`bun scripts/remote.ts doctor` shows
 * both). E2E_HEADED=1 forces kiosk, E2E_HEADED=0 headless (tests/e2e/lib/cdp.ts).
 */
export function labConfig(): { chrome?: "headless" | "window" | "kiosk" } {
  try {
    return JSON.parse(readFileSync(join(LAB_DIR, "config.json"), "utf8"));
  } catch {
    return {};
  }
}

export interface Holder {
  pid: number;
  label: string;
  cwd: string;
  host: string;
  since: number;
}

const read = (f: string): Holder | null => {
  try {
    return JSON.parse(readFileSync(f, "utf8")) as Holder;
  } catch {
    return null;
  }
};

/**
 * The test Chromes left behind — a browser started with a DevTools port whose process died hard (a crash,
 * a SIGKILL, an agent stopped) runs on, its GPU taken: on a Mac adopted by launchd (parent 1), on Windows its
 * parent simply gone (scripts/lib/procs.ts, orphaned) — a main Chrome process with --remote-debugging-port (the
 * user's own Chrome has no such port), on a profile of this project's, and, with `kill`, ended. Swept whenever the
 * lock is taken; scripts/lab-monitor.ts shows them. (The profile: other projects' tools on this Mac start detached
 * Chromes of their own — 25 Dec 2026, an e2e ended the one another session was working with.)
 */
export const OURS = /(^|[/\\])(kerr-[^/\\]*|\.kerr-lab|black-hole-gpu[^/\\]*|[^/\\]*-black-hole-gpu[^/\\]*)([/\\]|$)/;
export function orphanChromes(kill = false, ours = OURS): { pid: number; elapsed: string; profile: string }[] {
  const out: { pid: number; elapsed: string; profile: string }[] = [];
  for (const p of processes(/--remote-debugging-port=/)) {
    if (!orphaned(p) || !/Chrome|chromium|chrome/.test(p.command) || p.command.includes("--type=")) continue;
    const o = { pid: p.pid, elapsed: p.elapsed, profile: p.command.match(/--user-data-dir=("[^"]+"|\S+)/)?.[1]?.replace(/"/g, "") ?? "" };
    if (!ours.test(o.profile)) continue;
    out.push(o);
    if (kill) killTree(o.pid);
  }
  return out;
}

/** The holder now (null: free), a dead one cleared. */
export function holder(): Holder | null {
  if (!existsSync(LOCK)) return null;
  const h = read(join(LOCK, "owner.json"));
  // (made but not yet written: being taken — a holder, not a free lock; left so more than 30 s — its taker killed between
  // the two steps, a job cancelled —: abandoned, cleared)
  if (!h) {
    const age = Date.now() - (statSync(LOCK, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > 30_000) {
      rmSync(LOCK, { recursive: true, force: true });
      return null;
    }
    return { pid: 0, label: "(being taken)", cwd: "", host: hostname(), since: Date.now() };
  }
  if (!alive(h.pid)) {
    rmSync(LOCK, { recursive: true, force: true });
    return null;
  }
  return h;
}

/** What a lab-run tells all it starts: its own pid. */
export const LAB_RUN = "KERR_LAB_RUN";

/** Whether `pid` was started by `of`, directly or not, every process between them still there. */
export function startedBy(pid: number, of: number, all: Pick<Proc, "pid" | "ppid">[]): boolean {
  const up = new Map(all.map((p) => [p.pid, p.ppid]));
  // (counted: pids are used again, a list read while they change may loop)
  for (let at = up.get(pid), n = 0; at !== undefined && at > 1 && n < 64; at = up.get(at), n++) if (at === of) return true;
  return false;
}

/**
 * Whether this process runs inside a lab-run that holds the Mac now: the one named to it is the lock's living holder, and one of its
 * parents. The name alone proves nothing: it outlives its lab-run in whatever that one left behind, and is copied with an environment.
 * (1 Jan 2027: before this, only a lab-run knew it was inside another; check-wgsl.ts in a packet waited for the packet's own lock, the Mac
 * still for 6 min.)
 */
export function insideLabRun(): boolean {
  const run = Number(process.env[LAB_RUN]);
  return run > 0 && run !== process.pid && holder()?.pid === run && startedBy(process.pid, run, processes());
}

/** The waiters, oldest first (the dead ones cleared). */
export function waiters(): (Holder & { file: string })[] {
  if (!existsSync(WAIT)) return [];
  const out: (Holder & { file: string })[] = [];
  for (const f of readdirSync(WAIT)) {
    const w = read(join(WAIT, f));
    if (!w || !alive(w.pid)) rmSync(join(WAIT, f), { force: true });
    else out.push({ ...w, file: f });
  }
  return out.sort((a, b) => a.since - b.since || a.file.localeCompare(b.file));
}

const defaultLabel = () =>
  (
    process.env.KERR_LAB_LABEL ??
    process.argv
      .slice(1)
      .map((a) => a.replace(/^.*[\\/](scripts|tests)[\\/]/, "$1/").replace(/\\/g, "/"))
      .join(" ")
  ).slice(0, 160);

// (this process's hold: counted — one test may boot a second page while the first is open — and let go
// whatever way the process ends)
let holds = 0;
let hooked = false;
const letGo = () => {
  holds = 0;
  const h = read(join(LOCK, "owner.json"));
  if (h?.pid === process.pid) rmSync(LOCK, { recursive: true, force: true });
  // (and the test Chromes some dead process left: ended now too, not only at the next taking — till then they held the GPU)
  for (const o of orphanChromes(true)) console.error(`chrome-lock: ended an orphan Chrome (pid ${o.pid}, ${o.elapsed}, ${o.profile})`);
};
function hook() {
  if (hooked) return;
  hooked = true;
  process.once("exit", letGo);
  for (const [sig, code] of [
    ["SIGINT", 130],
    ["SIGTERM", 143],
    ["SIGHUP", 129],
  ] as const)
    process.once(sig, () => {
      letGo();
      process.exit(code);
    });
}

/**
 * Waits for this machine's Chrome, then holds it: the release given back (and done anyway when the process
 * ends). `label`: what is shown to the others (lab-monitor; their waiting messages). Re-entrant within a
 * process: the lock is let go with its last release.
 */
export async function chromeLock(label = defaultLabel()): Promise<() => void> {
  if (process.env.KERR_CHROME_LOCK === "0") return () => {};
  if (holds > 0 && read(join(LOCK, "owner.json"))?.pid === process.pid) holds++;
  else if (insideLabRun()) return () => {};
  else {
    await take(label);
    holds = 1;
    hook();
  }
  let mine = true;
  return () => {
    if (!mine) return;
    mine = false;
    if (--holds <= 0) letGo();
  };
}

async function take(label: string) {
  mkdirSync(WAIT, { recursive: true });
  const me: Holder = { pid: process.pid, label, cwd: process.cwd(), host: hostname(), since: Date.now() };
  const file = `${me.since}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.json`;
  writeFileSync(join(WAIT, file), JSON.stringify(me));
  // (a Chrome some dead process left running: ended before anyone counts on having the GPU alone)
  for (const o of orphanChromes(true)) console.error(`chrome-lock: ended an orphan Chrome (pid ${o.pid}, ${o.elapsed}, ${o.profile})`);
  let said = 0;
  try {
    for (;;) {
      const h = holder();
      // (in turn: the oldest waiter takes it)
      const first = waiters()[0];
      if (!h && first?.file === file) {
        try {
          mkdirSync(LOCK);
          writeFileSync(join(LOCK, "owner.json"), JSON.stringify({ ...me, since: Date.now() }));
          return;
        } catch {
          /* (taken in between: wait on) */
        }
      }
      if (Date.now() - said > 30_000) {
        said = Date.now();
        const queue = waiters();
        const ahead = queue.findIndex((w) => w.file === file);
        console.error(
          h
            ? `chrome-lock: waiting — Chrome held by pid ${h.pid} (${h.label}, ${Math.round((Date.now() - h.since) / 1000)} s)${ahead > 0 ? `, ${ahead} ahead` : ""}`
            : `chrome-lock: waiting — ${ahead} ahead in turn (next: pid ${queue[0]?.pid}, ${queue[0]?.label})`,
        );
      }
      await Bun.sleep(500);
    }
  } finally {
    rmSync(join(WAIT, file), { force: true });
  }
}

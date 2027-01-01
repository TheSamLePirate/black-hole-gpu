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
/** runs in front of someone who plays or watches (lab-run --now): they wait for nobody, nobody starts beside them (not `live`: the e2e's own) */
const SHOWN = join(LAB_DIR, "shown");
const SPOILED = join(LOCK, "spoiled.json");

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
  /** a measure of speed: the repository's heavy tools wait for its end too (lib/calm.ts) */
  calm?: boolean;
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
 * Whether the Mac is already this process's: the lock's living holder is itself — another copy of this module —, or one of its parents, a
 * lab-run, an e2e that starts a tool. A name in the environment proves nothing: it outlives its lab-run in whatever that one left behind.
 * (1 Jan 2027: before this, only a lab-run knew it was inside another; check-wgsl.ts in a packet waited for the packet's own lock, the Mac
 * still for 6 min.)
 */
export function inside(): boolean {
  const mine = [holder(), ...shownNow()].flatMap((h) => (h?.pid ? [h.pid] : []));
  if (!mine.length) return false;
  const all = processes();
  return mine.some((pid) => pid === process.pid || startedBy(process.pid, pid, all));
}

/** Who waits for the lock `pid` holds and was started by it: an older tree's tool, which does not know it is inside. Neither would ever end. */
export function selfWaiter(pid = process.pid, judged = new Set<string>()): Holder | null {
  // (each waiter judged once — who started it does not change —: the list of processes is not read again while others queue behind a measure)
  const w = waiters().filter((x) => !judged.has(x.file));
  if (!w.length || holder()?.pid !== pid) return null;
  for (const x of w) judged.add(x.file);
  const all = processes();
  return w.find((x) => x.pid !== pid && startedBy(x.pid, pid, all)) ?? null;
}

/** The processes registered in a folder, oldest first (the dead ones cleared). */
function registered(folder: string): (Holder & { file: string })[] {
  if (!existsSync(folder)) return [];
  const out: (Holder & { file: string })[] = [];
  for (const f of readdirSync(folder)) {
    const w = read(join(folder, f));
    if (!w || !alive(w.pid)) rmSync(join(folder, f), { force: true });
    else out.push({ ...w, file: f });
  }
  return out.sort((a, b) => a.since - b.since || a.file.localeCompare(b.file));
}
export const waiters = () => registered(WAIT);
export const shownNow = () => registered(SHOWN);

/**
 * A run in front of someone starts at once: nobody else starts until it ends (the Mac's lock is taken too when it is free, for older trees);
 * what holds the Mac already goes on beside it, and if that is a measure, it is marked spoiled. The end of it given back.
 */
export function showNow(label: string): { beside: Holder | null; end: () => void } {
  const me: Holder = { pid: process.pid, label, cwd: process.cwd(), host: hostname(), since: Date.now() };
  mkdirSync(SHOWN, { recursive: true });
  const file = join(SHOWN, `${process.pid}.json`);
  writeFileSync(file, JSON.stringify(me));
  const beside = holder();
  if (beside) spoil(label);
  else
    try {
      mkdirSync(LOCK);
      writeFileSync(join(LOCK, "owner.json"), JSON.stringify(me));
      holds = 1;
      hook();
    } catch {
      /* (taken in between: beside it) */
    }
  return {
    beside,
    end: () => {
      rmSync(file, { force: true });
      if (holds) letGo();
    },
  };
}

/** A measure under way will have no value, and by whom: read by the lab-run that holds the Mac, at its end. */
export function spoil(by: string): void {
  if (!holder()?.calm) return;
  try {
    writeFileSync(SPOILED, JSON.stringify({ by, at: Date.now() }));
  } catch {
    /* (it has just ended) */
  }
}
export function spoiledBy(): string | null {
  try {
    return (JSON.parse(readFileSync(SPOILED, "utf8")) as { by: string }).by;
  } catch {
    return null;
  }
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
export async function chromeLock(label = defaultLabel(), calm = false): Promise<() => void> {
  if (process.env.KERR_CHROME_LOCK === "0") return () => {};
  if (holds > 0 && read(join(LOCK, "owner.json"))?.pid === process.pid) holds++;
  else if (inside()) return () => {};
  else {
    await take(label, calm);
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

async function take(label: string, calm: boolean) {
  mkdirSync(WAIT, { recursive: true });
  const me: Holder = { pid: process.pid, label, cwd: process.cwd(), host: hostname(), since: Date.now(), ...(calm ? { calm } : {}) };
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
      const [shown] = shownNow();
      if (!h && !shown && first?.file === file) {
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
          shown && !h
            ? `chrome-lock: waiting — ${shown.label} runs in front of someone (pid ${shown.pid})`
            : h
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

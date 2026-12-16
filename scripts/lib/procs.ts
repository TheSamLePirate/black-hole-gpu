// Processes, the same on macOS and Linux — what the lab's scripts list and end: the test Chromes, the tests,
// the servers: ps, pkill, process groups. (Windows, the lab's PC, left on 16 Dec 2026 — D20 — and its
// PowerShell/taskkill paths with it.)

import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface Proc {
  pid: number;
  ppid: number;
  /** how long it has run, as ps's etime prints it ([[dd-]hh:]mm:ss) */
  elapsed: string;
  command: string;
}

/** Every process — or those whose command line matches `pattern`. */
export function processes(pattern?: RegExp): Proc[] {
  // (ps's output through a file: under bun test — 1.3.14, a test file under tests/ run from the repository's root — every
  // spawnSync child's output comes back empty, ps's with it: no process listed, the orphan sweeps blind during the e2e — the
  // three Chromes left on the GPU, 2 Nov 2026)
  const file = join(tmpdir(), `kerr-ps-${process.pid}-${Math.random().toString(36).slice(2, 8)}.txt`);
  Bun.spawnSync(["sh", "-c", `ps -axo pid=,ppid=,etime=,command= > '${file}'`]);
  let text = "";
  try {
    text = readFileSync(file, "utf8");
    rmSync(file, { force: true });
  } catch {
    /* (none written: none listed) */
  }
  const all = text
    .split("\n")
    .map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), elapsed: m[3]!, command: m[4]! }));
  return pattern ? all.filter((p) => pattern.test(p.command)) : all;
}

export const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** A process left behind by whoever started it: adopted by launchd/init (parent 1). */
export const orphaned = (p: Proc) => p.ppid === 1;

/** The process ended now. */
export function killTree(pid: number) {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    /* (gone meanwhile) */
  }
}

/** The Chrome every script starts (CHROME=… to choose another): where each system installs Google Chrome. */
export const CHROME =
  process.env.CHROME ?? (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");

/** A test Chrome ended — its process, and all it started (its GPU, its renderers): by its DevTools port. */
export function endChrome(proc: { pid: number; kill(): void }, port: number) {
  proc.kill();
  // (its own flag and the space after it: port 9222's pattern no other port's)
  const me = `remote-debugging-port=${port} `;
  Bun.spawnSync(["pkill", "-f", me]);
  // (a Chrome hung on the GPU — a heavy page, a hot machine — ignores the SIGTERM: three were left headless on the GPU for
  // a quarter of an hour, 2 Nov 2026, their tests long ended. 1.5 s for it to go, then SIGKILL — synchronous, so a process's
  // "exit" handler ends it too)
  Bun.spawnSync(["sh", "-c", `for i in $(seq 1 15); do pgrep -f '${me}' >/dev/null || exit 0; sleep 0.1; done; pkill -9 -f '${me}'`]);
}

// The runs a lab machine keeps (scripts/remote-runner.ts, <dir>/runs): each is a copy of the tree and what its job wrote — a film's,
// 2 to 6 GB. The mini's disk was found full on 28 Dec 2026 (0.8 GB free, 111 runs, 93 of them of one day). On the Macs a run lets its copy go
// at its end (lib/run-slim.ts). Before each run is prepared, under FREE_FLOOR of free disk, the copies still there go too, the oldest first,
// until it is back over it: those of finished runs, by the same check. The results (.job) are never removed by themselves, brought back or
// not (Sam, 30 Dec 2026), nor the copy of a run stopped, of one asked to be kept, or of the KEEP_RUNS newest.

/** the free disk wanted before a run [bytes]; KERR_RUNS_FREE_GB on the machine: another */
export const FREE_FLOOR = 40e9;
/** the newest runs, never touched by themselves (`clean --keep n` removes any, results and all) */
export const KEEP_RUNS = 10;

export interface RunState {
  id: string;
  /** undefined: prepared, not started yet (another launch's, perhaps) — left alone */
  state?: "queued" | "running" | "done";
  /** its copy of the tree is there, and may go: the job went to its end, nobody asked to keep it */
  copy?: boolean;
}

/** The runs whose copy may go, the oldest first (an id starts with its date). */
export function prunable(runs: RunState[], keep = KEEP_RUNS): string[] {
  const old = [...runs].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, Math.max(0, runs.length - keep));
  return old.filter((r) => r.state === "done" && r.copy).map((r) => r.id);
}

/** Room made before a run: the runs whose copy went, and what it says of it. A copy that cannot go is said, never in the way. */
export function pruneRuns(o: {
  runs: RunState[];
  free: () => number;
  remove: (id: string) => void;
  say: (s: string) => void;
  floor?: number;
  keep?: number;
}): string[] {
  const floor = o.floor ?? FREE_FLOOR;
  const gb = (b: number) => `${(b / 1e9).toFixed(1)} GB`;
  const before = o.free();
  if (before >= floor) return [];
  const removed: string[] = [];
  for (const id of prunable(o.runs, o.keep)) {
    if (o.free() >= floor) break;
    try {
      o.remove(id);
      removed.push(id);
    } catch (e) {
      o.say(`${id}: its copy stays — ${e instanceof Error ? e.message : e}`);
    }
  }
  const after = o.free();
  if (removed.length)
    o.say(
      `disk ${gb(before)} free, under ${gb(floor)}: the copies of ${removed.length} old runs removed, their results kept (${removed.join(", ")}) — ${gb(after)} free`,
    );
  if (after < floor)
    o.say(
      `WARNING — disk ${gb(after)} free, under ${gb(floor)}, nothing more to remove by itself: results are never removed so ` +
        "(`remote.ts fetch <id>` brings a run's back; `remote.ts clean --keep n` removes the older runs, results and all)",
    );
  return removed;
}

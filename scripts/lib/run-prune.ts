// The runs a lab machine keeps (scripts/remote-runner.ts, <dir>/runs): each is a copy of the tree and what its job wrote — a film's,
// 2 to 6 GB. The mini's disk was found full on 28 Dec 2026 (0.8 GB free, 111 runs, 93 of them of one day). So before each run is
// prepared: under FREE_FLOOR of free disk, the oldest finished runs go until it is back over it — never one whose results were
// not brought back (`remote.ts fetch` marks it, at the end of a followed run too): they are nowhere else —, nor the KEEP_RUNS newest.

/** the free disk wanted before a run [bytes]; KERR_RUNS_FREE_GB on the machine: another */
export const FREE_FLOOR = 40e9;
/** the newest runs, never removed by themselves (`clean --keep n` removes any) */
export const KEEP_RUNS = 10;

export interface RunState {
  id: string;
  /** undefined: prepared, not started yet (another launch's, perhaps) — left alone */
  state?: "queued" | "running" | "done";
  /** when its results were brought back, the job over [ms] */
  fetched?: number;
}

/** The runs that may go, the oldest first (an id starts with its date). */
export function prunable(runs: RunState[], keep = KEEP_RUNS): string[] {
  const old = [...runs].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, Math.max(0, runs.length - keep));
  return old.filter((r) => r.state === "done" && r.fetched).map((r) => r.id);
}

/** Room made before a run: the runs removed, and what it says of it. A run that cannot be removed is said, never in the way. */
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
      o.say(`${id} not removed: ${e instanceof Error ? e.message : e}`);
    }
  }
  const after = o.free();
  if (removed.length)
    o.say(
      `disk ${gb(before)} free, under ${gb(floor)}: ${removed.length} old fetched runs removed (${removed.join(", ")}) — ${gb(after)} free`,
    );
  if (after < floor) {
    const only = o.runs.filter((r) => r.state === "done" && !r.fetched).length;
    o.say(
      `WARNING — disk ${gb(after)} free, under ${gb(floor)}, nothing more to remove by itself: ${only} finished runs were never fetched ` +
        "(`remote.ts fetch <id>` brings one back; `remote.ts clean --keep n` removes them, results and all)",
    );
  }
  return removed;
}

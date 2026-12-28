// Whose turn it is on a lab machine's GPU: the job sent first among those that wait (scripts/remote-runner.ts takeGpu).

export interface Waiting {
  id: string;
  gpu: boolean;
  state: "queued" | "running" | "done";
  created: number;
  pid?: number;
}

/** The first of the waiting jobs, by the time it was sent (then by its name); a job whose worker died, or has none yet, holds nobody back. */
export function firstWaiting(jobs: readonly Waiting[], alive: (pid: number) => boolean): string | null {
  let first: Waiting | null = null;
  for (const j of jobs) {
    if (!j.gpu || j.state !== "queued" || !j.pid || !alive(j.pid)) continue;
    if (!first || j.created < first.created || (j.created === first.created && j.id < first.id)) first = j;
  }
  return first?.id ?? null;
}

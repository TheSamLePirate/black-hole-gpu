// The lab's machines measured by the Kerr Bench itself (kerr-bench/3): for each, each environment's figures — what a player's run is
// compared with on the bench's screen. The M1 Max's run is the Kerr Score's reference: its steady images a second in each environment
// make 1000 (Sam, 17 Dec 2026: « le premier bench sera fait sur ce mac, ça sera la 1000 », then kerr-mini).
//
// Written by `bun scripts/bench.ts --lab <report.json>` from a run kept in docs/perf/kerr-bench/ — never by hand. Empty until the first
// run: the score is then null (said on the screen).

export interface LabEnv {
  /** images a second (1000 / the median interval), the 95th centile of the intervals [ms], the GPU's median frame [ms] */
  fps: number;
  p95: number;
  gpuP50: number;
  /** the waits: kernels in, data settled [ms] */
  kernelsMs: number;
  dataMs: number;
  verdict: string;
}

export interface LabMachine {
  /** the class (quality/profiles.ts MACHINE_CLASSES) */
  classId: string;
  label: string;
  depth: string;
  /** ISO date, the build */
  date: string;
  build: string;
  envs: Record<string, LabEnv>;
  /** J0's flight played whole: images a second, p95 [ms] */
  journey: { fps: number; p95: number } | null;
}

/** the Kerr Score's reference machine (its run is 1000) */
export const SCORE_REFERENCE = "m1max";

export const LAB_MACHINES: LabMachine[] = [];

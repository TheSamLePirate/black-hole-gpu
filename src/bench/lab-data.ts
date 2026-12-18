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

export const LAB_MACHINES: LabMachine[] = [
  {
    classId: "kerr-mini",
    label: "kerr-mini",
    depth: "complete",
    date: "2026-12-17T23:43:55.948Z",
    build: "3aac39ad7+",
    envs: {
      gargantua: {
        fps: 60.2,
        p95: 33.1,
        gpuP50: 17.1,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
      orbit: {
        fps: 58.5,
        p95: 34.1,
        gpuP50: 18.7,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
      high: {
        fps: 59.2,
        p95: 50.6,
        gpuP50: 18.4,
        kernelsMs: 76255,
        dataMs: 8085,
        verdict: "held",
      },
      relief: {
        fps: 54.3,
        p95: 36.3,
        gpuP50: 23.8,
        kernelsMs: 0,
        dataMs: 24493,
        verdict: "held",
      },
      j0: {
        fps: 53.8,
        p95: 38.6,
        gpuP50: 23.4,
        kernelsMs: 384,
        dataMs: 60004,
        verdict: "held",
      },
      sea: {
        fps: 57.8,
        p95: 42,
        gpuP50: 20.5,
        kernelsMs: 1055,
        dataMs: 7308,
        verdict: "held",
      },
      night: {
        fps: 31.7,
        p95: 41.2,
        gpuP50: 27.3,
        kernelsMs: 0,
        dataMs: 48261,
        verdict: "held",
      },
      storm: {
        fps: 54.9,
        p95: 65,
        gpuP50: 23.3,
        kernelsMs: 0,
        dataMs: 6866,
        verdict: "near",
      },
      moon: {
        fps: 29.9,
        p95: 35.2,
        gpuP50: 29,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
      jupiter: {
        fps: 56.8,
        p95: 34.1,
        gpuP50: 23,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
    },
    journey: {
      fps: 31.2,
      p95: 50.3,
    },
  },
  {
    classId: "m1max",
    label: "M1 Max",
    depth: "complete",
    date: "2026-12-18T00:11:21.737Z",
    build: "3aac39ad7",
    envs: {
      gargantua: {
        fps: 59.9,
        p95: 17.8,
        gpuP50: 9.6,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
      orbit: {
        fps: 60.2,
        p95: 18,
        gpuP50: 9.7,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
      high: {
        fps: 60.2,
        p95: 28.9,
        gpuP50: 15.8,
        kernelsMs: 6583,
        dataMs: 13207,
        verdict: "held",
      },
      relief: {
        fps: 60.2,
        p95: 23.6,
        gpuP50: 11.6,
        kernelsMs: 0,
        dataMs: 24405,
        verdict: "held",
      },
      j0: {
        fps: 17.1,
        p95: 138.7,
        gpuP50: 61.9,
        kernelsMs: 0,
        dataMs: 60020,
        verdict: "under",
      },
      sea: {
        fps: 40.3,
        p95: 47.2,
        gpuP50: 25.1,
        kernelsMs: 1622,
        dataMs: 12777,
        verdict: "held",
      },
      night: {
        fps: 38,
        p95: 41,
        gpuP50: 26.8,
        kernelsMs: 0,
        dataMs: 60011,
        verdict: "held",
      },
      storm: {
        fps: 45.5,
        p95: 37.6,
        gpuP50: 21.7,
        kernelsMs: 0,
        dataMs: 37976,
        verdict: "held",
      },
      moon: {
        fps: 39.8,
        p95: 46.6,
        gpuP50: 26.2,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
      jupiter: {
        fps: 59.9,
        p95: 28.8,
        gpuP50: 16.7,
        kernelsMs: 0,
        dataMs: 0,
        verdict: "held",
      },
    },
    journey: {
      fps: 32.2,
      p95: 63.5,
    },
  },
];

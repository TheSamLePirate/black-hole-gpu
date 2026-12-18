// The Kerr Bench's report (kerr-bench/3, 17 Dec 2026 — Sam: « des benchmarks utiles AAA », the volunteers' data for the machines'
// settings): what a run measured on a machine, the JSON a player sends back and the machine kit reads (scripts/machine-kit.ts).
//
// Its unit is the environment (PLAN-REGLAGES-MACHINES §4, src/quality/env-places.ts — the e2e's matrix, cost and floor benches measure
// the same views): in each one, the waits before it is whole (its kernels compiled, its data in) and the loads behind them (the load
// trace, src/load/trace.ts), the game played as shipped — Game's automatic mode, its governors free, the machine's profile taken — and
// judged against the floor of the machine's class (profile-floor's rule); in the complete run, each precision knob's cost (D2's A B B A,
// its A/A noise), J0's reference flight played whole, and the profiles the optimiser draws from those costs (quality/profiles.ts
// optimise) — what « Apply » gives the game.
//
// The Kerr Score: each environment's steady images a second (1000 / the 95th centile of its intervals between new images) over the
// reference machine's in the same environment — the lab's M1 Max, measured by this bench (bench/lab-data.ts; Sam, 17 Dec 2026: its run
// makes 1000) —, their geometric mean × 1000. The quick run measures four environments: its score is partial, said so.
//
// No personal data, by construction: the report is rebuilt field by field from this schema when it is read (`cleanReport`) — the
// machine kit, the comparison and the bench's own reading go through it —; the adapter's identity is WebGPU's own, the browser its
// platform and engine (no full user agent), the machine's name only if the player typed one. A /1 or /2 report (the tracer's
// reference scenes, until 17 Dec 2026) is recognised and said older: its figures measured another thing.

import type { EnvId } from "../quality/environment";
import type { MachineFingerprint, Profile } from "../quality/profiles";
import type { TraceSpan } from "../load/trace";
import { LAB_MACHINES, type LabMachine, SCORE_REFERENCE } from "./lab-data";

export const SCHEMA = "kerr-bench/3";
/** the reports of the tracer's bench (8 Oct – 17 Dec 2026): read as older, never compared */
export const LEGACY_SCHEMAS = ["kerr-bench/1", "kerr-bench/2"];

/** a run's depth */
export type BenchDepth = "quick" | "standard" | "complete";
export const BENCH_DEPTHS: BenchDepth[] = ["quick", "standard", "complete"];

/** the environments each depth measures, in order (the black hole first: no download, its kernels the heaviest to compile) */
export const DEPTH_ENVS: Record<BenchDepth, string[]> = {
  quick: ["gargantua", "orbit", "high", "j0"],
  standard: ["gargantua", "orbit", "high", "relief", "j0", "sea", "night", "storm", "moon", "jupiter"],
  complete: ["gargantua", "orbit", "high", "relief", "j0", "sea", "night", "storm", "moon", "jupiter"],
};
/** the game played in each environment [s] */
export const PLAY_SECONDS: Record<BenchDepth, number> = { quick: 10, standard: 20, complete: 20 };
/** the complete run's cost measures: frames per measure */
export const COST_FRAMES = 60;

/** the intervals' histogram edges [ms] (a 120, 90, 60, 48, 40, 30, 24, 20, 15, 10, 5 Hz screen's, a hair over — the sheet's) */
export const HIST_EDGES_MS = [0, 8.6, 11.4, 17.2, 21.3, 25.5, 34, 42.5, 51, 68, 100, 200];

export type Verdict = "held" | "near" | "under" | "unknown";

/** the game played: the intervals between new images and the GPU's frames */
export interface EnvPlay {
  seconds: number;
  images: number;
  /** 1000 / the median interval */
  fps: number;
  p50: number;
  p95: number;
  p99: number;
  /** intervals over 33.4 ms (a 30 images/s frame missed) */
  over33: number;
  histogram: number[];
  gpuP50: number;
  gpuP95: number;
  /** what held or hid the game during the measure: frames by reason (hidden, paused, stage-0…) */
  reasons: Record<string, number>;
  /** the tracer's realtime blocks at the end, the frame time the governors aim at [ms], the canvas [px] */
  block: number;
  budgetMs: number;
  canvas: [number, number];
}

/** the loads behind an environment's wait, by the load trace's lanes */
export interface EnvLoads {
  /** the tracer's kernels compiled: how many, their summed and longest time [ms], failed */
  kernels: { n: number; ms: number; longestMs: number; failed: number };
  /** the other pipelines */
  pipelines: { n: number; ms: number; longestMs: number };
  /** the ground's tiles, the textures, the network's other requests, the workers' jobs */
  tiles: { n: number; failed: number };
  textures: { n: number };
  network: { n: number; failed: number };
  workers: { n: number };
  /** the loading's stages (the pills the player saw) */
  stages: string[];
}

/** one precision knob's cost: its lighter value against the game's own, A B B A (p50s, then p95s [ms]) */
export interface KnobRow {
  key: string;
  light: number | boolean | string;
  heavy: number | boolean | string;
  a: [number, number];
  b: [number, number];
  a95: [number, number];
  b95: [number, number];
  /** what the light value saves the frame [ms], and the A/A gap — the noise */
  saving: number;
  noise: number;
}

export interface EnvResult {
  id: string;
  /** the environment it stands for, and the one the game read there */
  env: EnvId;
  seen: EnvId | null;
  label: string;
  status: "ok" | "partial" | "error" | "skipped";
  /** what was not whole (kernels still compiling, data not settled, placed wrong…) */
  missing: string[];
  error?: string;
  /** where the craft was when measured (a flight) */
  place: { lat: number; lon: number; altSea: number; pitchDeg: number; bankDeg: number } | null;
  /** the waits [ms]: placed → the image whole (`kernelsMs`: its kernels in, no stand-in, the sky and the scene's maps — the load trace
   *  says which: `loads`); → data settled; the kernels asked again by the data */
  waits: { kernelsMs: number; dataMs: number; againMs: number };
  loads: EnvLoads;
  play: EnvPlay | null;
  /** the profile the game took there (the machine's class) */
  profile: { settings: Record<string, number | boolean | string>; source: string } | null;
  verdict: Verdict;
  /** the complete run's: each knob's cost, the governors pinned */
  costs: { pinnedBlock: number; base: { p50: number; p95: number }; rows: KnobRow[] } | null;
  vramMiB: number | null;
}

/** J0's reference flight played whole: a point a second */
export interface JourneyPoint {
  t: number;
  fps: number;
  p95: number;
  gpu: number;
  env: EnvId | null;
  tilesPending: number;
  compiling: number;
}
export interface JourneyResult {
  id: "j0-flight";
  seconds: number;
  turned: boolean;
  missing: string[];
  play: EnvPlay | null;
  points: JourneyPoint[];
  loads: EnvLoads;
  verdict: Verdict;
}

export interface MachineClassSeen {
  id: string;
  label: string;
  floorFps: number;
  aimFps: number;
  /** a class of the lab's (recognised) or the one the kit would propose */
  recognised: boolean;
  estimated: boolean;
}

export interface BenchReport {
  schema: typeof SCHEMA;
  runId: string;
  depth: BenchDepth;
  /** ISO, UTC */
  date: string;
  /** the game's build (version.json's commit), null: a development build */
  build: string | null;
  /** the page's origin and path */
  url: string;
  machineLabel: string;
  durationS: number;
  cancelled: boolean;
  browser: { platform: string; engine: string };
  gpu: { vendor: string; architecture: string; description: string; fallback: boolean };
  features: string[];
  limits: Record<string, number>;
  fingerprint: MachineFingerprint | null;
  tier: { level: number; label: string } | null;
  class: MachineClassSeen | null;
  screen: { css: [number, number]; dpr: number; gamut: string; hdr: boolean };
  viewport: [number, number, number];
  /** the page's start: the first image [ms], the loading's stages [ms] */
  boot: { firstImageMs: number | null; stages: { id: string; ms: number }[] };
  envs: EnvResult[];
  journey: JourneyResult | null;
  /** the cost measures' witnesses (rule 3): the render scale halved must cut the frame; the A/A gaps' largest */
  witness: { full: number; half: number; seen: boolean; aaMaxMs: number } | null;
  /** the profiles the optimiser draws from this machine's costs (the complete run) — « Apply » */
  proposed: { classId: string; floorFps: number; aimFps: number; profiles: Profile[] } | null;
  score: { kerrScore: number | null; partial: boolean; held: number; near: number; under: number; measured: number };
  memory: { peakMiB: number | null };
  errors: { gpu: number; caught: Record<string, number>; deviceLost: string | null };
}

// ------------------------------------------------------------------------------------------------ the figures (pure)

const q = (a: readonly number[], p: number) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))]! : 0;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/** the intervals' counts by HIST_EDGES_MS (the last bucket beyond) */
export function histogram(intervals: readonly number[]): number[] {
  const counts = HIST_EDGES_MS.map(() => 0);
  for (const v of intervals) {
    let i = HIST_EDGES_MS.length - 1;
    while (i > 0 && v < HIST_EDGES_MS[i]!) i--;
    counts[i]!++;
  }
  return counts;
}

/** a measure's figures from its intervals and GPU frames */
export function playOf(
  intervals: readonly number[],
  gpu: readonly number[],
  seconds: number,
  o: { reasons?: Record<string, number>; block?: number; budgetMs?: number; canvas?: [number, number] } = {},
): EnvPlay {
  const med = q(intervals, 0.5);
  return {
    seconds,
    images: intervals.length,
    fps: med > 0 ? r1(1000 / med) : 0,
    p50: r1(med),
    p95: r1(q(intervals, 0.95)),
    p99: r1(q(intervals, 0.99)),
    over33: intervals.filter((x) => x > 33.4).length,
    histogram: histogram(intervals),
    gpuP50: r1(q(gpu, 0.5)),
    gpuP95: r1(q(gpu, 0.95)),
    reasons: o.reasons ?? {},
    block: o.block ?? 0,
    budgetMs: r1(o.budgetMs ?? 0),
    canvas: o.canvas ?? [0, 0],
  };
}

/**
 * The floor judged (profile-floor's rule, PLAN-REGLAGES-MACHINES D5): held when the median is at the floor and the 95th centile of the
 * intervals under 1.5 times the floor's; near when the median is within 80 % of it; under otherwise.
 */
export function verdictOf(play: EnvPlay | null, floorFps: number): Verdict {
  if (!play || play.images < 10 || floorFps <= 0) return "unknown";
  if (play.fps >= floorFps && play.p95 <= 1.5 * (1000 / floorFps)) return "held";
  if (play.fps >= 0.8 * floorFps) return "near";
  return "under";
}

/** an environment's steady images a second: 1000 / the 95th centile of its intervals */
export const steadyFps = (p: EnvPlay | null) => (p && p.p95 > 0 ? 1000 / p.p95 : null);

/** the reference machine's steady images a second, by environment (empty: no reference run yet) */
export function referenceSteady(): Record<string, number> {
  const m = LAB_MACHINES.find((x) => x.classId === SCORE_REFERENCE);
  const out: Record<string, number> = {};
  for (const [id, e] of Object.entries(m?.envs ?? {})) if (e.p95 > 0) out[id] = 1000 / e.p95;
  return out;
}

/**
 * The steady images a second the score counts, at most: the destination's aim (60 images/s). Beyond it the display decides, not the
 * machine — this Mac's screen refreshes at 120 Hz, kerr-mini's at 60 (a window's frames follow the display's): a machine that holds 60
 * is not worse for its screen. The report keeps the figures as measured.
 */
export const SCORE_CAP_FPS = 60;

/** the Kerr Score: the environments' steady images a second (at most SCORE_CAP_FPS) over the reference's, their geometric mean × 1000
 *  (null: none to compare) */
export function kerrScore(envs: readonly EnvResult[], ref: Record<string, number> = referenceSteady()): number | null {
  const r: number[] = [];
  for (const e of envs) {
    const raw = steadyFps(e.play);
    const s = raw && Math.min(raw, SCORE_CAP_FPS);
    const k = ref[e.id] && Math.min(ref[e.id]!, SCORE_CAP_FPS);
    if (s && s > 0 && k && k > 0) r.push(s / k);
  }
  if (!r.length) return null;
  return Math.round(1000 * Math.exp(r.reduce((a, x) => a + Math.log(x), 0) / r.length));
}

export function scoreOf(
  envs: readonly EnvResult[],
  depth: BenchDepth,
  ref: Record<string, number> = referenceSteady(),
): BenchReport["score"] {
  const measured = envs.filter((e) => e.play);
  return {
    kerrScore: kerrScore(envs, ref),
    partial: depth === "quick" || measured.length < DEPTH_ENVS.standard.length,
    held: envs.filter((e) => e.verdict === "held").length,
    near: envs.filter((e) => e.verdict === "near").length,
    under: envs.filter((e) => e.verdict === "under").length,
    measured: measured.length,
  };
}

/** the loads behind a wait: the load trace's spans over it, by lane */
export function loadsOf(spans: readonly TraceSpan[], stages: string[] = []): EnvLoads {
  const of = (lane: TraceSpan["lane"]) => spans.filter((s) => s.lane === lane);
  const dur = (s: TraceSpan) => (s.end ?? s.start) - s.start;
  const timed = (list: TraceSpan[]) => ({
    n: list.length,
    ms: Math.round(list.reduce((a, s) => a + dur(s), 0)),
    longestMs: Math.round(list.reduce((a, s) => Math.max(a, dur(s)), 0)),
  });
  const k = of("kernels");
  return {
    kernels: { ...timed(k), failed: k.filter((s) => s.ok === false).length },
    pipelines: timed(of("pipelines")),
    tiles: { n: of("tiles").length, failed: of("tiles").filter((s) => s.ok === false).length },
    textures: { n: of("textures").length },
    network: { n: of("network").length, failed: of("network").filter((s) => s.ok === false).length },
    workers: { n: of("workers").length },
    stages: [...new Set(stages)].slice(0, 20),
  };
}

/** one knob's A B B A measures summed up (D2's) */
export function knobRow(
  key: string,
  light: KnobRow["light"],
  heavy: KnobRow["heavy"],
  a1: { p50: number; p95: number },
  b1: { p50: number; p95: number },
  b2: { p50: number; p95: number },
  a2: { p50: number; p95: number },
): KnobRow {
  return {
    key,
    light,
    heavy,
    a: [a1.p50, a2.p50],
    b: [b1.p50, b2.p50],
    a95: [a1.p95, a2.p95],
    b95: [b1.p95, b2.p95],
    saving: +((b1.p50 + b2.p50) / 2 - (a1.p50 + a2.p50) / 2).toFixed(2),
    noise: +Math.abs(a1.p50 - a2.p50).toFixed(2),
  };
}

/**
 * A lab machine's entry from one of its runs (scripts/bench.ts --lab writes it into lab-data.ts): each environment measured whole —
 * its images, its steady centile, its waits —, J0's flight. An environment not played (an error, skipped) is left out: a player's run
 * is not compared with a hole. Throws on a cancelled run or one with no environment played.
 */
export function labMachineOf(r: BenchReport, classId: string, label = r.class?.label ?? classId): LabMachine {
  if (r.cancelled) throw new Error("a cancelled run is no lab reference");
  const envs: LabMachine["envs"] = {};
  for (const e of r.envs)
    if (e.play && e.status !== "error")
      envs[e.id] = {
        fps: e.play.fps,
        p95: e.play.p95,
        gpuP50: e.play.gpuP50,
        kernelsMs: e.waits.kernelsMs,
        dataMs: e.waits.dataMs,
        verdict: e.verdict,
      };
  if (!Object.keys(envs).length) throw new Error("no environment played in this run");
  const j = r.journey?.play;
  return {
    classId,
    label,
    depth: r.depth,
    date: r.date,
    build: r.build ?? "unknown",
    envs,
    journey: j ? { fps: j.fps, p95: j.p95 } : null,
  };
}

/**
 * A run's estimated wall time [s] on a machine that has the game's data cached (the first run downloads the Earth's tiles and compiles
 * every kernel: often twice as long — the screen says so).
 */
export function estimateSeconds(depth: BenchDepth, envs = DEPTH_ENVS[depth].length): number {
  // (placed, compiled, data in: ~25 s a view on the M1 Max warm; the dwell 4 s; the play)
  let s = envs * (25 + 4 + PLAY_SECONDS[depth]);
  // (the costs: ~6 knobs × 6 measures of 60 frames, each value's kernels — ~110 s an environment; J0's flight, its 70 s and its placing)
  if (depth === "complete") s += envs * 110 + 100;
  return Math.round(s);
}

export function reportFileName(r: Pick<BenchReport, "date" | "machineLabel" | "class" | "depth">) {
  const who = (r.machineLabel || r.class?.id || "machine")
    .normalize("NFKD")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 40);
  return `kerr-bench-${who || "machine"}-${r.depth}-${r.date.slice(0, 10)}.json`;
}

// ------------------------------------------------------------------------------------------------ reading a report back

/** what reading a file gave: a report of this schema, an older one (its schema and score said), or nothing */
export type ReadReport =
  | { kind: "v3"; report: BenchReport; dropped: string[] }
  | { kind: "legacy"; schema: string; date: string; machineLabel: string; gpu: string; kerrScore: number | null };

type Leaf = "num" | "num?" | "bool" | "str" | `str:${number}` | "str?" | "rec:num" | "rec:val" | "any";
interface Fields {
  [k: string]: Spec;
}
type Spec = Leaf | readonly ["arr", Spec, number] | readonly ["tuple", Spec, number] | readonly ["obj?", Fields] | Fields;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const KEY = /^[a-zA-Z0-9_. -]{1,40}$/;

/**
 * A value rebuilt from its spec: numbers finite, strings cut, records of known value types, arrays bounded; an object's fields not in
 * its spec dropped and their paths listed. `any` is kept as JSON only for the optimiser's profiles (their settings are checked below).
 */
function clean(spec: Spec, v: unknown, path: string, dropped: string[]): unknown {
  if (spec === "num") return typeof v === "number" && Number.isFinite(v) ? v : 0;
  if (spec === "num?") return typeof v === "number" && Number.isFinite(v) ? v : null;
  if (spec === "bool") return typeof v === "boolean" ? v : false;
  if (spec === "str") return typeof v === "string" ? v.slice(0, 160) : "";
  if (spec === "str?") return typeof v === "string" ? v.slice(0, 160) : null;
  if (typeof spec === "string" && spec.startsWith("str:")) return typeof v === "string" ? v.slice(0, Number(spec.slice(4))) : "";
  if (spec === "rec:num" || spec === "rec:val") {
    const out: Record<string, number | boolean | string> = {};
    for (const [k, x] of Object.entries(isObj(v) ? v : {})) {
      if (!KEY.test(k)) {
        dropped.push(`${path}.${k}`);
        continue;
      }
      if (typeof x === "number" && Number.isFinite(x)) out[k] = x;
      else if (spec === "rec:val" && (typeof x === "boolean" || typeof x === "string")) out[k] = typeof x === "string" ? x.slice(0, 24) : x;
      else dropped.push(`${path}.${k}`);
    }
    return out;
  }
  if (spec === "any") return v === undefined ? null : JSON.parse(JSON.stringify(v ?? null));
  if (Array.isArray(spec)) {
    const [kind, inner, max] = spec as unknown as readonly [string, Spec, number];
    if (kind === "arr") return (Array.isArray(v) ? v.slice(0, max) : []).map((x, i) => clean(inner, x, `${path}.${i}`, dropped));
    if (kind === "tuple") {
      const a = Array.isArray(v) ? v : [];
      return Array.from({ length: max }, (_, i) => clean(inner, a[i], `${path}.${i}`, dropped));
    }
    if (kind === "obj?") return isObj(v) ? clean(inner as unknown as Record<string, Spec>, v, path, dropped) : null;
  }
  const fields = spec as Record<string, Spec>;
  const o = isObj(v) ? v : {};
  for (const k of Object.keys(o)) if (!(k in fields)) dropped.push(path ? `${path}.${k}` : k);
  const out: Record<string, unknown> = {};
  for (const [k, s] of Object.entries(fields)) out[k] = clean(s, o[k], path ? `${path}.${k}` : k, dropped);
  return out;
}

const PLAY: Spec = {
  seconds: "num",
  images: "num",
  fps: "num",
  p50: "num",
  p95: "num",
  p99: "num",
  over33: "num",
  histogram: ["arr", "num", 32],
  gpuP50: "num",
  gpuP95: "num",
  reasons: "rec:num",
  block: "num",
  budgetMs: "num",
  canvas: ["tuple", "num", 2],
};
const LOADS: Spec = {
  kernels: { n: "num", ms: "num", longestMs: "num", failed: "num" },
  pipelines: { n: "num", ms: "num", longestMs: "num" },
  tiles: { n: "num", failed: "num" },
  textures: { n: "num" },
  network: { n: "num", failed: "num" },
  workers: { n: "num" },
  stages: ["arr", "str:60", 20],
};
const ENV: Spec = {
  id: "str:20",
  env: "str:12",
  seen: "str?",
  label: "str:80",
  status: "str:10",
  missing: ["arr", "str:200", 12],
  error: "str?",
  place: ["obj?", { lat: "num", lon: "num", altSea: "num", pitchDeg: "num", bankDeg: "num" }],
  waits: { kernelsMs: "num", dataMs: "num", againMs: "num" },
  loads: LOADS,
  play: ["obj?", PLAY as Record<string, Spec>],
  profile: ["obj?", { settings: "rec:val", source: "str:160" }],
  verdict: "str:8",
  costs: [
    "obj?",
    {
      pinnedBlock: "num",
      base: { p50: "num", p95: "num" },
      rows: [
        "arr",
        {
          key: "str:30",
          light: "any",
          heavy: "any",
          a: ["tuple", "num", 2],
          b: ["tuple", "num", 2],
          a95: ["tuple", "num", 2],
          b95: ["tuple", "num", 2],
          saving: "num",
          noise: "num",
        },
        16,
      ],
    },
  ],
  vramMiB: "num?",
};
const REPORT: Record<string, Spec> = {
  schema: "str:20",
  runId: "str:40",
  depth: "str:10",
  date: "str:40",
  build: "str?",
  url: "str:120",
  machineLabel: "str:80",
  durationS: "num",
  cancelled: "bool",
  browser: { platform: "str:40", engine: "str:40" },
  gpu: { vendor: "str:60", architecture: "str:60", description: "str", fallback: "bool" },
  features: ["arr", "str:60", 64],
  limits: "rec:num",
  fingerprint: [
    "obj?",
    {
      vendor: "str:60",
      architecture: "str:60",
      description: "str",
      cores: "num",
      memoryGB: "num",
      screen: ["tuple", "num", 2],
      dpr: "num",
      refreshMs: "num",
      windows: "bool",
      tierLevel: "num",
    },
  ],
  tier: ["obj?", { level: "num", label: "str:80" }],
  class: ["obj?", { id: "str:60", label: "str:80", floorFps: "num", aimFps: "num", recognised: "bool", estimated: "bool" }],
  screen: { css: ["tuple", "num", 2], dpr: "num", gamut: "str:10", hdr: "bool" },
  viewport: ["tuple", "num", 3],
  boot: { firstImageMs: "num?", stages: ["arr", { id: "str:40", ms: "num" }, 40] },
  envs: ["arr", ENV, 16],
  journey: [
    "obj?",
    {
      id: "str:12",
      seconds: "num",
      turned: "bool",
      missing: ["arr", "str:200", 12],
      play: ["obj?", PLAY as Record<string, Spec>],
      points: ["arr", { t: "num", fps: "num", p95: "num", gpu: "num", env: "str?", tilesPending: "num", compiling: "num" }, 200],
      loads: LOADS,
      verdict: "str:8",
    },
  ],
  witness: ["obj?", { full: "num", half: "num", seen: "bool", aaMaxMs: "num" }],
  proposed: [
    "obj?",
    {
      classId: "str:60",
      floorFps: "num",
      aimFps: "num",
      profiles: [
        "arr",
        {
          machine: "str:60",
          env: "str:12",
          settings: "rec:val",
          p95: "num",
          p95Estimated: "num",
          governorsMs: "num",
          source: "str:160",
        },
        16,
      ],
    },
  ],
  score: { kerrScore: "num?", partial: "bool", held: "num", near: "num", under: "num", measured: "num" },
  memory: { peakMiB: "num?" },
  errors: { gpu: "num", caught: "rec:num", deviceLost: "str?" },
};

const VERDICTS: Verdict[] = ["held", "near", "under", "unknown"];

/**
 * A report read back (a file dropped on the screen, the machine kit): rebuilt from the schema, what it does not name dropped and listed.
 * An older report is recognised (its schema, its date, its score) and never compared. Throws on anything else.
 */
export function readReport(raw: unknown): ReadReport {
  if (!isObj(raw)) throw new Error("not a Kerr Bench report");
  if (typeof raw.schema === "string" && LEGACY_SCHEMAS.includes(raw.schema)) {
    const sys = isObj(raw.system) ? raw.system : {};
    const gpu = isObj(sys.gpu) ? sys.gpu : {};
    const score = isObj(raw.score) ? raw.score : {};
    const app = isObj(raw.app) ? raw.app : {};
    return {
      kind: "legacy",
      schema: raw.schema,
      date: typeof app.date === "string" ? app.date.slice(0, 40) : "",
      machineLabel: typeof raw.machineLabel === "string" ? raw.machineLabel.slice(0, 80) : "",
      gpu: [gpu.vendor, gpu.architecture, gpu.description]
        .filter((x) => typeof x === "string" && x)
        .join(" ")
        .slice(0, 160),
      kerrScore: typeof score.kerrScore === "number" ? score.kerrScore : null,
    };
  }
  if (raw.schema !== SCHEMA) throw new Error(`not a Kerr Bench report (schema ${JSON.stringify(raw.schema ?? null)})`);
  const dropped: string[] = [];
  const r = clean(REPORT, raw, "", dropped) as BenchReport;
  if (!["quick", "standard", "complete"].includes(r.depth)) throw new Error(`a report of depth "${r.depth}": unknown`);
  if (!Array.isArray(raw.envs)) throw new Error("a report with no environments");
  for (const e of r.envs) {
    if (!VERDICTS.includes(e.verdict)) e.verdict = "unknown";
    if (!["ok", "partial", "error", "skipped"].includes(e.status)) e.status = "error";
    // (a knob's values: a number, a boolean or a short string — the optimiser's — nothing else)
    for (const k of e.costs?.rows ?? [])
      for (const f of ["light", "heavy"] as const) {
        const v = k[f];
        if (!(typeof v === "number" || typeof v === "boolean" || typeof v === "string")) {
          dropped.push(`envs.${e.id}.costs.${k.key}.${f}`);
          k[f] = 0;
        } else if (typeof v === "string") k[f] = v.slice(0, 24);
      }
  }
  if (r.journey && !VERDICTS.includes(r.journey.verdict)) r.journey.verdict = "unknown";
  return { kind: "v3", report: r, dropped };
}

// ------------------------------------------------------------------------------------------------ the cost sheet

/**
 * A complete run's costs as the cost bench's sheet (tests/e2e/probes/env-cost.e2e.test.ts — docs/progress/reglages-machines/couts-env/):
 * the machine kit reads it, `scripts/profiles.ts --write` optimises the profiles from it once the class is known. Null: no costs.
 * The machine named by its class (recognised, else the label given, else the proposal) — never a host's name.
 */
export function costSheetOf(r: BenchReport, label?: string) {
  const envs = r.envs.filter((e) => e.costs?.rows.length);
  if (!envs.length) return null;
  const machine = r.class?.recognised ? r.class.id : label || r.class?.id || "volunteer";
  return {
    machine,
    commit: r.build ?? "",
    at: r.date,
    frames: COST_FRAMES,
    source: `Kerr Bench ${r.runId.slice(0, 8)}`,
    seen: { fingerprint: r.fingerprint, class: r.class?.recognised ? r.class.id : null },
    witness: r.witness ? { full: r.witness.full, half: r.witness.half } : null,
    envs: envs.map((e) => ({
      id: e.id,
      code: e.env,
      seen: e.seen,
      label: e.label,
      missing: e.missing,
      pinnedBlock: e.costs!.pinnedBlock,
      base: e.costs!.base,
      costs: e.costs!.rows,
    })),
  };
}

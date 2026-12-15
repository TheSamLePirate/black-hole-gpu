// PLAN-REGLAGES-MACHINES D3–D4 (= RM5, RM7) — the profiles: for a class of machine and an environment (quality/environment.ts), the
// precision values the game takes by itself in Game's automatic mode. The one authority (plan §3): the game, the e2e, the benches and
// the films read a profile through `profileFor` and the machine through `recogniseMachine`.
//
// - The machine: a fingerprint read at start (the adapter's identity, the cores, the memory, the screen and its refresh) matched against
//   the classes measured (`MACHINE_CLASSES`); an unknown machine has none — the game keeps its guessed tier (tier.ts) and may propose
//   the nearest class (D1: proposed, never imposed).
// - The optimiser (`optimise`, D3): from D2's cost sheet of a machine (tests/e2e/probes/env-cost.e2e.test.ts — each precision knob's
//   saving in each environment, with its A/A noise), the fewest precision losses that bring the frame's 95th centile under the
//   machine's budget, the cheapest loss first. Only precision (Sam's D6): the sheet holds no content knob. The losses are weighed by a
//   reading of what each knob removes (`LOSS`), provisional until the quality probes and Sam's votes (RM3, RM4) replace it.
// - The budget itself is the first precision a profile sets: the frame time the governors aim at (`realtimeBudget`) — the Game
//   quality's 16 ms on every machine made kerr-mini's governors lower its resolution for a rate it does not aim at (25 images/s: 40 ms,
//   Sam's 13 Nov decision).
//
// Pure: no DOM, no GPU. The data (`PROFILES`, profiles-data.ts) are written by `bun scripts/profiles.ts --write` from the sheets kept
// in docs/progress/reglages-machines/couts-env/.

import type { Settings } from "../settings";
import type { EnvId } from "./environment";

export interface MachineFingerprint {
  vendor: string;
  architecture: string;
  description: string;
  /** navigator.hardwareConcurrency */
  cores: number;
  /** navigator.deviceMemory [GB] (capped at 8 by the browsers) */
  memoryGB: number;
  /** the screen [CSS px] and its pixel ratio */
  screen: [number, number];
  dpr: number;
  /** the display's refresh interval measured by the loop [ms] (0: not yet) */
  refreshMs: number;
}

export interface MachineClass {
  id: string;
  label: string;
  /** the floor and the aim, images/s (Sam's D5: 30 on the M1 Max, 24 on kerr-mini; the aims 60 and 25) */
  floorFps: number;
  aimFps: number;
  /** how it is told from the others: every field given must match */
  match: { vendor?: RegExp; architecture?: RegExp; cores?: number; dpr?: number; refreshHz?: [number, number] };
}

/** the classes measured (the lab's two Macs): Apple GPUs say no model — told apart by their cores and their screen's pixel ratio (the
 *  refresh is no sign: the loop measures it, a slow boot reads its frame time — kerr-mini read 50 ms, 15 Dec 2026, run
 *  20261215-210958-d4-machine-mini) */
export const MACHINE_CLASSES: MachineClass[] = [
  {
    id: "m1max",
    label: "M1 Max",
    floorFps: 30,
    aimFps: 60,
    match: { vendor: /apple/i, cores: 10 },
  },
  {
    id: "kerr-mini",
    label: "kerr-mini",
    floorFps: 24,
    aimFps: 25,
    match: { vendor: /apple/i, cores: 8, dpr: 1 },
  },
];

/** the class a fingerprint belongs to, null when none matches (an unknown machine) */
export function recogniseMachine(fp: MachineFingerprint, classes = MACHINE_CLASSES): MachineClass | null {
  const hz = fp.refreshMs > 0 ? 1000 / fp.refreshMs : 0;
  for (const c of classes) {
    const m = c.match;
    if (m.vendor && !m.vendor.test(fp.vendor)) continue;
    if (m.architecture && !m.architecture.test(fp.architecture)) continue;
    if (m.cores !== undefined && m.cores !== fp.cores) continue;
    if (m.dpr !== undefined && m.dpr !== fp.dpr) continue;
    if (m.refreshHz && !(hz >= m.refreshHz[0] && hz <= m.refreshHz[1])) continue;
    return c;
  }
  return null;
}

type Value = number | boolean | string;

/** one knob's line of D2's sheet: its lighter value's saving on the frame [ms] and the A/A noise [ms] */
export interface KnobCost {
  key: string;
  light: Value;
  heavy: Value;
  saving: number;
  noise: number;
}
export interface EnvCosts {
  /** the matrix's id ("orbit", "relief"…) and the environment it stands for */
  id: string;
  env: EnvId;
  base: { p50: number; p95: number };
  costs: KnobCost[];
}

/** what each lighter value removes, weighed (a reading — RM3/RM4 to replace it): the cheapest loss first */
export const LOSS: Record<string, number> = {
  motionDetail: 0.5,
  farFieldLut: 0.5,
  earthRasterShading: 0.5,
  realtimeSteps: 1,
  realtimeEps: 1,
  denoise: 1.5,
  cloudDetail: 1.5,
  earthRasterScale: 2,
  realtimeSubsampling: 2,
  pixelRatio: 3,
};
/** a saving counted only past this and twice its noise [ms] */
export const SAVING_MIN_MS = 0.3;
/**
 * The knobs the governors already turn against the budget in Game's automatic mode — the dynamic resolution (pixelRatio, and the raster's
 * scale under it: game/governor.ts rasterScale is null with it on), the tracer's blocks (realtimeSubsampling "auto", renderer
 * adaptBlock), the raster's shading rate ("auto", renderer adaptRasterRate). A profile never pins them (a pinned one would stop its
 * governor): their savings on the sheet say how much the governors can take back by themselves once the budget is right.
 */
export const GOVERNED = new Set(["pixelRatio", "earthRasterScale", "realtimeSubsampling", "earthRasterShading"]);

export interface Profile {
  machine: string;
  env: EnvId;
  /** the values taken in Game's automatic mode (precision only) */
  settings: Partial<Settings>;
  /** the frame's p95 measured with the game's own values, and estimated with the profile's [ms] — an estimate until RM6 plays it */
  p95: number;
  p95Estimated: number;
  /** what the governors can take back by themselves (GOVERNED's savings, × p95/p50) [ms] — an estimate: measured at one value each */
  governorsMs: number;
  /** where it comes from: the sheet's commit and date */
  source: string;
}

/**
 * D3 — one environment's profile on a machine: its budget (the machine's aim — what the governors steer to), then, only where the
 * governors at their lightest would still leave the frame's p95 over the floor's interval, the lighter values of the knobs they do not
 * turn, the cheapest loss per millisecond saved first, each saving above SAVING_MIN_MS and twice its noise.
 */
export function optimise(c: EnvCosts, machine: MachineClass, source: string): Profile {
  const budgetMs = 1000 / machine.aimFps;
  const floorMs = 1000 / machine.floorFps;
  const settings: Partial<Settings> = { realtimeBudget: Math.round(budgetMs) };
  const ratio = c.base.p50 > 0 ? c.base.p95 / c.base.p50 : 1;
  const counts = (k: KnobCost) => k.saving > SAVING_MIN_MS && k.saving > 2 * k.noise;
  const governorsMs = c.costs.filter((k) => GOVERNED.has(k.key) && counts(k)).reduce((a, k) => a + k.saving * ratio, 0);
  let p95 = c.base.p95 - governorsMs;
  const useful = c.costs
    .filter((k) => counts(k) && !GOVERNED.has(k.key) && LOSS[k.key] !== undefined)
    .sort((a, b) => LOSS[a.key]! / a.saving - LOSS[b.key]! / b.saving);
  for (const k of useful) {
    if (p95 <= floorMs) break;
    (settings as Record<string, Value>)[k.key] = k.light;
    p95 -= k.saving * ratio;
  }
  return {
    machine: machine.id,
    env: c.env,
    settings,
    p95: c.base.p95,
    p95Estimated: +Math.max(0, p95).toFixed(2),
    governorsMs: +governorsMs.toFixed(2),
    source,
  };
}

/** the profile of a machine in an environment, null when none was measured */
export function profileFor(machine: string | null, env: EnvId | null, profiles: readonly Profile[]): Profile | null {
  if (!machine || !env) return null;
  return profiles.find((p) => p.machine === machine && p.env === env) ?? null;
}

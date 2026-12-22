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
//   quality's 16 ms on every machine made kerr-mini's governors lower its resolution for a rate it does not aim at (25 images/s: 40 ms then — 30 since 16 Dec, D19 —,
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
  /** EW1: a Windows PC (the user agent's platform), and the hardware tier the game holds — guessed, then measured (tier.ts) */
  windows?: boolean;
  tierLevel?: number;
}

export interface MachineClass {
  id: string;
  label: string;
  /** the floor and the aim, images/s (Sam's D5: 30 on the M1 Max, 24 on kerr-mini; the aims 60 and 25) */
  floorFps: number;
  aimFps: number;
  /** the frame rate cap the game takes on this machine when the player's is « Auto » (settings.fpsCap 0 — quality-policy
   *  effectiveFpsCap); none: the display's rate */
  fpsCap?: 30 | 60 | 120;
  /** the GPU's frame time hot (the state a long play leaves it in) over cool (the bench's) — the floor is judged sustained (J0 §2) */
  heat?: number;
  /** how it is told from the others: every field given must match (`tierMax`: the tier held at most — measured down from a guess) */
  match: {
    vendor?: RegExp;
    architecture?: RegExp;
    cores?: number;
    dpr?: number;
    refreshHz?: [number, number];
    windows?: boolean;
    tierMax?: number;
  };
  /** EW1: a class with no sheet of its own takes another's measured profiles — its precision values, its own budget —, estimated */
  borrows?: string;
  /** its figures estimated (no machine of the class measured): said wherever it is shown */
  estimated?: boolean;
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
    // (Sam, 18 Dec 2026: « Plafond 60fps sur M1 » — the game bounded at 60 by default: its 120 Hz screen otherwise asks the GPU for
    // twice the images of its aim, the machine heats up (the Kerr Bench's reference runs ended under Heavy pressure, docs/perf/kerr-bench/))
    fpsCap: 60,
    // (15 Dec 2026, D's big e2e: GPU p50 at J0 16.5 → 25.4 ms, at the sea 16.9 → 25.2 ms, the machine at 90 °C after an hour of runs)
    heat: 1.5,
    match: { vendor: /apple/i, cores: 10 },
  },
  {
    id: "kerr-mini",
    label: "kerr-mini",
    floorFps: 24,
    // (Sam, 16 Dec 2026 — D19/Q26: its screen runs at 60 Hz, not 50: aim 30, two refreshes — frameBudget quantises 33 ms to 2 × 16.7 ×
    // 0.9 = 30 ms, as the 40 ms of the old aim of 25 already did —, the floor 24)
    aimFps: 30,
    match: { vendor: /apple/i, cores: 8, dpr: 1 },
  },
  {
    // (EW3 — the lab's Windows laptop, Louis's: RTX 4060 Laptop « nvidia / lovelace » (Chrome says no model), i5-12450H's 12 threads,
    // a 1366×768 screen at 1× and 144 Hz. Sam, 22 Dec 2026: floor 30, aim 60. Its sheet: the machine kit's, the same day (orbit and
    // Gargantua measured, the relief left out — docs/progress/reglages-machines/kit/louis-pc-2026-12-22.json). Before windows-small:
    // the machine itself, at whatever tier its governor measures. No frame rate cap of its own (the « Auto » cap is its screen's 144):
    // not decided.)
    id: "louis-pc",
    label: "louis-pc (RTX 4060 Laptop)",
    floorFps: 30,
    aimFps: 60,
    match: { vendor: /nvidia/i, architecture: /lovelace/i, cores: 12, dpr: 1, windows: true },
  },
  {
    // (PLAN-REGLAGES-MACHINES EW1 — Sam's D30, Q28, 16 Dec 2026: a small graphics card, GTX 1650 / RX 6400 class, floor 30. A dedicated
    // NVIDIA or AMD card on Windows is guessed at tier 3 (tier.ts) — a small one measured down to 2 or under by the tier's governor —:
    // told by that measured tier. No such machine in the lab: its profiles kerr-mini's, the lightest measured — the precision values,
    // its own budget —, estimated until EW3 plays one. Aim: the game's 60 (Sam fixed the floor only).)
    id: "windows-small",
    label: "Windows, small graphics card (estimated)",
    floorFps: 30,
    aimFps: 60,
    match: { vendor: /nvidia|amd|ati/i, windows: true, tierMax: 2 },
    borrows: "kerr-mini",
    estimated: true,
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
    if (m.windows !== undefined && m.windows !== !!fp.windows) continue;
    if (m.tierMax !== undefined && !(fp.tierLevel !== undefined && fp.tierLevel <= m.tierMax)) continue;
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
/** the estimated p95 aimed under the floor's interval by this margin: the game's frames spike more than the bench's — D's big e2e,
 *  15 Dec 2026, kerr-mini at the sea: GPU p95/p50 2.0 in flight against 1.17 at the bench, the floor's p95 missed by 5 % with the
 *  estimate under it */
export const FLOOR_MARGIN = 0.9;
/**
 * The knobs a governor turns against the budget in Game's automatic mode in every environment: the tracer's blocks
 * (realtimeSubsampling "auto", renderer adaptBlock). A profile never pins them (a pinned one would stop its governor): their savings on
 * the sheet say how much the governor takes back by itself once the budget is right.
 * Not the others, read in the code after D's big e2e (15 Dec 2026, kerr-mini 20 images/s at 9 km with the right budget): on the Earth
 * with its material (shadeLite, renderer.rasterLiteNow) the governor holds the scale at the raster's own (game/governor.ts: `raster &&
 * rasterLiteActive → rasterTop()`, earthRasterScale) and the shading rate "auto" is 1 (renderer earthOne, J2-7) — nothing there
 * follows the budget but the sky's blocks; the scale is lowered only off the Earth's material, once the blocks are coarse. So the
 * resolution's knobs (pixelRatio, earthRasterScale) and the raster's rate are the profile's.
 */
export const GOVERNED = new Set(["realtimeSubsampling"]);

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
  // (the floor in the state a long play leaves the machine in: the bench's cool frame times multiplied by its heat)
  const floorMs = (FLOOR_MARGIN * (1000 / machine.floorFps)) / (machine.heat ?? 1);
  const settings: Partial<Settings> = { realtimeBudget: Math.round(budgetMs) };
  const ratio = c.base.p50 > 0 ? c.base.p95 / c.base.p50 : 1;
  const counts = (k: KnobCost) => k.saving > SAVING_MIN_MS && k.saving > 2 * k.noise;
  const governorsMs = c.costs.filter((k) => GOVERNED.has(k.key) && counts(k)).reduce((a, k) => a + k.saving * ratio, 0);
  let p95 = c.base.p95 - governorsMs;
  // (the rank, a loss per millisecond: a ladder's deeper step by its saving beyond the step before and a loss growing with its depth —
  // the ratio's 0.6 taken only once 0.75 is not enough)
  const rank = (k: KnobCost) => {
    const steps = c.costs.filter((x) => x.key === k.key && x.saving > 0).sort((a, b) => a.saving - b.saving);
    const i = steps.indexOf(k);
    const marginal = i > 0 ? k.saving - steps[i - 1]!.saving : k.saving;
    return marginal > 0 ? (LOSS[k.key]! * (i + 1)) / marginal : Number.POSITIVE_INFINITY;
  };
  const useful = c.costs.filter((k) => counts(k) && !GOVERNED.has(k.key) && LOSS[k.key] !== undefined).sort((a, b) => rank(a) - rank(b));
  // (a knob measured at two lighter values — the ratio's 0.75 and 0.6 — is a ladder: its deeper step saves only what the step before
  // had not; never counted twice)
  const taken = new Map<string, number>();
  const take = (k: KnobCost) => {
    const before = taken.get(k.key) ?? 0;
    if (k.saving <= before) return;
    (settings as Record<string, Value>)[k.key] = k.light;
    p95 -= (k.saving - before) * ratio;
    taken.set(k.key, k.saving);
  };
  for (const k of useful) {
    if (p95 <= floorMs) break;
    take(k);
  }
  // (still over: the weaker savings — above their noise, under twice it —, the cheapest loss first. The M1 Max's storm sheet was all
  // of them, 15 Dec 2026: nothing applied, its frame left at 55 ms p95 for a 33 ms floor)
  const weak = c.costs
    .filter((k) => !counts(k) && k.saving > SAVING_MIN_MS && k.saving > k.noise && !GOVERNED.has(k.key) && LOSS[k.key] !== undefined)
    .sort((a, b) => rank(a) - rank(b));
  for (const k of weak) {
    if (p95 <= floorMs) break;
    take(k);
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
export function profileFor(
  machine: string | null,
  env: EnvId | null,
  profiles: readonly Profile[],
  classes: readonly MachineClass[] = MACHINE_CLASSES,
): Profile | null {
  if (!machine || !env) return null;
  const own = profiles.find((p) => p.machine === machine && p.env === env);
  if (own) return own;
  // (EW1: a class that borrows — no sheet of its own —: the lender's profile, its budget the class's aim, said estimated)
  const c = classes.find((x) => x.id === machine);
  const lent = c?.borrows ? profiles.find((p) => p.machine === c.borrows && p.env === env) : undefined;
  if (!c || !lent) return null;
  const key = `${machine}|${env}`;
  let p = BORROWED.get(key);
  if (!p || p.source !== `${lent.source} (borrowed from ${c.borrows}, estimated)`)
    BORROWED.set(
      key,
      (p = {
        ...lent,
        machine,
        settings: { ...lent.settings, realtimeBudget: Math.round(1000 / c.aimFps) },
        source: `${lent.source} (borrowed from ${c.borrows}, estimated)`,
      }),
    );
  return p;
}
/** the borrowed profiles made, one object each (the caller tells a change of profile by identity — machine.ts) */
const BORROWED = new Map<string, Profile>();

/**
 * RM13 — the machine kit's proposal for a machine no class recognises: a class told by its adapter's vendor, its cores and its screen's
 * ratio (the lab's Macs are told so), Sam's floor and aim to set (the M1 Max's 30 and 60 as the starting point). Printed by
 * scripts/machine-kit.ts, written into MACHINE_CLASSES by hand — a machine's floor is Sam's decision.
 */
export function proposeClass(fp: MachineFingerprint, id: string): MachineClass {
  const vendor = fp.vendor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return {
    id,
    label: id,
    floorFps: 30,
    aimFps: 60,
    match: { ...(vendor ? { vendor: new RegExp(vendor, "i") } : {}), cores: fp.cores, dpr: fp.dpr },
  };
}

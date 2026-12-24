import { defaultSettings, type LightToggle, QUALITY, type Settings } from "./settings";
import type { Tier } from "./tier";

/** (PLAN-REGLAGES-MACHINES D4) a machine's profile in this environment, as the policy reads it (quality/profiles.ts Profile) */
export interface ProfileValues {
  settings: Partial<Pick<Settings, "realtimeEps" | "realtimeSteps" | "realtimeBudget">> & Partial<Settings>;
}

/** A small machine's lightening on (PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026): "on" always, "off" never, "auto"
 *  on a modest device — tier ≤ 1: a tablet, a phone, an integrated GPU, 4 GB of memory, the software adapter. */
export function lightOn(toggle: LightToggle, tier: Pick<Tier, "level">): boolean {
  return toggle === "on" || (toggle === "auto" && tier.level <= 1);
}

const STEPS = [150, 250, 350, Infinity, Infinity] as const;
const EPS = [0.18, 0.14, 0.1, 0, 0] as const;
const SPP = [16, 16, Infinity, Infinity, Infinity] as const;
const NOISE = [0.03, 0.03, 0, 0, 0] as const;

/** The dynamic resolution at work: the render scale governed, within the tier's pixel budget — at any
 * quality where it is turned on (the Game quality turns it on). */
export function dynamicResolutionOn(s: Pick<Settings, "dynamicResolution" | "realtimeSubsampling">): boolean {
  return s.dynamicResolution && s.realtimeSubsampling === "auto";
}

/** Only Game's automatic mode delegates quality to the GPU governor. */
export function automaticQuality(s: Pick<Settings, "quality" | "dynamicResolution" | "realtimeSubsampling">): boolean {
  return s.quality === "game" && dynamicResolutionOn(s);
}

/** (D4) the frame time the governors aim at: the machine's profile's in Game's automatic mode, the budget not changed by hand; else the
 *  setting's */
export function governedBudget(
  s: Pick<Settings, "quality" | "dynamicResolution" | "realtimeSubsampling" | "realtimeBudget">,
  profile: ProfileValues | null,
): number {
  const p = profile?.settings.realtimeBudget;
  return p !== undefined && automaticQuality(s) && s.realtimeBudget === QUALITY.game.realtimeBudget ? p : s.realtimeBudget;
}

/** Under this altitude [km] the raster's last ring, ±155 km, passes the horizon. */
const RASTER_SKY_KM = 1.5;
/**
 * The finest block of the trace while it draws the Earth's sky alone over the raster's ground — one ray a block × block pixels, the
 * history filling the rest; 1: no floor, the governor's own choice (renderer.adaptBlock).
 * - Under RASTER_SKY_KM: 16 (TERRE-UNREAL U6).
 * - Higher, the far ground drawn by the raster to the horizon (renderer.farGround) and the clouds by their own pass: 4 — a fast GPU went
 *   to one ray a pixel, 8–10 ms of an M1 Max's frame for a sky at infinity; at 4, under 1 ms and the image within the measure's noise
 *   (23 Dec 2026). 16 blurs the limb seen from 60 km.
 * - … the stars out: 2 — at 4 the Milky Way's structure lost a fifth of its sharpness, at 2 two or three per cent.
 */
export function skyBlockFloor(o: { altKm: number; farGround: boolean; cloudPass: boolean; stars: boolean }): 1 | 2 | 4 | 16 {
  if (o.altKm < RASTER_SKY_KM) return 16;
  if (!o.farGround || !o.cloudPass) return 1;
  return o.stars ? 2 : 4;
}

/** The frame rate cap in force [images/s, 0: none — the display's rate]: the player's, or with « Auto » (0) the recognised machine
 *  class's (quality/profiles.ts MachineClass.fpsCap — Sam, 18 Dec 2026: 60 on the M1 Max). Read by the main loop's cap and by the
 *  renderer's frameBudget. */
export function effectiveFpsCap(s: Pick<Settings, "fpsCap">, classCap: number | undefined): number {
  return s.fpsCap > 0 ? s.fpsCap : (classCap ?? 0);
}

/**
 * Effective live values. Game's automatic mode caps them by the tier — only the values the Game
 * quality set: one raised or lowered by hand (the panel's "Custom") is the player's, kept as set
 * (audit M8). A disabled noise threshold stays disabled.
 */
export function effectiveQuality(s: Settings, tier: Tier, profile: ProfileValues | null = null) {
  const auto = automaticQuality(s);
  const level = tier.level;
  const governed = (k: "realtimeSteps" | "realtimeEps" | "targetSpp" | "noiseThreshold") => auto && s[k] === QUALITY.game[k];
  // (D4: the machine's measured profile, where it has one, in place of the tier's guessed caps — rule 2: the guess loses its path
  // where a measure exists)
  const P = profile?.settings;
  const result = {
    realtimeSteps: governed("realtimeSteps") ? (P?.realtimeSteps ?? Math.min(s.realtimeSteps, STEPS[level])) : s.realtimeSteps,
    realtimeEps: governed("realtimeEps") ? (P?.realtimeEps ?? Math.max(s.realtimeEps, EPS[level])) : s.realtimeEps,
    targetSpp: governed("targetSpp") ? Math.min(s.targetSpp, SPP[level]) : s.targetSpp,
    noiseThreshold: governed("noiseThreshold") && s.noiseThreshold > 0 ? Math.max(s.noiseThreshold, NOISE[level]) : s.noiseThreshold,
  };
  return {
    ...result,
    capped:
      result.realtimeSteps !== s.realtimeSteps ||
      result.realtimeEps !== s.realtimeEps ||
      result.targetSpp !== s.targetSpp ||
      result.noiseThreshold !== s.noiseThreshold,
  };
}

/**
 * The Earth's maps after all camera/vessel requests: a weak tier's live view in Game automatic keeps
 * the medium ones (the high cube is ~60 MB of network and ~96 MB of VRAM — plan §3.5), an export (the
 * frame drawn into another target than the live one) keeps its choice; memory failures cap both.
 * The ground a craft stands on is the relief drawn (renderer.ts: requestEarthMaps), so with no terrain
 * tile under it the collision ground follows this choice — the hardware tier's, deliberately: what is
 * hit is what is seen, and the high heights for the physics alone would be 64 MB more of CPU memory on
 * the weakest devices.
 */
export function earthMapQuality(
  wanted: "med" | "high" | null,
  automatic: boolean,
  exporting: boolean,
  tier: Tier,
  memoryCap: "none" | "med" | "high",
): "med" | "high" | null {
  if (wanted === null || memoryCap === "none") return null;
  return wanted === "high" && (memoryCap === "med" || (automatic && !exporting && tier.level <= 1)) ? "med" : wanted;
}

/** Promotion requires stable live work and unused budget, whether pixels or precision are capped —
 * and no Kerr Bench running: a tier changed mid-run (and remembered) would change the steps it measures. */
export function promotionEligible(o: {
  automatic: boolean;
  benching: boolean;
  stable: boolean;
  pixelCapped: boolean;
  precisionCapped: boolean;
  tier: Tier;
  scale: number;
  block: number;
  sinceDemotionMs: number;
  measuredMs: number;
  budgetMs: number;
}): boolean {
  return (
    o.automatic &&
    !o.benching &&
    o.stable &&
    (o.pixelCapped || o.precisionCapped || o.tier.level <= 1) &&
    o.scale === 1 &&
    o.block <= 4 &&
    o.sinceDemotionMs > 60_000 &&
    o.measuredMs > 0 &&
    o.measuredMs < 0.5 * o.budgetMs
  );
}

/** Demotion — the promotion's missing half (plan §3.4): over the budget and a half at the coarsest
 * block and the smallest scale, the live work stable; never while a Kerr Bench runs. */
export function demotionEligible(o: {
  automatic: boolean;
  benching: boolean;
  stable: boolean;
  scale: number;
  block: number;
  measuredMs: number;
  budgetMs: number;
}): boolean {
  return o.automatic && !o.benching && o.stable && o.scale === 0.5 && o.block >= 8 && o.measuredMs > 1.5 * o.budgetMs;
}

const DEFAULTS = defaultSettings();

/**
 * (D4) The display's refresh interval from the main loop's last intervals [ms]: the median of their fastest cluster (within 25 % of
 * their 10th centile). Taken at once when it is a tenth faster than the one known (the first one, a slow boot's frames left behind, a
 * faster screen); else only refined, a tenth of the way, while the loop runs at that pace (half its intervals in the cluster) — never
 * raised by slow frames. The median of all the intervals it was read from until 15 Dec 2026 was the frame time whenever the GPU was
 * slower than the display — kerr-mini's boot read 50 ms — and the budget fitted to it followed the slow frame (a 40 ms aim on a
 * 50 ms "refresh": 45 ms, under the 24 images/s floor); a running minimum of the 10th centile drifted down with the loop's jitter
 * (15.6 ms on a 60 Hz screen — 40 ms then fitted to three refreshes, 42 ms). Intervals under 4 ms (callbacks back to back after a
 * stall) are not a refresh.
 */
export function displayRefresh(intervals: readonly number[], prev: number): number {
  const s = intervals.filter((x) => x >= 4).sort((a, b) => a - b);
  if (s.length < 8) return prev;
  const p = s[Math.floor(s.length * 0.1)]!;
  const fast = s.filter((x) => x <= p * 1.25);
  const e = fast[fast.length >> 1]!;
  if (prev <= 0 || e < prev * 0.9) return e;
  return fast.length * 2 >= s.length && Math.abs(e - prev) < 0.15 * prev ? prev + (e - prev) * 0.1 : prev;
}

/** (D4) the profile's knobs no governor turns, read from the frame's settings (profiled) — the tracer's eps and steps go through
 *  effectiveQuality, the budget through governedBudget */
export const PROFILE_ROUTED = [
  "pixelRatio",
  "earthRasterScale",
  "earthRasterShading",
  "denoise",
  "motionDetail",
  "cloudDetail",
  "farFieldLut",
] as const;
/**
 * The settings a frame is drawn with: in Game's automatic mode, a machine's profile's values for PROFILE_ROUTED, each one the player
 * left as the Game quality (or the defaults) set it — one changed by hand is the player's, kept (audit M8). The player's own settings
 * are never written (saved, shown in the panel as chosen): a copy, made only when a value differs.
 */
export function profiled(s: Settings, profile: ProfileValues | null): Settings {
  return overlaid(s, profile, () => ({ ...s }));
}
/** The same values, to read and not to keep: the profile's over the live settings, nothing copied — the governor asks several times a
 *  loop turn, each copy the whole of the settings (26 ms of the page's time a second in flight, 24 Dec 2026). Its fields read as
 *  profiled's; not to spread nor list (the others are its prototype's). */
export function profiledView(s: Settings, profile: ProfileValues | null): Settings {
  return overlaid(s, profile, () => Object.create(s) as Settings);
}
function overlaid(s: Settings, profile: ProfileValues | null, over: () => Settings): Settings {
  const P = profile?.settings;
  if (!P || !automaticQuality(s)) return s;
  let out: Settings | null = null;
  for (const k of PROFILE_ROUTED) {
    const v = P[k];
    if (v === undefined || s[k] === v) continue;
    const ref = (QUALITY.game as Partial<Settings>)[k] ?? DEFAULTS[k];
    if (s[k] !== ref) continue;
    out ??= over();
    (out as unknown as Record<string, unknown>)[k] = v;
  }
  return out ?? s;
}
/**
 * The Earth's detail as this device draws it: the defaults — the scenery high, its detail very far — kept on a capable
 * machine; on a modest one (tier ≤ 1: a phone, a tablet, an integrated GPU, 4 GB of memory, the software adapter), with the
 * realtime subsampling on automatic — the game adapting —, the lighter ones (balanced, normal: a quarter of the tiles, half
 * the scenery's box). A value the player chose other than the default is theirs, kept as set (as effectiveQuality's).
 */
export function earthDetailFor(
  s: Pick<Settings, "earthScenery" | "detailReach" | "realtimeSubsampling">,
  tier: Pick<Tier, "level">,
): { scenery: Settings["earthScenery"]; reach: Settings["detailReach"] } {
  const modest = tier.level <= 1 && s.realtimeSubsampling === "auto";
  return {
    scenery: modest && s.earthScenery === DEFAULTS.earthScenery && s.earthScenery === "high" ? "balanced" : s.earthScenery,
    reach: modest && s.detailReach === DEFAULTS.detailReach && s.detailReach !== "normal" ? "normal" : s.detailReach,
  };
}

/** The playable floor (Sam's decision, 15 Nov 2026 — the raster's fallback to the traced pipeline retired, decision (b)): under
 *  LOW_RATE_FLOOR images a second held LOW_RATE_HOLD_S seconds in flight on the raster, lighter settings are proposed to the player,
 *  applied only if accepted — « proposer, pas imposer »: no image changed without the player's yes. */
export const LOW_RATE_FLOOR = 15;
export const LOW_RATE_HOLD_S = 12;
/** the device's refusal remembered (not proposed again on it); the e2e set it at boot — no proposal over a measure */
export const LOW_RATE_REFUSED_KEY = "kerr.lowrate-refused";

export type LighterSettings = Partial<Pick<Settings, "earthRasterScale" | "earthScenery" | "detailReach" | "lightScenery">>;
/** the raster's motion scales the settings offer (ui/schema.ts earthRasterScale's options — tests/low-rate-offer.test.ts holds them
 *  equal), finest first */
export const RASTER_SCALES = [1, 0.833, 0.75, 0.667] as const;
/** One step lighter than these, on what costs most and shows least: the raster's motion scale the next one down in the settings'
 *  list (the held view refines at the full one anyway), the scenery balanced, the detail's reach one step nearer. Only what is not
 *  already at its lightest; empty: nothing left to propose.
 *  The smaller city (lightScenery, content — Sam's D23, Q25, 16 Dec 2026: proposed to the player, never on by itself): proposed while
 *  its setting is « auto » (an « off » is the player's no), on a small machine (tier ≤ 1) with the rest, elsewhere only once nothing
 *  else is left to propose. */
export function lighterSettings(
  s: Pick<Settings, "earthRasterScale" | "earthScenery" | "detailReach" | "lightScenery">,
  small = false,
): LighterSettings {
  const o: LighterSettings = {};
  const down = RASTER_SCALES.find((v) => v < s.earthRasterScale - 1e-3);
  if (down !== undefined) o.earthRasterScale = down;
  if (s.earthScenery === "high") o.earthScenery = "balanced";
  if (s.detailReach === "veryFar") o.detailReach = "far";
  else if (s.detailReach === "far") o.detailReach = "normal";
  if (s.lightScenery === "auto" && (small || !Object.keys(o).length)) o.lightScenery = "on";
  return o;
}

// The Studio's quality tiers (PLAN-RENDU-VIDEO-AAA RV5): what a film's frames are worth — their pixels, what they wait for, the
// tracer's samples, the motion blur, the file's rate — in four steps, each one the fields of the Render › Video section set at once.
// The film's frame (its size, its rate, the HUD, the image's look, the depth of field, the lens's ghosts) is not a tier's: a tier
// changes how well the frames are made, not what they show. A field edited by hand leaves the tier (Custom).
//
// The settings a film holds (the view's detail reach, its depth of field, its lens flares, its look, the motion blur's gate, the
// sub-sampling) are the Studio's own: set on the game's settings while it renders, put back after — the player's preferences written
// meanwhile are the ones played (Studio.played).

import type { Settings } from "../settings";

export type StudioTier = "draft" | "quick" | "balanced" | "maximal";
export const STUDIO_TIERS: readonly StudioTier[] = ["draft", "quick", "balanced", "maximal"];

/** The tracer's integrator for a converged traced frame (RV3): the high one (Dormand–Prince 1e-5), or the reference (1e-6). */
export type TracedIntegrator = "high" | "reference";

/** A tier's quality: the fields it sets (VideoJob's names). */
export interface TierQuality {
  /** a draft: the film at 640×360 at most, its waits short, the converged frames and the blur left out */
  draft: boolean;
  /** each frame drawn at the film's size × this, brought down to it */
  ratio: number;
  /** one pixel in so many traced each frame (1: every one) */
  subsampling: 1 | 2;
  /** what each frame waits for: the world's data and the shaders, or the shaders alone */
  wait: "all" | "shaders";
  /** the traced frames (no raster in view): live, or converged at so many samples a pixel */
  traced: "live" | number;
  integrator: TracedIntegrator;
  /** the shutter, a share of the frame's step (0: no motion blur; 0.5: 180°) */
  shutter: number;
  /** the file's rate (video.ts VIDEO_RATES) */
  bitrate: "standard" | "high" | "higher" | "constant";
  /** the ground's detail reach: the game's own (null), or this one */
  detailReach: Settings["detailReach"] | null;
  /** RV6: the images drawn within the shutter's opening, their mean the frame (1: one image, the post pass's motion blur; K > 1: K
   *  images at K instants of the opening — a true motion blur, each its own jitter: antialiasing —, the post blur off) */
  subframes: number;
  /** RV6: the water at full rate (every water pixel shaded each frame — the game's checkerboard off) and the clouds' shadow map and
   *  light volume refreshed whole each frame (the game's rows in turn off): a Studio's kernel profile, compiled at the film's start */
  fullRate: boolean;
}

export const TIERS: Record<StudioTier, TierQuality> = {
  // the shot and its timing tested: small, quick, the data as they stand
  draft: {
    draft: true,
    ratio: 1,
    subsampling: 1,
    wait: "shaders",
    traced: "live",
    integrator: "high",
    shutter: 0,
    bitrate: "standard",
    detailReach: null,
    subframes: 1,
    fullRate: false,
  },
  // the game's image at its best live: every pixel traced, each frame complete (its data, its shaders), the motion blur of a 180°
  // shutter
  quick: {
    draft: false,
    ratio: 1,
    subsampling: 1,
    wait: "all",
    traced: "live",
    integrator: "high",
    shutter: 0.5,
    bitrate: "high",
    detailReach: null,
    subframes: 1,
    fullRate: false,
  },
  // supersampled twice in each direction, the traced frames converged at 16 samples, the ground's detail farthest
  balanced: {
    draft: false,
    ratio: 2,
    subsampling: 1,
    wait: "all",
    traced: 16,
    integrator: "high",
    shutter: 0.5,
    bitrate: "higher",
    detailReach: "veryFar",
    subframes: 1,
    fullRate: false,
  },
  // D3's four levers: 8 sub-images a frame (RV6), the water and the clouds at full rate (RV6), ratio 2 (within the film's raster budget,
  // RV6), the traced frames at 64 samples by the reference integrator; the file at constant quality
  maximal: {
    draft: false,
    ratio: 2,
    subsampling: 1,
    wait: "all",
    traced: 64,
    integrator: "reference",
    shutter: 0.5,
    bitrate: "constant",
    detailReach: "veryFar",
    subframes: 8,
    fullRate: true,
  },
};

/** The fields a tier sets, compared to the dialog's: the tier they match exactly, else null (Custom). */
export function tierOf(q: Omit<TierQuality, "draft">): StudioTier | null {
  for (const id of STUDIO_TIERS) {
    if (id === "draft") continue;
    const t = TIERS[id];
    if (
      t.ratio === q.ratio &&
      t.subsampling === q.subsampling &&
      t.wait === q.wait &&
      String(t.traced) === String(q.traced) &&
      (t.traced === "live" || t.integrator === q.integrator) &&
      t.shutter === q.shutter &&
      t.bitrate === q.bitrate &&
      t.detailReach === q.detailReach &&
      t.subframes === q.subframes &&
      t.fullRate === q.fullRate
    )
      return id;
  }
  return null;
}

/** The converged traced frames' offline options (RV3) for these samples and this integrator (renderdialog.ts INTEGRATORS: the
 *  reference's; the high one is film-clock.ts STILL_DEFAULTS'), and their cap [s] — the reference's frames longer. */
export function convergeOptions(spp: number, integrator: TracedIntegrator) {
  return integrator === "reference"
    ? { spp, tolerance: 1e-6, eps: 0.02, maxSteps: 12000, noiseThreshold: 0.005, minSpp: Math.min(spp, 16), capS: 300 }
    : { spp };
}

/** The ratio a film's frame is drawn at and its render scale: the canvas within the device's textures (`maxDim`), the scene's target
 *  (the canvas × the scale) within the raster's pixel budget (`maxPixels`, renderer TERRAIN_RASTER_MAX_PIXELS: past it the raster
 *  idles and the tracer alone draws the near Earth — no bridge, a green sea, 5 Dec 2026) — the asked ratio, else the largest that fits;
 *  a film larger than the budget at ratio 1 (4K) drawn at a scale under 1, the game's temporal upsampling bringing it to the film's
 *  size —; whether the ratio was lowered or the scale. */
export function fitRatio(width: number, height: number, ratio: number, maxDim: number, maxPixels = Number.POSITIVE_INFINITY) {
  // (a margin of 1 %: the target's sides rounded)
  const budget = Math.sqrt((0.99 * maxPixels) / (width * height));
  const fit = Math.max(1, Math.min(ratio, maxDim / width, maxDim / height, budget));
  const scale = budget < 1 ? Math.max(0.25, budget) : 1;
  return { ratio: fit, scale, lowered: fit < ratio - 1e-9 || scale < 1 };
}

/** Whether an image (Render › image) is made by the game's drawing, or by the offline tracer. Over the Earth, the better of the two (Sam,
 *  2 Jan 2027), judged on the same views from 3 km to the whole Earth: under STILL_GAME_TOP_KM the game's — the towns' buildings, the
 *  bridges, the coasts' water, the night's lamps, the Sun's path on the sea, which the tracer has not —; over it the tracer's — no steps on
 *  the far sea (plain at 95 km, hardly seen at 50), sharper far clouds. Another world's ground: the game's wherever it draws it. */
export const STILL_GAME_TOP_KM = 50;
export const stillByGame = (v: { raster: boolean; earth: boolean; altKm: number }) => v.raster && (!v.earth || v.altKm < STILL_GAME_TOP_KM);

/** One image's sub-images (Render › image, drawn by the raster) for the samples a pixel asked — each is an image of four, at ratio 2. */
export const stillImages = (spp: number) => Math.min(16, Math.max(4, Math.round(spp / 32)));

/** RV6: the raster's pixel budget while a film renders (renderer.rasterMaxPixels): four times the game's (TERRAIN_RASTER_MAX_PIXELS,
 *  4.19 Mpx) — a 1080p film at ratio 2 (8.3 Mpx) in it, a 4K one at ratio 1.42 —, the device's memory checked at the film's start. */
export const STUDIO_RASTER_MAX_PIXELS = 16_777_216;

/** RV6: the sub-images' instants in a frame's step `dt` [s] (its shutter a share of it): the step to each from the one before — the
 *  first from the last frame's last image, the closed shutter's time with it —, the last image at the frame's own instant (the blur
 *  trails it, as a shutter closing on the frame). One image, or no shutter: the frame's step alone (the sub-images then at one instant:
 *  their jitters an antialiasing only). */
export function subSteps(dt: number, shutter: number, k: number): number[] {
  const n = Math.max(1, Math.round(k));
  const open = Math.min(1, Math.max(0, shutter)) * dt;
  if (n === 1 || open <= 0) return [dt, ...new Array<number>(n - 1).fill(0)];
  return [dt - open + open / n, ...new Array<number>(n - 1).fill(open / n)];
}

/** The settings a film holds while it renders (the Studio's, not the game's): its view's — the ones not given left as played —, the
 *  motion blur's gate (the post pass runs only when the game's motionBlur is on; its exposure is the film's shutter) and the
 *  sub-sampling. */
export function filmSettings(o: {
  subsampling: number;
  shutter: number;
  /** RV6: the sub-images a frame (more than 1: the motion blur theirs, the post pass's off) */
  subframes?: number;
  view?: Partial<Pick<Settings, "detailReach" | "dof" | "lensFlare" | "lookProfile">>;
  played: Pick<Settings, "motionBlur">;
}): Partial<Settings> {
  const out: Partial<Settings> = { realtimeSubsampling: o.subsampling as Settings["realtimeSubsampling"] };
  // (the film's shutter: the blur on for it — its strength the film's, renderer.ts shutterShare —, off without one; off with
  // sub-images too: the blur is theirs, the post pass's on top would smear it twice)
  out.motionBlur = o.shutter > 0 && (o.subframes ?? 1) <= 1 ? (o.played.motionBlur > 0 ? o.played.motionBlur : 0.5) : 0;
  for (const [k, v] of Object.entries(o.view ?? {})) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

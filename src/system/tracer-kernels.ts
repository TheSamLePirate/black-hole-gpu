// The tracer's kernels: its entry points and the override constants a pipeline is compiled with, from a features key
// (renderer.ts featureKey: the bits of what the scene shows — the rest compiled out). Pure: the renderer's pipelines
// (Renderer.mkVariant) and the tools that measure them (scripts/wgsl-inline-size.ts, scripts/d3d12-compile-proxy.ts)
// read the same constants. On D3D12 every distinct set of constants is a compile of its own (WGSL → HLSL → DXIL, every
// function inlined): what a key turns on is what a player waits for (docs/PLAN-LEAN-TRACER-KERNELS.md).

/** every feature of the tracer kept (the general pipelines): bits 0–13 */
export const FEATURES_ALL = 16383;
/** the terrain height cache read by the realtime kernels */
export const FEATURE_TERRAIN_CACHE = 1 << 15;
/** the body near the camera (bits 25–28: NEAR_KIND — 0 any, 1 the Earth, 2 another world with air, 3 airless and not drawn
 * from a map: Gargantua's worlds (Miller, Mann, Edmunds), a star, 4 none, 5 Titan, 6 Venus, 7 the airless moons with a ground
 * of their own, 8 an airless world of ours drawn from its map: the Moon, Mercury… — scene-bodies.ts nearKindOf). Four bits
 * since EW2's third lot (Sam's D34, 16 Dec 2026: the Moon apart from Gargantua's worlds — its kernel without their code); 3
 * bits at 26 before, the keys then all renumbered (load/calibration.ts migrates the ones it kept) */
export const NEAR_KIND_SHIFT = 25;
/** NEAR_KIND's values: 4 bits */
export const NEAR_KIND_MASK = 15;
/** the debug tuning's id (renderer.tune): bits 20–24 — 1 to 31 (6 bits, 20–25, before EW2's third lot) */
export const TUNE_SHIFT = 20;
export const TUNE_MASK = 31;
/** a key's near body's kind (NEAR_KIND) */
export const nearKindOfKey = (key: number) => (key >>> NEAR_KIND_SHIFT) & NEAR_KIND_MASK;
/** a key's tuning id */
export const tuneOfKey = (key: number) => (key >>> TUNE_SHIFT) & TUNE_MASK;
/** the realtime kernel's ground march starts from the raster patch's distances (bits 16–19: the cost view; 20–24: the tune) */
export const FEATURE_TERRAIN_RASTER = 1 << 30;
/**
 * The raster is the near Earth's primary visibility (renderer: rasterPrimary): its material kernels draw the ground, the
 * traced kernels the sky, the far ground beyond the raster's rings and the light probe. The Earth-raster profile
 * (docs/PLAN-LEAN-TRACER-KERNELS.md P3): one set of constants for the whole flight, whatever comes and goes —
 * - the material kernels carry the regional surface's and the scenery's code (as they do the runways'), their parameters
 *   saying whether there is any;
 * - the traced kernels do not: the surface's pages and the scenery's buildings and trees are the raster's (a tree against
 *   the sky is shade's, traced by main only while shade compiles);
 * - all carry the weather's, the aurora's and a body's shadow's code, their parameters saying whether they are there:
 *   these bits came and went in flight — each a recompile of minutes on D3D12 while the image waited.
 */
export const FEATURE_RASTER_PRIMARY = 1 << 29;

/** the pipelines the renderer makes from trace.wgsl ("discs": main compiled with DISC_ONLY; "shadeWaterOpen": shadeWater compiled
 *  with WATER_OPEN — the open sea's pixels, the coasts' and the inland water's code out; "shadeLiteBare": shadeLite compiled for the
 *  bare ground's tiles — LITE_TILES 2, the trees', buildings', bridges' and runways' code out —, "shadeLiteLightBare" its light's;
 *  "shadeLiteUnder": for those under the near sea's image — LITE_TILES 3, its way out alone) */
export type TracerEntry =
  | "main"
  | "env"
  | "lut"
  | "aerial"
  | "shadeMark"
  | "shadeLite"
  | "shadeLiteBare"
  | "shadeLiteUnder"
  | "shadeLiteFinish"
  | "shadeLiteLight"
  | "shadeLiteLightBare"
  | "shadeWater"
  | "shadeWaterOpen"
  | "shadeWaterFinish"
  | "shadeStars"
  | "discs"
  | "clouds"
  | "skyFill";

/** the WGSL entry point a pipeline runs */
export function tracerEntryPoint(entry: TracerEntry): string {
  if (entry === "shadeLiteLightBare") return "shadeLiteLight";
  if (entry === "shadeLiteUnder") return "shadeLite";
  return entry === "discs" ? "main" : entry === "shadeWaterOpen" ? "shadeWater" : entry === "shadeLiteBare" ? "shadeLite" : entry;
}

/** a key whose ground's material is launched by the screen's tiles, in two kernels (trace.wgsl LITE_TILES, system/lite-tiles.ts): the
 *  Earth-raster profile's, the Earth near; elsewhere shadeLite runs over the whole screen */
export function liteByTiles(key: number): boolean {
  return (key & FEATURE_RASTER_PRIMARY) !== 0 && (key & FEATURE_TERRAIN_RASTER) !== 0 && nearKindOfKey(key) === 1;
}

/** the realtime kernels that read the raster's distances and the terrain cache */
const REALTIME_GROUND: ReadonlySet<TracerEntry> = new Set([
  "main",
  "shadeMark",
  "shadeLite",
  "shadeLiteBare",
  "shadeLiteUnder",
  "shadeLiteFinish",
  "shadeLiteLight",
  "shadeLiteLightBare",
  "shadeWater",
  "shadeWaterOpen",
  "shadeWaterFinish",
  "shadeStars",
  "clouds",
  "skyFill",
]);
/** the raster's material kernels: the runways' code always in (their parameters say whether one is near) */
const RASTER_RUNWAYS: ReadonlySet<TracerEntry> = new Set([
  "shadeMark",
  "shadeLite",
  "shadeLiteBare",
  "shadeLiteUnder",
  "shadeLiteLight",
  "shadeLiteLightBare",
  "shadeWater",
  "shadeWaterOpen",
]);
/** the raster's material kernels (the Earth-raster profile: the surface's and the scenery's code always in) */
const MATERIAL: ReadonlySet<TracerEntry> = new Set([
  "shadeMark",
  "shadeLite",
  "shadeLiteBare",
  "shadeLiteUnder",
  "shadeLiteFinish",
  "shadeLiteLight",
  "shadeLiteLightBare",
  "shadeWater",
  "shadeWaterOpen",
  "shadeWaterFinish",
  "shadeStars",
  "clouds",
]);

export interface TracerConstantsOptions {
  /** the refining (adaptive) pipeline */
  quality?: boolean;
  /** the device takes the raster's hint texture (renderer.rasterHint) */
  rasterHint?: boolean;
  /** a debug tuning's constants (renderer.tune: the key's bits 20–24 name it — TUNE_SHIFT) */
  tune?: Record<string, number>;
  /** the raster's companion kernels lean (NEAR_DETAIL off in the Earth-raster profile's main and discs; renderer.leanMain) */
  companion?: boolean;
  /** the Earth's far ground drawn by the raster — its rings, then farFs —: out of the Earth-raster profile's main (NEAR_GROUND off;
   *  renderer.farGround); in by default false alone */
  farGround?: boolean;
  /** the clouds marched by their own pass (the device takes its buffers, renderer.cloudPassOn): their march out of that same main
   *  (CLOUD_MARCH off); in by default false alone */
  cloudPass?: boolean;
  /** the light probe coarse (NEAR_DETAIL off in env; renderer.coarseProbe) */
  coarseProbe?: boolean;

  /** the other universe's code — the wormhole, Gargantua's metric and disk — kept in the Earth-raster profile (renderer:
   *  !otherUniverseOut); out by default */
  otherUniverse?: boolean;
  /** the sea's reflections out of the water's kernels, drawn by shadeWaterFinish (the staged water's E2 — tracer-source.ts
   *  withWaterReflDeferred; renderer: where the device takes the deferred ground's record) */
  waterReflDefer?: boolean;
  /** the water's kernels at full rate — every water pixel shaded each frame, a thread a pixel (WATER_HALF false, WATER_WG_Y 8): the
   *  Studio's films (PLAN-RENDU-VIDEO-AAA RV6; renderer.waterFullRate); the game's at half rate */
  waterFull?: boolean;
}

/** the kernels a full-rate water changes (their checkerboard, their workgroup) */
const WATER_KERNELS: ReadonlySet<TracerEntry> = new Set(["shadeWater", "shadeWaterOpen", "shadeWaterFinish"]);

/** The feature bits a key's realtime kernels compile out although the key has them: the other universe's hole — its metric
 *  (512), its disk's thickness (64) — with the Earth near the camera (tracerConstants). A kernel of such a key does not
 *  cover another key that needs them (renderer coveringVariant): the Earth flight's light probe, lent to Miller's while its
 *  own compiled, saw neither Gargantua nor its disk — Miller and Mann drawn black without the Ranger (PLAN-PLANETES-AAA P0, #1). */
export function strippedBits(key: number, o: { quality?: boolean; otherUniverse?: boolean } = {}): number {
  const earthNear = !o.quality && (key & 32) !== 0 && nearKindOfKey(key) === 1;
  return earthNear && !o.otherUniverse ? key & (64 | 512) : 0;
}

/** The near body's kind the light probe's kernel (env) is compiled for: the Earth's (1) where the key's kernels strip the other
 *  universe's hole — the Earth near in the wormhole's world (strippedBits): that probe kernel is the Earth's alone already, no other
 *  key's constants equal its own, so nothing shared is lost —; elsewhere 0, any (every world's probe one kernel, as before). The
 *  Earth's: the airless worlds' ground and relief, the other worlds' near paths and the far Earth's ground out of it (EW2, fourth
 *  lot — the Earth, 22 Dec 2026). */
export function envNearKind(key: number, o: { quality?: boolean; otherUniverse?: boolean } = {}): number {
  return strippedBits(key, o) !== 0 ? 1 : 0;
}

/** The override constants of a tracer pipeline for a features key. */
export function tracerConstants(key: number, entry: TracerEntry, o: TracerConstantsOptions = {}): Record<string, number> {
  const quality = !!o.quality;
  const ground = REALTIME_GROUND.has(entry) && !quality;
  // (the Earth-raster profile: the bits that came and went in flight fixed — FEATURE_RASTER_PRIMARY)
  const profile = !quality && (key & FEATURE_RASTER_PRIMARY) !== 0;
  const fixed: Record<number, number> = profile
    ? { 1024: 1, 16384: 1, 2048: 1, 4096: MATERIAL.has(entry) ? 1 : 0, 8192: MATERIAL.has(entry) ? 1 : 0 }
    : {};
  // (the wormhole's world (32) with the Earth near the camera (NEAR_KIND 1) — the game's flights, the raster's or from orbit —:
  // the other universe's hole out of the realtime kernels — its metric (512), its disk's thickness (64). Gargantua is seen
  // only through the mouth by Saturn, from the Earth a thousandth of an arcsecond: never a pixel, yet a third of main and
  // half of env, a minute each of a Windows PC's compile. The wormhole's own code stays: our side of its world is ours — the
  // rays straight through it, our bodies on them)
  for (const bit of [64, 512]) if (strippedBits(key, o) & bit) fixed[bit] = 0;
  const has = (bit: number) => fixed[bit] ?? ((key & bit) !== 0 ? 1 : 0);
  // (the near Earth's ground out of the profile's main: the raster draws it to the horizon — terrain-raster.ts farFs —; another
  // world's under its own raster keeps its ground)
  const skyAlone = profile && nearKindOfKey(key) === 1 && o.farGround !== false && entry === "main";
  return {
    DISC_ONLY: entry === "discs" ? 1 : 0,
    WATER_OPEN: entry === "shadeWaterOpen" ? 1 : 0,
    LITE_TILES:
      quality || !liteByTiles(key)
        ? 0
        : entry === "shadeLiteUnder"
          ? 3
          : entry === "shadeLiteBare" || entry === "shadeLiteLightBare"
            ? 2
            : entry === "shadeLite" || entry === "shadeLiteLight"
              ? 1
              : 0,
    WATER_REFL_DEFER: (entry === "shadeWater" || entry === "shadeWaterOpen") && o.waterReflDefer ? 1 : 0,
    HAS_RADIO: has(1),
    HAS_POL: has(2),
    HAS_JET: has(4),
    HAS_SPOT: has(8),
    HAS_VOL: has(16),
    HAS_WH: has(32),
    HAS_THICK: has(64),
    HAS_BODIES: has(128),
    // (the raster's kernels: the runways' code in whether one is near or not — its parameters say — with the raster's
    // primary visibility; the key then without its bit, writeParams)
    HAS_RWY: has(256) || (RASTER_RUNWAYS.has(entry) && !quality && has(FEATURE_TERRAIN_RASTER)) ? 1 : 0,
    HAS_KERR: has(512),
    HAS_WX: has(1024),
    HAS_SHADE: has(2048),
    HAS_SURFACE: has(4096),
    HAS_SCENERY: has(8192),
    HAS_AURORA: has(16384),
    // (the other worlds' auroras — the giants', Mars's and Venus's: trace.wgsl auroraGiant, auroraRocky —: out of the Earth-raster
    // profile, an Earth-only one — its kernels over their inlined-size budgets with them, tests/kernel-budget.test.ts)
    AURORA_OTHERS: profile ? 0 : has(16384),
    HAS_TERRAIN_CACHE: ground ? has(FEATURE_TERRAIN_CACHE) : 0,
    HAS_TERRAIN_RASTER: ground && o.rasterHint ? has(FEATURE_TERRAIN_RASTER) : 0,
    // (the raster's companion: the traced kernels of the Earth-raster profile without the near ground's sub-pixel detail —
    // the raster draws it; the probe's coarse ground is P5's)
    // (and the light probe — a low-resolution panorama for the ship's light: the near ground's sub-pixel detail invisible in
    // it, whatever the scene — P5)
    NEAR_DETAIL:
      (profile && o.companion !== false && (entry === "main" || entry === "discs")) || (entry === "env" && o.coarseProbe !== false) ? 0 : 1,
    NEAR_GROUND: skyAlone ? 0 : 1,
    CLOUD_MARCH: skyAlone && o.cloudPass !== false ? 0 : 1,

    // (the camera's rays only: the probes — env — see the near body from elsewhere — P7)
    // (and the raster's material: the Earth's — NEAR_KIND 1 — or another world's — 2, 3, 5–8, trace.wgsl bodyLite —, the other
    // compiled out)
    // (the light probe: the Earth's where its kernel is the Earth's alone — envNearKind, EW2's fourth lot)
    NEAR_KIND:
      entry === "main" ||
      entry === "discs" ||
      entry === "shadeLite" ||
      entry === "shadeLiteBare" ||
      entry === "shadeLiteUnder" ||
      entry === "shadeLiteFinish" ||
      entry === "shadeLiteLight" ||
      entry === "shadeLiteLightBare"
        ? nearKindOfKey(key)
        : entry === "env"
          ? envNearKind(key, o)
          : 0,
    COST_VIEW: (key >> 16) & 15,
    // (the Studio's full-rate water: given only then — the game's pipelines keep their constants as they were)
    ...(o.waterFull && WATER_KERNELS.has(entry) ? { WATER_HALF: 0, WATER_WG_Y: 8 } : {}),
    ...(o.tune ?? {}),
    QUALITY_PIPELINE: quality ? 1 : 0,
  };
}

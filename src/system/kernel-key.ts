// PLAN-REGLAGES-MACHINES B1 (= PLAN-VERIFICATION-CHARGEMENTS VC4) — the tracer's kernel key as a pure function of named inputs.
//
// The renderer's writeParams sets the key bit by bit over ~1 250 lines, each bit from the scene's state it computes there (the
// bodies, the nearest one, the runways, a shadow, the aurora, the weather, the Earth's raster, the surface, the scenery). Here the
// same key is composed from those inputs, named: the renderer records them each frame (renderer.keyInputs) and checks that this
// function gives its key (renderer.keyMismatches, 0 expected — the e2e assert it); the keys seen are kept with their inputs
// (renderer.keyCensus): the list of keys a journey reaches, which the anticipation queue (B3) and the calibration (B4) work from.
//
// The bits (tracer-kernels.ts): 0–6 the black hole's features (featuresOf), 7 bodies, 8 runways near, 9 the hole's metrics,
// 10 a storm's light, 11 a body's shadow, 12 the regional surface, 13 the scenery, 14 the aurora, 15 the terrain cache, 16–19 the
// cost view, 20–24 the tune, 25–28 the near body's kind, 29 the Earth-raster profile, 30 the raster's hints. (Before EW2's third
// lot — Sam's D34, 16 Dec 2026 —: 20–25 the tune, 26–28 the kind; migrateKeyV1 reads a key of then.)

import {
  FEATURE_RASTER_PRIMARY,
  FEATURE_TERRAIN_CACHE,
  FEATURE_TERRAIN_RASTER,
  NEAR_KIND_MASK,
  NEAR_KIND_SHIFT,
  nearKindOfKey,
  TUNE_MASK,
  TUNE_SHIFT,
  tuneOfKey,
} from "./tracer-kernels";

export interface KeyInputs {
  /** the black hole's features from the settings (renderer.featuresOf: band, polarisation, jet, hot spot, flow, wormhole, disk) */
  features: number;
  /** the cost view (0–15) and the tune (0–31): measures' levers */
  costView: number;
  tune: number;
  /** the hole's metrics traced (not the Earth-only tracer from afar — O13): 512 */
  holeMetrics: boolean;
  /** bodies drawn: 128 */
  bodies: boolean;
  /** the near body's kind (null: the kinds off, or a probe's key): bits 25–28 */
  nearKind: number | null;
  /** runways near and the ground not the raster's: 256 */
  runways: boolean;
  /** a body's shadow falling on another: 2048 */
  shadow: boolean;
  /** a storm's diffuse light (the weather's code): 1024 */
  storm: boolean;
  /** the aurora (kp > 0): 16384 */
  aurora: boolean;
  /** the terrain height cache: bit 15 */
  terrainCache: boolean;
  /** the raster's hints to the realtime march: bit 30 */
  terrainRaster: boolean;
  /** the Earth-raster profile: bit 29 */
  rasterPrimary: boolean;
  /** the regional surface (once its kernel is ready): 4096 */
  surface: boolean;
  /** the scenery (once its kernel is ready): 8192 */
  scenery: boolean;
}

export const NO_KEY_INPUTS: Readonly<KeyInputs> = {
  features: 0,
  costView: 0,
  tune: 0,
  holeMetrics: false,
  bodies: false,
  nearKind: null,
  runways: false,
  shadow: false,
  storm: false,
  aurora: false,
  terrainCache: false,
  terrainRaster: false,
  rasterPrimary: false,
  surface: false,
  scenery: false,
};

/** the key the inputs make (the renderer's writeParams, bit for bit) */
export function composeKernelKey(i: KeyInputs): number {
  let k = i.features | ((i.costView & 15) << 16) | ((i.tune & TUNE_MASK) << TUNE_SHIFT);
  if (i.holeMetrics) k |= 512;
  if (i.bodies) k |= 128;
  if (i.nearKind !== null) k |= (i.nearKind & NEAR_KIND_MASK) << NEAR_KIND_SHIFT;
  if (i.runways) k |= 256;
  if (i.shadow) k |= 2048;
  if (i.aurora) k |= 16384;
  if (i.terrainCache) k |= FEATURE_TERRAIN_CACHE;
  if (i.terrainRaster) k |= FEATURE_TERRAIN_RASTER;
  if (i.rasterPrimary) k |= FEATURE_RASTER_PRIMARY;
  if (i.storm) k |= 1024;
  if (i.surface) k |= 4096;
  if (i.scenery) k |= 8192;
  return k >>> 0;
}

const FEATURE_NAMES: [number, string][] = [
  [1, "band"],
  [2, "polarisation"],
  [4, "jet"],
  [8, "hot spot"],
  [16, "hot flow"],
  [32, "wormhole"],
  [64, "thick disk"],
];
const NEAR_NAMES = [
  "any",
  "Earth",
  "world with air",
  "airless (Gargantua's worlds, a star)",
  "none",
  "Titan",
  "Venus",
  "airless moon with ground",
  "airless world mapped (the Moon, Mercury…)",
];

/** a key's parts, named (a census's, a report's) */
export function describeKernelKey(key: number): string[] {
  const out: string[] = [];
  for (const [b, n] of FEATURE_NAMES) if (key & b) out.push(n);
  if (key & 128) out.push("bodies");
  if (key & 256) out.push("runways");
  if (key & 512) out.push("hole metrics");
  if (key & 1024) out.push("storm");
  if (key & 2048) out.push("shadow");
  if (key & 4096) out.push("surface");
  if (key & 8192) out.push("scenery");
  if (key & 16384) out.push("aurora");
  if (key & FEATURE_TERRAIN_CACHE) out.push("terrain cache");
  const cv = (key >>> 16) & 15;
  if (cv) out.push(`cost view ${cv}`);
  const tune = tuneOfKey(key);
  if (tune) out.push(`tune ${tune}`);
  const nk = nearKindOfKey(key);
  out.push(`near: ${NEAR_NAMES[nk] ?? `kind ${nk}`}`);
  if (key & FEATURE_RASTER_PRIMARY) out.push("raster profile");
  if (key & FEATURE_TERRAIN_RASTER) out.push("raster hints");
  return out;
}

/** a census of the keys seen, bounded: each with its inputs, when first and last seen, how many frames */
export class KeyCensus {
  private seen = new Map<number, { inputs: KeyInputs; first: number; last: number; frames: number }>();
  constructor(private max = 256) {}
  note(key: number, inputs: KeyInputs, now: number) {
    const e = this.seen.get(key);
    if (e) {
      e.last = now;
      e.frames++;
      return;
    }
    if (this.seen.size >= this.max) {
      // (the least recently seen dropped)
      let oldest = -1,
        at = Number.POSITIVE_INFINITY;
      for (const [k, v] of this.seen)
        if (v.last < at) {
          at = v.last;
          oldest = k;
        }
      this.seen.delete(oldest);
    }
    this.seen.set(key, { inputs: { ...inputs }, first: now, last: now, frames: 1 });
  }
  list(): { key: number; parts: string[]; inputs: KeyInputs; first: number; last: number; frames: number }[] {
    return [...this.seen].map(([key, v]) => ({ key, parts: describeKernelKey(key), ...v })).sort((a, b) => a.first - b.first);
  }
  clear() {
    this.seen.clear();
  }
}

/** the inputs a key was made from (composeKernelKey's inverse: every input has its own bits) */
export function decodeKernelKey(key: number): KeyInputs {
  const nk = nearKindOfKey(key);
  return {
    features: key & 127,
    costView: (key >>> 16) & 15,
    tune: tuneOfKey(key),
    holeMetrics: (key & 512) !== 0,
    bodies: (key & 128) !== 0,
    // (0 « any » is also no kind at all: the inverse reads null — the kinds off — for 0)
    nearKind: nk === 0 ? null : nk,
    runways: (key & 256) !== 0,
    shadow: (key & 2048) !== 0,
    storm: (key & 1024) !== 0,
    aurora: (key & 16384) !== 0,
    terrainCache: (key & FEATURE_TERRAIN_CACHE) !== 0,
    terrainRaster: (key & FEATURE_TERRAIN_RASTER) !== 0,
    rasterPrimary: (key & FEATURE_RASTER_PRIMARY) !== 0,
    surface: (key & 4096) !== 0,
    scenery: (key & 8192) !== 0,
  };
}

/**
 * A key of the layout before EW2's third lot (16 Dec 2026: the tune 6 bits at 20, the near body's kind 3 bits at 26) in today's,
 * or null when it cannot be told: its kind 3 was then the Moon's and Mercury's as well as Gargantua's worlds' and a star's — two
 * kernels now —, a tune over 31 has no place. The calibration's kept keys (load/calibration.ts) pass through it once.
 */
export function migrateKeyV1(key: number): number | null {
  if (!Number.isInteger(key) || key < 0 || key >= 2 ** 31) return null;
  const tune = (key >>> 20) & 63;
  const nk = (key >>> 26) & 7;
  if (tune > TUNE_MASK || nk === 3) return null;
  const rest = key & ~((63 << 20) | (7 << 26));
  return (rest | (tune << TUNE_SHIFT) | (nk << NEAR_KIND_SHIFT)) >>> 0;
}

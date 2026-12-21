// Lot 6 + AAA Botanical PBR K2 Flora (src/shaders/edmunds-forest.wgsl):
// 24 curated ProcThreeTree species × 2 LODs (Hero LOD 0 < 135 m, Mid LOD 1 135–580 m) + 32-layer PBR Texture2DArray
// (8 distinct barks + 24 species-specific leaves with Castaño alpha-coverage mipmaps), placed deterministically
// across Edmunds' 5 vegetated biomes (oases, canyon rivers, coastal coves, alpine valleys, semi-arid savannas).
// Lazily loaded & allocated ONLY when approaching Edmunds (< 20 km); zero GPU cost elsewhere.
import { BRANDS_CAMP_Q } from "./camp";
import { type PatchFrame, WOLF_SITE_Q, worldCell, worldRow, worldRowOf } from "./edmunds-props";
import { MESH_STRIDE } from "./meshbox";
import type { Vec3 } from "./physics";
import { edmundsMacro, edmundsSample } from "./terrain";
import {
  buildMipChain,
  EDMUNDS_FLORA_BARK_LAYERS,
  EDMUNDS_FLORA_COUNT,
  EDMUNDS_FLORA_SPECIES,
  EDMUNDS_FLORA_TREE_COUNT,
  EDMUNDS_FLORA_VERTEX_BYTES,
  loadEdmundsFlora,
  type LoadedEdmundsFlora,
  type PackedFloraModel,
} from "./vegetation/edmunds-flora";

export const EDMUNDS_FOREST_PREPARE_KM = 32;
export const EDMUNDS_FOREST_DRAW_KM = 28;
/** Max instanced 3D flora + boulders per rebuilt near patch around the camera (dense multi-story AAA forests + understory). */
export const EDMUNDS_FOREST_CAP = 12000;
/** Max instanced far + horizon canopy impostors stretching from 0 m (dither-masked inside 3D forest) all the way to 28 km! */
export const EDMUNDS_FAR_FOREST_CAP = 12000;
/** The trees' and billboards' log depth over the view's z (edmunds-forest.wgsl DEPTH_NEAR / DEPTH_FAR, clipDepth) [m]: read back
 *  into distances by layer-depth.wgsl mergeLog (tests/layer-depth.test.ts keeps the two equal). */
export const FOREST_DEPTH_NEAR = 0.25;
export const FOREST_DEPTH_FAR = 25000;
const DEFAULT_NEAR_DIST = 720;
const DEFAULT_LOD_DIST = 180;
const DEFAULT_FAR_DIST_KM = 18;
const UNDER_HALF_M = 160;
const UNDER_CELL_M = 6.5;
const CELL_M = 11.5;
const REBUILD_MOVE_M = 210;
const FAR_PATCH_HALF_M = 3600;
const FAR_CELL_M = 74;
const HORIZ_CELL_M = 340;
const FAR_REBUILD_MOVE_M = 3200;
const MODELS = EDMUNDS_FLORA_COUNT; // 24 curated botanical species
const BUCKETS = MODELS * 2; // 48 buckets: speciesId * 2 + lod (0 = hero < 135 m, 1 = mid 135..580 m)
const OBJ_SHADOW_SIZE = 2048;
const OBJ_SHADOW_HALF_M = 360;
const OBJ_SHADOW_DEPTH_M = 650;
const MAX_CASTERS = 4;
const U_BYTES = 224; // 14 * vec4f (fits inside 256 B uniform alignment)
const TSH_BYTES = 112; // 7 * vec4f

export interface EdmundsShadowCaster {
  vbuf: GPUBuffer;
  ibuf: GPUBuffer;
  count: number;
  origin: Vec3;
  east: Vec3;
  up: Vec3;
  south: Vec3;
}

export interface EdmundsTerrainShadow {
  tex: GPUTexture;
  r: Vec3;
  u: Vec3;
  l: Vec3;
  H: number;
  D: number;
}

export interface EdmundsForestView {
  /** Camera position [m] on Edmunds' body-fixed axes and planet radius [m]. */
  camBodyM: Vec3;
  mR: number;
  /** Transform from body-fixed vector to camera frame. */
  toCam: (v: Vec3) => Vec3;
  /** K2 star direction (camera frame), body-fixed K2 star direction, irradiance (tracer units), wind [m/s]. */
  sun: Vec3;
  sunBody: Vec3;
  dayGate: number;
  sunE: Vec3;
  wind: number;
  timeS: number;
  tanH: number;
  aspect: number;
  pre: number;
  mPerM: number;
  /** Directional terrain relief shadow map (bodyRaster -> terrainRaster.sunDepth) for mountain-on-forest shadows. */
  terrainShadow?: EdmundsTerrainShadow;
  /** Static 3D meshes (Brand's Camp, stone arches, basalt, Wolf's Lander, stations, rovers) rendered into the unified shadow map. */
  casters?: readonly EdmundsShadowCaster[];
  /** True camera altitude above local Edmunds terrain [m] (gates near trees, shadows, birds & particles at high altitude). */
  aglM?: number;
  /** User-configurable 3D forest reach [m] (250..1400, default 720). */
  treeDist?: number;
  /** User-configurable Hero LOD 0 distance [m] (60..400, default 180). */
  treeLod?: number;
  /** User-configurable far impostor forest horizon reach [km] (4..28, default 18). */
  farTreeDistKm?: number;
  /** User-configurable forest density multiplier (0.4..1.6, default 1.0). */
  treeDensity?: number;
}

export interface TreePlacement {
  /** Per-(species, lod) instance arrays (48 buckets = 24 species × 2 LODs), each instance = 8 floats (inst0, inst1). */
  byModel: Float32Array<ArrayBuffer>[];
  counts: number[];
  total: number;
  origin: Vec3;
  east: Vec3;
  up: Vec3;
  south: Vec3;
}

function hash2(ix: number, iz: number, salt: number): number {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(salt | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const unitV = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dotV = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossV = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface EdmundsForestConfig {
  nearDist?: number;
  lodDist?: number;
  farDistM?: number;
  density?: number;
}

/**
 * Pure deterministic procedural placement of K2-adapted 3D trees around `camBodyM` on Edmunds.
 * Unit-testable without WebGPU.
 */
export function placeEdmundsTrees(camBodyM: Vec3, mR: number, cfg?: EdmundsForestConfig): TreePlacement {
  const nearDist = Math.max(250, Math.min(1400, cfg?.nearDist ?? DEFAULT_NEAR_DIST));
  const lodDist = Math.max(60, Math.min(nearDist * 0.85, cfg?.lodDist ?? DEFAULT_LOD_DIST));
  const density = Math.max(0.4, Math.min(1.6, cfg?.density ?? 1));
  const cellM = CELL_M / Math.sqrt(density);
  const underCellM = UNDER_CELL_M / Math.sqrt(density);

  const up = unitV(camBodyM);
  const east = Math.hypot(up[0], up[1]) > 1e-4 ? unitV([-up[1], up[0], 0]) : ([1, 0, 0] as Vec3);
  const south = unitV(crossV(east, up));
  const origin: Vec3 = [up[0] * mR, up[1] * mR, up[2] * mR];

  // World-locked cells so tree positions NEVER pop/swim as the camera moves (edmunds-props.ts forWorldCells: each row cut at its own
  // latitude — before 20 Dec 2026, at the camera's: the trees slid east-west as it went north or south)
  const F: PatchFrame = { up, east, south, origin };
  const baseJ = worldRowOf(F, mR, cellM);
  const halfCells = Math.floor(nearDist / cellM);

  const buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  let total = 0;

  // Quick macro rejection: skip deep open ocean, polar ice caps, high volcanic zones & dry sand ergs
  const mCam = edmundsMacro(up);
  if (mCam.polar > 0.55 || (mCam.landRaw < -0.15 && mCam.oasis < 0.05)) {
    return {
      byModel: buckets.map(() => new Float32Array(0)),
      counts: buckets.map(() => 0),
      total: 0,
      origin,
      east,
      up,
      south,
    };
  }

  // Smooth organic grove clustering in world-grid space (~140 m woodland patches + sunlit glades)
  const grove = (ci: number, cj: number): number => {
    const gx = ci * 0.065;
    const gz = cj * 0.065;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz, 31);
    const b = hash2(ix + 1, iz, 31);
    const c = hash2(ix, iz + 1, 31);
    const d = hash2(ix + 1, iz + 1, 31);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  };

  for (let dj = -halfCells; dj <= halfCells && total < EDMUNDS_FOREST_CAP; dj++) {
    const cj = baseJ + dj;
    const row = worldRow(F, mR, cellM, cj);
    for (let di = -halfCells; di <= halfCells && total < EDMUNDS_FOREST_CAP; di++) {
      const ci = row.baseI + di;
      const r0 = hash2(ci, cj, 1);

      const jx = (hash2(ci, cj, 2) - 0.5) * cellM * 0.88;
      const jz = (hash2(ci, cj, 3) - 0.5) * cellM * 0.88;
      const { q, lx, lz } = worldCell(F, mR, cellM, ci, cj, row.k, jx, jz);
      const d2 = lx * lx + lz * lz;
      if (d2 > nearDist * nearDist) continue;
      // Smoothly thin only the far outer skirt (> 62% of nearDist) so density flows naturally into the far impostors
      const thinR = nearDist * 0.62;
      if (d2 > thinR * thinR && hash2(ci, cj, 9) > 0.64) continue;

      // Clear Brand's Camp landing terrace (145 m) and Wolf Edmunds' crash site clearing (58 m)
      if (Math.hypot(q[0] - BRANDS_CAMP_Q[0], q[1] - BRANDS_CAMP_Q[1], q[2] - BRANDS_CAMP_Q[2]) < 2.3e-5) continue;
      if (Math.hypot(q[0] - WOLF_SITE_Q[0], q[1] - WOLF_SITE_Q[1], q[2] - WOLF_SITE_Q[2]) < 9.2e-6) continue;

      const s = edmundsSample(q, mR, 4);
      if (s.depth > 0 || s.h < 2.2) continue;
      const m = s.macro;
      if (m.polar > 0.38 || m.volc > 0.36 || m.erg > 0.45) continue;

      const latAbs = Math.abs(q[2]);
      const canyonFert = s.canyon * Math.max(0, Math.min(1, (290 - s.h) / 240));
      const coastLush = s.h < 130 && latAbs < 0.58 && m.humid > 0.28 ? (1 - s.h / 130) * 0.72 : 0;
      const fertility = Math.max(m.oasis, canyonFert * 0.95, coastLush);
      const alpineZone = m.tect > 0.12 && s.h > 1150 && s.h < 3650;
      const groveVal = grove(ci, cj);
      const woodlandZone = fertility <= 0.16 && m.humid > 0.32 && s.h < 1350 && groveVal > 0.38;

      // Biome botanical composition (24 distinct ProcThreeTree species across 5 K2 biomes!)
      let prob = 0;
      let speciesId = 0;
      let pal = 0;
      const r1 = hash2(ci, cj, 4);
      const r2 = hash2(ci, cj, 5);
      const r3 = hash2(ci, cj, 6);

      if (alpineZone) {
        // Biome 3 — Alpine Taiga: Sitka Spruce (15), Silver Fir (16), gnarled Andean Polylepis (17), Alpine Rose (18)
        prob = (0.48 + 0.44 * groveVal) * Math.max(0, Math.min(1, (3650 - s.h) / 550));
        speciesId = r1 < 0.4 ? 15 : r1 < 0.72 ? 16 : r1 < 0.88 ? 17 : 18;
        pal = 3;
      } else if (fertility > 0.16) {
        // Dense lush K2 multi-story forest canopy (75-95% fill in groves, overlapping crowns + understory!)
        prob = Math.min(0.94, 0.36 + 0.54 * Math.min(fertility * 1.4, 1) * (0.55 + 0.55 * groveVal));
        if (latAbs < 0.45 && s.h < 75 && r1 < 0.78) {
          // Biome 2 — Equatorial Coast: Coconut Palm (10), Traveller's Tree (11), Stone Pine (12), Red Mangrove (13), Silver Tree Fern (14)
          speciesId = r1 < 0.24 ? 10 : r1 < 0.38 ? 11 : r1 < 0.54 ? 12 : r1 < 0.68 ? 13 : 14;
          pal = 2;
        } else if (s.canyon > 0.22) {
          // Biome 1 — Canyon Gallery: Ghost Gum (5), Cedar of Lebanon (6), Aleppo Pine (7), Italian Cypress (8), Gum Rockrose (9)
          speciesId = r1 < 0.26 ? 5 : r1 < 0.5 ? 6 : r1 < 0.72 ? 7 : r1 < 0.86 ? 8 : 9;
          pal = 1;
        } else {
          // Biome 0 — K2 Oasis Forest: Australian Boab (0), Dragon's Blood Tree (1), Indian Banyan (2), Wollemi Pine (3), Tree Fern (4)
          speciesId = r1 < 0.18 ? 0 : r1 < 0.32 ? 1 : r1 < 0.6 ? 2 : r1 < 0.8 ? 3 : 4;
          pal = 0;
        }
      } else if (woodlandZone) {
        // Biome 4 — Highland Savanna & Arid: Flat-top Acacia (19), Joshua Tree (20), Quiver Tree (21), Desert Oak (22), Mulga (23)
        prob = 0.24 + 0.44 * (groveVal - 0.38) * 1.6;
        speciesId = r1 < 0.32 ? 19 : r1 < 0.48 ? 20 : r1 < 0.62 ? 21 : r1 < 0.82 ? 22 : 23;
        pal = 4;
      } else {
        continue;
      }

      if (r0 > prob) continue;

      const sp = EDMUNDS_FLORA_SPECIES[speciesId]!;
      const height = sp.minH + r2 * (sp.maxH - sp.minH);
      // Authentic botanical aspect ratio (KTF1 models are normalized by height = 1) with natural ±12% horizontal variation
      const sx = height * (0.88 + 0.24 * r3);
      // Exact local Y including spherical curvature sag -(lx²+lz²)/(2*mR) and root embed (scaled to plant height)
      const sinkM = sp.role === "shrub" || sp.role === "understory" ? 0.25 : 0.75;
      const ly = s.h - d2 / (2 * mR) - sinkM;
      const yaw = hash2(ci, cj, 7) * Math.PI * 2;
      const seed = hash2(ci, cj, 8);
      const lod = d2 <= lodDist * lodDist ? 0 : 1;

      buckets[speciesId * 2 + lod]!.push(lx, ly, lz, height, sx, yaw, pal, seed);
      total++;
    }
  }

  // Pass 2: Dense near-field understory (ferns & forest-floor shrubs) + ProcThreeTree PBR geological boulders (0..160 m)
  // (its cells as wide as `underCellM` — before 21 Dec 2026 they were cut at UNDER_CELL_M whatever the density, against the
  // half-width taken from `underCellM`)
  const uBaseJ = worldRowOf(F, mR, underCellM);
  const uHalf = Math.floor(UNDER_HALF_M / underCellM);
  const underCap = Math.min(EDMUNDS_FOREST_CAP, total + Math.round(1150 * density));
  for (let dj = -uHalf; dj <= uHalf && total < underCap; dj++) {
    const cj = uBaseJ + dj;
    const row = worldRow(F, mR, underCellM, cj);
    for (let di = -uHalf; di <= uHalf && total < underCap; di++) {
      const ci = row.baseI + di;
      const r0 = hash2(ci, cj, 81);
      if (r0 > 0.34) continue;

      const jx = (hash2(ci, cj, 82) - 0.5) * underCellM * 0.85;
      const jz = (hash2(ci, cj, 83) - 0.5) * underCellM * 0.85;
      const { q, lx, lz } = worldCell(F, mR, underCellM, ci, cj, row.k, jx, jz);
      const d2 = lx * lx + lz * lz;
      if (d2 > UNDER_HALF_M * UNDER_HALF_M || d2 < 9.0) continue; // keep 3 m immediate player spawn clear

      if (Math.hypot(q[0] - BRANDS_CAMP_Q[0], q[1] - BRANDS_CAMP_Q[1], q[2] - BRANDS_CAMP_Q[2]) < 2.3e-5) continue;
      if (Math.hypot(q[0] - WOLF_SITE_Q[0], q[1] - WOLF_SITE_Q[1], q[2] - WOLF_SITE_Q[2]) < 9.2e-6) continue;

      const s = edmundsSample(q, mR, 4);
      if (s.depth > 0 || s.h < 2.2) continue;
      const m = s.macro;
      if (m.polar > 0.42) continue;

      const latAbs = Math.abs(q[2]);
      const canyonFert = s.canyon * Math.max(0, Math.min(1, (290 - s.h) / 240));
      const coastLush = s.h < 130 && latAbs < 0.58 && m.humid > 0.28 ? (1 - s.h / 130) * 0.72 : 0;
      const fertility = Math.max(m.oasis, canyonFert * 0.95, coastLush);
      const alpineZone = m.tect > 0.12 && s.h > 1150 && s.h < 3650;
      const r1 = hash2(ci, cj, 84);
      const r2 = hash2(ci, cj, 85);
      const r3 = hash2(ci, cj, 86);

      let speciesId = -1;
      let pal = 4;
      if (m.volc > 0.32) {
        // Volcanic caldera: scattered Volcanic Scoria & Columnar Basalt boulders
        if (r0 > 0.16) continue;
        speciesId = r1 < 0.65 ? 28 : 25;
        pal = 3;
      } else if (alpineZone) {
        if (r0 > 0.24) continue;
        speciesId = r1 < 0.48 ? 18 : r1 < 0.88 ? 24 : 31; // Alpine Rose + Granite Boulder + Fallen Alpine Trunk
        pal = 3;
      } else if (fertility > 0.16) {
        if (latAbs < 0.45 && s.h < 75) {
          speciesId = r1 < 0.56 ? 14 : r1 < 0.9 ? 27 : 30; // Coastal Silver Tree Fern + Limestone + Fallen Log
          pal = 2;
        } else if (s.canyon > 0.22) {
          speciesId = r1 < 0.48 ? 9 : r1 < 0.88 ? 26 : 30; // Canyon Gum Rockrose + Red Sandstone + Fallen Log
          pal = 1;
        } else {
          speciesId = r1 < 0.58 ? 4 : r1 < 0.86 ? 25 : 30; // Oasis Tree Fern + Basalt Boulder + Fallen Oasis Log
          pal = 0;
        }
      } else if (m.erg <= 0.45) {
        // Arid mesas, savannas & rocky hills: Mulga scrub + Red Sandstone / Desert Ironstone boulders
        if (r0 > 0.14) continue;
        speciesId = r1 < 0.35 ? 23 : r1 < 0.7 ? 26 : 29;
        pal = 4;
      } else {
        continue;
      }

      const sp = EDMUNDS_FLORA_SPECIES[speciesId]!;
      const isRock = sp.role === "rock";
      const isLog = sp.role === "log";
      const height = sp.minH + r2 * (sp.maxH - sp.minH);
      const sx = height * (isRock ? 0.9 + 0.45 * r3 : isLog ? 1.0 + 0.25 * r3 : 0.85 + 0.3 * r3);
      const sinkM = isRock ? height * 0.22 : isLog ? 0.18 : 0.25;
      const ly = s.h - d2 / (2 * mR) - sinkM;
      const yaw = hash2(ci, cj, 87) * Math.PI * 2;
      const seed = hash2(ci, cj, 88);
      const lod = d2 <= 75 * 75 ? 0 : 1;

      buckets[speciesId * 2 + lod]!.push(lx, ly, lz, height, sx, yaw, pal, seed);
      total++;
    }
  }

  return {
    byModel: buckets.map((arr) => new Float32Array(arr)),
    counts: buckets.map((arr) => arr.length / 8),
    total,
    origin,
    east,
    up,
    south,
  };
}

export interface FarTreePlacement {
  instances: Float32Array<ArrayBuffer>;
  count: number;
  origin: Vec3;
  east: Vec3;
  up: Vec3;
  south: Vec3;
}

/**
 * Pure deterministic placement of far-distance forest canopy impostors (430 m -> 3 600 m) on Edmunds.
 * Uses the exact same biome/grove rules as `placeEdmundsTrees` so near 3D trees blend seamlessly into
 * continuous valleys and mountain forests stretching out to 3.6 km. Unit-testable without WebGPU.
 */
export function placeEdmundsFarTrees(camBodyM: Vec3, mR: number, cfg?: EdmundsForestConfig): FarTreePlacement {
  const farDistM = Math.max(4000, Math.min(28000, cfg?.farDistM ?? DEFAULT_FAR_DIST_KM * 1000));
  const density = Math.max(0.4, Math.min(1.6, cfg?.density ?? 1));
  const farCellM = FAR_CELL_M / Math.sqrt(Math.max(0.5, density));
  const horizCellM = HORIZ_CELL_M / Math.sqrt(Math.max(0.5, density));
  const farPatchHalf = Math.min(FAR_PATCH_HALF_M, farDistM);

  const up = unitV(camBodyM);
  const east = Math.hypot(up[0], up[1]) > 1e-4 ? unitV([-up[1], up[0], 0]) : ([1, 0, 0] as Vec3);
  const south = unitV(crossV(east, up));
  const origin: Vec3 = [up[0] * mR, up[1] * mR, up[2] * mR];

  // (world-locked cells, each row at its own latitude: edmunds-props.ts forWorldCells)
  const F: PatchFrame = { up, east, south, origin };
  const baseJ = worldRowOf(F, mR, farCellM);
  const halfCells = Math.floor(farPatchHalf / farCellM);

  const mCam = edmundsMacro(up);
  if (mCam.polar > 0.65) {
    return { instances: new Float32Array(0), count: 0, origin, east, up, south };
  }

  const out: number[] = [];
  let total = 0;
  // Cover right down to 0 m (shader dither-masks inside 3D forest when low, and fills smoothly under camera when high!)
  const maxD2 = farPatchHalf * farPatchHalf;

  for (let dj = -halfCells; dj <= halfCells && total < EDMUNDS_FAR_FOREST_CAP; dj++) {
    const cj = baseJ + dj;
    const row = worldRow(F, mR, farCellM, cj);
    for (let di = -halfCells; di <= halfCells && total < EDMUNDS_FAR_FOREST_CAP; di++) {
      const ci = row.baseI + di;
      const r0 = hash2(ci, cj, 41);
      if (r0 > 0.86) continue;
      const jx = (hash2(ci, cj, 42) - 0.5) * farCellM * 0.85;
      const jz = (hash2(ci, cj, 43) - 0.5) * farCellM * 0.85;
      const { q, lx, lz } = worldCell(F, mR, farCellM, ci, cj, row.k, jx, jz);
      const d2 = lx * lx + lz * lz;
      if (d2 > maxD2) continue;

      if (Math.hypot(q[0] - BRANDS_CAMP_Q[0], q[1] - BRANDS_CAMP_Q[1], q[2] - BRANDS_CAMP_Q[2]) < 2.3e-5) continue;
      if (Math.hypot(q[0] - WOLF_SITE_Q[0], q[1] - WOLF_SITE_Q[1], q[2] - WOLF_SITE_Q[2]) < 9.2e-6) continue;

      // Fast macro pre-cull: skip ocean, polar, volcanic & dry ergs BEFORE running 7-octave edmundsSample!
      const m0 = edmundsMacro(q);
      if (m0.landRaw < -0.02 || m0.polar > 0.38 || m0.volc > 0.36 || m0.erg > 0.45) continue;

      const s = edmundsSample(q, mR, 80);
      if (s.depth > 0 || s.h < 2.2) continue;
      const m = s.macro;

      const latAbs = Math.abs(q[2]);
      const canyonFert = s.canyon * Math.max(0, Math.min(1, (290 - s.h) / 240));
      const coastLush = s.h < 130 && latAbs < 0.58 && m.humid > 0.28 ? (1 - s.h / 130) * 0.72 : 0;
      const fertility = Math.max(m.oasis, canyonFert * 0.95, coastLush);
      const alpineZone = m.tect > 0.12 && s.h > 1150 && s.h < 3650;
      const woodlandZone = fertility <= 0.16 && m.humid > 0.32 && s.h < 1350;

      let prob = 0;
      let pal = 0;
      let speciesId = 0;
      let height = 18;
      let crownR = 13;
      const r1 = hash2(ci, cj, 44);
      const r2 = hash2(ci, cj, 45);
      const r3 = hash2(ci, cj, 48);
      if (alpineZone) {
        prob = 0.72 * Math.max(0, Math.min(1, (3650 - s.h) / 550));
        pal = 3;
        speciesId = r3 < 0.45 ? 15 : r3 < 0.8 ? 16 : 17;
        height = 18 + r1 * 15;
        crownR = 14 + r2 * 8;
      } else if (fertility > 0.16) {
        prob = Math.min(0.86, 0.42 + 0.48 * Math.min(fertility * 1.4, 1));
        if (latAbs < 0.45 && s.h < 75) {
          pal = 2;
          speciesId = r3 < 0.3 ? 10 : r3 < 0.48 ? 11 : r3 < 0.74 ? 12 : 13;
        } else if (s.canyon > 0.22) {
          pal = 1;
          speciesId = r3 < 0.3 ? 5 : r3 < 0.58 ? 6 : r3 < 0.84 ? 7 : 8;
        } else {
          pal = 0;
          speciesId = r3 < 0.22 ? 0 : r3 < 0.38 ? 1 : r3 < 0.72 ? 2 : 3;
        }
        height = 19 + r1 * 15;
        crownR = 20 + r2 * 10;
      } else if (woodlandZone) {
        prob = 0.3;
        pal = 4;
        speciesId = r3 < 0.4 ? 19 : r3 < 0.56 ? 20 : r3 < 0.72 ? 21 : 22;
        height = 14 + r1 * 10;
        crownR = 14 + r2 * 8;
      } else {
        continue;
      }
      if (r0 > prob) continue;

      const ly = s.h - d2 / (2 * mR) - 1.2;
      const yaw = hash2(ci, cj, 46) * Math.PI * 2;
      const seed = hash2(ci, cj, 47);
      out.push(lx, ly, lz, height, crownR, yaw, pal + speciesId * 8, seed);
      total++;
    }
  }

  // Ring 3 (Horizon billboards: 3.4 km -> farDistM): multi-tree grove clumps covering entire distant valleys & mountainsides!
  if (farDistM > 3600) {
    const hBaseJ = worldRowOf(F, mR, horizCellM);
    const hHalf = Math.floor(farDistM / horizCellM);
    const hMinD2 = 3400 * 3400;
    const hMaxD2 = farDistM * farDistM;
    for (let dj = -hHalf; dj <= hHalf && total < EDMUNDS_FAR_FOREST_CAP; dj++) {
      const cj = hBaseJ + dj;
      const row = worldRow(F, mR, horizCellM, cj);
      for (let di = -hHalf; di <= hHalf && total < EDMUNDS_FAR_FOREST_CAP; di++) {
        const ci = row.baseI + di;
        const r0 = hash2(ci, cj, 61);
        if (r0 > 0.76) continue;
        const jx = (hash2(ci, cj, 62) - 0.5) * horizCellM * 0.85;
        const jz = (hash2(ci, cj, 63) - 0.5) * horizCellM * 0.85;
        const { q, lx, lz } = worldCell(F, mR, horizCellM, ci, cj, row.k, jx, jz);
        const d2 = lx * lx + lz * lz;
        if (d2 < hMinD2 || d2 > hMaxD2) continue;

        const m0 = edmundsMacro(q);
        if (m0.landRaw < -0.02 || m0.polar > 0.38 || m0.volc > 0.36 || m0.erg > 0.45) continue;

        const s = edmundsSample(q, mR, 350);
        if (s.depth > 0 || s.h < 2.2) continue;
        const m = s.macro;

        const latAbs = Math.abs(q[2]);
        const canyonFert = s.canyon * Math.max(0, Math.min(1, (290 - s.h) / 240));
        const coastLush = s.h < 130 && latAbs < 0.58 && m.humid > 0.28 ? (1 - s.h / 130) * 0.72 : 0;
        const fertility = Math.max(m.oasis, canyonFert * 0.95, coastLush);
        const alpineZone = m.tect > 0.12 && s.h > 1150 && s.h < 3650;
        const woodlandZone = fertility <= 0.16 && m.humid > 0.32 && s.h < 1350;

        let prob = 0;
        let pal = 0;
        let speciesId = 0;
        const r1 = hash2(ci, cj, 64);
        const r2 = hash2(ci, cj, 65);
        const r3 = hash2(ci, cj, 68);
        if (alpineZone) {
          prob = 0.68 * Math.max(0, Math.min(1, (3650 - s.h) / 550));
          pal = 3;
          speciesId = r3 < 0.5 ? 15 : 16;
        } else if (fertility > 0.16) {
          prob = Math.min(0.72, 0.36 + 0.44 * Math.min(fertility * 1.4, 1));
          if (latAbs < 0.45 && s.h < 75) {
            pal = 2;
            speciesId = r3 < 0.4 ? 10 : r3 < 0.75 ? 12 : 13;
          } else if (s.canyon > 0.22) {
            pal = 1;
            speciesId = r3 < 0.35 ? 5 : r3 < 0.7 ? 6 : 7;
          } else {
            pal = 0;
            speciesId = r3 < 0.25 ? 0 : r3 < 0.7 ? 2 : 3;
          }
        } else if (woodlandZone) {
          prob = 0.24;
          pal = 4;
          speciesId = r3 < 0.55 ? 19 : 22;
        } else {
          continue;
        }
        if (r0 > prob) continue;

        // Multi-tree forest grove clump billboard (65-115 m wide, 22-36 m tall) covering the entire horizon!
        const ly = s.h - d2 / (2 * mR) - 2.5;
        const height = 22 + r1 * 15;
        const crownR = 46 + r2 * 38;
        const yaw = hash2(ci, cj, 66) * Math.PI * 2;
        const seed = hash2(ci, cj, 67);
        out.push(lx, ly, lz, height, crownR, yaw, pal + speciesId * 8, seed);
        total++;
      }
    }
  }
  return { instances: new Float32Array(out), count: total, origin, east, up, south };
}

/** 3-card crossed ProcThreeTree impostor mesh (12 vertices, 18 indices) mapped to our 2x2 multi-angle atlas. */
function makeFarCardMesh(): { verts: Float32Array<ArrayBuffer>; idx: Uint16Array<ArrayBuffer> } {
  const verts = new Float32Array([
    // Card 1: vertical X-Y plane -> Tile (0,0) Front 0° [u: 0.004..0.496, v: 0.496 (base) .. 0.004 (top)]
    -1, 0, 0, 0.004, 0.496, 1, 0, 0, 0.496, 0.496, 1, 1, 0, 0.496, 0.004, -1, 1, 0, 0.004, 0.004,
    // Card 2: vertical Z-Y plane (90° crossed) -> Tile (1,0) Side 90° [u: 0.504..0.996, v: 0.496 .. 0.004]
    0, 0, -1, 0.504, 0.496, 0, 0, 1, 0.996, 0.496, 0, 1, 1, 0.996, 0.004, 0, 1, -1, 0.504, 0.004,
    // Card 3: horizontal crown top cap -> Tile (1,1) Top-Down 90° [u: 0.504..0.996, v: 0.504..0.996]
    -1, 0.66, -1, 0.504, 0.504, 1, 0.66, -1, 0.996, 0.504, 1, 0.66, 1, 0.996, 0.996, -1, 0.66, 1, 0.504, 0.996,
  ]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
  return { verts, idx };
}

interface Gpu {
  uniform: GPUBuffer;
  farUniform: GPUBuffer;
  meshUniform: GPUBuffer;
  terUniform: GPUBuffer;
  pipe: GPURenderPipeline;
  farPipe: GPURenderPipeline;
  partPipe: GPURenderPipeline;
  partMotionPipe: GPURenderPipeline;
  birdPipe: GPURenderPipeline;
  birdMotionPipe: GPURenderPipeline;
  sunPipe: GPURenderPipeline;
  meshSunPipe: GPURenderPipeline;
  groundShPipe: GPURenderPipeline;
  objShadowTex: GPUTexture;
  terShadowDummy: GPUTexture;
  shadowSamp: GPUSampler;
  floraAlbTex: GPUTexture;
  floraNormTex: GPUTexture;
  impAlbTex: GPUTexture;
  impNormTex: GPUTexture;
  floraSamp: GPUSampler;
  sunGroups: GPUBindGroup[];
  sunG1: GPUBindGroup;
  meshSunGroups: GPUBindGroup[];
  vbuf: GPUBuffer;
  ibuf: GPUBuffer;
  farVbuf: GPUBuffer;
  farIbuf: GPUBuffer;
  flora: LoadedEdmundsFlora;
  /** Fast O(1) lookup: modelTable[speciesId * 2 + lod] */
  modelTable: PackedFloraModel[];
}

export class EdmundsForestRenderer {
  ready = false;
  preparing: Promise<void> | null = null;
  private gpu: Gpu | null = null;
  private depthTex: [GPUTexture | null, GPUTexture | null] = [null, null];
  private depthSize: [[number, number], [number, number]] = [
    [0, 0],
    [0, 0],
  ];
  private bind: {
    groups: GPUBindGroup[];
    farGroups: GPUBindGroup[];
    groundShGroups: GPUBindGroup[];
    partGroups: GPUBindGroup[];
    partMotionGroup: GPUBindGroup;
    birdGroups: GPUBindGroup[];
    birdMotionGroup: GPUBindGroup;
    sceneDepth: GPUBuffer;
  } | null = null;
  private shBind: {
    terTex: GPUTexture;
    treeG1: GPUBindGroup;
    groundG1: GPUBindGroup;
    farG1: GPUBindGroup;
  } | null = null;
  private instBufs: (GPUBuffer | null)[] = Array.from({ length: BUCKETS }, () => null);
  private instCaps: number[] = Array.from({ length: BUCKETS }, () => 0);
  private farInstBuf: GPUBuffer | null = null;
  private farInstCap = 0;
  private patch: TreePlacement | null = null;
  private patchCam: Vec3 | null = null;
  private patchSig = "";
  private farPatch: FarTreePlacement | null = null;
  private farPatchCam: Vec3 | null = null;
  private farPatchSig = "";
  private objShadowReady = false;
  /** Cached 2048² object shadow frustum: rebaked only when camera moves > 45 m, sun turns > 0.23°, or casters/patch change (0 ms steady-state!). */
  private bakedShadow: {
    cam: Vec3;
    sunBody: Vec3;
    patch: TreePlacement;
    casterSig: string;
    sh: { shR: Vec3; shU: Vec3; shL: Vec3; shC: Vec3 };
  } | null = null;
  /** (`rebuilds`/`farRebuilds`: the patches placed; `placeMs`/`farPlaceMs`: the last placement's CPU time on the frame's thread) */
  stats = { prepared: 0, draws: 0, shadowDraws: 0, trees: 0, farTrees: 0, rebuilds: 0, farRebuilds: 0, placeMs: 0, farPlaceMs: 0 };
  /** the draws left out, for measuring their cost (`renderer.edmundsSkip` sets it): 1 the near 3D trees, 2 the far billboards */
  skip = 0;

  constructor(
    private device: GPUDevice,
    private wgsl: string,
  ) {}

  prepare(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return (this.preparing ??= (async () => {
      try {
        const d = this.device;
        const flora = await loadEdmundsFlora();
        if (!this.gpu) {
          const module = d.createShaderModule({ code: this.wgsl, label: "edmunds 3d forest" });
          const treeBuffers: GPUVertexBufferLayout[] = [
            {
              arrayStride: EDMUNDS_FLORA_VERTEX_BYTES,
              attributes: [
                { shaderLocation: 0, offset: 0, format: "unorm16x4" },
                { shaderLocation: 1, offset: 8, format: "snorm16x2" },
                { shaderLocation: 2, offset: 12, format: "unorm8x4" },
              ],
            },
            {
              arrayStride: 32,
              stepMode: "instance",
              attributes: [
                { shaderLocation: 3, offset: 0, format: "float32x4" },
                { shaderLocation: 4, offset: 16, format: "float32x4" },
              ],
            },
          ];
          const premulBlend: GPUBlendState = {
            color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
            alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
          };
          const [pipe, farPipe, partPipe, partMotionPipe, birdPipe, birdMotionPipe, sunPipe, meshSunPipe, groundShPipe] = await Promise.all(
            [
              d.createRenderPipelineAsync({
                label: "edmunds 3d forest",
                layout: "auto",
                vertex: { module, entryPoint: "vs", buffers: treeBuffers },
                fragment: { module, entryPoint: "fs", targets: [{ format: "rgba16float", blend: premulBlend }] },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds far forest impostors",
                layout: "auto",
                vertex: {
                  module,
                  entryPoint: "vsFar",
                  buffers: [
                    {
                      arrayStride: 20,
                      attributes: [
                        { shaderLocation: 0, offset: 0, format: "float32x3" },
                        { shaderLocation: 1, offset: 12, format: "float32x2" },
                      ],
                    },
                    {
                      arrayStride: 32,
                      stepMode: "instance",
                      attributes: [
                        { shaderLocation: 2, offset: 0, format: "float32x4" },
                        { shaderLocation: 3, offset: 16, format: "float32x4" },
                      ],
                    },
                  ],
                },
                fragment: { module, entryPoint: "fsFar", targets: [{ format: "rgba16float", blend: premulBlend }] },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds atmospheric particles",
                layout: "auto",
                vertex: { module, entryPoint: "vsPart" },
                fragment: { module, entryPoint: "fsPart", targets: [{ format: "rgba16float", blend: premulBlend }] },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less" },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds atmospheric particles (motion)",
                layout: "auto",
                vertex: { module, entryPoint: "vsPart" },
                fragment: {
                  module,
                  entryPoint: "fsPartMotion",
                  targets: [{ format: "rgba16float", blend: premulBlend }, { format: "rgba16float" }],
                },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less" },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds avian flocks",
                layout: "auto",
                vertex: { module, entryPoint: "vsBird" },
                fragment: { module, entryPoint: "fsBird", targets: [{ format: "rgba16float", blend: premulBlend }] },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds avian flocks (motion)",
                layout: "auto",
                vertex: { module, entryPoint: "vsBird" },
                fragment: {
                  module,
                  entryPoint: "fsBirdMotion",
                  targets: [{ format: "rgba16float", blend: premulBlend }, { format: "rgba16float" }],
                },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds forest sun shadow",
                layout: "auto",
                vertex: { module, entryPoint: "vsSun", buffers: treeBuffers },
                fragment: { module, entryPoint: "fsSun", targets: [] },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: {
                  format: "depth32float",
                  depthWriteEnabled: true,
                  depthCompare: "less",
                  depthBias: 2,
                  depthBiasSlopeScale: 2.0,
                },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds mesh sun shadow",
                layout: "auto",
                vertex: {
                  module,
                  entryPoint: "vsMeshSun",
                  // (its colour too: its alpha the surface kind — a Sky-Manta's, wheeled by jwst.wgsl glide, casts none)
                  buffers: [
                    {
                      arrayStride: MESH_STRIDE,
                      attributes: [
                        { shaderLocation: 0, offset: 0, format: "float32x3" },
                        { shaderLocation: 2, offset: 16, format: "unorm8x4" },
                      ],
                    },
                  ],
                },
                primitive: { topology: "triangle-list", cullMode: "none" },
                depthStencil: {
                  format: "depth32float",
                  depthWriteEnabled: true,
                  depthCompare: "less",
                  depthBias: 2,
                  depthBiasSlopeScale: 2.0,
                },
              }),
              d.createRenderPipelineAsync({
                label: "edmunds ground shadows",
                layout: "auto",
                vertex: { module, entryPoint: "vsGroundSh" },
                fragment: { module, entryPoint: "fsGroundSh", targets: [{ format: "rgba16float", blend: premulBlend }] },
                primitive: { topology: "triangle-list", cullMode: "none" },
              }),
            ],
          );
          const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
          if (errors.length)
            throw new Error(`edmunds-forest.wgsl: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; ")}`);
          const vbuf = d.createBuffer({ size: flora.geo.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(vbuf, 0, flora.geo.vertices);
          const ibuf = d.createBuffer({ size: flora.geo.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(ibuf, 0, flora.geo.indices);

          // Upload 32-layer PBR Texture2DArray (layers 0..7 = barks, 8..31 = species leaves with Castaño coverage mips)
          const { layers, albedoSize, normSize, impLayers, impSize, impNormSize, albedo, normRough, impAlbedo, impNormAO } = flora.tex;
          const albMips = Math.floor(Math.log2(albedoSize)) + 1;
          const normMips = Math.floor(Math.log2(normSize)) + 1;
          const impMips = Math.floor(Math.log2(impSize)) + 1;
          const impNormMips = Math.floor(Math.log2(impNormSize)) + 1;
          const floraAlbTex = d.createTexture({
            label: "edmunds flora albedo+alpha array",
            size: [albedoSize, albedoSize, layers],
            mipLevelCount: albMips,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
          });
          const floraNormTex = d.createTexture({
            label: "edmunds flora normal+roughness+ao array",
            size: [normSize, normSize, layers],
            mipLevelCount: normMips,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
          });
          const impAlbTex = d.createTexture({
            label: "edmunds flora impostor sprite albedo array",
            size: [impSize, impSize, impLayers],
            mipLevelCount: impMips,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
          });
          const impNormTex = d.createTexture({
            label: "edmunds flora impostor sprite normal+ao array",
            size: [impNormSize, impNormSize, impLayers],
            mipLevelCount: impNormMips,
            format: "rgba8unorm",
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
          });
          const aLayerBytes = albedoSize * albedoSize * 4;
          const nLayerBytes = normSize * normSize * 4;
          for (let l = 0; l < layers; l++) {
            const isLeafLayer = l >= EDMUNDS_FLORA_BARK_LAYERS && l < EDMUNDS_FLORA_BARK_LAYERS + EDMUNDS_FLORA_TREE_COUNT;
            const cut = isLeafLayer ? (EDMUNDS_FLORA_SPECIES[l - EDMUNDS_FLORA_BARK_LAYERS]?.alphaCutoff ?? 0.35) : 0;
            const aChain = buildMipChain(albedo.subarray(l * aLayerBytes, (l + 1) * aLayerBytes), albedoSize, cut);
            for (let mip = 0; mip < aChain.length; mip++) {
              const mw = albedoSize >> mip;
              d.queue.writeTexture(
                { texture: floraAlbTex, mipLevel: mip, origin: [0, 0, l] },
                aChain[mip]!,
                { bytesPerRow: mw * 4, rowsPerImage: mw },
                [mw, mw, 1],
              );
            }
            const nChain = buildMipChain(normRough.subarray(l * nLayerBytes, (l + 1) * nLayerBytes), normSize, 0);
            for (let mip = 0; mip < nChain.length; mip++) {
              const mw = normSize >> mip;
              d.queue.writeTexture(
                { texture: floraNormTex, mipLevel: mip, origin: [0, 0, l] },
                nChain[mip]!,
                { bytesPerRow: mw * 4, rowsPerImage: mw },
                [mw, mw, 1],
              );
            }
          }
          const iaLayerBytes = impSize * impSize * 4;
          const inLayerBytes = impNormSize * impNormSize * 4;
          for (let l = 0; l < impLayers; l++) {
            const iaChain = buildMipChain(impAlbedo.subarray(l * iaLayerBytes, (l + 1) * iaLayerBytes), impSize, 0.34);
            for (let mip = 0; mip < iaChain.length; mip++) {
              const mw = impSize >> mip;
              d.queue.writeTexture(
                { texture: impAlbTex, mipLevel: mip, origin: [0, 0, l] },
                iaChain[mip]!,
                { bytesPerRow: mw * 4, rowsPerImage: mw },
                [mw, mw, 1],
              );
            }
            const inChain = buildMipChain(impNormAO.subarray(l * inLayerBytes, (l + 1) * inLayerBytes), impNormSize, 0);
            for (let mip = 0; mip < inChain.length; mip++) {
              const mw = impNormSize >> mip;
              d.queue.writeTexture(
                { texture: impNormTex, mipLevel: mip, origin: [0, 0, l] },
                inChain[mip]!,
                { bytesPerRow: mw * 4, rowsPerImage: mw },
                [mw, mw, 1],
              );
            }
          }
          const floraSamp = d.createSampler({
            addressModeU: "repeat",
            addressModeV: "repeat",
            magFilter: "linear",
            minFilter: "linear",
            mipmapFilter: "linear",
            maxAnisotropy: 4,
          });

          const fc = makeFarCardMesh();
          const farVbuf = d.createBuffer({ size: fc.verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(farVbuf, 0, fc.verts);
          const farIbuf = d.createBuffer({ size: fc.idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(farIbuf, 0, fc.idx);
          // 2 × 24 species uniform slots (slot 0 = hdr, slot 1 = shown TAAU; aligned to 256 B)
          const uniform = d.createBuffer({ size: 2 * MODELS * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const farUniform = d.createBuffer({ size: 2 * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const meshUniform = d.createBuffer({ size: MAX_CASTERS * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const terUniform = d.createBuffer({ size: 2 * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const objShadowTex = d.createTexture({
            label: "edmunds unified shadow map",
            size: [OBJ_SHADOW_SIZE, OBJ_SHADOW_SIZE],
            format: "depth32float",
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          });
          const terShadowDummy = d.createTexture({
            label: "edmunds terrain shadow dummy",
            size: [2, 1],
            format: "depth32float",
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          });
          const shadowSamp = d.createSampler({ compare: "less-equal", magFilter: "linear", minFilter: "linear" });
          // Clear both depth textures once so they are guaranteed initialized even at night or before terrainRaster draws
          const initEnc = d.createCommandEncoder();
          for (const tex of [objShadowTex, terShadowDummy]) {
            const p = initEnc.beginRenderPass({
              colorAttachments: [],
              depthStencilAttachment: { view: tex.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
            });
            p.end();
          }
          d.queue.submit([initEnc.finish()]);
          const sunLayout = sunPipe.getBindGroupLayout(0);
          const sunGroups = Array.from({ length: MODELS }, (_, m) =>
            d.createBindGroup({
              layout: sunLayout,
              entries: [{ binding: 0, resource: { buffer: uniform, offset: m * 256, size: U_BYTES } }],
            }),
          );
          const sunG1 = d.createBindGroup({
            layout: sunPipe.getBindGroupLayout(1),
            entries: [
              { binding: 4, resource: floraAlbTex.createView({ dimension: "2d-array" }) },
              { binding: 6, resource: floraSamp },
            ],
          });
          const meshSunLayout = meshSunPipe.getBindGroupLayout(0);
          const meshSunGroups = Array.from({ length: MAX_CASTERS }, (_, c) =>
            d.createBindGroup({
              layout: meshSunLayout,
              entries: [{ binding: 0, resource: { buffer: meshUniform, offset: c * 256, size: U_BYTES } }],
            }),
          );
          const modelTable: PackedFloraModel[] = new Array(BUCKETS);
          for (const rec of flora.geo.models) {
            if (rec.speciesId < MODELS && rec.lod < 2) modelTable[rec.speciesId * 2 + rec.lod] = rec;
          }
          for (let i = 0; i < BUCKETS; i++) modelTable[i] ??= flora.geo.models[0]!;
          this.gpu = {
            uniform,
            farUniform,
            meshUniform,
            terUniform,
            pipe,
            farPipe,
            partPipe,
            partMotionPipe,
            birdPipe,
            birdMotionPipe,
            sunPipe,
            meshSunPipe,
            groundShPipe,
            objShadowTex,
            terShadowDummy,
            shadowSamp,
            floraAlbTex,
            floraNormTex,
            impAlbTex,
            impNormTex,
            floraSamp,
            sunGroups,
            sunG1,
            meshSunGroups,
            vbuf,
            ibuf,
            farVbuf,
            farIbuf,
            flora,
            modelTable,
          };
        }
        this.ready = true;
        this.stats.prepared++;
      } finally {
        this.preparing = null;
      }
    })());
  }

  release() {
    if (this.preparing) return;
    this.patch = null;
    this.patchCam = null;
    this.farPatch = null;
    this.farPatchCam = null;
    this.shBind = null;
    this.bakedShadow = null;
    const dts = this.depthTex;
    this.depthTex = [null, null];
    this.depthSize = [
      [0, 0],
      [0, 0],
    ];
    void this.device.queue.onSubmittedWorkDone().then(() => {
      dts[0]?.destroy();
      dts[1]?.destroy();
    });
  }

  private cfgOf(v: EdmundsForestView): Required<EdmundsForestConfig> {
    const nearDist = Math.max(250, Math.min(1400, v.treeDist ?? DEFAULT_NEAR_DIST));
    const lodDist = Math.max(60, Math.min(nearDist * 0.85, v.treeLod ?? DEFAULT_LOD_DIST));
    const farDistM = Math.max(4000, Math.min(28000, (v.farTreeDistKm ?? DEFAULT_FAR_DIST_KM) * 1000));
    const density = Math.max(0.4, Math.min(1.6, v.treeDensity ?? 1));
    return { nearDist, lodDist, farDistM, density };
  }

  private ensurePatch(camBodyM: Vec3, mR: number, cfg: Required<EdmundsForestConfig>) {
    // Compare horizontal ground-projected distance + settings signature so climbing vertically never rebuilds ground trees,
    // while dragging any forest slider rebuilds immediately!
    const sig = `${cfg.nearDist}|${cfg.lodDist}|${cfg.density}`;
    const uNow = unitV(camBodyM);
    if (this.patch && this.patchCam && this.patchSig === sig) {
      const uPrev = unitV(this.patchCam);
      if (Math.hypot(uNow[0] - uPrev[0], uNow[1] - uPrev[1], uNow[2] - uPrev[2]) * mR < REBUILD_MOVE_M) {
        return;
      }
    }
    const t0 = performance.now();
    const p = placeEdmundsTrees(camBodyM, mR, cfg);
    this.stats.placeMs = performance.now() - t0;
    this.stats.rebuilds++;
    this.patch = p;
    this.patchCam = [...camBodyM];
    this.patchSig = sig;
    this.stats.trees = p.total;
    const d = this.device;
    for (let b = 0; b < BUCKETS; b++) {
      const data = p.byModel[b]!;
      if (data.byteLength === 0) continue;
      if (data.byteLength > this.instCaps[b]!) {
        this.instBufs[b]?.destroy();
        const cap = Math.max(data.byteLength, 2048);
        this.instBufs[b] = d.createBuffer({ size: cap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        this.instCaps[b] = cap;
      }
      d.queue.writeBuffer(this.instBufs[b]!, 0, data);
    }
  }

  private ensureFarPatch(camBodyM: Vec3, mR: number, cfg: Required<EdmundsForestConfig>) {
    // Compare horizontal ground-projected distance + settings signature so climbing 0 -> 20 km triggers 0 wasted rebuilds!
    const sig = `${cfg.farDistM}|${cfg.density}`;
    const uNow = unitV(camBodyM);
    if (this.farPatch && this.farPatchCam && this.farPatchSig === sig) {
      const uPrev = unitV(this.farPatchCam);
      if (Math.hypot(uNow[0] - uPrev[0], uNow[1] - uPrev[1], uNow[2] - uPrev[2]) * mR < FAR_REBUILD_MOVE_M) {
        return;
      }
    }
    const t0 = performance.now();
    const fp = placeEdmundsFarTrees(camBodyM, mR, cfg);
    this.stats.farPlaceMs = performance.now() - t0;
    this.stats.farRebuilds++;
    this.farPatch = fp;
    this.farPatchCam = [...camBodyM];
    this.farPatchSig = sig;
    this.stats.farTrees = fp.count;
    if (fp.instances.byteLength === 0) return;
    const d = this.device;
    if (fp.instances.byteLength > this.farInstCap) {
      this.farInstBuf?.destroy();
      const cap = Math.max(fp.instances.byteLength, 16384);
      this.farInstBuf = d.createBuffer({ size: cap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      this.farInstCap = cap;
    }
    d.queue.writeBuffer(this.farInstBuf!, 0, fp.instances);
  }

  private ensureBinds(g: Gpu, sceneDepth: GPUBuffer, terTex: GPUTexture) {
    if (!this.bind || this.bind.sceneDepth !== sceneDepth) {
      const layout = g.pipe.getBindGroupLayout(0);
      const farLayout = g.farPipe.getBindGroupLayout(0);
      const groundLayout = g.groundShPipe.getBindGroupLayout(0);
      this.bind = {
        sceneDepth,
        groups: Array.from({ length: 2 * MODELS }, (_, idx) =>
          this.device.createBindGroup({
            layout,
            entries: [
              { binding: 0, resource: { buffer: g.uniform, offset: idx * 256, size: U_BYTES } },
              { binding: 1, resource: { buffer: sceneDepth } },
            ],
          }),
        ),
        farGroups: [0, 1].map((sIdx) =>
          this.device.createBindGroup({
            layout: farLayout,
            entries: [
              { binding: 0, resource: { buffer: g.farUniform, offset: sIdx * 256, size: U_BYTES } },
              { binding: 1, resource: { buffer: sceneDepth } },
            ],
          }),
        ),
        groundShGroups: [0, 1].map((sIdx) =>
          this.device.createBindGroup({
            layout: groundLayout,
            entries: [
              { binding: 0, resource: { buffer: g.uniform, offset: sIdx * MODELS * 256, size: U_BYTES } },
              { binding: 1, resource: { buffer: sceneDepth } },
            ],
          }),
        ),
        partGroups: [0, 1].map((sIdx) =>
          this.device.createBindGroup({
            layout: g.partPipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: g.uniform, offset: sIdx * MODELS * 256, size: U_BYTES } },
              { binding: 1, resource: { buffer: sceneDepth } },
            ],
          }),
        ),
        partMotionGroup: this.device.createBindGroup({
          layout: g.partMotionPipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: g.uniform, offset: 0, size: U_BYTES } },
            { binding: 1, resource: { buffer: sceneDepth } },
          ],
        }),
        birdGroups: [0, 1].map((sIdx) =>
          this.device.createBindGroup({
            layout: g.birdPipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: g.uniform, offset: sIdx * MODELS * 256, size: U_BYTES } },
              { binding: 1, resource: { buffer: sceneDepth } },
            ],
          }),
        ),
        birdMotionGroup: this.device.createBindGroup({
          layout: g.birdMotionPipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: g.uniform, offset: 0, size: U_BYTES } },
            { binding: 1, resource: { buffer: sceneDepth } },
          ],
        }),
      };
    }
    if (!this.shBind || this.shBind.terTex !== terTex) {
      const objView = g.objShadowTex.createView();
      const terView = terTex.createView();
      const albView = g.floraAlbTex.createView({ dimension: "2d-array" });
      const normView = g.floraNormTex.createView({ dimension: "2d-array" });
      this.shBind = {
        terTex,
        treeG1: this.device.createBindGroup({
          layout: g.pipe.getBindGroupLayout(1),
          entries: [
            { binding: 0, resource: objView },
            { binding: 1, resource: g.shadowSamp },
            { binding: 2, resource: terView },
            { binding: 3, resource: { buffer: g.terUniform, offset: 0, size: TSH_BYTES } },
            { binding: 4, resource: albView },
            { binding: 5, resource: normView },
            { binding: 6, resource: g.floraSamp },
          ],
        }),
        groundG1: this.device.createBindGroup({
          layout: g.groundShPipe.getBindGroupLayout(1),
          entries: [
            { binding: 0, resource: objView },
            { binding: 1, resource: g.shadowSamp },
            { binding: 2, resource: terView },
            { binding: 3, resource: { buffer: g.terUniform, offset: 0, size: TSH_BYTES } },
          ],
        }),
        farG1: this.device.createBindGroup({
          layout: g.farPipe.getBindGroupLayout(1),
          entries: [
            { binding: 1, resource: g.shadowSamp },
            { binding: 2, resource: terView },
            { binding: 3, resource: { buffer: g.terUniform, offset: 256, size: TSH_BYTES } },
            { binding: 6, resource: g.floraSamp },
            { binding: 7, resource: g.impAlbTex.createView({ dimension: "2d-array" }) },
            { binding: 8, resource: g.impNormTex.createView({ dimension: "2d-array" }) },
          ],
        }),
      };
    }
  }

  private writeTerrainShadowUniform(g: Gpu, slot: 0 | 1, patch: { origin: Vec3; east: Vec3; up: Vec3; south: Vec3 }, v: EdmundsForestView) {
    const tu = new Float32Array(28);
    const ts = v.terrainShadow;
    if (ts) {
      tu.set([...ts.r, ts.H], 0);
      tu.set([...ts.u, ts.H], 4);
      tu.set([...ts.l, ts.D], 8);
      tu.set([patch.origin[0] - v.camBodyM[0], patch.origin[1] - v.camBodyM[1], patch.origin[2] - v.camBodyM[2], 1], 12);
      tu.set([...patch.east, 0], 16);
      tu.set([...patch.up, 0], 20);
      tu.set([...patch.south, 0], 24);
    }
    this.device.queue.writeBuffer(g.terUniform, slot * 256, tu);
  }

  private computeShadowFrustum(p: TreePlacement, v: EdmundsForestView) {
    const shL = unitV([dotV(v.sunBody, p.east), dotV(v.sunBody, p.up), dotV(v.sunBody, p.south)]);
    const ref: Vec3 = Math.abs(shL[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0];
    const shR = unitV(crossV(ref, shL));
    const shU = unitV(crossV(shL, shR));
    const camRel: Vec3 = [v.camBodyM[0] - p.origin[0], v.camBodyM[1] - p.origin[1], v.camBodyM[2] - p.origin[2]];
    const camLocal: Vec3 = [dotV(camRel, p.east), dotV(camRel, p.up), dotV(camRel, p.south)];
    const texelM = (2 * OBJ_SHADOW_HALF_M) / OBJ_SHADOW_SIZE;
    const sx = Math.round(dotV(camLocal, shR) / texelM) * texelM;
    const sy = Math.round(dotV(camLocal, shU) / texelM) * texelM;
    const sz = dotV(camLocal, shL);
    const shC: Vec3 = [
      shR[0] * sx + shU[0] * sy + shL[0] * sz,
      shR[1] * sx + shU[1] * sy + shL[1] * sz,
      shR[2] * sx + shU[2] * sy + shL[2] * sz,
    ];
    return { shR, shU, shL, shC };
  }

  private writeNearUniforms(
    g: Gpu,
    slot: 0 | 1,
    scaleK: number,
    hdr: GPUTexture,
    p: TreePlacement,
    v: EdmundsForestView,
    sh: { shR: Vec3; shU: Vec3; shL: Vec3; shC: Vec3 },
    objShadowOn: boolean,
  ) {
    const relB: Vec3 = [p.origin[0] - v.camBodyM[0], p.origin[1] - v.camBodyM[1], p.origin[2] - v.camBodyM[2]];
    const rel = v.toCam(relB);
    const axE = unitV(v.toCam(p.east));
    const axU = unitV(v.toCam(p.up));
    const axS = unitV(v.toCam(p.south));
    const mCam = edmundsMacro(unitV(v.camBodyM));
    // Atmospheric particle & avian biome mode: 0=forest pollen/spores, 1=volcanic embers, 2=desert dust, 3=coastal
    const atmoMode = mCam.volc > 0.32 ? 1 : mCam.oasis > 0.14 || mCam.humid > 0.32 ? 0 : 2;
    const buf = new ArrayBuffer(MODELS * 256);
    for (let s = 0; s < MODELS; s++) {
      const sp = EDMUNDS_FLORA_SPECIES[s]!;
      const u = new Float32Array(buf, s * 256, 56);
      const nearDist = Math.max(250, Math.min(1400, v.treeDist ?? DEFAULT_NEAR_DIST));
      u.set([v.tanH * v.aspect, v.tanH, 0.25, nearDist * 1.05], 0);
      u.set([hdr.width, hdr.height, v.mPerM, v.pre], 4);
      u.set([...v.sun, v.timeS], 8);
      u.set([...v.sunE, v.wind], 12);
      u.set([...g.flora.geo.lo, scaleK], 16);
      u.set([...g.flora.geo.ext, atmoMode], 20);
      for (let r = 0; r < 3; r++) u.set([axE[r]!, axU[r]!, axS[r]!, rel[r]!], 24 + 4 * r);
      u.set([...sh.shR, OBJ_SHADOW_HALF_M], 36);
      u.set([...sh.shU, OBJ_SHADOW_DEPTH_M], 40);
      u.set([...sh.shL, v.dayGate], 44);
      u.set([...sh.shC, objShadowOn ? 1 : 0], 48);
      u.set([sp.barkLayer, sp.leafLayer, sp.alphaCutoff, sp.k2TintMix], 52);
    }
    this.device.queue.writeBuffer(g.uniform, slot * MODELS * 256, buf);
  }

  private modelRecord(g: Gpu, speciesId: number, lod: 0 | 1): PackedFloraModel {
    return g.modelTable[speciesId * 2 + lod]!;
  }

  /**
   * Passes 1 & 2: Bake the unified 2048×2048 Edmunds sun shadow map (near 3D trees with leafMask cutout + Brand's Camp
   * + geological arches/basalt/stations/Wolf's Lander) and drape crisp 5-tap PCF ground shadows onto `hdr` via `sceneDepth`.
   * Call BEFORE `edmundsProps`, `encodeTrees`, and `camp` so ground shadows lie cleanly beneath all 3D geometry.
   */
  encodeShadows(enc: GPUCommandEncoder, hdr: GPUTexture, sceneDepth: GPUBuffer, v: EdmundsForestView, shown?: GPUTexture) {
    const g = this.gpu;
    this.objShadowReady = false;
    if (!this.ready || !g) return;
    const agl = v.aglM ?? 0;
    const cfg = this.cfgOf(v);
    // Once AGL > nearDist * 1.12, every 3D tree has already 100% dither-faded out (0.74..0.96 * nearDist -> zero pop!):
    // skip CPU near-patch rebuilds and 2048² shadow-map bakes so fast free-camera / ship flight stays silky smooth!
    this.ensureFarPatch(v.camBodyM, v.mR, cfg);
    if (agl > cfg.nearDist * 1.12) return;
    this.ensurePatch(v.camBodyM, v.mR, cfg);
    const p = this.patch;
    if (!p) return;

    const casters = (v.casters ?? []).slice(0, MAX_CASTERS);
    const hasCasters = p.total > 0 || casters.length > 0;
    const shNow = this.computeShadowFrustum(p, v);
    const sunAbove = v.dayGate > 0.02 && shNow.shL[1] > 0.025;
    const objShadowOn = hasCasters && sunAbove;
    this.objShadowReady = objShadowOn;

    const terTex = v.terrainShadow?.tex ?? g.terShadowDummy;
    this.ensureBinds(g, sceneDepth, terTex);
    this.writeTerrainShadowUniform(g, 0, p, v);

    if (!objShadowOn) {
      this.writeNearUniforms(g, 0, 1, hdr, p, v, shNow, false);
      if (shown) this.writeNearUniforms(g, 1, shown.width / hdr.width, hdr, p, v, shNow, false);
      return;
    }

    // Reuse cached 2048² shadow map when patch, casters, sun direction (< 0.23°) and camera position (< 45 m) are unchanged!
    const casterSig = casters
      .map((c) => `${c.count}:${c.origin[0].toFixed(1)},${c.origin[1].toFixed(1)},${c.origin[2].toFixed(1)}`)
      .join("|");
    const bs = this.bakedShadow;
    const needsBake =
      !bs ||
      bs.patch !== p ||
      bs.casterSig !== casterSig ||
      Math.hypot(v.camBodyM[0] - bs.cam[0], v.camBodyM[1] - bs.cam[1], v.camBodyM[2] - bs.cam[2]) > 45 ||
      Math.hypot(v.sunBody[0] - bs.sunBody[0], v.sunBody[1] - bs.sunBody[1], v.sunBody[2] - bs.sunBody[2]) > 0.004;
    const sh = needsBake ? shNow : bs.sh;

    this.writeNearUniforms(g, 0, 1, hdr, p, v, sh, true);
    if (shown) this.writeNearUniforms(g, 1, shown.width / hdr.width, hdr, p, v, sh, true);

    if (needsBake) {
      // Upload local-to-forest affine transform for each static 3D caster (props + Brand's Camp)
      if (casters.length > 0) {
        const mBuf = new ArrayBuffer(casters.length * 256);
        for (let i = 0; i < casters.length; i++) {
          const c = casters[i]!;
          const mu = new Float32Array(mBuf, i * 256, 52);
          const dO: Vec3 = [c.origin[0] - p.origin[0], c.origin[1] - p.origin[1], c.origin[2] - p.origin[2]];
          mu.set([dotV(c.east, p.east), dotV(c.up, p.east), dotV(c.south, p.east), dotV(dO, p.east)], 24);
          mu.set([dotV(c.east, p.up), dotV(c.up, p.up), dotV(c.south, p.up), dotV(dO, p.up)], 28);
          mu.set([dotV(c.east, p.south), dotV(c.up, p.south), dotV(c.south, p.south), dotV(dO, p.south)], 32);
          mu.set([...sh.shR, OBJ_SHADOW_HALF_M], 36);
          mu.set([...sh.shU, OBJ_SHADOW_DEPTH_M], 40);
          mu.set([...sh.shL, v.dayGate], 44);
          mu.set([...sh.shC, 1], 48);
        }
        this.device.queue.writeBuffer(g.meshUniform, 0, mBuf);
      }

      // Pass 1: Unified 2048×2048 sun shadow map (near 3D trees + static 3D meshes)
      const sp = enc.beginRenderPass({
        label: "edmunds forest shadow map",
        colorAttachments: [],
        depthStencilAttachment: {
          view: g.objShadowTex.createView(),
          depthClearValue: 1,
          depthLoadOp: "clear",
          depthStoreOp: "store",
        },
      });
      if (p.total > 0) {
        sp.setPipeline(g.sunPipe);
        sp.setBindGroup(1, g.sunG1);
        sp.setVertexBuffer(0, g.vbuf);
        sp.setIndexBuffer(g.ibuf, "uint16");
        for (let s = 0; s < MODELS; s++) {
          const rec = this.modelRecord(g, s, 1); // Fast LOD 1 geometry for cached 2048² sun shadow map
          sp.setBindGroup(0, g.sunGroups[s]!);
          for (let lod = 0; lod < 2; lod++) {
            const b = s * 2 + lod;
            const count = p.counts[b]!;
            if (count === 0 || !this.instBufs[b]) continue;
            sp.setVertexBuffer(1, this.instBufs[b]!);
            sp.drawIndexed(rec.indexCount, count, rec.firstIndex, rec.baseVertex, 0);
          }
        }
      }
      if (casters.length > 0) {
        sp.setPipeline(g.meshSunPipe);
        for (let i = 0; i < casters.length; i++) {
          const c = casters[i]!;
          sp.setBindGroup(0, g.meshSunGroups[i]!);
          sp.setVertexBuffer(0, c.vbuf);
          sp.setIndexBuffer(c.ibuf, "uint32");
          sp.drawIndexed(c.count);
        }
      }
      sp.end();
      this.stats.shadowDraws++;
      this.bakedShadow = { cam: [...v.camBodyM], sunBody: [...v.sunBody], patch: p, casterSig, sh };
    }

    // Pass 2: Fullscreen sceneDepth ground-shadow projection (drapes crisp PCF shadows over hills, dunes & canyons)
    const drawGround = (target: GPUTexture, slot: 0 | 1, label: string) => {
      const gp = enc.beginRenderPass({
        label,
        colorAttachments: [{ view: target.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
      });
      gp.setPipeline(g.groundShPipe);
      gp.setBindGroup(0, this.bind!.groundShGroups[slot]!);
      gp.setBindGroup(1, this.shBind!.groundG1);
      gp.draw(3);
      gp.end();
    };
    drawGround(hdr, 0, "edmunds ground shadows");
    if (shown) drawGround(shown, 1, "edmunds ground shadows (shown)");
  }

  /** Passes 3 & 4: AAA volumetric 3D K2 trees (0 -> 580 m) + horizon-to-horizon forest billboards (430 m -> 18 km),
   *  followed by Pass 5 & 6 (dynamic birds + particles, writing temporal-history rejection into `motion` when live). */
  encodeTrees(
    enc: GPUCommandEncoder,
    hdr: GPUTexture,
    sceneDepth: GPUBuffer,
    v: EdmundsForestView,
    shown?: GPUTexture,
    motion?: GPUTexture | null,
  ): GPUTexture | undefined {
    const g = this.gpu;
    if (!this.ready || !g) return;
    const agl = v.aglM ?? 0;
    const cfg = this.cfgOf(v);
    const drawNear = agl <= cfg.nearDist * 1.12;
    const drawBirds = agl <= 950;
    const drawParts = agl <= 120;
    if (drawNear && !this.patch) this.ensurePatch(v.camBodyM, v.mR, cfg);
    if (!this.farPatch) this.ensureFarPatch(v.camBodyM, v.mR, cfg);
    const p = drawNear ? this.patch : null;
    const fp = this.farPatch;
    if ((!p || p.total === 0) && (!fp || fp.count === 0)) return;

    const terTex = v.terrainShadow?.tex ?? g.terShadowDummy;
    this.ensureBinds(g, sceneDepth, terTex);
    if (fp && fp.count > 0) this.writeTerrainShadowUniform(g, 1, fp, v);

    const drawTarget = (target: GPUTexture, slot: 0 | 1, scaleK: number, label: string) => {
      const W = target.width,
        H = target.height;
      if (!this.depthTex[slot] || this.depthSize[slot][0] !== W || this.depthSize[slot][1] !== H) {
        const old = this.depthTex[slot];
        this.depthTex[slot] = this.device.createTexture({
          label: slot === 0 ? "edmunds forest depth" : "edmunds forest depth (shown)",
          size: [W, H],
          format: "depth24plus",
          // (slot 0, the render's: read after it by the layer depth's merge — E1, layer-depth.wgsl mergeLog)
          usage: slot === 0 ? GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING : GPUTextureUsage.RENDER_ATTACHMENT,
        });
        this.depthSize[slot] = [W, H];
        if (old) void this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
      }
      if (fp && fp.count > 0) {
        const fRelB: Vec3 = [fp.origin[0] - v.camBodyM[0], fp.origin[1] - v.camBodyM[1], fp.origin[2] - v.camBodyM[2]];
        const fRel = v.toCam(fRelB);
        const fAxE = unitV(v.toCam(fp.east));
        const fAxU = unitV(v.toCam(fp.up));
        const fAxS = unitV(v.toCam(fp.south));
        const fu = new Float32Array(52);
        fu.set([v.tanH * v.aspect, v.tanH, 0.25, cfg.farDistM * 1.12], 0);
        fu.set([hdr.width, hdr.height, v.mPerM, v.pre], 4);
        fu.set([...v.sun, v.timeS], 8);
        fu.set([...v.sunE, v.wind], 12);
        fu.set([0, 0, 0, scaleK], 16);
        fu.set([1, 1, 1, 0], 20);
        for (let r = 0; r < 3; r++) fu.set([fAxE[r]!, fAxU[r]!, fAxS[r]!, fRel[r]!], 24 + 4 * r);
        // u.shR.w = nearCut: smooth dither fade-in overlapping near 3D trees when low; 0 when high (zero empty hole under camera!)
        fu.set([0, 0, 0, drawNear ? cfg.nearDist : 0], 36);
        fu.set([0, 0, 0, v.dayGate], 44);
        fu.set([0, 0, 0, this.objShadowReady ? 1 : 0], 48);
        this.device.queue.writeBuffer(g.farUniform, slot * 256, fu);
      }

      const hasDyn = drawBirds || drawParts;
      const useMotion = hasDyn && slot === 0 && !!motion && motion.width === W && motion.height === H;
      const rp = enc.beginRenderPass({
        label,
        colorAttachments: [{ view: target.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
        depthStencilAttachment: {
          view: this.depthTex[slot]!.createView(),
          depthClearValue: 1,
          depthLoadOp: "clear",
          depthStoreOp: useMotion || slot === 0 ? "store" : "discard",
        },
      });
      if (p && p.total > 0 && !(this.skip & 1)) {
        rp.setPipeline(g.pipe);
        rp.setBindGroup(1, this.shBind!.treeG1);
        rp.setVertexBuffer(0, g.vbuf);
        rp.setIndexBuffer(g.ibuf, "uint16");
        for (let s = 0; s < MODELS; s++) {
          rp.setBindGroup(0, this.bind!.groups[slot * MODELS + s]!);
          for (let lod = 0 as 0 | 1; lod < 2; lod = (lod + 1) as 0 | 1) {
            const b = s * 2 + lod;
            const count = p.counts[b]!;
            if (count === 0 || !this.instBufs[b]) continue;
            const rec = this.modelRecord(g, s, lod);
            rp.setVertexBuffer(1, this.instBufs[b]!);
            rp.drawIndexed(rec.indexCount, count, rec.firstIndex, rec.baseVertex, 0);
          }
        }
      }
      if (fp && fp.count > 0 && this.farInstBuf && !(this.skip & 2)) {
        rp.setPipeline(g.farPipe);
        rp.setBindGroup(0, this.bind!.farGroups[slot]!);
        rp.setBindGroup(1, this.shBind!.farG1);
        rp.setVertexBuffer(0, g.farVbuf);
        rp.setVertexBuffer(1, this.farInstBuf);
        rp.setIndexBuffer(g.farIbuf, "uint16");
        rp.drawIndexed(18, fp.count, 0, 0, 0);
      }
      if (hasDyn && !useMotion) {
        if (drawBirds) {
          // Pass 6: 1 032 black silhouette GPU birds (900 in 3 murmuration nuées, 24 thermal raptors, 60 coastal skimmers, 48 V-migrators)
          rp.setPipeline(g.birdPipe);
          rp.setBindGroup(0, this.bind!.birdGroups[slot]!);
          rp.draw(6, 1032, 0, 0);
        }
        if (drawParts) {
          // Pass 5: 900 GPU volumetric atmospheric particles (golden pollen, bioluminescent spores, volcanic embers, desert dust)
          rp.setPipeline(g.partPipe);
          rp.setBindGroup(0, this.bind!.partGroups[slot]!);
          rp.draw(6, 900, 0, 0);
        }
      }
      rp.end();
      if (useMotion && motion) {
        // Separate lightweight pass for moving birds & particles: writes temporal-history rejection (z=2, w=1) into `motion`
        // while keeping the preserved tree depth buffer so flocks/particles still occlude cleanly behind trunks & hills!
        const dp = enc.beginRenderPass({
          label: `${label} (dynamic birds & particles)`,
          colorAttachments: [
            { view: target.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" },
            { view: motion.createView(), loadOp: "load", storeOp: "store" },
          ],
          depthStencilAttachment: {
            view: this.depthTex[slot]!.createView(),
            depthLoadOp: "load",
            depthStoreOp: slot === 0 ? "store" : "discard",
          },
        });
        if (drawBirds) {
          dp.setPipeline(g.birdMotionPipe);
          dp.setBindGroup(0, this.bind!.birdMotionGroup);
          dp.draw(6, 1032, 0, 0);
        }
        if (drawParts) {
          dp.setPipeline(g.partMotionPipe);
          dp.setBindGroup(0, this.bind!.partMotionGroup);
          dp.draw(6, 900, 0, 0);
        }
        dp.end();
      }
    };

    drawTarget(hdr, 0, 1, "edmunds 3d forest");
    if (shown) drawTarget(shown, 1, shown.width / hdr.width, "edmunds 3d forest (shown)");
    this.stats.draws++;
    // (the render's depth, the trees and billboards drawn this frame: E1, written into `sceneDepth` by the renderer)
    return this.depthTex[0] ?? undefined;
  }

  encode(enc: GPUCommandEncoder, hdr: GPUTexture, sceneDepth: GPUBuffer, v: EdmundsForestView, shown?: GPUTexture) {
    this.encodeShadows(enc, hdr, sceneDepth, v, shown);
    this.encodeTrees(enc, hdr, sceneDepth, v, shown);
  }
}

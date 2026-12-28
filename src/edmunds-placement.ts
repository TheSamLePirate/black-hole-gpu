// Edmunds' forest placed (Lot 6): the near 3D flora around the camera and the far impostors out to the horizon — pure, deterministic,
// world-locked: the same trees for the same camera, wherever it runs. Kept apart from its renderer (edmunds-forest.ts) so the CPU worker
// (system/cpu-worker.ts) takes it alone: placed on the frame's thread, each rebuild held an image (28 Dec 2026).
import { BRANDS_CAMP_Q } from "./camp";
import { type PatchFrame, WOLF_SITE_Q, worldCell, worldRow, worldRowOf } from "./edmunds-props";
import type { Vec3 } from "./physics";
import { edmundsMacro, edmundsSample } from "./terrain";
import { EDMUNDS_FLORA_COUNT, EDMUNDS_FLORA_SPECIES } from "./vegetation/edmunds-species";

/** Max instanced 3D flora + boulders per rebuilt near patch around the camera (dense multi-story AAA forests + understory). */
export const EDMUNDS_FOREST_CAP = 12000;
/** Max instanced far + horizon canopy impostors stretching from 0 m (dither-masked inside 3D forest) all the way to 28 km! */
export const EDMUNDS_FAR_FOREST_CAP = 12000;
export const DEFAULT_NEAR_DIST = 720;
export const DEFAULT_LOD_DIST = 180;
export const DEFAULT_FAR_DIST_KM = 18;
const UNDER_HALF_M = 160;
const UNDER_CELL_M = 6.5;
const CELL_M = 11.5;
const FAR_PATCH_HALF_M = 3600;
const FAR_CELL_M = 74;
const HORIZ_CELL_M = 340;
/** (speciesId * 2 + lod: 0 = hero, 1 = mid) */
export const BUCKETS = EDMUNDS_FLORA_COUNT * 2;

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

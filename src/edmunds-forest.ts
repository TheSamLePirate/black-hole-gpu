// Lot 6: Procedural 3D K2 trees & forests on Edmunds (src/shaders/edmunds-forest.wgsl).
// Reuses the engine's 12 real 3D tree models (assets/trees/trees.bin via loadTreeAssets) placed deterministically
// across Edmunds' oases, canyon rivers, coastal coves, semi-arid savannas, and alpine foothills.
// Lazily loaded & allocated ONLY when approaching Edmunds (< 12 km); zero GPU cost elsewhere.
import { BRANDS_CAMP_Q } from "./camp";
import { WOLF_SITE_Q } from "./edmunds-props";
import type { Vec3 } from "./physics";
import { edmundsMacro, edmundsSample } from "./terrain";
import { loadTreeAssets, type LoadedTreeAssets } from "./vegetation/tree-asset-load";
import { TREE_VERTEX_BYTES } from "./vegetation/tree-assets";
import { TREE_ASPECTS, TREE_MODEL_KINDS } from "./vegetation/tree-model";

export const EDMUNDS_FOREST_PREPARE_KM = 20;
export const EDMUNDS_FOREST_DRAW_KM = 12;
/** Max instanced 3D trees per rebuilt near patch around the camera (dense multi-story AAA forests). */
export const EDMUNDS_FOREST_CAP = 6500;
/** Max instanced far + horizon canopy billboards stretching from 430 m all the way to 18 km! */
export const EDMUNDS_FAR_FOREST_CAP = 22000;
const PATCH_HALF_M = 580;
const CELL_M = 11;
const REBUILD_MOVE_M = 140;
const FAR_PATCH_HALF_M = 3600;
const FAR_CELL_M = 32;
const HORIZ_PATCH_HALF_M = 18000;
const HORIZ_CELL_M = 160;
const FAR_REBUILD_MOVE_M = 750;
const MODELS = 12;

export interface EdmundsForestView {
  /** Camera position [m] on Edmunds' body-fixed axes and planet radius [m]. */
  camBodyM: Vec3;
  mR: number;
  /** Transform from body-fixed vector to camera frame. */
  toCam: (v: Vec3) => Vec3;
  /** K2 star direction (camera frame), irradiance (tracer units), wind [m/s]. */
  sun: Vec3;
  sunE: Vec3;
  wind: number;
  timeS: number;
  tanH: number;
  aspect: number;
  pre: number;
  mPerM: number;
}

export interface TreePlacement {
  /** Per-model instance arrays (model 0..11), each instance = 8 floats (inst0, inst1). */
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

/**
 * Pure deterministic procedural placement of K2-adapted 3D trees around `camBodyM` on Edmunds.
 * Unit-testable without WebGPU.
 */
export function placeEdmundsTrees(camBodyM: Vec3, mR: number): TreePlacement {
  const up = unitV(camBodyM);
  const east = Math.hypot(up[0], up[1]) > 1e-4 ? unitV([-up[1], up[0], 0]) : ([1, 0, 0] as Vec3);
  const south = unitV(crossV(east, up));
  const origin: Vec3 = [up[0] * mR, up[1] * mR, up[2] * mR];

  // World-locked anchor indices so tree positions NEVER pop/swim as the camera moves
  const latM = Math.asin(Math.max(-1, Math.min(1, up[2]))) * mR;
  const lonM = Math.atan2(up[1], up[0]) * mR * Math.max(Math.cos(Math.asin(Math.max(-1, Math.min(1, up[2])))), 0.15);
  const baseI = Math.round(lonM / CELL_M);
  const baseJ = Math.round(latM / CELL_M);
  const halfCells = Math.floor(PATCH_HALF_M / CELL_M);

  const buckets: number[][] = Array.from({ length: MODELS }, () => []);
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
    for (let di = -halfCells; di <= halfCells && total < EDMUNDS_FOREST_CAP; di++) {
      const ci = baseI + di;
      const cj = baseJ + dj;
      const r0 = hash2(ci, cj, 1);

      const jx = (hash2(ci, cj, 2) - 0.5) * CELL_M * 0.88;
      const jz = (hash2(ci, cj, 3) - 0.5) * CELL_M * 0.88;
      const lx = (ci - lonM / CELL_M) * CELL_M + jx;
      const lz = -(cj - latM / CELL_M) * CELL_M + jz;
      const d2 = lx * lx + lz * lz;
      if (d2 > PATCH_HALF_M * PATCH_HALF_M) continue;
      // Full wall-to-wall density within 320 m; gracefully thin distant perimeter (> 320 m) to keep CPU & cap focused nearby
      if (d2 > 320 * 320 && hash2(ci, cj, 9) > 0.52) continue;

      const px = origin[0] + east[0] * lx + south[0] * lz;
      const py = origin[1] + east[1] * lx + south[1] * lz;
      const pz = origin[2] + east[2] * lx + south[2] * lz;
      const pl = Math.hypot(px, py, pz) || 1;
      const q: Vec3 = [px / pl, py / pl, pz / pl];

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

      // Biome forest composition & natural full-canopy proportions
      let prob = 0;
      let modelIdx = 0;
      let pal = 0;
      let height = 14;
      let crownRatio = 0.42; // real physical crownRadius / height
      const r1 = hash2(ci, cj, 4);
      const r2 = hash2(ci, cj, 5);
      const r3 = hash2(ci, cj, 6);

      if (alpineZone) {
        // Dense mountain conifer taiga climbing alpine valleys up to the snowline
        prob = (0.48 + 0.44 * groveVal) * Math.max(0, Math.min(1, (3650 - s.h) / 550));
        modelIdx = r1 < 0.65 ? 2 : r1 < 0.88 ? 3 : 8; // Broad/slender conifers + alpine bushes
        pal = 3;
        height = modelIdx === 8 ? 2.6 + r2 * 2.4 : 12 + r2 * 15;
        crownRatio = modelIdx === 8 ? 0.85 : 0.28 + 0.08 * r3;
      } else if (fertility > 0.16) {
        // True dense lush K2 forest canopy (75-95% fill in groves, overlapping crowns + understory!)
        prob = Math.min(0.94, 0.36 + 0.54 * Math.min(fertility * 1.4, 1) * (0.55 + 0.55 * groveVal));
        if (latAbs < 0.45 && s.h < 75 && r1 < 0.58) {
          // Dense equatorial turquoise-lagoon palm & coastal umbrella-pine groves + undergrowth
          modelIdx = r1 < 0.32 ? 6 : r1 < 0.48 ? 4 : r1 < 0.54 ? 7 : 8;
          pal = 2;
          height = modelIdx === 8 ? 2.4 + r2 * 2.8 : 10 + r2 * 11;
          crownRatio = modelIdx === 8 ? 0.9 : 0.4 + 0.1 * r3;
        } else if (s.canyon > 0.22) {
          // Rich canyon gallery woodland: wide amber broadleafs, umbrella pines, columnar cypresses & shrubs
          modelIdx = r1 < 0.44 ? 0 : r1 < 0.72 ? 4 : r1 < 0.86 ? 10 : 8;
          pal = 1;
          height = modelIdx === 8 ? 2.8 + r2 * 2.8 : 12 + r2 * 14;
          crownRatio = modelIdx === 8 ? 0.88 : modelIdx === 10 ? 0.22 : 0.42 + 0.12 * r3;
        } else {
          // Deep K2 olive-emerald oasis forests: multi-story broad oak-like canopies + tall emergents + bushes
          modelIdx = r1 < 0.54 ? 0 : r1 < 0.74 ? 4 : r1 < 0.84 ? 1 : 8;
          pal = 0;
          height = modelIdx === 8 ? 2.6 + r2 * 3.0 : 12 + r2 * 15;
          crownRatio = modelIdx === 8 ? 0.9 : 0.42 + 0.14 * r3;
        }
      } else if (woodlandZone) {
        // Clustered highland acacia & umbrella-pine savanna woods
        prob = 0.22 + 0.42 * (groveVal - 0.38) * 1.6;
        modelIdx = r1 < 0.58 ? 4 : r1 < 0.82 ? 0 : 8;
        pal = 4;
        height = modelIdx === 8 ? 2.4 + r2 * 2.4 : 9 + r2 * 10;
        crownRatio = modelIdx === 8 ? 0.92 : 0.44 + 0.12 * r3;
      } else {
        continue;
      }

      if (r0 > prob) continue;

      // Exact local Y including spherical curvature sag -(lx²+lz²)/(2*mR) and 0.85 m slope root embed
      const ly = s.h - d2 / (2 * mR) - 0.85;
      const kind = TREE_MODEL_KINDS[Math.floor(modelIdx / 2)]!;
      const asp = TREE_ASPECTS[kind]![modelIdx % 2]!;
      // Canonical tree model has horizontal radius = `asp`; pass `sx = physicalCrownRadius / asp` capped at 1.85*H
      const sx = Math.min((height * crownRatio * (0.85 + 0.3 * r3)) / Math.max(asp, 0.05), height * 1.85);
      const yaw = hash2(ci, cj, 7) * Math.PI * 2;
      const seed = hash2(ci, cj, 8);

      buckets[modelIdx]!.push(lx, ly, lz, height, sx, yaw, pal, seed);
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
export function placeEdmundsFarTrees(camBodyM: Vec3, mR: number): FarTreePlacement {
  const up = unitV(camBodyM);
  const east = Math.hypot(up[0], up[1]) > 1e-4 ? unitV([-up[1], up[0], 0]) : ([1, 0, 0] as Vec3);
  const south = unitV(crossV(east, up));
  const origin: Vec3 = [up[0] * mR, up[1] * mR, up[2] * mR];

  const latRad = Math.asin(Math.max(-1, Math.min(1, up[2])));
  const latM = latRad * mR;
  const lonM = Math.atan2(up[1], up[0]) * mR * Math.max(Math.cos(latRad), 0.15);
  const baseI = Math.round(lonM / FAR_CELL_M);
  const baseJ = Math.round(latM / FAR_CELL_M);
  const halfCells = Math.floor(FAR_PATCH_HALF_M / FAR_CELL_M);

  const mCam = edmundsMacro(up);
  if (mCam.polar > 0.65) {
    return { instances: new Float32Array(0), count: 0, origin, east, up, south };
  }

  const out: number[] = [];
  let total = 0;
  const minD2 = 430 * 430;
  const maxD2 = FAR_PATCH_HALF_M * FAR_PATCH_HALF_M;

  for (let dj = -halfCells; dj <= halfCells && total < EDMUNDS_FAR_FOREST_CAP; dj++) {
    for (let di = -halfCells; di <= halfCells && total < EDMUNDS_FAR_FOREST_CAP; di++) {
      const ci = baseI + di;
      const cj = baseJ + dj;
      const jx = (hash2(ci, cj, 42) - 0.5) * FAR_CELL_M * 0.85;
      const jz = (hash2(ci, cj, 43) - 0.5) * FAR_CELL_M * 0.85;
      const lx = (ci - lonM / FAR_CELL_M) * FAR_CELL_M + jx;
      const lz = -(cj - latM / FAR_CELL_M) * FAR_CELL_M + jz;
      const d2 = lx * lx + lz * lz;
      if (d2 < minD2 || d2 > maxD2) continue;

      const r0 = hash2(ci, cj, 41);
      if (r0 > 0.82) continue;

      const px = origin[0] + east[0] * lx + south[0] * lz;
      const py = origin[1] + east[1] * lx + south[1] * lz;
      const pz = origin[2] + east[2] * lx + south[2] * lz;
      const pl = Math.hypot(px, py, pz) || 1;
      const q: Vec3 = [px / pl, py / pl, pz / pl];

      if (Math.hypot(q[0] - BRANDS_CAMP_Q[0], q[1] - BRANDS_CAMP_Q[1], q[2] - BRANDS_CAMP_Q[2]) < 2.3e-5) continue;
      if (Math.hypot(q[0] - WOLF_SITE_Q[0], q[1] - WOLF_SITE_Q[1], q[2] - WOLF_SITE_Q[2]) < 9.2e-6) continue;

      const s = edmundsSample(q, mR, 2);
      if (s.depth > 0 || s.h < 2.2) continue;
      const m = s.macro;
      if (m.polar > 0.38 || m.volc > 0.36 || m.erg > 0.45) continue;

      const latAbs = Math.abs(q[2]);
      const canyonFert = s.canyon * Math.max(0, Math.min(1, (290 - s.h) / 240));
      const coastLush = s.h < 130 && latAbs < 0.58 && m.humid > 0.28 ? (1 - s.h / 130) * 0.72 : 0;
      const fertility = Math.max(m.oasis, canyonFert * 0.95, coastLush);
      const alpineZone = m.tect > 0.12 && s.h > 1150 && s.h < 3650;
      const woodlandZone = fertility <= 0.16 && m.humid > 0.32 && s.h < 1350;

      let prob = 0;
      let pal = 0;
      let height = 18;
      let crownR = 13;
      const r1 = hash2(ci, cj, 44);
      const r2 = hash2(ci, cj, 45);
      if (alpineZone) {
        prob = 0.72 * Math.max(0, Math.min(1, (3650 - s.h) / 550));
        pal = 3;
        height = 16 + r1 * 14;
        crownR = 10 + r2 * 6;
      } else if (fertility > 0.16) {
        prob = Math.min(0.82, 0.38 + 0.48 * Math.min(fertility * 1.4, 1));
        if (latAbs < 0.45 && s.h < 75) pal = 2;
        else if (s.canyon > 0.22) pal = 1;
        else pal = 0;
        height = 15 + r1 * 14;
        crownR = 12 + r2 * 8;
      } else if (woodlandZone) {
        prob = 0.26;
        pal = 4;
        height = 12 + r1 * 10;
        crownR = 10 + r2 * 6;
      } else {
        continue;
      }
      if (r0 > prob) continue;

      const ly = s.h - d2 / (2 * mR) - 1.2;
      const yaw = hash2(ci, cj, 46) * Math.PI * 2;
      const seed = hash2(ci, cj, 47);
      out.push(lx, ly, lz, height, crownR, yaw, pal, seed);
      total++;
    }
  }

  // Ring 3 (Horizon billboards: 3.2 km -> 18 km): multi-tree grove clumps covering entire distant valleys & mountainsides!
  const hBaseI = Math.round(lonM / HORIZ_CELL_M);
  const hBaseJ = Math.round(latM / HORIZ_CELL_M);
  const hHalf = Math.floor(HORIZ_PATCH_HALF_M / HORIZ_CELL_M);
  const hMinD2 = 3200 * 3200;
  const hMaxD2 = HORIZ_PATCH_HALF_M * HORIZ_PATCH_HALF_M;
  for (let dj = -hHalf; dj <= hHalf && total < EDMUNDS_FAR_FOREST_CAP; dj++) {
    for (let di = -hHalf; di <= hHalf && total < EDMUNDS_FAR_FOREST_CAP; di++) {
      const ci = hBaseI + di;
      const cj = hBaseJ + dj;
      const jx = (hash2(ci, cj, 62) - 0.5) * HORIZ_CELL_M * 0.85;
      const jz = (hash2(ci, cj, 63) - 0.5) * HORIZ_CELL_M * 0.85;
      const lx = (ci - lonM / HORIZ_CELL_M) * HORIZ_CELL_M + jx;
      const lz = -(cj - latM / HORIZ_CELL_M) * HORIZ_CELL_M + jz;
      const d2 = lx * lx + lz * lz;
      if (d2 < hMinD2 || d2 > hMaxD2) continue;

      const r0 = hash2(ci, cj, 61);
      if (r0 > 0.72) continue;

      const px = origin[0] + east[0] * lx + south[0] * lz;
      const py = origin[1] + east[1] * lx + south[1] * lz;
      const pz = origin[2] + east[2] * lx + south[2] * lz;
      const pl = Math.hypot(px, py, pz) || 1;
      const q: Vec3 = [px / pl, py / pl, pz / pl];

      const s = edmundsSample(q, mR, 1);
      if (s.depth > 0 || s.h < 2.2) continue;
      const m = s.macro;
      if (m.polar > 0.38 || m.volc > 0.36 || m.erg > 0.45) continue;

      const latAbs = Math.abs(q[2]);
      const canyonFert = s.canyon * Math.max(0, Math.min(1, (290 - s.h) / 240));
      const coastLush = s.h < 130 && latAbs < 0.58 && m.humid > 0.28 ? (1 - s.h / 130) * 0.72 : 0;
      const fertility = Math.max(m.oasis, canyonFert * 0.95, coastLush);
      const alpineZone = m.tect > 0.12 && s.h > 1150 && s.h < 3650;
      const woodlandZone = fertility <= 0.16 && m.humid > 0.32 && s.h < 1350;

      let prob = 0;
      let pal = 0;
      const r1 = hash2(ci, cj, 64);
      const r2 = hash2(ci, cj, 65);
      if (alpineZone) {
        prob = 0.68 * Math.max(0, Math.min(1, (3650 - s.h) / 550));
        pal = 3;
      } else if (fertility > 0.16) {
        prob = Math.min(0.72, 0.36 + 0.44 * Math.min(fertility * 1.4, 1));
        pal = latAbs < 0.45 && s.h < 75 ? 2 : s.canyon > 0.22 ? 1 : 0;
      } else if (woodlandZone) {
        prob = 0.24;
        pal = 4;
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
      out.push(lx, ly, lz, height, crownR, yaw, pal, seed);
      total++;
    }
  }
  return { instances: new Float32Array(out), count: total, origin, east, up, south };
}

/** 3-card crossed canopy mesh (12 vertices, 18 indices) for far-distance forest impostors. */
function makeFarCardMesh(): { verts: Float32Array<ArrayBuffer>; idx: Uint16Array<ArrayBuffer> } {
  const verts = new Float32Array([
    // Card 1: vertical X-Y plane
    -1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1, -1, 1, 0, 0, 1,
    // Card 2: vertical Z-Y plane (90° crossed)
    0, 0, -1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 0, 1, -1, 0, 1,
    // Card 3: horizontal crown top cap (for aerial/high-angle forest views!)
    -1, 0.68, -1, 0, 0.2, 1, 0.68, -1, 1, 0.2, 1, 0.68, 1, 1, 1, -1, 0.68, 1, 0, 1,
  ]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
  return { verts, idx };
}

interface Gpu {
  uniform: GPUBuffer;
  farUniform: GPUBuffer;
  pipe: GPURenderPipeline;
  farPipe: GPURenderPipeline;
  shadowPipe: GPURenderPipeline;
  vbuf: GPUBuffer;
  ibuf: GPUBuffer;
  farVbuf: GPUBuffer;
  farIbuf: GPUBuffer;
  shVbuf: GPUBuffer;
  shIbuf: GPUBuffer;
  assets: LoadedTreeAssets;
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
  private bind: { groups: GPUBindGroup[]; farGroups: GPUBindGroup[]; shGroups: GPUBindGroup[]; sceneDepth: GPUBuffer } | null = null;
  private instBufs: (GPUBuffer | null)[] = Array.from({ length: MODELS }, () => null);
  private instCaps: number[] = Array.from({ length: MODELS }, () => 0);
  private farInstBuf: GPUBuffer | null = null;
  private farInstCap = 0;
  private patch: TreePlacement | null = null;
  private patchCam: Vec3 | null = null;
  private farPatch: FarTreePlacement | null = null;
  private farPatchCam: Vec3 | null = null;
  stats = { prepared: 0, draws: 0, trees: 0, farTrees: 0 };

  constructor(
    private device: GPUDevice,
    private wgsl: string,
  ) {}

  prepare(): Promise<void> {
    if (this.ready) return Promise.resolve();
    return (this.preparing ??= (async () => {
      try {
        const d = this.device;
        const assets = await loadTreeAssets();
        if (!this.gpu) {
          const module = d.createShaderModule({ code: this.wgsl, label: "edmunds 3d forest" });
          const [pipe, farPipe, shadowPipe] = await Promise.all([
            d.createRenderPipelineAsync({
              label: "edmunds 3d forest",
              layout: "auto",
              vertex: {
                module,
                entryPoint: "vs",
                buffers: [
                  {
                    arrayStride: TREE_VERTEX_BYTES,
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
                ],
              },
              fragment: {
                module,
                entryPoint: "fs",
                targets: [
                  {
                    format: "rgba16float",
                    blend: {
                      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                      alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
                    },
                  },
                ],
              },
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
              fragment: {
                module,
                entryPoint: "fsFar",
                targets: [
                  {
                    format: "rgba16float",
                    blend: {
                      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                      alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
                    },
                  },
                ],
              },
              primitive: { topology: "triangle-list", cullMode: "none" },
              depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
            }),
            d.createRenderPipelineAsync({
              label: "edmunds forest ground shadows",
              layout: "auto",
              vertex: {
                module,
                entryPoint: "vsShadow",
                buffers: [
                  {
                    arrayStride: 8,
                    attributes: [{ shaderLocation: 0, offset: 0, format: "float32x2" }],
                  },
                  {
                    arrayStride: 32,
                    stepMode: "instance",
                    attributes: [
                      { shaderLocation: 1, offset: 0, format: "float32x4" },
                      { shaderLocation: 2, offset: 16, format: "float32x4" },
                    ],
                  },
                ],
              },
              fragment: {
                module,
                entryPoint: "fsShadow",
                targets: [
                  {
                    format: "rgba16float",
                    blend: {
                      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                      alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
                    },
                  },
                ],
              },
              primitive: { topology: "triangle-list", cullMode: "none" },
              depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "always" },
            }),
          ]);
          const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
          if (errors.length)
            throw new Error(`edmunds-forest.wgsl: ${errors.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; ")}`);
          const vbuf = d.createBuffer({ size: assets.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(vbuf, 0, assets.vertices);
          const ibuf = d.createBuffer({ size: assets.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(ibuf, 0, assets.indices);
          const fc = makeFarCardMesh();
          const farVbuf = d.createBuffer({ size: fc.verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(farVbuf, 0, fc.verts);
          const farIbuf = d.createBuffer({ size: fc.idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(farIbuf, 0, fc.idx);
          const shVerts = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]);
          const shIdx = new Uint16Array([0, 1, 2, 0, 2, 3]);
          const shVbuf = d.createBuffer({ size: shVerts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(shVbuf, 0, shVerts);
          const shIbuf = d.createBuffer({ size: shIdx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
          d.queue.writeBuffer(shIbuf, 0, shIdx);
          // 2 × 12 model uniform slots (slot 0 = hdr, slot 1 = shown TAAU; aligned to 256 B)
          const uniform = d.createBuffer({ size: 2 * MODELS * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const farUniform = d.createBuffer({ size: 2 * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          this.gpu = { uniform, farUniform, pipe, farPipe, shadowPipe, vbuf, ibuf, farVbuf, farIbuf, shVbuf, shIbuf, assets };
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

  private ensurePatch(camBodyM: Vec3, mR: number) {
    if (
      this.patch &&
      this.patchCam &&
      Math.hypot(camBodyM[0] - this.patchCam[0], camBodyM[1] - this.patchCam[1], camBodyM[2] - this.patchCam[2]) < REBUILD_MOVE_M
    ) {
      return;
    }
    const p = placeEdmundsTrees(camBodyM, mR);
    this.patch = p;
    this.patchCam = [...camBodyM];
    this.stats.trees = p.total;
    const d = this.device;
    for (let m = 0; m < MODELS; m++) {
      const data = p.byModel[m]!;
      if (data.byteLength === 0) continue;
      if (data.byteLength > this.instCaps[m]!) {
        this.instBufs[m]?.destroy();
        const cap = Math.max(data.byteLength, 4096);
        this.instBufs[m] = d.createBuffer({ size: cap, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        this.instCaps[m] = cap;
      }
      d.queue.writeBuffer(this.instBufs[m]!, 0, data);
    }
  }

  private ensureFarPatch(camBodyM: Vec3, mR: number) {
    if (
      this.farPatch &&
      this.farPatchCam &&
      Math.hypot(camBodyM[0] - this.farPatchCam[0], camBodyM[1] - this.farPatchCam[1], camBodyM[2] - this.farPatchCam[2]) <
        FAR_REBUILD_MOVE_M
    ) {
      return;
    }
    const fp = placeEdmundsFarTrees(camBodyM, mR);
    this.farPatch = fp;
    this.farPatchCam = [...camBodyM];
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

  encode(enc: GPUCommandEncoder, hdr: GPUTexture, sceneDepth: GPUBuffer, v: EdmundsForestView, shown?: GPUTexture) {
    const g = this.gpu;
    if (!this.ready || !g) return;
    this.ensurePatch(v.camBodyM, v.mR);
    this.ensureFarPatch(v.camBodyM, v.mR);
    const p = this.patch;
    const fp = this.farPatch;
    if ((!p || p.total === 0) && (!fp || fp.count === 0)) return;

    const drawTarget = (target: GPUTexture, slot: 0 | 1, scaleK: number, label: string) => {
      const W = target.width,
        H = target.height;
      if (!this.depthTex[slot] || this.depthSize[slot][0] !== W || this.depthSize[slot][1] !== H) {
        const old = this.depthTex[slot];
        this.depthTex[slot] = this.device.createTexture({
          label: slot === 0 ? "edmunds forest depth" : "edmunds forest depth (shown)",
          size: [W, H],
          format: "depth24plus",
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
        this.depthSize[slot] = [W, H];
        if (old) void this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
      }
      if (p && p.total > 0) {
        const relB: Vec3 = [p.origin[0] - v.camBodyM[0], p.origin[1] - v.camBodyM[1], p.origin[2] - v.camBodyM[2]];
        const rel = v.toCam(relB);
        const axE = unitV(v.toCam(p.east));
        const axU = unitV(v.toCam(p.up));
        const axS = unitV(v.toCam(p.south));

        // Upload 12 model uniform blocks into this slot's range (slot 0 = hdr, slot 1 = shown)
        const buf = new ArrayBuffer(MODELS * 256);
        for (let m = 0; m < MODELS; m++) {
          const u = new Float32Array(buf, m * 256, 36);
          const kind = TREE_MODEL_KINDS[Math.floor(m / 2)]!;
          u.set([v.tanH * v.aspect, v.tanH, 0.25, PATCH_HALF_M * 1.15], 0);
          u.set([hdr.width, hdr.height, v.mPerM, v.pre], 4);
          u.set([...v.sun, v.timeS], 8);
          u.set([...v.sunE, v.wind], 12);
          u.set([...g.assets.lo, scaleK], 16);
          u.set([...g.assets.ext, kind], 20);
          for (let r = 0; r < 3; r++) u.set([axE[r]!, axU[r]!, axS[r]!, rel[r]!], 24 + 4 * r);
        }
        this.device.queue.writeBuffer(g.uniform, slot * MODELS * 256, buf);
      }
      if (fp && fp.count > 0) {
        const fRelB: Vec3 = [fp.origin[0] - v.camBodyM[0], fp.origin[1] - v.camBodyM[1], fp.origin[2] - v.camBodyM[2]];
        const fRel = v.toCam(fRelB);
        const fAxE = unitV(v.toCam(fp.east));
        const fAxU = unitV(v.toCam(fp.up));
        const fAxS = unitV(v.toCam(fp.south));
        const fu = new Float32Array(36);
        fu.set([v.tanH * v.aspect, v.tanH, 0.25, HORIZ_PATCH_HALF_M * 1.25], 0);
        fu.set([hdr.width, hdr.height, v.mPerM, v.pre], 4);
        fu.set([...v.sun, v.timeS], 8);
        fu.set([...v.sunE, v.wind], 12);
        fu.set([0, 0, 0, scaleK], 16);
        fu.set([1, 1, 1, 0], 20);
        for (let r = 0; r < 3; r++) fu.set([fAxE[r]!, fAxU[r]!, fAxS[r]!, fRel[r]!], 24 + 4 * r);
        this.device.queue.writeBuffer(g.farUniform, slot * 256, fu);
      }

      if (!this.bind || this.bind.sceneDepth !== sceneDepth) {
        const layout = g.pipe.getBindGroupLayout(0);
        const farLayout = g.farPipe.getBindGroupLayout(0);
        const shLayout = g.shadowPipe.getBindGroupLayout(0);
        this.bind = {
          sceneDepth,
          groups: Array.from({ length: 2 * MODELS }, (_, idx) =>
            this.device.createBindGroup({
              layout,
              entries: [
                { binding: 0, resource: { buffer: g.uniform, offset: idx * 256, size: 144 } },
                { binding: 1, resource: { buffer: sceneDepth } },
              ],
            }),
          ),
          farGroups: [0, 1].map((sIdx) =>
            this.device.createBindGroup({
              layout: farLayout,
              entries: [
                { binding: 0, resource: { buffer: g.farUniform, offset: sIdx * 256, size: 144 } },
                { binding: 1, resource: { buffer: sceneDepth } },
              ],
            }),
          ),
          shGroups: [0, 1].map((sIdx) =>
            this.device.createBindGroup({
              layout: shLayout,
              entries: [
                { binding: 0, resource: { buffer: g.uniform, offset: sIdx * MODELS * 256, size: 144 } },
                { binding: 1, resource: { buffer: sceneDepth } },
              ],
            }),
          ),
        };
      }
      const rp = enc.beginRenderPass({
        label,
        colorAttachments: [{ view: target.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
        depthStencilAttachment: {
          view: this.depthTex[slot]!.createView(),
          depthClearValue: 1,
          depthLoadOp: "clear",
          depthStoreOp: "discard",
        },
      });
      if (p && p.total > 0) {
        // 1) Projected dappled canopy ground shadows stretched away from K2 star
        rp.setPipeline(g.shadowPipe);
        rp.setBindGroup(0, this.bind.shGroups[slot]!);
        rp.setVertexBuffer(0, g.shVbuf);
        rp.setIndexBuffer(g.shIbuf, "uint16");
        for (let m = 0; m < MODELS; m++) {
          const count = p.counts[m]!;
          if (count === 0 || !this.instBufs[m]) continue;
          rp.setVertexBuffer(1, this.instBufs[m]!);
          rp.drawIndexed(6, count, 0, 0, 0);
        }
        // 2) Full 3D instanced K2 trees (0 -> 580 m)
        rp.setPipeline(g.pipe);
        rp.setVertexBuffer(0, g.vbuf);
        rp.setIndexBuffer(g.ibuf, "uint16");
        for (let m = 0; m < MODELS; m++) {
          const count = p.counts[m]!;
          if (count === 0 || !this.instBufs[m]) continue;
          const rec =
            g.assets.models.find(
              (x) => x.kind === TREE_MODEL_KINDS[Math.floor(m / 2)] && x.lod === 1 && (m % 2 === 0 ? x.aspect >= 0.15 : x.aspect < 0.15),
            ) ??
            g.assets.models.find(
              (x) => x.kind === TREE_MODEL_KINDS[Math.floor(m / 2)] && x.lod === 0 && (m % 2 === 0 ? x.aspect >= 0.15 : x.aspect < 0.15),
            ) ??
            g.assets.models[m * 2] ??
            g.assets.models[0]!;
          rp.setBindGroup(0, this.bind.groups[slot * MODELS + m]!);
          rp.setVertexBuffer(1, this.instBufs[m]!);
          rp.drawIndexed(rec.indexCount, count, rec.firstIndex, rec.baseVertex, 0);
        }
      }
      if (fp && fp.count > 0 && this.farInstBuf) {
        rp.setPipeline(g.farPipe);
        rp.setBindGroup(0, this.bind.farGroups[slot]!);
        rp.setVertexBuffer(0, g.farVbuf);
        rp.setVertexBuffer(1, this.farInstBuf);
        rp.setIndexBuffer(g.farIbuf, "uint16");
        rp.drawIndexed(18, fp.count, 0, 0, 0);
      }
      rp.end();
    };

    drawTarget(hdr, 0, 1, "edmunds 3d forest");
    if (shown) drawTarget(shown, 1, shown.width / hdr.width, "edmunds 3d forest (shown)");
    this.stats.draws++;
  }
}

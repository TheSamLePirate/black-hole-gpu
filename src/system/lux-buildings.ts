// PLAN-LUXEMBOURG-AAA LU-5 — packing ACT Luxembourg BD-L-Bati3D 2023 buildings into z 15 KBC1 far cells
// and J8-8 KBM1 near mesh cells (shared planBuilding / lidarRoof / buildingLeaves / partMeshes pipeline).
import {
  CELL_Z,
  type CellRecord,
  CellSource,
  cellBounds,
  cellOrigin,
  encodeCell,
  fromCell,
  RecordFlag,
  toCell,
  type UsageName,
} from "./building-cells";
import { buildingLeaves, lidarRoof, partMeshes } from "./building-mesh-prep";

import { encodeMeshCell, type MeshBuilding, MeshCellFlag, MeshFlag, SKIRT_M } from "./mesh-cells";
import { inLuxembourg } from "./national-borders";
import { partyEdges, planBuilding, type Pt, type RoofInput, RoofMaterial, type RoofShape, regionOf, WallMaterial } from "./roofs";
import { seed } from "./scenery-data";

export interface LuxBuildingInput {
  id: string;
  /** outer footprint ring as [lon, lat] degrees (WGS84) */
  ring: readonly [number, number][];
  /** bare ground altitude over MSL [m] (nivellement luxembourgeois, ACT `zmin`); optional */
  groundMsl?: number;
  /** footprint area [m²] (ACT `area`); optional, computed from ring if omitted */
  area?: number;
  /** eave height over ground [m] */
  eave: number;
  /** roof ridge height over eave [m] (0 = flat) */
  roof?: number;
  roofShape?: RoofShape;
  usage?: UsageName;
  storeys?: number;
  /** true when height & roof were measured from LiDAR 2024 MNS over the footprint */
  measured?: boolean;
  /** (LU-V V5) its roof's colour as the orthophoto shows it, "#rrggbb" sRGB — a tower's copper, a spire's slate */
  roofColour?: string;
}

/** "#rrggbb" → 0xrrggbb, 0 none (the record's roofColour; cell-prep-overture.ts colourCode's, without its tile readers) */
const colourCode = (v: string | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? Number.parseInt(v.slice(1), 16) : 0);

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function insideInset(x: number, y: number, ring: readonly [number, number][], inset: number): boolean {
  let c = false,
    near = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) c = !c;
    if (inset > 0) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      near = Math.min(near, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    }
  }
  return c && near >= inset;
}

/** a surveyed structure's contact box in a cell's frame (east, north [m]) — its plan and its bottom over the sea [m] */
export interface StructureBox {
  ring: readonly [number, number][];
  bottom: number;
}

/**
 * (PLAN-LUXEMBOURG-AAA LU-V V6, 3 Dec 2026) The LiDAR surface model sees the first thing the pulse meets: over a building
 * standing under a viaduct, the deck — the Pfaffenthal's 20 × 9 m building under the Pont Rouge measured 66.9 m tall, a
 * concrete tower up to the deck. This wraps a cell's MNS sampler so that a sample inside a surveyed structure's box (the
 * ACT's LOD3 bridges, `assets/lux/bridges`, notable-mesh.ts) and at or above its bottom (less `margin`) reads as no data:
 * the building is then measured on what is left of its footprint, or falls back to the unmeasured default.
 */
export function maskStructures(
  sample: (east: number, north: number) => number,
  boxes: readonly StructureBox[],
  margin = 1,
): (east: number, north: number) => number {
  if (!boxes.length) return sample;
  const bounds = boxes.map((b) => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of b.ring) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return [x0, y0, x1, y1] as const;
  });
  return (east, north) => {
    const h = sample(east, north);
    if (!Number.isFinite(h)) return h;
    for (let i = 0; i < boxes.length; i++) {
      const [x0, y0, x1, y1] = bounds[i]!;
      if (east < x0 || east > x1 || north < y0 || north > y1) continue;
      const b = boxes[i]!;
      if (h >= b.bottom - margin && insideInset(east, north, b.ring, 0)) return Number.NaN;
    }
    return h;
  };
}

/**
 * Derive true eave height, roof ridge height, and roof shape purely from ACT 2024 LiDAR MNS measurements
 * across the building footprint (never from footprint area; never invents usage from area — blocker #3).
 * Uses median 1 m local MNS gradient `slope50` (eroded from walls to reject edge/tree bleed) plus shared `lidarRoof`:
 *   - flat roof: `slope50 < 0.25` (horizontal roof planes — Cargolux hangar ~0.06, Kirchberg stepped tower ~0.11)
 *   - pitched roof: `slope50 >= 0.25` (Cathédrale ~1.81, Palais grand-ducal ~1.09, ordinary house ~0.44+)
 */
export function measureLuxBuildingFromMns(
  localRing: readonly [number, number][],
  groundMsl: number,
  sampleMnsLocal: (east: number, north: number) => number,
  knownUsage?: UsageName,
): { eave: number; roof: number; roofShape: RoofShape; usage: UsageName; measured: boolean } {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of localRing) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const span = Math.max(x1 - x0, y1 - y0, 1);
  const inset = span > 6 ? 1.5 : 0.4;
  const step = Math.max(1.0, span / 12);
  const hs: number[] = [];
  const slopes: number[] = [];
  for (let y = y0 + step * 0.5; y < y1; y += step) {
    for (let x = x0 + step * 0.5; x < x1; x += step) {
      if (!insideInset(x, y, localRing, inset)) continue;
      const mns = sampleMnsLocal(x, y);
      if (Number.isFinite(mns)) {
        const dh = mns - groundMsl;
        if (dh >= 1.5 && dh <= 180) {
          hs.push(dh);
          const mx = sampleMnsLocal(x + 1, y);
          const my = sampleMnsLocal(x, y + 1);
          if (Number.isFinite(mx) && Number.isFinite(my)) {
            const g = Math.hypot(mx - mns, my - mns);
            // Ignore sheer vertical wall/courtyard drops (> 4.0 m/m) when estimating roof slope
            if (g < 4.0) slopes.push(g);
          }
        }
      }
    }
  }
  // Fallback for very narrow/tiny footprints where 1.5 m inset excludes everything
  if (hs.length === 0) {
    for (let y = y0 + step * 0.5; y < y1; y += step) {
      for (let x = x0 + step * 0.5; x < x1; x += step) {
        if (!insideInset(x, y, localRing, 0)) continue;
        const mns = sampleMnsLocal(x, y);
        if (Number.isFinite(mns) && mns - groundMsl >= 1.5 && mns - groundMsl <= 180) hs.push(mns - groundMsl);
      }
    }
  }
  const usage: UsageName = knownUsage ?? "Résidentiel";
  if (hs.length === 0) {
    return { eave: 6.5, roof: 2.2, roofShape: "gabled", usage, measured: false };
  }
  hs.sort((a, b) => a - b);
  slopes.sort((a, b) => a - b);
  const p25 = hs[Math.floor(0.25 * (hs.length - 1))]!;
  const p50 = hs[Math.floor(0.5 * (hs.length - 1))]!;
  const p85 = hs[Math.floor(0.85 * (hs.length - 1))]!;
  const spread = p85 - p25;
  const slope50 = slopes.length >= 4 ? slopes[Math.floor(0.5 * (slopes.length - 1))]! : Number.NaN;

  // Flat roof decided purely by measured MNS flatness (horizontal roof planes), NEVER by footprint area
  const isFlat = Number.isFinite(slope50) ? slope50 < 0.25 : spread <= 0.8;
  if (isFlat) {
    const eave = Math.min(160, Math.max(2.5, p85));
    return { eave, roof: 0, roofShape: "flat", usage, measured: true };
  }

  // Pitched roof: use shared `lidarRoof` (building-mesh-prep.ts) for ridge height over eave
  const eave = Math.min(120, Math.max(2.5, p25));
  const rings: Pt[][] = [localRing.map(([x, y]) => [x, y] as Pt)];
  const shared = lidarRoof(rings, eave, (x, y) => {
    const mns = sampleMnsLocal(x, y);
    return Number.isFinite(mns) ? mns - groundMsl : Number.NaN;
  });
  // `lidarRoof` returns null above 12 m ridge (e.g. cathedrals) or < 6 samples; fall back to measured p85 - eave
  const roof = shared !== null && shared > 0.8 ? shared : Math.max(1.0, Math.min(18, Math.max(spread, p85 - p50 + 0.8)));
  const obb = fitObb(localRing);
  const roofShape: RoofShape = obb.halfLength / obb.halfWidth > 1.35 ? "gabled" : "hipped";
  return { eave, roof, roofShape, usage, measured: true };
}

/** a tower standing out of a footprint's block: its plan (local [east, north], an oriented rectangle), its height over the
 *  ground to its eave and its roof over that [m] */
export interface LuxTowerPart {
  ring: [number, number][];
  eave: number;
  roof: number;
  roofShape: RoofShape;
}

/**
 * (PLAN-LUXEMBOURG-AAA LU-V V5, 3 Dec 2026) The towers and spires a footprint's single block misses. A building is one block
 * at its footprint's 85th percentile of the LiDAR surface: the Spuerkeess's tower, the cathedral's spires — a few per cent of
 * their footprints — fall under it (the BCEE's 83 × 70 m block tops at 21.6 m, its tower ~70 m). This reads the MNS over the
 * footprint on a 1 m grid (1 m in from its walls: no tree overhanging an eave), keeps what stands `rise` metres over the block
 * drawn (`blockTop` over the ground), groups it four-connected, and makes each group of `minArea` m² or more a tower: a
 * rectangle on the block's own axes about its samples; peaked (its top `peak` m or more over its lower quarter): a hipped
 * roof on its lower quarter — a spire, a dome —; else flat at its 90th percentile. A group is a tree's crown when
 * `treeTop(east, north)` names a tree whose top is within 4 m of the group's in its plan (the national pack's LiDAR trees,
 * lux-trees.ts luxTreeTops) — a courtyard's tree is not a tower. At most `max` towers, the largest first.
 */
export function luxTowersFromMns(
  localRing: readonly [number, number][],
  groundMsl: number,
  sampleMnsLocal: (east: number, north: number) => number,
  blockTop: number,
  treeTop?: (east: number, north: number) => number,
  { rise = 6, minArea = 9, peak = 4, max = 6 } = {},
): LuxTowerPart[] {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of localRing) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const step = Math.max(1, Math.sqrt(((x1 - x0) * (y1 - y0)) / 250_000));
  const nx = Math.max(1, Math.ceil((x1 - x0) / step)),
    ny = Math.max(1, Math.ceil((y1 - y0) / step));
  if (Math.min(x1 - x0, y1 - y0) < 2 + 2 * step) return [];
  const hs = new Float32Array(nx * ny).fill(Number.NaN);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * step,
        y = y0 + (j + 0.5) * step;
      if (!insideInset(x, y, localRing, 1)) continue;
      const mns = sampleMnsLocal(x, y);
      const h = mns - groundMsl;
      if (Number.isFinite(h) && h >= blockTop + rise && h <= 180) hs[j * nx + i] = h;
    }
  const obb = fitObb(localRing);
  const ca = Math.cos(obb.heading),
    sa = Math.sin(obb.heading);
  const seen = new Uint8Array(nx * ny);
  const parts: (LuxTowerPart & { area: number })[] = [];
  for (let s = 0; s < hs.length; s++) {
    if (seen[s] || !Number.isFinite(hs[s]!)) continue;
    const group: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      group.push(c);
      const ci = c % nx,
        cj = (c - ci) / nx;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const i = ci + di,
          j = cj + dj;
        if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
        const n = j * nx + i;
        if (!seen[n] && Number.isFinite(hs[n]!)) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    const area = group.length * step * step;
    if (area < minArea) continue;
    const vals = group.map((c) => hs[c]!).sort((a, b) => a - b);
    const q = (f: number) => vals[Math.min(vals.length - 1, Math.floor(f * (vals.length - 1)))]!;
    const top = q(0.98),
      base = q(0.25);
    // (its plan on the block's axes, half a step past its samples)
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity,
      tree = false;
    for (const c of group) {
      const ci = c % nx,
        cj = (c - ci) / nx;
      const x = x0 + (ci + 0.5) * step,
        y = y0 + (cj + 0.5) * step;
      const u = x * ca + y * sa,
        v = -x * sa + y * ca;
      u0 = Math.min(u0, u - step / 2);
      u1 = Math.max(u1, u + step / 2);
      v0 = Math.min(v0, v - step / 2);
      v1 = Math.max(v1, v + step / 2);
      if (!tree && treeTop) {
        const t = treeTop(x, y);
        if (Number.isFinite(t) && Math.abs(t - top) < 4) tree = true;
      }
    }
    if (tree) continue;
    // (a strip along a wall — under 5 m wide, over 2.5 times as long — or a group filling under half its box: the rock or the
    // terrace a block stands against at the back of its footprint (the Grund, 3 Dec 2026: a 40 × 3.6 m « tower » 27 m high), the
    // MNS seeing the ground above the block's lowest ground; a tower or a spire is compact)
    const L = Math.max(u1 - u0, v1 - v0),
      W = Math.min(u1 - u0, v1 - v0);
    if ((W < 5 && L > 2.5 * W) || area < 0.5 * L * W) continue;
    const corner = (u: number, v: number): [number, number] => [u * ca - v * sa, u * sa + v * ca];
    const ring = [corner(u0, v0), corner(u1, v0), corner(u1, v1), corner(u0, v1)];
    const peaked = top - base >= peak;
    parts.push(
      peaked
        ? { ring, eave: base, roof: Math.min(60, top - base), roofShape: "hipped", area }
        : { ring, eave: q(0.9), roof: 0, roofShape: "flat", area },
    );
  }
  return parts
    .sort((a, b) => b.area - a.area)
    .slice(0, max)
    .map(({ area: _area, ...p }) => p);
}

/** Fit an oriented bounding box (centre, halfLength >= halfWidth, heading [rad]) to local [east, north] points. */
function fitObb(pts: readonly [number, number][]): {
  east: number;
  north: number;
  halfLength: number;
  halfWidth: number;
  heading: number;
} {
  let cx = 0,
    cy = 0;
  for (const [x, y] of pts) {
    cx += x;
    cy += y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let bestAngle = 0,
    bestLen2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!,
      b = pts[(i + 1) % pts.length]!;
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l2 = dx * dx + dy * dy;
    if (l2 > bestLen2) {
      bestLen2 = l2;
      bestAngle = Math.atan2(dy, dx);
    }
  }
  const ca = Math.cos(bestAngle),
    sa = Math.sin(bestAngle);
  let minU = Infinity,
    maxU = -Infinity,
    minV = Infinity,
    maxV = -Infinity;
  for (const [x, y] of pts) {
    const dx = x - cx,
      dy = y - cy;
    const u = dx * ca + dy * sa,
      v = -dx * sa + dy * ca;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const cu = (minU + maxU) / 2,
    cv = (minV + maxV) / 2;
  const east = cx + cu * ca - cv * sa;
  const north = cy + cu * sa + cv * ca;
  let halfLength = Math.max(0.5, (maxU - minU) / 2);
  let halfWidth = Math.max(0.5, (maxV - minV) / 2);
  let heading = bestAngle;
  if (halfWidth > halfLength) {
    [halfLength, halfWidth] = [halfWidth, halfLength];
    heading += Math.PI / 2;
  }
  return { east, north, halfLength, halfWidth, heading: ((heading % Math.PI) + Math.PI) % Math.PI };
}

function materialsFor(usage: UsageName, shape: RoofShape): { roofMat: RoofMaterial; wallMat: WallMaterial } {
  // Neutral render walls by default; concrete walls ONLY when real usage is industrial (never invented from area)
  const wallMat = usage === "Industriel" ? WallMaterial.Concrete : WallMaterial.Render;
  const roofMat = shape === "flat" ? (usage === "Industriel" ? RoofMaterial.Zinc : RoofMaterial.Concrete) : RoofMaterial.Slate;
  return { roofMat, wallMat };
}

/** Project a WGS84 ring into cell-local open [east, north] metres, stripping closing & consecutive duplicate vertices (< 1 cm). */
export function cleanOpenLocalRing(ring: readonly [number, number][], origin: { lat: number; lon: number }): Pt[] {
  const pts: Pt[] = [];
  for (const [lon, lat] of ring) {
    const m = toCell(origin, lat, lon);
    const prev = pts.length ? pts[pts.length - 1]! : null;
    if (prev && Math.hypot(m.east - prev[0], m.north - prev[1]) < 1e-2) continue;
    pts.push([m.east, m.north]);
  }
  while (pts.length > 1) {
    const a = pts[0]!,
      b = pts[pts.length - 1]!;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-2) pts.pop();
    else break;
  }
  return pts;
}

/** Remove degenerate zero-area triangles (e.g. from sub-millimetre plane-split wall segments snapped to identical vertices). */
function filterNonDegenerateTriangles(positions: readonly number[], triangles: readonly number[]): number[] {
  const out: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const i0 = triangles[t]!,
      i1 = triangles[t + 1]!,
      i2 = triangles[t + 2]!;
    if (i0 === i1 || i1 === i2 || i0 === i2) continue;
    const p0 = i0 * 3,
      p1 = i1 * 3,
      p2 = i2 * 3;
    // Evaluate area on Float32-rounded coordinates (the exact precision stored in KBM1)
    const x0 = Math.fround(positions[p0]!),
      y0 = Math.fround(positions[p0 + 1]!),
      z0 = Math.fround(positions[p0 + 2]!);
    const ax = Math.fround(positions[p1]!) - x0,
      ay = Math.fround(positions[p1 + 1]!) - y0,
      az = Math.fround(positions[p1 + 2]!) - z0;
    const bx = Math.fround(positions[p2]!) - x0,
      by = Math.fround(positions[p2 + 1]!) - y0,
      bz = Math.fround(positions[p2 + 2]!) - z0;
    const cx = ay * bz - az * by,
      cy = az * bx - ax * bz,
      cz = ax * by - ay * bx;
    if (!Number.isFinite(cx + cy + cz) || cx * cx + cy * cy + cz * cz < 1e-10) continue;
    out.push(i0, i1, i2);
  }
  return out;
}

/** Shared filter & sort order so KBC1 (far) and KBM1 (near) have exact 1:1 rank parity. */
export function orderLuxBuildings(buildings: readonly LuxBuildingInput[]): LuxBuildingInput[] {
  return buildings
    .filter((b) => b.ring.length >= 3 && Number.isFinite(b.eave) && b.eave >= 1.5)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Encode BD-L-Bati3D 2023 buildings for cell (x, y) into a standard KBC1 buffer (WGS84 ellipsoidal heights). */
export function buildLuxBuildingCell(
  x: number,
  y: number,
  buildings: readonly LuxBuildingInput[],
  geoidAt: (lat: number, lon: number) => number,
  generation = 20240101,
): { buf: ArrayBuffer; records: CellRecord[] } {
  const origin = cellOrigin(x, y, CELL_Z);
  const sorted = orderLuxBuildings(buildings);
  const records: CellRecord[] = [];

  for (const b of sorted) {
    const local = cleanOpenLocalRing(b.ring, origin);
    const pts =
      local.length >= 3
        ? local
        : b.ring.map(([lon, lat]) => {
            const p = toCell(origin, lat, lon);
            return [p.east, p.north] as Pt;
          });
    const obb = fitObb(pts);
    const centroid = fromCell(origin, obb.east, obb.north);
    const usage: UsageName = b.usage ?? "Résidentiel";
    const roof = Math.max(0, b.roof ?? 0);
    const shape: RoofShape = b.roofShape ?? (roof > 0.8 ? (obb.halfLength / obb.halfWidth > 1.35 ? "gabled" : "hipped") : "flat");
    const { roofMat, wallMat } = materialsFor(usage, shape);
    const groundKnown = typeof b.groundMsl === "number" && Number.isFinite(b.groundMsl);
    // WGS84 everywhere: MSL + EGM2008 geoid undulation N
    const ground = groundKnown ? b.groundMsl! + geoidAt(centroid.lat, centroid.lon) : 0;
    const flags = (b.measured !== false ? RecordFlag.Measured : 0) | (groundKnown ? RecordFlag.GroundKnown : 0);
    records.push({
      east: obb.east,
      north: obb.north,
      ground,
      eave: Math.min(500, Math.max(2, b.eave)),
      roof: Math.min(80, roof),
      halfLength: obb.halfLength,
      halfWidth: obb.halfWidth,
      heading: obb.heading,
      roofShape: shape,
      flags,
      roofMaterial: roofMat,
      wallMaterial: wallMat,
      usage,
      storeys: b.storeys ?? Math.max(1, Math.round(b.eave / 3)),
      rank: records.length,
      sourceKey: hashId(b.id),
      roofColour: colourCode(b.roofColour),
    });
  }

  const buf = encodeCell(
    {
      source: CellSource.LuxBati3D,
      z: CELL_Z,
      x,
      y,
      generation,
      originLat: origin.lat,
      originLon: origin.lon,
    },
    records,
  );
  return { buf, records };
}

/**
 * Encode BD-L-Bati3D 2023 real footprint polygons for cell (x, y) into a standard J8-8 KBM1 near mesh cell,
 * sharing planBuilding / partyEdges / buildingLeaves / partMeshes with mesh-prep.ts and exact 1:1 rank &
 * generation parity with buildLuxBuildingCell.
 */
export function buildLuxMeshCell(
  x: number,
  y: number,
  buildings: readonly LuxBuildingInput[],
  neighborRings: readonly (readonly [number, number][])[],
  geoidAt: (lat: number, lon: number) => number,
  generation = 20240101,
): { buf: ArrayBuffer; count: number; triangles: number } {
  const origin = cellOrigin(x, y, CELL_Z);
  const region = regionOf(origin.lat, origin.lon);
  const sorted = orderLuxBuildings(buildings);

  const toOpenLocal = (ring: readonly [number, number][]): Pt[] => cleanOpenLocalRing(ring, origin);

  const keptPolys = sorted.map((b) => [toOpenLocal(b.ring)] as Pt[][]);
  const aroundPolys = neighborRings.map((r) => [toOpenLocal(r)] as Pt[][]).filter((r) => r[0]!.length >= 3);
  const party = partyEdges([...keptPolys, ...aroundPolys]);

  const meshBuildings: MeshBuilding[] = [];
  let triangles = 0;

  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i]!;
    const rings = keptPolys[i]!;
    const outer = rings[0]!;
    const usage: UsageName = b.usage ?? "Résidentiel";
    const roof = Math.max(0, b.roof ?? 0);
    const obb = fitObb(outer);
    const shape: RoofShape = b.roofShape ?? (roof > 0.8 ? (obb.halfLength / obb.halfWidth > 1.35 ? "gabled" : "hipped") : "flat");
    const { roofMat, wallMat } = materialsFor(usage, shape);

    const mx = outer.reduce((s, q) => s + q[0], 0) / outer.length;
    const my = outer.reduce((s, q) => s + q[1], 0) / outer.length;
    const g = fromCell(origin, mx, my);
    const s = seed(Math.round(g.lat * 1e5), Math.round(g.lon * 1e5));

    const groundKnown = typeof b.groundMsl === "number" && Number.isFinite(b.groundMsl);
    let flags = 0;
    if (groundKnown) flags |= RecordFlag.GroundKnown;
    if (b.measured !== false) flags |= RecordFlag.Measured;
    else flags |= MeshFlag.RoofGuessed;

    const out: MeshBuilding = {
      leaves: [],
      parts: [],
      flags,
      foot: groundKnown ? b.groundMsl! + geoidAt(g.lat, g.lon) : Number.NaN,
    };

    if (outer.length >= 3) {
      const a = { wallMat, usage, nature: undefined, light: false, roofColour: b.roofColour };
      const input: RoofInput = {
        rings,
        party: party[i]?.[0],
        height: Math.min(500, Math.max(2, b.eave)),
        top: false,
        roof: shape === "flat" ? 0 : Math.min(80, roof),
        storeys: b.storeys ?? Math.max(1, Math.round(b.eave / 3)),
        roofMat,
        wallMat,
        usage,
        nature: undefined,
        light: false,
        region,
        seed: s,
      };
      try {
        const plans = planBuilding(input, 24);
        if (plans.length) {
          const meshes = partMeshes(a, plans, -SKIRT_M, 0).map((m) => (m.triangles.length ? m : undefined));
          const leaves = buildingLeaves({
            plans,
            a,
            region,
            seed: s,
            at: [g.lat, g.lon],
            floor: 0,
            bottom: -SKIRT_M,
            mesh: meshes,
            stacks: () => true,
          });
          for (const l of leaves.prims) out.leaves.push(l.data);
          for (const [k, m] of meshes.entries()) {
            if (m) {
              const cleanTris = filterNonDegenerateTriangles(m.positions, m.triangles);
              if (cleanTris.length) {
                out.parts.push({ leaf: leaves.partLeaf[k]!, positions: m.positions, triangles: cleanTris });
                triangles += cleanTris.length / 3;
              }
            }
          }
        }
      } catch {
        /* malformed polygon -> unplanned */
      }
    }
    if (!out.leaves.length) out.flags |= MeshFlag.Unplanned;
    meshBuildings.push(out);
  }

  const buf = encodeMeshCell(
    {
      source: CellSource.LuxBati3D,
      z: CELL_Z,
      x,
      y,
      flags: MeshCellFlag.Canopy,
      generation,
      originLat: origin.lat,
      originLon: origin.lon,
    },
    meshBuildings,
  );
  return { buf, count: meshBuildings.length, triangles };
}

/** True when a z 15 cell straddles Luxembourg's national border (some corners in, some out). */
export function cellStraddlesLuxBorder(x: number, y: number): boolean {
  const b = cellBounds(x, y, CELL_Z);
  const pts: [number, number][] = [
    [b.south, b.west],
    [b.south, b.east],
    [b.north, b.west],
    [b.north, b.east],
    [(b.south + b.north) * 0.5, (b.west + b.east) * 0.5],
  ];
  let anyIn = false,
    anyOut = false;
  for (const [la, lo] of pts) {
    if (inLuxembourg(la, lo)) anyIn = true;
    else anyOut = true;
  }
  return anyIn && anyOut;
}

/** whether a z 15 cell is Luxembourg's (its origin inside, or straddling its border): its buildings ACT's once the pack is published */
export function luxRegionCell(x: number, y: number): boolean {
  const o = cellOrigin(x, y);
  return inLuxembourg(o.lat, o.lon) || cellStraddlesLuxBorder(x, y);
}

/** (PLAN-LUXEMBOURG-AAA, 3 Dec 2026) whether a prepared building cell is a stand-in: Luxembourg's, from another source than ACT's —
 *  the pack not published on the host yet, or that cell not in it. cell-worker.ts never keeps one: the prepared caches' keys have no
 *  source, so a stand-in kept would hide ACT's cell for good once it is published; it is prepared again each session instead, and
 *  the cells made from it (forest, streets) are not kept either. */
export function luxStandInCell(x: number, y: number, header: { source: number } | null): boolean {
  return luxRegionCell(x, y) && header?.source !== CellSource.LuxBati3D;
}

/**
 * Merge LuxBati3D records (inside Luxembourg) with Overture records strictly outside Luxembourg for a
 * border-straddling z 15 cell, re-indexing ranks without duplicates.
 */
export function mergeBorderBuildingRecords(
  x: number,
  y: number,
  luxRecords: readonly CellRecord[],
  overtureRecords: readonly CellRecord[],
  generation: number,
): { buf: ArrayBuffer; records: CellRecord[] } {
  const origin = cellOrigin(x, y, CELL_Z);
  const merged: CellRecord[] = [];
  for (const r of luxRecords) merged.push({ ...r, rank: merged.length });
  for (const r of overtureRecords) {
    const g = fromCell(origin, r.east, r.north);
    if (!inLuxembourg(g.lat, g.lon)) merged.push({ ...r, rank: merged.length });
  }
  const buf = encodeCell(
    {
      source: CellSource.LuxBati3D,
      z: CELL_Z,
      x,
      y,
      generation,
      originLat: origin.lat,
      originLon: origin.lon,
    },
    merged,
  );
  return { buf, records: merged };
}

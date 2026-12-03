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
}

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function polygonArea(pts: readonly [number, number][]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j]![0] * pts[i]![1] - pts[i]![0] * pts[j]![1];
  }
  return Math.abs(a) * 0.5;
}

function pointInRing(x: number, y: number, ring: readonly [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) c = !c;
  }
  return c;
}

/**
 * Derive true eave height, roof ridge height, roof shape and usage from ACT 2024 LiDAR MNS samples
 * across the entire building footprint (reusing shared `lidarRoof` from building-mesh-prep.ts).
 * `sampleMnsLocal(east, north)` returns MNS altitude [m MSL] at local metres relative to cell origin.
 */
export function measureLuxBuildingFromMns(
  localRing: readonly [number, number][],
  groundMsl: number,
  areaM2: number,
  sampleMnsLocal: (east: number, north: number) => number,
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
  // 0.5 m IFD 0 grid capped at ~8×8 interior samples for large halls
  const step = Math.max(1.0, span / 8);
  const hs: number[] = [];
  for (let y = y0 + step * 0.5; y < y1; y += step) {
    for (let x = x0 + step * 0.5; x < x1; x += step) {
      if (!pointInRing(x, y, localRing)) continue;
      const mns = sampleMnsLocal(x, y);
      if (Number.isFinite(mns)) {
        const dh = mns - groundMsl;
        if (dh >= 1.5 && dh <= 180) hs.push(dh);
      }
    }
  }
  // Fallback: centroid sample if footprint is tiny (< 2 m)
  if (hs.length === 0) {
    const cx = (x0 + x1) * 0.5,
      cy = (y0 + y1) * 0.5;
    const mns = sampleMnsLocal(cx, cy);
    if (Number.isFinite(mns) && mns - groundMsl >= 1.5 && mns - groundMsl <= 180) hs.push(mns - groundMsl);
  }
  const usage: UsageName = areaM2 >= 1500 ? "Industriel" : areaM2 >= 400 ? "Commercial et services" : "Résidentiel";
  if (hs.length === 0) {
    const flat = areaM2 >= 400;
    return { eave: flat ? 8 : 6.5, roof: flat ? 0 : 2.2, roofShape: flat ? "flat" : "gabled", usage, measured: false };
  }
  hs.sort((a, b) => a - b);
  const p25 = hs[Math.floor(0.25 * (hs.length - 1))]!;
  const p50 = hs[Math.floor(0.5 * (hs.length - 1))]!;
  const p85 = hs[Math.floor(0.85 * (hs.length - 1))]!;
  const spread = p85 - p25;

  // Large industrial/commercial buildings (terminals, hangars, warehouses) or flat MNS spread -> flat roof
  if (areaM2 >= 400 || spread <= 1.2) {
    const eave = Math.min(160, Math.max(2.5, p85));
    return { eave, roof: 0, roofShape: "flat", usage, measured: true };
  }

  // Pitched residential/civic roof: use shared `lidarRoof` (building-mesh-prep.ts) for ridge over eave
  const eave = Math.min(120, Math.max(2.5, p25));
  const rings: Pt[][] = [localRing.map(([x, y]) => [x, y] as Pt)];
  const measured = lidarRoof(rings, eave, (x, y) => {
    const mns = sampleMnsLocal(x, y);
    return Number.isFinite(mns) ? mns - groundMsl : Number.NaN;
  });
  const roof = measured !== null ? measured : Math.max(0, Math.min(10, p85 - eave));
  if (roof <= 0.8) {
    return { eave: Math.min(120, Math.max(2.5, p50)), roof: 0, roofShape: "flat", usage, measured: true };
  }
  const obb = fitObb(localRing);
  const roofShape: RoofShape = obb.halfLength / obb.halfWidth > 1.35 ? "gabled" : "hipped";
  return { eave, roof, roofShape, usage, measured: true };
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
  if (usage === "Industriel")
    return { roofMat: shape === "flat" ? RoofMaterial.Zinc : RoofMaterial.Concrete, wallMat: WallMaterial.Concrete };
  if (usage === "Commercial et services") return { roofMat: RoofMaterial.Concrete, wallMat: WallMaterial.Concrete };
  return { roofMat: shape === "flat" ? RoofMaterial.Concrete : RoofMaterial.Slate, wallMat: WallMaterial.Render };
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
    const local: [number, number][] = [];
    let meanLat = 0,
      meanLon = 0;
    for (const [lon, lat] of b.ring) {
      const p = toCell(origin, lat, lon);
      local.push([p.east, p.north]);
      meanLat += lat;
      meanLon += lon;
    }
    meanLat /= b.ring.length;
    meanLon /= b.ring.length;
    const obb = fitObb(local);
    const area = b.area ?? polygonArea(local);
    const usage: UsageName = b.usage ?? (area >= 1500 ? "Industriel" : area >= 400 ? "Commercial et services" : "Résidentiel");
    const roof = Math.max(0, b.roof ?? 0);
    const shape: RoofShape = b.roofShape ?? (roof > 0.8 ? (obb.halfLength / obb.halfWidth > 1.35 ? "gabled" : "hipped") : "flat");
    const { roofMat, wallMat } = materialsFor(usage, shape);
    const groundKnown = typeof b.groundMsl === "number" && Number.isFinite(b.groundMsl);
    // WGS84 everywhere: MSL + EGM2008 geoid undulation N
    const ground = groundKnown ? b.groundMsl! + geoidAt(meanLat, meanLon) : 0;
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
      roofColour: 0,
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

  const toOpenLocal = (ring: readonly [number, number][]): Pt[] => {
    const pts = ring.map(([lon, lat]) => {
      const m = toCell(origin, lat, lon);
      return [m.east, m.north] as Pt;
    });
    if (pts.length > 1) {
      const a = pts[0]!,
        b = pts[pts.length - 1]!;
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3) pts.pop();
    }
    return pts;
  };

  const keptPolys = sorted.map((b) => [toOpenLocal(b.ring)] as Pt[][]);
  const aroundPolys = neighborRings.map((r) => [toOpenLocal(r)] as Pt[][]).filter((r) => r[0]!.length >= 3);
  const party = partyEdges([...keptPolys, ...aroundPolys]);

  const meshBuildings: MeshBuilding[] = [];
  let triangles = 0;

  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i]!;
    const rings = keptPolys[i]!;
    const outer = rings[0]!;
    const area = b.area ?? polygonArea(outer);
    const usage: UsageName = b.usage ?? (area >= 1500 ? "Industriel" : area >= 400 ? "Commercial et services" : "Résidentiel");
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
      const a = { wallMat, usage, nature: undefined, light: false };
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
          const leaves = buildingLeaves({ plans, a, region, seed: s, floor: 0, bottom: -SKIRT_M, mesh: meshes, stacks: () => true });
          for (const l of leaves.prims) out.leaves.push(l.data);
          for (const [k, m] of meshes.entries()) {
            if (m) {
              out.parts.push({ leaf: leaves.partLeaf[k]!, positions: m.positions, triangles: m.triangles });
              triangles += m.triangles.length / 3;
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

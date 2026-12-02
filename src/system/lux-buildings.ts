// PLAN-LUXEMBOURG-AAA LU-5 — packing ACT Luxembourg BD-L-Bati3D 2023 LOD 2.2 buildings into z 15 KBC1 cells
// (building-cells.ts, consumed directly by J8 without any new draw pass or GPU buffer).
import { CELL_Z, type CellRecord, CellSource, cellOrigin, encodeCell, RecordFlag, toCell, type UsageName } from "./building-cells";
import { RoofMaterial, type RoofShape, WallMaterial } from "./roofs";

export interface LuxBuildingInput {
  id: string;
  /** outer footprint ring as [lon, lat] degrees (WGS84) */
  ring: readonly [number, number][];
  /** bare ground altitude over MSL [m] (nivellement luxembourgeois); optional */
  groundMsl?: number;
  /** eave height over ground [m] */
  eave: number;
  /** roof ridge height over eave [m] (0 = flat) */
  roof?: number;
  roofShape?: RoofShape;
  usage?: UsageName;
  storeys?: number;
}

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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
  // Principal axis from longest edge (buildings are overwhelmingly rectilinear)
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

/** Encode BD-L-Bati3D 2023 buildings for cell (x, y) into a standard KBC1 buffer (WGS84 ellipsoidal heights). */
export function buildLuxBuildingCell(
  x: number,
  y: number,
  buildings: readonly LuxBuildingInput[],
  geoidAt: (lat: number, lon: number) => number,
  generation = 20230101,
): { buf: ArrayBuffer; records: CellRecord[] } {
  const origin = cellOrigin(x, y, CELL_Z);
  const sorted = [...buildings].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const records: CellRecord[] = [];

  for (const b of sorted) {
    if (b.ring.length < 3 || !Number.isFinite(b.eave) || b.eave < 1.5) continue;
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
    const roof = Math.max(0, b.roof ?? 0);
    const shape: RoofShape = b.roofShape ?? (roof > 1 ? (obb.halfLength / obb.halfWidth > 1.35 ? "gabled" : "hipped") : "flat");
    const groundKnown = typeof b.groundMsl === "number" && Number.isFinite(b.groundMsl);
    // WGS84 everywhere: MSL + EGM2008 geoid undulation N
    const ground = groundKnown ? b.groundMsl! + geoidAt(meanLat, meanLon) : 0;
    const flags = RecordFlag.Measured | (groundKnown ? RecordFlag.GroundKnown : 0);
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
      roofMaterial: shape === "flat" ? RoofMaterial.Concrete : RoofMaterial.Slate,
      wallMaterial: WallMaterial.Render,
      usage: b.usage ?? "Résidentiel",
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

// What a photo's axis meets of a scan (PLAN-DRONE-AAA D4, e2e drone-scan step 8): the range along it to the scan's finest mesh, read
// from the package itself (the game's glTF reader, its east-north-up metres about the scan's origin). A photo whose axis misses
// the scan, or meets it within a few metres, is not compared with its render: its angle there says less than its place.

import type { DronePhoto, DroneScan } from "../../../src/gis/drone-package";
import { readGltf } from "../../../src/gis/gltf";
import { geodeticToCart, WGS84_A, WGS84_F } from "../../../src/system/ellipsoid";

const D = Math.PI / 180;
type V3 = [number, number, number];

/** a place's east, north, up [m] about an origin (the origin's tangent plane on the ellipsoid) */
export function enuOf(o: { lat: number; lon: number; h: number }, p: { lat: number; lon: number; h: number }): V3 {
  const a = geodeticToCart(WGS84_A, WGS84_F, o.lat * D, o.lon * D, o.h);
  const b = geodeticToCart(WGS84_A, WGS84_F, p.lat * D, p.lon * D, p.h);
  const d = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
  const sp = Math.sin(o.lat * D),
    cp = Math.cos(o.lat * D),
    sl = Math.sin(o.lon * D),
    cl = Math.cos(o.lon * D);
  return [-sl * d[0]! + cl * d[1]!, -sp * cl * d[0]! - sp * sl * d[1]! + cp * d[2]!, cp * cl * d[0]! + cp * sl * d[1]! + sp * d[2]!];
}

/** the camera's axis (east, north, up) from its yaw (clockwise from north) and pitch (up positive) [°] */
export const axisOf = (yaw: number, pitch: number): V3 => [
  Math.sin(yaw * D) * Math.cos(pitch * D),
  Math.cos(yaw * D) * Math.cos(pitch * D),
  Math.sin(pitch * D),
];

/** the nearest triangle a ray meets (Möller–Trumbore), its range [m]; null: none */
export function rayMesh(pos: ArrayLike<number>, idx: ArrayLike<number>, o: V3, d: V3): number | null {
  let best = Infinity;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]! * 3,
      b = idx[t + 1]! * 3,
      c = idx[t + 2]! * 3;
    const e1 = [pos[b]! - pos[a]!, pos[b + 1]! - pos[a + 1]!, pos[b + 2]! - pos[a + 2]!];
    const e2 = [pos[c]! - pos[a]!, pos[c + 1]! - pos[a + 1]!, pos[c + 2]! - pos[a + 2]!];
    const p = [d[1] * e2[2]! - d[2] * e2[1]!, d[2] * e2[0]! - d[0] * e2[2]!, d[0] * e2[1]! - d[1] * e2[0]!];
    const det = e1[0]! * p[0]! + e1[1]! * p[1]! + e1[2]! * p[2]!;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const s = [o[0] - pos[a]!, o[1] - pos[a + 1]!, o[2] - pos[a + 2]!];
    const u = (s[0]! * p[0]! + s[1]! * p[1]! + s[2]! * p[2]!) * inv;
    if (u < 0 || u > 1) continue;
    const q = [s[1]! * e1[2]! - s[2]! * e1[1]!, s[2]! * e1[0]! - s[0]! * e1[2]!, s[0]! * e1[1]! - s[1]! * e1[0]!];
    const v = (d[0] * q[0]! + d[1] * q[1]! + d[2] * q[2]!) * inv;
    if (v < 0 || u + v > 1) continue;
    const r = (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) * inv;
    if (r > 0.01 && r < best) best = r;
  }
  return Number.isFinite(best) ? best : null;
}

/** the scan's finest mesh, read from the package's files (its pictures not needed: the positions alone) */
export async function scanMesh(files: Map<string, Uint8Array>, scan: DroneScan) {
  const lod = scan.lods[0]!;
  const dir = lod.replace(/[^/]+$/, "");
  return readGltf(files.get(lod)!, { resolve: (u) => `${dir}${u}` });
}

/** the range [m] along a photo's axis to the scan (null: its axis misses it) */
export function photoRange(mesh: { pos: ArrayLike<number>; idx: ArrayLike<number> }, scan: DroneScan, p: DronePhoto) {
  return rayMesh(mesh.pos, mesh.idx, enuOf(scan.origin, p), axisOf(p.yaw, p.pitch));
}

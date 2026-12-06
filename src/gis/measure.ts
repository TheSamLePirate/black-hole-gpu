// The GIS's measures on the WGS84 ellipsoid (docs/PLAN-GIS-VIEWER-AAA.md §10, E3): a distance along the geodesic (Vincenty's
// inverse, to a tenth of a millimetre; its rare non-convergence for nearly antipodal points falls back to the authalic sphere's
// great circle) and an area on the ellipsoid (the polygon's vertices to the authalic sphere — the sphere of the same area —, its
// spherical area there: exact for the sphere's great-circle edges, within a few parts in a million of the ellipsoid's geodesic
// polygon for the polygons one draws on a few kilometres). Ground heights do not enter: a measure on the ellipsoid, as a map's.

import { WGS84_A, WGS84_F } from "../system/ellipsoid";

const D = Math.PI / 180;
const B = WGS84_A * (1 - WGS84_F);
const E2 = WGS84_F * (2 - WGS84_F);
const E = Math.sqrt(E2);
/** the authalic sphere's radius [m]: its area the ellipsoid's */
export const R_AUTHALIC = WGS84_A * Math.sqrt((1 + ((1 - E2) / (2 * E)) * Math.log((1 + E) / (1 - E))) / 2);

/** the geodesic distance [m] between two places [°] on the WGS84 ellipsoid (Vincenty's inverse) */
export function geodesicDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const L = (lon2 - lon1) * D;
  const U1 = Math.atan((1 - WGS84_F) * Math.tan(lat1 * D)),
    U2 = Math.atan((1 - WGS84_F) * Math.tan(lat2 * D));
  const sU1 = Math.sin(U1),
    cU1 = Math.cos(U1),
    sU2 = Math.sin(U2),
    cU2 = Math.cos(U2);
  let lam = L;
  for (let k = 0; k < 200; k++) {
    const sl = Math.sin(lam),
      cl = Math.cos(lam);
    const sS = Math.hypot(cU2 * sl, cU1 * sU2 - sU1 * cU2 * cl);
    if (sS === 0) return 0;
    const cS = sU1 * sU2 + cU1 * cU2 * cl;
    const sig = Math.atan2(sS, cS);
    const sA = (cU1 * cU2 * sl) / sS;
    const c2A = 1 - sA * sA;
    const c2Sm = c2A !== 0 ? cS - (2 * sU1 * sU2) / c2A : 0;
    const C = (WGS84_F / 16) * c2A * (4 + WGS84_F * (4 - 3 * c2A));
    const prev = lam;
    lam = L + (1 - C) * WGS84_F * sA * (sig + C * sS * (c2Sm + C * cS * (-1 + 2 * c2Sm * c2Sm)));
    if (Math.abs(lam - prev) < 1e-12) {
      const u2 = (c2A * (WGS84_A * WGS84_A - B * B)) / (B * B);
      const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
      const Bc = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
      const dS =
        Bc * sS * (c2Sm + (Bc / 4) * (cS * (-1 + 2 * c2Sm * c2Sm) - (Bc / 6) * c2Sm * (-3 + 4 * sS * sS) * (-3 + 4 * c2Sm * c2Sm)));
      return B * A * (sig - dS);
    }
  }
  // (nearly antipodal: the authalic sphere's great circle)
  const h = Math.sin(((lat2 - lat1) * D) / 2) ** 2 + Math.cos(lat1 * D) * Math.cos(lat2 * D) * Math.sin(L / 2) ** 2;
  return 2 * R_AUTHALIC * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** a geodetic latitude [rad] to the authalic sphere's */
function authalic(phi: number): number {
  const s = Math.sin(phi);
  const q = (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
  const qp = (1 - E2) * (1 / (1 - E2) - (1 / (2 * E)) * Math.log((1 - E) / (1 + E)));
  return Math.asin(Math.max(-1, Math.min(1, q / qp)));
}

/** a polygon's area [m²] on the WGS84 ellipsoid (its ring of [lon, lat] [°], closed or not; either way round) */
export function ellipsoidArea(ring: readonly (readonly number[])[]): number {
  const n = ring.length - (ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1] ? 1 : 0);
  if (n < 3) return 0;
  // (the spherical polygon's area by its edges: Σ (λ₂ − λ₁)(2 + sin β₁ + sin β₂) / 2, β the authalic latitudes)
  let s = 0;
  for (let i = 0; i < n; i++) {
    const p = ring[i]!,
      q = ring[(i + 1) % n]!;
    let dl = (q[0]! - p[0]!) * D;
    if (dl > Math.PI) dl -= 2 * Math.PI;
    if (dl < -Math.PI) dl += 2 * Math.PI;
    s += dl * (2 + Math.sin(authalic(p[1]! * D)) + Math.sin(authalic(q[1]! * D)));
  }
  return Math.abs((s / 2) * R_AUTHALIC * R_AUTHALIC);
}

/** a path's length [m] on the ellipsoid (its points [lon, lat] [°]) */
export function pathLength(pts: readonly (readonly number[])[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += geodesicDistance(pts[i - 1]![1]!, pts[i - 1]![0]!, pts[i]![1]!, pts[i]![0]!);
  return s;
}

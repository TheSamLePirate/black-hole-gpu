// The GIS drape's geometry (docs/PLAN-GIS-VIEWER-AAA.md G2, §5 révisé): where a pixel's ground point falls on the layers' Web
// Mercator grid, computed on the GPU in 32-bit floats without losing the metre. Pure; the WGSL (shaders/gis-drape.wgsl) does the
// same per pixel, `pixelGeo` here is its reference (tests/gis-drape.test.ts runs it in Math.fround against doubles).
//
// The trap: an Earth-fixed position is ~6.4e6 m; a float holds it to ±0.5 m, so a latitude taken from it shimmers by half a metre
// as the camera moves — a cadastre's line at street level crawls. So nothing absolute is formed on the GPU: the pixel's offset d
// from the camera (small, exact to the millimetre) is turned into a longitude and a latitude *difference* from the camera's own,
// known on the CPU in doubles.
//
// - Δλ: in the camera's meridian frame, atan2(d·east, p_C + d·radial) — the large term only scales a small ratio.
// - Δφ: the geodetic latitude is the angle of the ellipsoid's normal; every normal at latitude φ meets the polar axis at
//   z_c(φ) = −e²·N(φ)·sin φ. In the meridian plane, the vector from that point to the camera is (N_C + h_C)·(cos φ_C, sin φ_C);
//   rotated by −φ_C, the pixel's (p, z) gives A = (N_C + h_C) + cos φ_C·δp + sin φ_C·δz, B = −sin φ_C·δp + cos φ_C·δz —
//   B small and exact — and Δφ = atan2(B, A), corrected twice for z_c's change (z_c' Δφ). Residual: ½ z_c''·Δφ², 4 cm at 10 km.
// - The Mercator row: Δψ = atanh(2 cos(φ_C + Δφ/2) sin(Δφ/2) / (1 − sin φ·sin φ_C)) (ψ = atanh sin φ), exact in differences.
// - Each level's texture coordinates: the camera's own (from doubles, small) plus Δλ and −Δψ times the level's scale.

import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";

type Vec3 = [number, number, number];

export const E2 = WGS84_F * (2 - WGS84_F);
/** levels in the drape's atlas, each a texture of DRAPE_TILES × DRAPE_TILES tiles of 256 px */
export const DRAPE_LEVELS = 9;
export const DRAPE_TILES = 4;
export const DRAPE_PX = DRAPE_TILES * 256;
/** the finest level asked */
export const DRAPE_MAX_Z = 21;

export interface DrapeGeo {
  /** cos λ_C, sin λ_C, cos φ_C, sin φ_C */
  g0: [number, number, number, number];
  /** p_C = (N_C + h_C) cos φ_C, N_C + h_C, z_c'(φ_C), (unused) */
  g1: [number, number, number, number];
  lat: number;
  lon: number;
  h: number;
}

/** The camera's terms (Earth-fixed position [m]). */
export function drapeGeo(p0: Vec3): DrapeGeo {
  const g = cartToGeodetic(WGS84_A, WGS84_F, p0);
  const sφ = Math.sin(g.lat),
    cφ = Math.cos(g.lat);
  const w = 1 - E2 * sφ * sφ;
  const N = WGS84_A / Math.sqrt(w);
  const dN = (N * E2 * sφ * cφ) / w;
  // z_c(φ) = −e² N sin φ
  const zcp = -E2 * (dN * sφ + N * cφ);
  return {
    g0: [Math.cos(g.lon), Math.sin(g.lon), cφ, sφ],
    g1: [(N + g.h) * cφ, N + g.h, zcp, 0],
    lat: g.lat,
    lon: g.lon,
    h: g.h,
  };
}

/**
 * A pixel's ground point, from its offset d from the camera (Earth-fixed axes [m]): Δλ, Δφ, Δψ from the camera's [rad].
 * `f` rounds every operation (Math.fround: the GPU's floats; identity: the truth's).
 */
export function pixelGeo(d: Vec3, G: DrapeGeo, f: (x: number) => number = (x) => x): { dLon: number; dLat: number; dPsi: number } {
  const [cl, sl, cp, sp] = G.g0.map(f) as [number, number, number, number];
  const [pC, NH, zcp] = G.g1.map(f) as [number, number, number, number];
  const dx = f(d[0]),
    dy = f(d[1]),
    dz = f(d[2]);
  // (the meridian frame: radial, east, up the axis)
  const a = f(f(dx * cl) + f(dy * sl));
  const b = f(f(dy * cl) - f(dx * sl));
  const c = dz;
  const dLon = f(Math.atan2(b, f(pC + a)));
  // δp = |(p_C + a, b)| − p_C without the cancellation
  const r = f(Math.sqrt(f(f(f(pC + a) * f(pC + a)) + f(b * b))));
  const dp = f(f(f(f(f(2 * pC) * a) + f(a * a)) + f(b * b)) / f(r + pC));
  const A0 = f(f(NH + f(cp * dp)) + f(sp * c));
  const B0 = f(f(-sp * dp) + f(cp * c));
  let dLat = f(Math.atan2(B0, A0));
  for (let i = 0; i < 2; i++) {
    const dzc = f(zcp * dLat);
    dLat = f(Math.atan2(f(B0 - f(cp * dzc)), f(A0 - f(sp * dzc))));
  }
  // Δψ, ψ = atanh(sin φ)
  const s1 = f(Math.sin(f(f(Math.asin(sp)) + dLat)));
  const num = f(f(2 * f(Math.cos(f(f(Math.asin(sp)) + f(dLat * 0.5))))) * f(Math.sin(f(dLat * 0.5))));
  const dPsi = f(Math.atanh(f(num / f(1 - f(s1 * sp)))));
  return { dLon, dLat, dPsi };
}

/** The exact answer, from the absolute geodetic coordinates in doubles (the tests' truth). */
export function pixelGeoExact(p0: Vec3, d: Vec3): { dLon: number; dLat: number; dPsi: number } {
  const g0 = cartToGeodetic(WGS84_A, WGS84_F, p0);
  const g1 = cartToGeodetic(WGS84_A, WGS84_F, [p0[0] + d[0], p0[1] + d[1], p0[2] + d[2]]);
  let dLon = g1.lon - g0.lon;
  if (dLon > Math.PI) dLon -= 2 * Math.PI;
  if (dLon < -Math.PI) dLon += 2 * Math.PI;
  return { dLon, dLat: g1.lat - g0.lat, dPsi: Math.atanh(Math.sin(g1.lat)) - Math.atanh(Math.sin(g0.lat)) };
}

export interface DrapeLevel {
  /** the level's zoom, its texture's first tile (column, row); null: unused */
  z: number;
  x0: number;
  y0: number;
  /** the camera's texture coordinates on it and the scale of Δλ / −Δψ to them */
  u: number;
  v: number;
  s: number;
}

/** The camera's place on the Web Mercator grid [0, 1) (x east, y south). */
export function mercXY(lat: number, lon: number): [number, number] {
  const x = (lon + Math.PI) / (2 * Math.PI);
  const la = Math.max(-1.4844222297453324, Math.min(1.4844222297453324, lat));
  return [x - Math.floor(x), (1 - Math.atanh(Math.sin(la)) / Math.PI) / 2];
}

/**
 * The atlas's levels for a view: the finest whose texel is ~ the ground under the camera's pixel (`footM` [m]), then each coarser,
 * each texture `DRAPE_TILES` tiles wide with the camera in its middle two (a tile's margin round it at least).
 */
export function drapeLevels(lat: number, lon: number, footM: number, maxZ = DRAPE_MAX_Z): DrapeLevel[] {
  // (a texel at zoom z: 2πa cos φ / (256 · 2^z) metres)
  const texel0 = (2 * Math.PI * WGS84_A * Math.max(0.02, Math.cos(lat))) / 256;
  const zf = Math.round(Math.log2(texel0 / Math.max(0.05, footM)));
  const z0 = Math.max(0, Math.min(maxZ, zf));
  const [X, Y] = mercXY(lat, lon);
  const out: DrapeLevel[] = [];
  for (let k = 0; k < DRAPE_LEVELS; k++) {
    const z = z0 - k;
    if (z < 0) break;
    const n = 2 ** z;
    // (the first column and row: the camera's tile and one more on each side inside — at z = 0, 1 the grid is smaller than the
    // texture: its first tile is 0, the rest empty)
    const x0 = n <= DRAPE_TILES ? 0 : Math.floor(X * n - DRAPE_TILES / 2 + 0.5),
      y0 = n <= DRAPE_TILES ? 0 : Math.max(0, Math.min(n - DRAPE_TILES, Math.floor(Y * n - DRAPE_TILES / 2 + 0.5)));
    // (columns wrap round the antimeridian: x0 may be negative or past n — the tile drawn there is x mod n)
    const u = (X * n - x0) / DRAPE_TILES,
      v = (Y * n - y0) / DRAPE_TILES;
    out.push({ z, x0, y0, u, v, s: n / (2 * Math.PI * DRAPE_TILES) });
  }
  return out;
}

/** A level's identity: what its texture holds (its zoom and first tile). */
export const levelKey = (l: DrapeLevel) => `${l.z}/${l.x0}/${l.y0}`;

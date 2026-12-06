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

import { cartToGeodetic, WGS84_F } from "../system/ellipsoid";
import { bodyFigure, type GisBody } from "./body";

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
  /** equatorial radius [m] of the body (LM0/LM2: passed to the drape shader for texel footprint) */
  a: number;
  lat: number;
  lon: number;
  h: number;
}

/** The camera's terms (body-fixed position [m], Earth by default). */
export function drapeGeo(p0: Vec3, body: GisBody = "earth"): DrapeGeo {
  const { a, f } = bodyFigure(body);
  const e2 = f * (2 - f);
  const g = cartToGeodetic(a, f, p0);
  const sφ = Math.sin(g.lat),
    cφ = Math.cos(g.lat);
  const w = 1 - e2 * sφ * sφ;
  const N = a / Math.sqrt(w);
  const dN = (N * e2 * sφ * cφ) / w;
  // z_c(φ) = −e² N sin φ (0 on a sphere)
  const zcp = -e2 * (dN * sφ + N * cφ);
  return {
    g0: [Math.cos(g.lon), Math.sin(g.lon), cφ, sφ],
    g1: [(N + g.h) * cφ, N + g.h, zcp, 0],
    a,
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
export function pixelGeoExact(p0: Vec3, d: Vec3, body: GisBody = "earth"): { dLon: number; dLat: number; dPsi: number } {
  const { a, f } = bodyFigure(body);
  const g0 = cartToGeodetic(a, f, p0);
  const g1 = cartToGeodetic(a, f, [p0[0] + d[0], p0[1] + d[1], p0[2] + d[2]]);
  let dLon = g1.lon - g0.lon;
  if (dLon > Math.PI) dLon -= 2 * Math.PI;
  if (dLon < -Math.PI) dLon += 2 * Math.PI;
  return { dLon, dLat: g1.lat - g0.lat, dPsi: Math.atanh(Math.sin(g1.lat)) - Math.atanh(Math.sin(g0.lat)) };
}

export interface DrapeLevel {
  /** the level's zoom, its texture's first tile (column, row) */
  z: number;
  x0: number;
  y0: number;
  /** the camera's texture coordinates on it (or polar origin offset) and the scale of Δλ / −Δψ (or polar rad) to them */
  u: number;
  v: number;
  s: number;
  /** (LM6) 0: Web Mercator, +1: North Pole azimuthal equidistant, -1: South Pole azimuthal equidistant */
  polar?: number;
}

/** (LM6) Polar azimuthal equidistant projection [rad from pole]: (px, py) with +y south at North Pole, +y north at South Pole. */
export function polarXY(lat: number, lon: number, sign: 1 | -1): [number, number] {
  const r = Math.max(0, Math.PI / 2 - sign * lat);
  return [r * Math.sin(lon), -sign * r * Math.cos(lon)];
}

/** (LM6) Inverse of `polarXY`: (px, py) [rad] → [lat, lon] [rad]. */
export function polarToLatLon(px: number, py: number, sign: 1 | -1): [number, number] {
  const r = Math.hypot(px, py);
  const lat = sign * Math.max(-Math.PI / 2, Math.min(Math.PI / 2, Math.PI / 2 - r));
  const lon = Math.atan2(px, -sign * py);
  return [lat, lon];
}

/** The camera's place on the Web Mercator grid [0, 1) (x east, y south). */
export function mercXY(lat: number, lon: number): [number, number] {
  const x = (lon + Math.PI) / (2 * Math.PI);
  const la = Math.max(-1.4844222297453324, Math.min(1.4844222297453324, lat));
  return [x - Math.floor(x), (1 - Math.atanh(Math.sin(la)) / Math.PI) / 2];
}

/** Latitude threshold [rad] above which the drape switches to polar azimuthal equidistant (80° — LM6). */
export const POLAR_LAT = (80 * Math.PI) / 180;

/**
 * The atlas's levels for a view: the finest whose texel is ~ the ground under the camera's pixel (`footM` [m]), then each coarser,
 * each texture `DRAPE_TILES` tiles wide with the camera in its middle two (a tile's margin round it at least).
 * Above ±80° (LM6: Moon South Pole / Artemis III, Mars polar caps), uses polar azimuthal equidistant with zero pole singularity.
 */
export function drapeLevels(lat: number, lon: number, footM: number, maxZ = DRAPE_MAX_Z, body: GisBody = "earth"): DrapeLevel[] {
  const bodyA = bodyFigure(body).a;
  if (Math.abs(lat) > POLAR_LAT) {
    const sign: 1 | -1 = lat >= 0 ? 1 : -1;
    const texel0 = (2 * Math.PI * bodyA) / 256;
    const zf = Math.round(Math.log2(texel0 / Math.max(0.05, footM)));
    const z0 = Math.max(0, Math.min(maxZ, zf));
    const [px, py] = polarXY(lat, lon, sign);
    const out: DrapeLevel[] = [];
    for (let k = 0; k < DRAPE_LEVELS; k++) {
      const z = z0 - k;
      if (z < 0) break;
      // (each tile is (2π / 2^z) radians wide; 4 tiles = span radians)
      const tileRad = (2 * Math.PI) / 2 ** z;
      const x0 = Math.floor(px / tileRad - DRAPE_TILES / 2 + 0.5);
      const y0 = Math.floor(py / tileRad - DRAPE_TILES / 2 + 0.5);
      const s = 1 / (tileRad * DRAPE_TILES);
      // (uv = (p - origin) * s = (-origin * s) + p * s → u = -x0 / DRAPE_TILES, v = -y0 / DRAPE_TILES)
      out.push({ z, x0, y0, u: -x0 / DRAPE_TILES, v: -y0 / DRAPE_TILES, s, polar: sign });
    }
    return out;
  }
  // (a texel at zoom z: 2πa cos φ / (256 · 2^z) metres)
  const texel0 = (2 * Math.PI * bodyA * Math.max(0.02, Math.cos(lat))) / 256;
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

/** A level's identity: what its texture holds (its zoom, first tile, and polar sign when polar). */
export const levelKey = (l: DrapeLevel) => (l.polar ? `p${l.polar}/${l.z}/${l.x0}/${l.y0}` : `${l.z}/${l.x0}/${l.y0}`);

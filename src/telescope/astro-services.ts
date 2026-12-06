// Keyless public astronomy services (all direct CORS "*"):
// 1. CDS Sesame Name Resolver (SIMBAD / NED / VizieR) — resolves any astronomical object name to J2000 RA/Dec.
// 2. CDS MocServer — queries which high-res / space-telescope HiPS surveys cover the current sky coordinates.
// 3. SIMBAD TAP (CfA Harvard mirror + CDS Strasbourg fallback) — identifies notable objects inside the eyepiece FOV.
// 4. DESI Legacy Survey Cutout API — builds direct 32-bit scientific FITS cutout URLs for native import.

import { DEEP_SKY_SURVEYS, SURVEY_BY_HIPS, type SurveyId } from "./surveys";

export interface ResolvedAstroObject {
  query: string;
  name: string;
  raDeg: number;
  decDeg: number;
  otype?: string;
  magV?: number;
  resolver: string;
}

export interface SimbadFieldObject {
  id: string;
  otype: string;
  raDeg: number;
  decDeg: number;
  magV: number | null;
}

export type LegacySurveyLayer = "ls-dr10" | "decaps2" | "unwise-neo7" | "galex";

const sesameCache = new Map<string, ResolvedAstroObject | null>();
const coverageCache = new Map<string, SurveyId[]>();

/**
 * Parses a CDS Sesame `-oI` plain-text response into J2000 RA/Dec + metadata.
 * Format lines:
 *   #=S=SIMBAD ...
 *   %J 314.6834167 +44.3298889 = ...
 *   %C HII
 *   %I.0 NGC  7000
 *   %M.V 4.0 ...
 */
export function parseSesameResponse(query: string, text: string): ResolvedAstroObject | null {
  let raDeg: number | null = null;
  let decDeg: number | null = null;
  let name = query.trim();
  let otype: string | undefined;
  let magV: number | undefined;
  let resolver = "CDS Sesame";

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#=S=")) resolver = "SIMBAD";
    else if (line.startsWith("#=N=")) resolver = "NED";
    else if (line.startsWith("#=V=")) resolver = "VizieR";
    else if (line.startsWith("%J ")) {
      const m = line.match(/^%J\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)/);
      if (m) {
        raDeg = Number(m[1]);
        decDeg = Number(m[2]);
      }
    } else if (line.startsWith("%C ") && !otype) {
      otype = line.slice(3).trim();
    } else if (line.startsWith("%I.0 ")) {
      const n = line.slice(5).trim().replace(/\s+/g, " ");
      if (n) name = n;
    } else if (line.startsWith("%M.V ") && magV === undefined) {
      const m = line.match(/^%M\.V\s+([+-]?\d+(?:\.\d+)?)/);
      if (m) magV = Number(m[1]);
    }
  }

  if (raDeg === null || decDeg === null || !Number.isFinite(raDeg) || !Number.isFinite(decDeg)) return null;
  return { query, name, raDeg, decDeg, otype, magV, resolver };
}

/** Resolves ANY astronomical object name (NGC, IC, Abell, Sharpless, quasars, exoplanets…) via CDS Sesame. */
export async function resolveObjectName(query: string, signal?: AbortSignal): Promise<ResolvedAstroObject | null> {
  const key = query.trim().toLowerCase();
  if (!key) return null;
  if (sesameCache.has(key)) return sesameCache.get(key) ?? null;

  const url = `https://cdsweb.u-strasbg.fr/cgi-bin/nph-sesame/-oI/A?${encodeURIComponent(query.trim())}`;
  const res = await fetch(url, { mode: "cors", signal });
  if (!res.ok) throw new Error(`Sesame HTTP ${res.status}`);
  const txt = await res.text();
  const parsed = parseSesameResponse(query, txt);
  sesameCache.set(key, parsed);
  return parsed;
}

/**
 * Queries CDS MocServer to find which of our registered HiPS surveys actually have image coverage
 * at `(raDeg, decDeg)` within `radiusDeg`. Useful for partial & space-telescope footprints (JWST, HST, Euclid, XMM, DESI).
 */
export async function queryCoverageAt(raDeg: number, decDeg: number, radiusDeg = 0.25, signal?: AbortSignal): Promise<SurveyId[]> {
  const cellKey = `${raDeg.toFixed(2)},${decDeg.toFixed(2)},${Math.max(0.05, Math.min(5, radiusDeg)).toFixed(2)}`;
  const cached = coverageCache.get(cellKey);
  if (cached) return cached;

  const sr = Math.max(0.05, Math.min(5, radiusDeg));
  const url = `https://alasky.cds.unistra.fr/MocServer/query?RA=${raDeg.toFixed(5)}&DEC=${decDeg.toFixed(5)}&SR=${sr.toFixed(3)}&dataproduct_type=image&get=id`;
  const res = await fetch(url, { mode: "cors", signal });
  if (!res.ok) throw new Error(`MocServer HTTP ${res.status}`);
  const txt = await res.text();
  const ids = new Set(
    txt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  );

  const available: SurveyId[] = [];
  for (const s of DEEP_SKY_SURVEYS) {
    if (!s.partial || ids.has(s.hips)) {
      available.push(s.id);
    }
  }
  // Ensure any direct HiPS hit is included in canonical order
  for (const [hips, id] of SURVEY_BY_HIPS) {
    if (ids.has(hips) && !available.includes(id)) available.push(id);
  }

  coverageCache.set(cellKey, available);
  if (coverageCache.size > 120) {
    const first = coverageCache.keys().next().value;
    if (first) coverageCache.delete(first);
  }
  return available;
}

const SIMBAD_TAP_ENDPOINTS = ["https://simbad.cfa.harvard.edu/simbad/sim-tap/sync", "https://simbad.cds.unistra.fr/simbad/sim-tap/sync"];

/**
 * Queries SIMBAD TAP for notable deep-sky objects & bright targets inside the eyepiece cone `(raDeg, decDeg, radiusDeg)`.
 */
export async function querySimbadField(
  raDeg: number,
  decDeg: number,
  radiusDeg: number,
  limit = 16,
  signal?: AbortSignal,
): Promise<SimbadFieldObject[]> {
  const r = Math.max(0.02, Math.min(3.0, radiusDeg));
  const n = Math.max(1, Math.min(40, Math.round(limit)));
  const adql =
    `SELECT TOP ${n} main_id, otype, ra, dec FROM basic ` +
    `WHERE CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', ${raDeg.toFixed(5)}, ${decDeg.toFixed(5)}, ${r.toFixed(4)})) = 1 ` +
    `AND otype IN ('G','HII','PN','Cl*','OpC','GlC','SNR','QSO','Neb','RNe','AGN','Seyfert_1','Seyfert_2','BClG','ClG','IG','GiG','LSB','Psr','BH','*','**') ` +
    `ORDER BY nbref DESC`;

  let lastErr: unknown = null;
  for (const endpoint of SIMBAD_TAP_ENDPOINTS) {
    try {
      const body = new URLSearchParams({
        request: "doQuery",
        lang: "adql",
        format: "json",
        query: adql,
      });
      const res = await fetch(endpoint, { method: "POST", body, mode: "cors", signal });
      if (!res.ok) {
        lastErr = new Error(`SIMBAD TAP HTTP ${res.status}`);
        continue;
      }
      const json = (await res.json()) as { data?: [string, string, number, number][] };
      const rows = Array.isArray(json.data) ? json.data : [];
      return rows
        .filter((row) => Array.isArray(row) && Number.isFinite(row[2]) && Number.isFinite(row[3]))
        .map((row) => ({
          id: String(row[0]).replace(/\s+/g, " ").trim(),
          otype: String(row[1] ?? ""),
          raDeg: Number(row[2]),
          decDeg: Number(row[3]),
          magV: null,
        }));
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("SIMBAD TAP unavailable");
}

/**
 * Builds a direct CORS-enabled 32-bit scientific FITS cutout URL from DESI Legacy Survey Viewer
 * (`legacysurvey.org/viewer/cutout.fits`) compatible with our native FITS importer.
 */
export function buildLegacySurveyFitsUrl(
  raDeg: number,
  decDeg: number,
  fovDeg: number,
  layer: LegacySurveyLayer = "ls-dr10",
  size = 512,
): string {
  const clampedSize = Math.max(64, Math.min(1024, Math.round(size)));
  const pixscale = Math.max(0.262, Math.min(30, (fovDeg * 3600) / clampedSize));
  const params = new URLSearchParams({
    ra: raDeg.toFixed(6),
    dec: decDeg.toFixed(6),
    layer,
    pixscale: pixscale.toFixed(3),
    size: String(clampedSize),
    bands: "r",
  });
  return `https://www.legacysurvey.org/viewer/cutout.fits?${params.toString()}`;
}

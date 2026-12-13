// Verified CDS HiPS2FITS deep-sky survey catalog + exact 3D vector TAN WCS projection.
// Every survey here is served over HTTPS with CORS "*" by CDS Alasky (alasky.cds.unistra.fr).
// WCS math matches FITS RA---TAN / DEC--TAN headers returned by HiPS2FITS to machine precision
// (CDELT = 2 * tan(fov/2) / width, CRPIX = width/2, height/2, North up, East left).

import type { Vec3 } from "../physics";
import { cross, dot } from "../math/vec3";
import { raDecToIcrs } from "./messier";

const D = Math.PI / 180;

export type SurveyId =
  | "dss2"
  | "panstarrs"
  | "2mass"
  | "allwise"
  | "halpha"
  | "planck"
  | "desi"
  | "decaps"
  | "mellinger"
  | "gaia"
  | "galex"
  | "rosat"
  | "xmm"
  | "fermi"
  | "haslam"
  | "nvss"
  | "hst"
  | "euclid"
  | "jwst";

export type SpectralBand = "optical" | "nir" | "mir" | "halpha" | "microwave" | "uv" | "xray" | "gamma" | "radio" | "space";
export type SurveyGroup = "optical" | "infrared" | "highenergy" | "radio" | "space";

export interface DeepSkySurvey {
  id: SurveyId;
  /** CDS HiPS identifier passed to hips2fits `hips=` */
  hips: string;
  name: string;
  nameFr: string;
  shortName: string;
  band: SpectralBand;
  group: SurveyGroup;
  bandLabel: string;
  bandLabelFr: string;
  /** Typical native angular resolution [arcsec / px] */
  resArcsec: number;
  /** Minimum declination covered [deg] (-90 = all-sky) */
  decMin: number;
  /** Maximum declination covered [deg] (+90 = all-sky) */
  decMax: number;
  /** True when sky coverage is partial/targeted (MocServer can check availability at target) */
  partial?: boolean;
  credit: string;
  /** Accent swatch color for UI badge */
  color: string;
}

export const DEEP_SKY_SURVEYS: DeepSkySurvey[] = [
  // --- Core 6 all-sky / wide surveys (shortcuts 1..6) ---
  {
    id: "dss2",
    hips: "CDS/P/DSS2/color",
    name: "DSS2 Color",
    nameFr: "DSS2 Couleur",
    shortName: "DSS2",
    band: "optical",
    group: "optical",
    bandLabel: "Optical",
    bandLabelFr: "Optique",
    resArcsec: 1.0,
    decMin: -90,
    decMax: 90,
    credit: "CDS / DSS2 (STScI / ESO)",
    color: "#60a5fa",
  },
  {
    id: "panstarrs",
    hips: "CDS/P/PanSTARRS/DR1/color-z-zg-g",
    name: "Pan-STARRS DR1",
    nameFr: "Pan-STARRS DR1",
    shortName: "Pan-STARRS",
    band: "optical",
    group: "optical",
    bandLabel: "Optical Hi-Res",
    bandLabelFr: "Optique HR",
    resArcsec: 0.25,
    decMin: -30,
    decMax: 90,
    partial: true,
    credit: "CDS / Pan-STARRS1 (STScI)",
    color: "#38bdf8",
  },
  {
    id: "2mass",
    hips: "CDS/P/2MASS/color",
    name: "2MASS Color",
    nameFr: "2MASS Couleur",
    shortName: "2MASS",
    band: "nir",
    group: "infrared",
    bandLabel: "Near-IR (JHK)",
    bandLabelFr: "IR proche (JHK)",
    resArcsec: 2.0,
    decMin: -90,
    decMax: 90,
    credit: "CDS / 2MASS (UMass / IPAC-Caltech)",
    color: "#fb923c",
  },
  {
    id: "allwise",
    hips: "CDS/P/allWISE/color",
    name: "AllWISE Color",
    nameFr: "AllWISE Couleur",
    shortName: "AllWISE",
    band: "mir",
    group: "infrared",
    bandLabel: "Mid-IR",
    bandLabelFr: "IR moyen",
    resArcsec: 2.75,
    decMin: -90,
    decMax: 90,
    credit: "CDS / WISE (NASA / JPL-Caltech)",
    color: "#f97316",
  },
  {
    id: "halpha",
    hips: "CDS/P/Finkbeiner",
    name: "Finkbeiner H-α",
    nameFr: "Finkbeiner H-α",
    shortName: "H-α",
    band: "halpha",
    group: "optical",
    bandLabel: "H-alpha 656 nm",
    bandLabelFr: "H-alpha 656 nm",
    resArcsec: 360,
    decMin: -90,
    decMax: 90,
    credit: "CDS / Finkbeiner (VTSS / SHASSA / WHAM)",
    color: "#f43f5e",
  },
  {
    id: "planck",
    hips: "CDS/P/Planck/R2/HFI/color",
    name: "Planck HFI",
    nameFr: "Planck HFI",
    shortName: "Planck",
    band: "microwave",
    group: "infrared",
    bandLabel: "Microwave / Dust",
    bandLabelFr: "Micro-ondes / Poussières",
    resArcsec: 300,
    decMin: -90,
    decMax: 90,
    credit: "CDS / ESA Planck HFI",
    color: "#a78bfa",
  },
  // --- Extended Optical & Astrometry ---
  {
    id: "desi",
    hips: "CDS/P/DESI-Legacy-Surveys/DR10/color",
    name: "DESI Legacy DR10",
    nameFr: "DESI Legacy DR10",
    shortName: "DESI DR10",
    band: "optical",
    group: "optical",
    bandLabel: "Ultra-Deep Optical",
    bandLabelFr: "Optique ultra-profond",
    resArcsec: 0.26,
    decMin: -90,
    decMax: 90,
    partial: true,
    credit: "CDS / DESI Legacy Imaging Surveys DR10",
    color: "#22d3ee",
  },
  {
    id: "decaps",
    hips: "CDS/P/DECaPS/DR2/color",
    name: "DECaPS2 Galactic",
    nameFr: "DECaPS2 Galactique",
    shortName: "DECaPS2",
    band: "optical",
    group: "optical",
    bandLabel: "South Galactic Plane",
    bandLabelFr: "Plan galactique Sud",
    resArcsec: 0.26,
    decMin: -90,
    decMax: 15,
    partial: true,
    credit: "CDS / DECaPS DR2 (DECam / NOIRLab)",
    color: "#2dd4bf",
  },
  {
    id: "mellinger",
    hips: "CDS/P/Mellinger/color",
    name: "Mellinger Milky Way",
    nameFr: "Mellinger Voie lactée",
    shortName: "Mellinger",
    band: "optical",
    group: "optical",
    bandLabel: "Wide-Field Optical",
    bandLabelFr: "Grand champ optique",
    resArcsec: 36,
    decMin: -90,
    decMax: 90,
    credit: "CDS / Axel Mellinger All-Sky Mosaic",
    color: "#93c5fd",
  },
  {
    id: "gaia",
    hips: "CDS/P/DM/flux-color-Rp-G-Bp/I/355/gaiadr3",
    name: "Gaia DR3 Flux",
    nameFr: "Gaia DR3 Flux",
    shortName: "Gaia DR3",
    band: "optical",
    group: "optical",
    bandLabel: "1.8B Stars Map",
    bandLabelFr: "Carte 1,8 Md d'étoiles",
    resArcsec: 10,
    decMin: -90,
    decMax: 90,
    credit: "CDS / ESA Gaia DR3",
    color: "#fde047",
  },
  // --- Ultraviolet, X-Ray & Gamma-Ray ---
  {
    id: "galex",
    hips: "CDS/P/GALEXGR6/AIS/color",
    name: "GALEX UV",
    nameFr: "GALEX Ultraviolet",
    shortName: "GALEX UV",
    band: "uv",
    group: "highenergy",
    bandLabel: "Ultraviolet (FUV/NUV)",
    bandLabelFr: "Ultraviolet (FUV/NUV)",
    resArcsec: 1.5,
    decMin: -90,
    decMax: 90,
    partial: true,
    credit: "CDS / NASA GALEX GR6",
    color: "#c084fc",
  },
  {
    id: "rosat",
    hips: "CDS/P/RASS",
    name: "ROSAT X-Ray",
    nameFr: "ROSAT Rayons X",
    shortName: "ROSAT X",
    band: "xray",
    group: "highenergy",
    bandLabel: "Soft X-Ray All-Sky",
    bandLabelFr: "Rayons X mous (tout ciel)",
    resArcsec: 45,
    decMin: -90,
    decMax: 90,
    credit: "CDS / MPE ROSAT All-Sky Survey",
    color: "#818cf8",
  },
  {
    id: "xmm",
    hips: "ESDC/P/XMM/EPIC-RGB",
    name: "XMM-Newton EPIC",
    nameFr: "XMM-Newton Rayons X",
    shortName: "XMM X-Ray",
    band: "xray",
    group: "highenergy",
    bandLabel: "Deep X-Ray RGB",
    bandLabelFr: "Rayons X profonds RGB",
    resArcsec: 4.0,
    decMin: -90,
    decMax: 90,
    partial: true,
    credit: "ESA / ESDC XMM-Newton EPIC",
    color: "#6366f1",
  },
  {
    id: "fermi",
    hips: "CDS/P/Fermi/color",
    name: "Fermi-LAT Gamma",
    nameFr: "Fermi-LAT Gamma",
    shortName: "Fermi γ",
    band: "gamma",
    group: "highenergy",
    bandLabel: "Gamma-Ray All-Sky",
    bandLabelFr: "Rayons Gamma (tout ciel)",
    resArcsec: 360,
    decMin: -90,
    decMax: 90,
    credit: "CDS / NASA Fermi-LAT",
    color: "#e879f9",
  },
  // --- Radio Continuum ---
  {
    id: "haslam",
    hips: "CDS/P/Haslam408",
    name: "Haslam 408 MHz",
    nameFr: "Haslam 408 MHz Radio",
    shortName: "408 MHz",
    band: "radio",
    group: "radio",
    bandLabel: "Radio 408 MHz All-Sky",
    bandLabelFr: "Radio 408 MHz (tout ciel)",
    resArcsec: 1200,
    decMin: -90,
    decMax: 90,
    credit: "CDS / Haslam 408 MHz Radio Survey",
    color: "#34d399",
  },
  {
    id: "nvss",
    hips: "CDS/P/NVSS",
    name: "NVSS 1.4 GHz",
    nameFr: "NVSS 1,4 GHz Radio",
    shortName: "NVSS Radio",
    band: "radio",
    group: "radio",
    bandLabel: "Radio 1.4 GHz Hi-Res",
    bandLabelFr: "Radio 1,4 GHz HR",
    resArcsec: 15,
    decMin: -40,
    decMax: 90,
    partial: true,
    credit: "CDS / NRAO VLA Sky Survey (NVSS)",
    color: "#10b981",
  },
  // --- Space Telescopes (targeted ultra-high-resolution footprints) ---
  {
    id: "hst",
    hips: "CDS/P/HST/color",
    name: "Hubble (HST)",
    nameFr: "Hubble (HST)",
    shortName: "Hubble",
    band: "space",
    group: "space",
    bandLabel: "Space Optical/UV",
    bandLabelFr: "Spatial Optique/UV",
    resArcsec: 0.05,
    decMin: -90,
    decMax: 90,
    partial: true,
    credit: "CDS / NASA / ESA Hubble Space Telescope",
    color: "#fbbf24",
  },
  {
    id: "euclid",
    hips: "CDS/P/Euclid/Q1/color-azulero",
    name: "Euclid Q1",
    nameFr: "Euclid Q1 (ESA)",
    shortName: "Euclid",
    band: "space",
    group: "space",
    bandLabel: "Space VIS + NISP",
    bandLabelFr: "Spatial VIS + NISP",
    resArcsec: 0.1,
    decMin: -90,
    decMax: 90,
    partial: true,
    credit: "CDS / ESA Euclid Consortium Q1",
    color: "#f59e0b",
  },
  {
    id: "jwst",
    hips: "ESAVO/P/JWST/NIRCam_Imaging",
    name: "JWST NIRCam",
    nameFr: "JWST NIRCam",
    shortName: "JWST",
    band: "space",
    group: "space",
    bandLabel: "Space Deep IR",
    bandLabelFr: "Spatial IR profond",
    resArcsec: 0.03,
    decMin: -90,
    decMax: 90,
    partial: true,
    credit: "ESA / NASA / STScI James Webb Space Telescope",
    color: "#fb7185",
  },
];

export const SURVEY_BY_HIPS = new Map<string, SurveyId>(DEEP_SKY_SURVEYS.map((s) => [s.hips, s.id]));

export const SURVEY_BY_ID = new Map<SurveyId, DeepSkySurvey>(DEEP_SKY_SURVEYS.map((s) => [s.id, s]));

export function getSurvey(id: SurveyId): DeepSkySurvey {
  return SURVEY_BY_ID.get(id) ?? DEEP_SKY_SURVEYS[0]!;
}

/** Whether a declination [deg] falls inside a survey's sky coverage. */
export function surveyCoversDec(survey: DeepSkySurvey, decDeg: number): boolean {
  return decDeg >= survey.decMin && decDeg <= survey.decMax;
}

/**
 * Exact 2x2 affine TAN WCS mapping from tangent-plane (xi, eta) [rad] to top-down texture UV [0..1]^2:
 *   u = u0 + dot(d, vecU) / dot(d, center)
 *   v = v0 + dot(d, vecV) / dot(d, center)
 * Handles arbitrary CD/PC rotation matrices, mirrored parity, non-square pixels, and off-center CRPIX.
 */
export interface TanWcsAffine {
  u0: number;
  v0: number;
  vecU: Vec3;
  vecV: Vec3;
}

/** Exact tangent-plane (TAN) WCS metadata for a fetched cutout or imported FITS/Astro-TIFF. */
export interface TanWcs {
  /** Center RA [deg, ICRS] */
  raDeg: number;
  /** Center Dec [deg, ICRS] */
  decDeg: number;
  /** Horizontal FOV requested [deg] */
  fovDeg: number;
  /** Image width [px] */
  width: number;
  /** Image height [px] */
  height: number;
  /** Unit ICRS vector at cutout center (CRVAL) */
  center: Vec3;
  /** Unit ICRS tangent vector pointing East (+RA) */
  east: Vec3;
  /** Unit ICRS tangent vector pointing North (+Dec) */
  north: Vec3;
  /** Angular scale [rad / px] = 2 * tan(fovDeg / 2) / width (matches FITS |CDELT1|) */
  cdeltRad: number;
  /** Half-width in tangent-plane radians: width * cdeltRad / 2 = tan(fovDeg / 2) */
  tanHalfH: number;
  /** Half-height in tangent-plane radians: height * cdeltRad / 2 */
  tanHalfV: number;
  /** Optional general 2x2 affine TAN WCS transform (exact for arbitrary CD/PC/CRPIX headers). */
  affine?: TanWcsAffine;
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * Builds the exact 3D vector TAN WCS basis for a HiPS2FITS cutout at (raDeg, decDeg)
 * with `rotation_angle=0`, `projection=TAN`, `coordsys=icrs`.
 */
export function buildTanWcs(raDeg: number, decDeg: number, fovDeg: number, width: number, height: number): TanWcs {
  const center = raDecToIcrs(raDeg, decDeg);
  const ra = raDeg * D;
  const dec = decDeg * D;
  // At celestial poles |cos(dec)| -> 0, choose a continuous tangent basis
  let north: Vec3 = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
  if (Math.hypot(north[0], north[1], north[2]) < 1e-7) {
    north = [1, 0, 0];
  }
  north = unit(north);
  // E = N x C = (-sin(ra), cos(ra), 0) points toward increasing RA (East on sky, LEFT in image)
  const east = unit(cross(north, center));
  // Re-orthogonalize north = C x E
  const northOrtho = unit(cross(center, east));
  const tanHalfH = Math.tan((fovDeg * D) / 2);
  const cdeltRad = (2 * tanHalfH) / width;
  const tanHalfV = (height * cdeltRad) / 2;
  return {
    raDeg,
    decDeg,
    fovDeg,
    width,
    height,
    center,
    east,
    north: northOrtho,
    cdeltRad,
    tanHalfH,
    tanHalfV,
  };
}

/** Returns the exact affine TAN WCS mapping (explicit `wcs.affine` if set, else derived from east/north/cdeltRad). */
export function wcsAffine(wcs: TanWcs): TanWcsAffine {
  if (wcs.affine) return wcs.affine;
  const invU = -1 / (wcs.cdeltRad * wcs.width);
  const invV = -1 / (wcs.cdeltRad * wcs.height);
  return {
    u0: 0.5 - 0.5 / wcs.width,
    v0: 0.5 + 0.5 / wcs.height,
    vecU: [wcs.east[0] * invU, wcs.east[1] * invU, wcs.east[2] * invU],
    vecV: [wcs.north[0] * invV, wcs.north[1] * invV, wcs.north[2] * invV],
  };
}

/**
 * Projects a unit ICRS direction vector onto image texture UV [0..1]² using the exact
 * FITS TAN convention (supports both HiPS2FITS and arbitrary 2x2 CD/CRPIX affine WCS).
 * Returns null if behind the tangent plane or outside [0, 1]².
 */
export function projectIcrsToWcsUv(wcs: TanWcs, dirIcrs: Vec3): [number, number] | null {
  const denom = dot(dirIcrs, wcs.center);
  if (denom <= 1e-6) return null;
  if (wcs.affine) {
    const a = wcs.affine;
    const u = a.u0 + dot(dirIcrs, a.vecU) / denom;
    const v = a.v0 + dot(dirIcrs, a.vecV) / denom;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return [u, v];
  }
  const xi = dot(dirIcrs, wcs.east) / denom; // radians East (+RA)
  const eta = dot(dirIcrs, wcs.north) / denom; // radians North (+Dec)
  // FITS 1-based pixel coordinates:
  // x_fits = CRPIX1 - xi / cdeltRad = width/2 - xi / cdeltRad -> 0-based pixel center u = (x_fits - 0.5) / width
  // y_fits = CRPIX2 + eta / cdeltRad = height/2 + eta / cdeltRad -> top-down v = (height - y_fits + 0.5) / height
  const u = 0.5 - (xi / wcs.cdeltRad + 0.5) / wcs.width;
  const v = 0.5 - (eta / wcs.cdeltRad - 0.5) / wcs.height;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  return [u, v];
}

/**
 * Unprojects an image UV [0..1]² back to a unit ICRS direction vector (exact inverse of projectIcrsToWcsUv).
 */
export function unprojectWcsUvToIcrs(wcs: TanWcs, u: number, v: number): Vec3 {
  if (wcs.affine) {
    const a = wcs.affine;
    const du = u - a.u0;
    const dv = v - a.v0;
    const m11 = dot(a.vecU, wcs.east);
    const m12 = dot(a.vecU, wcs.north);
    const m21 = dot(a.vecV, wcs.east);
    const m22 = dot(a.vecV, wcs.north);
    const det = m11 * m22 - m12 * m21;
    if (Math.abs(det) > 1e-24) {
      const xi = (m22 * du - m12 * dv) / det;
      const eta = (-m21 * du + m11 * dv) / det;
      return unit([
        wcs.center[0] + xi * wcs.east[0] + eta * wcs.north[0],
        wcs.center[1] + xi * wcs.east[1] + eta * wcs.north[1],
        wcs.center[2] + xi * wcs.east[2] + eta * wcs.north[2],
      ]);
    }
  }
  const xi = ((0.5 - u) * wcs.width - 0.5) * wcs.cdeltRad;
  const eta = ((0.5 - v) * wcs.height + 0.5) * wcs.cdeltRad;
  return unit([
    wcs.center[0] + xi * wcs.east[0] + eta * wcs.north[0],
    wcs.center[1] + xi * wcs.east[1] + eta * wcs.north[1],
    wcs.center[2] + xi * wcs.east[2] + eta * wcs.north[2],
  ]);
}

/** Builds the CDS Alasky HiPS2FITS cutout URL for a survey and TAN WCS. */
export function hips2fitsUrl(survey: DeepSkySurvey, wcs: Pick<TanWcs, "raDeg" | "decDeg" | "fovDeg" | "width" | "height">): string {
  const params = new URLSearchParams({
    hips: survey.hips,
    width: String(Math.round(wcs.width)),
    height: String(Math.round(wcs.height)),
    fov: wcs.fovDeg.toFixed(6),
    projection: "TAN",
    coordsys: "icrs",
    ra: wcs.raDeg.toFixed(6),
    dec: wcs.decDeg.toFixed(6),
    rotation_angle: "0",
    // Partial/targeted surveys (Hubble, JWST, Euclid, DESI, XMM, GALEX, NVSS) use PNG so uncovered pixels have alpha=0 instead of white JPEG fill
    format: survey.partial ? "png" : "jpg",
  });
  return `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?${params.toString()}`;
}

/**
 * Computes how well an existing cutout covers a desired view (center ICRS vector + angular radius + pixel scale).
 * Returns true if the view fits inside the cutout with margin AND the cutout's angular resolution is adequate.
 */
export function cutoutCoversView(wcs: TanWcs, viewCenterIcrs: Vec3, viewRadiusRad: number, viewFovDeg: number, maxUpscale = 1.6): boolean {
  const cosAngle = dot(wcs.center, viewCenterIcrs);
  if (cosAngle < 0.2) return false;
  const sep = Math.acos(Math.min(1, Math.max(-1, cosAngle)));
  const halfCutoutRad = Math.atan(Math.min(wcs.tanHalfH, wcs.tanHalfV));
  // Require the full view circle to stay comfortably inside the cutout
  if (sep + viewRadiusRad > halfCutoutRad * 0.94) return false;
  // Require angular resolution not to be too coarse compared to current view
  if (wcs.fovDeg > viewFovDeg * maxUpscale * 2.2) return false;
  return true;
}

/**
 * Generates a synthetic WCS calibration RGBA image (for unit tests, E2E verification,
 * and negative control with inverted RA). Draws bright Gaussian stars at the exact
 * WCS-projected positions of the given ICRS star vectors.
 */
export function renderSyntheticWcsImage(
  wcs: TanWcs,
  stars: { icrs: Vec3; color?: [number, number, number]; radiusPx?: number }[],
  opts: { invertRa?: boolean; bg?: [number, number, number] } = {},
): Uint8Array {
  const { width, height } = wcs;
  const rgba = new Uint8Array(width * height * 4);
  const bg = opts.bg ?? [4, 6, 12];
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = bg[0];
    rgba[i * 4 + 1] = bg[1];
    rgba[i * 4 + 2] = bg[2];
    rgba[i * 4 + 3] = 255;
  }
  const effectiveWcs: TanWcs = opts.invertRa ? { ...wcs, east: [-wcs.east[0], -wcs.east[1], -wcs.east[2]] } : wcs;

  for (const st of stars) {
    const uv = projectIcrsToWcsUv(effectiveWcs, st.icrs);
    if (!uv) continue;
    const cx = uv[0] * width - 0.5;
    const cy = uv[1] * height - 0.5;
    const r = st.radiusPx ?? 3.5;
    const col = st.color ?? [255, 255, 255];
    const x0 = Math.max(0, Math.floor(cx - r * 3));
    const x1 = Math.min(width - 1, Math.ceil(cx + r * 3));
    const y0 = Math.max(0, Math.floor(cy - r * 3));
    const y1 = Math.min(height - 1, Math.ceil(cy + r * 3));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const g = Math.exp(-(dx * dx + dy * dy) / (2 * r * r));
        const idx = (y * width + x) * 4;
        rgba[idx] = Math.min(255, Math.round(rgba[idx]! + col[0] * g));
        rgba[idx + 1] = Math.min(255, Math.round(rgba[idx + 1]! + col[1] * g));
        rgba[idx + 2] = Math.min(255, Math.round(rgba[idx + 2]! + col[2] * g));
      }
    }
  }
  return rgba;
}

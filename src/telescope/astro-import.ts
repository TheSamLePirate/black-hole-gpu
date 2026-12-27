// Native FITS (.fits/.fit/.fts) and Astro-TIFF (.tif/.tiff) parser with full 2x2 affine TAN WCS
// extraction (CD1_1..CD2_2, PC+CDELT, CDELT+CROTA2, CRPIX1/2, duplicate Tag 270 Astro-TIFF 1.0 headers),
// multi-band chromatic ordering (DESI DR10 grz/griz, ZTF, RGB, SHO), and non-destructive float16 linear
// channel preservation for real-time GPU astrophotographic stretching & colorization.
// Zero external dependencies; works identically in browser and Bun unit tests.

import type { Vec3 } from "../physics";
import { raDecToIcrs } from "./messier";
import { buildTanWcs, type TanWcs } from "./surveys";

const D = Math.PI / 180;

export interface ImportedAstroImage {
  name: string;
  format: "fits" | "tiff";
  width: number;
  height: number;
  channels: number;
  bitpix: number;
  /** True if WCS sky coordinates were parsed from the file header */
  hasWcs: boolean;
  /** Exact TAN WCS (from header, or synthesized from fallback view if header lacked WCS) */
  wcs: TanWcs;
  /** Ready-to-upload top-down RGBA8 pixel buffer (width * height * 4) */
  rgba: Uint8Array;
  /** Optional top-down RGBA16F linear normalized pixel buffer for GPU real-time stretch (16/32/64-bit science data) */
  float16?: Uint16Array;
  /** Optional top-down per-band normalized float16 planes (for band remapping / splitting multi-band FITS into layers) */
  rawPlanes?: Uint16Array[];
  /** True when source pixels are linear scientific data (16/32/-32/-64 bit), false for pre-stretched 8-bit */
  isLinear: boolean;
  /** Detected band names for multi-plane FITS (e.g. ["g", "r", "i", "z"]) */
  bandNames?: string[];
  /** Active [R, G, B] plane indices used to build rgba / float16 */
  bandMapping?: [number, number, number];
  /** Suggested false-color tint ID for monochrome single-band files (e.g. "blue", "green", "red", "halpha", "oiii", "sii") */
  suggestedTint?: string;
  /** Optional FITS/Astro-TIFF metadata */
  objectName?: string;
  telescope?: string;
  instrument?: string;
  filter?: string;
  origin?: string;
  dateObs?: string;
  exptime?: number;
}

export type ImportedAstroMeta = Omit<ImportedAstroImage, "rgba" | "float16" | "rawPlanes">;

// Fast IEEE-754 binary32 <-> binary16 conversion (zero external dependencies)
const f32View = new Float32Array(1);
const u32View = new Uint32Array(f32View.buffer);

/** Converts a JS number to IEEE-754 float16 bits (uint16). */
export function floatToHalf(val: number): number {
  if (!Number.isFinite(val)) return val > 0 ? 0x7c00 : val < 0 ? 0xfc00 : 0x7e00;
  f32View[0] = val;
  const x = u32View[0]!;
  const sign = (x >>> 16) & 0x8000;
  const exp = ((x >>> 23) & 0xff) - 127 + 15;
  let frac = x & 0x7fffff;
  if (exp <= 0) {
    if (exp < -10) return sign;
    frac = (frac | 0x800000) >>> (1 - exp);
    return sign | ((frac + 0x1000) >>> 13);
  }
  if (exp >= 31) return sign | 0x7c00;
  return sign | (exp << 10) | ((frac + 0x1000) >>> 13);
}

/** Converts IEEE-754 float16 bits (uint16) back to a JS number. */
export function halfToFloat(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exp = (h >>> 10) & 0x1f;
  const frac = h & 0x3ff;
  if (exp === 0) return sign * 2 ** -14 * (frac / 1024);
  if (exp === 31) return frac ? Number.NaN : sign * Number.POSITIVE_INFINITY;
  return sign * 2 ** (exp - 15) * (1 + frac / 1024);
}

/** Parses FITS 80-character header cards into a key -> raw value string map. */
export function parseFitsHeaderCards(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const len = text.length;
  for (let i = 0; i + 80 <= len; i += 80) {
    const card = text.slice(i, i + 80);
    const key = card.slice(0, 8).trim();
    if (key === "END") break;
    if (!key || card.slice(8, 10) !== "= ") continue;
    let val = card.slice(10);
    // Strip inline comment outside single quotes
    if (val.trimStart().startsWith("'")) {
      const m = val.match(/'((?:[^']|'')*)'/);
      val = m ? m[1]!.replace(/''/g, "'").trim() : val.trim();
    } else {
      const slash = val.indexOf("/");
      if (slash >= 0) val = val.slice(0, slash);
      val = val.trim();
    }
    map.set(key, val);
  }
  return map;
}

/** Parses newline-delimited FITS-like cards (e.g. Astro-TIFF 1.0 ImageDescription Tag 270). */
export function parseFitsLines(text: string): Map<string, string> {
  const cards = new Map<string, string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed === "END" || trimmed.startsWith("END ")) break;
    const m = rawLine.match(/^\s*([A-Z0-9_-]+)\s*=\s*(.+)$/);
    if (!m) continue;
    let val = m[2]!.trim();
    if (val.startsWith("'")) {
      const q = val.match(/'((?:[^']|'')*)'/);
      val = q ? q[1]!.replace(/''/g, "'").trim() : val;
    } else {
      const slash = val.indexOf("/");
      if (slash >= 0) val = val.slice(0, slash).trim();
    }
    cards.set(m[1]!, val);
  }
  return cards;
}

/**
 * Extracts a full 2x2 affine TanWcs from parsed FITS/Astro-TIFF header cards.
 * Supports CD1_1..CD2_2, PC1_1..PC2_2 + CDELT, CDELT + CROTA2, explicit CRPIX1/CRPIX2,
 * arbitrary rotation angles, non-square aspect ratios, and both sky parities.
 */
export function extractWcsFromCards(cards: Map<string, string>, width: number, height: number): TanWcs | null {
  const num = (k: string): number | null => {
    const v = cards.get(k);
    if (v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const raDeg = num("CRVAL1");
  const decDeg = num("CRVAL2");
  if (raDeg === null || decDeg === null) return null;

  const cd11Raw = num("CD1_1");
  const cd12Raw = num("CD1_2");
  const cd21Raw = num("CD2_1");
  const cd22Raw = num("CD2_2");

  let cd11Deg: number;
  let cd12Deg: number;
  let cd21Deg: number;
  let cd22Deg: number;

  if (cd11Raw !== null && cd12Raw !== null && cd21Raw !== null && cd22Raw !== null) {
    cd11Deg = cd11Raw;
    cd12Deg = cd12Raw;
    cd21Deg = cd21Raw;
    cd22Deg = cd22Raw;
  } else {
    const d1 = num("CDELT1");
    const d2 = num("CDELT2");
    if (d1 === null && d2 === null) return null;
    const s1 = d1 ?? -Math.abs(d2!);
    const s2 = d2 ?? Math.abs(d1!);
    const pc11 = num("PC1_1");
    const pc12 = num("PC1_2");
    const pc21 = num("PC2_1");
    const pc22 = num("PC2_2");
    if (pc11 !== null || pc12 !== null || pc21 !== null || pc22 !== null) {
      cd11Deg = s1 * (pc11 ?? 1);
      cd12Deg = s1 * (pc12 ?? 0);
      cd21Deg = s2 * (pc21 ?? 0);
      cd22Deg = s2 * (pc22 ?? 1);
    } else {
      const crota = num("CROTA2");
      if (crota !== null && Math.abs(crota) > 1e-6) {
        const rho = crota * D;
        const c = Math.cos(rho);
        const s = Math.sin(rho);
        cd11Deg = s1 * c;
        cd12Deg = -s2 * s;
        cd21Deg = s1 * s;
        cd22Deg = s2 * c;
      } else {
        cd11Deg = s1;
        cd12Deg = 0;
        cd21Deg = 0;
        cd22Deg = s2;
      }
    }
  }

  const cd11 = cd11Deg * D;
  const cd12 = cd12Deg * D;
  const cd21 = cd21Deg * D;
  const cd22 = cd22Deg * D;
  const det = cd11 * cd22 - cd12 * cd21;
  if (!(Math.abs(det) > 1e-24)) return null;

  const sx = Math.hypot(cd11, cd21);
  const sy = Math.hypot(cd12, cd22);
  const cdeltRad = (sx + sy) / 2;
  if (!(cdeltRad > 0)) return null;

  const tanHalfH = (sx * width) / 2;
  const fovDeg = (2 * Math.atan(tanHalfH)) / D;
  const base = buildTanWcs(raDeg, decDeg, fovDeg, width, height);

  const crpix1 = num("CRPIX1") ?? width / 2;
  const crpix2 = num("CRPIX2") ?? height / 2;

  // Invert 2x2 CD matrix: [dx, dy]^T = CD^{-1} [xi, eta]^T
  // Top-down texture UV: u = (CRPIX1 - 0.5 + dx) / W, v = (H - CRPIX2 + 0.5 - dy) / H
  const u0 = (crpix1 - 0.5) / width;
  const v0 = (height - crpix2 + 0.5) / height;
  const a11 = cd22 / (det * width);
  const a12 = -cd12 / (det * width);
  const a21 = cd21 / (det * height);
  const a22 = -cd11 / (det * height);

  const E = base.east;
  const N = base.north;
  const vecU: Vec3 = [a11 * E[0] + a12 * N[0], a11 * E[1] + a12 * N[1], a11 * E[2] + a12 * N[2]];
  const vecV: Vec3 = [a21 * E[0] + a22 * N[0], a21 * E[1] + a22 * N[1], a21 * E[2] + a22 * N[2]];

  return {
    ...base,
    cdeltRad,
    tanHalfH,
    tanHalfV: (sy * height) / 2,
    affine: { u0, v0, vecU, vecV },
  };
}

/** Extracts band names from FITS header cards (BAND0..BAND7 or BANDS string). */
export function extractBandNames(cards: Map<string, string>, channels: number): string[] | undefined {
  if (channels <= 0) return undefined;
  const named: string[] = [];
  for (let i = 0; i < channels; i++) {
    const b = cards.get(`BAND${i}`);
    if (b) named.push(b.trim());
  }
  if (named.length === channels) return named;
  const bands = cards.get("BANDS")?.trim();
  if (bands && bands.length === channels) return [...bands];
  if (channels === 1) {
    const f = cards.get("FILTER") ?? cards.get("BAND");
    if (f) return [f.trim()];
  }
  return undefined;
}

/**
 * Chooses physically accurate chromatic [R, G, B] plane indices for multi-band scientific FITS.
 * Long wavelength -> Red, medium -> Green, short -> Blue (e.g. DESI DR10 grz -> [z, r, g], griz -> [z, r, g]).
 */
export function detectBandOrder(bandNames: string[] | undefined, channels: number): [number, number, number] {
  if (channels <= 1) return [0, 0, 0];
  if (channels === 2) return [1, 0, 0];
  if (bandNames && bandNames.length >= 3) {
    const lower = bandNames.map((b) => b.toLowerCase());
    const idx = (keys: string[]) => {
      for (const k of keys) {
        const j = lower.indexOf(k);
        if (j >= 0) return j;
      }
      return -1;
    };
    // Standard optical/NIR broadband surveys (SDSS, DESI Legacy DR10, Pan-STARRS, ZTF): u, g, r, i, z, y
    const ig = idx(["g", "b", "f435w", "f475w", "f555w"]);
    const ir = idx(["r", "v", "f606w", "f625w", "f658n"]);
    const iz = idx(["z", "y", "i", "f814w", "f850lp", "ks", "k"]);
    const ii = idx(["i", "f775w", "f814w"]);
    if (ig >= 0 && ir >= 0 && (iz >= 0 || ii >= 0)) {
      const redIdx = iz >= 0 && iz !== ir && iz !== ig ? iz : ii >= 0 && ii !== ir && ii !== ig ? ii : channels - 1;
      return [redIdx, ir, ig];
    }
    // Narrowband SHO / HOO
    const isii = idx(["sii", "s2", "672"]);
    const iha = idx(["ha", "halpha", "h-alpha", "656"]);
    const ioiii = idx(["oiii", "o3", "501", "500"]);
    if (isii >= 0 && iha >= 0 && ioiii >= 0) return [isii, iha, ioiii];
  }
  return [0, 1, 2];
}

/** Auto-detects a helpful false-color tint ID for monochrome 1-channel FITS/TIFF from filename or header cards. */
export function detectMonoFilterTint(name: string, cards?: Map<string, string>): string | undefined {
  const hay = [name, cards?.get("FILTER") ?? "", cards?.get("BAND0") ?? "", cards?.get("BAND") ?? "", cards?.get("HISTORY") ?? ""]
    .join(" ")
    .toLowerCase();
  if (/(?:h[-_]?alpha|halpha|(?:^|[_.\-\s])ha(?:[_.\-\s]|$)|656\s*nm|f656|f658)/.test(hay)) return "halpha";
  if (/(?:o[-_]?iii|(?:^|[_.\-\s])o3(?:[_.\-\s]|$)|50[01]\s*nm|f502)/.test(hay)) return "oiii";
  if (/(?:s[-_]?ii|(?:^|[_.\-\s])s2(?:[_.\-\s]|$)|67[123]\s*nm|f673)/.test(hay)) return "sii";
  if (/(?:h[-_]?beta|hbeta|(?:^|[_.\-\s])hb(?:[_.\-\s]|$)|486\s*nm)/.test(hay)) return "hbeta";
  if (/(?:wise|irac|miri|2mass|nir|mir|(?:^|[_.\-\s])(?:w[1-4]|[jhk]|ir)(?:[_.\-\s]|$))/.test(hay)) return "ir";
  if (/(?:galex|(?:^|[_.\-\s])(?:fuv|nuv|uv)(?:[_.\-\s]|$))/.test(hay)) return "uv";
  // Broadband filter suffixes like m27_ztf_dr7_g.fits / _r.fits / _i.fits / _z.fits
  if (/(?:^|[_.\-\s])(g|b|blue)(?:[_.\-\s]|$)/.test(hay) && !/rgb/.test(hay)) return "blue";
  if (/(?:^|[_.\-\s])(r|v|green)(?:[_.\-\s]|$)/.test(hay) && !/rgb/.test(hay)) return "green";
  if (/(?:^|[_.\-\s])(i|z|y|red)(?:[_.\-\s]|$)/.test(hay) && !/rgb/.test(hay)) return "red";
  return undefined;
}

/** Computes robust [lo, hi] linear bounds for a scientific float plane. */
function computeLinearBounds(data: Float32Array): { lo: number; hi: number } {
  const n = data.length;
  if (n === 0) return { lo: 0, hi: 1 };
  const step = Math.max(1, Math.floor(n / 16384));
  const sample: number[] = [];
  for (let i = 0; i < n; i += step) {
    const v = data[i]!;
    if (Number.isFinite(v)) sample.push(v);
  }
  if (sample.length === 0) return { lo: 0, hi: 1 };
  sample.sort((a, b) => a - b);
  const lo = sample[Math.floor(sample.length * 0.015)]!;
  const hi = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.9985))]!;
  return { lo, hi: hi > lo + 1e-12 ? hi : lo + 1 };
}

/** Normalizes a scientific float plane into top-down float16 [0..1] (preserving dynamic range up to ~2.5 for bright cores). */
function normalizePlaneToHalfTopDown(
  data: Float32Array,
  width: number,
  height: number,
  flipY: boolean,
): { plane: Uint16Array; u8: Uint8Array } {
  const n = width * height;
  const plane = new Uint16Array(n);
  const u8 = new Uint8Array(n);
  const { lo, hi } = computeLinearBounds(data);
  const invSpan = 1 / Math.max(hi - lo, 1e-12);
  const a = 8.0;
  const invAsinh = 255 / Math.asinh(a);

  for (let y = 0; y < height; y++) {
    const srcY = flipY ? height - 1 - y : y;
    const srcRow = srcY * width;
    const dstRow = y * width;
    for (let x = 0; x < width; x++) {
      const v = data[srcRow + x]!;
      if (!Number.isFinite(v)) continue;
      const lin = Math.max(0, Math.min(4.0, (v - lo) * invSpan));
      plane[dstRow + x] = floatToHalf(lin);
      const c = lin > 1 ? 1 : lin;
      u8[dstRow + x] = Math.round(Math.asinh(c * a) * invAsinh);
    }
  }
  return { plane, u8 };
}

/** Composes top-down interleaved RGBA16F from per-band top-down float16 planes and [R, G, B] indices. */
export function composeBandMapping(planes: Uint16Array[], mapping: [number, number, number]): Uint16Array {
  const n = planes[0]?.length ?? 0;
  const out = new Uint16Array(n * 4);
  const rP = planes[Math.min(mapping[0], planes.length - 1)]!;
  const gP = planes[Math.min(mapping[1], planes.length - 1)]!;
  const bP = planes[Math.min(mapping[2], planes.length - 1)]!;
  const oneH = 0x3c00; // 1.0 in IEEE-754 float16
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    out[o] = rP[i]!;
    out[o + 1] = gP[i]!;
    out[o + 2] = bP[i]!;
    out[o + 3] = oneH;
  }
  return out;
}

/** Parses a FITS binary buffer (.fits / .fit / .fts) into an ImportedAstroImage. */
export function parseFits(
  buffer: ArrayBuffer,
  name: string,
  fallbackView?: { raDeg: number; decDeg: number; fovDeg: number },
): ImportedAstroImage {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("ascii");

  // Locate END card across 2880-byte FITS header blocks
  let headerBytes = 0;
  let headerText = "";
  while (headerBytes + 2880 <= bytes.length) {
    const block = decoder.decode(bytes.subarray(headerBytes, headerBytes + 2880));
    headerText += block;
    headerBytes += 2880;
    let foundEnd = false;
    for (let i = 0; i < 2880; i += 80) {
      if (block.slice(i, i + 8).trim() === "END") {
        foundEnd = true;
        break;
      }
    }
    if (foundEnd) break;
  }

  const cards = parseFitsHeaderCards(headerText);
  const bitpix = Number(cards.get("BITPIX") ?? 0);
  const naxis = Number(cards.get("NAXIS") ?? 0);
  const width = Number(cards.get("NAXIS1") ?? 0);
  const height = Number(cards.get("NAXIS2") ?? 0);
  const channels = naxis >= 3 ? Number(cards.get("NAXIS3") ?? 1) : 1;
  const bzero = Number(cards.get("BZERO") ?? 0);
  const bscale = Number(cards.get("BSCALE") ?? 1);

  if (!width || !height || ![8, 16, 32, -32, -64].includes(bitpix)) {
    throw new Error(`Unsupported FITS format (BITPIX=${bitpix}, ${width}x${height})`);
  }

  const dv = new DataView(buffer, headerBytes);
  const bytesPerSample = Math.abs(bitpix) / 8;
  const planePixels = width * height;
  const planeBytes = planePixels * bytesPerSample;
  const readCount = Math.min(channels, 8);
  const bandNames = extractBandNames(cards, channels);
  const bandMapping = detectBandOrder(bandNames, readCount);

  const readSample = (byteOff: number): number => {
    if (byteOff + bytesPerSample > dv.byteLength) return 0;
    switch (bitpix) {
      case 8:
        return dv.getUint8(byteOff);
      case 16:
        return dv.getInt16(byteOff, false) * bscale + bzero;
      case 32:
        return dv.getInt32(byteOff, false) * bscale + bzero;
      case -32:
        return dv.getFloat32(byteOff, false) * bscale + bzero;
      case -64:
        return dv.getFloat64(byteOff, false) * bscale + bzero;
      default:
        return 0;
    }
  };

  const rgba = new Uint8Array(planePixels * 4);
  let float16: Uint16Array | undefined;
  let rawPlanes: Uint16Array[] | undefined;
  const isLinear = !(bitpix === 8 && bscale === 1 && bzero === 0);

  if (!isLinear) {
    // 8-bit pre-stretched FITS (e.g. CDS HiPS2FITS RGB/RGBA): copy directly with vertical flip (FITS bottom-up -> top-down)
    const [rI, gI, bI] = bandMapping;
    for (let y = 0; y < height; y++) {
      const srcY = height - 1 - y;
      for (let x = 0; x < width; x++) {
        const srcIdx = srcY * width + x;
        const dstIdx = (y * width + x) * 4;
        rgba[dstIdx] = readSample(rI * planeBytes + srcIdx);
        rgba[dstIdx + 1] = readSample(gI * planeBytes + srcIdx);
        rgba[dstIdx + 2] = readSample(bI * planeBytes + srcIdx);
        rgba[dstIdx + 3] = 255;
      }
    }
  } else {
    // Linear scientific FITS (16/32/-32/-64): normalize all planes to top-down float16 + RGBA8 fallback
    const planes: Uint16Array[] = [];
    const stretched: Uint8Array[] = [];
    const scratch = new Float32Array(planePixels);
    for (let c = 0; c < readCount; c++) {
      const baseOff = c * planeBytes;
      for (let i = 0; i < planePixels; i++) scratch[i] = readSample(baseOff + i * bytesPerSample);
      const { plane, u8 } = normalizePlaneToHalfTopDown(scratch, width, height, true);
      planes.push(plane);
      stretched.push(u8);
    }
    rawPlanes = planes;
    float16 = composeBandMapping(planes, bandMapping);
    const rCh = stretched[bandMapping[0]]!;
    const gCh = stretched[bandMapping[1]]!;
    const bCh = stretched[bandMapping[2]]!;
    for (let i = 0; i < planePixels; i++) {
      const o = i * 4;
      rgba[o] = rCh[i]!;
      rgba[o + 1] = gCh[i]!;
      rgba[o + 2] = bCh[i]!;
      rgba[o + 3] = 255;
    }
  }

  const parsedWcs = extractWcsFromCards(cards, width, height);
  const wcs =
    parsedWcs ?? buildTanWcs(fallbackView?.raDeg ?? 83.8221, fallbackView?.decDeg ?? -5.3911, fallbackView?.fovDeg ?? 2.0, width, height);
  const exptime = Number(cards.get("EXPTIME") ?? cards.get("EXPOSURE"));

  return {
    name,
    format: "fits",
    width,
    height,
    channels,
    bitpix,
    hasWcs: !!parsedWcs,
    wcs,
    rgba,
    float16,
    rawPlanes,
    isLinear,
    bandNames,
    bandMapping,
    suggestedTint: channels === 1 ? detectMonoFilterTint(name, cards) : undefined,
    objectName: cards.get("OBJECT"),
    telescope: cards.get("TELESCOP"),
    instrument: cards.get("INSTRUME"),
    filter: cards.get("FILTER"),
    origin: cards.get("ORIGIN"),
    dateObs: cards.get("DATE-OBS"),
    exptime: Number.isFinite(exptime) ? exptime : undefined,
  };
}

/** Parses an uncompressed Astro-TIFF (.tif / .tiff) buffer with full Astro-TIFF 1.0 embedded FITS WCS in Tag 270. */
export function parseAstroTiff(
  buffer: ArrayBuffer,
  name: string,
  fallbackView?: { raDeg: number; decDeg: number; fovDeg: number },
): ImportedAstroImage {
  const dv = new DataView(buffer);
  if (dv.byteLength < 8) throw new Error("Invalid TIFF file");
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1));
  const le = magic === "II";
  if (!le && magic !== "MM") throw new Error("Invalid TIFF byte order");
  if (dv.getUint16(2, le) !== 42) throw new Error("Unsupported TIFF magic (BigTIFF not supported)");

  const ifdOff = dv.getUint32(4, le);
  const entryCount = dv.getUint16(ifdOff, le);

  const readValues = (type: number, count: number, valOff: number): number[] => {
    const sizes: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 8: 2, 9: 4, 11: 4, 12: 8 };
    const sz = sizes[type] ?? 1;
    const total = sz * count;
    const start = total <= 4 ? valOff : dv.getUint32(valOff, le);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      const p = start + i * sz;
      if (type === 1) out.push(dv.getUint8(p));
      else if (type === 3) out.push(dv.getUint16(p, le));
      else if (type === 4) out.push(dv.getUint32(p, le));
      else if (type === 11) out.push(dv.getFloat32(p, le));
      else if (type === 12) out.push(dv.getFloat64(p, le));
      else out.push(dv.getUint8(p));
    }
    return out;
  };

  let width = 0;
  let height = 0;
  let bitsPerSample = 8;
  let compression = 1;
  let samplesPerPixel = 1;
  let sampleFormat = 1; // 1=uint, 2=int, 3=float
  let planarConfig = 1; // 1=chunky (interleaved), 2=planar
  let stripOffsets: number[] = [];
  let stripByteCounts: number[] = [];
  let rowsPerStrip = 0;
  // Collect ALL Tag 270 ImageDescription entries (tifffile can emit both Astro-TIFF FITS header AND {"shape":...}!)
  const descriptions: string[] = [];

  for (let i = 0; i < entryCount; i++) {
    const base = ifdOff + 2 + i * 12;
    const tag = dv.getUint16(base, le);
    const type = dv.getUint16(base + 2, le);
    const count = dv.getUint32(base + 4, le);
    const valOff = base + 8;

    if (tag === 256) width = readValues(type, 1, valOff)[0]!;
    else if (tag === 257) height = readValues(type, 1, valOff)[0]!;
    else if (tag === 258) bitsPerSample = readValues(type, count, valOff)[0]!;
    else if (tag === 259) compression = readValues(type, 1, valOff)[0]!;
    else if (tag === 270 && type === 2) {
      const start = count <= 4 ? valOff : dv.getUint32(valOff, le);
      descriptions.push(new TextDecoder("ascii").decode(new Uint8Array(buffer, start, Math.max(0, count - 1))));
    } else if (tag === 273) stripOffsets = readValues(type, count, valOff);
    else if (tag === 277) samplesPerPixel = readValues(type, 1, valOff)[0]!;
    else if (tag === 278) rowsPerStrip = readValues(type, 1, valOff)[0]!;
    else if (tag === 279) stripByteCounts = readValues(type, count, valOff);
    else if (tag === 284) planarConfig = readValues(type, 1, valOff)[0]!;
    else if (tag === 339) sampleFormat = readValues(type, 1, valOff)[0]!;
  }

  if (!width || !height) throw new Error("Invalid TIFF dimensions");
  if (compression !== 1)
    throw new Error(`Compressed TIFF (compression=${compression}) not supported — export uncompressed Astro-TIFF or FITS`);
  if (![8, 16, 32].includes(bitsPerSample)) throw new Error(`Unsupported TIFF bit depth (${bitsPerSample})`);
  if (!rowsPerStrip) rowsPerStrip = height;

  const bytesPerSample = bitsPerSample / 8;
  const pixels = width * height;
  const chCount = Math.min(samplesPerPixel, 3);
  const rgba = new Uint8Array(pixels * 4);
  let float16: Uint16Array | undefined;
  let rawPlanes: Uint16Array[] | undefined;
  const isLinear = bitsPerSample > 8;

  if (!isLinear && planarConfig === 1) {
    // Fast direct 8-bit chunky path (avoids allocating 3x Float32Array on huge 4760x3998 Astro-TIFFs!)
    const u8 = new Uint8Array(buffer);
    let row = 0;
    for (let s = 0; s < stripOffsets.length && row < height; s++) {
      let p = stripOffsets[s]!;
      const rowsHere = Math.min(rowsPerStrip, height - row);
      const maxBytes = stripByteCounts[s] ?? rowsHere * width * samplesPerPixel;
      const end = Math.min(p + maxBytes, u8.byteLength);
      for (let r = 0; r < rowsHere && row < height; r++, row++) {
        const dstRow = row * width * 4;
        for (let x = 0; x < width; x++) {
          const d = dstRow + x * 4;
          if (p + samplesPerPixel <= end) {
            const c0 = u8[p]!;
            rgba[d] = c0;
            rgba[d + 1] = samplesPerPixel >= 2 ? u8[p + 1]! : c0;
            rgba[d + 2] = samplesPerPixel >= 3 ? u8[p + 2]! : c0;
            rgba[d + 3] = 255;
          }
          p += samplesPerPixel;
        }
      }
    }
  } else {
    const floats: Float32Array[] = Array.from({ length: chCount }, () => new Float32Array(pixels));
    if (planarConfig === 2) {
      const stripsPerPlane = Math.max(1, Math.ceil(height / rowsPerStrip));
      for (let c = 0; c < chCount; c++) {
        let row = 0;
        for (let s = 0; s < stripsPerPlane && row < height; s++) {
          const si = c * stripsPerPlane + s;
          let p = stripOffsets[si] ?? 0;
          const rowsHere = Math.min(rowsPerStrip, height - row);
          const maxBytes = stripByteCounts[si] ?? rowsHere * width * bytesPerSample;
          const end = Math.min(p + maxBytes, dv.byteLength);
          for (let r = 0; r < rowsHere && row < height; r++, row++) {
            for (let x = 0; x < width; x++) {
              let v = 0;
              if (p + bytesPerSample <= end) {
                if (bitsPerSample === 8) v = dv.getUint8(p);
                else if (bitsPerSample === 16) v = sampleFormat === 2 ? dv.getInt16(p, le) : dv.getUint16(p, le);
                else if (bitsPerSample === 32) v = sampleFormat === 3 ? dv.getFloat32(p, le) : dv.getUint32(p, le);
              }
              floats[c]![row * width + x] = v;
              p += bytesPerSample;
            }
          }
        }
      }
    } else {
      let row = 0;
      for (let s = 0; s < stripOffsets.length && row < height; s++) {
        let p = stripOffsets[s]!;
        const rowsHere = Math.min(rowsPerStrip, height - row);
        const maxBytes = stripByteCounts[s] ?? rowsHere * width * samplesPerPixel * bytesPerSample;
        const end = Math.min(p + maxBytes, dv.byteLength);
        for (let r = 0; r < rowsHere && row < height; r++, row++) {
          for (let x = 0; x < width; x++) {
            const idx = row * width + x;
            for (let c = 0; c < samplesPerPixel; c++) {
              let v = 0;
              if (p + bytesPerSample <= end) {
                if (bitsPerSample === 8) v = dv.getUint8(p);
                else if (bitsPerSample === 16) v = sampleFormat === 2 ? dv.getInt16(p, le) : dv.getUint16(p, le);
                else if (bitsPerSample === 32) v = sampleFormat === 3 ? dv.getFloat32(p, le) : dv.getUint32(p, le);
              }
              if (c < chCount) floats[c]![idx] = v;
              p += bytesPerSample;
            }
          }
        }
      }
    }

    if (!isLinear) {
      const rCh = floats[0]!;
      const gCh = floats[1] ?? rCh;
      const bCh = floats[2] ?? rCh;
      for (let i = 0; i < pixels; i++) {
        rgba[i * 4] = rCh[i]!;
        rgba[i * 4 + 1] = gCh[i]!;
        rgba[i * 4 + 2] = bCh[i]!;
        rgba[i * 4 + 3] = 255;
      }
    } else {
      const planes: Uint16Array[] = [];
      const stretched: Uint8Array[] = [];
      for (let c = 0; c < chCount; c++) {
        const { plane, u8 } = normalizePlaneToHalfTopDown(floats[c]!, width, height, false);
        planes.push(plane);
        stretched.push(u8);
      }
      rawPlanes = planes;
      const mapping: [number, number, number] = chCount >= 3 ? [0, 1, 2] : chCount === 2 ? [0, 1, 0] : [0, 0, 0];
      float16 = composeBandMapping(planes, mapping);
      const rCh = stretched[0]!;
      const gCh = stretched[1] ?? rCh;
      const bCh = stretched[2] ?? rCh;
      for (let i = 0; i < pixels; i++) {
        rgba[i * 4] = rCh[i]!;
        rgba[i * 4 + 1] = gCh[i]!;
        rgba[i * 4 + 2] = bCh[i]!;
        rgba[i * 4 + 3] = 255;
      }
    }
  }

  // Parse Astro-TIFF 1.0 embedded FITS WCS cards across ALL Tag 270 entries
  let parsedWcs: TanWcs | null = null;
  let cards = new Map<string, string>();
  const fitsDesc = descriptions.find((d) => d.includes("CRVAL1")) ?? descriptions.find((d) => d.includes("SIMPLE")) ?? "";
  if (fitsDesc) {
    cards = fitsDesc.includes("\n") ? parseFitsLines(fitsDesc) : parseFitsHeaderCards(fitsDesc);
    parsedWcs = extractWcsFromCards(cards, width, height);
  }

  const wcs =
    parsedWcs ?? buildTanWcs(fallbackView?.raDeg ?? 83.8221, fallbackView?.decDeg ?? -5.3911, fallbackView?.fovDeg ?? 2.0, width, height);
  const exptime = Number(cards.get("EXPTIME") ?? cards.get("EXPOSURE"));

  return {
    name,
    format: "tiff",
    width,
    height,
    channels: samplesPerPixel,
    bitpix: sampleFormat === 3 ? -bitsPerSample : bitsPerSample,
    hasWcs: !!parsedWcs,
    wcs,
    rgba,
    float16,
    rawPlanes,
    isLinear,
    suggestedTint: samplesPerPixel === 1 ? detectMonoFilterTint(name, cards) : undefined,
    objectName: cards.get("OBJECT"),
    telescope: cards.get("TELESCOP"),
    instrument: cards.get("INSTRUME"),
    filter: cards.get("FILTER"),
    origin: cards.get("ORIGIN"),
    dateObs: cards.get("DATE-OBS"),
    exptime: Number.isFinite(exptime) ? exptime : undefined,
  };
}

/** Auto-detects FITS vs Astro-TIFF from magic bytes (or extension) and parses it. */
export function parseAstroFile(
  buffer: ArrayBuffer,
  name: string,
  fallbackView?: { raDeg: number; decDeg: number; fovDeg: number },
): ImportedAstroImage {
  const head = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
  const ascii = String.fromCharCode(...head);
  if (ascii.startsWith("SIMPLE")) return parseFits(buffer, name, fallbackView);
  if (ascii.startsWith("II") || ascii.startsWith("MM")) return parseAstroTiff(buffer, name, fallbackView);
  if (/\.tiff?$/i.test(name)) return parseAstroTiff(buffer, name, fallbackView);
  return parseFits(buffer, name, fallbackView);
}

export { raDecToIcrs };

// Native FITS (.fits/.fit/.fts) and Astro-TIFF (.tif/.tiff) parser with full TAN WCS extraction
// (CRVAL/CRPIX/CDELT/CD/PC/CROTA2 + Astro-TIFF ImageDescription FITS tags) and automatic
// astrophotographic percentile + asinh stretch for 16-bit / float32 / float64 science images.
// Zero external dependencies; works identically in browser and Bun unit tests.

import type { Vec3 } from "../physics";
import { cross } from "../math/vec3";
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
  /** Optional OBJECT header tag */
  objectName?: string;
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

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

/**
 * Extracts a TanWcs from parsed FITS/Astro-TIFF header cards.
 * Supports CD1_1..CD2_2, PC1_1..PC2_2 + CDELT, and CDELT + CROTA2.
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

  const cd11 = num("CD1_1");
  const cd12 = num("CD1_2");
  const cd21 = num("CD2_1");
  const cd22 = num("CD2_2");

  let cdeltDeg: number | null = null;
  let rotRad = 0;

  if (cd11 !== null && cd12 !== null && cd21 !== null && cd22 !== null) {
    const sx = Math.hypot(cd11, cd21);
    const sy = Math.hypot(cd12, cd22);
    cdeltDeg = (sx + sy) / 2;
    // Rotation of +North relative to +Y axis
    rotRad = Math.atan2(cd12, cd22);
  } else {
    const d1 = num("CDELT1");
    const d2 = num("CDELT2");
    if (d1 === null && d2 === null) return null;
    cdeltDeg = Math.abs(d1 ?? d2!);
    const pc12 = num("PC1_2");
    const pc22 = num("PC2_2");
    if (pc12 !== null && pc22 !== null) {
      rotRad = Math.atan2(pc12, pc22);
    } else {
      const crota = num("CROTA2");
      if (crota !== null) rotRad = -crota * D;
    }
  }

  if (!cdeltDeg || cdeltDeg <= 0) return null;
  // Exact inverse of CDELT = (2 * tan(fov/2) / width) * (180 / PI)
  const tanHalfH = (cdeltDeg * D * width) / 2;
  const fovDeg = (2 * Math.atan(tanHalfH)) / D;
  const base = buildTanWcs(raDeg, decDeg, fovDeg, width, height);

  if (Math.abs(rotRad) > 1e-6) {
    const c = Math.cos(rotRad);
    const s = Math.sin(rotRad);
    const east: Vec3 = unit([
      c * base.east[0] - s * base.north[0],
      c * base.east[1] - s * base.north[1],
      c * base.east[2] - s * base.north[2],
    ]);
    const north: Vec3 = unit(cross(base.center, east));
    return { ...base, east, north };
  }
  return base;
}

/**
 * Robust percentile + asinh astrophotographic stretch for linear scientific data.
 * Maps raw float values to [0..255] preserving faint nebulae without blowing out bright cores.
 */
function autoStretchChannel(data: Float32Array): Uint8Array {
  const n = data.length;
  const out = new Uint8Array(n);
  if (n === 0) return out;

  // Subsample up to 16384 finite pixels to compute robust black/white levels fast
  const step = Math.max(1, Math.floor(n / 16384));
  const sample: number[] = [];
  for (let i = 0; i < n; i += step) {
    const v = data[i]!;
    if (Number.isFinite(v)) sample.push(v);
  }
  if (sample.length === 0) return out;
  sample.sort((a, b) => a - b);

  const lo = sample[Math.floor(sample.length * 0.02)]!;
  const hi = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.998))]!;
  const span = hi - lo;
  if (!(span > 1e-12)) return out;

  // Gentle asinh stretch (softening factor a = 8)
  const a = 8.0;
  const denom = Math.asinh(a);
  for (let i = 0; i < n; i++) {
    const v = data[i]!;
    if (!Number.isFinite(v)) continue;
    const norm = Math.max(0, Math.min(1, (v - lo) / span));
    out[i] = Math.round((Math.asinh(norm * a) / denom) * 255);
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
  const readCount = Math.min(channels, 3);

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
  if (bitpix === 8 && bscale === 1 && bzero === 0) {
    // 8-bit pre-stretched FITS (e.g. CDS HiPS2FITS RGB/RGBA): copy directly with vertical flip (FITS bottom-up -> top-down)
    for (let y = 0; y < height; y++) {
      const srcY = height - 1 - y;
      for (let x = 0; x < width; x++) {
        const srcIdx = srcY * width + x;
        const dstIdx = (y * width + x) * 4;
        const r = readSample(srcIdx);
        const g = readCount >= 2 ? readSample(planeBytes + srcIdx) : r;
        const b = readCount >= 3 ? readSample(2 * planeBytes + srcIdx) : r;
        rgba[dstIdx] = r;
        rgba[dstIdx + 1] = g;
        rgba[dstIdx + 2] = b;
        rgba[dstIdx + 3] = 255;
      }
    }
  } else {
    // Linear scientific FITS (16/32/-32/-64): read each plane & apply astrophotographic auto-stretch
    const stretched: Uint8Array[] = [];
    for (let c = 0; c < readCount; c++) {
      const f = new Float32Array(planePixels);
      const baseOff = c * planeBytes;
      for (let i = 0; i < planePixels; i++) f[i] = readSample(baseOff + i * bytesPerSample);
      stretched.push(autoStretchChannel(f));
    }
    const rCh = stretched[0]!;
    const gCh = stretched[1] ?? rCh;
    const bCh = stretched[2] ?? rCh;
    for (let y = 0; y < height; y++) {
      const srcY = height - 1 - y;
      for (let x = 0; x < width; x++) {
        const srcIdx = srcY * width + x;
        const dstIdx = (y * width + x) * 4;
        rgba[dstIdx] = rCh[srcIdx]!;
        rgba[dstIdx + 1] = gCh[srcIdx]!;
        rgba[dstIdx + 2] = bCh[srcIdx]!;
        rgba[dstIdx + 3] = 255;
      }
    }
  }

  const parsedWcs = extractWcsFromCards(cards, width, height);
  const wcs =
    parsedWcs ?? buildTanWcs(fallbackView?.raDeg ?? 83.8221, fallbackView?.decDeg ?? -5.3911, fallbackView?.fovDeg ?? 2.0, width, height);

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
    objectName: cards.get("OBJECT"),
  };
}

/** Parses an uncompressed Astro-TIFF (.tif / .tiff) buffer with optional embedded FITS WCS in ImageDescription (Tag 270). */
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
  let stripOffsets: number[] = [];
  let stripByteCounts: number[] = [];
  let rowsPerStrip = 0;
  let description = "";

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
      description = new TextDecoder("ascii").decode(new Uint8Array(buffer, start, Math.max(0, count - 1)));
    } else if (tag === 273) stripOffsets = readValues(type, count, valOff);
    else if (tag === 277) samplesPerPixel = readValues(type, 1, valOff)[0]!;
    else if (tag === 278) rowsPerStrip = readValues(type, 1, valOff)[0]!;
    else if (tag === 279) stripByteCounts = readValues(type, count, valOff);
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
  const floats: Float32Array[] = Array.from({ length: chCount }, () => new Float32Array(pixels));

  let row = 0;
  for (let s = 0; s < stripOffsets.length && row < height; s++) {
    const off = stripOffsets[s]!;
    const rowsHere = Math.min(rowsPerStrip, height - row);
    const maxBytes = stripByteCounts[s] ?? rowsHere * width * samplesPerPixel * bytesPerSample;
    let p = off;
    const end = off + maxBytes;
    for (let r = 0; r < rowsHere && row < height; r++, row++) {
      for (let x = 0; x < width; x++) {
        const idx = row * width + x;
        for (let c = 0; c < samplesPerPixel; c++) {
          let v = 0;
          if (p + bytesPerSample <= end && p + bytesPerSample <= dv.byteLength) {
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

  const rgba = new Uint8Array(pixels * 4);
  if (bitsPerSample === 8) {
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
    const stretched = floats.map((f) => autoStretchChannel(f));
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

  // Parse Astro-TIFF embedded FITS WCS cards in Tag 270 ImageDescription (if present)
  let parsedWcs: TanWcs | null = null;
  let objectName: string | undefined;
  if (description.includes("CRVAL1")) {
    let cards: Map<string, string>;
    if (description.includes("\n")) {
      cards = new Map<string, string>();
      for (const rawLine of description.split(/\r?\n/)) {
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
    } else {
      cards = parseFitsHeaderCards(description);
    }
    parsedWcs = extractWcsFromCards(cards, width, height);
    objectName = cards.get("OBJECT");
  }

  const wcs =
    parsedWcs ?? buildTanWcs(fallbackView?.raDeg ?? 83.8221, fallbackView?.decDeg ?? -5.3911, fallbackView?.fovDeg ?? 2.0, width, height);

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
    objectName,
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

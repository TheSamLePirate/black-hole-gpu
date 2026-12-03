// Cloud-Optimized GeoTIFF (BigTIFF) range reader & EPSG:2169 (LUREF) reprojector (PLAN-LUXEMBOURG-AAA LU-3).
// Reads only the 32 KB BigTIFF header + IFD chain, lazily fetches tiny slices of TileOffsets / TileByteCounts
// (never loading the 9.2 MB full-level tables), decodes TIFF 6.0 LZW Float64/Float32 tiles, and reprojects
// WGS84 <-> EPSG:2169 (Luxembourg TM) to feed HLOD silhouettes (I6, z 11–13) and real LiDAR 2024 canopy (z 14).

const D = Math.PI / 180;

// ---- EPSG:2169 (LUREF / Luxembourg TM) from WGS84 ----
// WGS84 ellipsoid
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;

// International 1924 (Hayford) ellipsoid (LUREF)
const INTL_A = 6378388.0;
const INTL_F = 1 / 297.0;
const INTL_E2 = 2 * INTL_F - INTL_F * INTL_F;
const INTL_EP2 = INTL_E2 / (1 - INTL_E2);

// EPSG:15926 (LUREF -> WGS84) Helmert 7-parameter transform (Position Vector convention), inverted for WGS84 -> LUREF
const H_DX = 189.6806;
const H_DY = -18.3463;
const H_DZ = 42.7695;
const SEC = Math.PI / (180 * 3600);
const H_RX = 0.33746 * SEC;
const H_RY = 3.09264 * SEC;
const H_RZ = -2.53861 * SEC;
const H_S = 1 - 0.4598e-6;

// Luxembourg TM parameters (EPSG:2169)
const TM_LAT0 = (49 + 50 / 60) * D;
const TM_LON0 = (6 + 10 / 60) * D;
const TM_E0 = 80000.0;
const TM_N0 = 100000.0;

function meridianArc(phi: number): number {
  const e2 = INTL_E2,
    e4 = e2 * e2,
    e6 = e4 * e2;
  return (
    INTL_A *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  );
}
const TM_M0 = meridianArc(TM_LAT0);

/** Project WGS84 geodetic (lat, lon [°]) to EPSG:2169 (LUREF / Luxembourg TM) [Easting, Northing] in metres. */
export function wgs84ToLuref(latDeg: number, lonDeg: number): [number, number] {
  const phiW = latDeg * D,
    lamW = lonDeg * D;
  const sinW = Math.sin(phiW),
    cosW = Math.cos(phiW);
  const nuW = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinW * sinW);
  const xW = nuW * cosW * Math.cos(lamW);
  const yW = nuW * cosW * Math.sin(lamW);
  const zW = nuW * (1 - WGS84_E2) * sinW;

  // Helmert WGS84 -> LUREF (inverse of LUREF -> WGS84)
  const xL = H_S * (xW - H_RZ * yW + H_RY * zW) + H_DX;
  const yL = H_S * (H_RZ * xW + yW - H_RX * zW) + H_DY;
  const zL = H_S * (-H_RY * xW + H_RX * yW + zW) + H_DZ;

  // Cartesian -> geodetic on International 1924 (Bowring / 3 iterations)
  const p = Math.hypot(xL, yL);
  const lam = Math.atan2(yL, xL);
  let phi = Math.atan2(zL, p * (1 - INTL_E2));
  for (let i = 0; i < 3; i++) {
    const s = Math.sin(phi);
    const nu = INTL_A / Math.sqrt(1 - INTL_E2 * s * s);
    phi = Math.atan2(zL + INTL_E2 * nu * s, p);
  }

  // Transverse Mercator (k0 = 1)
  const s = Math.sin(phi),
    c = Math.cos(phi),
    t = s / c;
  const nu = INTL_A / Math.sqrt(1 - INTL_E2 * s * s);
  const eta2 = INTL_EP2 * c * c;
  const A = (lam - TM_LON0) * c;
  const A2 = A * A,
    A3 = A2 * A,
    A4 = A2 * A2,
    A5 = A4 * A,
    A6 = A4 * A2;
  const t2 = t * t,
    t4 = t2 * t2;
  const M = meridianArc(phi);

  const E = TM_E0 + nu * (A + ((1 - t2 + eta2) * A3) / 6 + ((5 - 18 * t2 + t4 + 14 * eta2 - 58 * t2 * eta2) * A5) / 120);
  const N = TM_N0 + (M - TM_M0) + nu * t * (A2 / 2 + ((5 - t2 + 9 * eta2 + 4 * eta2 * eta2) * A4) / 24 + ((61 - 58 * t2 + t4) * A6) / 720);
  return [E, N];
}

/** Inverse projection: EPSG:2169 (LUREF / Luxembourg TM) [Easting, Northing] in metres -> WGS84 geodetic [lat, lon] in degrees. */
export function lurefToWgs84(E: number, N: number): [number, number] {
  let lat = 49.83333333333334 + (N - TM_N0) / 111200;
  let lon = 6.166666666666667 + (E - TM_E0) / (111320 * Math.cos(lat * D));
  for (let i = 0; i < 4; i++) {
    const [e, n] = wgs84ToLuref(lat, lon);
    lat += (N - n) / 111200;
    lon += (E - e) / (111320 * Math.cos(lat * D));
  }
  return [lat, lon];
}

// ---- TIFF 6.0 LZW decoder (MSB-first, early-change = 1) ----
const LZW_CLEAR = 256;
const LZW_EOI = 257;

export function decodeTiffLzw(src: Uint8Array, maxBytes: number): Uint8Array {
  const out = new Uint8Array(maxBytes);
  let outPos = 0;
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);

  let bitPos = 0;
  const totalBits = src.length * 8;
  const readCode = (width: number): number => {
    if (bitPos + width > totalBits) return LZW_EOI;
    const byteIdx = bitPos >> 3;
    const bitOff = bitPos & 7;
    bitPos += width;
    const v = ((src[byteIdx] ?? 0) << 16) | ((src[byteIdx + 1] ?? 0) << 8) | (src[byteIdx + 2] ?? 0);
    return (v >>> (24 - bitOff - width)) & ((1 << width) - 1);
  };

  let nextCode = 258;
  let codeWidth = 9;
  let oldCode = -1;
  let firstByte = 0;

  while (true) {
    const code = readCode(codeWidth);
    if (code === LZW_EOI) break;
    if (code === LZW_CLEAR) {
      nextCode = 258;
      codeWidth = 9;
      oldCode = -1;
      continue;
    }
    let sp = 0;
    let cur = code;
    if (cur >= nextCode) {
      if (oldCode < 0) break;
      stack[sp++] = firstByte;
      cur = oldCode;
    }
    while (cur >= 256) {
      stack[sp++] = suffix[cur]!;
      cur = prefix[cur]!;
      if (sp >= 4096) break;
    }
    firstByte = cur;
    stack[sp++] = cur;
    while (sp > 0 && outPos < maxBytes) out[outPos++] = stack[--sp]!;

    if (oldCode >= 0 && nextCode < 4096) {
      prefix[nextCode] = oldCode;
      suffix[nextCode] = firstByte;
      nextCode++;
      // TIFF LZW early-change: bump width one code earlier than GIF
      if (nextCode === 511) codeWidth = 10;
      else if (nextCode === 1023) codeWidth = 11;
      else if (nextCode === 2047) codeWidth = 12;
    }
    oldCode = code;
  }
  return outPos === maxBytes ? out : out.subarray(0, outPos);
}

// ---- BigTIFF COG range reader ----
export interface CogIfd {
  width: number;
  height: number;
  tileW: number;
  tileH: number;
  tilesX: number;
  tilesY: number;
  bps: number;
  comp: number;
  sampleFormat: number;
  offsetsOff: number;
  offsetsSize: number;
  countsOff: number;
  countsSize: number;
  /** inline single-tile offset/count when tileCount === 1 */
  inlineOffset?: number;
  inlineCount?: number;
  scaleX: number;
  scaleY: number;
  tieX: number;
  tieY: number;
}

export type RangeFetch = (url: string, start: number, end: number, signal?: AbortSignal) => Promise<ArrayBuffer>;

const defaultRangeFetch: RangeFetch = async (url, start, end, signal) => {
  const r = await fetch(url, { headers: { Range: `bytes=${start}-${end}` }, signal });
  if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status} for ${url} [${start}-${end}]`);
  return r.arrayBuffer();
};

const OFFSET_CHUNK = 32;
/** Below this tile count (IFD >= 4: 280..4,480 tiles = 2..36 KB), fetch the IFD offset/count table in one Range request instead of 32-tile chunks. */
const WHOLE_OFFSET_TABLE_MAX = 5000;

export class CogReader {
  ifds: CogIfd[] = [];
  private le = true;
  private initP: Promise<boolean> | null = null;
  private offsetCache = new Map<string, Promise<ArrayBuffer>>();
  private tileCache = new Map<string, Promise<Float32Array | null>>();
  private inflight = 0;
  private waitQ: (() => void)[] = [];
  private nextSlot = 0;

  constructor(
    readonly url: string,
    private rangeFetch: RangeFetch = defaultRangeFetch,
    private opts: { maxTiles?: number; rate?: number; maxInflight?: number } = {},
  ) {}

  private async acquire(): Promise<void> {
    const max = this.opts.maxInflight ?? 6;
    if (this.inflight >= max) await new Promise<void>((r) => this.waitQ.push(r));
    this.inflight++;
    const rate = this.opts.rate ?? 16;
    if (rate > 0) {
      const step = 1000 / rate;
      const now = performance.now();
      const at = Math.max(now, this.nextSlot);
      this.nextSlot = at + step;
      if (at > now) await new Promise((r) => setTimeout(r, at - now));
    }
  }
  private release(): void {
    this.inflight = Math.max(0, this.inflight - 1);
    this.waitQ.shift()?.();
  }

  private async fetchSlice(start: number, end: number, signal?: AbortSignal): Promise<ArrayBuffer> {
    await this.acquire();
    try {
      return await this.rangeFetch(this.url, start, end, signal);
    } finally {
      this.release();
    }
  }

  init(_signal?: AbortSignal): Promise<boolean> {
    if (this.initP) return this.initP;
    this.initP = (async () => {
      try {
        const buf = await this.fetchSlice(0, 32767);
        const dv = new DataView(buf);
        const le = dv.getUint16(0, false) === 0x4949;
        this.le = le;
        const ver = dv.getUint16(2, le);
        if (ver !== 43) return false; // BigTIFF only
        let ifdOff = Number(dv.getBigUint64(8, le));
        let rootScaleX = 0.5,
          rootScaleY = 0.5,
          rootTieX = 0,
          rootTieY = 0,
          rootW = 0,
          rootH = 0;
        const out: CogIfd[] = [];
        while (ifdOff > 0 && ifdOff < buf.byteLength - 8 && out.length < 16) {
          const cnt = Number(dv.getBigUint64(ifdOff, le));
          let pos = ifdOff + 8;
          let width = 0,
            height = 0,
            tileW = 128,
            tileH = 128,
            bps = 64,
            comp = 1,
            sampleFormat = 3;
          let offsetsOff = 0,
            offsetsSize = 8,
            countsOff = 0,
            countsSize = 8,
            tileCount = 0;
          const elemBytes = (t: number) => (t === 3 ? 2 : t === 4 ? 4 : 8);
          let scaleX = 0,
            scaleY = 0,
            tieX = 0,
            tieY = 0;
          for (let i = 0; i < cnt; i++) {
            const tag = dv.getUint16(pos, le);
            const type = dv.getUint16(pos + 2, le);
            const count = Number(dv.getBigUint64(pos + 4, le));
            const val64 = Number(dv.getBigUint64(pos + 12, le));
            const val32 = dv.getUint32(pos + 12, le);
            const val16 = dv.getUint16(pos + 12, le);
            if (tag === 256) width = type === 3 ? val16 : val32;
            else if (tag === 257) height = type === 3 ? val16 : val32;
            else if (tag === 258) bps = val16;
            else if (tag === 259) comp = val16;
            else if (tag === 322) tileW = type === 3 ? val16 : val32;
            else if (tag === 323) tileH = type === 3 ? val16 : val32;
            else if (tag === 324) {
              tileCount = count;
              offsetsSize = elemBytes(type);
              offsetsOff = count === 1 && offsetsSize === 4 ? val32 : val64;
            } else if (tag === 325) {
              countsSize = elemBytes(type);
              countsOff = count === 1 && countsSize === 4 ? val32 : count === 1 && countsSize === 2 ? val16 : val64;
            } else if (tag === 339) sampleFormat = val16;
            else if (tag === 33550 && val64 + 16 <= buf.byteLength) {
              scaleX = dv.getFloat64(val64, le);
              scaleY = dv.getFloat64(val64 + 8, le);
            } else if (tag === 33922 && val64 + 40 <= buf.byteLength) {
              tieX = dv.getFloat64(val64 + 24, le);
              tieY = dv.getFloat64(val64 + 32, le);
            }
            pos += 20;
          }
          const nextOff = Number(dv.getBigUint64(pos, le));
          if (out.length === 0) {
            rootScaleX = scaleX;
            rootScaleY = scaleY;
            rootTieX = tieX;
            rootTieY = tieY;
            rootW = width;
            rootH = height;
          } else {
            scaleX = (rootScaleX * rootW) / width;
            scaleY = (rootScaleY * rootH) / height;
            tieX = rootTieX;
            tieY = rootTieY;
          }
          out.push({
            width,
            height,
            tileW,
            tileH,
            tilesX: Math.ceil(width / tileW),
            tilesY: Math.ceil(height / tileH),
            bps,
            comp,
            sampleFormat,
            offsetsOff,
            offsetsSize,
            countsOff,
            countsSize,
            inlineOffset: tileCount === 1 ? offsetsOff : undefined,
            inlineCount: tileCount === 1 ? countsOff : undefined,
            scaleX,
            scaleY,
            tieX,
            tieY,
          });
          ifdOff = nextOff;
        }
        this.ifds = out;
        return out.length > 0;
      } catch {
        this.initP = null;
        return false;
      }
    })();
    return this.initP;
  }

  private async tileSpan(ifdIdx: number, tileIdx: number, signal?: AbortSignal): Promise<[number, number]> {
    const ifd = this.ifds[ifdIdx]!;
    if (ifd.inlineOffset !== undefined && ifd.inlineCount !== undefined) return [ifd.inlineOffset, ifd.inlineCount];
    const total = ifd.tilesX * ifd.tilesY;
    const chunkSize = total <= WHOLE_OFFSET_TABLE_MAX ? total : OFFSET_CHUNK;
    const chunk = Math.floor(tileIdx / chunkSize);
    const i0 = chunk * chunkSize;
    const count = Math.min(chunkSize, total - i0);
    const getChunk = (kind: "o" | "c", baseOff: number, elemSize: number) => {
      const k = `${ifdIdx}/${kind}/${chunk}`;
      let p = this.offsetCache.get(k);
      if (!p) {
        p = this.fetchSlice(baseOff + i0 * elemSize, baseOff + (i0 + count) * elemSize - 1, signal);
        p.catch(() => this.offsetCache.delete(k));
        this.offsetCache.set(k, p);
        if (this.offsetCache.size > 256) this.offsetCache.delete(this.offsetCache.keys().next().value!);
      }
      return p;
    };
    const readAt = (buf: ArrayBuffer, idx: number, elemSize: number) => {
      const dv = new DataView(buf);
      return elemSize === 2
        ? dv.getUint16(idx * 2, this.le)
        : elemSize === 4
          ? dv.getUint32(idx * 4, this.le)
          : Number(dv.getBigUint64(idx * 8, this.le));
    };
    const [offs, cnts] = await Promise.all([getChunk("o", ifd.offsetsOff, ifd.offsetsSize), getChunk("c", ifd.countsOff, ifd.countsSize)]);
    return [readAt(offs, tileIdx - i0, ifd.offsetsSize), readAt(cnts, tileIdx - i0, ifd.countsSize)];
  }

  readTile(ifdIdx: number, tx: number, ty: number, signal?: AbortSignal): Promise<Float32Array | null> {
    const ifd = this.ifds[ifdIdx];
    if (!ifd || tx < 0 || ty < 0 || tx >= ifd.tilesX || ty >= ifd.tilesY) return Promise.resolve(null);
    const key = `${ifdIdx}/${tx}/${ty}`;
    let p = this.tileCache.get(key);
    if (p) {
      this.tileCache.delete(key);
      this.tileCache.set(key, p);
      return p;
    }
    p = (async () => {
      try {
        const tileIdx = ty * ifd.tilesX + tx;
        const [off, len] = await this.tileSpan(ifdIdx, tileIdx, signal);
        if (!off || !len) return null;
        const raw = new Uint8Array(await this.fetchSlice(off, off + len - 1, signal));
        const pxCount = ifd.tileW * ifd.tileH;
        const bytesPerSample = ifd.bps >> 3;
        const expected = pxCount * bytesPerSample;
        const decoded = ifd.comp === 5 ? decodeTiffLzw(raw, expected) : raw;
        if (decoded.byteLength < expected) return null;
        const dv = new DataView(decoded.buffer, decoded.byteOffset, decoded.byteLength);
        const out = new Float32Array(pxCount);
        for (let i = 0; i < pxCount; i++) {
          const v = bytesPerSample === 8 ? dv.getFloat64(i * 8, this.le) : dv.getFloat32(i * 4, this.le);
          out[i] = Number.isFinite(v) && v > -1000 && v < 9000 ? v : Number.NaN;
        }
        return out;
      } catch {
        return null;
      }
    })();
    p.then(
      (v) => void (v || this.tileCache.delete(key)),
      () => this.tileCache.delete(key),
    );
    this.tileCache.set(key, p);
    const maxTiles = this.opts.maxTiles ?? 96;
    while (this.tileCache.size > maxTiles) this.tileCache.delete(this.tileCache.keys().next().value!);
    return p;
  }

  /** Read a single pixel (ix, iy) from IFD `ifdIdx`, returning NaN if out of bounds or nodata. */
  private async readPixel(ifdIdx: number, ix: number, iy: number, signal?: AbortSignal): Promise<number> {
    const ifd = this.ifds[ifdIdx];
    if (!ifd || ix < 0 || iy < 0 || ix >= ifd.width || iy >= ifd.height) return Number.NaN;
    const tx = Math.floor(ix / ifd.tileW),
      ty = Math.floor(iy / ifd.tileH);
    const t = await this.readTile(ifdIdx, tx, ty, signal);
    if (!t) return Number.NaN;
    return t[(iy - ty * ifd.tileH) * ifd.tileW + (ix - tx * ifd.tileW)]!;
  }

  /** Sample a single WGS84 point [°] at the given IFD index (true bilinear interpolation, GeoTIFF PixelIsArea centers). */
  async samplePoint(lat: number, lon: number, ifdIdx: number, signal?: AbortSignal): Promise<number> {
    if (!(await this.init(signal))) return Number.NaN;
    const ifd = this.ifds[ifdIdx];
    if (!ifd) return Number.NaN;
    const [E, N] = wgs84ToLuref(lat, lon);
    const px = (E - ifd.tieX) / ifd.scaleX - 0.5;
    const py = (ifd.tieY - N) / ifd.scaleY - 0.5;
    if (px < -0.5 || py < -0.5 || px > ifd.width - 0.5 || py > ifd.height - 0.5) return Number.NaN;
    const x0 = Math.max(0, Math.min(ifd.width - 1, Math.floor(px)));
    const y0 = Math.max(0, Math.min(ifd.height - 1, Math.floor(py)));
    const x1 = Math.min(ifd.width - 1, x0 + 1);
    const y1 = Math.min(ifd.height - 1, y0 + 1);
    const fx = Math.max(0, Math.min(1, px - x0));
    const fy = Math.max(0, Math.min(1, py - y0));
    const [v00, v10, v01, v11] = await Promise.all([
      this.readPixel(ifdIdx, x0, y0, signal),
      this.readPixel(ifdIdx, x1, y0, signal),
      this.readPixel(ifdIdx, x0, y1, signal),
      this.readPixel(ifdIdx, x1, y1, signal),
    ]);
    const ws = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
    const vs = [v00, v10, v01, v11];
    let sum = 0,
      wSum = 0;
    for (let k = 0; k < 4; k++) {
      if (Number.isFinite(vs[k])) {
        sum += vs[k]! * ws[k]!;
        wSum += ws[k]!;
      }
    }
    return wSum > 0 ? sum / wSum : Number.NaN;
  }

  /** Sample an n × n Web Mercator tile (z, x, y; row 0 north) from the given IFD index. */
  async sampleWebMercator(z: number, x: number, y: number, n: number, ifdIdx: number, signal?: AbortSignal): Promise<Float32Array | null> {
    if (!(await this.init(signal))) return null;
    const ifd = this.ifds[ifdIdx];
    if (!ifd) return null;
    const tiles = 2 ** z;
    const latAt = (ty: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / tiles))) / D;
    const west = (x / tiles) * 360 - 180;
    const east = ((x + 1) / tiles) * 360 - 180;
    const north = latAt(y);
    const south = latAt(y + 1);

    // Project the four corners to find overlapping COG tiles
    const corners = [wgs84ToLuref(north, west), wgs84ToLuref(north, east), wgs84ToLuref(south, west), wgs84ToLuref(south, east)];
    let minE = Infinity,
      maxE = -Infinity,
      minN = Infinity,
      maxN = -Infinity;
    for (const [e, nn] of corners) {
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
      if (nn < minN) minN = nn;
      if (nn > maxN) maxN = nn;
    }
    const tx0 = Math.max(0, Math.floor((minE - ifd.tieX) / ifd.scaleX / ifd.tileW));
    const tx1 = Math.min(ifd.tilesX - 1, Math.floor((maxE - ifd.tieX) / ifd.scaleX / ifd.tileW));
    const ty0 = Math.max(0, Math.floor((ifd.tieY - maxN) / ifd.scaleY / ifd.tileH));
    const ty1 = Math.min(ifd.tilesY - 1, Math.floor((ifd.tieY - minN) / ifd.scaleY / ifd.tileH));
    if (tx0 > tx1 || ty0 > ty1) return null;

    // Fetch all overlapping tiles in parallel
    const needed: [number, number][] = [];
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) needed.push([tx, ty]);
    const loaded = await Promise.all(needed.map(([tx, ty]) => this.readTile(ifdIdx, tx, ty, signal)));
    const gridMap = new Map<number, Float32Array>();
    for (let k = 0; k < needed.length; k++) {
      const g = loaded[k];
      if (g) gridMap.set(needed[k]![1] * ifd.tilesX + needed[k]![0], g);
    }
    if (!gridMap.size) return null;

    const out = new Float32Array(n * n).fill(Number.NaN);
    let any = false;
    // Precompute a (G+1)×(G+1) grid of (px, py) = LUREF pixel coordinates and bilinearly interpolate across each
    // tile (~10x faster than 65k-262k Transverse Mercator trig calls); fall back to exact wgs84ToLuref within
    // 2e-3 px of an integer boundary so nearest-pixel selection stays bit-exact (0.000 m max diff).
    const G = 16;
    const G1 = G + 1;
    const gX = new Float64Array(G1 * G1);
    const gY = new Float64Array(G1 * G1);
    const invScaleX = 1 / ifd.scaleX;
    const invScaleY = 1 / ifd.scaleY;
    for (let gj = 0; gj <= G; gj++) {
      const la = latAt(y + gj / G);
      for (let gi = 0; gi <= G; gi++) {
        const lo = west + (gi / G) * (east - west);
        const [E, N] = wgs84ToLuref(la, lo);
        gX[gj * G1 + gi] = (E - ifd.tieX) * invScaleX;
        gY[gj * G1 + gi] = (ifd.tieY - N) * invScaleY;
      }
    }
    const invN = G / n;
    const dLon = east - west;
    const tileW = ifd.tileW,
      tileH = ifd.tileH,
      tilesX = ifd.tilesX,
      ifdW = ifd.width,
      ifdH = ifd.height;
    for (let j = 0; j < n; j++) {
      const fyFull = (j + 0.5) * invN;
      const gj = fyFull < G ? fyFull | 0 : G - 1;
      const fy = fyFull - gj;
      const r0 = gj * G1,
        r1 = r0 + G1;
      const omFy = 1 - fy;
      let laCache = Number.NaN;
      for (let i = 0; i < n; i++) {
        const fxFull = (i + 0.5) * invN;
        const gi = fxFull < G ? fxFull | 0 : G - 1;
        const fx = fxFull - gi;
        const omFx = 1 - fx;
        const w00 = omFx * omFy,
          w10 = fx * omFy,
          w01 = omFx * fy,
          w11 = fx * fy;
        let px = w00 * gX[r0 + gi]! + w10 * gX[r0 + gi + 1]! + w01 * gX[r1 + gi]! + w11 * gX[r1 + gi + 1]!;
        let py = w00 * gY[r0 + gi]! + w10 * gY[r0 + gi + 1]! + w01 * gY[r1 + gi]! + w11 * gY[r1 + gi + 1]!;
        if (Math.abs(px - Math.round(px)) < 2e-3 || Math.abs(py - Math.round(py)) < 2e-3) {
          if (Number.isNaN(laCache)) laCache = latAt(y + (j + 0.5) / n);
          const [E, N] = wgs84ToLuref(laCache, west + ((i + 0.5) / n) * dLon);
          px = (E - ifd.tieX) * invScaleX;
          py = (ifd.tieY - N) * invScaleY;
        }
        const ix = Math.floor(px),
          iy = Math.floor(py);
        if (ix < 0 || iy < 0 || ix >= ifdW || iy >= ifdH) continue;
        const tx = Math.floor(ix / tileW),
          ty = Math.floor(iy / tileH);
        const t = gridMap.get(ty * tilesX + tx);
        if (!t) continue;
        const v = t[(iy - ty * tileH) * tileW + (ix - tx * tileW)]!;
        if (Number.isFinite(v)) {
          out[j * n + i] = v;
          any = true;
        }
      }
    }
    return any ? out : null;
  }
}

// ---- ACT Luxembourg 2024 MNT / MNS COGs ----
export const LUX_MNT_COG_URL =
  "https://download.data.public.lu/resources/bd-l-lidar2024-releve-3d-du-territoire-luxembourgeois/20241223-093912/MNT_Lidar2024.tif";
export const LUX_MNS_COG_URL =
  "https://download.data.public.lu/resources/bd-l-lidar2024-releve-3d-du-territoire-luxembourgeois/20241223-093912/MNS_Lidar2024.tif";

export const luxMntCog = new CogReader(LUX_MNT_COG_URL, defaultRangeFetch, { maxTiles: 96, rate: 16, maxInflight: 6 });
export const luxMnsCog = new CogReader(LUX_MNS_COG_URL, defaultRangeFetch, { maxTiles: 96, rate: 16, maxInflight: 6 });

/** IFD overview level for HLOD overground (z 11 -> IFD 6 (32 m), z 12 -> IFD 5 (16 m), z 13 -> IFD 4 (8 m)) */
export function luxHlodIfd(z: number): number {
  return Math.max(4, Math.min(6, 17 - z));
}

/** Dedicated worker client for browser HLOD COG decoding (measured pure CPU on M1 Max: ~10–18 ms/tile after 17×17 LUREF grid; ~35–106 ms before). */
let cogWorker: Worker | null = null;
let cogWorkerBroken = false;
let cogReqId = 0;
const cogPending = new Map<number, (v: Float32Array | null) => void>();

function getCogWorker(): Worker | null {
  if (cogWorkerBroken || typeof Worker === "undefined" || typeof location === "undefined" || !/^https?:/.test(location.protocol)) {
    return null;
  }
  if (!cogWorker) {
    try {
      cogWorker = new Worker(new URL("lux-cog-worker.js", location.href), { type: "module" });
      cogWorker.onmessage = (ev: MessageEvent<{ id: number; grid: Float32Array | null }>) => {
        const resolve = cogPending.get(ev.data.id);
        if (resolve) {
          cogPending.delete(ev.data.id);
          resolve(ev.data.grid);
        }
      };
      cogWorker.onerror = () => {
        cogWorkerBroken = true;
        cogWorker?.terminate();
        cogWorker = null;
        for (const r of cogPending.values()) r(null);
        cogPending.clear();
      };
    } catch {
      cogWorkerBroken = true;
      return null;
    }
  }
  return cogWorker;
}

/** Sample Luxembourg 2024 surface (MNS) for HLOD overground over a Web Mercator tile (z 11–13); runs in lux-cog-worker.js in browser. */
export async function luxSurfaceTile(z: number, x: number, y: number, n: number, signal?: AbortSignal): Promise<Float32Array | null> {
  if (signal?.aborted) return null;
  const w = getCogWorker();
  if (!w) return luxMnsCog.sampleWebMercator(z, x, y, n, luxHlodIfd(z), signal);
  const id = ++cogReqId;
  return new Promise<Float32Array | null>((resolve) => {
    const onAbort = () => {
      if (cogPending.delete(id)) {
        w.postMessage({ id, kind: "abort" });
        resolve(null);
      }
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    cogPending.set(id, (grid) => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve(grid);
    });
    w.postMessage({ id, kind: "surface", z, x, y, n });
  });
}

/** Sample Luxembourg 2024 canopy height (MNS - MNT) over a Web Mercator tile (z 14 blocks: IFD 2 = 2 m near, IFD 3 = 4 m far). */
export async function luxCanopyTile(
  z: number,
  x: number,
  y: number,
  n: number,
  ifdIdx: number,
  signal?: AbortSignal,
): Promise<Float32Array | null> {
  const [mns, mnt] = await Promise.all([
    luxMnsCog.sampleWebMercator(z, x, y, n, ifdIdx, signal),
    luxMntCog.sampleWebMercator(z, x, y, n, ifdIdx, signal),
  ]);
  if (!mns || !mnt) return null;
  const out = new Float32Array(n * n);
  let any = false;
  for (let i = 0; i < out.length; i++) {
    const s = mns[i]!,
      g = mnt[i]!;
    if (Number.isFinite(s) && Number.isFinite(g)) {
      out[i] = Math.max(0, s - g);
      any = true;
    } else out[i] = Number.NaN;
  }
  return any ? out : null;
}

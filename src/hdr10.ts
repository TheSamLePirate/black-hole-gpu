// HDR10 frames out of the game's extended-range image (PLAN-VIDEOS-PROMO PV6 — the promo films in HDR, Sam 3 Dec 2026): the display
// pass's rgba16float output as the HDR canvas receives it — extended sRGB, its curve continued past 1, 1 = SDR white (display.wgsl
// srgbEncode over hdrMap) — read back (renderer.exportHDR), the page's 2D overlays laid over it at SDR white, brought to the film's
// size, then to BT.2020 primaries and the PQ curve (SMPTE ST 2084) on 16 bits a channel: ffmpeg's rgb48le, encoded HEVC Main 10.
//
// SDR white at 203 cd/m² (ITU-R BT.2408's reference white for graphics and diffuse white in PQ).

/** cd/m² of the game's 1.0 (SDR white) — ITU-R BT.2408 */
export const SDR_WHITE_NITS = 203;

const M1 = 2610 / 16384;
const M2 = (2523 / 4096) * 128;
const C1 = 3424 / 4096;
const C2 = (2413 / 4096) * 32;
const C3 = (2392 / 4096) * 32;

/** PQ's signal (0…1) for a luminance [cd/m²] (SMPTE ST 2084, 10 000 cd/m² at 1). */
export function pqEncode(nits: number): number {
  const y = Math.min(Math.max(nits / 10000, 0), 1);
  const p = y ** M1;
  return ((C1 + C2 * p) / (1 + C3 * p)) ** M2;
}

/** A luminance [cd/m²] from PQ's signal. */
export function pqDecode(e: number): number {
  const p = Math.min(Math.max(e, 0), 1) ** (1 / M2);
  return 10000 * (Math.max(p - C1, 0) / (C2 - C3 * p)) ** (1 / M1);
}

/** sRGB's curve undone, continued past 1 (the HDR canvas's extended sRGB). */
export function srgbDecodeExt(v: number): number {
  const a = Math.abs(v);
  const l = a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4;
  return v < 0 ? -l : l;
}

/** BT.709 → BT.2020 primaries, linear light (ITU-R BT.2087) — the HDR trailer's SDR pieces too (scripts/promo-cut.ts sdrPqCube) */
export const M709_2020 = [0.627404, 0.329283, 0.043313, 0.069097, 0.919541, 0.011362, 0.016391, 0.088013, 0.895595] as const;

const HALF = (() => {
  // (every half float's value, decoded once: a frame's 2 to 8 million pixels read through a table)
  const t = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1;
    const e = (h >> 10) & 0x1f;
    const m = h & 0x3ff;
    t[h] = e === 0 ? s * 2 ** -14 * (m / 1024) : e === 31 ? (m ? 0 : s * 65504) : s * 2 ** (e - 15) * (1 + m / 1024);
  }
  return t;
})();

/** each half's linear light, never below 0 (a film's 1080p frame took 6 million powers here: the table is exact) */
const HALF_LINEAR = HALF.map((v) => Math.max(srgbDecodeExt(v), 0));

const SRGB8 = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) t[i] = srgbDecodeExt(i / 255);
  return t;
})();

// PQ on 16 bits, read through a table: a float's own bits (its exponent and 11 bits of its mantissa) the index, linear between two — within one
// step of 65 535 of the powers (tests/hdr10.test.ts), 12 million powers a 1080p frame spared. From 2^-20 cd/m² to 10 000.
const PQ_F = new Float32Array(1);
const PQ_I = new Uint32Array(PQ_F.buffer);
const PQ_LOW = (127 - 20) << 11;
const PQ16 = (() => {
  const t = new Float32Array(((127 + 14) << 11) - PQ_LOW + 2);
  for (let i = 0; i < t.length; i++) {
    PQ_I[0] = (i + PQ_LOW) << 12;
    t[i] = pqEncode(PQ_F[0]!) * 65535;
  }
  return t;
})();

/** PQ's signal on 16 bits (0…65 535) for a luminance [cd/m²], by the table. */
export function pq16(nits: number): number {
  if (!(nits > 2 ** -20)) return 0;
  PQ_F[0] = nits < 10000 ? nits : 10000;
  const b = PQ_I[0]!;
  const i = (b >>> 12) - PQ_LOW;
  const a = PQ16[i]!;
  return Math.round(a + (PQ16[i + 1]! - a) * ((b & 0xfff) / 4096));
}

export interface Hdr10Frame {
  /** rgb48le: R, G, B each 0…65535 (PQ, BT.2020), row after row */
  data: Uint16Array;
  width: number;
  height: number;
  /** the frame's brightest pixel [cd/m²] (its largest channel) — MaxCLL's */
  maxNits: number;
  /** the frame's mean luminance [cd/m²] — MaxFALL's, a black frame's 0 */
  meanNits: number;
}

/**
 * The display's extended-sRGB image (`half`: rgba16float, `w` × `h`) → an HDR10 frame `outW` × `outH`: the overlay (`ui`: RGBA8 sRGB,
 * not premultiplied, `w` × `h`; null: none) laid over at SDR white, then the image brought to the film's size — an area mean when it
 * shrinks (a pixel ratio above 1: what the browser's compositor averages), bilinear when it grows —, BT.2020, PQ.
 */
export function hdr10Frame(
  half: Uint16Array,
  w: number,
  h: number,
  outW: number,
  outH: number,
  ui: Uint8ClampedArray | Uint8Array | null = null,
  white = SDR_WHITE_NITS,
): Hdr10Frame {
  // (the source in linear light, BT.709, 1 = SDR white — the overlay over it)
  const lin = new Float32Array(w * h * 3);
  for (let i = 0, n = w * h; i < n; i++) {
    let r = HALF_LINEAR[half[i * 4]!]!;
    let g = HALF_LINEAR[half[i * 4 + 1]!]!;
    let b = HALF_LINEAR[half[i * 4 + 2]!]!;
    if (ui) {
      const a = ui[i * 4 + 3]! / 255;
      if (a > 0) {
        r = r * (1 - a) + SRGB8[ui[i * 4]!]! * a;
        g = g * (1 - a) + SRGB8[ui[i * 4 + 1]!]! * a;
        b = b * (1 - a) + SRGB8[ui[i * 4 + 2]!]! * a;
      }
    }
    lin[i * 3] = r;
    lin[i * 3 + 1] = g;
    lin[i * 3 + 2] = b;
  }
  const img = w === outW && h === outH ? lin : resample(lin, w, h, outW, outH);
  const data = new Uint16Array(outW * outH * 3);
  let maxNits = 0;
  let sum = 0;
  const M = M709_2020;
  for (let i = 0, n = outW * outH; i < n; i++) {
    const r = img[i * 3]!,
      g = img[i * 3 + 1]!,
      b = img[i * 3 + 2]!;
    const R = (M[0] * r + M[1] * g + M[2] * b) * white;
    const G = (M[3] * r + M[4] * g + M[5] * b) * white;
    const B = (M[6] * r + M[7] * g + M[8] * b) * white;
    const top = Math.max(R, G, B);
    if (top > maxNits) maxNits = top;
    sum += 0.2627 * R + 0.678 * G + 0.0593 * B;
    data[i * 3] = pq16(R);
    data[i * 3 + 1] = pq16(G);
    data[i * 3 + 2] = pq16(B);
  }
  return { data, width: outW, height: outH, maxNits, meanNits: sum / (outW * outH) };
}

/** A linear RGB image (3 floats a pixel) at another size: an area mean when it shrinks, bilinear when it grows (by axis). */
export function resample(src: Float32Array, w: number, h: number, W: number, H: number): Float32Array {
  const rows = axis(w, W);
  const cols = axis(h, H);
  // (by rows first, then columns: each a list of source taps and weights for each output pixel)
  const mid = new Float32Array(W * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < W; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (const [k, wt] of rows[x]!) {
        const j = (y * w + k) * 3;
        r += src[j]! * wt;
        g += src[j + 1]! * wt;
        b += src[j + 2]! * wt;
      }
      const o = (y * W + x) * 3;
      mid[o] = r;
      mid[o + 1] = g;
      mid[o + 2] = b;
    }
  const out = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (const [k, wt] of cols[y]!) {
        const j = (k * W + x) * 3;
        r += mid[j]! * wt;
        g += mid[j + 1]! * wt;
        b += mid[j + 2]! * wt;
      }
      const o = (y * W + x) * 3;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
    }
  return out;
}

/** each output pixel's source taps along an axis of n → N pixels: their index and weight (summing to 1) */
function axis(n: number, N: number): [number, number][][] {
  const k = n / N;
  const out: [number, number][][] = [];
  for (let i = 0; i < N; i++) {
    if (k >= 1) {
      // (the source pixels the output one covers, each by its covered share)
      const a = i * k,
        b = (i + 1) * k;
      const taps: [number, number][] = [];
      for (let s = Math.floor(a); s < Math.min(Math.ceil(b), n); s++) taps.push([s, (Math.min(b, s + 1) - Math.max(a, s)) / k]);
      out.push(taps);
    } else {
      const c = Math.min(Math.max((i + 0.5) * k - 0.5, 0), n - 1);
      const s = Math.floor(c),
        f = c - s;
      out.push(
        f > 0 && s + 1 < n
          ? [
              [s, 1 - f],
              [s + 1, f],
            ]
          : [[s, 1]],
      );
    }
  }
  return out;
}

/** x265's HDR10 parameters for a film whose brightest pixel is at most `peakNits` (the display's own bound: hdrPeak × SDR white — the
 *  film streamed to the encoder, its measured light known only at its end) and brightest frame's mean `fallNits` (0: not given); the
 *  mastering display taken as BT.2020's primaries, D65, 0.0001 to `peakNits` cd/m². */
export function x265Hdr10Params(peakNits: number, fallNits = 0): string {
  const L = Math.max(1, Math.round(peakNits));
  return [
    "colorprim=bt2020",
    "transfer=smpte2084",
    "colormatrix=bt2020nc",
    "range=limited",
    "hdr10=1",
    "hdr10-opt=1",
    "repeat-headers=1",
    `master-display=G(8500,39850)B(6550,2300)R(35400,14600)WP(15635,16450)L(${L * 10000},1)`,
    `max-cll=${L},${Math.max(0, Math.round(fallNits))}`,
  ].join(":");
}

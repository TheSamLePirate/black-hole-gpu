// PLAN-REGLAGES-MACHINES RM3 (Sam's D2, D24 — 16 Dec 2026): the quality probes' measures, in TypeScript (Q4: portable, no Python
// on the mini), on the e2e's captures (png.ts Pixels). Pure: no page, no file.
//
//   flip       NVIDIA ꟻLIP, LDR, as published (Andersson et al., « FLIP: A Difference Evaluator for Alternating Images », HPG 2020 —
//              the paper's version, v1.0/1.1 of the reference code, BSD-3): the colour pipeline (YCxCz, the contrast sensitivity
//              filters, Hunt, HyAB, the redistribution) and the feature pipeline (edges, points); 0 = the same, 1 = the most different.
//              Written from the paper and its reference code's constants; the filters are separable (each Gaussian is), the borders
//              clamped. Its witnesses are tests/image-quality.test.ts.
//   ssim       Wang et al. 2004 on the luma (Rec. 709 weights on the encoded values), an 11-tap Gaussian (σ 1.5), K1 0.01, K2 0.03.
//   psnr       kept for continuity (motion-quality's).
//   sharpness  the Laplacian's mean energy of the luma (a ratio to the reference: 1 as sharp, under softer, over noisier or aliased).
//   flicker    the image's change from one frame to the next, the camera still — or panning, each pair aligned first by the shift that
//              fits it best (a slow pan turns the view: a shift, at the centre).
//
// And the defects the probes' positive witnesses inject (rule 3): blur, noise, a shift.

import type { Pixels } from "./png";

/** an image as linear floats, 3 channels, rows top first */
export interface Img {
  w: number;
  h: number;
  /** sRGB encoded, 0…1, RGB interleaved */
  rgb: Float32Array;
}

/** a capture (RGB or RGBA bytes) as an Img; a crop box [x, y, w, h] if given */
export function fromPixels(p: Pixels, box?: [number, number, number, number]): Img {
  const [x0, y0, w, h] = box ?? [0, 0, p.width, p.height];
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = ((y0 + y) * p.width + x0 + x) * p.channels,
        d = (y * w + x) * 3;
      rgb[d] = p.data[s]! / 255;
      rgb[d + 1] = p.data[s + 1]! / 255;
      rgb[d + 2] = p.data[s + 2]! / 255;
    }
  return { w, h, rgb };
}

/** the image's bytes, RGB (png.ts writePng) */
export function toRgbBytes(a: Img): Uint8Array {
  const o = new Uint8Array(a.w * a.h * 3);
  for (let i = 0; i < o.length; i++) o[i] = Math.max(0, Math.min(255, Math.round(a.rgb[i]! * 255)));
  return o;
}

const same = (a: Img, b: Img) => {
  if (a.w !== b.w || a.h !== b.h) throw new Error(`images of different sizes: ${a.w}×${a.h} and ${b.w}×${b.h}`);
};

/** the luma, Rec. 709 weights on the encoded values (what SSIM and the sharpness read) */
export function luma(a: Img): Float32Array {
  const o = new Float32Array(a.w * a.h);
  for (let i = 0; i < o.length; i++) o[i] = 0.2126 * a.rgb[3 * i]! + 0.7152 * a.rgb[3 * i + 1]! + 0.0722 * a.rgb[3 * i + 2]!;
  return o;
}

// --- separable filtering (borders clamped) ------------------------------------------------------------------------------------

/** one plane filtered by kx along the rows then ky along the columns (kernels of odd length, centred) */
export function convSep(src: Float32Array, w: number, h: number, kx: Float64Array, ky: Float64Array): Float32Array {
  const tmp = new Float32Array(w * h),
    out = new Float32Array(w * h);
  const rx = (kx.length - 1) >> 1,
    ry = (ky.length - 1) >> 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -rx; k <= rx; k++) {
        const xx = x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k;
        s += kx[k + rx]! * src[row + xx]!;
      }
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -ry; k <= ry; k++) {
        const yy = y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k;
        s += ky[k + ry]! * tmp[yy * w + x]!;
      }
      out[y * w + x] = s;
    }
  return out;
}

const gauss1 = (r: number, f: (x: number) => number) => {
  const k = new Float64Array(2 * r + 1);
  for (let i = -r; i <= r; i++) k[i + r] = f(i);
  return k;
};
const sum = (k: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < k.length; i++) s += k[i]!;
  return s;
};
const scaled = (k: Float64Array, f: number) => k.map((v) => v * f) as Float64Array;

// --- colour spaces (FLIP's: sRGB D65) -----------------------------------------------------------------------------------------

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toXyz = (r: number, g: number, b: number): [number, number, number] => [
  0.4124564 * r + 0.3575761 * g + 0.1804375 * b,
  0.2126729 * r + 0.7151522 * g + 0.072175 * b,
  0.0193339 * r + 0.119192 * g + 0.9503041 * b,
];
const fromXyz = (x: number, y: number, z: number): [number, number, number] => [
  3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
  -0.969266 * x + 1.8760108 * y + 0.041556 * z,
  0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
];
/** the reference white: the XYZ of linear RGB (1, 1, 1) */
const [XN, YN, ZN] = toXyz(1, 1, 1);
const D = 6 / 29;
const fLab = (t: number) => (t > D * D * D ? Math.cbrt(t) : t / (3 * D * D) + 4 / 29);
/** linear RGB → CIELAB, then Hunt's adjustment (a, b scaled by L/100) */
const labHunt = (r: number, g: number, b: number): [number, number, number] => {
  const [x, y, z] = toXyz(r, g, b);
  const fx = fLab(x / XN),
    fy = fLab(y / YN),
    fz = fLab(z / ZN);
  const L = 116 * fy - 16;
  return [L, 0.01 * L * 500 * (fx - fy), 0.01 * L * 200 * (fy - fz)];
};
const hyab = (p: [number, number, number], q: [number, number, number]) => Math.abs(p[0] - q[0]) + Math.hypot(p[1] - q[1], p[2] - q[2]);

/** FLIP's constants (the paper, Table 1 and §4) */
const QC = 0.7,
  QF = 0.5,
  PC = 0.4,
  PT = 0.95,
  W_FEATURE = 0.082;
/** the contrast sensitivity functions: a1, b1, a2, b2 for the achromatic, red-green and blue-yellow channels */
const CSF = [
  [1, 0.0047, 0, 1e-5],
  [1, 0.0053, 0, 1e-5],
  [34.1, 0.04, 13.5, 0.025],
] as const;
const CMAX = hyab(labHunt(0, 1, 0), labHunt(0, 0, 1)) ** QC;

/** the pixels a degree of the viewer's field FLIP assumes by default: a 0.7 m wide 3840-pixel screen seen from 0.7 m */
export const FLIP_PPD = 67;

/** one image in YCxCz (FLIP's linearised opponent space), three planes */
function ycxcz(a: Img): [Float32Array, Float32Array, Float32Array] {
  const n = a.w * a.h,
    Y = new Float32Array(n),
    Cx = new Float32Array(n),
    Cz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = toXyz(lin(a.rgb[3 * i]!), lin(a.rgb[3 * i + 1]!), lin(a.rgb[3 * i + 2]!));
    Y[i] = 116 * (y / YN) - 16;
    Cx[i] = 500 * (x / XN - y / YN);
    Cz[i] = 200 * (y / YN - z / ZN);
  }
  return [Y, Cx, Cz];
}

/** a YCxCz plane filtered by its contrast sensitivity function (two Gaussians at most, each separable; normalised to 1) */
function csfFilter(p: Float32Array, w: number, h: number, ch: 0 | 1 | 2, ppd: number): Float32Array {
  const bMax = Math.max(...CSF.flatMap((c) => [c[1], c[3]]));
  const r = Math.ceil(3 * Math.sqrt(bMax / (2 * Math.PI ** 2)) * ppd);
  const dx = 1 / ppd;
  const [a1, b1, a2, b2] = CSF[ch];
  const terms: { wgt: number; k: Float64Array }[] = [];
  for (const [a, b] of [
    [a1, b1],
    [a2, b2],
  ] as const) {
    if (a === 0) continue;
    terms.push({ wgt: a * Math.sqrt(Math.PI / b), k: gauss1(r, (x) => Math.exp((-(Math.PI ** 2) * (x * dx) ** 2) / b)) });
  }
  const total = terms.reduce((s, t) => s + t.wgt * sum(t.k) ** 2, 0);
  const out = new Float32Array(w * h);
  for (const t of terms) {
    const c = convSep(p, w, h, t.k, t.k);
    const f = t.wgt / total;
    for (let i = 0; i < out.length; i++) out[i] = out[i]! + f * c[i]!;
  }
  return out;
}

/** the feature detectors' kernels (first derivative: edges; second: points), separable, signed parts normalised as the paper's */
function featureKernels(ppd: number): { edge: Float64Array; point: Float64Array; g: Float64Array } {
  const sd = 0.5 * W_FEATURE * ppd,
    r = Math.ceil(3 * sd);
  const g = gauss1(r, (x) => Math.exp(-(x * x) / (2 * sd * sd)));
  const norm = (k: Float64Array) => {
    let pos = 0,
      neg = 0;
    for (const v of k)
      if (v > 0) pos += v;
      else neg -= v;
    return k.map((v) => (v > 0 ? v / pos : v < 0 ? v / neg : 0)) as Float64Array;
  };
  // (in 2-D the positive and negative sums each carry the other axis's Gaussian sum: normalising the 1-D part and the Gaussian
  // to 1 apart gives the same kernel)
  const edge = norm(gauss1(r, (x) => -x * g[x + r]!));
  const point = norm(gauss1(r, (x) => ((x * x) / (sd * sd) - 1) * g[x + r]!));
  return { edge, point, g: scaled(g, 1 / sum(g)) };
}

/** the magnitudes of the edges and the points of a plane (the normalised luma) */
function features(y: Float32Array, w: number, h: number, ppd: number): { edge: Float32Array; point: Float32Array } {
  const { edge, point, g } = featureKernels(ppd);
  const ex = convSep(y, w, h, edge, g),
    ey = convSep(y, w, h, g, edge),
    px = convSep(y, w, h, point, g),
    py = convSep(y, w, h, g, point);
  const E = new Float32Array(w * h),
    P = new Float32Array(w * h);
  for (let i = 0; i < E.length; i++) {
    E[i] = Math.hypot(ex[i]!, ey[i]!);
    P[i] = Math.hypot(px[i]!, py[i]!);
  }
  return { edge: E, point: P };
}

/** FLIP between a reference and a test image: its mean (the score) and the per-pixel map (0…1) */
export function flip(ref: Img, test: Img, ppd = FLIP_PPD): { mean: number; map: Float32Array } {
  same(ref, test);
  const { w, h } = ref,
    n = w * h;
  const R = ycxcz(ref),
    T = ycxcz(test);
  // (the colour pipeline: each channel filtered, back to linear RGB clamped, CIELAB + Hunt, HyAB, raised and redistributed)
  const Rf = ([0, 1, 2] as const).map((c) => csfFilter(R[c], w, h, c, ppd));
  const Tf = ([0, 1, 2] as const).map((c) => csfFilter(T[c], w, h, c, ppd));
  const back = (Y: number, Cx: number, Cz: number) => {
    const yr = (Y + 16) / 116;
    const rgb = fromXyz(XN * (Cx / 500 + yr), YN * yr, ZN * (yr - Cz / 200));
    return labHunt(Math.min(1, Math.max(0, rgb[0])), Math.min(1, Math.max(0, rgb[1])), Math.min(1, Math.max(0, rgb[2])));
  };
  // (the feature pipeline on the unfiltered luma, normalised to 0…1)
  const ny = (P: Float32Array) => P.map((v) => (v + 16) / 116);
  const fr = features(ny(R[0]), w, h, ppd),
    ft = features(ny(T[0]), w, h, ppd);
  const map = new Float32Array(n);
  let total = 0;
  const pcc = PC * CMAX;
  for (let i = 0; i < n; i++) {
    const e = hyab(back(Rf[0]![i]!, Rf[1]![i]!, Rf[2]![i]!), back(Tf[0]![i]!, Tf[1]![i]!, Tf[2]![i]!)) ** QC;
    const ec = e < pcc ? (PT / pcc) * e : PT + ((e - pcc) / (CMAX - pcc)) * (1 - PT);
    const df = Math.max(Math.abs(fr.edge[i]! - ft.edge[i]!), Math.abs(fr.point[i]! - ft.point[i]!));
    const ef = (df / Math.SQRT2) ** QF;
    const v = ec ** (1 - ef);
    map[i] = v;
    total += v;
  }
  return { mean: total / n, map };
}

/** SSIM's mean over the image (1 = the same) */
export function ssim(ref: Img, test: Img): number {
  same(ref, test);
  const { w, h } = ref,
    n = w * h;
  const x = luma(ref),
    y = luma(test);
  const g = gauss1(5, (i) => Math.exp(-(i * i) / (2 * 1.5 * 1.5)));
  const k = scaled(g, 1 / sum(g));
  const f = (p: Float32Array) => convSep(p, w, h, k, k);
  const xx = new Float32Array(n),
    yy = new Float32Array(n),
    xy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    xx[i] = x[i]! * x[i]!;
    yy[i] = y[i]! * y[i]!;
    xy[i] = x[i]! * y[i]!;
  }
  const mx = f(x),
    my = f(y),
    sxx = f(xx),
    syy = f(yy),
    sxy = f(xy);
  const C1 = 0.01 ** 2,
    C2 = 0.03 ** 2;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = mx[i]!,
      b = my[i]!;
    const va = sxx[i]! - a * a,
      vb = syy[i]! - b * b,
      cov = sxy[i]! - a * b;
    s += ((2 * a * b + C1) * (2 * cov + C2)) / ((a * a + b * b + C1) * (va + vb + C2));
  }
  return s / n;
}

/** PSNR in dB over the three channels (Infinity when the same) */
export function psnr(ref: Img, test: Img): number {
  same(ref, test);
  let e = 0;
  for (let i = 0; i < ref.rgb.length; i++) e += (ref.rgb[i]! - test.rgb[i]!) ** 2;
  e /= ref.rgb.length;
  return e === 0 ? Infinity : 10 * Math.log10(1 / e);
}

/** the Laplacian's mean energy of the luma */
export function sharpness(a: Img): number {
  const y = luma(a),
    { w, h } = a;
  let s = 0,
    n = 0;
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const c = j * w + i;
      const l = 4 * y[c]! - y[c - 1]! - y[c + 1]! - y[c - w]! - y[c + w]!;
      s += l * l;
      n++;
    }
  return n ? s / n : 0;
}

/** the shift (dx, dy) that best lays b over a (b(x + dx, y + dy) ≈ a(x, y)), searched ±mx across and ±my down (a pan in yaw moves
 *  the view across), on a sparse grid of the luma */
export function bestShift(a: Float32Array, b: Float32Array, w: number, h: number, mx: number, my = Math.min(4, mx)): [number, number] {
  let best = Infinity,
    at: [number, number] = [0, 0];
  const step = Math.max(1, Math.floor(Math.min(w, h) / 160));
  for (let dy = -my; dy <= my; dy++)
    for (let dx = -mx; dx <= mx; dx++) {
      let s = 0,
        n = 0;
      for (let y = my; y < h - my; y += step)
        for (let x = mx; x < w - mx; x += step) {
          s += Math.abs(a[y * w + x]! - b[(y + dy) * w + x + dx]!);
          n++;
        }
      const v = s / n;
      if (v < best) {
        best = v;
        at = [dx, dy];
      }
    }
  return at;
}

/** the flicker of a run of frames: the mean absolute change of the luma from one frame to the next (each pair aligned by its best
 *  shift when `maxShift` > 0 — a slow pan), over the overlap; its 99th percentile per pair; the shifts found */
export function flicker(frames: Img[], maxShift = 0): { mean: number; p99: number; shifts: [number, number][] } {
  if (frames.length < 2) return { mean: 0, p99: 0, shifts: [] };
  const { w, h } = frames[0]!;
  for (const f of frames) same(frames[0]!, f);
  const Y = frames.map(luma);
  const mx = maxShift,
    my = Math.min(4, maxShift);
  let total = 0,
    count = 0;
  const p99s: number[] = [],
    shifts: [number, number][] = [];
  const d = new Float32Array((w - 2 * mx) * (h - 2 * my));
  for (let k = 1; k < Y.length; k++) {
    const [dx, dy] = mx > 0 ? bestShift(Y[k - 1]!, Y[k]!, w, h, mx, my) : [0, 0];
    shifts.push([dx, dy]);
    let j = 0;
    for (let y = my; y < h - my; y++)
      for (let x = mx; x < w - mx; x++) {
        const v = Math.abs(Y[k - 1]![y * w + x]! - Y[k]![(y + dy) * w + x + dx]!);
        d[j++] = v;
        total += v;
      }
    count += j;
    d.sort();
    p99s.push(d[Math.floor(0.99 * (j - 1))] ?? 0);
  }
  return { mean: count ? total / count : 0, p99: p99s.reduce((s, v) => s + v, 0) / p99s.length, shifts };
}

// --- the injected defects (the positive witnesses) ----------------------------------------------------------------------------

/** a Gaussian blur of σ pixels */
export function blurred(a: Img, sigma: number): Img {
  const r = Math.ceil(3 * sigma);
  const g = gauss1(r, (x) => Math.exp(-(x * x) / (2 * sigma * sigma)));
  const k = scaled(g, 1 / sum(g));
  const out = new Float32Array(a.rgb.length);
  for (let c = 0; c < 3; c++) {
    const p = new Float32Array(a.w * a.h);
    for (let i = 0; i < p.length; i++) p[i] = a.rgb[3 * i + c]!;
    const q = convSep(p, a.w, a.h, k, k);
    for (let i = 0; i < p.length; i++) out[3 * i + c] = q[i]!;
  }
  return { w: a.w, h: a.h, rgb: out };
}

/** a seeded noise of σ (0…1 units) on each channel */
export function noisy(a: Img, sigma: number, seed = 1): Img {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const out = new Float32Array(a.rgb.length);
  for (let i = 0; i < out.length; i += 1) {
    // (Box–Muller, one of its two values)
    const n = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    out[i] = Math.min(1, Math.max(0, a.rgb[i]! + sigma * n));
  }
  return { w: a.w, h: a.h, rgb: out };
}

/** the image moved by (dx, dy) pixels (the borders clamped) — one frame late, at a pan's speed */
export function shifted(a: Img, dx: number, dy: number): Img {
  const out = new Float32Array(a.rgb.length);
  for (let y = 0; y < a.h; y++)
    for (let x = 0; x < a.w; x++) {
      const sx = Math.min(a.w - 1, Math.max(0, x - dx)),
        sy = Math.min(a.h - 1, Math.max(0, y - dy));
      for (let c = 0; c < 3; c++) out[(y * a.w + x) * 3 + c] = a.rgb[(sy * a.w + sx) * 3 + c]!;
    }
  return { w: a.w, h: a.h, rgb: out };
}

/** a box of the image (the 1:1 crops of RM4, the probes' measured region) */
export function cropped(a: Img, x0: number, y0: number, w: number, h: number): Img {
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) out.set(a.rgb.subarray(((y0 + y) * a.w + x0) * 3, ((y0 + y) * a.w + x0 + w) * 3), y * w * 3);
  return { w, h, rgb: out };
}

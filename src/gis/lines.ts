// The GIS's lines at their height (docs/PLAN-DRONE-AAA.md D1; drawn by gis/lines-pass.ts, shaders/gis-lines.wgsl): a timed track's
// line where it flew — not on the ground, where the drape lays its shadow —, and its curtain, a veil from the line down to the ground.
// Pure: the lines' places made once in body-fixed metres (double), each frame given relative to the camera in floats — a float
// holds a body-fixed coordinate to half a metre, a camera-relative one to a micrometre at 10 m —, their segments packed for the pass.

import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";

const D = Math.PI / 180;

/** A line to draw: its places [lon, lat (°), height over the ellipsoid (m)], its colour (sRGB 0…1), its width [px]. */
export interface Line3D {
  key: string;
  pts: [number, number, number][];
  rgb: [number, number, number];
  width: number;
  /** its curtain down to the ground: the ground under each place [m over the ellipsoid] (none: no curtain) */
  ground?: number[];
}

/** floats per segment instance: a (xyz), b (xyz), colour (rgba), width, unused */
export const SEG_FLOATS = 12;
/** floats per curtain vertex: place (xyz), its height's share (1 at the line, 0 at the ground), colour (rgb), unused */
export const VEIL_FLOATS = 8;

/** A line's places made once: body-fixed metres (double), and its curtain's feet. */
export interface LineMade {
  key: string;
  X: Float64Array;
  feet: Float64Array | null;
  rgb: [number, number, number];
  width: number;
}

export function makeLine(L: Line3D): LineMade {
  const n = L.pts.length;
  const X = new Float64Array(3 * n);
  const feet = L.ground ? new Float64Array(3 * n) : null;
  for (let i = 0; i < n; i++) {
    const [lon, lat, h] = L.pts[i]!;
    X.set(geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, h), 3 * i);
    if (feet) feet.set(geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, Math.min(h, L.ground![i]!)), 3 * i);
  }
  return { key: L.key, X, feet, rgb: L.rgb, width: L.width };
}

/** The frame's segments and curtain, relative to the camera's place `p0` (body-fixed [m]); counts in instances and vertices. */
export function packLines(lines: readonly LineMade[], p0: readonly [number, number, number]) {
  let segs = 0,
    veil = 0;
  for (const L of lines) {
    const n = L.X.length / 3;
    segs += Math.max(0, n - 1);
    if (L.feet) veil += 6 * Math.max(0, n - 1);
  }
  const S = new Float32Array(segs * SEG_FLOATS);
  const V = new Float32Array(veil * VEIL_FLOATS);
  let s = 0,
    v = 0;
  for (const L of lines) {
    const n = L.X.length / 3;
    const rel = (A: Float64Array, i: number, k: number) => A[3 * i + k]! - p0[k]!;
    for (let i = 0; i + 1 < n; i++) {
      const o = s * SEG_FLOATS;
      S[o] = rel(L.X, i, 0);
      S[o + 1] = rel(L.X, i, 1);
      S[o + 2] = rel(L.X, i, 2);
      S[o + 3] = rel(L.X, i + 1, 0);
      S[o + 4] = rel(L.X, i + 1, 1);
      S[o + 5] = rel(L.X, i + 1, 2);
      S[o + 6] = L.rgb[0];
      S[o + 7] = L.rgb[1];
      S[o + 8] = L.rgb[2];
      S[o + 9] = 1;
      S[o + 10] = L.width;
      s++;
      if (L.feet) {
        // (two triangles: the line's two places and their feet)
        const q = [
          [L.X, i, 1],
          [L.X, i + 1, 1],
          [L.feet, i, 0],
          [L.feet, i, 0],
          [L.X, i + 1, 1],
          [L.feet, i + 1, 0],
        ] as const;
        for (const [A, j, up] of q) {
          const w = v * VEIL_FLOATS;
          V[w] = rel(A, j, 0);
          V[w + 1] = rel(A, j, 1);
          V[w + 2] = rel(A, j, 2);
          V[w + 3] = up;
          V[w + 4] = L.rgb[0];
          V[w + 5] = L.rgb[1];
          V[w + 6] = L.rgb[2];
          v++;
        }
      }
    }
  }
  return { segs: S, nSegs: segs, veil: V, nVeil: veil };
}

/** A CSS colour (#rgb, #rrggbb, rgb()/rgba()) as sRGB 0…1 (the canvas's encoding: the shader makes it linear for an HDR canvas, as
 *  the drape does), else the default. */
export function cssRgb(css: string | undefined, dflt: [number, number, number]): [number, number, number] {
  if (!css) return dflt;
  let r: number, g: number, b: number;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css.trim());
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(css.trim());
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join("") : hex[1]!;
    [r, g, b] = [0, 2, 4].map((k) => Number.parseInt(h.slice(k, k + 2), 16)) as [number, number, number];
  } else if (fn) [r, g, b] = [Number(fn[1]), Number(fn[2]), Number(fn[3])];
  else return dflt;
  return [r / 255, g / 255, b / 255].map((x) => Math.max(0, Math.min(1, x))) as [number, number, number];
}

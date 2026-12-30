// The Earth's tiles decoded (T8 — docs/PLAN-REFRACTION-HORIZONS.md: "the decoding in a worker"): a PNG's or JPEG's pixels,
// Terrarium's heights, the imagery's colours brought into the Blue Marble's (EOX's fit, the orthophotos'), the night's lights
// packed with the day — pure functions, the same in the decode worker (tile-decode-worker.ts) and, where there is none (the
// tests), in the page. No allocation a pixel: the colours' loops write their tile's words straight.
import { hydroForTile } from "./bdtopo";
import type { OrthoFit } from "./national";
import { roadLightByte, roadMask, spreadLights, tileMetresPerPixel } from "./night-roads";
import { bridgeMask, hasWaterways, waterMask } from "./water-mask";
import { clearOverBridges, clearOverWater, flattenUnderWater } from "./water-flatten";
import { clearRidges, DEPTH_Z, dryMask, inMediterranean, markDry, type ShoreChart, shapeShore, shoreChart } from "./shore-relief";
import { cellFootBoxesKept, cellLevelRoadsKept, levelTileMarked } from "./street-level";
import { type DelightIn, type DelightStats, delightTile } from "./ortho-delight";

/** a tile's side [px] (earth-tiles.ts TILE) */
const TILE = 256;

/**
 * The orthophotos' colours (an aerial survey's, graded bright: 2.7 times the ground's on average) into the Blue
 * Marble's, which the tracer's ground and the coarser levels have — a tone curve on the luminance L′ = a·L^b and the
 * colours' gains, fitted on twelve places' z 14 tiles against EOX's own brought there (fields, forests, vineyards,
 * marshes, towns, the Alps; their distributions matched — the surveys' dates and seasons differ, no pixel's twin):
 * means within 4 %, a white kept white. The gains fade out over the bright ground (snow, roofs, roads), as EOX's
 * fit; sRGB 8-bit in and out.
 * (28 Dec 2026, PLAN-BEAUTE-BUDGET-CONSTANT B14: the gains are the leaves' — leafOf —, no longer every colour's: fitted where the
 * fields and the forests are most of the ground, their blue × 0.39 turned a street's asphalt, Paris's courtyards and a promenade to
 * lawn, the turquoise of a beach to green, Toulouse's roofs to olive.)
 */
export const ORTHO_FIT = { tone: [0.8112, 1.4753], chroma: [0.8232, 1.0999, 0.3872] } as const;
/**
 * EOX's colours (a mosaic graded for the eye: hazier, bluer) into the Blue Marble's, whose colours the
 * tracer's ground and the coarser levels have — per channel in linear light, b = g · e^k, fitted on nine
 * places' z 8 tiles (forests, farmland, desert, tundra, cities: R² 0.96, 0.94, 0.86), where it was measured:
 * the darker ground. Bright ground (snow, sand, rock, towns) is left as it is — the fit's extrapolation would
 * tint it cyan —, the two blended by the pixel's luminance (no hue moved by a channel's own weight).
 * sRGB 8-bit in, out.
 */
export const EOX_FIT = { gain: [0.894, 1.548, 3.877], power: [0.959, 1.205, 1.487] } as const;
const srgbToLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const LIN = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
const FIT = [0, 1, 2].map((c) => Float32Array.from(LIN, (v) => Math.min(1, EOX_FIT.gain[c]! * v ** EOX_FIT.power[c]!)));
const [FIT_R, FIT_G, FIT_B] = FIT as [Float32Array, Float32Array, Float32Array];
const TO_SRGB = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(255 * linearToSrgb(i / 4095)));
/** the luminance's tone curve a·L^b, tabulated over L (4096 steps: the curve's error under 0.1 %) — a fit's own */
const toneTables = new Map<OrthoFit, Float32Array>();
function toneOf(fit: OrthoFit): Float32Array {
  let t = toneTables.get(fit);
  if (!t) {
    t = Float32Array.from({ length: 4097 }, (_, i) => fit.tone[0] * (i / 4096) ** fit.tone[1]);
    toneTables.set(fit, t);
  }
  return t;
}
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const srgb = (v: number) => TO_SRGB[Math.round(4095 * (v < 1 ? v : 1))]!;

export function orthoColour(r: number, g: number, b: number, fit: OrthoFit = ORTHO_FIT): [number, number, number] {
  const w = orthoWord(r, g, b, fit, toneOf(fit));
  return [w & 255, (w >> 8) & 255, (w >> 16) & 255];
}
/** how much a photograph's pixel is of leaves (0…1), from its linear colour: greener than blue by a sixth, not redder than green — a
 *  stone's grey, a road, a roof, a bare soil, the sea none */
const leafOf = (er: number, eg: number, eb: number) => (eg <= eb ? 0 : smooth((eg - eb) / (0.16 * eg)) * smooth((1.12 - er / eg) / 0.24));
/** the other colours' chroma over the photograph's own, hazy: their dark half's (the bright ground's as it is) */
const PLAIN_CHROMA = 1.3;
/** an orthophoto's pixel's colour, packed (r | g << 8 | b << 16), r at least 1 (0: no image) */
function orthoWord(r: number, g: number, b: number, fit: OrthoFit, tone: Float32Array): number {
  // (a table per channel — the USGS's: its histogram matched to EOX's — in place of the tone curve)
  const lut = fit.lut;
  if (lut) return Math.max(lut[r]!, 1) | (lut[256 + g]! << 8) | (lut[512 + b]! << 16);
  const er = LIN[r]!,
    eg = LIN[g]!,
    eb = LIN[b]!;
  const L = 0.2126 * er + 0.7152 * eg + 0.0722 * eb;
  if (L <= 0) return 0;
  const f = L * 4096,
    i = Math.min(Math.floor(f), 4095);
  const Lo = tone[i]! + (tone[i + 1]! - tone[i]!) * (f - i);
  const t = smooth((Lo - 0.06) / 0.29);
  const k = Lo / L;
  // (the leaves' gains, the rest its own hue a little fuller, by the leaves' share; the bright ground — t — as the photograph has it)
  const leaf = (1 - t) * leafOf(er, eg, eb),
    plain = 1 - t - leaf,
    c = PLAIN_CHROMA;
  return (
    srgb(k * (er * (fit.chroma[0] * leaf + t) + Math.max(0, L + (er - L) * c) * plain)) |
    (srgb(k * (eg * (fit.chroma[1] * leaf + t) + Math.max(0, L + (eg - L) * c) * plain)) << 8) |
    (srgb(k * (eb * (fit.chroma[2] * leaf + t) + Math.max(0, L + (eb - L) * c) * plain)) << 16)
  );
}
export function eoxColour(r: number, g: number, b: number): [number, number, number] {
  const w = eoxWord(r, g, b);
  return [w & 255, (w >> 8) & 255, (w >> 16) & 255];
}
function eoxWord(r: number, g: number, b: number): number {
  const er = LIN[r]!,
    eg = LIN[g]!,
    eb = LIN[b]!;
  const t = smooth((0.2126 * er + 0.7152 * eg + 0.0722 * eb - 0.06) / 0.29);
  return srgb(FIT_R[r]! * (1 - t) + er * t) | (srgb(FIT_G[g]! * (1 - t) + eg * t) << 8) | (srgb(FIT_B[b]! * (1 - t) + eb * t) << 16);
}

/** A tile's pixels (rgba, row by row), as they are in its file — or a square of it (x, y, side [px]) enlarged. */
export async function pixels(blob: Blob, crop?: readonly [number, number, number] | null): Promise<Uint8ClampedArray> {
  const o = { colorSpaceConversion: "none", premultiplyAlpha: "none" } as const;
  const img = crop
    ? await createImageBitmap(blob, crop[0], crop[1], crop[2], crop[2], {
        ...o,
        resizeWidth: TILE,
        resizeHeight: TILE,
        resizeQuality: "medium",
      })
    : await createImageBitmap(blob, o);
  const cv = new OffscreenCanvas(TILE, TILE);
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  img.close();
  return ctx.getImageData(0, 0, TILE, TILE).data;
}

/** Terrarium's heights from a tile's pixels (height = R·256 + G + B/256 − 32 768 m) */
export function terrariumHeights(px: Uint8ClampedArray): Float32Array {
  const h = new Float32Array(TILE * TILE);
  for (let i = 0; i < h.length; i++) h[i] = px[4 * i]! * 256 + px[4 * i + 1]! + px[4 * i + 2]! / 256 - 32768;
  return h;
}

/**
 * A relief tile's imagery: the day's pixels brought into the Blue Marble's colours — an orthophoto's by its source's fit (`fit`),
 * EOX's finer tiles by theirs (`fine`), GIBS's as they are — and the night's lights (its pixels' luminance × alpha, a square
 * root, a floor of 0.07 where any) in alpha: the packed words the GPU takes (0: none). `under`: EOX's pixels there, where the
 * orthophoto has none (transparent — national.ts orthoHoles).
 */
export function imageryWords(
  day: Uint8ClampedArray,
  night: Uint8ClampedArray,
  fit: OrthoFit | null,
  fine: boolean,
  roads: { mask: Float32Array | null; mpp: number } | null = null,
  under: Uint8ClampedArray | null = null,
): Uint32Array {
  const out = new Uint32Array(TILE * TILE);
  const tone = fit ? toneOf(fit) : null;
  // (the street levels — night-roads.ts, z ROAD_Z0 … 14 —: VIIRS's light spread over their streets, in their own encoding)
  let spread: Float32Array | null = null;
  if (roads) {
    const v = new Float32Array(TILE * TILE);
    for (let i = 0; i < v.length; i++) v[i] = (night[4 * i]! * night[4 * i + 3]!) / (255 * 255);
    spread = roads.mask ? spreadLights(v, roads.mask, roads.mpp) : v;
  }
  for (let i = 0; i < out.length; i++) {
    const v = (night[4 * i]! * night[4 * i + 3]!) / (255 * 255);
    const lights = spread ? roadLightByte(spread[i]!) : v > 0 ? Math.round(255 * (0.07 + 0.93 * Math.min(1.06 * Math.sqrt(v), 1))) : 0;
    const r = day[4 * i]!,
      g = day[4 * i + 1]!,
      b = day[4 * i + 2]!;
    const w =
      under && day[4 * i + 3]! < 128
        ? eoxWord(under[4 * i]!, under[4 * i + 1]!, under[4 * i + 2]!)
        : fit
          ? orthoWord(r, g, b, fit, tone!)
          : fine
            ? eoxWord(r, g, b)
            : r | (g << 8) | (b << 16);
    out[i] = (Math.max(w & 255, 1) | (w & 0xffff00) | (lights << 24)) >>> 0;
  }
  return out;
}

/** An orthophotos' level's tile (imagery alone): its pixels by its source's fit, alpha 255 (0: no image); `under` as imageryWords' */
export function orthoWords(px: Uint8ClampedArray, fit: OrthoFit, under: Uint8ClampedArray | null = null): Uint32Array {
  const col = new Uint32Array(TILE * TILE);
  const tone = toneOf(fit);
  for (let i = 0; i < col.length; i++) {
    const w =
      under && px[4 * i + 3]! < 128
        ? eoxWord(under[4 * i]!, under[4 * i + 1]!, under[4 * i + 2]!)
        : orthoWord(px[4 * i]!, px[4 * i + 1]!, px[4 * i + 2]!, fit, tone);
    col[i] = (Math.max(w & 255, 1) | (w & 0xffff00) | (255 << 24)) >>> 0;
  }
  return col;
}

/** EOX's imagery under an orthophoto with holes: its tile, or the square of a coarser one to enlarge */
export type Under = { blob: Blob; crop: readonly [number, number, number] | null };

/** What the decode worker is asked: a Terrarium tile's heights, a relief tile's imagery, an orthophoto's colours */
export type DecodeRequest =
  | { id: number; op: "terrarium"; blob: Blob }
  /** (Mapterhorn's 512² WebP Terrarium tiles — the USA's 3DEP relief, earth-tiles.ts USA) its whole grid, 512² */
  | { id: number; op: "terrarium512"; blob: Blob }
  | {
      id: number;
      op: "imagery";
      day: Blob;
      dayCrop: readonly [number, number, number] | null;
      /** (CM1: none — refused, late —: the lights 0) */
      night: Blob | null;
      nightCrop: readonly [number, number, number] | null;
      fit: OrthoFit | null;
      under?: Under | null;
      fine: boolean;
      /** (a street level's — night-roads.ts —: its tile, and OpenFreeMap's vector tile there, null if none came) */
      roads?: { hydroX?: number; z: number; y: number; mvt: ArrayBuffer | null; sub: { k: number; x: number; y: number } } | null;
    }
  /** (L7b's prototype — ortho-delight.ts) `delight`: the canopy under it, its cast shadows lifted before its colours */
  | { id: number; op: "ortho"; blob: Blob; fit: OrthoFit; under?: Under | null; delight?: DelightIn }
  /** (25 Nov 2026 — water-flatten.ts) a relief tile's ground (TILE², its row-major heights) levelled under its inland water: OpenFreeMap's
   *  vector tile over it (its square `sub` of it), its metres a texel from its z and row; (25 Nov) its overground after it, when the
   *  array has one (2 · TILE²), cleared over that water; `level` false: the ground as it is (a second pass's, levelled already) */
  | {
      id: number;
      op: "flatten";
      heights: Float32Array;
      mvt: ArrayBuffer;
      z: number;
      y: number;
      sub: { k: number; x: number; y: number };
      level?: boolean;
      hydroX?: number;
      shore?: ShoreIn;
    }
  /** (29 Dec 2026 — shore-relief.ts) a relief tile's ground brought to its coast alone: the world's own relief, no survey's */
  | {
      id: number;
      op: "shore";
      heights: Float32Array;
      mvt: ArrayBuffer;
      z: number;
      y: number;
      sub: { k: number; x: number; y: number };
      shore: ShoreIn;
    }
  /** (25 Nov 2026 — street-level.ts) a relief tile's ground (TILE², its marks kept) levelled under the roads of the street cells about
   *  it, their pavements to the façades of the building cells' footprints (street-level-book.ts orders it) */
  | { id: number; op: "level"; heights: Float32Array; streets: ArrayBuffer[]; buildings: ArrayBuffer[]; z: number; x: number; y: number };
/** what the coast needs beside the vector tile: that tile's name (its chart is kept), the relief tile's column, the depths over it
 *  (shore-relief.ts depthGrid; null: none came) */
export interface ShoreIn {
  mvt: string;
  x: number;
  depth: Float32Array | null;
}
export type DecodeReply = {
  id: number;
  ms: number;
  heights?: Float32Array;
  words?: Uint32Array;
  /** (PLAN-J8 J8-E: a street level's inland water — water-mask.ts —, 256² bytes, its cover sRGB-encoded for the layer's view) */
  water?: Uint8Array;
  delight?: DelightStats;
  /** (op "level") the pixels moved */
  moved?: number;
  /** (op "shore", "flatten") where the tile is dry (shore-relief.ts dryMask); whether it has some sea: its depths are worth asking */
  dry?: Uint8Array;
  sea?: boolean;
  error?: string;
};

// Source tile, before selecting a child square. The same index serves all its children.
function hydroOf(q: { mvt: ArrayBuffer | null; hydroX?: number; y: number; z: number; sub: { k: number } }) {
  const k = q.sub.k;
  return q.hydroX === undefined || !q.mvt || !hasWaterways(q.mvt) ? undefined : hydroForTile(q.hydroX >> k, q.y >> k, q.z - k);
}

// (the last vector tiles' charts: one serves the 21 relief tiles over it, 2.2 MB each)
const charts = new Map<string, ShoreChart | null>();
function chartOf(name: string, mvt: ArrayBuffer) {
  let c = charts.get(name);
  if (c === undefined) {
    c = shoreChart(mvt);
    charts.set(name, c);
    if (charts.size > 8) charts.delete(charts.keys().next().value!);
  }
  return c;
}
/** A relief tile's ground brought to its coast, in place; where it is dry, and whether it has some sea. */
function toShore(q: {
  heights: Float32Array;
  mvt: ArrayBuffer;
  z: number;
  y: number;
  sub: { k: number; x: number; y: number };
  shore: ShoreIn;
}): { dry: Uint8Array; sea: boolean } {
  const chart = chartOf(q.shore.mvt, q.mvt);
  const mpp = tileMetresPerPixel(q.z, q.y);
  const sea = chart && waterMask(q.mvt, mpp, q.sub, false, true);
  // (no sea in the whole vector tile: none here, however low — the polders behind the coast)
  if (!sea) {
    const dry = new Uint8Array((TILE * TILE) / 4).fill(255, 0, (TILE * TILE) / 8);
    markDry(q.heights, dry);
    return { dry, sea: false };
  }
  const k = Math.max(q.z - DEPTH_Z, 0),
    n = 1 << k;
  clearRidges(q.heights.subarray(0, TILE * TILE), sea, mpp);
  const side = 2 ** q.z,
    tideless = inMediterranean(
      Math.atan(Math.sinh(Math.PI * (1 - (2 * (q.y + 0.5)) / side))),
      ((q.shore.x + 0.5) / side) * 2 * Math.PI - Math.PI,
    );
  shapeShore(q.heights.subarray(0, TILE * TILE), sea, chart, q.sub, mpp, q.shore.depth, { k, x: q.shore.x % n, y: q.y % n }, tideless);
  const dry = dryMask(sea, chart, q.sub, mpp);
  markDry(q.heights, dry);
  return { dry, sea: sea.some((v) => v >= 0.5) };
}

/** The request's work, wherever it runs: the arrays it gives (to be handed over, not copied) */
export async function decodeTile(q: DecodeRequest): Promise<{
  heights?: Float32Array;
  words?: Uint32Array;
  water?: Uint8Array;
  delight?: DelightStats;
  moved?: number;
  dry?: Uint8Array;
  sea?: boolean;
}> {
  if (q.op === "terrarium") return { heights: terrariumHeights(await pixels(q.blob)) };
  if (q.op === "level") {
    const roads = q.streets.flatMap(cellLevelRoadsKept);
    const boxes = q.buildings.flatMap(cellFootBoxesKept);
    const moved = levelTileMarked(q.heights, TILE, q.z, q.x, q.y, roads, boxes);
    return { heights: q.heights, moved };
  }
  if (q.op === "shore") return { ...toShore(q), heights: q.heights };
  if (q.op === "flatten") {
    const cover = waterMask(q.mvt, tileMetresPerPixel(q.z, q.y), q.sub, false, false, await hydroOf(q));
    const T2 = 256 * 256;
    if (cover && q.level !== false) flattenUnderWater(q.heights.subarray(0, T2), cover, tileMetresPerPixel(q.z, q.y));
    if (cover && q.heights.length >= 2 * T2) clearOverWater(q.heights.subarray(T2, 2 * T2), cover);
    // (3 Dec 2026: and under the bridges' decks — the surface model's deck a wall down to the valley floor, Millau's)
    if (q.heights.length >= 2 * T2) {
      const decks = bridgeMask(q.mvt, tileMetresPerPixel(q.z, q.y), q.sub);
      if (decks) clearOverBridges(q.heights.subarray(T2, 2 * T2), decks);
    }
    // (25 Nov 2026: the ground in the sea where the survey held the water's surface just over it; 29 Dec: the whole shore)
    return { ...(q.level !== false && q.shore ? toShore({ ...q, shore: q.shore }) : {}), heights: q.heights };
  }
  if (q.op === "terrarium512") {
    // (read whole at its size, no scaling: an interpolated Terrarium byte is a wrong height)
    const img = await createImageBitmap(q.blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const side = img.width;
    const cv = new OffscreenCanvas(side, side);
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    img.close();
    const px = ctx.getImageData(0, 0, side, side).data;
    const h = new Float32Array(side * side);
    for (let i = 0; i < h.length; i++) h[i] = px[4 * i]! * 256 + px[4 * i + 1]! + px[4 * i + 2]! / 256 - 32768;
    return { heights: h };
  }
  if (q.op === "ortho") {
    const px = await pixels(q.blob);
    const delight = q.delight ? delightTile(px, q.delight) : undefined;
    const under = q.under ? await pixels(q.under.blob, q.under.crop) : null;
    return { words: orthoWords(px, q.fit, under), ...(delight ? { delight } : {}) };
  }
  const [d, n, under] = await Promise.all([
    pixels(q.day, q.dayCrop),
    q.night ? pixels(q.night, q.nightCrop) : Promise.resolve(new Uint8ClampedArray(4 * TILE * TILE)),
    q.under ? pixels(q.under.blob, q.under.crop) : null,
  ]);
  let roads: { mask: Float32Array | null; mpp: number } | null = null;
  let water: Uint8Array | undefined;
  if (q.roads) {
    const mpp = tileMetresPerPixel(q.roads.z, q.roads.y);
    let mask: Float32Array | null = null;
    try {
      mask = q.roads.mvt ? roadMask(q.roads.mvt, mpp, q.roads.sub) : null;
    } catch {
      /* (a tile that will not parse: VIIRS's light as it is) */
    }
    roads = { mask, mpp };
    // (PLAN-J8 J8-E: the same tile's rivers and lakes — their cover, sRGB-encoded: the layer is read through an sRGB view)
    try {
      const w = q.roads.mvt ? waterMask(q.roads.mvt, mpp, q.roads.sub, true, false, await hydroOf(q.roads)) : null;
      if (w) water = waterBytes(w);
    } catch {
      /* (none: no water there) */
    }
  }
  return { words: imageryWords(d, n, q.fit, q.fine, roads, under), ...(water ? { water } : {}) };
}

/** a cover (0 … 1, linear) as the bytes of an sRGB view (the hardware decodes them back to linear: the mips average in linear light) */
export function waterBytes(w: Float32Array): Uint8Array {
  const out = new Uint8Array(w.length);
  for (let i = 0; i < w.length; i++) {
    const c = Math.min(Math.max(w[i]!, 0), 1);
    out[i] = c <= 0 ? 0 : Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  }
  return out;
}

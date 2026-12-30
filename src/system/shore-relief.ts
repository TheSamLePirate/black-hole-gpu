// The relief where the land meets the sea, everywhere in the world (docs/PLAN-MER-PROCHE-AAA.md MP8; Sam, 29 Dec 2026: « les murs du
// relief mondial, le vrai trait de côte, les fonds mesurés »). Off the national surveys the relief is a radar's (Terrarium: SRTM), and at
// a shore it is wrong both ways: it stands 20 to 27 m over the sea 50 to 200 m off Copacabana — the front row's roofs, smeared —, 26 m off
// Reynisfjara, a wall out of the water; and at Bora Bora it holds the reef's islands 206 m under it. Nothing in the heights tells the two
// apart. What does is another survey: OpenStreetMap's coastline, in the vector tile the street levels read already.
//
// So, once for every reader (the raster, the tracer, the wheels, the walker, the near sea), where a relief tile is prepared:
//  - the sea's texels go under it, to their measured depth (EMODnet over Europe, NOAA's global mosaic elsewhere) — and near the shore,
//    where 100 to 450 m of grid know nothing, to a gentle bed;
//  - a land's texels a radar drowned come out of it;
//  - a beach (OSM's) slopes up from the water instead of standing at its front row's roofs;
//  - a national survey's texels (their last bit: earth-tiles.ts markFine) are kept as they are, but for the water's own surface.
//
// Pure: the decode worker runs it (tile-decode.ts), the tests too.
import { maskLayer } from "./mvt-layer";
import { FLATTEN_COVER, flattenUnderWater } from "./water-flatten";

const TILE = 256;
/** a tile's levels whose shore is drawn from the coastline: the vector tile's street levels (night-roads.ts ROAD_Z0) */
export const SHORE_Z0 = 12;
/** the depths' tiles: their level, their side [px], and the pixels more on each side (read across their edges) */
export const DEPTH_Z = 12;
export const DEPTH_SIDE = 128;
export const DEPTH_MARGIN = 1;
/** the height over the sea up to which a survey's ground in the sea is the water's own surface [m] */
export const SEA_NOISE_M = 1;
/** a relief whose lowest point stands so high is no shore's [m] */
export const SHORE_TOP_M = 90;

/** the depths' pixels a side of a tile, its margins with them */
export const DEPTH_N = DEPTH_SIDE + 2 * DEPTH_MARGIN;
const HALF = 20037508.342789244,
  DEG = Math.PI / 180;
/**
 * What was used last, by its key, `most` of them: past it the one left alone the longest goes, never one held. The depths' tiles by it: dropped
 * in the order they were asked, the far relief's sixty-fifth took away the depths of the very shore one was at, its bed then a guess — 11.7 m of
 * water off Porquerolles where 2.1 are measured, 30 Dec 2026.
 */
export class LastUsed<T> {
  private kept = new Map<string, T>();
  private held: readonly string[] = [];
  constructor(readonly most: number) {}
  get(key: string): T | undefined {
    const v = this.kept.get(key);
    if (v === undefined) return undefined;
    this.kept.delete(key);
    this.kept.set(key, v);
    return v;
  }
  hold(keys: readonly string[]) {
    this.held = keys;
  }
  delete(key: string) {
    this.kept.delete(key);
  }
  /** Kept; the keys that had to go. */
  set(key: string, v: T): string[] {
    this.kept.delete(key);
    this.kept.set(key, v);
    const gone: string[] = [];
    for (const k of this.kept.keys()) {
      if (this.kept.size - gone.length <= this.most) break;
      if (k !== key && !this.held.includes(k)) gone.push(k);
    }
    for (const k of gone) this.kept.delete(k);
    return gone;
  }
}
/** The depths' tiles a square of the sea lies on, `reach` [m] each way about a place [rad]. */
export function depthTiles(lat: number, lon: number, reach: number): string[] {
  const n = 2 ** DEPTH_Z,
    out = new Set<string>();
  for (const a of [-1, 1])
    for (const o of [-1, 1]) {
      const la = lat + (a * reach) / 6_371_000,
        lo = lon + (o * reach) / (6_371_000 * Math.max(Math.cos(lat), 0.01));
      const x = Math.floor((((((lo / (2 * Math.PI) + 0.5) % 1) + 1) % 1) as number) * n),
        y = Math.floor(((1 - Math.asinh(Math.tan(la)) / Math.PI) / 2) * n);
      out.add(`${DEPTH_Z}/${x}/${y}`);
    }
  return [...out];
}
/** where a tile's depths come from, the finer first: EMODnet's 115 m over Europe's seas and the Caribbean's (surveys' composites — the
 *  Mont-Saint-Michel's flats dry, where ETOPO has 57 m of water), NOAA's mosaic elsewhere, or where the first has nothing */
export function depthUrls(z: number, x: number, y: number): string[] {
  const s = (2 * HALF) / 2 ** z,
    m = (s * DEPTH_MARGIN) / DEPTH_SIDE;
  const [x0, y0, x1, y1] = [x * s - HALF - m, HALF - (y + 1) * s - m, (x + 1) * s - HALF + m, HALF - y * s + m];
  const box = [x0, y0, x1, y1].map((v) => v.toFixed(2)).join(",");
  const out = [
    `https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer/exportImage?bbox=${box}&bboxSR=3857&size=${DEPTH_N},${DEPTH_N}&imageSR=3857&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image`,
  ];
  // (its own cells, in degrees: two more on each side)
  const cell = 2 / 960,
    lon = (v: number) => (v / HALF) * 180,
    lat = (v: number) => (2 * Math.atan(Math.exp((v / HALF) * Math.PI)) - Math.PI / 2) / DEG;
  const [w, e, l, t] = [lon(x0) - cell, lon(x1) + cell, lat(y0) - cell, lat(y1) + cell];
  if (z >= 10 && w > -70 && e < 42.5 && l > 11.5 && t < 89.5)
    out.unshift(
      `https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=emodnet__mean&format=image/tiff&subset=Lat(${l.toFixed(5)},${t.toFixed(5)})&subset=Long(${w.toFixed(5)},${e.toFixed(5)})`,
    );
  return out;
}
/** Whether a depths' file counts from the lowest astronomical tide (EMODnet's), not from a mean sea. */
export const fromLowWater = (url: string) => url.includes("emodnet");
/** Its heights counted from the mean sea, the tide going `reach` [m] either way: what stands over the highest water — or over the mean
 *  one where it hardly moves — is no bed, but the land its cells mix with the sea: 0, nothing told. In place. */
export function toMeanSea(g: Float32Array, reach: number) {
  for (let c = 0; c < g.length; c++) {
    const h = g[c]! - reach;
    if (!Number.isNaN(h)) g[c] = h > (reach < 1 ? 0 : reach + 0.5) ? 0 : h;
  }
}
/** A depths' file on a tile's own pixels (DEPTH_N a side, its margins with them): the heights over the sea, NaN unknown; null: not one,
 *  or nothing known in it. */
export function depthGrid(file: ArrayBuffer, z: number, x: number, y: number): Float32Array | null {
  const t = floatTiff(file);
  if (!t) return null;
  // (a nodata is far under any sea, or no number)
  for (let c = 0; c < t.v.length; c++) if (!(t.v[c]! > -12000 && t.v[c]! < 9000)) t.v[c] = Number.NaN;
  let v = t.v;
  if (t.place) {
    const [west, north, dx, dy] = t.place;
    v = new Float32Array(DEPTH_N * DEPTH_N);
    for (let j = 0, c = 0; j < DEPTH_N; j++) {
      const my = Math.PI * (1 - (2 * (y + (j - DEPTH_MARGIN + 0.5) / DEPTH_SIDE)) / 2 ** z),
        q = (north - Math.atan(Math.sinh(my)) / DEG) / dy - 0.5;
      for (let i = 0; i < DEPTH_N; i++, c++) {
        const p = (((x + (i - DEPTH_MARGIN + 0.5) / DEPTH_SIDE) / 2 ** z) * 360 - 180 - west) / dx - 0.5;
        v[c] = known(t.v, t.w, t.h, p, q);
      }
    }
  } else if (t.w !== DEPTH_N || t.h !== DEPTH_N) return null;
  return v.some((e) => !Number.isNaN(e)) ? v : null;
}
/** bilinear among the cells that know something */
function known(a: Float32Array, w: number, h: number, u: number, v: number): number {
  const i = Math.floor(u),
    j = Math.floor(v);
  let sum = 0,
    all = 0;
  for (let k = 0; k < 4; k++) {
    const x = i + (k & 1),
      y = j + (k >> 1);
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const e = a[y * w + x]!,
      m = (k & 1 ? u - i : 1 - u + i) * (k >> 1 ? v - j : 1 - v + j);
    if (Number.isNaN(e) || m <= 0) continue;
    sum += m * e;
    all += m;
  }
  return all > 0.05 ? sum / all : Number.NaN;
}

/** An uncompressed 32-bit float TIFF's one band (what the two services write, one in each byte order), row 0 the north; null: anything else. */
export function floatTiff(b: ArrayBuffer): {
  w: number;
  h: number;
  v: Float32Array /** its west and north edges, its cells' sides [°], when in degrees */;
  place: [number, number, number, number] | null;
} | null {
  const d = new DataView(b);
  if (b.byteLength < 8) return null;
  // (Intel's order, or Motorola's — EMODnet's)
  const le = d.getUint16(0) === 0x4949;
  if ((!le && d.getUint16(0) !== 0x4d4d) || d.getUint16(2, le) !== 42) return null;
  const at = d.getUint32(4, le);
  if (at + 2 > b.byteLength) return null;
  const tags = new Map<number, number[]>();
  for (let i = 0, n = d.getUint16(at, le); i < n; i++) {
    const e = at + 2 + 12 * i;
    if (e + 12 > b.byteLength) return null;
    const type = d.getUint16(e + 2, le),
      count = d.getUint32(e + 4, le),
      size = type === 3 ? 2 : type === 4 ? 4 : type === 12 ? 8 : 0;
    if (!size) continue;
    const p = size * count <= 4 ? e + 8 : d.getUint32(e + 8, le);
    if (p + size * count > b.byteLength) return null;
    tags.set(
      d.getUint16(e, le),
      Array.from({ length: count }, (_, k) =>
        size === 2 ? d.getUint16(p + 2 * k, le) : size === 4 ? d.getUint32(p + 4 * k, le) : d.getFloat64(p + 8 * k, le),
      ),
    );
  }
  const one = (t: number, or = 0) => tags.get(t)?.[0] ?? or;
  const w = one(256),
    h = one(257);
  if (!w || !h || w * h > 1 << 24 || one(258) !== 32 || one(259, 1) !== 1 || one(339) !== 3 || one(277, 1) !== 1) return null;
  const v = new Float32Array(w * h).fill(Number.NaN);
  // (in tiles, or in strips: tiles as wide as the image)
  const tw = one(322, w),
    th = one(323, one(278, h)),
    across = Math.ceil(w / tw);
  for (const [k, from] of (tags.get(324) ?? tags.get(273) ?? []).entries()) {
    const x0 = (k % across) * tw,
      y0 = Math.floor(k / across) * th;
    for (let y = 0; y < th && y0 + y < h; y++)
      for (let x = 0; x < tw && x0 + x < w; x++) {
        const p = from + 4 * (y * tw + x);
        if (p + 4 <= b.byteLength) v[(y0 + y) * w + x0 + x] = d.getFloat32(p, le);
      }
  }
  // (GeoTIFF: a pixel's side and a pixel's corner tied to a place, or the two as a matrix — EMODnet's —; a side under a degree is in
  // degrees)
  const side = tags.get(33550),
    tie = tags.get(33922),
    m = tags.get(34264);
  let place: [number, number, number, number] | null = null;
  if (side && tie) place = [tie[3]! - tie[0]! * side[0]!, tie[4]! + tie[1]! * side[1]!, side[0]!, side[1]!];
  else if (m) place = [m[3]!, m[7]!, m[0]!, -m[5]!];
  if (place && !(place[2] > 0 && place[2] < 1 && place[3] > 0)) place = null;
  return { w, h, v, place };
}

/** a chart's cells a side over its vector tile, and those more on each side (the tile's own buffer: 64 of its 4096 units) */
const SIDE = 512,
  EDGE = 8,
  N = SIDE + 2 * EDGE;
/** the chamfer's steps: a cell across, one aslant (Borgefors: within 8 %) */
const ONE = 5,
  ASLANT = 7;
/** Where a vector tile's sea, its lakes and its beaches lie, and each cell's way to them [cells × ONE]. */
export interface ShoreChart {
  /** 1 the sea, 2 an inland water */
  water: Uint8Array;
  toSea: Uint16Array;
  toLand: Uint16Array;
  toBeach: Uint16Array;
}
/** The chart of a vector tile; null: no sea in it. */
export function shoreChart(mvt: ArrayBuffer | Uint8Array): ShoreChart | null {
  const layer = maskLayer(mvt, "water");
  if (!layer) return null;
  const water = new Uint8Array(N * N);
  let sea = false;
  for (const wanted of [2, 1])
    for (let f = 0; f < layer.length; f++) {
      const ft = layer.feature(f);
      if (ft.type !== 3) continue;
      const cls = String(ft.properties.class ?? "");
      if ((cls === "ocean" || cls === "sea" ? 1 : 2) !== wanted) continue;
      if (wanted === 1) sea = true;
      fill(ft.loadGeometry(), SIDE / layer.extent, water, wanted);
    }
  if (!sea) return null;
  const beach = new Uint8Array(N * N);
  const cover = maskLayer(mvt, "landcover");
  if (cover)
    for (let f = 0; f < cover.length; f++) {
      const ft = cover.feature(f);
      if (ft.type === 3 && ft.properties.subclass === "beach") fill(ft.loadGeometry(), SIDE / cover.extent, beach, 1);
    }
  return {
    water,
    toSea: ways((c) => water[c] === 1),
    toLand: ways((c) => water[c] !== 1),
    toBeach: ways((c) => beach[c] === 1),
  };
}
/** A polygon's cells (its rings even-odd, their centres in it) set to `v`. */
function fill(rings: { x: number; y: number }[][], k: number, into: Uint8Array, v: number) {
  const rows: number[][] = [];
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const ax = r[j]!.x * k + EDGE,
        ay = r[j]!.y * k + EDGE,
        bx = r[i]!.x * k + EDGE,
        by = r[i]!.y * k + EDGE;
      if (ay === by) continue;
      const to = Math.min(Math.ceil(Math.max(ay, by) - 0.5), N);
      for (let y = Math.max(Math.ceil(Math.min(ay, by) - 0.5), 0); y < to; y++)
        (rows[y] ??= []).push(ax + ((y + 0.5 - ay) * (bx - ax)) / (by - ay));
    }
  for (const [y, xs] of rows.entries()) {
    if (!xs) continue;
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      into.fill(
        v,
        y * N + Math.min(Math.max(Math.ceil(xs[i]! - 0.5), 0), N),
        y * N + Math.min(Math.max(Math.ceil(xs[i + 1]! - 0.5), 0), N),
      );
  }
}
/** Each cell's way to the nearest of some, 0 in them [cells × ONE] (65535: none). */
function ways(is: (cell: number) => boolean): Uint16Array {
  const d = new Uint16Array(N * N);
  for (let c = 0; c < d.length; c++) d[c] = is(c) ? 0 : 65535;
  const pass = (from: number, by: number) => {
    for (let c = from, k = 0; k < d.length; c += by, k++) {
      if (!d[c]) continue;
      const x = c % N,
        up = c - by * N;
      let m = d[c]!;
      const behind = by > 0 ? x > 0 : x < N - 1,
        ahead = by > 0 ? x < N - 1 : x > 0;
      if (behind) m = Math.min(m, d[c - by]! + ONE);
      if (up >= 0 && up < d.length) {
        m = Math.min(m, d[up]! + ONE);
        if (behind) m = Math.min(m, d[up - by]! + ASLANT);
        if (ahead) m = Math.min(m, d[up + by]! + ASLANT);
      }
      d[c] = m;
    }
  };
  pass(0, 1);
  pass(N * N - 1, -1);
  return d;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** so near the sea the ground's own height says where it ends [m]: the map's line and a survey's differ by some metres at a rock's foot */
const SHORE_OWN_M = 30;
/** Where a tile is dry — neither the sea nor a lake, some way from it, whatever its height: a polder —, a bit a texel; then, as many bits
 *  again, where it is an inland water: a lake, a canal, a river (earth-tiles.ts lakeAt). */
export function dryMask(sea: Float32Array, chart: ShoreChart, sub: { k: number; x: number; y: number }, mpp: number): Uint8Array {
  const out = new Uint8Array((TILE * TILE) / 4),
    lakes = out.subarray((TILE * TILE) / 8),
    scale = SIDE / TILE / 2 ** sub.k,
    away = (SHORE_OWN_M * ONE * scale) / mpp;
  for (let j = 0, c = 0; j < TILE; j++) {
    const v = Math.floor((j + 0.5) * scale + sub.y * SIDE * 2 ** -sub.k + EDGE) * N;
    for (let i = 0; i < TILE; i++, c++) {
      const cell = v + Math.floor((i + 0.5) * scale + sub.x * SIDE * 2 ** -sub.k + EDGE);
      if (sea[c]! >= 0.5) continue;
      if (chart.water[cell] === 2) lakes[c >> 3]! |= 1 << (c & 7);
      else if (chart.toSea[cell]! > away) out[c >> 3]! |= 1 << (c & 7);
    }
  }
  return out;
}

/** Each height's last bit but one: the map has it dry (the shaders': a polder under the sea's level is no sea — trace.wgsl tileDry). */
export function markDry(h: Float32Array, dry: Uint8Array) {
  const u = new Uint32Array(h.buffer, h.byteOffset, TILE * TILE);
  for (let c = 0; c < u.length; c++) u[c] = (u[c]! & ~2) | (((dry[c >> 3]! >> (c & 7)) & 1) << 1);
}

/** The bed so far off the shore [m], a height measured there [m over the mean sea] (NaN, 0: none). Near the shore a measure, 60 to 450 m
 *  a cell, has the land in it: a gentle bed at least; farther out it is the bed, a flat over the mean sea too. */
export function bedUnder(toLand: number, measured: number): number {
  const shelf = 0.3 + 0.02 * Math.min(toLand, 200),
    near = -Math.min(Math.max(measured < 0 ? -measured : 0, shelf), 0.3 + 0.5 * toLand);
  return Math.abs(measured) > 0.01 ? near + (measured - near) * smooth(80, 250, toLand) : near;
}
/** A drowned land's height so far from the sea [m], what the relief gives there `h`. */
export function landOver(toSea: number, h: number): number {
  if (h >= 0.8) return h;
  const low = Math.min(0.8 + 0.03 * toSea, 2);
  // (a few metres under the sea and away from it: a polder; far under it: no land's)
  return h < -6 ? low : low + (h - low) * smooth(200, 500, toSea);
}
/** The most a land stands on a beach, or behind one [m]. */
export function beachTop(toSea: number, toBeach: number): number {
  return toSea > 400 || toBeach > 80 ? Number.POSITIVE_INFINITY : 1 + 0.06 * toSea + 1.2 * toBeach;
}

/** A place [rad] on the Mediterranean, by its bounds: Gibraltar to the Levant, neither the Atlantic, the Black Sea nor the Red Sea. */
export function inMediterranean(lat: number, lon: number): boolean {
  const a = lat * (180 / Math.PI),
    o = lon * (180 / Math.PI);
  return (
    a > 30.2 && a < 45.9 && o > -5.6 && o < 36.4 && !(a > 40.3 && o > 26.2) && !(a > 42.6 && o < 2.6) && !(a < 31 && o > 32.2 && o < 34)
  );
}
/** a survey's false ridges over the sea: so low at most [m], so narrow (their half-width) [m] */
const RIDGE_TOP_M = 4,
  RIDGE_HALF_M = 12;
/**
 * A survey's triangles over the sea, from one last return to the next — two or three metres high, some metres wide, a hundred long: black
 * slabs out of En-Vau's cliffs — taken down to the water about them; what is wider (a flat the tide bares, a bank) or higher (a rock, a
 * breakwater) kept. A low rock narrower than that and not on the map goes with them. Returns the texels lowered.
 */
export function clearRidges(h: Float32Array, sea: Float32Array, mpp: number): number {
  const low = (c: number) => sea[c]! >= FLATTEN_COVER && h[c]! > SEA_NOISE_M && h[c]! < RIDGE_TOP_M;
  let any = false;
  for (let c = 0; c < TILE * TILE && !any; c++) any = low(c);
  if (!any) return 0;
  const flat = h.slice(0, TILE * TILE);
  flattenUnderWater(flat, sea, mpp, RIDGE_HALF_M);
  let n = 0;
  for (let c = 0; c < TILE * TILE; c++)
    if (low(c) && flat[c]! < h[c]!) {
      h[c] = flat[c]!;
      n++;
    }
  return n;
}

/**
 * A survey's false ground over the sea, wide where `clearRidges` takes the narrow: its triangles from a last return to another over sea-grass,
 * one to four metres high — black islands of a hundred metres off Porquerolles, black sheets in En-Vau, 29 Dec 2026. What tells it from a flat
 * the tide bares: the bed measured there lies deep under the water — so far from the shore that the measure's coarse grid (115 m) has no
 * land mixed in it —, or the sea has no tide to bare one (`tideless`: the Mediterranean). A low rock wider than that and not on the map goes with it.
 */
const falseGround = (was: number, offM: number, measured: number | null, tideless: boolean) =>
  was < RIDGE_TOP_M && ((tideless && offM > 12) || (measured !== null && measured < -1.5 && offM > 120));

/**
 * A relief tile's ground (`h`, TILE² row-major, changed in place) brought to its coast. `sea`: the sea's cover on the same grid
 * (water-mask.ts), `chart` its vector tile's, `sub` its square of it, `mpp` its metres a texel; `depth` the measured heights' tile (DEPTH_N a side — depthGrid —; its
 * own square of it `at`). Returns the texels changed.
 */
export function shapeShore(
  h: Float32Array,
  sea: Float32Array,
  chart: ShoreChart,
  sub: { k: number; x: number; y: number },
  mpp: number,
  depth: Float32Array | null,
  at: { k: number; x: number; y: number },
  tideless = false,
): number {
  const bits = new Uint32Array(h.buffer, h.byteOffset, TILE * TILE);
  const scale = SIDE / TILE / 2 ** sub.k,
    metre = mpp / scale / ONE;
  const part = 2 ** -at.k;
  let changed = 0;
  for (let j = 0, c = 0; j < TILE; j++)
    for (let i = 0; i < TILE; i++, c++) {
      const was = h[c]!,
        survey = bits[c]! & 1;
      const u = (i + 0.5) * scale + sub.x * SIDE * 2 ** -sub.k + EDGE - 0.5,
        v = (j + 0.5) * scale + sub.y * SIDE * 2 ** -sub.k + EDGE - 0.5;
      let to = was;
      if (sea[c]! >= 0.5) {
        const known = depth ? depthAt(depth, ((i + 0.5) / TILE + at.x) * part, ((j + 0.5) / TILE + at.y) * part) : null;
        const offM = read(chart.toLand, N, u, v) * metre;
        // (a survey's breakwater, a flat the tide bares: its own)
        if (survey && was > SEA_NOISE_M && !falseGround(was, offM, known, tideless)) continue;
        const measured = known ?? Math.min(was, 0);
        // (a survey that has the bed itself, not the water over it: finer than the measure. Over the water it is a flat, where a tide bares one; where
        // none does, a false sheet: dry banks stood 60 m off the beach of Cavalière, 30 Dec 2026)
        if (depth && survey && (was < -0.3 || (!tideless && was > 0.3)) && Math.abs(was - measured) < 1) continue;
        to = bedUnder(offM, measured);
      } else if (!survey) {
        const cell = Math.min(Math.max(Math.round(v), 0), N - 1) * N + Math.min(Math.max(Math.round(u), 0), N - 1);
        if (chart.water[cell] === 2) continue;
        const toSea = read(chart.toSea, N, u, v) * metre;
        to = Math.min(landOver(toSea, was), Math.max(beachTop(toSea, read(chart.toBeach, N, u, v) * metre), 0.8));
      }
      if (to === was) continue;
      h[c] = to;
      bits[c] = (bits[c]! & ~1) | survey;
      changed++;
    }
  return changed;
}
/** A depths' grid at a place of its tile (0 … 1 each way). */
export const depthAt = (g: Float32Array, u: number, v: number) =>
  read(g, DEPTH_N, u * DEPTH_SIDE + DEPTH_MARGIN - 0.5, v * DEPTH_SIDE + DEPTH_MARGIN - 0.5);
function read(a: Float32Array | Uint16Array, n: number, u: number, v: number): number {
  const i = Math.min(Math.max(Math.floor(u), 0), n - 2),
    j = Math.min(Math.max(Math.floor(v), 0), n - 2),
    f = Math.min(Math.max(u - i, 0), 1),
    g = Math.min(Math.max(v - j, 0), 1),
    c = j * n + i;
  return (a[c]! * (1 - f) + a[c + 1]! * f) * (1 - g) + (a[c + n]! * (1 - f) + a[c + n + 1]! * f) * g;
}

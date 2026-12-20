// The IGN's LiDAR under the forests over France (docs/ANALYSE-IGN-LIDAR.md I4): the scenery worker's trees where the
// survey's canopy height model (MNH: the LiDAR's surface less its terrain) says something stands 2 m or more — the wood's
// edges, the bocage's hedges, the trees along a river, a clearing, each at its own place —, each tree as tall as the
// canopy measured over it; and their feet, and the buildings', on the IGN's own ground (its LiDAR terrain, RGE ALTI in
// its holes): the tracer's relief over France since I2. Where the survey has nothing (unflown, the sea, abroad), the
// land cover's draw as before (forest.ts forestKind) — forest.ts growForest reads both through its sources.
//
// The data come by blocks — the Web Mercator tiles of CANOPY_Z, one WMS-R request each through the Géoplateforme, CORS
// open, kept 21 days by the browser, float32 uncompressed (no other format holds the values) —: within CANOPY_NEAR of the
// scene's centre the canopy at CANOPY_N² (3.1 m a texel at 49°: a hedge's 4 m caught) and the ground at GROUND_N² (6.2 m: a
// tree's foot sunk FOREST_SINK under it holds it), beyond it both at half that; only the blocks the forest's disc touches,
// the nearest first. 1.25 MB a near block, 0.31 MB a far one: ~20 MB for a high scene's 4.75 km, measured at Saint-Lô.

import { IGN_LIDAR, IGN_RGEALTI, ignHeightUrl, lidarYields, ORTHO_BOX, RateGate } from "./earth-tiles";
import { FINE_N, FINE_TILES, FINE_Z, FineGround, SWISSTOPO } from "./national";

export { FINE_TILES, FINE_Z };
import { inLuxembourg } from "./national-borders";

/** the canopy height model's layer (LiDAR HD, 0.5 m where flown) */
export const IGN_MNH = "IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G";
/** the blocks' tile level, and their canopy's and ground's sides [px] */
export const CANOPY_Z = 14;
export const CANOPY_N = 512;
export const GROUND_N = 256;
/** the full sides within this of the scene's centre [m], half beyond */
export const CANOPY_NEAR = 2000;
/** a block's ground holes past this share: RGE ALTI fetched to fill them (fewer: the global relief under them) */
const HOLES = 0.02;
/** a ground block whose LiDAR jumps more than this between two neighbouring samples [m] (6–12 m apart: steeper than ~70°) is checked
 *  against RGE ALTI — a structure left in the survey's terrain: the Pont de Normandie's south pylon at 107 m and its deck at
 *  110–133 m over its banks, 48 m over the Seine, where RGE ALTI has 5.5 m and the river (3 Dec 2026) */
export const LIDAR_SPIKE_M = 30;
/** whether a ground grid (n a side, NaN none) has a jump past LIDAR_SPIKE_M between two neighbouring samples */
export function lidarSpiky(g: Float32Array, n: number): boolean {
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = g[j * n + i]!;
      if (Number.isNaN(v)) continue;
      if (i + 1 < n && Math.abs(g[j * n + i + 1]! - v) > LIDAR_SPIKE_M) return true;
      if (j + 1 < n && Math.abs(g[(j + 1) * n + i]! - v) > LIDAR_SPIKE_M) return true;
    }
  return false;
}
/** the canopy's code: 0.2 m a step, NODATA where the survey has none */
const STEP = 0.2;
const NODATA = 255;
/** a canopy under CANOPY_SURE [m] as flat as CANOPY_ROUGH [m] over a crown's reach: a field's crop at the survey's flight
 *  (maize, wheat: 1.6–2.5 m, flat — 6 % of the bocage's texels at Saint-Lô), not a hedge's or a thicket's (their tops
 *  ragged, their edges dropping to the ground) */
export const CANOPY_SURE = 5;
export const CANOPY_ROUGH = 1;
/** blocks fetched at once (the Géoplateforme's WMS-R: 40 requests a second an address, the terrain's tiles beside) */
const INFLIGHT = 4;
/** a request's tries */
const ATTEMPTS = 4;
/** the survey's share of the Géoplateforme's rate [requests a second] (earth-tiles.ts RateGate: the relief's tiles 20) */
export const SURVEY_RATE = 12;
const R = 6378137;
const D = Math.PI / 180;

/** a WMS-R height grid cleaned in place: its no-data — and the junk the WMS-R resamples into it along a coast — NaN; null when
 *  nothing is left (earth-tiles ignGrid's rule) */
export function cleanHeights(v: Float32Array): Float32Array | null {
  let any = false;
  for (let i = 0; i < v.length; i++) {
    const h = v[i]!;
    if (!Number.isFinite(h) || h < -100 || h > 9000) v[i] = Number.NaN;
    else any = true;
  }
  return any ? v : null;
}

/** whether a place is the IGN's (its box — metropolitan France and Corsica —, Switzerland swisstopo's, Luxembourg ACT's: national.ts) */
export const inIgnBox = (lat: number, lon: number) =>
  lon > ORTHO_BOX.west &&
  lon < ORTHO_BOX.east &&
  lat > ORTHO_BOX.south &&
  lat < ORTHO_BOX.north &&
  !SWISSTOPO.holds(lat, lon) &&
  !inLuxembourg(lat, lon);

/** the tiles of level `z` the disc of `reach` metres round a place touches, the nearest first, each with its distance [m] */
export function tilesWithin(z: number, lat: number, lon: number, reach: number): { x: number; y: number; d: number }[] {
  const t = 2 ** z,
    m = (2 * Math.PI * R * Math.cos(lat * D)) / t;
  const fx = ((lon + 180) / 360) * t,
    fy = ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t;
  const cx = Math.floor(fx),
    cy = Math.floor(fy),
    k = Math.ceil(reach / m) + 1;
  const out: { x: number; y: number; d: number }[] = [];
  for (let y = cy - k; y <= cy + k; y++)
    for (let x = cx - k; x <= cx + k; x++) {
      const d = m * Math.hypot(Math.max(x - fx, 0, fx - x - 1), Math.max(y - fy, 0, fy - y - 1));
      if (d <= reach) out.push({ x, y, d });
    }
  return out.sort((a, b) => a.d - b.d);
}
/** the survey's blocks within `reach` metres of a place (tilesWithin at CANOPY_Z) */
export const blocksWithin = (lat: number, lon: number, reach: number) => tilesWithin(CANOPY_Z, lat, lon, reach);

/** a block's grids' sides [px]: within CANOPY_NEAR of the scene's centre the full ones, half beyond */
export const blockSides = (d: number) => {
  const shrink = d <= CANOPY_NEAR ? 1 : 2;
  return { canopy: CANOPY_N / shrink, ground: GROUND_N / shrink };
};
/** A block's fetches as IgnLand makes them, as chains (system/zones.ts ZoneChain): its canopy; its ground — the LiDAR's,
 *  RGE ALTI's where it falls short. */
export function blockChains(x: number, y: number, sides: { canopy: number; ground: number }): string[][] {
  return [
    [ignHeightUrl(IGN_MNH, CANOPY_Z, x, y, sides.canopy)],
    [ignHeightUrl(IGN_LIDAR, CANOPY_Z, x, y, sides.ground), ignHeightUrl(IGN_RGEALTI, CANOPY_Z, x, y, sides.ground)],
  ];
}
/** the survey's fetches for a scene of `reach` metres round a place (IgnLand.prepare's) */
export const surveyChains = (lat: number, lon: number, reach: number): string[][] =>
  blocksWithin(lat, lon, reach).flatMap((b) => blockChains(b.x, b.y, blockSides(b.d)));

/** a place's block and its fractional pixel there (n a side; row 0 the north) */
// (canopyNear's eight neighbours: east, west, north, south, then the diagonals)
const NEAR_EX = [1, -1, 0, 0, 1, 1, -1, -1];
const NEAR_NY = [0, 0, 1, -1, 1, -1, 1, -1];

export function blockOf(lat: number, lon: number, n: number): { x: number; y: number; u: number; v: number } {
  const t = 2 ** CANOPY_Z;
  const fx = ((lon + 180) / 360) * t,
    fy = ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t;
  const x = Math.floor(fx),
    y = Math.floor(fy);
  return { x, y, u: (fx - x) * n - 0.5, v: (fy - y) * n - 0.5 };
}

/** a block's canopy coded a byte a texel: its no-data (and the junk the WMS-R resamples into it) NODATA, under 0 none */
export function codeCanopy(v: Float32Array): Uint8Array {
  const out = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i++) {
    const h = v[i]!;
    out[i] = !Number.isFinite(h) || h < -100 || h > 200 ? NODATA : Math.min(NODATA - 1, Math.max(0, Math.round(h / STEP)));
  }
  return out;
}

/** Common interface for surveys that provide both ground and measured canopy heights (IgnLand in France, LuxLand in Luxembourg). */
export interface SurveyLand {
  requests: number;
  errors: string[];
  prepare(lat: number, lon: number, reach: number, o?: { ground?: boolean }): Promise<void>;
  ground(lat: number, lon: number): number;
  hasCanopy(lat: number, lon: number): boolean;
  canopy(lat: number, lon: number): number;
  canopyNear(lat: number, lon: number, r: number): number;
}
export function isSurveyLand(x: unknown): x is SurveyLand {
  return !!x && typeof x === "object" && "canopyNear" in x && "canopy" in x;
}

/** The survey over a scenery's box: its blocks fetched once, then read as the worker grows its forest. */
export class IgnLand implements SurveyLand {
  private canopyBlocks = new Map<string, { n: number; v: Uint8Array } | null>();
  private groundBlocks = new Map<string, { n: number; v: Float32Array } | null>();
  /** the requests made, their bytes, the failures (the scenery's stats) */
  requests = 0;
  errors: string[] = [];
  private gate: RateGate;
  constructor(
    private fetchBytes: (url: string) => Promise<ArrayBuffer>,
    rate = SURVEY_RATE,
    // A synchronous, owned copy only. A miss always takes the network gate.
    private cached?: (url: string) => ArrayBuffer | undefined,
  ) {
    this.gate = new RateGate(rate);
  }

  /** the blocks within `reach` metres of a place, fetched INFLIGHT at a time, the nearest first; `ground` false: their canopy alone
   *  (PLAN-J8 J8-8: a mesh cell's measured roofs — the cells' worker) */
  async prepare(lat: number, lon: number, reach: number, o: { ground?: boolean } = {}) {
    const keys = blocksWithin(lat, lon, reach);
    let next = 0;
    const run = async () => {
      while (next < keys.length) {
        const { x, y, d } = keys[next++]!;
        await this.block(x, y, blockSides(d), o.ground !== false);
      }
    };
    await Promise.all(Array.from({ length: INFLIGHT }, run));
  }

  /** a block's grid, within SURVEY_RATE, asked up to ATTEMPTS times (the Géoplateforme refuses a request now and then —
   *  "LayerNotDefined" over its rate, a 502 —, the next one answered); null when it failed — the land cover's there, the
   *  scene whole */
  private async grid(layer: string, x: number, y: number, n: number): Promise<Float32Array | null> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++)
      try {
        const url = ignHeightUrl(layer, CANOPY_Z, x, y, n);
        let b = this.cached?.(url);
        if (!b) {
          await this.gate.take();
          this.requests++;
          b = await this.fetchBytes(url);
        } else this.requests++;
        return b.byteLength === n * n * 4 ? new Float32Array(b) : null;
      } catch (e) {
        if (attempt === ATTEMPTS - 1) {
          if (this.errors.length < 4) this.errors.push(String(e).slice(0, 320));
        } else await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
      }
    return null;
  }

  private async block(x: number, y: number, sides: { canopy: number; ground: number }, ground = true) {
    const key = `${x}/${y}`,
      cn = sides.canopy,
      gn = sides.ground;
    const [mnh, lidar] = await Promise.all([this.grid(IGN_MNH, x, y, cn), ground ? this.grid(IGN_LIDAR, x, y, gn) : null]);
    this.canopyBlocks.set(key, mnh && { n: cn, v: codeCanopy(mnh) });
    this.lastX = Number.NaN;
    if (!ground) return;
    // (the ground: the LiDAR's terrain, RGE ALTI in its holes — earth-tiles' rule, its no-data and coastal junk dropped; a block
    // with a spike — a bridge's pylon or deck left in the LiDAR's terrain — checked against RGE ALTI, which is taken wherever the
    // two part by more than LIDAR_TRUST_M (earth-tiles' lidarYields): the Pont de Normandie's south pylon stood on its own 107 m,
    // its legs gone, its mast hung in the air — Sam, 3 Dec 2026: « le pylône gauche flotte dans les airs »)
    const clean = (v: Float32Array | null) => (v ? cleanHeights(v) : null);
    let g = clean(lidar);
    let holes = 0;
    if (g) for (const h of g) if (Number.isNaN(h)) holes++;
    const spiky = !!g && lidarSpiky(g, gn);
    if (!g || holes > HOLES * g.length || spiky) {
      const r = clean(await this.grid(IGN_RGEALTI, x, y, gn));
      if (!g) g = r;
      else if (r) for (let i = 0; i < g.length; i++) if (spiky ? lidarYields(g[i]!, r[i]!) : Number.isNaN(g[i]!)) g[i] = r[i]!;
    }
    this.groundBlocks.set(key, g && { n: gn, v: g });
  }

  /** the IGN's ground at a place [m above the sea] (bilinear; NaN where it has none) */
  ground(lat: number, lon: number): number {
    const b = blockOf(lat, lon, 1);
    const g = this.groundBlocks.get(`${b.x}/${b.y}`);
    if (!g) return Number.NaN;
    const n = g.n,
      u = (b.u + 0.5) * n - 0.5,
      v = (b.v + 0.5) * n - 0.5;
    const i = Math.max(0, Math.min(n - 2, Math.floor(u))),
      j = Math.max(0, Math.min(n - 2, Math.floor(v)));
    const fx = Math.max(0, Math.min(1, u - i)),
      fy = Math.max(0, Math.min(1, v - j));
    const at = (a: number, c: number) => g.v[(j + c) * n + i + a]!;
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
  }

  /** the IGN's ground of the relief's finest level (national.ts FineGround: its z 17 tiles, the same requests as the page's — the
   *  scenery's blocks over a z 14 tile are 7 m a sample, a metre off it on a river's banks) */
  readonly fine = new FineGround((x, y) => this.fineTile(x, y));
  /** the relief's own preparation of a z 17 tile after its survey (FineGround.finish: the scenery worker's inland water levelled) */
  get fineFinish(): FineGround["finish"] {
    return this.fine.finish;
  }
  set fineFinish(f: FineGround["finish"]) {
    this.fine.finish = f;
  }
  /** the z 17 tiles asked for fineGround (its budget's count) */
  get fineAsked(): number {
    return this.fine.asked;
  }

  /** the IGN's ground at a place as the relief's finest level draws it [m above the sea]; NaN: none (FineGround.at) */
  fineGround(lat: number, lon: number, budget = FINE_TILES): Promise<number> {
    return this.fine.at(lat, lon, budget);
  }

  /** a z 17 tile's ground (ignGround's rule: the LiDAR's terrain, RGE ALTI in its holes and where a spike parts them) */
  private async fineTile(x: number, y: number): Promise<Float32Array | null> {
    const get = async (layer: string) => {
      const url = ignHeightUrl(layer, FINE_Z, x, y, FINE_N);
      let b = this.cached?.(url);
      for (let attempt = 0; !b && attempt < 2; attempt++)
        try {
          await this.gate.take();
          this.requests++;
          b = await this.fetchBytes(url);
        } catch (e) {
          // (the LiDAR's gaps — "LayerNotDefined" —: RGE ALTI's, at once)
          if (String(e).includes("LayerNotDefined")) return null;
          if (attempt === 1 && this.errors.length < 4) this.errors.push(String(e).slice(0, 320));
        }
      return b && b.byteLength === FINE_N * FINE_N * 4 ? cleanHeights(new Float32Array(b)) : null;
    };
    let g = await get(IGN_LIDAR);
    if (!g || g.some(Number.isNaN) || lidarSpiky(g, FINE_N)) {
      const r = await get(IGN_RGEALTI);
      if (!g) g = r;
      else if (r) for (let i = 0; i < g.length; i++) if (lidarYields(g[i]!, r[i]!)) g[i] = r[i]!;
    }
    return g;
  }

  /** whether the canopy's block over a place came in (PLAN-J8 J8-8: a mesh cell's roofs measured — its Canopy flag) */
  hasCanopy(lat: number, lon: number): boolean {
    const b = blockOf(lat, lon, 1);
    return !!this.canopyBlocks.get(`${b.x}/${b.y}`);
  }
  /** the canopy's height at a place [m] (its texel; NaN where the survey has none) */
  canopy(lat: number, lon: number): number {
    const t = 2 ** CANOPY_Z;
    return this.canopyAt(((lon + 180) / 360) * t, ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t);
  }
  // (the last block read, kept: the forest's ~2 M cells and their eight neighbours ask the same block over and over — its
  // string key's Map lookup and the Mercator's asinh each time had been most of the forest's canopy time)
  private lastX = Number.NaN;
  private lastY = Number.NaN;
  private lastBlock: { n: number; v: Uint8Array } | null | undefined;
  /** the canopy at a CANOPY_Z tile coordinate (x, y fractional) */
  private canopyAt(fx: number, fy: number): number {
    const x = Math.floor(fx),
      y = Math.floor(fy);
    if (x !== this.lastX || y !== this.lastY) {
      this.lastX = x;
      this.lastY = y;
      this.lastBlock = this.canopyBlocks.get(`${x}/${y}`);
    }
    const c = this.lastBlock;
    if (!c) return Number.NaN;
    const n = c.n,
      i = Math.max(0, Math.min(n - 1, Math.floor((fx - x) * n))),
      j = Math.max(0, Math.min(n - 1, Math.floor((fy - y) * n)));
    const code = c.v[j * n + i]!;
    return code === NODATA ? Number.NaN : code * STEP;
  }

  /** the canopy's top within `r` metres of a place — the place and eight round it: a crown reaching over a hedge from its
   *  cell's foot —, NaN where the survey has none at the place itself; 0 over a crop (CANOPY_SURE, CANOPY_ROUGH) */
  canopyNear(lat: number, lon: number, r: number): number {
    const t = 2 ** CANOPY_Z;
    const fx0 = ((lon + 180) / 360) * t,
      fy0 = ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t;
    const h0 = this.canopyAt(fx0, fy0);
    if (!Number.isFinite(h0)) return h0;
    // (the eight neighbours r metres round, offset on the tile grid itself — linear over a few metres: Mercator's y grows as
    // sec(lat) —, not each through the Mercator again)
    const sx = (r / (R * Math.cos(lat * D))) * (t / (2 * Math.PI)),
      sy = (r / (R * Math.cos(lat * D))) * (t / (2 * Math.PI));
    let top = h0,
      low = h0;
    for (let a = 0; a < 8; a++) {
      const s = a < 4 ? 1 : Math.SQRT1_2;
      const ex = NEAR_EX[a]! * s,
        ny = NEAR_NY[a]! * s;
      const h = this.canopyAt(fx0 + ex * sx, fy0 - ny * sy);
      if (h > top) top = h;
      if (h < low) low = h;
    }
    return top < CANOPY_SURE && top - low < CANOPY_ROUGH ? 0 : top;
  }
}

// National sources (docs/ANALYSE-IGN-LIDAR.md I7): a country's own surveys over its land — orthophotos finer than the
// satellite's imagery, a terrain model finer than the radar's — behind one interface, the tiles taking theirs where their
// centre is that country's: the IGN over France (I1, I2: earth-tiles.ts builds it), swisstopo over Switzerland and
// Liechtenstein (here). A source: its box and its land, its orthophotos' URL and their colours' fit to the rest of the Earth,
// the first level its heights take, a Web Mercator tile's heights above the sea (NaN where it has none), its credit. The more
// specific first: a tile in Switzerland is swisstopo's though the IGN's box holds it too.

import { LIECHTENSTEIN, SWITZERLAND } from "./national-borders";
import { decodeQuantizedMesh, drawMeshesSliced, geodeticTileBox, geodeticTilesOver, type QuantizedMesh } from "./quantized-mesh";

const TILE = 256;
const D = Math.PI / 180;

/** an orthophoto's colours into the game's (earth-tiles.ts orthoColour): L′ = tone₀ · L^tone₁, the channels' gains */
export interface OrthoFit {
  tone: readonly [number, number];
  chroma: readonly [number, number, number];
  /** (a source whose colours a tone curve cannot fit — the USGS's, usa-colour.ts —) per channel, 256 entries each: sRGB in, out */
  lut?: Uint8Array;
}
export interface NationalSource {
  id: "ign" | "swisstopo" | "lux" | "usa" | "mapterhorn";
  /** (Q7 G1/G2) its declarations in system/sources.ts — imagery, heights, surface… */
  declares: readonly string[];
  box: { west: number; east: number; south: number; north: number };
  /** whether a place [°] is its land */
  holds(lat: number, lon: number): boolean;
  /** its orthophotos' tile (null: a relief-only source — Mapterhorn's world, lot E —: the imagery stays the world's) */
  orthoUrl: ((z: number, x: number, y: number) => string) | null;
  /** an answer that holds no photograph, though a 200 (absent: a 404 alone says so) */
  orthoEmpty?: (b: { type: string; size: number }) => boolean;
  /** a photograph with holes in it (transparent pixels): the world's imagery laid under it */
  orthoHoles?: (b: { type: string; size: number }) => boolean;
  /** its orthophotos' finest level (none: every level the game asks — the IGN's, swisstopo's go to z 18 and finer); beyond it the
   *  coarser levels' imagery, not asked: the USGS's cache ends at z 16, its z 17–18 answered 404 by the hundred — the network's
   *  light red all the way down an approach to JFK (Sam, 6 Nov 2026) */
  orthoZ1?: number;
  fit: OrthoFit;
  /** the first level its heights take (coarser: the global data's) */
  heightsFrom: number;
  /** a tile's heights above the sea [m] (TILE², row 0 the north; NaN where it has none), with the far levels' overground
   *  where it has a surface model (I6) and `hlod`; null: none at all, or refused */
  heights(
    z: number,
    x: number,
    y: number,
    signal: AbortSignal,
    hlod: boolean,
    /** its ground already in (a first pass's): the surface alone asked over it (T8 — the near ground before the far
     *  silhouettes) */
    ground?: Float32Array,
    /** the coarser levels' heights over the tile on a 16 × 16 grid of its cells' centres (row 0 the north; NaN unknown): a
     *  survey's interpolated stretches checked against them (earth-tiles.ts lidarSuspect) */
    coarse?: Float32Array,
  ): Promise<{ h: Float32Array; over: Float32Array | null } | null>;
  /** every URL `heights` may fetch for a tile, its fallbacks included (the offline zones' — zones.ts) */
  heightUrls(z: number, x: number, y: number, hlod: boolean): string[];
}

/** a point in an outline (longitude, latitude pairs) — even–odd */
export function insideOutline(lat: number, lon: number, ring: readonly number[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x1 = ring[i]!,
      y1 = ring[i + 1]!,
      x2 = ring[j]!,
      y2 = ring[j + 1]!;
    if (y1 > lat !== y2 > lat && lon < x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1)) inside = !inside;
  }
  return inside;
}
const inBox = (b: NationalSource["box"], lat: number, lon: number) => lon > b.west && lon < b.east && lat > b.south && lat < b.north;

/** the source whose land a place is, the more specific first; null: none */
export function sourceAt(sources: readonly NationalSource[], lat: number, lon: number): NationalSource | null {
  for (const s of sources) if (inBox(s.box, lat, lon) && s.holds(lat, lon)) return s;
  return null;
}
/** a Web Mercator tile's source (of a level of n a side): its centre's */
export function tileSource(sources: readonly NationalSource[], n: number, x: number, y: number): NationalSource | null {
  const xw = ((x % n) + n) % n;
  const lon = ((xw + 0.5) / n) * 360 - 180,
    lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) / D;
  return sourceAt(sources, lat, lon);
}
/** the sources' boxes as one (the tracer's: where the relief's levels' imagery is a photograph — earth-tiles.ts orthoParams) */
export function sourcesBox(sources: readonly NationalSource[]): NationalSource["box"] {
  return {
    west: Math.min(...sources.map((s) => s.box.west)),
    east: Math.max(...sources.map((s) => s.box.east)),
    south: Math.min(...sources.map((s) => s.box.south)),
    north: Math.max(...sources.map((s) => s.box.north)),
  };
}

// ---- swisstopo: SWISSIMAGE (10–25 cm) through its WMTS in Web Mercator; swissALTI3D (0.5 m, its heights above the sea,
// LHN95) through the terrain service's quantized meshes (EPSG:4326, TMS) — geo.admin.ch, CORS open, free geodata (OGD)
/** SWISSIMAGE against EOX's colours as the game has them, fitted on twelve places' z 14 tiles (the Seeland's fields, the
 *  Jura's forests, the Jungfrau's rock and ice, Lavaux's vines, Zürich, the Léman's shore, the Emmental, the Valais, the
 *  Engadin, the Ticino, Thurgau's orchards, the Gruyère): the IGN's method (earth-tiles.ts ORTHO_FIT), near its values */
export const SWISS_FIT: OrthoFit = { tone: [0.8672, 1.4726], chroma: [0.7599, 1.1007, 0.3565] };
export const swissimageUrl = (z: number, x: number, y: number) =>
  `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;

// ---- ACT Luxembourg (PLAN-LUXEMBOURG-AAA LU-1 / LU-8): ortho_latest (summer 2025, 10 cm, CC0) and ortho_2025_winter
// (winter 2025, 10 cm, CC0) through its WMTS in Web Mercator
/** ACT ortho_latest fitted on twelve interior Luxembourg z 14 tiles (old town, Kirchberg, Moselle, Éislek, Mullerthal,
 *  Haute-Sûre, Minett, ELLX, Gutland, Grünewald, Vianden, Clervaux) against ORTHO_FIT-graded Lorraine (IGN) & EOX */
export const LUX_FIT: OrthoFit = { tone: [0.78, 1.85], chroma: [0.7884, 1.1126, 0.508] };
/** ACT ortho_2025_winter fitted on the same twelve z 14 tiles against summer LUX_FIT */
export const LUX_WINTER_FIT: OrthoFit = { tone: [0.88, 1.75], chroma: [0.7884, 1.1126, 0.508] };
let luxWinterMode = false;
/** Meteorological winter in Luxembourg (December, January, February): switches ACT orthophoto to ortho_2025_winter (LU-8). */
export function isLuxWinterDate(d: Date): boolean {
  const m = d.getUTCMonth();
  return m === 11 || m === 0 || m === 1;
}
export function isLuxWinter(): boolean {
  return luxWinterMode;
}
/** Set Luxembourg seasonal imagery mode; returns true if the mode changed. */
export function setLuxWinter(winter: boolean): boolean {
  if (luxWinterMode === winter) return false;
  luxWinterMode = winter;
  return true;
}
export const luxOrthoUrl = (z: number, x: number, y: number, winter = luxWinterMode) =>
  `https://wmts1.geoportail.lu/opendata/wmts/${winter ? "ortho_2025_winter" : "ortho_latest"}/GLOBAL_WEBMERCATOR_4_V3/${z}/${x}/${y}.jpeg`;
export const swissTerrainUrl = (g: number, x: number, y: number) =>
  `https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/${g}/${x}/${y}.terrain?v=1.43646.0`;
/** the terrain's finest level (its meshes' spacing ~1.9 m in the Alps at 16, 0.7 m at 18) */
export const SWISS_TERRAIN_G1 = 17;
/** a Web Mercator tile's terrain level: one coarser — the geodetic tiles twice its width, one or two of them under it; their
 *  meshes' spacing about twice its texel (a mountain's tile 0.6 MB so, four times that a level finer) */
export const swissTerrainLevel = (z: number) => Math.min(z - 1, SWISS_TERRAIN_G1);

/** a quantized-mesh terrain service's configuration (shared by swisstopo and ACT Luxembourg — PLAN-LUXEMBOURG-AAA LU-2) */
export interface MeshTerrainConfig {
  /** tile URL for geodetic TMS level g, col x, row y (null: outside available coverage or disabled) */
  url(g: number, x: number, y: number): string | null;
  /** geodetic level g for Web Mercator zoom z */
  level(z: number): number;
  /** optional async bootstrap (e.g. reading layer.json for dynamic version & available ranges); false disables the source */
  /** optional one-time metadata init (e.g. ACT layer.json); must not take a per-tile AbortSignal */
  ready?(): Promise<boolean>;
  /** optional predicate indicating permanent HTTP refusal of metadata (separate from transient network blips/backoff) */
  isRefused?(): boolean;
  /** optional host rate limit [requests / second] */
  rate?: number;
  /** optional max concurrent in-flight requests */
  maxInflight?: number;
  /** optional consecutive-failure circuit breaker threshold */
  maxFailures?: number;
}

/** Shared quantized-mesh fetcher + LRU cache + rasterizer into 256² Web Mercator grids (swisstopo & ACT Luxembourg) */
export class MeshTerrain {
  private meshes = new Map<string, Promise<QuantizedMesh | null>>();
  private inflight = 0;
  private waitQueue: (() => void)[] = [];
  private nextSlot = 0;
  private consecutiveFailures = 0;
  disabled = false;
  constructor(
    readonly cfg: MeshTerrainConfig,
    private kept = 48,
  ) {}

  private async acquire(): Promise<void> {
    const max = this.cfg.maxInflight;
    if (max && this.inflight >= max) {
      await new Promise<void>((r) => this.waitQueue.push(r));
    }
    this.inflight++;
    if (this.cfg.rate) {
      const step = 1000 / this.cfg.rate;
      const now = performance.now();
      const at = Math.max(now, this.nextSlot);
      this.nextSlot = at + step;
      if (at > now) await new Promise((r) => setTimeout(r, at - now));
    }
  }
  private release(): void {
    this.inflight = Math.max(0, this.inflight - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  mesh(g: number, x: number, y: number, signal: AbortSignal): Promise<QuantizedMesh | null> {
    if (this.disabled) return Promise.resolve(null);
    const url = this.cfg.url(g, x, y);
    if (!url) return Promise.resolve(null);
    const key = `${g}/${x}/${y}`;
    let p = this.meshes.get(key);
    if (p) {
      this.meshes.delete(key);
      this.meshes.set(key, p);
      return p;
    }
    p = (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (this.disabled) return null;
        await this.acquire();
        try {
          const r = await fetch(url, { signal });
          if (r.status === 404) {
            this.consecutiveFailures = 0;
            return null;
          }
          if (r.ok) {
            this.consecutiveFailures = 0;
            return decodeQuantizedMesh(await r.arrayBuffer(), geodeticTileBox(g, x, y));
          }
        } catch (e) {
          if (signal.aborted) throw e;
        } finally {
          this.release();
        }
        await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
      }
      this.consecutiveFailures++;
      if (this.cfg.maxFailures && this.consecutiveFailures >= this.cfg.maxFailures) this.disabled = true;
      return null;
    })();
    // (a failure not kept: asked again next time)
    p.then(
      (m) => void (m || this.meshes.delete(key)),
      () => this.meshes.delete(key),
    );
    this.meshes.set(key, p);
    while (this.meshes.size > this.kept) this.meshes.delete(this.meshes.keys().next().value!);
    return p;
  }

  urls(z: number, x: number, y: number): string[] {
    if (this.disabled) return [];
    const n = 2 ** z;
    const lat = (t: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) / D;
    const g = this.cfg.level(z);
    const out: string[] = [];
    for (const [gx, gy] of geodeticTilesOver(g, (x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y))) {
      const u = this.cfg.url(g, gx, gy);
      if (u) out.push(u);
    }
    return out;
  }

  async heights(z: number, x: number, y: number, signal: AbortSignal, coarse?: Float32Array): Promise<Float32Array | null> {
    if (this.disabled || signal.aborted) return null;
    if (this.cfg.ready) {
      const ok = await this.cfg.ready();
      if (!ok) {
        // Backoff / transient network blip: fall back to Mapterhorn for this tile WITHOUT counting a mesh failure.
        // Only repeated real HTTP refusals (isRefused) disable the terrain source for the session.
        if (this.cfg.isRefused?.()) this.disabled = true;
        return null;
      }
    }
    if (signal.aborted) return null;
    const n = 2 ** z;
    const lat = (t: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) / D;
    const west = (x / n) * 360 - 180,
      east = ((x + 1) / n) * 360 - 180,
      north = lat(y),
      south = lat(y + 1);
    const g = this.cfg.level(z);
    const tiles = geodeticTilesOver(g, west, south, east, north);
    const got = await Promise.all(tiles.map(([gx, gy]) => this.mesh(g, gx, gy, signal)));
    const ms = got.filter((m): m is QuantizedMesh => !!m);
    if (!ms.length) return null;
    // (a vertex's cell: its longitude across, its Mercator y down)
    const cell = (lon: number, la: number): [number, number] => [
      ((lon - west) / (east - west)) * TILE,
      (((1 - Math.asinh(Math.tan(la * D)) / Math.PI) / 2) * n - y) * TILE,
    ];
    const h = await drawMeshesSliced(ms, TILE, cell);
    if (coarse && meshSuspect(h, coarse)) return null;
    return h;
  }
}

/** Sanity guard for quantized-mesh heights against the coarser levels (16×16 grid): rejects a corrupted/aberrant mesh > 60 m off */
export function meshSuspect(h: Float32Array, coarse: Float32Array): boolean {
  const n = Math.round(Math.sqrt(coarse.length)),
    k = TILE / n;
  let checked = 0,
    bad = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = coarse[j * n + i]!,
        v = h[(j * k + k / 2) * TILE + i * k + k / 2]!;
      if (Number.isNaN(c) || Number.isNaN(v)) continue;
      checked++;
      if (Math.abs(v - Math.max(c, 0)) > 60) bad++;
    }
  return checked >= 16 && bad > checked * 0.25;
}

const swissTerrain = new MeshTerrain({ url: swissTerrainUrl, level: swissTerrainLevel });

export const SWISSTOPO: NationalSource = {
  id: "swisstopo",
  declares: ["swissimage", "swissalti3d"],
  box: { west: 5.95, east: 10.5, south: 45.81, north: 47.82 },
  holds: (lat, lon) => insideOutline(lat, lon, SWITZERLAND) || insideOutline(lat, lon, LIECHTENSTEIN),
  orthoUrl: swissimageUrl,
  fit: SWISS_FIT,
  heightsFrom: 11,
  heightUrls: (z, x, y) => swissTerrain.urls(z, x, y),
  async heights(z, x, y, signal) {
    const h = await swissTerrain.heights(z, x, y, signal);
    return h ? { h, over: null } : null;
  },
};

// ---- ACT Luxembourg LiDAR 2024 quantized-mesh terrain (PLAN-LUXEMBOURG-AAA LU-2)
export const LUX_TERRAIN_BASE = "https://acts3.geoportail.lu/3d-data/3d-tiles/ACT2024_LiDAR_Terrain";
export const LUX_TERRAIN_G1 = 17;
export const luxTerrainLevel = (z: number) => Math.min(z, LUX_TERRAIN_G1);
export interface TileRange {
  startX: number;
  endX: number;
  startY: number;
  endY: number;
}
/** layer.json metadata for ACT2024_LiDAR_Terrain (version read dynamically at runtime, fallback only for offline planning) */
let luxLayerVersion = "1.1746804086315671";
let luxLayerAvailable: TileRange[][] | null = null;
let luxLayerReady = false;
let luxLayerLoad: Promise<boolean> | null = null;
let luxLayerFailures = 0;
let luxLayerHttpRefusals = 0;
let luxLayerRetryAt = 0;
const LUX_LAYER_MAX_REFUSALS = 6;

/** Reset cached layer.json state (unit tests). */
export function resetLuxLayerState(): void {
  luxLayerReady = false;
  luxLayerLoad = null;
  luxLayerFailures = 0;
  luxLayerHttpRefusals = 0;
  luxLayerRetryAt = 0;
}
/** Clear only the backoff timer (unit tests simulating elapsed backoff between real attempts). */
export function clearLuxLayerBackoff(): void {
  luxLayerRetryAt = 0;
}
export function luxLayerRefused(): boolean {
  return luxLayerHttpRefusals >= LUX_LAYER_MAX_REFUSALS;
}

export function luxTerrainUrl(g: number, x: number, y: number, version = luxLayerVersion): string {
  return `${LUX_TERRAIN_BASE}/${g}/${x}/${y}.terrain?v=${version}`;
}
export function inTileRanges(available: readonly (readonly TileRange[])[] | null, g: number, x: number, y: number): boolean {
  if (!available) return true;
  const ranges = available[g];
  if (!ranges?.length) return false;
  for (const r of ranges) if (x >= r.startX && x <= r.endX && y >= r.startY && y <= r.endY) return true;
  return false;
}
/** Load ACT layer.json once without tying it to any tile's AbortSignal; transient network errors and 5xx outages
 *  back off and retry (up to 5 min cooldown on repeated 5xx), while only repeated real HTTP 4xx refusals disable the source. */
export function loadLuxLayerJson(fetcher: typeof fetch = fetch): Promise<boolean> {
  if (luxLayerReady) return Promise.resolve(true);
  if (luxLayerRefused()) return Promise.resolve(false);
  if (luxLayerLoad) return luxLayerLoad;
  if (luxLayerRetryAt > Date.now()) return Promise.resolve(false);
  luxLayerLoad = (async () => {
    try {
      const init = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(15_000) } : undefined;
      const r = await fetcher(`${LUX_TERRAIN_BASE}/layer.json`, init);
      if (!r.ok) {
        luxLayerFailures++;
        if (r.status >= 400 && r.status < 500) {
          luxLayerHttpRefusals++;
          luxLayerRetryAt = Date.now() + Math.min(60_000, 1000 * 2 ** Math.min(6, luxLayerFailures - 1));
        } else {
          // 5xx transient outage (e.g. 503): long cooldown up to 5 min, never permanently disables for the session
          luxLayerRetryAt = Date.now() + Math.min(300_000, 5_000 * 2 ** Math.min(6, luxLayerFailures - 1));
        }
        return false;
      }
      const j = (await r.json()) as { version?: string; available?: TileRange[][] };
      if (typeof j.version === "string" && j.version.length > 0) luxLayerVersion = j.version;
      if (Array.isArray(j.available)) luxLayerAvailable = j.available;
      luxLayerReady = true;
      luxLayerFailures = 0;
      luxLayerHttpRefusals = 0;
      luxLayerRetryAt = 0;
      return true;
    } catch {
      // Network error / offline / timeout: back off and retry later, NEVER count as permanent HTTP refusal
      luxLayerFailures++;
      luxLayerRetryAt = Date.now() + Math.min(60_000, 1000 * 2 ** Math.min(6, luxLayerFailures - 1));
      return false;
    } finally {
      luxLayerLoad = null;
    }
  })();
  return luxLayerLoad;
}
export const luxTerrain = new MeshTerrain({
  url: (g, x, y) => (inTileRanges(luxLayerAvailable, g, x, y) ? luxTerrainUrl(g, x, y) : null),
  level: luxTerrainLevel,
  ready: () => loadLuxLayerJson(),
  isRefused: luxLayerRefused,
  rate: 20,
  maxInflight: 8,
  maxFailures: 6,
});

/** the scenery's ground over Switzerland (scenery-worker.ts: its trees' and buildings' feet on the tracer's ground — I7): the
 *  terrain's meshes of SWISS_GROUND_G (~14 m between vertices in the Alps, a mesh 2.4 × 1.7 km) over the scene's box, each
 *  drawn into a grid of GROUND_CELLS² over its own box, read bilinear */
export const SWISS_GROUND_G = 13;
/** Luxembourg's scenery ground level (~5 m adaptive vertices, ~1.2 × 0.8 km a mesh, 20–40 KB) */
export const LUX_GROUND_G = 14;
/** the scenery's ground's meshes over the box of `reach` metres round a place [°] (the offline zones' too: system/zones.ts) */
export function meshGroundTiles(g: number, lat: number, lon: number, reach: number): [number, number][] {
  const dLat = reach / 111_195,
    dLon = reach / (111_195 * Math.cos(lat * D));
  return geodeticTilesOver(g, lon - dLon, lat - dLat, lon + dLon, lat + dLat);
}
export const swissGroundTiles = (lat: number, lon: number, reach: number) => meshGroundTiles(SWISS_GROUND_G, lat, lon, reach);
export const luxGroundTiles = (lat: number, lon: number, reach: number) => meshGroundTiles(LUX_GROUND_G, lat, lon, reach);
const GROUND_CELLS = 256;

/** (20 Dec 2026) the relief's finest level (earth-tiles: z 17 over France and Luxembourg, its tiles 256²) — FineGround's */
export const FINE_Z = 17;
export const FINE_N = 256;
/** the z 17 tiles a scene may ask for its decks' ends (≈ 220 × 160 m each at 44° N; 256 KiB a tile — 12 MiB at most; 32 until the
 *  Luxembourg's city spent them all, 20 Dec 2026) */
export const FINE_TILES = 48;

/** (20 Dec 2026 — Sam: « fais le pont de Pomier et de St-Jean-de-Valériscle parfaits ») the ground as the relief's finest level
 *  draws it — the crafts and the cars stand on it (the contact's level) —: its z 17 tiles, loaded by the survey (`load`: the same
 *  requests as the page's), prepared as the relief prepares its own (`finish`: the inland water levelled), read as heightAt reads
 *  them (bilinear between the texels' centres). The scenery's ground blocks over a z 14 tile are 5–7 m a sample: on a river's banks
 *  they parted from it by a metre — the decks' ends laid on them 0.8–1.3 m under the banks at Pomier, half a metre under the ground
 *  at the Pont Adolphe's and the Pétrusse's ends (e2e bridges-joints) */
export class FineGround {
  private tiles = new Map<string, Promise<Float32Array | null>>();
  /** the relief's own preparation of a tile after its survey (the scenery worker's); none: the survey's heights */
  finish?: (z: number, x: number, y: number, h: Float32Array) => Promise<Float32Array>;
  constructor(private load: (x: number, y: number) => Promise<Float32Array | null>) {}
  /** the tiles asked (the budget's count) */
  get asked(): number {
    return this.tiles.size;
  }
  /** the ground at a place [m above the sea]; NaN: none — its tiles beyond `budget` (the scene's nearest places first), refused, or
   *  no data there */
  async at(lat: number, lon: number, budget = FINE_TILES): Promise<number> {
    const t = 2 ** FINE_Z * FINE_N;
    const gx = ((lon + 180) / 360) * t - 0.5,
      gy = ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t - 0.5;
    const x0 = Math.floor(gx),
      y0 = Math.floor(gy),
      fx = gx - x0,
      fy = gy - y0;
    const v: number[] = [];
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const X = x0 + i,
        Y = y0 + j,
        tx = Math.floor(X / FINE_N),
        ty = Math.floor(Y / FINE_N);
      const g = await this.tile(tx, ty, budget);
      if (!g) return Number.NaN;
      v.push(g[(Y - ty * FINE_N) * FINE_N + X - tx * FINE_N]!);
    }
    return (v[0]! * (1 - fx) + v[1]! * fx) * (1 - fy) + (v[2]! * (1 - fx) + v[3]! * fx) * fy;
  }
  private tile(x: number, y: number, budget: number): Promise<Float32Array | null> {
    const key = `${x}/${y}`;
    let p = this.tiles.get(key);
    if (p) return p;
    if (this.tiles.size >= budget) return Promise.resolve(null);
    p = (async () => {
      let g = await this.load(x, y).catch(() => null);
      if (g && this.finish) {
        const h = g;
        g = await this.finish(FINE_Z, x, y, h).catch(() => h);
      }
      return g;
    })();
    this.tiles.set(key, p);
    return p;
  }
}

/** Shared quantized-mesh scenery ground (swisstopo & ACT Luxembourg — PLAN-LUXEMBOURG-AAA LU-2) */
export class MeshGround {
  private grids = new Map<string, { box: [number, number, number, number]; v: Float32Array } | null>();
  requests = 0;
  errors: string[] = [];
  /** the ground of the relief's finest level (the page's MeshTerrain.heights at z 17: its meshes of `fineG` drawn into the tile) */
  readonly fine = new FineGround((x, y) => this.fineTile(x, y));
  constructor(
    private fetchBytes: (url: string) => Promise<ArrayBuffer>,
    readonly groundG: number,
    private tileUrl: (g: number, x: number, y: number) => string | null,
    private ready?: () => Promise<boolean>,
    /** the meshes' level the page draws its z 17 tiles from (luxTerrainLevel, swissTerrainLevel) */
    private fineG = FINE_Z,
  ) {}
  /** the ground at a place as the relief's finest level draws it [m above the sea]; NaN: none (FineGround.at) */
  fineGround(lat: number, lon: number, budget = FINE_TILES): Promise<number> {
    return this.fine.at(lat, lon, budget);
  }
  /** a z 17 tile drawn from its meshes, as MeshTerrain.heights draws it (no Mapterhorn behind: the scene's own ground then) */
  private async fineTile(x: number, y: number): Promise<Float32Array | null> {
    if (this.ready && !(await this.ready())) return null;
    const n = 2 ** FINE_Z;
    const lat = (t: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) / D;
    const west = (x / n) * 360 - 180,
      east = ((x + 1) / n) * 360 - 180;
    const g = this.fineG;
    const ms: QuantizedMesh[] = [];
    for (const [gx, gy] of geodeticTilesOver(g, west, lat(y + 1), east, lat(y))) {
      const url = this.tileUrl(g, gx, gy);
      if (!url) continue;
      for (let attempt = 0; attempt < 2; attempt++)
        try {
          this.requests++;
          ms.push(decodeQuantizedMesh(await this.fetchBytes(url), geodeticTileBox(g, gx, gy)));
          break;
        } catch (e) {
          if (attempt === 1 && this.errors.length < 4) this.errors.push(String(e).slice(0, 220));
        }
    }
    if (!ms.length) return null;
    return drawMeshesSliced(ms, TILE, (lon, la) => [
      ((lon - west) / (east - west)) * TILE,
      (((1 - Math.asinh(Math.tan(la * D)) / Math.PI) / 2) * n - y) * TILE,
    ]);
  }
  /** the meshes within `reach` metres of a place [°] */
  async prepare(lat: number, lon: number, reach: number) {
    if (this.ready && !(await this.ready())) return;
    const tiles = meshGroundTiles(this.groundG, lat, lon, reach);
    let next = 0;
    const run = async () => {
      while (next < tiles.length) {
        const [x, y] = tiles[next++]!;
        const url = this.tileUrl(this.groundG, x, y);
        if (!url) continue;
        const box = geodeticTileBox(this.groundG, x, y);
        let grid: Float32Array | null = null;
        for (let attempt = 0; attempt < 3 && !grid; attempt++)
          try {
            this.requests++;
            const m = decodeQuantizedMesh(await this.fetchBytes(url), box);
            grid = await drawMeshesSliced([m], GROUND_CELLS, (lo, la) => [
              ((lo - box[0]) / (box[2] - box[0])) * GROUND_CELLS,
              ((box[3] - la) / (box[3] - box[1])) * GROUND_CELLS,
            ]);
          } catch (e) {
            if (attempt === 2 && this.errors.length < 4) this.errors.push(String(e).slice(0, 220));
            else await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
          }
        this.grids.set(`${x}/${y}`, grid && { box, v: grid });
      }
    };
    await Promise.all(Array.from({ length: 4 }, run));
  }
  /** the ground at a place [m above the sea] (bilinear; NaN where none) */
  ground(lat: number, lon: number): number {
    const s = 180 / 2 ** this.groundG;
    const g = this.grids.get(`${Math.floor((lon + 180) / s)}/${Math.floor((lat + 90) / s)}`);
    if (!g) return Number.NaN;
    const n = GROUND_CELLS,
      u = ((lon - g.box[0]) / (g.box[2] - g.box[0])) * n - 0.5,
      v = ((g.box[3] - lat) / (g.box[3] - g.box[1])) * n - 0.5;
    const i = Math.max(0, Math.min(n - 2, Math.floor(u))),
      j = Math.max(0, Math.min(n - 2, Math.floor(v)));
    const fx = Math.max(0, Math.min(1, u - i)),
      fy = Math.max(0, Math.min(1, v - j));
    const at = (a: number, c: number) => g.v[(j + c) * n + i + a]!;
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
  }
}
export class SwissGround extends MeshGround {
  constructor(fetchBytes: (url: string) => Promise<ArrayBuffer>) {
    super(fetchBytes, SWISS_GROUND_G, swissTerrainUrl, undefined, swissTerrainLevel(FINE_Z));
  }
}
export class LuxGround extends MeshGround {
  constructor(fetchBytes: (url: string) => Promise<ArrayBuffer>) {
    super(
      fetchBytes,
      LUX_GROUND_G,
      (g, x, y) => (inTileRanges(luxLayerAvailable, g, x, y) ? luxTerrainUrl(g, x, y) : null),
      loadLuxLayerJson,
      luxTerrainLevel(FINE_Z),
    );
  }
}

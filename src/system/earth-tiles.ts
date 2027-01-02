// The Earth's real ground near the camera: elevation tiles streamed in around it — Mapzen's "Terrarium"
// tiles on AWS's open data (SRTM's 30 m and finer national surveys on land, GMTED, ETOPO1; Web Mercator,
// 256² PNGs, height = R·256 + G + B/256 − 32 768 m) — in nested levels, z 6 to 14 (2.4 km down to 9.6 m a
// texel at the equator: the USGS's 3DEP at 10 m in the United States — Monument Valley's walls —, SRTM's 30 m
// upsampled elsewhere), each a window of 4 × 4 tiles kept round the camera.
//
// Every level brings its imagery too: up to z 8 (611 m) from NASA's GIBS (Global Imagery Browse Services;
// public domain, CORS open) — the Blue Marble Next Generation by day, VIIRS's city lights by night —, finer
// (z 9 … 14, down to 10 m) from EOX's Sentinel-2 cloudless 2021 (10 m, CC BY-NC-SA 4.0, CORS open), its
// colours brought into the Blue Marble's (eoxColour: a power law per channel fitted on nine places), its
// nights the z 8 lights' parent tile, enlarged — the same Web Mercator tiles throughout.
//
// A level's window lives in an rg32uint array — its heights' float bits, its imagery (rgba8: the day's colour in sRGB,
// the night's lights; 0: none) —, a layer of its own, or a 1024² quadrant of one for a 4-tile window in a 2048² texture
// (tileLayout — T10), its tiles at their coordinates modulo its span (a toroidal clipmap): the window follows the camera tile by tile, the tiles it leaves overwritten by
// the ones it enters. A level is drawn only where all its tiles are in (its "valid" rectangle): while it
// moves, the part it keeps; once the new tiles are loaded, all of it. Beyond the windows, and while they
// load, the tracer falls back on the global maps (earth-maps.ts: ETOPO 2022, 4.9 km; the day 2.4 km). The
// same heights on the CPU (heightAt): the ground the ship stands on.
//
// Over France, finer still, imagery alone (docs/ANALYSE-IGN-LIDAR.md I1): the IGN's orthophotos (BD ORTHO through the
// Géoplateforme's WMTS — Licence Ouverte 2.0, CORS open, no usage limit), z 15 … 18 (0.8 m down to 0.2 m a texel at
// 48°), each a window of 4 × 4 tiles round the camera, in quadrants of the same texture's extra layers (their imagery
// channel; the tracer's table places them — gpu-tables.ts TABLE_ORTHO, trace.wgsl earthImagery). The relief is
// untouched; a tile the IGN has not (out at sea, abroad: 404) leaves the coarser levels' imagery there. The relief's own
// levels take the IGN's too over France, z 9 … 14 (EOX's 10 m replaced by the survey's 20 cm resampled — sharp out to
// their windows' 6–20 km), EOX's where it has none.

import type { Vec3 } from "../physics";
import { tideReach, tides } from "../sea/tide";
import { cartToGeodetic, geodeticDirAt, squashedScale, WGS84_A, WGS84_F } from "./ellipsoid";
import { IGN_GATE_SW } from "./scenery-data";
import {
  DEPTH_Z,
  depthAt,
  depthGrid,
  depthTiles,
  depthUrls,
  fromLowWater,
  LastUsed,
  SHORE_TOP_M,
  SHORE_Z0,
  toMeanSea,
} from "./shore-relief";
import {
  insideOutline,
  isLuxWinter,
  isLuxWinterDate,
  LUX_FIT,
  LUX_WINTER_FIT,
  luxOrthoUrl,
  luxTerrain,
  type NationalSource,
  type OrthoFit,
  SWISSTOPO,
  setLuxWinter,
  sourceAt,
  sourcesBox,
  tileSource,
} from "./national";
import { inLuxembourg, LUX_BOX } from "./national-borders";
import { luxSurfaceTile } from "./cog";
import { USA_LUT } from "./usa-colour";
import { MAPTERHORN_Z1, mapterhornUrl, USA_OUTLINE, usgsEmpty, usgsHoles, usgsImageryUrl } from "./usa-ground";
import { IGN_MNH } from "./ign-canopy";
import { ArrivalLog } from "./tile-arrivals";
import { blockCompress, blockPipeline, canBlockCompress } from "./bc-encode";
import {
  FrameBudget,
  MipBatch,
  PagePublisher,
  PUB_BUDGET_MS,
  PUB_CATCHUP_AFTER_MS,
  PUB_CATCHUP_MS,
  type PageJob,
  TILE_FRAME_IDLE_MS,
} from "./earth-pages";
import { L_MAX, L_MIN, ROAD_MVT_Z1, ROAD_Z0 } from "./night-roads";
import { type BuildingMask, buildingMasks, overgroundCut, tileBox } from "./building-masks";
import type { DelightStats } from "./ortho-delight";
import { STREET_CELL_Z } from "./street-level";
import { StreetLevelBook, SURVEYS_KEPT } from "./street-level-book";
import { AIM_SPAN, type PhotoAim, type PhotoPlace, photoPlace, samePlace, tilesSeen } from "./photo-aim";
import { type DecodeReply, type DecodeRequest, decodeTile, ORTHO_FIT, pixels as decodePixels } from "./tile-decode";
import type { FineSource } from "./terrain-zoom-fine";
import { edgesOf, SEAM, sameEdges, seamed, seamSides, sideBit } from "./tile-seams";
import { loadTrace } from "../load/trace";
import { LOAD_STATE, type LoadLevel } from "../scanner/load-map";
export { EOX_FIT, eoxColour, ORTHO_FIT, orthoColour } from "./tile-decode";

export const TILE = 256;
/** tiles along a level's window (the normal detail's reach; a farther one, EarthTiles.setReach: 8 on the fine levels) */
export const SPAN = 4;
/** the finest levels a farther reach widens (z 11–14: 8 tiles of z 11 span what 4 of z 10 do — the coarser levels' 4
 *  tiles already reach past them) */
export const FINE_Z = 11;
export const CLIP = TILE * SPAN;
/** By the detail's reach (settings.detailReach): the windows' tiles a side, the tiles kept in memory past them (a
 *  tile 512 KiB: its heights and its imagery), the rings round every level's window loaded ahead into them — the halo,
 *  never idle while it has room: nearest first in each level's own tiles, led along the motion (EarthTiles.cost) — so the
 *  coarse levels' far relief comes as early as the fine levels' near detail (2 Nov 2026, T8: "the very far reach is not
 *  far enough") */
export const TILE_REACH = {
  normal: { span: 4, cache: 0, ring: 0 },
  far: { span: 8, cache: 320, ring: 3 },
  veryFar: { span: 8, cache: 640, ring: 6 },
} as const;
/** how much the halo leads along the motion: a tile ahead counted (1 − HALO_LEAD) as far, one behind (1 + HALO_LEAD) */
export const HALO_LEAD = 0.6;
export const Z0 = 6;
/** the finest level (z 15 … 17 over France alone: the IGN's relief — I2; the global data's last is z 14) */
export const Z1 = 17;
/** the finest level of the global data (Terrarium; GIBS and EOX's imagery) */
export const ZG1 = 14;
export const LEVELS = Z1 - Z0 + 1;
/** the floats the tracer's params take: 1 + 2 per level vec4s */
export const TILE_PARAM_VEC4S = 1 + 2 * LEVELS;
/** The data's own resolution [m] (SRTM's 1″): no finer, whatever the level's texel. */
export const TILE_RES_MIN = 25;
/** a survey's own resolution [m] (the IGN's RGE ALTI, 1 m; its LiDAR HD 0.5 m — the texels are coarser anyway) */
export const TILE_RES_FINE = 1;
/** the finest level with imagery (EOX's Sentinel-2 cloudless, 10 m: every level) */
export const IMG_Z1 = ZG1;
/** the finest level from GIBS (the Blue Marble's 500 m, VIIRS's lights): EOX's beyond */
export const GIBS_Z1 = 8;

const R = WGS84_A;
const TAU = 2 * Math.PI;
const MAX_INFLIGHT = 8;
/** J2 (the peaks): the halo's look an image at most [ms] — its levels looked over a slice at a time (EarthTiles.haloScan) */
const HALO_SLICE_MS = 0.5;
const TIMEOUT_MS = 15000;
/** a tile's coast waited for at most so long before it is drawn as it came [ms] */
const SHORE_WAIT_MS = 3000;
/** the national sources' heights fetched at once (their own queue — EarthTiles.refine —: never the global data's slots) */
const MAX_NATIONAL = 14;
/** a national tile's time limit, its turn come [ms]: its two or three grids through the rate's gate */
const NATIONAL_TIMEOUT_MS = 30000;

export const tileUrl = (z: number, x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
export const dayUrl = (z: number, x: number, y: number) =>
  `${GIBS}/BlueMarble_NextGeneration/default/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg`;
export const nightUrl = (z: number, x: number, y: number) =>
  `${GIBS}/VIIRS_Night_Lights/default/2016-01-01/GoogleMapsCompatible_Level8/${z}/${y}/${x}.png`;
// (licence: s2cloudless 2021 is CC BY-NC-SA 4.0 — non-commercial use only, derivatives under the same licence;
// credited in the panel, the Atlas and the setting's help. The plan allows NC sources; a commercial release needs
// another layer — EOX's 2016 mosaic is CC BY 4.0, not checked here, and EOX_FIT would have to be fitted again:
// docs/systemes/03-univers-ephemerides.md)
export const eoxUrl = (z: number, x: number, y: number) =>
  `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`;

/** the orthophotos' levels (IGN, France): imagery alone, finer than the relief's tiles */
export const ORTHO_Z0 = 15;
export const ORTHO_Z1 = 18;
export const ORTHO_LEVELS = ORTHO_Z1 - ORTHO_Z0 + 1;
/** their windows' tiles a side (4: 3.4 km at z 15 down to 425 m at z 18, at 48°) and its texels */
export const ORTHO_SPAN = 4;
export const ORTHO_CLIP = TILE * ORTHO_SPAN;
/** T8e (plan T8, contract C0-4): the coarsest orthophotos' levels whose window is 8 tiles a side at a far reach (the 2048²
 *  imagery texture made — setReach) — 2: z 15 and z 16, 6.5 km and 3.3 km at 48° —, in that texture's last layers. **0: off.**
 *  Measured with them (3 Nov 2026, ortho-filter, warm cache, the exposure settled): no visible change at Paris 450 m ahead nor
 *  2 000 m plunging — beyond 1.6 km a pixel's footprint is coarser than z 15's texel there, the IGN's z ≤ 14 imagery drawing it
 *  —, for 45 MB of GPU memory and 128 more requests a window: off until a view shows their worth (Sam's call) */
export const ORTHO_BIG_LEVELS = 0;
export const ORTHO_SPAN_BIG = 8;
/** the tracer's table for them (gpu-tables.ts TABLE_ORTHO): three vec4s a level, then the IGN's box [rad] and on */
export const ORTHO_PARAM_VEC4S = 3 * ORTHO_LEVELS + 2;
/** their loads at once (the Géoplateforme answers in 0.35–0.8 s), beside the relief's */
const ORTHO_INFLIGHT = 8;
/** an orthophoto refused or timed out asked again this many times while in the window (2, 4, 8 s apart) */
const ORTHO_RETRIES = 3;
/** a relief tile's imagery refused or timed out asked again this many times while the tile is drawn (2, 4, 8 s apart) */
const IMAGERY_RETRIES = 3;
/** the abort's reason of a tile's imagery timed out (a failure, asked again — not the tile given up) */
const IMAGERY_TIMEOUT = "imagery timeout";
/** CM1: a relief tile that will not load asked again after RETRY_BASE_MS, doubling, RETRY_MAX_MS at most — while its window
 *  wants it, for as long as it fails (it had been given the global map's heights after two failures, for good — ST-03) */
export const RETRY_BASE_MS = 2000;
export const RETRY_MAX_MS = 30000;
export const retryDelay = (n: number) => Math.min(RETRY_BASE_MS * 2 ** Math.max(n - 1, 0), RETRY_MAX_MS);
/** a relief tile shown as failed (the pill's « Relief N failed », `failing`) once its load has failed this many times in a row —
 *  ~6 s of retries (2 then 4 s apart): a refusal, a time-out or a shared file's failure retried and in since never shown */
export const FAIL_SHOWN = 3;
/** CM1: the day's imagery in, the night's lights waited for that much longer at most — then the day drawn alone (its lights
 *  0), the lights asked again with the tile's imagery (ST-05: a stalled or refused GIBS night had held every tile's photograph) */
const NIGHT_GRACE_MS = 3000;
/** the imagery drawn without its night's lights (asked again: imageryLater) */
const nightless = new WeakSet<Uint32Array>();
/** (PLAN-J8 J8-E) a street level's imagery's inland water (water-mask.ts — 256² sRGB bytes): put into its layer's g with it */
const waterOf = new WeakMap<Uint32Array, Uint8Array>();
/** (L7b's prototype — ortho-delight.ts, settings.orthoDelight) the levels de-lit (z 17: 0.8 m, z 18: 0.4 m a pixel at 48°: a
 *  shadow's edge resolved), the canopy's margin round a tile [px] (a 40 m tree's shadow at 45° from z 18's 96 px — 38 m —
 *  away), its requests a second (the Géoplateforme's WMS-R: the relief's 20 and the survey's 12 beside), its tiles at once */
export const DELIGHT_Z = 17;
const DELIGHT_MARGIN = 96;
const DELIGHT_RATE = 6;
const DELIGHT_INFLIGHT = 2;
/** where the IGN has them [°]: metropolitan France and Corsica (outside, a tile answers 404) */
export const ORTHO_BOX = { west: -5.6, east: 9.8, south: 41.2, north: 51.2 } as const;
export const orthoUrl = (z: number, x: number, y: number) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`;
/** the IGN's relief over France (I2): from this level on the heights are its own — RGE ALTI (1 m, the whole country),
 *  the LiDAR HD's terrain model from IGN_LIDAR_Z (0.5 m, where flown), through the Géoplateforme's WMS-R in Web
 *  Mercator: one request a tile, its 256² float32 heights above the sea (the IGN's normal heights) */
export const IGN_HZ0 = 11;
export const IGN_LIDAR_Z = 16;
export const ignHeightUrl = (layer: string, z: number, x: number, y: number, size = 256) => {
  const C = Math.PI * R,
    s = (2 * C) / 2 ** z;
  const box = [x * s - C, C - (y + 1) * s, (x + 1) * s - C, C - y * s].join(",");
  return `https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${box}&WIDTH=${size}&HEIGHT=${size}&FORMAT=image/x-bil;bits=32`;
};
/** a WMS-R grid over a box of level `z`'s tiles (fractional tile coordinates, row 0 the north), w × h float32 */
export const ignBoxUrl = (layer: string, z: number, x0: number, y0: number, x1: number, y1: number, w: number, h: number) => {
  const C = Math.PI * R,
    s = (2 * C) / 2 ** z;
  const box = [x0 * s - C, C - y1 * s, x1 * s - C, C - y0 * s].join(",");
  return `https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${box}&WIDTH=${w}&HEIGHT=${h}&FORMAT=image/x-bil;bits=32`;
};
export const IGN_RGEALTI = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES";
/**
 * Requests spaced to a rate: the Géoplateforme's WMS-R takes 40 a second from an address and refuses the rest at once —
 * a 400, "LayerNotDefined" (measured: none at 8 a second, 82 % at 75) —, so each of its users here holds a share of it:
 * the relief's tiles 20 a second (ignGate), the scenery worker's survey 12 (ign-canopy.ts).
 */
export class RateGate {
  private next = 0;
  constructor(private perSecond: number) {}
  /** its rate changed (a second's requests) */
  rate(perSecond: number) {
    this.perSecond = perSecond;
  }
  /** resolves when the next request may go */
  take(): Promise<void> {
    const now = performance.now(),
      at = Math.max(now, this.next);
    this.next = at + 1000 / this.perSecond;
    return at > now ? new Promise((done) => setTimeout(done, at - now)) : Promise.resolve();
  }
}
const ignGate = new RateGate(20);
/** a turn of the page's gate on the IGN's grids — the relief's own (arrival-prefetch.ts: the landing zone's grids asked ahead share it) */
export const ignTurn = () => ignGate.take();
/** the page's own gate on the IGN's grids opened once the Service Worker controls it (IGN_GATE_SW, scenery-data.ts) */
let swGateOpen = false;
export function swControls(): boolean {
  return typeof navigator !== "undefined" && !!navigator.serviceWorker?.controller;
}
function swGateCheck() {
  if (swGateOpen || !swControls()) return;
  swGateOpen = true;
  ignGate.rate(IGN_GATE_SW);
}
export const IGN_LIDAR = "IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G";
/** A height's source, in its float's last bit (the tracer's tiles the same: trace.wgsl tileFine): 1 a survey's (the IGN's —
 *  its resolution its texel's), 0 the global data's (Terrarium: SRTM's 25–30 m under its texel — whose k/256 values never
 *  set that bit). The mark moves a height by one ulp: a tenth of a millimetre at 1 000 m. The bit before it: the map has the place dry
 *  (shore-relief.ts markDry, set last; trace.wgsl tileDry) — 0 here: not known. */
const BITS = new Float32Array(1),
  BITS_U = new Uint32Array(BITS.buffer);
export function markFine(h: Float32Array, fine: boolean) {
  const u = new Uint32Array(h.buffer, h.byteOffset, h.length);
  for (let i = 0; i < u.length; i++) u[i] = (u[i]! & ~3) | (fine ? 1 : 0);
}
export const isFine = (h: number) => ((BITS[0] = h), (BITS_U[0]! & 1) === 1);
/** a survey in, held for its neighbours' (EarthTiles.holdForGroup): `over` the heights it takes the place of */
interface HeldTile {
  x: number;
  y: number;
  key: string;
  h: Float32Array;
  col: Uint32Array | null;
  gen: number;
  over: Float32Array | null;
}
/** a tile with a survey's heights in it (two corners and its middle looked at) */
const surveyed = (h: Float32Array) => isFine(h[0]!) || isFine(h[TILE * TILE - 1]!) || isFine(h[(TILE / 2) * (TILE + 1)]!);
/** a tile's heights the survey's alone — the others' (the global data's, filling its holes) NaN: what an overground stands on */
export const surveyOnly = (h: Float32Array) => h.map((v) => (isFine(v) ? v : Number.NaN));

/** a place in the tiles' texture: its layer, its corner [px] */
export type TileSlot = { layer: number; x: number; y: number };
/**
 * Where each level's window lives in a texture of a side (T10, the plan's §3.6): a window as wide as the texture its own layer
 * (z 11 … 14 at the farther reaches), the 4-tile ones (1024², z 6 … 10 and z 15 … 17 whatever the reach — 8 of the 12 levels)
 * by quadrants of the layers after. At the very far reach 6 layers of 2048² where each level took one (13: 436 MB, the
 * 4-tile ones a quarter of theirs); at the normal one (1024²) one a level. The tracer reads them through tileAt
 * (trace.wgsl): the quadrant's corner in the bits of P.tileL[2l].zw above its window's mask, its layer in P.tileL[2l + 1].w's
 * high bits. (The orthophotos have their own filtered texture since T9a: EarthTiles.orthoTexture.)
 */
export function tileLayout(clip: number, sides: readonly number[]): { levels: TileSlot[]; layers: number } {
  const side = clip / ORTHO_CLIP,
    per = side * side;
  let layer = 0,
    q = 0;
  const levels: TileSlot[] = sides.map(() => ({ layer: 0, x: 0, y: 0 }));
  sides.forEach((C, l) => {
    if (C >= clip) levels[l] = { layer: layer++, x: 0, y: 0 };
  });
  const quad = (): TileSlot => {
    const k = q % per,
      at = { layer: layer + Math.floor(q / per), x: (k % side) * ORTHO_CLIP, y: Math.floor(k / side) * ORTHO_CLIP };
    q++;
    return at;
  };
  sides.forEach((C, l) => {
    if (C >= clip) return;
    if (C !== ORTHO_CLIP) throw new Error(`tileLayout: a ${C}² window in a ${clip}² texture`);
    levels[l] = quad();
  });
  return { levels, layers: layer + Math.ceil(q / per) };
}

/** T9a–T9b (contract C0-4): the imagery's own textures — rgba8 (an sRGB view: the hardware decodes, then filters in linear
 *  light), a window a layer (the addressing's repeat wraps the torus), per-tile mips down to 16² (a tile's mips never read its
 *  neighbour), alpha the coverage (0: no image there — the filtering premultiplied). The 1024² one: the orthophotos' four
 *  levels (layers 0–3), then the relief's levels z 6 … 14 whose window is 1024² (layer IMG_LAYER0 + their index); the 2048²
 *  one: z 11 … 14 when their window is 2048² (the farther reaches; layer z − FINE_Z). The night's lights stay in the relief's
 *  texture's imagery alpha (rg32uint; GIBS's, z ≤ 8), read as before */
export const ORTHO_MIPS = 5;
/** the imagery levels' first layer in the 1024² texture (after the orthophotos') */
export const IMG_LAYER0 = ORTHO_LEVELS;
/** the night's lights' first layer in the 1024² texture (T9c: GIBS's, z 6 … 8 — the finer levels' their parent's): alpha the
 *  lights, rgb the coverage (white where a tile came) */
export const IMG_LIGHT0 = IMG_LAYER0 + (IMG_Z1 - Z0 + 1);
/** (NU5) the level whose lights tell the town round the camera (~150 m a pixel at 49°: VIIRS's enlarged — its encoding the
 *  coarser levels' —, under ROAD_Z0) */
const CITY_LIGHT_Z = 10;
/** the street levels' lights' first layer in the 1024² texture (NU1 — night-roads.ts: z ROAD_Z0 … 14, VIIRS's light along
 *  their streets; a 2048² window's at half its resolution): alpha the lights in their own encoding (roadLightByte), rgb the
 *  coverage */
export const IMG_ROADS0 = IMG_LIGHT0 + (GIBS_Z1 - Z0 + 1);
/** the 1024² texture's layers: the orthophotos', every imagery level's (z 6 … 14), the lights' (z 6 … 8), the streets' (z 12 … 14) */
export const IMG_1K_LAYERS = IMG_ROADS0 + (IMG_Z1 - ROAD_Z0 + 1);
/** the 2048² texture's layers: z FINE_Z … 14, then the orthophotos' z 15 and z 16 at a far reach (T8e: from ORTHO_2K_LAYER0) */
export const ORTHO_2K_LAYER0 = IMG_Z1 - FINE_Z + 1;
export const IMG_2K_LAYERS = ORTHO_2K_LAYER0 + ORTHO_BIG_LEVELS;
/** the zoom's two windows (photo-aim.ts): two layers more of the 2048² texture while there is a zoom, and a minute after */
export const ZOOM_LAYERS = 2;
const ZOOM_KEPT_MS = 60_000;
/** the tracer's table for them (gpu-tables.ts TABLE_PHOTO_ZOOM): three vec4s a window, the finest first, as an orthophotos' level's */
export const ZOOM_PARAM_VEC4S = 3 * ZOOM_LAYERS;
const mipBytes = (side: number, layers: number) =>
  Array.from({ length: ORTHO_MIPS }, (_, m) => (side >> m) ** 2 * layers * 4).reduce((a, b) => a + b, 0);
/** their bytes, their mips in: the 1024² (89 MB) and the 2048² (89 MB; 134 MB with the orthophotos' z 15–16 — T8e, ORTHO_BIG_LEVELS 2 —; at the farther reaches only) */
export const ORTHO_BYTES = mipBytes(ORTHO_CLIP, IMG_1K_LAYERS);
export const IMG_2K_BYTES = mipBytes(2 * ORTHO_CLIP, IMG_2K_LAYERS);
/** sampled textures per stage with the imagery's two (the horizon maps' 29 and two); the 1024² texture's, the sampler's, the
 *  2048² texture's bindings */
export const ORTHO_TEXTURE_LIMIT = 31;
export const ORTHO_BINDINGS = [44, 45, 46] as const;
/**
 * The tracer's reader of the imagery's textures (T9a, T9b): `orthoAt(k, uv, lod)`, `orthoGrad(k, uv, gx, gy)` — an
 * orthophotos' level's window at uv (its texels over its side, wrapped) —, and `tileImgAt(l, p, lod)`, `tileImgGrad(l, p, gx,
 * gy)` — a relief level's imagery at p (its texels from its valid rectangle's corner; the gradients in those texels): at a mip
 * or by the pixel's gradients (anisotropic, 16 at most), the linear colour premultiplied by the coverage, the coverage in a.
 * Where the device takes the two more textures; the stub otherwise (no orthophotos; the relief levels' imagery by hand, one
 * bilinear tap, as before T9b).
 */
export function withOrthoImagery(trace: string, supported: boolean): string {
  const marker = /\/\/ BEGIN_ORTHO_IMAGERY[\s\S]*?\/\/ END_ORTHO_IMAGERY/;
  if (!marker.test(trace)) throw new Error("earth-tiles: missing orthophotos stub");
  if (!supported) return trace;
  return trace.replace(marker, () => orthoImageryWgsl(0, ORTHO_BINDINGS));
}
/**
 * The imagery's reader as a WGSL module (PLAN-J1 J1-3: the ground's material library — one source for the tracer and a raster
 * fragment): its textures and sampler declared at `group` / `bindings` (the tracer's: group 0, ORTHO_BINDINGS), then `orthoAt`,
 * `orthoGrad`, `tileImgUv`, `tileImgAt`, `tileLightsAt`, `tileImgGrad`. Reads the parameters' `P.tileL` (struct Params).
 */
export function orthoImageryWgsl(group: number, bindings: readonly [number, number, number]): string {
  return `
@group(${group}) @binding(${bindings[0]}) var orthoTex: texture_2d_array<f32>;
@group(${group}) @binding(${bindings[1]}) var orthoSamp: sampler;
@group(${group}) @binding(${bindings[2]}) var imgTex2k: texture_2d_array<f32>;
fn orthoAt(k: u32, side: f32, uv: vec2f, lod: f32) -> vec4f {
  // (an 8-tile window — T8e, z 15–16 at a far reach —: the 2048² texture's last layers)
  if (side > ${ORTHO_CLIP}.5) { return textureSampleLevel(imgTex2k, orthoSamp, uv, ${ORTHO_2K_LAYER0}u + k, min(lod, ${ORTHO_MIPS - 1}.0)); }
  return textureSampleLevel(orthoTex, orthoSamp, uv, k, min(lod, ${ORTHO_MIPS - 1}.0));
}
fn orthoGrad(k: u32, side: f32, uv: vec2f, gx: vec2f, gy: vec2f) -> vec4f {
  if (side > ${ORTHO_CLIP}.5) { return textureSampleGrad(imgTex2k, orthoSamp, uv, ${ORTHO_2K_LAYER0}u + k, gx, gy); }
  return textureSampleGrad(orthoTex, orthoSamp, uv, k, gx, gy);
}
// (a relief level's window: its side — P.tileL[2l + 1].w's low bits —, its corner within it — P.tileL[2l].zw under the mask)
fn tileImgUv(l: u32, p: vec2f) -> vec3f {
  let w = f32(u32(P.tileL[2u * l + 1u].w) & 0xffffu);
  let c = vec2f(vec2u(P.tileL[2u * l].zw) & vec2u(u32(w) - 1u));
  return vec3f((c + p) / w, w);
}
fn tileImgAt(l: u32, p: vec2f, lod: f32) -> vec4f {
  let u = tileImgUv(l, p);
  let m = min(lod, ${ORTHO_MIPS - 1}.0);
  if (u.z > ${ORTHO_CLIP}.5) { return textureSampleLevel(imgTex2k, orthoSamp, u.xy, l - ${FINE_Z - Z0}u, m); }
  return textureSampleLevel(orthoTex, orthoSamp, u.xy, ${IMG_LAYER0}u + l, m);
}
// (T9c: the night's lights at uv — the tiles' place from their anchor, earthImagery's (dlon, −dM) —: the finest of z 6 … 8 there,
// filtered from their layers)
fn tileLightsAt(uv: vec2f) -> f32 {
  // (NU1: the street levels' first — z 14 … ROAD_Z0, VIIRS's light along their streets —: their lamp back from its headroom,
  // returned on the coarser levels' scale — 0.07 + 0.93 lamp, a street's above 1)
  for (var k = 0u; k < ${IMG_Z1 - ROAD_Z0 + 1}u; k++) {
    let l = ${IMG_Z1 - Z0}u - k;
    let a = P.tileL[2u * l];
    let b = P.tileL[2u * l + 1u];
    if (b.w < 0.5) { continue; }
    let p = a.xy + uv * b.z;
    if (min(min(p.x, p.y), min(b.x - p.x, b.y - p.y)) <= 2.0) { continue; }
    let s = textureSampleLevel(orthoTex, orthoSamp, tileImgUv(l, p).xy, ${IMG_ROADS0}u + ${IMG_Z1}u - k - ${ROAD_Z0}u, 0.0);
    // (its light back from the log encoding — night-roads.ts roadLightByte —, as the coarser levels' 0.07 + 0.93 · 1.06 √L)
    if (s.r > 0.5) {
      if (s.a <= 0.0) { return 0.0; }
      let t = max(s.a / s.r - 0.07, 0.0) / 0.93;
      let L = ${L_MIN} * (exp2(t * ${Math.log2(1 + L_MAX / L_MIN).toFixed(6)}) - 1.0);
      return 0.07 + 0.93 * 1.06 * sqrt(L);
    }
  }
  for (var k = 0u; k < ${GIBS_Z1 - Z0 + 1}u; k++) {
    let l = ${GIBS_Z1 - Z0}u - k;
    let a = P.tileL[2u * l];
    let b = P.tileL[2u * l + 1u];
    if (b.w < 0.5) { continue; }
    let p = a.xy + uv * b.z;
    if (min(min(p.x, p.y), min(b.x - p.x, b.y - p.y)) <= 2.0) { continue; }
    let s = textureSampleLevel(orthoTex, orthoSamp, tileImgUv(l, p).xy, ${IMG_LIGHT0}u + l, 0.0);
    if (s.r > 0.5) { return s.a; }
  }
  // (none: the global map's — trace.wgsl tileNightLights)
  return -1.0;
}
// (PLAN-J8 J8-E) the inland water at uv — earthImagery's (dlon, −dM) —: the street levels' g (water-mask.ts: a lake's, a river's
// cover, the sea's none), the finest level that holds it, at the footprint's mip (fpM [m] over the level's texel — a river under it
// fades); −1: no street level there (none drawn, or past z 12)
fn tileWaterAt(uv: vec2f, fpM: f32, cosLat: f32) -> f32 {
  for (var k = 0u; k < ${IMG_Z1 - ROAD_Z0 + 1}u; k++) {
    let l = ${IMG_Z1 - Z0}u - k;
    let a = P.tileL[2u * l];
    let b = P.tileL[2u * l + 1u];
    if (b.w < 0.5) { continue; }
    let p = a.xy + uv * b.z;
    if (min(min(p.x, p.y), min(b.x - p.x, b.y - p.y)) <= 2.0) { continue; }
    let u = tileImgUv(l, p);
    let tx = 40075016.0 * cosLat / (256.0 * exp2(f32(${IMG_Z1}u - k))) * select(1.0, 2.0, u.z > ${ORTHO_CLIP}.5);
    // (a 2048² window's layer is written at half its resolution without mips — putImagery —: its base read alone)
    let lod = select(clamp(log2(max(fpM / tx, 1.0)), 0.0, ${ORTHO_MIPS - 1}.0), 0.0, u.z > ${ORTHO_CLIP}.5);
    let s = textureSampleLevel(orthoTex, orthoSamp, u.xy, ${IMG_ROADS0}u + ${IMG_Z1}u - k - ${ROAD_Z0}u, lod);
    if (s.r > 0.5) { return s.g / s.r; }
  }
  return -1.0;
}
// (any imagery level's, z 6 … 18, by the pixel's gradients — its window's uv, its side w; p: the stub's —: one read of each texture for them all; z 64
// on: a layer of the 2048² one, the zoom's — zoomParams)
fn imageryGrad(z: u32, w: f32, uv: vec2f, p: vec2f, gx: vec2f, gy: vec2f) -> vec4f {
  if (w > ${ORTHO_CLIP}.5) { return textureSampleGrad(imgTex2k, orthoSamp, uv, z - select(${FINE_Z}u, 64u, z >= 64u), gx, gy); }
  return textureSampleGrad(orthoTex, orthoSamp, uv, select(z + ${IMG_LAYER0}u - ${Z0}u, z - ${ORTHO_Z0}u, z >= ${ORTHO_Z0}u), gx, gy);
}
fn tileImgGrad(l: u32, p: vec2f, gx: vec2f, gy: vec2f) -> vec4f {
  let u = tileImgUv(l, p);
  if (u.z > ${ORTHO_CLIP}.5) { return textureSampleGrad(imgTex2k, orthoSamp, u.xy, l - ${FINE_Z - Z0}u, gx / u.z, gy / u.z); }
  return textureSampleGrad(orthoTex, orthoSamp, u.xy, ${IMG_LAYER0}u + l, gx / u.z, gy / u.z);
}
`;
}
/** the mips' pass: a tile's region of a mip drawn from the one above — the sRGB decoded, the coverage-premultiplied colour and
 *  the coverage averaged in linear light, encoded again. A render pass, not a compute one: a texture with storage usage
 *  takes no sRGB view (WebGPU), the view the tracer filters through */
export const ORTHO_MIP_WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> layer: vec4u;
@group(0) @binding(1) var src: texture_2d_array<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn srgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let d = vec2u(p.xy);
  var c = vec4f(0.0);
  for (var j = 0u; j < 4u; j++) {
    let t = textureLoad(src, vec2i(2u * d + vec2u(j & 1u, j >> 1u)), i32(layer.x), 0);
    c += vec4f(lin(t.rgb), t.a);
  }
  c *= 0.25;
  return vec4f(srgb(c.rgb), c.a);
}`;

/** Mercator's y [tiles, 0 at the north edge] of a latitude's sine, at a level of n tiles. */
const mercY = (sinLat: number, n: number) => (0.5 - Math.atanh(Math.min(Math.max(sinLat, -0.999999), 0.999999)) / TAU) * n;

/** tiles [x0, x1) × [y0, y1), x unwrapped (the date line: x0 < 0 or x1 > n) */
/** (T4) a change of what a level draws: its z (−1: every level), the box it touched — the old rectangle and the new — in
 *  longitude (unwrapped) and latitude [rad], its order */
export interface TileChange {
  z: number;
  lon0: number;
  lon1: number;
  lat0: number;
  lat1: number;
  seq: number;
}
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const same = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1);
const inside = (r: Rect | null, x: number, y: number) => !!r && x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
function intersect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a || !b) return null;
  const r = { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
  return r.x0 < r.x1 && r.y0 < r.y1 ? r : null;
}

interface Level {
  z: number;
  n: number;
  /** its window's tiles a side (SPAN, or the reach's on the fine levels) */
  span: number;
  want: Rect | null;
  valid: Rect | null;
  /** the tile in each slot (x mod span, y mod span) and its heights */
  key: (string | null)[];
  data: (Float32Array | null)[];
  /** its imagery, held on the finest levels only (the ring's: kept past the window when it leaves it) */
  col: (Uint32Array | null)[];
  /** the tile whose imagery its slot's texture holds ("" none): drawn again without any — its national heights over a first
   *  imagery that failed —, the imagery asked again since kept (imageryLater) */
  imgKey: string[];
  /** its tiles drawn from the sources before a switch, taken again — drawn until each is in from the new one */
  stale: boolean;
  /** J2-1, the page table: the tile each slot's page holds on the GPU (published: its texels and mips written — the level's
   *  rectangle grows over it only then), the heights it was written from (the CPU's ground: heightAt reads what the GPU draws),
   *  its generation (12 bits, bumped at each write of the slot) */
  pubKey: (string | null)[];
  pubData: (Float32Array | null)[];
  /** the same page's own heights: pubData, but for a tile joined to its neighbours (tile-seams.ts) */
  pubOwn: (Float32Array | null)[];
  /** its four sides as its neighbours were last joined to them (tile-seams.ts edgesOf): its heights may be corrected in place since */
  pubEdges: (Float32Array | null)[];
  pubGen: Uint16Array;
}

/** An orthophotos' level: its window (4 × 4 tiles), the tile in each slot (none: not in yet) — imagery alone. */
interface OrthoLevel {
  /** its place among them: 0 … 3 the camera's, ORTHO_LEVELS on the zoom's two (`seen`: the tiles of its window the image shows) */
  at: number;
  seen: Set<string> | null;
  z: number;
  n: number;
  /** its window's tiles a side: ORTHO_SPAN, or ORTHO_SPAN_BIG (z 15–16 at a far reach — T8e) */
  span: number;
  want: Rect | null;
  valid: Rect | null;
  key: (string | null)[];
  /** J2-1: the tile each slot holds on the GPU (published), its generation */
  pubKey: (string | null)[];
  pubGen: Uint16Array;
}

/**
 * The tiles' work on the page's thread (T8 — the plan's "no long task of the main thread due to the tiles"): each kind's
 * total and its longest piece [ms], the pieces counted — the decoding (a bitmap drawn and read back, Terrarium's heights),
 * the colours (EOX's and the orthophotos' fits, the lights), the writes (put: the texels packed and sent). EarthTiles.cpu.
 */
export const TILE_CPU = {
  decode: { ms: 0, max: 0, n: 0 },
  colour: { ms: 0, max: 0, n: 0 },
  put: { ms: 0, max: 0, n: 0 },
  worker: { ms: 0, max: 0, n: 0 },
};
/** (the decode worker's own time: off the page's thread — TILE_CPU.worker) */
function cpuOf(kind: keyof typeof TILE_CPU, t0: number) {
  const ms = performance.now() - t0,
    c = TILE_CPU[kind];
  c.ms += ms;
  c.n++;
  if (ms > c.max) c.max = ms;
}

/**
 * The decode worker (T8a, tile-decode-worker.js): the tiles' bitmaps read back, Terrarium's heights, the imagery's colours — off
 * the page's thread (they took 1.6 s of it in 25 s of a low flight over Paris, a tile's colours up to 9 ms). One for the page,
 * its replies by id; none (the tests, a worker refused or failed): the same work in the page.
 */
// (L7b's prototype: the orthophotos' de-lighting — ~0.1 s a tile — in a worker of its own, the decoding's not held behind it)
type DecoderKind = "decode" | "delight";
const decoders: Partial<Record<DecoderKind, Worker | null>> = {};
const decodeWaiting = new Map<number, { ok: (r: DecodeReply) => void; no: (e: Error) => void }>();
let decodeId = 1;
function decodeWorker(kind: DecoderKind = "decode"): Worker | null {
  const had = decoders[kind];
  if (had !== undefined) return had;
  decoders[kind] = null;
  if (typeof Worker === "undefined" || typeof location === "undefined") return null;
  try {
    const w = new Worker(new URL("tile-decode-worker.js", location.href), { type: "module" });
    w.onmessage = (e: MessageEvent<DecodeReply>) => decodeWaiting.get(e.data.id)?.ok(e.data);
    w.onerror = (e) => {
      // (failed: the waiting ones refused — their tiles asked again —, the work in the page from now)
      console.warn("Tile decode worker failed — decoding in the page:", e.message);
      decoders[kind] = null;
      for (const [, q] of decodeWaiting) q.no(new Error("decode worker failed"));
      decodeWaiting.clear();
    };
    decoders[kind] = w;
  } catch {
    decoders[kind] = null;
  }
  return decoders[kind] ?? null;
}
type DecodeAsk = DecodeRequest extends infer Q ? (Q extends { id: number } ? Omit<Q, "id"> : never) : never;
async function decodeOff(
  q: DecodeAsk,
  kind: DecoderKind = "decode",
): Promise<{
  heights?: Float32Array;
  words?: Uint32Array;
  water?: Uint8Array;
  delight?: DelightStats;
  moved?: number;
  dry?: Uint8Array;
  sea?: boolean;
  ms?: number;
}> {
  const w = decodeWorker(kind);
  if (!w) {
    const t0 = performance.now();
    const r = await decodeTile({ ...q, id: 0 } as DecodeRequest);
    cpuOf(q.op === "terrarium" ? "decode" : "colour", t0);
    return { ...r, ms: performance.now() - t0 };
  }
  const id = decodeId++;
  const r = await new Promise<DecodeReply>((ok, no) => {
    decodeWaiting.set(id, { ok, no });
    // fetchRoads already returned a private copy. Transfer it instead of
    // cloning it a second time. The shared cache and original relief stay live.
    const mvt = q.op === "flatten" || q.op === "shore" ? q.mvt : q.op === "imagery" ? q.roads?.mvt : null;
    w.postMessage({ ...q, id }, mvt ? [mvt] : []);
  });
  decodeWaiting.delete(id);
  const c = TILE_CPU.worker;
  c.ms += r.ms;
  c.n++;
  if (r.ms > c.max) c.max = r.ms;
  if (r.error) throw new Error(r.error);
  return r;
}

/** A tile's pixels (rgba, row by row), as they are in its file — or a square of it (x, y, side [px]) enlarged (tile-decode.ts;
 *  timed: the page's thread draws the bitmap and reads it back) */
export async function pixels(blob: Blob, crop?: [number, number, number]): Promise<Uint8ClampedArray> {
  const t0 = performance.now();
  const px = await decodePixels(blob, crop);
  cpuOf("decode", t0);
  return px;
}

/** (the network audit, 6 Nov 2026) Terrarium's files decoded, shared: the z 15 parent of 4 or 16 finer tiles, a coast's tile
 *  asked again for its holes — 60 % of its requests on a final at Toulon-Hyères were a URL asked before, each a round trip
 *  and a PNG decode again. The last TERRARIUM_KEPT (256 KiB each), a failure forgotten; each caller's own abort raced. */
const terrariumFiles = new Map<string, Promise<Float32Array>>();
const TERRARIUM_KEPT = 48;
export const terrariumShared = { hits: 0, misses: 0 };
function terrariumFile(url: string, signal: AbortSignal): Promise<Float32Array> {
  let p = terrariumFiles.get(url);
  if (p) {
    terrariumShared.hits++;
    // (its recency refreshed)
    terrariumFiles.delete(url);
    terrariumFiles.set(url, p);
  } else {
    terrariumShared.misses++;
    const ctl = AbortSignal.timeout(TIMEOUT_MS);
    p = fetch(url, { signal: ctl }).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const h = await res.blob().then(decode);
      markFine(h, false);
      return h;
    });
    p.catch(() => terrariumFiles.delete(url));
    terrariumFiles.set(url, p);
    if (terrariumFiles.size > TERRARIUM_KEPT) terrariumFiles.delete(terrariumFiles.keys().next().value!);
  }
  if (signal.aborted) return Promise.reject(new DOMException("aborted", "AbortError"));
  let stop = () => {};
  const aborted = new Promise<never>((_, no) => {
    stop = () => no(new DOMException("aborted", "AbortError"));
    signal.addEventListener("abort", stop, { once: true });
  });
  return Promise.race([p, aborted]).finally(() => signal.removeEventListener("abort", stop));
}

/** Terrarium's heights for a tile — beyond its z 15, its z 15 parent's square enlarged (bilinear) —, unmarked: a copy of the
 *  shared file (terrariumFile), the caller's own. */
async function terrarium(z: number, x: number, y: number, signal: AbortSignal): Promise<Float32Array> {
  const k = Math.max(z - 15, 0);
  const h = await terrariumFile(tileUrl(z - k, x >> k, y >> k), signal);
  if (!k) return h.slice();
  return enlarge(h, k, x, y);
}

/** A tile's square of its ancestor k levels up (its heights, 256²: the first 256² of `h`), enlarged to a tile (bilinear),
 *  unmarked (not a survey's) — Terrarium beyond its z 15, a stand-in from the parent's heights (CM1). k ≤ 7. */
export function enlarge(h: Float32Array, k: number, x: number, y: number): Float32Array {
  const side = TILE >> k,
    ox = (x - ((x >> k) << k)) * side,
    oy = (y - ((y >> k) << k)) * side;
  const out = new Float32Array(TILE * TILE);
  // (a column's source and weight, a row's: worked out once — functions of i, of j alone; the same values, the same sums, as each
  // pixel's own before — 14 Nov 2026, J0's CPU profile: this on the page's thread, 172 ms in 35 s of flight on kerr-mini)
  const cx = new Int32Array(TILE),
    wx = new Float64Array(TILE),
    cy = new Int32Array(TILE),
    wy = new Float64Array(TILE);
  for (let i = 0; i < TILE; i++) {
    const fx = Math.min(Math.max(ox + ((i + 0.5) * side) / TILE - 0.5, 0), TILE - 1);
    cx[i] = Math.min(Math.floor(fx), TILE - 2);
    wx[i] = fx - cx[i]!;
    const fy = Math.min(Math.max(oy + ((i + 0.5) * side) / TILE - 0.5, 0), TILE - 1);
    cy[i] = Math.min(Math.floor(fy), TILE - 2);
    wy[i] = fy - cy[i]!;
  }
  for (let j = 0; j < TILE; j++) {
    const r0 = cy[j]! * TILE,
      r1 = r0 + TILE,
      ty = wy[j]!,
      o = j * TILE;
    for (let i = 0; i < TILE; i++) {
      const x0 = cx[i]!,
        tx = wx[i]!;
      const a = h[r0 + x0]! + (h[r0 + x0 + 1]! - h[r0 + x0]!) * tx;
      const b = h[r1 + x0]! + (h[r1 + x0 + 1]! - h[r1 + x0]!) * tx;
      out[o + i] = a + (b - a) * ty;
    }
  }
  markFine(out, false);
  return out;
}

/** One of the IGN's height grids for a tile (null: refused, or none there at all); its no-data — out at sea, abroad,
 *  a gap in a survey — NaN. */
// (`silent`: told when the survey answered and has no height anywhere in the tile — not a refusal —; `wide`: the tile and the eight about it, on as
// many points)
async function ignGrid(
  layer: string,
  z: number,
  x: number,
  y: number,
  signal: AbortSignal,
  size = TILE,
  { silent, wide = false }: { silent?: () => void; wide?: boolean } = {},
): Promise<Float32Array | null> {
  const url = wide ? ignBoxUrl(layer, z, x - 1, y - 1, x + 2, y + 2, size, size) : ignHeightUrl(layer, z, x, y, size);
  // (within the relief's share of the rate, asked again on a refusal — over the rate, or a 502 now and then —, a second, two,
  // four after: a tile left to Terrarium for it would show a seam)
  await ignGate.take();
  let res = await fetch(url, { signal });
  // (a 400 that says the layer has no coverage there — `LayerNotDefined`, the LiDAR HD's gaps —: none, at once; not asked four times)
  const outOfLayer = async (r: Response) => r.status === 400 && (await r.clone().text()).includes("LayerNotDefined");
  if (await outOfLayer(res)) return null;
  const refused = (r: Response) => r.status === 400 || r.status === 429 || r.status >= 500;
  for (let attempt = 1; refused(res) && attempt < 4; attempt++) {
    await new Promise((done) => setTimeout(done, 1000 * 2 ** (attempt - 1)));
    await ignGate.take();
    res = await fetch(url, { signal });
  }
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  if (buf.byteLength !== size * size * 4) return null;
  const v = new Float32Array(buf);
  let any = false;
  for (let i = 0; i < v.length; i++) {
    const h = v[i]!;
    // (its no-data, and the values it resamples into it along a coast — hundreds of metres under the sea —: France's land
    // is nowhere 10 m under it)
    if (!Number.isFinite(h) || h < -100 || h > 9000) v[i] = Number.NaN;
    else any = true;
  }
  if (!any) silent?.();
  return any ? v : null;
}

/** the far levels' overground over France (I6): up to this level, the ground the IGN's surface — its buildings and its
 *  trees' tops —, beyond the scenery's reach (its z 14 window and finer keep the bare ground, under its own buildings and trees) */
export const HLOD_Z1 = 13;
/** the surface models: the LiDAR HD's (0.5 m — a tower's lattice in it), RGE ALTI's (photogrammetry) in its holes */
export const IGN_MNS_LIDAR = "IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G";
export const IGN_MNS_RGE = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES.MNS";
/** an overground under this [m]: the two surveys' own noise, a crop, a wall — the ground left bare */
export const HLOD_MIN = 2;
/** the surface's side asked for a tile: twice the texel's below z 13, its top kept — the WMS-R averages its samples (Tour
 *  Montparnasse, 264 m: 156 m at z 11's 50 m, 262 m from 4 × 4 samples' top) */
export const hlodSize = (z: number) => (z < HLOD_Z1 ? 2 * TILE : TILE);
/**
 * The overground over a tile's ground (TILE², 0 where none): the surface's samples (n² over the tile, n = k TILE) less the
 * ground there (`ground`'s TILE² bilinear at each sample — never the surface's own top over a slope) or less the sea's level where
 * the ground is under it (the water's surface, not its bed), the top of each k × k block, kept where it passes HLOD_MIN. A ground
 * or a surface NaN there: none.
 */
export function overground(ground: Float32Array, surface: Float32Array, n: number): Float32Array {
  const k = n / TILE,
    top = new Float32Array(TILE * TILE).fill(Number.NEGATIVE_INFINITY);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const s = surface[j * n + i]!;
      if (Number.isNaN(s)) continue;
      // (the ground at the sample's centre: ground texels' centres at (t + 0.5) / TILE)
      const fx = Math.min(Math.max((i + 0.5) / k - 0.5, 0), TILE - 1),
        fy = Math.min(Math.max((j + 0.5) / k - 0.5, 0), TILE - 1);
      const x0 = Math.min(Math.floor(fx), TILE - 2),
        y0 = Math.min(Math.floor(fy), TILE - 2),
        tx = fx - x0,
        ty = fy - y0;
      const g00 = ground[y0 * TILE + x0]!,
        g10 = ground[y0 * TILE + x0 + 1]!,
        g01 = ground[(y0 + 1) * TILE + x0]!,
        g11 = ground[(y0 + 1) * TILE + x0 + 1]!;
      const g = (g00 * (1 - tx) + g10 * tx) * (1 - ty) + (g01 * (1 - tx) + g11 * tx) * ty;
      if (Number.isNaN(g)) continue;
      // (over the sea, from its surface: the surface model reads the water at ~0 m where the ground is the bed — the
      // bathymetry the tile was filled with along a coast —, its depth made a mound out of the sea, up to 58 m off Bonifacio
      // — T7, Sam, 4 Nov 2026)
      // (and none over the sea itself — the ground at its level or under it —: the LiDAR HD's surface interpolated over the
      // water stands ramps of tens to hundreds of metres there — the Calanques, the coast-flight e2e, 5 Nov 2026)
      if (g <= 0.05) continue;
      const base = Math.max(g, 0);
      const o = Math.floor(j / k) * TILE + Math.floor(i / k);
      if (s - base > top[o]!) top[o] = s - base;
    }
  const over = new Float32Array(TILE * TILE);
  for (let i = 0; i < over.length; i++) if (top[i]! > HLOD_MIN && !Number.isNaN(ground[i]!)) over[i] = top[i]!;
  return over;
}
/** the overground added on the ground, in place (the tests' and the tools' view of the drawn surface) */
export function addOverground(ground: Float32Array, surface: Float32Array, n: number) {
  const over = overground(ground, surface, n);
  for (let i = 0; i < over.length; i++) ground[i] = ground[i]! + over[i]!;
}
/** how far the LiDAR HD's terrain may part from RGE ALTI's before RGE ALTI is taken [m] (both 1 m or finer over the land:
 *  apart by more only where the LiDAR's was interpolated — water, its coverage's edge — or at a cliff's very edge) */
export const LIDAR_TRUST_M = 15;
/** at the sea's level — RGE ALTI's, or the coarser levels', at or under SEA_LEVEL_M —, how far the LiDAR may stand over it [m]: an
 *  interpolation across water there (the étang des Pesquiers, the Almanarre's beach: ramps of up to 14.7 m, under LIDAR_TRUST_M and
 *  under the 40 m of lidarSuspect, drawn as walls of stretched imagery — PROBLEMES-A-REGLER, 11 Nov 2026); a real dune or quay
 *  stands in RGE ALTI too */
export const LIDAR_SEA_TRUST_M = 3;
export const SEA_LEVEL_M = 0.5;
/** whether the LiDAR's v is to give way to RGE ALTI's w (NaN: none) */
export function lidarYields(v: number, w: number): boolean {
  if (Number.isNaN(v)) return true;
  if (Number.isNaN(w)) return false;
  return Math.abs(v - w) > LIDAR_TRUST_M || (w <= SEA_LEVEL_M && v - w > LIDAR_SEA_TRUST_M);
}
/** the heights of a LiDAR tile beside its no-data are read through it: so many texels from it are its edge */
const LIDAR_EDGE = 2;
/**
 * The LiDAR's tile `h` (TILE², changed in place) rid of the hills it makes up over the sea. Its terrain is a net of triangles, and at the edge of what
 * was flown the last ones go up to points that are not there: in the gulf of Porto, one of 50 m (1 Jan 2027), where RGE ALTI — `r`, null: answered,
 * nothing in the tile — has no height to say no (lidarYields). What tells one from a rock: it stands against the edge of the LiDAR, and nowhere on
 * ground RGE ALTI has; round an islet the sea was flown too (Planier, Cordouan, Tévennec, If, the Lavezzi — all kept). A hill that reaches the
 * tile's own side is not wholly in sight: kept and told (`open`), or judged by `madeUp`, what this took of the tile and the eight about it (1, on TILE²
 * points). Returns the texels taken.
 */
export function clearLidarEdge(h: Float32Array, r: Float32Array | null, madeUp?: Uint8Array): { gone: number; open: boolean } {
  const alone = (c: number) => !r || Number.isNaN(r[c]!),
    edge = (c: number) => {
      const x = c % TILE,
        y = (c - x) / TILE;
      for (let j = Math.max(y - LIDAR_EDGE, 0); j <= Math.min(y + LIDAR_EDGE, TILE - 1); j++)
        for (let i = Math.max(x - LIDAR_EDGE, 0); i <= Math.min(x + LIDAR_EDGE, TILE - 1); i++)
          if (Number.isNaN(h[j * TILE + i]!)) return true;
      return false;
    };
  const next = (c: number, to: (e: number) => void) => {
    const x = c % TILE;
    if (x > 0) to(c - 1);
    if (x < TILE - 1) to(c + 1);
    if (c >= TILE) to(c - TILE);
    if (c < TILE * (TILE - 1)) to(c + TILE);
  };
  const side = (c: number) => c < TILE || c >= TILE * (TILE - 1) || c % TILE === 0 || c % TILE === TILE - 1,
    /** the same place on the nine tiles' points */
    nine = (c: number) => Math.floor((TILE + Math.floor(c / TILE) + 0.5) / 3) * TILE + Math.floor((TILE + (c % TILE) + 0.5) / 3);
  const seen = new Uint8Array(TILE * TILE),
    gone: number[] = [];
  let open = false;
  for (let s = 0; s < TILE * TILE; s++) {
    if (seen[s] || !(h[s]! > LIDAR_SEA_TRUST_M)) continue;
    const hill = [s];
    seen[s] = 1;
    let held = false,
      cut = false,
      out = false;
    for (let k = 0; k < hill.length; k++) {
      const c = hill[k]!;
      if (!alone(c)) held = true;
      else if (!cut) cut = edge(c) || !!madeUp?.[nine(c)];
      out ||= side(c);
      next(c, (e) => {
        if (seen[e] || !(h[e]! > LIDAR_SEA_TRUST_M)) return;
        seen[e] = 1;
        hill.push(e);
      });
    }
    if (!held && !cut && out) open = true;
    if (held || !cut) continue;
    // (and its foot, as far as it goes on down)
    for (let k = 0; k < hill.length; k++)
      next(hill[k]!, (e) => {
        if (seen[e] || !alone(e) || !(h[e]! > SEA_LEVEL_M && h[e]! <= h[hill[k]!]!)) return;
        seen[e] = 1;
        hill.push(e);
      });
    for (const c of hill) gone.push(c);
  }
  for (const c of gone) h[c] = Number.NaN;
  return { gone: gone.length, open };
}
/** A LiDAR tile (TILE²) that stands more than 40 m off the coarser levels at one of the 16 × 16 cells' centres (`coarse`, NaN
 *  unknown; the sea at 0): its interpolated stretches likely — RGE ALTI asked to check it (ignGround). */
export function lidarSuspect(h: Float32Array, coarse: Float32Array): boolean {
  const n = Math.round(Math.sqrt(coarse.length)),
    k = TILE / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = coarse[j * n + i]!,
        v = h[(j * k + k / 2) * TILE + i * k + k / 2]!;
      if (Number.isNaN(c) || Number.isNaN(v)) continue;
      if (Math.abs(v - Math.max(c, 0)) > 40) return true;
      // (over the coarser levels' sea: a few metres already — an interpolation across the water)
      if (c <= SEA_LEVEL_M && v - Math.max(c, 0) > LIDAR_SEA_TRUST_M) return true;
    }
  return false;
}

/**
 * What a LiDAR tile is judged by (lidarSuspect): the levels drawn there (`coarse`, 16 × 16 cells, changed in place), and the tile's own heights of the
 * global data (`own`, TILE²; null: none). Those, once brought to their coast (`coasted`: shore-relief.ts, the map's own line), know the sea whatever is
 * drawn: at a first arrival the levels in were the coarsest yet, a hill of 16 to 25 m on the Almanarre's water — the ramp over it, 11 to 15 m, passed
 * for land one time in two, and stayed: a dark spike in the sea (31 Dec 2026). Not brought there yet, a low cell tells nothing.
 */
export function judgedBy(coarse: Float32Array, own: Float32Array | null, coasted: boolean): Float32Array {
  if (!own) return coarse;
  const n = Math.round(Math.sqrt(coarse.length)),
    k = TILE / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = j * n + i,
        v = own[(j * k + k / 2) * TILE + i * k + k / 2]!;
      if (coasted) {
        if (v <= SEA_LEVEL_M) coarse[c] = v;
      } else if (coarse[c]! > SEA_LEVEL_M && v < SHORE_TOP_M) coarse[c] = Number.NaN;
    }
  return coarse;
}
/** the coarser levels cannot judge a LiDAR tile: under a quarter of their cells known (lidarSuspect's) */
export function coarseUnknown(coarse: Float32Array): boolean {
  let known = 0;
  for (const c of coarse) if (!Number.isNaN(c)) known++;
  return known < coarse.length / 4;
}

/**
 * A tile's ground over France (I2): the LiDAR HD's terrain from IGN_LIDAR_Z on, RGE ALTI under it and where the LiDAR has
 * none (NaN where the IGN has none at all — the sea, the countries round); up to HLOD_Z1 with `hlod`, its overground (I6:
 * overground). The IGN's NationalSource's heights.
 */
async function ignGround(
  z: number,
  x: number,
  y: number,
  signal: AbortSignal,
  hlod: boolean,
  known?: Float32Array,
  coarse?: Float32Array,
): Promise<{ h: Float32Array; over: Float32Array | null } | null> {
  // (the ground and — far levels, I6 — the surface over it asked together: each its own chain, one after the other a tile
  // took two to four of the gate's turns in a row; the ground known — a first pass's —: the surface alone)
  const ground = async () => {
    if (known) return known;
    let h = z >= IGN_LIDAR_Z ? await ignGrid(IGN_LIDAR, z, x, y, signal) : null;
    // (the LiDAR HD's terrain interpolated where it has no returns — the sea off the Calanques: a ramp of 76 to 274 m across a
    // z 16 tile where RGE ALTI has the sea at 0, drawn as a black box hundreds of metres high over the water while the finest
    // levels came, the coast-flight e2e, Sam, 5 Nov 2026 —: a tile whose LiDAR stands 40 m off the coarser levels anywhere,
    // or has holes, is checked against RGE ALTI, which is taken wherever the two part by more than LIDAR_TRUST_M)
    // (and a tile the coarser levels cannot judge — not in yet when it came, or none there: their cells NaN — checked too: a z 17
    // tile wholly interpolated over the sea west of Giens — 0 to 204 m, no hole — passed unchecked, a black block 120–165 m high
    // over the water by the Almanarre's beach, the sea's crests probe, 10 Nov 2026)
    const suspect = !!h && (!coarse || coarseUnknown(coarse) || lidarSuspect(h, coarse));
    if (!h || suspect || h.some((e) => Number.isNaN(e))) {
      let silent = false;
      const r = await ignGrid(IGN_RGEALTI, z, x, y, signal, TILE, { silent: () => (silent = true) });
      if (!h) h = r;
      else {
        // (a hill whose foot lies in the next tile: the two surveys over the nine, a second time — rare; refused, it stays)
        if ((r || silent) && clearLidarEdge(h, r).open) {
          let none = false;
          const [l9, r9] = await Promise.all([
            ignGrid(IGN_LIDAR, z, x, y, signal, TILE, { wide: true }).catch(() => null),
            ignGrid(IGN_RGEALTI, z, x, y, signal, TILE, { wide: true, silent: () => (none = true) }).catch(() => null),
          ]);
          if (l9 && (r9 || none)) {
            const was = l9.slice();
            if (clearLidarEdge(l9, r9).gone)
              clearLidarEdge(
                h,
                r,
                Uint8Array.from(was, (v, i) => (!Number.isNaN(v) && Number.isNaN(l9[i]!) ? 1 : 0)),
              );
          }
        }
        if (r)
          for (let i = 0; i < h.length; i++) {
            const v = h[i]!,
              w = r[i]!;
            if (lidarYields(v, w)) h[i] = w;
          }
      }
    }
    return h;
  };
  const n = hlodSize(z);
  const surface = async () => {
    if (!hlod || z > HLOD_Z1) return null;
    let s = await ignGrid(IGN_MNS_LIDAR, z, x, y, signal, n);
    let holes = 0;
    if (s) for (const v of s) if (Number.isNaN(v)) holes++;
    if (!s || holes > 0.02 * s.length) {
      const r = await ignGrid(IGN_MNS_RGE, z, x, y, signal, n);
      if (!s) s = r;
      else if (r) for (let i = 0; i < s.length; i++) if (Number.isNaN(s[i]!)) s[i] = r[i]!;
    }
    return s;
  };
  const [h, s] = await Promise.all([ground(), surface()]);
  if (!h) return null;
  // (the surface's overground over the IGN's own ground alone: a first pass's ground — known — is the stored one, its holes —
  // the sea — filled from Terrarium since, unmarked; the surface model over the sea is noise — tens of metres under it, a grid
  // of streaks up to 110 m over it off Bonifacio —: those streaks were mounds out of the sea — T7, Sam, 4 Nov 2026)
  const base = known ? surveyOnly(h) : h;
  return { h, over: s ? overground(base, s, n) : null };
}

/** the IGN over France (I1, I2, I6): its box alone its land — it answers nothing beyond (NaN, 404) */
export const IGN: NationalSource = {
  id: "ign",
  declares: ["ign-ortho", "ign-heights", "ign-surface", "ign-canopy", "bdtopo"],
  box: ORTHO_BOX,
  holds: () => true,
  orthoUrl,
  fit: ORTHO_FIT,
  heightsFrom: IGN_HZ0,
  heights: ignGround,
  heightUrls: (z, x, y, hlod) => [
    ...(z >= IGN_LIDAR_Z ? [ignHeightUrl(IGN_LIDAR, z, x, y)] : []),
    ignHeightUrl(IGN_RGEALTI, z, x, y),
    ...(hlod && z <= HLOD_Z1 ? [ignHeightUrl(IGN_MNS_LIDAR, z, x, y, hlodSize(z)), ignHeightUrl(IGN_MNS_RGE, z, x, y, hlodSize(z))] : []),
  ],
};
// ---- the USA (RECHERCHE-DONNEES § 6, lot D; Sam, 6 Nov 2026 « la grosse partie données, USA et monde ») — the contiguous
// states: their relief from Mapterhorn's tiles (512² WebP, Terrarium-encoded, its z 16 ≈ 1.2 m a pixel at 40° N from USGS 3DEP
// 1 m: Longs Peak 4 344.5 m, Mt Whitney 4 419.2 m against their 4 346 and 4 421 m NAVD88 — orthometric, the sea's like the
// others'), a z−1 tile's quarter for each of our 256² tiles (z 17 at most); their imagery from the National Map's cached tiles
// (USGSImageryOnly, NAIP-based, z ≤ 16 ≈ 2 m; NAIP's 0.6 m only through its image server, 9–50 s an image: the offline zones'
// later). Both CORS-open, public domain (USGS) and Mapterhorn's sources' credits. Outside its outline: nothing (the world's).
/** the decoded 512² grids, the last few kept (four of our tiles share each) */
const mapterhornFiles = new Map<string, Promise<Float32Array | null>>();
const MAPTERHORN_KEPT = 24;
function mapterhornFile(z: number, x: number, y: number, signal: AbortSignal): Promise<Float32Array | null> {
  const url = mapterhornUrl(z, x, y);
  let p = mapterhornFiles.get(url);
  if (p) {
    mapterhornFiles.delete(url);
    mapterhornFiles.set(url, p);
  } else {
    p = fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }).then(async (res) => {
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const h = (await decodeOff({ op: "terrarium512", blob: await res.blob() })).heights!;
      return h.length === 4 * TILE * TILE ? h : null;
    });
    p.catch(() => mapterhornFiles.delete(url));
    mapterhornFiles.set(url, p);
    if (mapterhornFiles.size > MAPTERHORN_KEPT) mapterhornFiles.delete(mapterhornFiles.keys().next().value!);
  }
  if (signal.aborted) return Promise.reject(new DOMException("aborted", "AbortError"));
  return p;
}
/** the USGS imagery's fit: ORTHO_FIT's model unused, its table per channel (usa-colour.ts) */
export const USA_FIT: OrthoFit = { ...ORTHO_FIT, lut: USA_LUT };
export const USA: NationalSource = {
  id: "usa",
  declares: ["usgs-imagery", "mapterhorn-3dep"],
  box: { west: -125, east: -66.5, south: 24.2, north: 49.5 },
  holds: (lat, lon) => insideOutline(lat, lon, USA_OUTLINE),
  orthoUrl: usgsImageryUrl,
  orthoEmpty: usgsEmpty,
  orthoHoles: usgsHoles,
  // (its cache's finest level: z 17 and 18 not there — a 404 each)
  orthoZ1: 16,
  // (its colours brought to EOX's by a table per channel — usa-colour.ts, scripts/fit-usgs-colour.py)
  fit: USA_FIT,
  heightsFrom: 12,
  heightUrls: (z, x, y) => (z >= 1 && z - 1 <= MAPTERHORN_Z1 ? [mapterhornUrl(z - 1, x >> 1, y >> 1)] : []),
  heights: mapterhornHeights,
};
/** a tile's heights from Mapterhorn: its z−1 512² tile's quarter (null: none there — 404 —, the global data's) */
async function mapterhornHeights(z: number, x: number, y: number, signal: AbortSignal) {
  {
    if (z - 1 > MAPTERHORN_Z1) return null;
    const g = await mapterhornFile(z - 1, x >> 1, y >> 1, signal);
    if (!g) return null;
    // (our tile: its quarter of the 512² grid, copied — the caller's own)
    const ox = (x & 1) * TILE,
      oy = (y & 1) * TILE;
    const h = new Float32Array(TILE * TILE);
    for (let j = 0; j < TILE; j++) h.set(g.subarray((oy + j) * 2 * TILE + ox, (oy + j) * 2 * TILE + ox + TILE), j * TILE);
    // (its sea is exactly 0 — no bathymetry —: no data, as the IGN's WMS-R says at sea — the global data then fill it, unmarked;
    // marked as a survey's ground, that 0 was land at sea level: a grey shelf out to the horizon off Big Sur — Sam, 6 Nov 2026)
    for (let i = 0; i < h.length; i++) if (h[i]! === 0 || h[i]! < -500 || h[i]! > 9000) h[i] = Number.NaN;
    return { h, over: null };
  }
}
// ---- the world's relief from Mapterhorn (RECHERCHE-DONNEES lot E; Sam, 6 Nov 2026): its national surveys — 151 sources,
// 1 m or finer over Germany, Austria, Belgium, Denmark, Spain, Estonia, Finland, the Netherlands, Norway, Sweden, Poland,
// Portugal, Romania, Slovenia, Slovakia, the United Kingdom, Luxembourg, Italy's regions, Japan (1–10 m), New Zealand —
// relief only (the imagery stays the world's, EOX); where it has none, its 404 hands the tile to Terrarium. After the IGN,
// swisstopo and the USA (the more specific first).
const mapterhornRelief = (box: NationalSource["box"]): NationalSource => ({
  id: "mapterhorn",
  declares: ["mapterhorn-world"],
  box,
  holds: () => true,
  orthoUrl: null,
  fit: ORTHO_FIT,
  heightsFrom: 12,
  heightUrls: (z, x, y) => (z >= 1 && z - 1 <= MAPTERHORN_Z1 ? [mapterhornUrl(z - 1, x >> 1, y >> 1)] : []),
  heights: mapterhornHeights,
});
export const MAPTERHORN_EUROPE = mapterhornRelief({ west: -11, east: 32, south: 35.5, north: 71.5 });
export const MAPTERHORN_JAPAN = mapterhornRelief({ west: 122.5, east: 146, south: 24, north: 46 });
export const MAPTERHORN_NZ = mapterhornRelief({ west: 166, east: 179, south: -47.5, north: -34 });
/** Luxembourg (PLAN-LUXEMBOURG-AAA): placed before IGN so the IGN's rectangle never serves its 0 m RGE ALTI grid over
 *  Luxembourg; LU-1 serves ACT 2025 10 cm orthophotos (z ≤ 18), LU-2 serves ACT 2024 LiDAR quantized-mesh terrain
 *  with transparent per-tile & whole-source fallback to Mapterhorn (2019 0.5 m). */
export const LUX: NationalSource = {
  id: "lux",
  declares: ["lux-ortho", "lux-ortho-winter", "lux-heights", "lux-surface", "lux-canopy", "mapterhorn-world"],
  box: LUX_BOX,
  holds: inLuxembourg,
  orthoUrl: (z, x, y) => luxOrthoUrl(z, x, y),
  orthoZ1: ORTHO_Z1,
  get fit(): OrthoFit {
    return isLuxWinter() ? LUX_WINTER_FIT : LUX_FIT;
  },
  heightsFrom: 11,
  heightUrls: (z, x, y) => [
    ...luxTerrain.urls(z, x, y),
    ...(z >= 1 && z - 1 <= MAPTERHORN_Z1 ? [mapterhornUrl(z - 1, x >> 1, y >> 1)] : []),
  ],
  async heights(z, x, y, signal, hlod, known, coarse) {
    const n = hlodSize(z);
    const groundP = async (): Promise<Float32Array | null> => {
      if (known) return known;
      const h = await luxTerrain.heights(z, x, y, signal, coarse);
      if (h) return h;
      return (await mapterhornHeights(z, x, y, signal))?.h ?? null;
    };
    const surfaceP = async (): Promise<Float32Array | null> => {
      if (!hlod || z > HLOD_Z1) return null;
      return luxSurfaceTile(z, x, y, n, signal);
    };
    const [h, s] = await Promise.all([groundP(), surfaceP()]);
    if (!h) return null;
    const base = known ? surveyOnly(h) : h;
    return { h, over: s ? overground(base, s, n) : null };
  },
};
/** the national sources, the more specific first (national.ts): swisstopo, Luxembourg, the IGN, the USA, then Mapterhorn's world relief */
export const NATIONAL: readonly NationalSource[] = [SWISSTOPO, LUX, IGN, USA, MAPTERHORN_EUROPE, MAPTERHORN_JAPAN, MAPTERHORN_NZ];
/** their boxes as one */
export const NATIONAL_BOX = sourcesBox(NATIONAL);
/** the boxes of the sources near a place [°] — theirs within 2° of it — as one (the tracer's, the orthophotos': not every
 *  country's union — since the USA, California to Switzerland, the Atlantic inside it); null: none near */
export function nationalBoxNear(lat: number, lon: number, imagery = false): NationalSource["box"] | null {
  const near = NATIONAL.filter(
    (s) => (!imagery || !!s.orthoUrl) && lat > s.box.south - 2 && lat < s.box.north + 2 && lon > s.box.west - 2 && lon < s.box.east + 2,
  );
  return near.length ? sourcesBox(near) : null;
}
const NO_BOX: NationalSource["box"] = { west: 0, east: 0, south: 0, north: 0 };

/** the relief tiles' level from which the streets are laid on them (street-level.ts: a street cell's, z 15, holds a tile there) */
export const STREET_LEVEL_Z = STREET_CELL_Z;
/** a z 15 street cell's bytes (a complete one — street-cells.ts streetCellComplete) and its building cell's, null while it is not
 *  there: the page's caches' (renderer.ts — EarthTiles.setStreetCells) */
export type StreetCellRead = (cx: number, cy: number) => Promise<{ street: ArrayBuffer; buildings: ArrayBuffer | null } | null>;

/**
 * A tile's heights from its national source (I2, I7): its ground marked as a survey's (markFine), the global data's
 * (Terrarium) where it has none; its overground, when it has one, after them — one array (its second half). `ground`: the
 * tile's ground already in (refine's first pass) — its surface alone asked.
 */
async function nationalHeights(
  src: NationalSource,
  z: number,
  x: number,
  y: number,
  signal: AbortSignal,
  hlod = false,
  ground?: Float32Array,
  coarse?: Float32Array,
  fill?: Float32Array,
): Promise<Float32Array> {
  if (ground) {
    const r = await src.heights(z, x, y, signal, hlod, ground.subarray(0, TILE * TILE));
    if (!r?.over) return ground;
    const both = new Float32Array(2 * TILE * TILE);
    both.set(ground.subarray(0, TILE * TILE));
    both.set(r.over, TILE * TILE);
    return both;
  }
  const r = await src.heights(z, x, y, signal, hlod, undefined, coarse);
  if (!r) return terrarium(z, x, y, signal);
  const { h, over } = r;
  markFine(h, true);
  if (h.some((e) => Number.isNaN(e))) {
    // (CM1: Terrarium refused — the tile a stand-in —, its gaps the stand-in's heights: the national ones not lost for them)
    const t = await terrarium(z, x, y, signal).catch((e) => {
      if (fill && !signal.aborted) return fill;
      throw e;
    });
    for (let i = 0; i < h.length; i++) if (Number.isNaN(h[i]!)) h[i] = t[i]!;
  }
  if (!over) return h;
  // (the ground, then its overground: one array through the loads, the memory's cache and the texture's writes)
  const both = new Float32Array(2 * TILE * TILE);
  both.set(h);
  both.set(over, TILE * TILE);
  return both;
}

/** The heights of a tile from its PNG (Terrarium's encoding). */
async function decode(blob: Blob): Promise<Float32Array> {
  return (await decodeOff({ op: "terrarium", blob })).heights!;
}

export interface TileSample {
  /** the levels' height, weighted [m] */
  h: number;
  /** their resolution, weighted [m] */
  res: number;
  /** the weight left to the global map (0: the tiles alone) */
  rem: number;
  /** (J2-2) the finest level drawing there (0: none) and its weight — the contact's: groundAt */
  z: number;
  zw: number;
}

/** PLAN-J2 J2-2 — the ground under the crafts (strategy §19.4: the world owns the contact ground, not the camera): a craft this low
 *  over the ground [m] has its contact level's tiles held round it (EarthTiles.setAnchors) */
export const ANCHOR_AGL_M = 1500;
/** the crafts held at most */
export const ANCHOR_MAX = 4;
/** round a craft, the tiles within this much of it [its level's tiles: 16 texels — 15 m at z 17 —, the cubic's 3 and a gear's span
 *  within it; never past the windows round a camera aboard — recentred 0.2 tile from their edge], and those within it of its path
 *  to where it will be in ANCHOR_LEAD_S (at most ANCHOR_LEAD_TILES ahead) */
export const ANCHOR_MARGIN = 1 / 16;
/** round the craft itself: as far as a tile beside it changes the ground there — the join of a survey to the global data (tile-seams.ts
 *  SEAM), and the margin past it —, its own ground and its drawn ground the same */
export const ANCHOR_JOIN = SEAM / TILE + ANCHOR_MARGIN;
export const ANCHOR_LEAD_S = 3;
export const ANCHOR_LEAD_TILES = 1.5;
/** the tiles the memory's cache may hold past its size before the farthest are dropped, in one pass (EarthTiles.keep) */
export const CACHE_SLACK = 16;
/** the loads a craft's ground may have in flight past the windows' MAX_INFLIGHT */
export const ANCHOR_LOADS = 4;

/** J2-0 … the tiles' work counted per image (EarthTiles.pubProbe, pubLog): see `pubProbe` */
const PUB_KEYS = [
  "bytes",
  "writes",
  "tiles",
  "orthos",
  "submits",
  "mipPasses",
  "putMs",
  "mipMs",
  "pubMs",
  "waiting",
  "keepMs",
  "reqMs",
  "haloMs",
  "reqScanMs",
  "reqLoadMs",
  "reqOrthoMs",
  "reqMaxMs",
  "reqCalls",
  "loads",
  "refused",
  "haloLooks",
  "haloLoads",
  "partMaxMs",
  "tailMs",
] as const;
type PubCounts = Record<(typeof PUB_KEYS)[number], number>;
function pubZero(): PubCounts {
  return Object.fromEntries(PUB_KEYS.map((k) => [k, 0])) as PubCounts;
}

/** PLAN-LUXEMBOURG-AAA LU-8: whether Web Mercator tile `(z, x, y)` overlaps `LUX_BOX`. */
export function tileOverlapsLux(z: number, x: number, y: number): boolean {
  const n = 2 ** z;
  const xw = ((x % n) + n) % n;
  const lonW = (xw / n) * 360 - 180;
  const lonE = ((xw + 1) / n) * 360 - 180;
  if (lonE <= LUX_BOX.west || lonW >= LUX_BOX.east) return false;
  const latN = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const latS = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return latN > LUX_BOX.south && latS < LUX_BOX.north;
}

function parseTileKey(key: string): { z: number; x: number; y: number } | null {
  const s = key[0] === "o" || key[0] === "O" ? key.slice(1) : key;
  const a = s.indexOf("/");
  if (a < 0) return null;
  const b = s.indexOf("/", a + 1);
  if (b < 0) return null;
  const z = Number(s.slice(0, a));
  const x = Number(s.slice(a + 1, b));
  const y = Number(s.slice(b + 1));
  return Number.isFinite(z) && Number.isFinite(x) && Number.isFinite(y) ? { z, x, y } : null;
}

function keyOverlapsLux(key: string): boolean {
  const t = parseTileKey(key);
  return t ? tileOverlapsLux(t.z, t.x, t.y) : false;
}

function isLuxColorReliefKey(key: string): boolean {
  const t = parseTileKey(key);
  return t ? t.z > GIBS_Z1 && t.z <= IMG_Z1 && tileOverlapsLux(t.z, t.x, t.y) : false;
}

export class EarthTiles {
  texture: GPUTexture;
  /** the tiles' work on the page's thread (TILE_CPU): each kind's total and longest piece [ms], their count */
  get cpu() {
    return TILE_CPU;
  }
  /** T9a–T9b: the imagery's filtered textures — the 1024² one (the orthophotos, the relief levels' 1024² windows), the 2048²
   *  one (their 2048² windows; a 1 × 1 stand-in at the normal reach) — and their mips' pass */
  readonly orthoTexture: GPUTexture;
  imagery2k: GPUTexture;
  private orthoMip: { pipeline: GPURenderPipeline; uniform: GPUBuffer } | null = null;
  private orthoMipAsked = false;
  /** B5 (16 Dec 2026 — LOAD-4) — the imagery's mips' pipeline compiled asynchronously (it was compiled synchronously at the first
   *  images' publication, in the frame), asked at the first page queued, a refusal asked again */
  private askOrthoMip() {
    if (this.orthoMip || this.orthoMipAsked) return;
    this.orthoMipAsked = true;
    const d = this.device;
    const module = d.createShaderModule({ code: ORTHO_MIP_WGSL, label: "imagery mips" });
    d.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: "rgba8unorm" }] },
      primitive: { topology: "triangle-list" },
      label: "imagery mips",
    }).then(
      (pipeline) => {
        // (a 256-byte slot a layer: its index — the source's layer)
        const n = Math.max(IMG_1K_LAYERS, IMG_2K_LAYERS);
        const uniform = d.createBuffer({ size: 256 * n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        const u = new Uint32Array(64 * n);
        for (let k = 0; k < n; k++) u[64 * k] = k;
        d.queue.writeBuffer(uniform, 0, u);
        this.orthoMip = { pipeline, uniform };
      },
      () => {
        this.orthoMipAsked = false;
      },
    );
  }
  /** the levels' windows' tiles a side up to z 14 (TILE_REACH: 4, 8), the texture's side in texels its CLIP */
  private span = SPAN;
  /** the most the device holds (a farther reach's 256 MiB texture refused: back to SPAN, not asked again) */
  private spanMax = 8;
  private get clip() {
    return TILE * this.span;
  }
  private levelSpan(z: number) {
    // (z 11 … 17 the reach's — the IGN's finest relief too since 5 Nov 2026: at 4 tiles, ±440 m of z 17 and ±880 m of z 16 round
    // the camera, a hill passed 500 m to 1 km beside a final — LFTH 13 — took its finest relief as the window reached it, its
    // loading seen (Sam); at 8, ±880 m and ±1.8 km, +36 MiB of the relief's texture —; the coarser ones 4: z 9's 4 tiles reach
    // as far as z 10's 8 would — 312 km —, a pixel there over 100 m of ground; 8 at z 6 … 10 were 240 tiles more for nothing
    // seen, every window's completion twice as long (kerr-mini, 2 Nov 2026))
    return z >= FINE_Z ? this.span : SPAN;
  }
  /** the tiles kept past the windows — most recently used last — and how many (0: none) */
  private cache = new Map<string, { h: Float32Array; col: Uint32Array | null; z: number; x: number; y: number }>();
  private cacheTiles = 0;
  /** the finest levels whose next ring round the window is loaded ahead into the cache (0: none) */
  private ring = 0;
  /** the texture made again for another window (the bind groups holding it rebuilt: the renderer) */
  onResize: (() => void) | null = null;
  private levels: Level[] = [];
  private inflight = new Map<string, AbortController>();
  /** (the network audit) each load's level and place in its window's coordinates, and the loads going into memory (ahead) */
  private loadAt = new Map<string, [Level, number, number]>();
  private aheadLoads = new Set<string>();
  /** PLAN-J2 J2-2 — the crafts' ground (setAnchors): the tiles held round them (key → level, x, y), their heights (the same arrays
   *  as the windows' and the memory's; gen: the sources' generation they came from — an older one kept until replaced), the levels,
   *  the crafts held, each craft's last place and motion by its id [its level's tiles, /s] */
  private anchorTiles = new Map<string, [Level, number, number]>();
  private anchorH = new Map<string, { h: Float32Array; gen: number }>();
  /** those joined to the global data beside them, as the drawn ground is (`joined`): the heights they came from, their neighbours' */
  private anchorJoins = new Map<string, { from: (Float32Array | null)[]; edges: (Float32Array | null)[]; h: Float32Array }>();
  private anchorZs: number[] = [];
  private anchorPts: readonly { c: Vec3; agl: number }[] = [];
  private anchorLast = new Map<string, { x: number; y: number; t: number; z: number; v: [number, number] }>();
  /** J2-2's counts: the crafts held, their tiles, those in, the loads asked for them alone, the contact samples taken from them */
  readonly contactStats = { anchors: 0, tiles: 0, held: 0, loads: 0, fromAnchor: 0 };
  /** when the loads no longer wanted are looked for next [ms] (dropUnwanted) */
  private dropAt = 0;
  /** the loads dropped as their windows left them, the ones kept in memory instead (the network audit) */
  dropped = { loads: 0, refines: 0, ortho: 0, kept: 0 };
  /** the tiles drawn from the global data while their national source's heights come (refine) */
  /** the tiles being refined — `step` where each is (RV8, 4 Dec 2026, a diagnosis: pendingWhy says it with its time — « queue » for a
   *  national slot, « heights » the source's, « streets » levelled under them, « water » flattened, « imagery » awaited) */
  private refining = new Map<
    string,
    { ctl: AbortController; L: Level; x: number; y: number; surface: boolean; step: string; since: number }
  >();
  /** (25 Nov 2026) the streets laid on the national relief's tiles z ≥ 15 (street-level.ts, in the decode worker) in
   *  street-level-book.ts's order — a tile come before its street cells levelled again from its survey when they come: the same
   *  ground whatever arrives first, the one ground of the raster and the contact. Off: the tiles fetched after kept as surveyed. */
  streetLevelOn = true;
  private streetRead: StreetCellRead | null = null;
  /** the levelling's time in the decode worker [ms]: total, longest tile, tiles; tiles levelled again at a cell's arrival and drawn */
  readonly streetLevelCpu = { ms: 0, max: 0, n: 0, redrawn: 0 };
  private streetBook = new StreetLevelBook<{ street: ArrayBuffer; buildings: ArrayBuffer | null }>(
    (cx, cy) => (this.streetRead ? this.streetRead(cx, cy) : Promise.resolve(null)),
    async (h, z, x, y, cells) => {
      const r = await decodeOff({
        op: "level",
        heights: h.slice(),
        streets: cells.map((c) => c.street),
        buildings: cells.flatMap((c) => (c.buildings ? [c.buildings] : [])),
        z,
        x,
        y,
      });
      if (r.heights?.length === h.length) h.set(r.heights);
      const c = this.streetLevelCpu;
      const ms = r.ms ?? 0;
      c.ms += ms;
      c.n++;
      if (ms > c.max) c.max = ms;
      return r.moved ?? 0;
    },
    SURVEYS_KEPT,
    // (the surveys farthest from the loads' centre dropped first — over their level's count: one measure for every level)
    (z, x, y) => {
      const L = this.levels[z - Z0];
      return L ? this.cost(L, x, y, cx0(this.priorityLon) * L.n, mercY(this.prioritySinLat, L.n)) / L.n : Infinity;
    },
  );
  /** (a diagnosis) the tiles levelled lately — key → pixels moved at its arrival, or "again" (levelled again at a cell's): the last 512 */
  private streetLevelledKeys = new Map<string, number | "again">();
  private noteLevelled(key: string, v: number | "again") {
    this.streetLevelledKeys.delete(key);
    this.streetLevelledKeys.set(key, v);
    if (this.streetLevelledKeys.size > 512) this.streetLevelledKeys.delete(this.streetLevelledKeys.keys().next().value!);
  }
  /** (a diagnosis — renderer.streetLevelProbe) at a place: the finest drawn level holding it, its tile, whether that tile's published
   *  heights are its own, and what the streets' levelling did to it (pixels moved, "again", null: nothing noted) */
  streetLevelAt(lat: number, lon: number) {
    for (let z = Z1; z >= STREET_LEVEL_Z; z--) {
      const L = this.levels[z - Z0];
      if (!L?.valid) continue;
      const fx = ((lon + 180) / 360) * L.n;
      const s = Math.sin((lat * Math.PI) / 180);
      const fy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * L.n;
      const x = Math.floor(fx),
        y = Math.floor(fy);
      if (!inside(L.valid, x, y)) continue;
      const key = this.keyOf(L, x, y);
      const slot = this.slotOf(L, x, y);
      // (the published height at its nearest texel — rows from the north)
      const d = L.pubData[slot];
      const k = Math.min(TILE - 1, Math.floor((fy - y) * TILE)) * TILE + Math.min(TILE - 1, Math.floor((fx - x) * TILE));
      return {
        z,
        key,
        h: d ? +d[k]!.toFixed(3) : null,
        published: L.pubKey[slot] === key,
        levelled: this.streetLevelledKeys.get(key) ?? null,
        refining: this.refining.has(key),
      };
    }
    return null;
  }
  /** the street cells' reader (the page's caches: renderer.ts); none, no levelling */
  setStreetCells(read: StreetCellRead | null) {
    this.streetRead = read;
  }
  /** the levelling's figures: tiles levelled, pixels moved, tiles levelled again at a cell's arrival, surveys dropped and kept */
  streetLevelStats() {
    return { ...this.streetBook.stats, kept: this.streetBook.kept, cpu: { ...this.streetLevelCpu } };
  }
  /**
   * (25 Nov 2026) Street cells arrived (z 15 — the streets' pool's, renderer.ts): the relief tiles levelled while one of them was
   * missing levelled again from their survey (street-level-book.ts), their inland water flattened again, kept and drawn — the same
   * ground as if the cells had come first.
   */
  async streetCellsArrived(cells: readonly [number, number][]) {
    if (!this.streetLevelOn || !this.streetRead || !cells.length) return;
    const gen = this.gen;
    const out = await this.streetBook.arrived(cells).catch(() => []);
    for (const t of out) {
      if (gen !== this.gen) return;
      const L = this.levels[t.z - Z0];
      if (!L) continue;
      let h = t.h;
      if (t.z >= FLATTEN_Z0)
        h = await flattenInland(
          t.z,
          t.x,
          t.y,
          h,
          AbortSignal.timeout(NATIONAL_TIMEOUT_MS),
          true,
          tileSource(NATIONAL, L.n, t.x, t.y)?.id === "ign",
        );
      if (gen !== this.gen) return;
      const ux = [t.x, t.x - L.n, t.x + L.n].find((u) => inside(L.want, u, t.y)) ?? t.x;
      const s = this.slotOf(L, ux, t.y);
      const drawn = L.key[s] === t.key;
      const cur = drawn ? L.data[s] : this.cache.get(t.key)?.h;
      if (!cur) continue;
      // (its overground, if any, kept after its ground)
      let full = h;
      if (cur.length > TILE * TILE) {
        full = cur.slice();
        full.set(h, 0);
      }
      if (drawn) {
        // (the packed path — heights and imagery in one texture — without the tile's imagery held: left as it is)
        if (!this.filtered && !L.col[s]) continue;
        this.put(t.z, ux, t.y, full, L.col[s] ?? null);
      } else this.keep(t.key, full, null);
      this.streetLevelCpu.redrawn++;
      this.noteLevelled(t.key, "again");
    }
  }
  private nationalActive = 0;
  /** the national heights waiting for a slot: their tile, and their pass (0 the ground, 1 the far surface) — the nearest to the
   *  loads' centre now served first (the network audit, 6 Nov 2026: their distance had been fixed when they queued, the craft
   *  kilometres on since) */
  private nationalQueue: { L: Level; x: number; y: number; key: string; pass: number; at: number; go: () => void }[] = [];
  private failures = new Map<string, { n: number; at: number }>();
  /** CM1: the tiles drawn from their parent's heights while their own are asked again (their load failed) */
  private standInKeys = new Set<string>();
  /** CM1: the tiles of the windows drawn from their parent's heights now (their own failed, asked again) — on a level a window
   *  wants: the camera gone from the Earth (`clear()`, on the Moon), those kept for its return are no window's and hold nothing
   *  (a Studio film on the Moon held every frame 30 s for one Earth tile failed at the Golden Gate, studio-free-camera, 5 Dec 2026) */
  get standIns() {
    if (this.standInKeys.size === 0) return 0;
    let n = 0;
    for (const k of this.standInKeys) {
      const z = Number(k.slice(0, k.indexOf("/")));
      if (this.levels.some((L) => L.z === z && L.want)) n++;
    }
    return n;
  }
  /** bumped at a switch of the sources: a load begun before it is dropped */
  private gen = 0;
  /** the reference (the camera's place) [rad]: the levels' coordinates measured from it */
  private lon = 0;
  private sinLat = 0;
  /** bumped when what the tracer draws changes (a level's valid rectangle) */
  stamp = 0;
  /** (T4) the changes behind the stamps, the last ones kept (the relief cache reads those it has not seen: a level baked
   *  again at once only where the change shows in the ring it draws) */
  changes: TileChange[] = [];
  private changeSeq = 0;
  /** logs a change of a level's drawn rectangle(s), its box from both (z −1: everything) */
  private logChange(z: number, a: Rect | null, b: Rect | null) {
    this.changeSeq++;
    const n = 2 ** z;
    const box = (r: Rect) => ({
      lon0: (r.x0 / n) * TAU - Math.PI,
      lon1: (r.x1 / n) * TAU - Math.PI,
      lat0: Math.atan(Math.sinh(Math.PI * (1 - (2 * r.y1) / n))),
      lat1: Math.atan(Math.sinh(Math.PI * (1 - (2 * r.y0) / n))),
    });
    const rs = [a, b].filter((r): r is Rect => !!r).map(box);
    const c: TileChange =
      z < 0 || !rs.length
        ? { z: -1, lon0: -Infinity, lon1: Infinity, lat0: -Math.PI / 2, lat1: Math.PI / 2, seq: this.changeSeq }
        : {
            z,
            lon0: Math.min(...rs.map((r) => r.lon0)),
            lon1: Math.max(...rs.map((r) => r.lon1)),
            lat0: Math.min(...rs.map((r) => r.lat0)),
            lat1: Math.max(...rs.map((r) => r.lat1)),
            seq: this.changeSeq,
          };
    this.changes.push(c);
    if (this.changes.length > 256) this.changes.splice(0, this.changes.length - 256);
  }
  /** heights of the global map (for a tile that will not load: terrain.ts, tileFallbackSampler) */
  fallback: ((q: Vec3) => number) | null = null;
  onChange: (() => void) | null = null;
  /** J2-1: the pages' publication — the queue of pages in from the network, written and published once an image (publish) —, and
   *  the mips of the pages written, made in one submission */
  readonly pages = new PagePublisher();
  private mips = new MipBatch<GPUTexture>();
  /** the page table's version (PagePublisher.version: bumped at each publication that wrote a page — a tile already drawn getting
   *  its imagery among them; the renderer redraws a still view for it, at most once in a while). Before J2-1 a counter of its own */
  get imagery() {
    return this.pages.version;
  }
  /** tiles loaded; failed — cumulative, every tile's first failure, the transient ones (retried, in since) too: a diagnostic */
  loaded = 0;
  failed = 0;
  /** The relief tiles failing now: still wanted by a window, their load failed FAIL_SHOWN times in a row (asked again meanwhile,
   *  retryDelay) — out of the count as soon as one comes in, or its window leaves it. The pill's « Relief N failed » (main.ts):
   *  until 24 Nov 2026 it showed `failed`'s growth — a tile timed out once (15 s, queue and decode included), or each of the 16
   *  tiles under one shared z 15 file, counted though asked again and in a moment later. */
  get failing() {
    let n = 0;
    for (const [key, f] of this.failures) {
      if (f.n < FAIL_SHOWN) continue;
      const [z, x, y] = key.split("/").map(Number) as [number, number, number];
      if (this.levels.some((L) => L.z === z && this.wantHas(L, x, y))) n++;
    }
    return n;
  }
  /** CM0: each tile's arrival timed — asked, in, written, its imagery, its national heights, drawn — (tile-arrivals.ts) */
  readonly arrivals = new ArrivalLog();
  /**
   * PLAN-J2 J2-0 — the publication's counters (off by default: nothing counted, nothing timed): what the arrivals write to the
   * GPU between two images — `bytes` sent by `writeTexture` (heights, imagery, lights, orthophotos), `writes` those calls, `tiles`
   * the relief tiles put, `orthos` the orthophotos put, `submits` the queue submissions (the mips': one a tile and a layer —
   * `orthoMips`), `mipPasses` their render passes, `putMs` the page's time in `putTile`/`putOrtho` (the mips' encoding and
   * submission in it), `mipMs` that of the mips alone [ms, CPU — their GPU time is not measured]; since J2-1 the pages are written
   * at the image's publication (`publish`): `pubMs` its time (in `putMs` too; an arrival's own bookkeeping the rest), `waiting` the
   * pages still queued after it, `tiles`/`orthos` the pages written, `submits` one at most; since J2-2 `keepMs` the memory's cache
   * trimmed (in `putMs` when an arrival's), `reqMs` the loads looked for (`request`: the windows' tiles, the memory's drawn — those
   * puts in `putMs` too —, the halo), `haloMs` the halo's part (its rings' candidates, four times a second at most). `pubFrame()` (the renderer,
   * once an image) closes an image's counts into `pubLog` (4 096 images kept); `pubStats()` sums them up.
   */
  pubProbe = false;
  private pubNow = pubZero();
  readonly pubLog: ({ t: number } & PubCounts)[] = [];
  private pubWrote(bytes: number) {
    if (!this.pubProbe) return;
    this.pubNow.bytes += bytes;
    this.pubNow.writes++;
  }
  /** an image ends: its publication's counts logged (pubProbe on) */
  pubFrame() {
    // (J2, the peaks: the tiles' budget of the next image opens here — the interval between two images' ends, what the next frame waits
    // for: the arrivals' starts between them, then its publication and its update)
    this.frame.begin(performance.now());
    this.frameOpened = true;
    if (!this.pubProbe) return;
    this.pubLog.push({ t: performance.now(), ...this.pubNow });
    if (this.pubLog.length > 4096) this.pubLog.splice(0, this.pubLog.length - 4096);
    this.pubNow = pubZero();
  }
  /** the logged images' publication: per image p50 / p95 / max of each count, the images with any, those over 2 ms of the page's
   *  time (J2-1's bound), the totals; from `since` [performance.now() ms] */
  pubStats(since = 0) {
    const rows = this.pubLog.filter((r) => r.t >= since);
    const keys = PUB_KEYS;
    const q = (v: number[], p: number) => {
      const s = [...v].sort((a, b) => a - b);
      return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0;
    };
    const per: Record<string, { p50: number; p95: number; max: number; total: number }> = {};
    for (const k of keys) {
      const v = rows.map((r) => r[k]);
      per[k] = { p50: q(v, 0.5), p95: q(v, 0.95), max: q(v, 1), total: v.reduce((a, b) => a + b, 0) };
    }
    return {
      images: rows.length,
      withWrites: rows.filter((r) => r.writes > 0).length,
      over2ms: rows.filter((r) => r.putMs > 2).length,
      maxSubmits: per.submits!.max,
      per,
    };
  }
  /**
   * PLAN-J2 J2-C, the study (Sam's decision 4: « BC7 étudiée après J2-1 » — a diagnostic, never in play): the 1024² imagery texture's
   * layers that hold pages (`maxLayers` at most, the orthophotos' first), each copied with its mips into a 2D rgba8 texture, block-
   * compressed to BC7 by the GPU encoder already in the code (bc-encode.ts, the HD maps'), its time taken (the submissions done), and
   * both read back through the hardware's own decoding — the PSNR of every mip (over the raw sRGB bytes, the three colours) and the bytes
   * before and after. Null without the "texture-compression-bc" feature or the filtered imagery.
   */
  async bc7Study(maxLayers = 8): Promise<{
    feature: boolean;
    layers: { layer: number; kind: string; encodeMs: number; psnrByMip: number[]; rgbaBytes: number; bc7Bytes: number }[];
    textureRgbaBytes: number;
  } | null> {
    const d = this.device;
    const tex = this.orthoTexture;
    if (!canBlockCompress(d) || !this.filtered || tex.width <= 1) return { feature: canBlockCompress(d), layers: [], textureRgbaBytes: 0 };
    const W = tex.width,
      mips = tex.mipLevelCount;
    const copyModule = d.createShaderModule({
      code: `@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> u: vec4u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst);
  if (g.x >= n.x || g.y >= n.y) { return; }
  textureStore(dst, g.xy, textureLoad(src, g.xy, u.x, u.y));
}`,
    });
    const cmpModule = d.createShaderModule({
      code: `@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> acc: array<atomic<u32>, 4>;
@group(0) @binding(3) var<uniform> u: vec4u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(a, u.x);
  if (g.x >= n.x || g.y >= n.y) { return; }
  let p = textureLoad(a, g.xy, u.x).rgb * 255.0;
  let q = textureLoad(b, g.xy, u.x).rgb * 255.0;
  let e = (p - q) * (p - q);
  atomicAdd(&acc[0], u32(round(e.x + e.y + e.z)));
  atomicAdd(&acc[1], 3u);
  if (max(p.x, max(p.y, p.z)) > 0.0) { atomicAdd(&acc[2], 1u); }
}`,
    });
    // (a study's own pipelines, off the frame — B5)
    const [copyPipe, cmpPipe] = await Promise.all([
      d.createComputePipelineAsync({ layout: "auto", compute: { module: copyModule, entryPoint: "main" } }),
      d.createComputePipelineAsync({ layout: "auto", compute: { module: cmpModule, entryPoint: "main" } }),
    ]);
    const mipBytesOf = (w: number, bpp: number) => {
      let b = 0;
      for (let l = 0; l < mips; l++) b += Math.max(1, w >> l) ** 2 * bpp;
      return b;
    };
    // (the layers with pages: the orthophotos' levels, then the relief's imagery — their window held, any published)
    const want: { layer: number; kind: string }[] = [];
    for (const [k, O] of this.ortho.entries()) if (O.valid && O.span <= ORTHO_SPAN) want.push({ layer: k, kind: `ortho z${O.z}` });
    for (const L of this.levels)
      if (L.valid && L.z <= IMG_Z1 && L.span * TILE <= ORTHO_CLIP) want.push({ layer: IMG_LAYER0 + (L.z - Z0), kind: `relief z${L.z}` });
    const layers: { layer: number; kind: string; encodeMs: number; psnrByMip: number[]; rgbaBytes: number; bc7Bytes: number }[] = [];
    for (const w of want.slice(0, maxLayers)) {
      const flat = d.createTexture({
        size: [W, W],
        format: "rgba8unorm",
        mipLevelCount: mips,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
        label: "bc7 study: a layer",
      });
      const u = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      for (let l = 0; l < mips; l++) {
        d.queue.writeBuffer(u, 0, new Uint32Array([w.layer, l, 0, 0]));
        const enc = d.createCommandEncoder();
        const pass = enc.beginComputePass();
        pass.setPipeline(copyPipe);
        pass.setBindGroup(
          0,
          d.createBindGroup({
            layout: copyPipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: tex.createView({ dimension: "2d-array" }) },
              { binding: 1, resource: flat.createView({ baseMipLevel: l, mipLevelCount: 1 }) },
              { binding: 2, resource: { buffer: u } },
            ],
          }),
        );
        const n = Math.max(1, W >> l);
        pass.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
        pass.end();
        d.queue.submit([enc.finish()]);
      }
      await d.queue.onSubmittedWorkDone();
      // (its encoder compiled before the clock starts: the encode timed, not the compile)
      await blockPipeline(d, "bc7");
      const t0 = performance.now();
      const bc = await blockCompress(d, flat, "bc7");
      await d.queue.onSubmittedWorkDone();
      const encodeMs = performance.now() - t0;
      const psnrByMip: number[] = [];
      for (let l = 0; l < mips; l++) {
        const acc = d.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
        const rb = d.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(u, 0, new Uint32Array([l, 0, 0, 0]));
        const enc = d.createCommandEncoder();
        const pass = enc.beginComputePass();
        pass.setPipeline(cmpPipe);
        pass.setBindGroup(
          0,
          d.createBindGroup({
            layout: cmpPipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: flat.createView() },
              { binding: 1, resource: bc.createView() },
              { binding: 2, resource: { buffer: acc } },
              { binding: 3, resource: { buffer: u } },
            ],
          }),
        );
        const n = Math.max(1, W >> l);
        pass.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
        pass.end();
        enc.copyBufferToBuffer(acc, 0, rb, 0, 16);
        d.queue.submit([enc.finish()]);
        await rb.mapAsync(GPUMapMode.READ);
        const r = new Uint32Array(rb.getMappedRange().slice(0));
        rb.unmap();
        rb.destroy();
        acc.destroy();
        const mse = r[0]! / Math.max(r[1]!, 1);
        psnrByMip.push(r[2]! === 0 ? Number.NaN : mse === 0 ? 99 : +(10 * Math.log10((255 * 255) / mse)).toFixed(2));
      }
      layers.push({
        layer: w.layer,
        kind: w.kind,
        encodeMs: +encodeMs.toFixed(1),
        psnrByMip,
        rgbaBytes: mipBytesOf(W, 4),
        bc7Bytes: mipBytesOf(W, 1),
      });
      flat.destroy();
      bc.destroy();
      u.destroy();
    }
    return { feature: true, layers, textureRgbaBytes: mipBytesOf(W, 4) * tex.depthOrArrayLayers };
  }
  /**
   * PLAN-J2 J2-0 — the leak probe (a diagnostic, off by default; never in play): `leakProbe([r, g, b])` holds the windows as they
   * are (no window moved, no tile asked, an arrival dropped — asked again once let go), keeps each imagery window published over
   * its valid rectangle less one tile on an axis it spans whole, the one farther from the camera (`probePublished`: a toroidal window whole has its other edge past
   * its edge — the sentinel needs a column of its own there), and fills every slot of the window outside it — the slots not
   * published, the old occupants, the wrap — with the sentinel colour (8-bit sRGB, alpha 1), its mips made from it as a tile's
   * are. A pixel of the image that shows the sentinel read past a published edge: the filtered footprint (mip × anisotropy 16)
   * reached the other side before the edge's fade (2–48 texels) took the page's weight to 0. Called again with another colour:
   * the same slots painted with it (an A/B of two sentinels — the leak is what changes). `null`: let go — the slots' tiles asked
   * again (the memory cache, the network), the shrunk rectangles grown back as they come. The relief's heights share the levels'
   * rectangles: while held, a level's ground beyond its shrunk rectangle is the next coarser one's (the CPU's — contacts — as the
   * GPU's). `{ control: true }` on a later call: the positive control — the published slots painted too, the sentinel read
   * directly wherever the imagery is (released, those levels are dropped and taken again). Returns the slots painted and the levels
   * held.
   */
  private probe: { word: number; slots: { tex: GPUTexture; ox: number; oy: number; layer: number }[]; control?: boolean } | null = null;
  /** the published slots of the imagery windows (the leak probe's positive control) */
  private publishedSlots() {
    const out: { tex: GPUTexture; ox: number; oy: number; layer: number }[] = [];
    for (const L of this.levels) {
      if (!L.valid || L.z > IMG_Z1 || !this.filtered) continue;
      const big = L.span * TILE > ORTHO_CLIP;
      const tex = big ? this.imagery2k : this.orthoTexture;
      if (big && tex.width <= 1) continue;
      const layer = big ? L.z - FINE_Z : IMG_LAYER0 + (L.z - Z0);
      for (let y = L.valid.y0; y < L.valid.y1; y++)
        for (let x = L.valid.x0; x < L.valid.x1; x++) {
          const s = this.slotOf(L, x, y);
          out.push({ tex, ox: (s % L.span) * TILE, oy: Math.floor(s / L.span) * TILE, layer });
        }
    }
    for (const [k, O] of this.ortho.entries()) {
      if (!O.valid || !this.filtered) continue;
      const big = O.span > ORTHO_SPAN;
      const tex = big ? this.imagery2k : this.orthoTexture;
      if (tex.width <= 1) continue;
      const layer = big ? ORTHO_2K_LAYER0 + k : k;
      for (let y = O.valid.y0; y < O.valid.y1; y++)
        for (let x = O.valid.x0; x < O.valid.x1; x++) {
          const s = orthoSlot(O.span, x, y);
          out.push({ tex, ox: (s % O.span) * TILE, oy: Math.floor(s / O.span) * TILE, layer });
        }
    }
    return out;
  }
  get leakProbing() {
    return !!this.probe;
  }
  leakProbe(colour: [number, number, number] | null, o: { control?: boolean } = {}): { slots: number; levels: number } {
    if (!colour) {
      if (this.probe) {
        // (the positive control's levels: their published slots painted too — dropped whole, taken again)
        if (this.probe.control) {
          for (const L of this.levels) {
            if (!L.want || L.z > IMG_Z1) continue;
            for (let s = 0; s < L.key.length; s++) {
              L.key[s] = null;
              L.pubKey[s] = null;
              L.imgKey[s] = "";
              L.col[s] = null;
            }
            this.setValid(L, null);
          }
          for (const O of this.ortho) {
            O.key.fill(null);
            O.pubKey.fill(null);
            O.valid = null;
          }
        }
        this.probe = null;
        this.stamp++;
        this.pages.version++;
        this.onChange?.();
      }
      return { slots: 0, levels: 0 };
    }
    const word = ((colour[0] & 255) | ((colour[1] & 255) << 8) | ((colour[2] & 255) << 16) | (255 << 24)) >>> 0;
    if (this.probe) {
      this.probe.word = word;
      for (const p of this.probe.slots) this.paintSlot(p, word);
      // (the positive control already on: its published slots painted with the new colour too — a whole change of every page, the
      // J2-4 step A arrival; before, they kept the first control colour and a repaint changed only the slots not published)
      if (this.probe.control) for (const p of this.publishedSlots()) this.paintSlot(p, word);
      // (the positive control — o.control —: every published slot of the imagery painted too, the sentinel then read directly
      // everywhere the imagery is: what a leak of 100 % looks like, the probe's proof that its sentinel reaches the image; let go,
      // those levels are dropped and taken again)
      if (o.control && !this.probe.control) {
        this.probe.control = true;
        for (const p of this.publishedSlots()) this.paintSlot(p, word);
      }
      this.pages.version++;
      this.onChange?.();
      return { slots: this.probe.slots.length, levels: -1 };
    }
    // (J2-1: every page queued published first — the windows held as they are drawn)
    this.publish(Number.POSITIVE_INFINITY);
    const slots: { tex: GPUTexture; ox: number; oy: number; layer: number }[] = [];
    let levels = 0;
    for (const L of this.levels) {
      if (!L.want || !L.valid || L.z > IMG_Z1 || !this.filtered) continue;
      const big = L.span * TILE > ORTHO_CLIP;
      const tex = big ? this.imagery2k : this.orthoTexture;
      if (big && tex.width <= 1) continue;
      const layer = big ? L.z - FINE_Z : IMG_LAYER0 + (L.z - Z0);
      const P = probePublished(L.valid, L.span, this.cameraTile(L.n, L.valid));
      this.setValid(L, P);
      levels++;
      for (let y = L.want.y0; y < L.want.y1; y++)
        for (let x = L.want.x0; x < L.want.x1; x++) {
          if (inside(P, x, y)) continue;
          const s = this.slotOf(L, x, y);
          L.key[s] = null;
          L.pubKey[s] = null;
          L.imgKey[s] = "";
          L.col[s] = null;
          slots.push({ tex, ox: (s % L.span) * TILE, oy: Math.floor(s / L.span) * TILE, layer });
        }
    }
    for (const [k, O] of this.ortho.entries()) {
      if (!O.want || !O.valid || !this.filtered) continue;
      const big = O.span > ORTHO_SPAN;
      const tex = big ? this.imagery2k : this.orthoTexture;
      if (tex.width <= 1) continue;
      const layer = big ? ORTHO_2K_LAYER0 + k : k;
      const P = probePublished(O.valid, O.span, this.cameraTile(O.n, O.valid));
      O.valid = P;
      levels++;
      for (let y = O.want.y0; y < O.want.y1; y++)
        for (let x = O.want.x0; x < O.want.x1; x++) {
          if (inside(P, x, y)) continue;
          const s = orthoSlot(O.span, x, y);
          O.key[s] = null;
          O.pubKey[s] = null;
          slots.push({ tex, ox: (s % O.span) * TILE, oy: Math.floor(s / O.span) * TILE, layer });
        }
    }
    this.probe = { word, slots };
    for (const p of slots) this.paintSlot(p, word);
    this.stamp++;
    this.pages.version++;
    this.onChange?.();
    return { slots: slots.length, levels };
  }
  /**
   * PLAN-J2 (step A of J2-1) — what covers the ground under the camera, and under another point (`at`: latitude, longitude [°
   * geodetic], the craft's): per level wanted, its z, whether its published rectangle holds the camera's tile (`cam`) and the
   * point's (`at`), and the tiles published; `camZ`/`atZ` the finest level holding that tile, `finest` the finest published
   * anywhere, `wantZ` the finest wanted — a level published (`valid`) without the camera's tile while a coarser one draws the ground
   * under it is the case the leak probe's first version froze the page with (PROBLEMES-A-REGLER, 12 Nov 2026). A read, nothing changed.
   */
  coverAt(at?: { lat: number; lon: number }) {
    const out = { camZ: 0, atZ: 0, finest: 0, wantZ: 0, holes: [] as number[], atHoles: [] as number[], levels: [] as unknown[] };
    const tileOf = (n: number, lon: number, sinLat: number, r: { x0: number; x1: number }) => {
      let x = Math.floor(cx0(lon) * n);
      x -= Math.round((x - (r.x0 + r.x1) / 2) / n) * n;
      return { x, y: Math.floor(mercY(sinLat, n)) };
    };
    const aLon = at ? (at.lon * Math.PI) / 180 : 0,
      aSin = at ? Math.sin((at.lat * Math.PI) / 180) : 0;
    for (const L of this.levels) {
      if (!L.want) continue;
      out.wantZ = L.z;
      const v = L.valid;
      const c = tileOf(L.n, this.lon, this.sinLat, L.want);
      const p = at ? tileOf(L.n, aLon, aSin, L.want) : null;
      const cam = inside(v, c.x, c.y),
        atIn = p ? inside(v, p.x, p.y) : false;
      if (v) out.finest = L.z;
      if (cam) out.camZ = L.z;
      if (atIn) out.atZ = L.z;
      if (v && !cam) out.holes.push(L.z);
      if (v && p && !atIn) out.atHoles.push(L.z);
      out.levels.push({
        z: L.z,
        cam,
        at: atIn,
        tiles: v ? (v.x1 - v.x0) * (v.y1 - v.y0) : 0,
        span: L.span,
        camIn: inside(L.want, c.x, c.y),
      });
    }
    return out;
  }
  /** the camera's tile at a level of n tiles, its x unwrapped near the rectangle r's (the leak probe's side to keep) */
  private cameraTile(n: number, r: { x0: number; x1: number }) {
    let x = Math.floor(cx0(this.lon) * n);
    x -= Math.round((x - (r.x0 + r.x1) / 2) / n) * n;
    return { x, y: Math.floor(mercY(this.sinLat, n)) };
  }
  private paintSlot(p: { tex: GPUTexture; ox: number; oy: number; layer: number }, word: number) {
    const px = new Uint32Array(TILE * TILE).fill(word);
    this.device.queue.writeTexture({ texture: p.tex, origin: [p.ox, p.oy, p.layer] }, px, { bytesPerRow: TILE * 4 }, [TILE, TILE, 1]);
    this.orthoMips(p.ox, p.oy, p.layer, p.tex);
  }
  // (PLAN-J2 J2-3 — the imagery's levels faded at their published edge by the filtered footprint's reach, trace.wgsl edgeWeight; the
  // lever edgeFoot and its old fixed 2–48 texels retired, lot R1, 13 Nov 2026)
  /** the orthophotos (IGN, France — I1): wanted (settings.earthOrtho), their levels, their loads, the tiles they have
   *  not (404: out at sea, abroad — not asked again), loaded */
  orthoOn = true;
  private orthoWas = true;
  /** the IGN's relief over France (I2, settings.earthIgnRelief): its heights on the levels from IGN_HZ0, and the levels
   *  finer than the global data's (z 15 … 17); switched: every tile taken again */
  reliefOn = true;
  private reliefWas = true;
  /** with the relief, its far levels' overground (I6, settings.earthIgnSilhouettes): up to HLOD_Z1 the IGN's surface —
   *  Paris's towers, the forests' tops — on the ground; switched: every tile taken again */
  hlodOn = true;
  private hlodWas = true;
  /** PLAN-LUXEMBOURG-AAA LU-8: update seasonal orthophoto selection (summer vs winter) from the game's UTC timestamp [ms].
   *  Offline zones store summer (`ortho_latest`) only so storage is not doubled; when `held` (offline) is active, stay on summer.
   *  Surgical invalidation: only Luxembourg-overlapping ortho slots (`this.ortho`) and colour-carrying relief levels
   *  (`GIBS_Z1 < z <= IMG_Z1`, i.e. z 9–14) are invalidated; global relief (z 2–8), high-res relief (z 15–17), and non-Luxembourg
   *  tiles stay cached and untouched. */
  setSeason(utcMs: number): void {
    const offlineHeld = !!this.held && (typeof navigator === "undefined" || !navigator.onLine);
    const changed = setLuxWinter(!offlineHeld && isLuxWinterDate(new Date(utcMs)));
    if (!changed) return;
    // (the zoom's windows: taken again whole)
    this.dropZoomed();
    // 1. Ortho levels (z 15–18): invalidate only slots & in-flight requests overlapping LUX_BOX
    for (const [key, ctl] of this.orthoInflight) {
      if (!keyOverlapsLux(key)) continue;
      ctl.abort();
      this.orthoInflight.delete(key);
      this.orthoAt.delete(key);
    }
    for (const key of this.orthoNone) if (keyOverlapsLux(key)) this.orthoNone.delete(key);
    for (const key of this.orthoRetry.keys()) if (keyOverlapsLux(key)) this.orthoRetry.delete(key);
    for (const O of this.ortho) {
      let touched = false;
      for (let i = 0; i < O.key.length; i++) {
        const k = O.key[i];
        const pk = O.pubKey[i];
        if ((k && keyOverlapsLux(k)) || (pk && keyOverlapsLux(pk))) {
          if (k) this.orthoLoaded = Math.max(0, this.orthoLoaded - 1);
          O.key[i] = null;
          O.pubKey[i] = null;
          touched = true;
        }
      }
      if (touched) O.valid = null;
    }
    this.pages.drop((j) => j.slot[0] === "o" && tileOverlapsLux(j.z, j.x, j.y));

    // 2. Colour-carrying relief levels (z 9–14): invalidate only Luxembourg-overlapping tiles, never wiping the full relief cache
    for (const [key, ctl] of this.inflight) {
      if (!isLuxColorReliefKey(key)) continue;
      ctl.abort();
      this.inflight.delete(key);
      this.loadAt.delete(key);
      this.aheadLoads.delete(key);
    }
    for (const [key, r] of this.refining) {
      if (!isLuxColorReliefKey(key)) continue;
      r.ctl.abort();
      this.refining.delete(key);
    }
    for (const key of this.cache.keys()) if (isLuxColorReliefKey(key)) this.cache.delete(key);
    for (const key of this.standInKeys) if (isLuxColorReliefKey(key)) this.standInKeys.delete(key);
    for (const key of this.failures.keys()) if (isLuxColorReliefKey(key)) this.failures.delete(key);
    for (const L of this.levels) {
      if (L.z <= GIBS_Z1 || L.z > IMG_Z1) continue;
      let touched = false;
      for (let i = 0; i < L.key.length; i++) {
        const k = L.key[i];
        const pk = L.pubKey[i];
        if ((k && keyOverlapsLux(k)) || (pk && keyOverlapsLux(pk))) {
          L.key[i] = null;
          L.pubKey[i] = null;
          touched = true;
        }
      }
      if (touched && L.valid) L.stale = true;
    }
    this.pages.drop((j) => j.slot[0] !== "o" && j.z > GIBS_Z1 && j.z <= IMG_Z1 && tileOverlapsLux(j.z, j.x, j.y));
  }
  /** the national source under the camera (I7: "ign", "swisstopo"; null none) — its credit shown while its tiles are */
  nationalAt: NationalSource["id"] | null = null;
  /** the boxes of the national sources near the camera, as one (nationalBoxNear; null: none) — the tracer's */
  nationalBox: NationalSource["box"] | null = null;
  /** the same, of the sources with orthophotos (the tracer's photographs' box) */
  photoBox: NationalSource["box"] | null = null;
  /** the finest levels the offline zones hold with the camera at a place [°] (main.ts: offline only — system/zones.ts
   *  zoneLevelsAt —; null: online, or out of every zone, the automatic cache's chance): none finer asked there, each
   *  request would fail */
  held: ((latDeg: number, lonDeg: number) => { reliefZ1: number; orthoZ1: number } | null) | null = null;
  private ortho: OrthoLevel[] = [];
  private orthoInflight = new Map<string, AbortController>();
  private orthoNone = new Set<string>();
  /** (the network audit, 6 Nov 2026) the orthophotos refused or timed out, asked again while in the window: their tries and
   *  when next (2, 4, 8 s) — a failure had left its tile on the coarser photographs for as long as it stayed in view */
  private orthoRetry = new Map<string, { n: number; at: number }>();
  /** each orthophoto load's level and place in its window's coordinates (dropUnwanted) */
  private orthoAt = new Map<string, [OrthoLevel, number, number]>();
  orthoLoaded = 0;
  /** (L7b's prototype, settings.orthoDelight) the orthophotos' cast shadows lifted on the levels from DELIGHT_Z; its tiles
   *  relit, left (by why), its worker's time, the last one's stats */
  delightOn = false;
  private delightWas = false;
  readonly delightStats = { done: 0, left: {} as Record<string, number>, ms: 0, last: null as DelightStats | null };
  private delightGate = new RateGate(DELIGHT_RATE);
  private delightQueue: (() => Promise<void>)[] = [];
  private delightRunning = 0;
  /** its tiles queued or under way */
  get delightPending(): number {
    return this.delightQueue.length + this.delightRunning;
  }

  /** where each level and orthophotos' level lives in the texture (tileLayout) */
  private layout: ReturnType<typeof tileLayout> = { levels: [], layers: 0 };
  /** the texture's bytes; those of the textures alive (an old one kept until the work submitted with it is done — setReach);
   *  the most they reached (T10: the peak budget beside the resident one) */
  textureBytes = 0;
  private liveBytes = 0;
  peakBytes = 0;

  /**
   * filtered: the tracer reads the imagery's filtered textures (the device takes them — ORTHO_TEXTURE_LIMIT): the relief's
   * texture then its heights alone (r32uint — T9c: half the bytes), the night's lights in the 1024² texture; else as before T9
   * (rg32uint, heights and packed imagery), the filtered textures 1 × 1 stand-ins
   */
  constructor(
    private device: GPUDevice,
    readonly filtered = false,
  ) {
    this.texture = this.makeTexture();
    this.imagery2k = this.makeImagery2k(1);
    onDepths.add(this.tellDepths);
    // (CM1: the network back — the failed tiles asked again at once, their count from zero)
    globalThis.addEventListener?.("online", () => {
      this.failures.clear();
      this.request(cx0(this.priorityLon), this.prioritySinLat);
    });
    this.orthoTexture = device.createTexture({
      size: filtered ? [ORTHO_CLIP, ORTHO_CLIP, IMG_1K_LAYERS] : [1, 1, IMG_1K_LAYERS],
      format: "rgba8unorm",
      viewFormats: ["rgba8unorm-srgb"],
      mipLevelCount: filtered ? ORTHO_MIPS : 1,
      // (no storage usage: it would forbid the sRGB view the tracer filters through — the mips drawn by a render pass)
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      label: "orthophotos",
    });
    if (filtered) this.liveBytes += ORTHO_BYTES;
    this.peakBytes = Math.max(this.peakBytes, this.liveBytes);
    const photos = (at: number, z: number, span: number): OrthoLevel => ({
      ...{ at, seen: null, z, n: 2 ** z, span, want: null, valid: null },
      key: new Array(span ** 2).fill(null),
      pubKey: new Array(span ** 2).fill(null),
      pubGen: new Uint16Array(span ** 2),
    });
    for (let k = 0; k < ORTHO_LEVELS; k++) this.ortho.push(photos(k, ORTHO_Z0 + k, ORTHO_SPAN));
    for (let k = 0; k < ZOOM_LAYERS; k++) this.zoomed.push(photos(ORTHO_LEVELS + k, ORTHO_Z1 - k, AIM_SPAN));
    for (let l = 0; l < LEVELS; l++) {
      const z = Z0 + l;
      const n = this.levelSpan(z);
      this.levels.push({
        z,
        n: 2 ** z,
        span: n,
        want: null,
        valid: null,
        key: new Array(n * n).fill(null),
        data: new Array(n * n).fill(null),
        col: new Array(n * n).fill(null),
        imgKey: new Array(n * n).fill(""),
        stale: false,
        pubKey: new Array(n * n).fill(null),
        pubData: new Array(n * n).fill(null),
        pubOwn: new Array(n * n).fill(null),
        pubEdges: new Array(n * n).fill(null),
        pubGen: new Uint16Array(n * n),
      });
    }
  }

  /** the 2048² imagery texture (its layers z FINE_Z … 14), or a 1 × 1 stand-in (side 1: the normal reach's) */
  private makeImagery2k(side: number, layers = IMG_2K_LAYERS) {
    return this.device.createTexture({
      size: [side, side, layers],
      format: "rgba8unorm",
      viewFormats: ["rgba8unorm-srgb"],
      mipLevelCount: side > 1 ? ORTHO_MIPS : 1,
      // (COPY_SRC: its layers carried over as the zoom's two come and go — zoomTexture)
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
      label: "imagery 2048",
    });
  }

  /** the zoom's two windows (photo-aim.ts), the finest first; empty without a zoom */
  private zoomed: OrthoLevel[] = [];
  /** the ground a narrow field shows (the renderer's, a new one at each reading), null: no zoom */
  photoAim: PhotoAim | null = null;
  private aimRead: PhotoAim | null = null;
  /** where the two windows stand, and where the last reading would have them */
  private place: PhotoPlace | null = null;
  private would: PhotoPlace | null = null;
  /** the 2048² texture's layers that are not the zoom's (0 at the normal reach); −1: the zoom has none yet */
  private zoomLayer0 = -1;
  private zoomMaking = false;
  /** (the device refused them once: not asked again) */
  private zoomRefused = false;
  private zoomTimer: ReturnType<typeof setTimeout> | null = null;
  /** (stats, the tests) the textures made for the zoom, its bytes now, its tiles loaded, the longest making [ms of the page] */
  readonly zoomStats = { made: 0, freed: 0, loaded: 0, moves: 0, makeMs: 0 };
  get zoomBytes() {
    return this.zoomLayer0 < 0 ? 0 : mipBytes(2 * ORTHO_CLIP, ZOOM_LAYERS);
  }

  /** The 2048² texture with the zoom's two layers, or without them any more: made beside the one in use, which is drawn from until the new one
   *  has all it had. */
  private zoomTexture(on: boolean) {
    if (this.zoomMaking || on === this.zoomLayer0 >= 0 || (on && this.zoomRefused) || !this.filtered || this.disposed) return;
    this.zoomMaking = true;
    const kept = this.span > SPAN ? IMG_2K_LAYERS : 0,
      bytes = mipBytes(2 * ORTHO_CLIP, kept + (on ? ZOOM_LAYERS : 0));
    const t0 = performance.now();
    this.device.pushErrorScope?.("out-of-memory");
    const made = on || kept ? this.makeImagery2k(2 * ORTHO_CLIP, kept + (on ? ZOOM_LAYERS : 0)) : this.makeImagery2k(1);
    const spent = performance.now() - t0;
    const old = this.imagery2k;
    void (this.device.popErrorScope?.() ?? Promise.resolve(null)).then((e) => {
      const swap = () => {
        this.zoomMaking = false;
        // (refused; or the reach changed meanwhile, the texture another: this one dropped, asked again at the next image if it is still wanted)
        if (e || this.disposed || this.imagery2k !== old) {
          made.destroy();
          if (e && on) {
            this.zoomRefused = true;
            console.warn(
              `Ground photographs under a zoom: no room for their ${2 * ORTHO_CLIP}² layers (${e.message}) — drawn as without them`,
            );
          }
          return;
        }
        // (the pages written since have their mips made first: gathered for the old texture)
        if (!this.mips.empty) this.flushMips();
        if (!this.mips.empty) return void setTimeout(swap, 50);
        const t1 = performance.now();
        if (kept) {
          const enc = this.device.createCommandEncoder({ label: "imagery 2048 copy" });
          for (let m = 0; m < ORTHO_MIPS; m++)
            enc.copyTextureToTexture({ texture: old, mipLevel: m }, { texture: made, mipLevel: m }, [
              (2 * ORTHO_CLIP) >> m,
              (2 * ORTHO_CLIP) >> m,
              kept,
            ]);
          this.device.queue.submit([enc.finish()]);
        }
        this.imagery2k = made;
        this.zoomLayer0 = on ? kept : -1;
        if (on) this.zoomStats.made++;
        else this.zoomStats.freed++;
        this.dropZoomed();
        const was = old.width > 1 ? mipBytes(old.width, old.depthOrArrayLayers) : 0;
        this.liveBytes += made.width > 1 ? bytes : 0;
        this.peakBytes = Math.max(this.peakBytes, this.liveBytes);
        void this.device.queue.onSubmittedWorkDone().then(() => {
          old.destroy();
          this.liveBytes -= was;
        });
        this.zoomStats.makeMs = Math.max(this.zoomStats.makeMs, spent, performance.now() - t1);
      };
      swap();
    });
  }
  /** the two windows emptied: their loads given up, nothing of them drawn */
  private dropZoomed() {
    for (const O of this.zoomed) {
      for (const [key, at] of this.orthoAt)
        if (at[0] === O) {
          this.orthoInflight.get(key)?.abort();
          this.orthoInflight.delete(key);
          this.orthoAt.delete(key);
        }
      O.want = O.valid = O.seen = null;
      O.key.fill(null);
      O.pubKey.fill(null);
    }
    this.pages.drop((j) => this.zoomed.some((O) => j.slot.startsWith(`o${O.at}/`)));
    this.place = this.would = null;
    this.aimRead = null;
  }

  /** The zoom's two windows each frame: where the last reading puts them, kept (their photographs too) a minute after the zoom. */
  private aimPhotos(pixAngle: number, zMax: number) {
    const aim = this.orthoOn && this.filtered ? this.photoAim : null;
    if (!aim) {
      // (the zoom over: nothing of them drawn, nothing asked; zoomed again at once, they are there)
      if (this.aimRead) for (const O of this.zoomed) O.seen = null;
      this.aimRead = null;
      this.would = null;
      if (this.zoomLayer0 >= 0) this.zoomTimer ??= setTimeout(() => this.zoomOver(), ZOOM_KEPT_MS);
      return;
    }
    if (this.zoomTimer !== null) clearTimeout(this.zoomTimer);
    this.zoomTimer = null;
    if (aim === this.aimRead) return;
    this.aimRead = aim;
    const near = (z: number) => this.ortho[z - ORTHO_Z0]?.want ?? null;
    const deg = 180 / Math.PI;
    const top = (lat: number, lon: number) => {
      const s = sourceAt(NATIONAL, lat * deg, lon * deg);
      return s?.orthoUrl ? Math.min(s.orthoZ1 ?? ORTHO_Z1, ORTHO_Z1) : 0;
    };
    const to = photoPlace(aim, pixAngle, this.place, near, top, zMax);
    const settled = samePlace(to, this.would);
    this.would = to;
    if (to && this.zoomLayer0 < 0) this.zoomTexture(true);
    if (this.zoomLayer0 < 0) return;
    if (to !== this.place && settled) {
      if (to) this.zoomStats.moves++;
      this.place = to;
      this.zoomed.forEach((O, k) => this.aimWindow(O, to ? to.z - k : O.z, to && (k ? to.wide : to.fine)));
    }
    for (const O of this.zoomed) O.seen = this.place && O.want ? tilesSeen(aim, O.z, O.want) : null;
  }
  private zoomOver() {
    this.zoomTimer = null;
    if (!this.photoAim) this.zoomTexture(false);
  }
  /** one of the two sent to a level and a window: what it held there stays; its other places are blanked, then drawn as their tiles come */
  private aimWindow(O: OrthoLevel, z: number, want: Rect | null) {
    if (z !== O.z || !want) {
      this.pages.drop((j) => j.slot.startsWith(`o${O.at}/`));
      O.key.fill(null);
      O.pubKey.fill(null);
      O.valid = null;
      O.z = z;
      O.n = 2 ** z;
    }
    O.want = want;
    if (!want) return;
    O.valid = intersect(O.valid, want);
    for (let y = want.y0; y < want.y1; y++)
      for (let x = want.x0; x < want.x1; x++) {
        // (its own tile there, or come and waiting to be written: left)
        const s = orthoSlot(O.span, x, y),
          key = this.orthoKey(O, x, y);
        if (O.pubKey[s] !== key && O.key[s] !== key) this.queuePhoto(O, x, y, null);
      }
    this.orthoComplete(O);
  }
  /** The zoom's windows' place for the tracer (gpu-tables.ts TABLE_PHOTO_ZOOM), as orthoParams' levels; `finest`: the first one's level, 0: none */
  zoomParams(): { f: Float32Array<ArrayBuffer>; finest: number } {
    const f = new Float32Array(ZOOM_PARAM_VEC4S * 4);
    if (!this.photoAim || !this.place || this.zoomLayer0 < 0) return { f, finest: 0 };
    this.zoomed.forEach((O, k) => this.photoParams(f, 12 * k, O, this.zoomLayer0 + k));
    return { f, finest: this.zoomed[0]!.z };
  }

  private makeTexture() {
    // (the relief's levels — tileLayout)
    this.layout = tileLayout(
      this.clip,
      Array.from({ length: LEVELS }, (_, l) => TILE * this.levelSpan(Z0 + l)),
    );
    const t = this.device.createTexture({
      size: [this.clip, this.clip, this.layout.layers],
      format: this.filtered ? "r32uint" : "rg32uint",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      label: "earth tiles",
    });
    this.textureBytes = this.clip * this.clip * this.layout.layers * (this.filtered ? 4 : 8);
    this.liveBytes += this.textureBytes;
    this.peakBytes = Math.max(this.peakBytes, this.liveBytes);
    return t;
  }

  /**
   * The detail's reach (TILE_REACH): the fine levels' windows' tiles a side — another one, the texture made again (the
   * old one destroyed once the work submitted with it is done) and every level drawn anew, its tiles from the cache or
   * loaded again —, the tiles kept past them, the ring loaded ahead. A texture the device cannot hold (out of memory:
   * an iPad's 256 MiB — the 2048² texture 224 MiB since T10, 416 MiB before) falls back to 4 tiles, and stays there.
   */
  setReach(r: { span: number; cache: number; ring: number }) {
    this.cacheTiles = r.cache;
    this.ring = r.ring;
    while (this.cache.size > this.cacheTiles) {
      this.cache.delete(this.cache.keys().next().value!);
      this.cacheEpoch++;
    }
    const span = Math.min(r.span, this.spanMax);
    if (span === this.span) return;
    this.clear();
    this.dropZoomed();
    this.zoomLayer0 = -1;
    this.span = span;
    const old = this.texture;
    const old2k = this.imagery2k;
    // (the old texture's own bytes — not the orthophotos' texture's, alive throughout)
    const oldBytes = this.textureBytes;
    this.device.pushErrorScope?.("out-of-memory");
    this.texture = this.makeTexture();
    // (the 2048² imagery for the fine levels' 8-tile windows — T9b —, a stand-in at the normal reach)
    const big = span > SPAN && this.filtered;
    this.imagery2k = this.makeImagery2k(big ? 2 * ORTHO_CLIP : 1);
    const imgBytes = big ? IMG_2K_BYTES : 0;
    this.liveBytes += imgBytes;
    this.peakBytes = Math.max(this.peakBytes, this.liveBytes);
    void this.device.popErrorScope?.().then((e) => {
      if (!e || this.span === SPAN) return;
      console.warn(`Terrain tiles: the ${this.clip}² texture refused (${e.message}) — the detail's reach kept at ${SPAN} tiles`);
      this.spanMax = SPAN;
      this.setReach({ span: SPAN, cache: this.cacheTiles, ring: this.ring });
    });
    const old2kBytes = old2k.width > 1 ? mipBytes(old2k.width, old2k.depthOrArrayLayers) : 0;
    void this.device.queue.onSubmittedWorkDone().then(() => {
      old.destroy();
      old2k.destroy();
      this.liveBytes -= oldBytes + old2kBytes;
    });
    // (the orthophotos' z 15–16 in 8-tile windows of the 2048² texture at a far reach — T8e —, 4-tile ones of the 1024² else)
    for (const [k, O] of this.ortho.entries()) {
      O.span = big && k < ORTHO_BIG_LEVELS ? ORTHO_SPAN_BIG : ORTHO_SPAN;
      O.key = new Array(O.span ** 2).fill(null);
      O.pubKey = new Array(O.span ** 2).fill(null);
      O.pubGen = new Uint16Array(O.span ** 2);
      O.valid = null;
      O.want = null;
    }
    for (const L of this.levels) {
      L.span = this.levelSpan(L.z);
      L.key = new Array(L.span * L.span).fill(null);
      L.data = new Array(L.span * L.span).fill(null);
      L.col = new Array(L.span * L.span).fill(null);
      L.imgKey = new Array(L.span * L.span).fill("");
      L.pubKey = new Array(L.span * L.span).fill(null);
      L.pubData = new Array(L.span * L.span).fill(null);
      L.pubOwn = new Array(L.span * L.span).fill(null);
      L.pubEdges = new Array(L.span * L.span).fill(null);
      L.pubGen = new Uint16Array(L.span * L.span);
    }
    // (J2-1: the pages waiting and the mips gathered were for the textures just replaced)
    this.pages.drop();
    this.mips.clear();
    this.stamp++;
    this.logChange(-1, null, null);
    this.onResize?.();
  }

  /** a tile's slot in its level's window (x mod span, y mod span) */
  private slotOf(L: Level, x: number, y: number) {
    const n = L.span;
    return (((y % n) + n) % n) * n + (((x % n) + n) % n);
  }

  /** a level wanted whose halo is loaded ahead and whose tiles are kept as its window leaves them */
  private ringLevel(L: Level) {
    return !!this.ring && !!L.want;
  }

  /** when the halo is looked over next [ms] (request) */
  private haloAt = 0;
  /** J2 (the peaks — FICHE-J2-pointes): the halo's look under way — its levels looked over HALO_SLICE_MS at a time, in as many images
   *  as it takes, the candidates gathered, their loads started once every level is looked over (the same order as in one go: by ring
   *  past the windows' edges, the finer first in one, the nearest) — measured whole: 1.6–2.7 ms an image, four times a second */
  private haloScan: { i: number; halo: [Level, number, number, number][]; lonT: number; sinLat: number } | null = null;
  /** the halo's slice [ms] (HALO_SLICE_MS; the tests: Infinity — one request looks it all over) */
  haloSliceMs = HALO_SLICE_MS;
  /**
   * (PLAN-RENDU-VIDEO-AAA RV8, 4 Dec 2026) a film is captured (the renderer sets it — `film && filmUnbounded`): no image's budget for
   * the page's thread — the loads started and the pages published as they come, all of them —, a film keeping no cadence: its
   * frames waited for pages held to 1.5 ms of publication an image while each image cost 100+ ms (studio-rv8, Luxembourg-ville)
   */
  film = false;
  /** a measure's lever (studio-rv8 `RV8_TILES=bounded`): false keeps the game's budgets during a film — the old path, the witness */
  filmUnbounded = true;
  /** each level's halo found whole in memory (its window, its ring, the cache's epoch and the sources' generation then): not looked
   *  over again until one of them changes */
  private haloWhole = new Map<Level, string>();
  /** bumped at every tile dropped from the cache (haloWhole) */
  private cacheEpoch = 0;
  /**
   * J2 (the peaks): the tiles' budget of the page's thread an image (earth-pages.ts FrameBudget — TILE_FRAME_MS): begun at the
   * publication, spent by it, by the loads started (`startOk`/`started`: the anchors' first — the flown craft's ground —, then the
   * windows' by their order — the camera's tile first —, the orthophotos', the halo's) and the halo's look; a start that does not fit
   * waits for the next image (`requestLater` should none come).
   */
  readonly frame = new FrameBudget();
  /** the image of the last request (FrameBudget.image): an arrival's asked again at most once an image (`requestSoon`) */
  private reqImage = -1;
  /** when the windows were last looked over (requestNow) [ms] — a diagnosis (pendingWhy) */
  private reqNowAt = Number.NEGATIVE_INFINITY;
  private reqTimer: ReturnType<typeof setTimeout> | null = null;
  /** the motion's direction on the tiles' plane (unit; null still): the halo led along it (update) */
  private leadDir: [number, number] | null = null;
  /**
   * A tile's distance from the lead point (the camera led along its motion), in its own level's tiles — so every level's
   * rings come in turn, the coarse levels' far relief as early as the fine ones' near detail —, counted (1 − HALO_LEAD) as far
   * ahead, (1 + HALO_LEAD) behind.
   */
  private cost(L: Level, x: number, y: number, cx: number, cy: number) {
    let dx = x + 0.5 - cx;
    dx -= Math.round(dx / L.n) * L.n;
    const dy = y + 0.5 - cy;
    const d = Math.hypot(dx, dy);
    const u = this.leadDir;
    return u && d > 1e-9 ? d * (1 - (HALO_LEAD * (dx * u[0] + dy * u[1])) / d) : d;
  }

  /** a tile kept past the windows (past cacheTiles, the farthest behind dropped — cost) */
  private keep(key: string, h: Float32Array, col: Uint32Array | null) {
    this.anchorSeen(key, h);
    if (!this.cacheTiles) return;
    const was = this.cache.get(key);
    this.cache.delete(key);
    const [z, x, y] = was ? [was.z, was.x, was.y] : (key.split("/").map(Number) as [number, number, number]);
    this.cache.set(key, { h, col: col ?? was?.col ?? null, z, x, y });
    // (J2-2, the main thread's peaks at the arrivals: the farthest dropped CACHE_SLACK at a time, in one pass over the cache — one
    // by one, each a pass over its 320–640 keys parsed again, a window's shift had spent milliseconds in an image)
    if (this.cache.size > this.cacheTiles + CACHE_SLACK) this.trimCache(this.cacheTiles);
  }
  /** the cache brought down to `to` tiles, the farthest from the loads' centre dropped (cost) — one pass */
  private trimCache(to: number) {
    const k0 = this.pubProbe ? performance.now() : 0;
    const lonT = cx0(this.priorityLon);
    const cy: number[] = [];
    const all: [string, number][] = [];
    for (const [k, e] of this.cache) {
      const L = this.levels[e.z - Z0];
      if (!L) {
        all.push([k, Infinity]);
        continue;
      }
      cy[e.z] ??= mercY(this.prioritySinLat, L.n);
      all.push([k, this.cost(L, e.x, e.y, lonT * L.n, cy[e.z]!)]);
    }
    all.sort((a, b) => b[1] - a[1]);
    for (let i = 0; i < all.length - to; i++) this.cache.delete(all[i]![0]);
    this.cacheEpoch++;
    if (this.pubProbe) this.pubNow.keepMs += performance.now() - k0;
  }

  /** the tiles kept in memory past the windows (the detail's reach: the left ones, the ring loaded ahead) */
  get kept() {
    return this.cache.size;
  }

  /** the tiles wanted and not yet in — their national source's heights included (refine) */
  /** whether any tile is pending — `pending > 0`, stopped at the first: the frame's checks (renderer.earthSettled, the governor's
   *  calibration) asked the whole count, a string key built for every wanted tile, several times an image (14 Nov 2026, J0's profile) */
  get anyPending(): boolean {
    for (const [key, r] of this.refining) if (!r.surface && r.L.key[this.slotOf(r.L, r.x, r.y)] === key) return true;
    for (const L of this.levels) {
      if (!L.want) continue;
      for (let y = L.want.y0; y < L.want.y1; y++) for (let x = L.want.x0; x < L.want.x1; x++) if (this.waiting(L, x, y)) return true;
    }
    return this.groups.size > 0 || this.pages.count((j) => j.slot[0] !== "o") > 0;
  }
  get pending() {
    let k = 0;
    // (the far silhouettes' second pass not counted: the tile's IGN ground is in — the waits for the ground, the e2e's too, not
    // held for an enrichment that comes last on purpose)
    for (const [key, r] of this.refining) if (!r.surface && r.L.key[this.slotOf(r.L, r.x, r.y)] === key) k++;
    for (const L of this.levels) {
      if (!L.want) continue;
      for (let y = L.want.y0; y < L.want.y1; y++) for (let x = L.want.x0; x < L.want.x1; x++) if (this.waiting(L, x, y)) k++;
    }
    // (in, held for their neighbours')
    for (const g of this.groups.values()) k += g.tiles.length;
    // (J2-1: in, not yet published — queued for an image's publication)
    return k + this.pages.count((j) => j.slot[0] !== "o");
  }
  /** (a diagnosis — the promo director's data waits, PLAN-VIDEOS-PROMO PV3) the tiles `pending` counts, each said with what it waits
   *  for: « refine » its national heights, « load » its load (« in flight », « queued », « failed n× »: retried), « page » its
   *  publication; `max` of them */
  pendingWhy(max = 12): string[] {
    const out: string[] = [];
    // (what holds a tile kept in memory off its slot: the windows not looked over — the image's budget refused the request —, or its
    // level skipped as drawn whole; said once, first — the lowlevel clip's 8 z 11 tiles « in memory, not placed » for 60 s, 2 Dec 2026)
    const F = this.frame,
      now = performance.now();
    const lv = this.levels
      .filter((L) => L.want && !same(L.valid, L.want))
      .map((L) => `z${L.z}`)
      .join(",");
    const whole = this.levels.filter((L) => L.want && same(L.valid, L.want) && !L.stale).map((L) => `z${L.z}`);
    const kept: string[] = [];
    for (const L of this.levels) {
      if (!L.want) continue;
      for (let y = L.want.y0; y < L.want.y1; y++)
        for (let x = L.want.x0; x < L.want.x1; x++) {
          const key = this.keyOf(L, x, y);
          if (!this.waiting(L, x, y) || this.inflight.has(key) || !this.cache.has(key)) continue;
          const s = this.slotOf(L, x, y);
          if (kept.length < 2)
            kept.push(
              `${key}: slot ${L.key[s] ?? "∅"} pub ${L.pubKey[s] ?? "∅"}${same(L.valid, L.want) ? " (level drawn whole)" : ""}${L.stale ? " (stale)" : ""}`,
            );
        }
    }
    if (kept.length)
      out.push(
        `state: windows looked over ${((now - this.reqNowAt) / 1000).toFixed(1)} s ago, budget ${F.spent.toFixed(2)}/${F.limit} ms (a start ${F.estHi.toFixed(2)} ms, starved ${F.starved}, refused ${F.refusedAll}), levels not whole ${lv || "—"}, whole ${whole.join(",") || "—"}; ${kept.join("; ")}`,
      );
    for (const [key, r] of this.refining)
      if (!r.surface && r.L.key[this.slotOf(r.L, r.x, r.y)] === key)
        out.push(`refine ${key} (${r.step}, ${((now - r.since) / 1000).toFixed(1)} s)${r.ctl.signal.aborted ? " (aborted)" : ""}`);
    for (const L of this.levels) {
      if (!L.want) continue;
      for (let y = L.want.y0; y < L.want.y1; y++)
        for (let x = L.want.x0; x < L.want.x1; x++) {
          if (!this.waiting(L, x, y)) continue;
          const key = this.keyOf(L, x, y);
          out.push(`load ${key} (${this.inflight.has(key) ? "in flight" : this.cache.has(key) ? "in memory, not placed" : "queued"})`);
        }
    }
    for (const j of this.pages.list((j) => j.slot[0] !== "o")) out.push(`page ${j.z}/${j.x}/${j.y}`);
    return out.length > max ? [...out.slice(0, max), `… ${out.length - max} more`] : out;
  }
  /** the orthophotos' tiles wanted and not yet in */
  get orthoPending() {
    let k = 0;
    for (const O of this.ortho) {
      if (!O.want) continue;
      for (let y = O.want.y0; y < O.want.y1; y++)
        for (let x = O.want.x0; x < O.want.x1; x++) if (O.key[orthoSlot(O.span, x, y)] !== this.orthoKey(O, x, y)) k++;
    }
    return k + this.pages.count((j) => j.slot[0] === "o");
  }
  /** the finest orthophotos' level drawn (0: none) */
  get orthoFinest() {
    let z = 0;
    for (const O of this.ortho) if (O.valid) z = O.z;
    return z;
  }
  /** CM3: the coarse levels (z ≤ zMax) wanted round the camera — at least one — each drawn round it (its valid rectangle holds
   *  the camera's tile: T8i draws a level out from there as its tiles come; its far edges may still come): the ground of a first
   *  image (the entry's veil waits for it). Their whole windows had held a veil 12 s on a cold Edwards. */
  coarseReady(zMax = 10): boolean {
    let any = false;
    for (const L of this.levels) {
      if (L.z > zMax || !L.want) continue;
      any = true;
      if (!L.valid) return false;
    }
    return any;
  }
  /** the finest level drawn */
  get finest() {
    let z = 0;
    for (const L of this.levels) if (L.valid) z = L.z;
    return z;
  }

  /** A wanted tile not in its slot and not failed: on its way. A failed one — its load refused, asked again later (failures, until its
   *  first success) — is counted as failed (`failed`, the pill's « … failed »), not as coming: counted as coming, a tile the network
   *  never gives — offline, a source down, an e2e's blocked hosts — held `earthSettled` false for good, and with it a photograph's or an
   *  offline render's settled frame and the calibration (character e2e on the Earth, 240 s, 15 Nov 2026) */
  private waiting(L: Level, x: number, y: number): boolean {
    const key = this.keyOf(L, x, y);
    return L.key[this.slotOf(L, x, y)] !== key && !this.failures.has(key);
  }

  private keyOf(L: Level, x: number, y: number) {
    return `${L.z}/${((x % L.n) + L.n) % L.n}/${y}`;
  }

  private setValid(L: Level, r: Rect | null) {
    if (same(L.valid, r)) return;
    this.logChange(L.z, L.valid, r);
    L.valid = r;
    if (r) for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) this.arrivals.mark(this.keyOf(L, x, y), "drawn");
    this.stamp++;
    this.onChange?.();
  }

  /** let go (dispose): no request any more — a retry's timer, an arrival's — and every pending chain's generation stale */
  private disposed = false;
  /** The tiles let go for good (a test's end; a renderer dropping them): every load aborted, the crafts' ground's too, every timer's
   *  chain left without a request — a refused tile's retry, an imagery's later try fired seconds after and asked the network from
   *  whatever ran then (the full test suite's later files, 13 Nov 2026) */
  dispose() {
    this.disposed = true;
    onDepths.delete(this.tellDepths);
    this.gen++;
    this.streetBook.clear();
    if (this.reqTimer !== null) clearTimeout(this.reqTimer);
    this.reqTimer = null;
    if (this.zoomTimer !== null) clearTimeout(this.zoomTimer);
    this.zoomTimer = null;
    this.clear();
    for (const c of this.inflight.values()) c.abort();
    this.inflight.clear();
    for (const r of this.refining.values()) r.ctl.abort();
  }
  /** Drops every level (the Earth far, or the tiles switched off). */
  clear() {
    // (J2-2: the crafts' ground's loads kept — the camera far, the ground under a craft still its own)
    for (const [k, c] of [...this.inflight]) {
      if (this.anchorTiles.has(k)) continue;
      c.abort();
      this.inflight.delete(k);
    }
    for (const k of [...this.loadAt.keys()]) if (!this.anchorTiles.has(k)) this.loadAt.delete(k);
    for (const k of [...this.aheadLoads]) if (!this.anchorTiles.has(k)) this.aheadLoads.delete(k);
    for (const [k, r] of this.refining) if (!this.anchorTiles.has(k)) r.ctl.abort();
    for (const L of this.levels) {
      L.want = null;
      this.setValid(L, null);
    }
    this.haloScan = null;
    this.clearOrtho();
  }

  private clearOrtho() {
    for (const c of this.orthoInflight.values()) c.abort();
    this.orthoInflight.clear();
    this.orthoAt.clear();
    this.orthoRetry.clear();
    for (const O of this.ortho) {
      O.want = null;
      O.valid = null;
    }
    this.photoAim = null;
    this.dropZoomed();
  }

  /**
   * Follows the camera: c, on the Earth's axes [its equatorial radii] (float64); pixAngle, a pixel's angle [rad] —
   * the levels wanted, those finer than the ground's footprint under the camera left as they are.
   */
  private priorityLon = 0;
  private prioritySinLat = 0;
  update(c: Vec3 | null, pixAngle: number, lead: Vec3 = [0, 0, 0], gaze: Vec3 = [0, 0, 0], agl?: number) {
    swGateCheck();
    // (J2-0: the leak probe holds the windows as they are — leakProbe)
    if (this.probe) return;
    // (the orthophotos switched: the relief's tiles' imagery taken again — over France the IGN's or EOX's —, the tiles
    // kept past the windows dropped. The tiles drawn stay drawn until each is in again: dropped at once, the ground fell
    // back to the global map's — at Chamonix the valley filled, a jet flying 450 m over its floor hundreds of metres in
    // the ground, flung out by its gear at Mach 40 and burnt)
    if (this.orthoOn !== this.orthoWas || this.reliefOn !== this.reliefWas || this.hlodOn !== this.hlodWas) {
      this.orthoWas = this.orthoOn;
      this.reliefWas = this.reliefOn;
      this.hlodWas = this.hlodOn;
      this.gen++;
      this.streetBook.clear();
      for (const c of this.inflight.values()) c.abort();
      this.inflight.clear();
      this.loadAt.clear();
      this.aheadLoads.clear();
      for (const r of this.refining.values()) r.ctl.abort();
      this.cache.clear();
      this.cacheEpoch++;
      this.standInKeys.clear();
      this.failures.clear();
      for (const L of this.levels) {
        L.key.fill(null);
        // (J2-1: the pages too — drawn until each is in again and published; those queued were the old sources')
        L.pubKey.fill(null);
        L.stale = !!L.valid;
      }
      // (the orthophotos' keys kept — clearOrtho —: their pages queued kept too, published as they were)
      this.pages.drop((j) => j.slot[0] !== "o");
      this.clearOrtho();
    }
    // (L7b's prototype switched: the orthophotos alone taken again — relit, or as they come)
    if (this.delightOn !== this.delightWas) {
      this.delightWas = this.delightOn;
      this.delightQueue.length = 0;
      for (const O of this.ortho)
        if (O.z >= DELIGHT_Z) {
          O.key.fill(null);
          O.pubKey.fill(null);
        }
      this.pages.drop((j) => j.slot[0] === "o" && j.z >= DELIGHT_Z);
      this.clearOrtho();
    }
    if (!c) return this.clear();
    // (the camera's geodetic place: the tracer reads the tiles at the geodetic latitude)
    const g = cartToGeodetic(1, WGS84_F, c);
    this.lon = g.lon;
    this.sinLat = Math.sin(g.lat);
    const cosLat = Math.sqrt(Math.max(1 - this.sinLat * this.sinLat, 1e-6));
    const alt = Math.max(g.h * R, 1);
    // (the finest level the nearest ground needs: its texel within the pixel's footprint there)
    const zNeed = Math.min(Math.ceil(Math.log2((TAU * R * cosLat) / (TILE * Math.max(alt * pixAngle, 0.5)))), ZG1);
    if (zNeed < Z0) return this.clear();
    // (finer, the IGN's relief alone — in France, on: by the height over the ground, as the orthophotos —; else none)
    const latD = (g.lat * 180) / Math.PI,
      lonD = (g.lon * 180) / Math.PI;
    this.nationalBox = nationalBoxNear(latD, lonD);
    // (the tracer's: where the relief's levels' imagery is a photograph — the sources with orthophotos only)
    this.photoBox = nationalBoxNear(latD, lonD, true);
    const B = this.nationalBox ?? NO_BOX;
    const inNational = latD > B.south - 0.1 && latD < B.north + 0.1 && lonD > B.west - 0.1 && lonD < B.east + 0.1;
    // (the source under the camera: its credit on screen — main.ts)
    this.nationalAt = sourceAt(NATIONAL, latD, lonD)?.id ?? null;
    // (offline within a zone, its levels there at most)
    const held = this.held?.(latD, lonD) ?? null;
    const zFine =
      this.reliefOn && inNational
        ? Math.min(Math.ceil(Math.log2((TAU * R * cosLat) / (TILE * Math.max((agl ?? alt) * pixAngle, 0.5)))), Z1, held?.reliefZ1 ?? Z1)
        : ZG1;
    // (each window centred ahead where the view looks — gaze: its offset, Earth-fixed —, by up to a tile and a quarter
    // of its own level: what is seen ahead gets the finest heights and imagery, the ground behind the view less)
    const gc = cartToGeodetic(1, WGS84_F, c.map((v, i) => v + gaze[i]!) as Vec3);
    const gLonT = gc.lon / TAU + 0.5,
      gSinLat = Math.sin(gc.lat);
    for (const L of this.levels) {
      if (L.z > ZG1 && L.z > zFine) {
        if (L.want) {
          L.want = null;
          this.setValid(L, null);
        }
        continue;
      }
      if (L.z <= ZG1 && L.z > zNeed) continue;
      const cx0 = (this.lon / TAU + 0.5) * L.n,
        cy0 = mercY(this.sinLat, L.n);
      const gx = gLonT * L.n - cx0,
        gy = mercY(gSinLat, L.n) - cy0;
      const gl = Math.hypot(gx, gy);
      // (by up to a tile and a quarter of a 4-tile window — half the window less three quarters of a tile)
      const most = L.span / 2 - 0.75;
      const k = gl > most ? most / gl : 1;
      const cx = cx0 + gx * k,
        cy = cy0 + gy * k;
      // (the window recentred once the camera is more than 0.8 of a tile off its middle — or across the
      // date line; at the poles' edges it stays clamped)
      const mid = L.span / 2;
      const x0 = Math.round(cx) - mid;
      const y0 = Math.min(Math.max(Math.round(cy) - mid, 0), L.n - L.span);
      let want = L.want;
      if (
        !want ||
        Math.abs(cx - (want.x0 + mid)) > 0.8 ||
        (y0 !== want.y0 && Math.abs(cy - (want.y0 + mid)) > 0.8) ||
        cameraOutX(want, cx0, L.n) ||
        (y0 !== want.y0 && cameraOutY(want, cy0))
      ) {
        want = { x0, y0, x1: x0 + L.span, y1: y0 + L.span };
      }
      if (!same(want, L.want)) {
        L.want = want;
        // (the part kept drawn; the slots the window leaves are about to be overwritten)
        this.setValid(L, intersect(L.valid, want));
        this.complete(L);
      }
    }
    // (the orthophotos by the height over the ground — in the Alps a camera 150 m up is 1 400 m over the ellipsoid)
    this.updateOrtho(agl ?? alt, pixAngle, cosLat, gLonT, gSinLat, held?.orthoZ1 ?? ORTHO_Z1);
    const ahead = cartToGeodetic(1, WGS84_F, c.map((v, i) => v + lead[i]!) as Vec3);
    this.priorityLon = ahead.lon;
    this.prioritySinLat = Math.sin(ahead.lat);
    // (the motion's direction on the tiles' plane — Mercator's: conformal, the same at every level)
    let ux = (ahead.lon - g.lon) / TAU;
    ux -= Math.round(ux);
    const uy = mercY(this.prioritySinLat, 1) - mercY(this.sinLat, 1);
    const ul = Math.hypot(ux, uy);
    this.leadDir = ul > 1e-12 ? [ux / ul, uy / ul] : null;
    this.dropUnwanted();
    this.request(cx0(this.priorityLon), this.prioritySinLat);
  }

  /**
   * (the network audit, 6 Nov 2026) What is in flight for tiles the windows have left — their answers were thrown away on
   * arrival (put draws only within the window), each holding a load's slot or a national one (the IGN's, the bottleneck —
   * its rate's gate) up to 15–30 s —: dropped, a tile beyond its window by more than one tile; one within the halo's ring kept
   * in memory instead, while it has room (a ring's level, a far reach). Four times a second.
   */
  private dropUnwanted() {
    const now = performance.now();
    if (now < this.dropAt) return;
    this.dropAt = now + 250;
    const near = (w: Rect | null, x: number, y: number, m: number) => !!w && x >= w.x0 - m && x < w.x1 + m && y >= w.y0 - m && y < w.y1 + m;
    for (const [key, ctl] of this.inflight) {
      const at = this.loadAt.get(key);
      if (!at || this.aheadLoads.has(key)) continue;
      const [L, x, y] = at;
      if (near(L.want, x, y, 1)) continue;
      if (this.ringLevel(L) && near(L.want, x, y, this.ring) && this.cache.size + this.aheadLoads.size < this.cacheTiles) {
        this.aheadLoads.add(key);
        this.dropped.kept++;
        continue;
      }
      // (out of the map first: its load's catch sees it cleared — no failure counted, no retry)
      this.inflight.delete(key);
      ctl.abort();
      this.dropped.loads++;
    }
    for (const [key, r] of this.refining) {
      if (
        r.ctl.signal.aborted ||
        near(r.L.want, r.x, r.y, 1) ||
        this.cache.has(key) ||
        this.aheadLoads.has(key) ||
        this.anchorTiles.has(key)
      )
        continue;
      r.ctl.abort();
      this.dropped.refines++;
    }
    for (const [key, ctl] of this.orthoInflight) {
      const at = this.orthoAt.get(key);
      if (!at || near(at[0].want, at[1], at[2], 1)) continue;
      this.orthoInflight.delete(key);
      ctl.abort();
      this.dropped.ortho++;
    }
  }

  /**
   * Starts the loads (T8j): the national levels' windows whole first (z 15 … 17: their heights' first step, before the IGN's),
   * then every level's tiles by their ring round the loads' centre — the camera led along its motion —, the finer first in a
   * ring, the nearest (cost) first: each level drawn from the centre out as its tiles come (T8i), the view filled at every
   * level at once; the windows whole, the halo round them into memory (ringLevel, TILE_REACH ring), while it has room.
   */
  private request(lonT: number, sinLat: number) {
    const r0 = performance.now();
    this.frame.tick(r0);
    this.reqImage = this.frame.image;
    // (J2, the peaks: no start would fit in what the image has left — its look over the windows not made either: at the next image)
    if (!this.startOk()) return;
    const s0 = this.frame.spent;
    try {
      this.requestNow(lonT, sinLat);
    } finally {
      const ms = performance.now() - r0;
      // (its own time — the windows looked over, the memory's tiles put — spent from the image's budget too; its starts and the halo's
      // look are already)
      this.frame.add(Math.max(ms - (this.frame.spent - s0), 0));
      if (this.pubProbe) {
        this.pubNow.reqMs += ms;
        this.pubNow.reqCalls++;
        if (ms > this.pubNow.reqMaxMs) this.pubNow.reqMaxMs = ms;
      }
    }
  }
  /** J2 (the peaks): an arrival's request — at once if none ran in this image, else at the next one (the frame's `update` asks each
   *  image; none coming — a still view converged —, a timer) */
  private requestSoon() {
    if (this.disposed) return;
    this.frame.tick(performance.now());
    if (this.reqImage === this.frame.image) return this.requestLater();
    this.request(cx0(this.priorityLon), this.prioritySinLat);
  }
  /** a request after TILE_FRAME_IDLE_MS unless one ran meanwhile (an image's `update`) — a start held for the budget, an arrival's */
  private requestLater() {
    if (this.reqTimer !== null) return;
    const was = this.reqImage;
    this.reqTimer = setTimeout(() => {
      this.reqTimer = null;
      if (this.reqImage === was) this.requestSoon();
    }, TILE_FRAME_IDLE_MS + 2);
  }
  /** J2 (the peaks): may a load start now — within the image's budget (FrameBudget)? Not: the next ones wait (requestLater) */
  private startOk(): boolean {
    if (this.film || this.frame.mayStart(performance.now())) return true;
    if (this.pubProbe) this.pubNow.refused++;
    this.requestLater();
    return false;
  }
  /** a load started at t0 [ms]: its cost spent from the image's budget */
  private started(t0: number) {
    this.frame.didStart(performance.now() - t0);
    if (this.pubProbe) this.pubNow.loads++;
  }
  private requestNow(lonT: number, sinLat: number) {
    const now = performance.now();
    this.reqNowAt = now;
    const todo: [Level, number, number, number, number][] = [];
    // (the levels holding stand-ins: looked over, their stand-ins asked again when due)
    const standInZ = new Set<number>();
    for (const k of this.standInKeys) standInZ.add(Number(k.slice(0, k.indexOf("/"))));
    for (const L of this.levels) {
      // (a window drawn whole: nothing to look for — not its tiles' keys made again each frame —, unless taken again)
      if (!L.want || (same(L.valid, L.want) && !L.stale && !standInZ.has(L.z))) continue;
      const cx = lonT * L.n,
        cy = mercY(sinLat, L.n);
      for (let y = L.want.y0; y < L.want.y1; y++) {
        for (let x = L.want.x0; x < L.want.x1; x++) {
          const key = this.keyOf(L, x, y);
          if (this.inflight.has(key)) continue;
          // (in — unless a stand-in, asked again when due, its national heights not on their way)
          if (L.key[this.slotOf(L, x, y)] === key && (!this.standInKeys.has(key) || this.refining.has(key))) continue;
          // (kept past the window — walked back to, or loaded ahead —: drawn at once)
          const kept = this.cache.get(key);
          if (kept) {
            this.cache.delete(key);
            this.cacheEpoch++;
            this.put(L.z, x, y, kept.h, kept.col);
            continue;
          }
          const f = this.failures.get(key);
          if (f && now < f.at) continue;
          // (its ring round the loads' centre's tile, in the level's tiles — J2-1, step A: or round the camera's own, the nearer)
          let rx = x - Math.floor(cx);
          rx -= Math.round(rx / L.n) * L.n;
          let qx = x - Math.floor(cx0(this.lon) * L.n);
          qx -= Math.round(qx / L.n) * L.n;
          const camRing = Math.max(Math.abs(qx), Math.abs(y - Math.floor(mercY(this.sinLat, L.n))));
          // (the national levels — z 15 … 17, small windows, the national heights' first step — whole in the first ring)
          // (the camera's own tile before every other — its ring −1 —: the ground under the camera never waits for the one ahead)
          const ring = camRing === 0 ? -1 : L.z > ZG1 ? 0 : Math.min(camRing, Math.max(Math.abs(rx), Math.abs(y - Math.floor(cy))));
          todo.push([L, x, y, this.cost(L, x, y, cx, cy), ring]);
        }
      }
    }
    // (the loads limited, not what memory holds: every level's kept tiles drawn at once; by ring — the finer first in one: the
    // ground near the eye fills most of the view, the coarsest levels a strip at the horizon —, the nearest first. Measured
    // (3 Nov 2026, tile-arrival in replay at 1 s): the view at 90 % of the detail it wants in 8 s — 26–32 s one level after the
    // other (T8h), 15 s by ring alone (the IGN's relief then whole at 31 s, 8 here))
    todo.sort((a, b) => a[4] - b[4] || b[0].z - a[0].z || a[3] - b[3]);
    const t1 = performance.now();
    // (J2, the peaks: the look over the windows spent before the starts are judged)
    this.frame.add(t1 - now);
    if (this.pubProbe) this.pubNow.reqScanMs += t1 - now;
    // (J2, the peaks: in that order under the image's budget — 8 at once measured 2.4–3.3 ms on the M1 Max, their fetch calls —, the
    // rest at the next image)
    for (const [L, x, y] of todo) {
      if (this.inflight.size >= MAX_INFLIGHT || !this.startOk()) break;
      const s0 = performance.now();
      void this.load(L, x, y);
      this.started(s0);
    }
    const t2 = this.pubProbe ? performance.now() : 0;
    if (this.pubProbe) this.pubNow.reqLoadMs += t2 - t1;
    this.requestOrtho(lonT, sinLat);
    if (this.pubProbe) this.pubNow.reqOrthoMs += performance.now() - t2;
    // (the windows whole: the halo — every level's rings round its window, out to TILE_REACH's ring — loaded ahead into
    // memory, half the loads at most, while the memory has room: the tiles the windows enter as the craft goes on drawn at
    // once, and kept by the Service Worker for the next flight)
    if (todo.length || !this.ring || this.inflight.size >= MAX_INFLIGHT / 2 || this.cache.size >= this.cacheTiles) return;
    // (nor while the windows' national heights are still coming: the halo's loads took their bandwidth — kerr-mini cold, the
    // IGN's far levels 118 s against 68 before it)
    for (const [key, r] of this.refining) if (r.L.key[this.slotOf(r.L, r.x, r.y)] === key) return;
    // (its thousands of candidates looked over four times a second at most — up to sixteen loads a second, every frame else —; J2, the
    // peaks: a slice an image, in an image with room for it)
    if (!this.haloScan && now < this.haloAt) return;
    if (this.frame.left(now) < Math.min(this.haloSliceMs, HALO_SLICE_MS)) return;
    const h0 = this.pubProbe ? performance.now() : 0;
    try {
      if (this.requestHalo(now)) this.haloAt = now + 250;
    } finally {
      if (this.pubProbe) this.pubNow.haloMs += performance.now() - h0;
    }
  }
  /** the halo's loads (request): every level's rings round its window, nearest first, into memory — looked over a slice an image
   *  (haloScan); true once its loads are started */
  private requestHalo(now: number): boolean {
    const R = this.ring;
    const scan = (this.haloScan ??= { i: 0, halo: [], lonT: cx0(this.priorityLon), sinLat: this.prioritySinLat });
    if (this.pubProbe) this.pubNow.haloLooks++;
    const t0 = performance.now();
    while (scan.i < this.levels.length) {
      // (a slice spent, levels left: the next image's)
      if (performance.now() - t0 > this.haloSliceMs) {
        this.frame.add(performance.now() - t0);
        return false;
      }
      const L = this.levels[scan.i++]!;
      const w = L.want;
      if (!w || !this.ringLevel(L)) continue;
      const sig = `${w.x0},${w.y0},${w.x1},${w.y1},${R},${this.cacheEpoch},${this.gen}`;
      if (this.haloWhole.get(L) === sig) continue;
      let whole = true;
      const cx = scan.lonT * L.n,
        cy = mercY(scan.sinLat, L.n);
      for (let y = Math.max(w.y0 - R, 0); y <= Math.min(w.y1 - 1 + R, L.n - 1); y++)
        for (let x = w.x0 - R; x <= w.x1 - 1 + R; x++) {
          if (inside(w, x, y)) continue;
          const key = this.keyOf(L, x, y);
          if (this.cache.has(key)) continue;
          whole = false;
          if (this.inflight.has(key)) continue;
          const f = this.failures.get(key);
          if (f && now < f.at) continue;
          // (its distance past its own window's edge — half its span off the lead point —: every level's first ring at once,
          // whatever its window's width; measured from the lead point, the fine levels' 8-tile windows put their rings behind
          // the coarse levels' and their next tiles came last — 5 Nov 2026)
          scan.halo.push([L, x, y, this.cost(L, x, y, cx, cy) - L.span / 2]);
        }
      if (whole) this.haloWhole.set(L, sig);
      else this.haloWhole.delete(L);
    }
    this.haloScan = null;
    const halo = scan.halo;
    // (by ring past the windows' edges, the finer first in one — as the windows' own loads: the ground near the eye fills most
    // of the view —, then the nearest)
    const ringOf = (c: number) => Math.floor(Math.max(c, 0));
    halo.sort((a, b) => ringOf(a[3]) - ringOf(b[3]) || b[0].z - a[0].z || a[3] - b[3]);
    this.frame.add(performance.now() - t0);
    for (const [L, x, y] of halo) {
      if (this.inflight.size >= MAX_INFLIGHT / 2 || this.cache.size + this.inflight.size >= this.cacheTiles) break;
      // (looked over images ago: still past its window, within its ring, neither in nor on its way)
      const w = L.want;
      if (!w || inside(w, x, y) || x < w.x0 - R || x >= w.x1 + R || y < w.y0 - R || y >= w.y1 + R) continue;
      const key = this.keyOf(L, x, y);
      if (this.cache.has(key) || this.inflight.has(key)) continue;
      if (!this.startOk()) break;
      const s0 = performance.now();
      void this.load(L, x, y, true);
      this.started(s0);
      if (this.pubProbe) this.pubNow.haloLoads++;
    }
    return true;
  }

  /**
   * A tile's national heights (the IGN's, swisstopo's) over the global data's drawn — in its window, or kept past it —,
   * MAX_NATIONAL at once, the nearest and finest first (p: its distance in the level's tiles, plus one, over their count);
   * none if it is no longer wanted when its turn comes, the global data's kept if they will not come.
   */
  /** The coarser levels' heights over a tile of level z (16 × 16 cells' centres, row 0 the north) — what the drawn levels
   *  give there at a 40 m footprint (the global data's z 12 or so, the sea at 0 or under): a survey's tile checked against it
   *  (lidarSuspect). NaN where nothing is in. */
  private coarseGrid(z: number, x: number, y: number): Float32Array {
    const n = 2 ** z,
      out = new Float32Array(256);
    for (let j = 0; j < 16; j++)
      for (let i = 0; i < 16; i++) {
        const lon = ((x + (i + 0.5) / 16) / n) * TAU - Math.PI;
        const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (j + 0.5) / 16)) / n)));
        const s = this.heightAt([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], 40);
        out[j * 16 + i] = s.rem > 0.5 ? Number.NaN : s.h;
      }
    const L = this.levels[z - Z0]!,
      s = this.slotOf(L, x, y),
      key = this.keyOf(L, x, y);
    const own = L.key[s] === key ? L.data[s] : this.cache.get(key)?.h;
    return own && !surveyed(own) ? judgedBy(out, own, dryOf.has(own)) : out;
  }

  private async refine(
    L: Level,
    x: number,
    y: number,
    key: string,
    src: NationalSource,
    img: Promise<Uint32Array | null | undefined>,
    p: number,
    ground?: Float32Array,
  ): Promise<void> {
    const gen = this.gen;
    const ctl = new AbortController();
    this.refining.get(key)?.ctl.abort();
    this.refining.set(key, { ctl, L, x, y, surface: !!ground, step: "queue", since: performance.now() });
    const step = (s: string) => {
      const r = this.refining.get(key);
      if (r?.ctl === ctl) {
        r.step = s;
        r.since = performance.now();
      }
    };
    const wanted = () =>
      gen === this.gen && !ctl.signal.aborted && (L.key[this.slotOf(L, x, y)] === key || this.cache.has(key) || this.anchorTiles.has(key));
    let nextPass: Float32Array | null = null;
    if (this.nationalActive < MAX_NATIONAL) this.nationalActive++;
    else await new Promise<void>((go) => this.nationalQueue.push({ L, x, y, key, pass: Math.floor(p), at: performance.now(), go }));
    try {
      if (!wanted()) return;
      step("heights");
      const timer = setTimeout(() => ctl.abort(), NATIONAL_TIMEOUT_MS);
      // (two passes: every tile's ground first, its far silhouettes' surface — I6, z 11 … 13, two or three 512² grids — after
      // every ground, over it: the near relief no longer queued behind the far one's; kerr-mini cold, 2 Nov 2026)
      const surface = this.hlodOn && L.z <= HLOD_Z1;
      let h: Float32Array;
      try {
        const coarse = !ground && L.z >= IGN_LIDAR_Z ? this.coarseGrid(L.z, x, y) : undefined;
        const s = this.slotOf(L, x, y);
        const fill = this.standInKeys.has(key) && L.key[s] === key ? (L.data[s] ?? undefined) : undefined;
        h = await nationalHeights(src, L.z, ((x % L.n) + L.n) % L.n, y, ctl.signal, !!ground, ground, coarse, fill);
        // (25 Nov 2026 — the streets laid on it: street-level-book.ts, the levelling in the decode worker; its survey kept while a street
        // cell about it is missing — levelled again when it comes, streetCellsArrived)
        if (!ground && L.z >= STREET_LEVEL_Z && this.streetLevelOn && this.streetRead) step("streets");
        if (!ground && L.z >= STREET_LEVEL_Z && this.streetLevelOn && this.streetRead)
          this.noteLevelled(
            key,
            await this.streetBook.level(key, L.z, ((x % L.n) + L.n) % L.n, y, h.subarray(0, TILE * TILE)).catch(() => 0),
          );
        // (25 Nov 2026 — water-flatten.ts: the ground under the inland water made level here, once, for every reader of the relief)
        if (!ground && L.z >= FLATTEN_Z0) {
          step("water");
          h = await flattenInland(L.z, ((x % L.n) + L.n) % L.n, y, h, ctl.signal, true, src.id === "ign");
        } else if (!ground && L.z >= SHORE_Z0) await toCoast(L.z, ((x % L.n) + L.n) % L.n, y, h, ctl.signal);
        // (25 Nov 2026 — the far levels' overground cleared over that water: a deck's surface model was a dam under the bridge, and the
        // inland water's falls took it for one — Cheviré's light band. Its ground levelled already at the first pass)
        else if (ground && h.length > TILE * TILE && L.z >= OVER_WATER_Z0)
          h = await flattenInland(L.z, ((x % L.n) + L.n) % L.n, y, h, ctl.signal, false, src.id === "ign");
      } finally {
        clearTimeout(timer);
      }
      step("imagery");
      const col = (await img.catch(() => null)) ?? null;
      if (gen !== this.gen) return;
      if (!ground) {
        this.arrivals.national(key, src.id);
        this.arrivals.mark(key, "nat");
        // (its own heights now: no longer a stand-in)
        this.standInKeys.delete(key);
      }
      // (J2-2: a craft's ground keeps them, whatever the windows)
      this.anchorSeen(key, h);
      if (!ground && this.holdForGroup(L, x, y, key, h, col, gen)) step("group");
      else if (L.key[this.slotOf(L, x, y)] === key) this.put(L.z, x, y, h, col);
      else if (this.cache.has(key)) this.keep(key, h, col);
      if (!ground && surface && (src.id === "ign" || src.id === "lux")) nextPass = h;
    } catch {
      // (refused, timed out, dropped: the global data's stay)
    } finally {
      // (the slot handed to the nearest waiting)
      const q = this.nationalQueue;
      if (q.length) {
        // (the nearest to the loads' centre now — in its level's tiles, over their count —, the ground's pass before the far
        // surface's)
        const lonT = cx0(this.priorityLon);
        // (RV8, 5 Dec 2026: a tile in its slot — drawn, or wanted there — or a craft's ground before one only kept in memory — the
        // halo's, the cache's —: the camera's 8 z 14 tiles of a Luxembourg film's first frame queued 22–27 s behind them, each refined
        // in 1–3 s once its turn came, studio-rv8)
        const shown = (e: (typeof q)[number]) => e.L.key[this.slotOf(e.L, e.x, e.y)] === e.key || this.anchorTiles.has(e.key);
        // (and its wait — a pass more each NATIONAL_TIMEOUT_MS queued —: the finer tiles about the camera always first, a shown z 11
        // tile waited 179 s behind them, studio-rv8 5 Dec 2026)
        const now = performance.now();
        const pr = (e: (typeof q)[number]) =>
          e.pass +
          (shown(e) ? 0 : 1) -
          (now - e.at) / NATIONAL_TIMEOUT_MS +
          (Math.hypot(e.x + 0.5 - lonT * e.L.n, e.y + 0.5 - mercY(this.prioritySinLat, e.L.n)) + 1) / e.L.n;
        let k = 0,
          best = pr(q[0]!);
        for (let i = 1; i < q.length; i++) {
          const v = pr(q[i]!);
          if (v < best) {
            best = v;
            k = i;
          }
        }
        q.splice(k, 1)[0]!.go();
      } else this.nationalActive--;
      if (this.refining.get(key)?.ctl === ctl) this.refining.delete(key);
    }
    if (nextPass && gen === this.gen) await this.refine(L, x, y, key, src, img, 1 + p, nextPass);
  }

  /**
   * (the network audit, 6 Nov 2026) A tile's imagery refused or timed out, asked again while the tile is drawn — 2, 4, 8 s
   * after —: it had stayed on the coarser level's colours for as long as it was in view. Put with the heights drawn then (the
   * national ones, if in since).
   */
  private imageryLater(L: Level, x: number, y: number, key: string, src: NationalSource | null, n: number) {
    if (n > IMAGERY_RETRIES) return;
    this.imageryRetries++;
    const gen = this.gen;
    setTimeout(
      async () => {
        const s = this.slotOf(L, x, y);
        if (gen !== this.gen || L.key[s] !== key) return;
        const signal = AbortSignal.timeout(TIMEOUT_MS);
        const col = await imagery(
          L.z,
          ((x % L.n) + L.n) % L.n,
          y,
          signal,
          this.orthoOn ? src : null,
          this.nightRoads,
          this.reliefOn && src?.id === "ign",
        );
        if (gen !== this.gen || L.key[s] !== key || !L.data[s]) return;
        if (col) this.arrivals.mark(key, "img");
        if (col) this.put(L.z, x, y, L.data[s]!, col);
        if (col === undefined || (col && nightless.has(col))) this.imageryLater(L, x, y, key, src, n + 1);
      },
      2000 * 2 ** (n - 1),
    );
  }
  /** the relief tiles' imagery asked again after a failure (imageryLater), since the start */
  imageryRetries = 0;

  /** (NU5) the night's lights of the z 10 tiles drawn — their imagery's alpha (VIIRS's, the coarser levels' encoding) —, the last
   *  few kept: the town's light round the camera, which the eye adapts to (cityLampAt) */
  private cityLights = new Map<string, Uint8Array>();
  /**
   * The town's light round a place (geodetic, radians): the mean of its lamps' level^1.4 (trace.wgsl's ground lights: 0 the
   * dark countryside, 1 a city's heart) over `radiusM` round it, from the z 10 tiles drawn; 0 where none is in.
   */
  cityLampAt(lat: number, lon: number, radiusM = 3000): number {
    const z = CITY_LIGHT_Z,
      n = 2 ** z;
    const fx = ((lon / TAU + 0.5) * n) % n,
      fy = mercY(Math.sin(lat), n);
    const mpp = (TAU * R * Math.cos(lat)) / n / TILE;
    const r = Math.max(1, Math.round(radiusM / mpp));
    let sum = 0,
      cnt = 0;
    for (let dy = -r; dy <= r; dy += Math.max(1, r >> 3))
      for (let dx = -r; dx <= r; dx += Math.max(1, r >> 3)) {
        const gx = Math.floor(fx * TILE) + dx,
          gy = Math.floor(fy * TILE) + dy;
        const tx = ((Math.floor(gx / TILE) % n) + n) % n,
          ty = Math.floor(gy / TILE);
        const a = this.cityLights.get(`${z}/${tx}/${ty}`);
        if (!a) continue;
        const v = a[(((gy % TILE) + TILE) % TILE) * TILE + (((gx % TILE) + TILE) % TILE)]! / 255;
        const lamp = Math.max(v - 0.07, 0) / 0.93;
        sum += lamp > 0 ? lamp ** 1.4 : 0;
        cnt++;
      }
    return cnt ? sum / cnt : 0;
  }

  /** (NU1) the street levels' imagery taken with their streets' lights — the renderer's, at dusk and night round the camera. Since
   *  PLAN-J8 J8-E the vector tiles are asked by day too (their water): every street tile carries its streets already, none asked
   *  again at nightfall (the old refetch at nightfall retired — roadsRefreshed stays 0, kept for the tests that log it) */
  nightRoads = false;
  /** the street levels' tiles asked again for their streets since the start (NU1) */
  roadsRefreshed = 0;
  /** (PLAN-J8 J8-E) the street tiles put with their inland water (water-mask.ts), and those put without (no vector tile, none in it) */
  waterTiles = { with: 0, without: 0 };
  setNightRoads(on: boolean) {
    if (on === this.nightRoads) return;
    this.nightRoads = on;
  }

  /** A tile loaded — into its window, or (ahead) into memory past it, drawn if its window has come to it meanwhile. */
  private async load(L: Level, x: number, y: number, ahead = false) {
    const key = this.keyOf(L, x, y);
    const gen = this.gen;
    const ctl = new AbortController();
    this.inflight.set(key, ctl);
    this.loadAt.set(key, [L, x, y]);
    if (ahead) this.aheadLoads.add(key);
    this.arrivals.begin(key, "terrarium", ahead);
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    let h: Float32Array | null = null;
    // (its imagery alongside, on the levels that have some: none if it will not come — the coarser level's
    // there. Never waited for: the heights drawn as they come, the tile written again with its imagery — under
    // its own time limit, given up with the tile)
    const xw = ((x % L.n) + L.n) % L.n;
    const imgCtl = new AbortController();
    // (timed out: marked — a failure asked again, imageryLater —, not a tile given up)
    const imgTimer = setTimeout(() => imgCtl.abort(IMAGERY_TIMEOUT), TIMEOUT_MS);
    const relay = () => imgCtl.abort();
    ctl.signal.addEventListener("abort", relay, { once: true });
    // (the tile's national source — its centre's: swisstopo's, the IGN's — or none)
    const src = tileSource(NATIONAL, L.n, xw, y);
    // (the relay removed once the imagery is in or given up: none left on the tile's signal)
    const img = (
      L.z <= IMG_Z1
        ? imagery(L.z, xw, y, imgCtl.signal, this.orthoOn ? src : null, this.nightRoads, this.reliefOn && src?.id === "ign")
        : Promise.resolve(null)
    ).finally(() => {
      clearTimeout(imgTimer);
      ctl.signal.removeEventListener("abort", relay);
    });
    // (over France the IGN's heights — the global data's where it has none —: Terrarium's drawn first, at once, the IGN's
    // over them as they come — their own queue, its rate's gate: before, every French tile from z 11 waited for two or three
    // of its grids in the global data's eight slots, the ground stuck at z 10 for 12 s and whole after 75 s (2 Nov 2026,
    // PLAN-REFRACTION-HORIZONS T8))
    const national = this.reliefOn && src && L.z >= src.heightsFrom ? src : null;
    let refineAfter: NationalSource | null = null;
    try {
      const heights = await terrarium(L.z, xw, y, ctl.signal);
      // (29 Dec 2026 — shore-relief.ts: the coast's own line before the tile shows — a radar's walls stood out of the sea —, the map's
      // tile waited for so long at most)
      const coast = toCoast(L.z, xw, y, heights, ctl.signal);
      if ((await Promise.race([coast, new Promise<null>((ok) => setTimeout(ok, SHORE_WAIT_MS, null))])) === null)
        void coast.then((sea) => sea && gen === this.gen && this.again(L, x, y, key, heights));
      // (begun before a switch of the sources: the old source's — the slot waits for the new one's)
      if (gen !== this.gen) return;
      this.arrivals.mark(key, "got");
      this.failures.delete(key);
      this.standInKeys.delete(key);
      // (its window gone past it meanwhile, within the halo: into memory — dropUnwanted; a craft's ground's a window has come to
      // meanwhile: drawn — J2-2)
      ahead = this.aheadLoads.has(key) && !(this.anchorTiles.has(key) && inside(L.want, x, y));
      h = heights;
      this.loaded++;
      // (the national heights asked once the global data's are drawn — or kept —: refine finds the tile wanted)
      if (national) refineAfter = national;
      if (ahead) {
        // (into memory at once — its heights: drawn from there if its window comes to it —, its imagery when it comes:
        // onto the tile if drawn meanwhile)
        this.keep(key, heights, null);
        void img.then((col) => {
          if (!col || gen !== this.gen) return;
          if (L.key[this.slotOf(L, x, y)] === key) this.put(L.z, x, y, heights, col);
          else if (this.cache.has(key)) this.keep(key, heights, col);
        });
        h = null;
      } else
        void img.then((col) => {
          if (gen !== this.gen || L.key[this.slotOf(L, x, y)] !== key) return;
          if (col) this.arrivals.mark(key, "img");
          if (col) this.put(L.z, x, y, heights, col);
          if (col === undefined || (col && nightless.has(col))) this.imageryLater(L, x, y, key, src, 1);
        });
    } catch (e) {
      // (cleared, the sources switched, or dropped as its window left it — and maybe asked again since: not this load's)
      if (gen !== this.gen || this.inflight.get(key) !== ctl) return;
      this.arrivals.fail(key);
      const f = this.failures.get(key) ?? { n: 0, at: 0 };
      f.n++;
      const wait = retryDelay(f.n);
      f.at = performance.now() + wait;
      this.failures.set(key, f);
      if (f.n === 1) this.failed++;
      // (asked again once it may be, for as long as its window wants it — the image converged, no frame asks: the tile would
      // wait for a move)
      setTimeout(() => this.requestSoon(), wait + 10);
      // (CM1, ST-03: never the global map's 4.9 km heights published as this level's — they hid the real coarser levels and were
      // the contacts' ground, for good —; its parent's real heights instead, enlarged, while it is asked again; no parent in:
      // none — the coarser levels draw there. Its national heights asked all the same — ST-04: a Terrarium down had kept the
      // IGN's, swisstopo's away —, the stand-in filling their gaps)
      const inSlot = L.key[this.slotOf(L, x, y)] === key;
      if (!ahead && (!inSlot || this.standInKeys.has(key))) {
        if (!inSlot) {
          h = this.standInFor(L, x, y);
          if (h) {
            this.standInKeys.add(key);
            this.arrivals.standIn(key);
          }
        }
        if ((h || inSlot) && national) refineAfter = national;
      }
      if (f.n === 2) console.warn(`Terrain tile ${key} unavailable (${(e as Error).message}): its parent's heights there, asked again`);
    } finally {
      clearTimeout(timer);
      if (this.inflight.get(key) === ctl) {
        this.inflight.delete(key);
        this.loadAt.delete(key);
        this.aheadLoads.delete(key);
      } else if (!this.inflight.has(key)) {
        this.loadAt.delete(key);
        this.aheadLoads.delete(key);
      }
    }
    if (h) this.put(L.z, x, y, h);
    if (refineAfter) {
      const cx = cx0(this.priorityLon) * L.n,
        cy = mercY(this.prioritySinLat, L.n);
      // (J2-2: a craft's ground's national heights before every window's — the IGN's queue, pass −1)
      const p = this.anchorTiles.has(key) && !inside(L.want, x, y) ? -0.5 : (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + 1) / L.n;
      void this.refine(L, x, y, key, refineAfter, img, p);
    }
    // (J2, the peaks: at most once an image — the frame's update asks too)
    this.requestSoon();
  }

  /** A tile's heights changed in place: drawn again, if it is still these that are. */
  private again(L: Level, x: number, y: number, key: string, h: Float32Array) {
    const s = this.slotOf(L, x, y);
    // (the packed path — heights and imagery in one texture — without the tile's imagery held: left as it is)
    if (L.key[s] === key && L.data[s] === h && (this.filtered || L.col[s])) this.put(L.z, x, y, h, L.col[s] ?? null);
  }
  /** A tile's heights lack depths that are in now: brought to their coast again, and drawn. */
  private async deepen(L: Level, x: number, y: number, key: string, h: Float32Array) {
    const gen = this.gen;
    if ((await toCoast(L.z, ((x % L.n) + L.n) % L.n, y, h, AbortSignal.timeout(TIMEOUT_MS))) && gen === this.gen)
      this.again(L, x, y, key, h);
  }
  /** Some depths came in: the tiles that lack them, drawn and kept. */
  private async depthsIn(place: string) {
    const gen = this.gen,
      todo: [Level, number, number, string, Float32Array][] = [];
    const add = (key: string, h: Float32Array | null | undefined) => {
      if (!h || shallow.get(h) !== place) return;
      const [z, x, y] = key.split("/").map(Number) as [number, number, number],
        L = this.levels[z - Z0];
      if (L) todo.push([L, [x, x - L.n, x + L.n].find((u) => inside(L.want, u, y)) ?? x, y, key, h]);
    };
    for (const L of this.levels) if (L.z >= SHORE_Z0) for (let s = 0; s < L.key.length; s++) add(L.key[s] ?? "", L.data[s]);
    for (const [key, c] of this.cache) add(key, c.h);
    for (const one of todo) if (gen === this.gen && shallow.has(one[4])) await this.deepen(...one);
    // (the shore's one is at: its bed read again on them, though every tile had its own already)
    if (this.depthsHeld.includes(place)) this.stamp++;
  }
  private readonly tellDepths = (place: string) => void this.depthsIn(place);
  /** Whether the map has a place dry (radians), whatever its height — a polder, a quay awash —; null: not known. */
  dryAt(lat: number, lon: number): boolean | null {
    return this.onMap(lat, lon, 0);
  }
  /** Whether the map has an inland water there (radians), in a tile that has some sea too: a lake, a canal, a river; null: not known. */
  lakeAt(lat: number, lon: number): boolean | null {
    return this.onMap(lat, lon, (TILE * TILE) / 8);
  }
  /** a bit of dryMask's at a place, its first half or its second */
  private onMap(lat: number, lon: number, from: number): boolean | null {
    const u = (((lon / TAU + 0.5) % 1) + 1) % 1,
      sin = Math.sin(lat);
    for (let k = this.levels.length - 1; k >= 0; k--) {
      const L = this.levels[k]!;
      if (L.z < SHORE_Z0) break;
      const fy = mercY(sin, L.n),
        fx = u * L.n,
        x = Math.floor(fx),
        y = Math.floor(fy);
      const s = this.slotOf(L, x, y);
      const h = L.key[s] === this.keyOf(L, x, y) ? L.data[s] : null;
      if (!h) continue;
      const dry = dryOf.get(h);
      if (!dry) return null;
      const c = Math.floor((fy - y) * TILE) * TILE + Math.floor((fx - x) * TILE);
      return ((dry[from + (c >> 3)]! >> (c & 7)) & 1) === 1;
    }
    return null;
  }
  /** The sea's measured depth at a place (radians) [m under the sea: under 0 the grid's land]; null: none in there. */
  measuredDepth(lat: number, lon: number): number | null {
    const n = 2 ** DEPTH_Z,
      fx = (((lon / TAU + 0.5) % 1) + 1) % 1,
      fy = mercY(Math.sin(lat), n),
      x = Math.floor(fx * n),
      y = Math.floor(fy);
    const key = `${DEPTH_Z}/${x}/${y}`,
      g = depthIn.get(key);
    if (!g) return null;
    depthAsked.get(key);
    const v = depthAt(g, fx * n - x, fy - y);
    return Number.isNaN(v) ? null : -v;
  }
  private depthsHeld: string[] = [];
  /** The depths about a shore one is at [rad, m]: never let go while it is told so — asked again if they had been. */
  holdDepths(lat: number, lon: number, reach: number) {
    const keys = depthTiles(lat, lon, reach);
    depthAsked.hold(keys);
    for (const k of keys) void seaDepths(k);
    this.depthsHeld = keys;
  }
  /** each tile's highest height (worked out once) */
  private tops = new WeakMap<Float32Array, number>();
  /** The highest height of the tiles held, every level's [m] (−∞: none) — the relief's ceiling (relief-ceiling.ts). */
  top(): number {
    let m = -Infinity;
    for (const L of this.levels)
      for (const d of L.data) {
        if (!d) continue;
        let t = this.tops.get(d);
        if (t === undefined) {
          t = -Infinity;
          for (let i = 0; i < d.length; i++) if (d[i]! > t) t = d[i]!;
          this.tops.set(d, t);
        }
        if (t > m) m = t;
      }
    return m;
  }

  /** A tile's heights in (z, x — unwrapped as its level's window has it —, y; 256² row by row [m]), with
   *  its imagery (rgba8 packed; none: 0): kept and sent to the GPU while its window wants it. */
  put(z: number, x: number, y: number, h: Float32Array, col: Uint32Array | null = null) {
    const L = this.levels[z - Z0];
    // (J2-2: a craft's ground keeps it, whatever the windows)
    if (L && this.anchorTiles.size) this.anchorSeen(this.keyOf(L, x, y), h);
    if (!L || !inside(L.want, x, y)) return;
    const t0 = performance.now();
    try {
      this.putTile(L, z, x, y, h, col);
    } finally {
      cpuOf("put", t0);
    }
  }
  private putTile(L: Level, z: number, x: number, y: number, h: Float32Array, col: Uint32Array | null) {
    // (J2-0: the leak probe holds the windows — an arrival dropped, asked again once it lets go)
    if (this.probe) return;
    const p0 = this.pubProbe ? performance.now() : 0;
    try {
      this.putTileNow(L, z, x, y, h, col);
    } finally {
      if (this.pubProbe) this.pubNow.putMs += performance.now() - p0;
    }
  }
  private putTileNow(L: Level, z: number, x: number, y: number, h: Float32Array, col: Uint32Array | null) {
    const s = this.slotOf(L, x, y);
    // (the ring's levels: the tile the window leaves kept past it — walked back to, drawn from memory —, this one's
    // imagery held for when it leaves in turn)
    const ringLevel = this.ringLevel(L);
    const old = L.key[s];
    // (a stand-in — CM1 — never kept: walked back to, its own heights are asked)
    if (ringLevel && old && old !== this.keyOf(L, x, y) && L.data[s] && !this.standInKeys.has(old))
      this.keep(old, L.data[s]!, L.col[s] ?? null);
    if (old && old !== this.keyOf(L, x, y)) this.standInKeys.delete(old);
    L.col[s] = ringLevel ? (col ?? (old === this.keyOf(L, x, y) ? (L.col[s] ?? null) : null)) : null;
    L.key[s] = this.keyOf(L, x, y);
    L.data[s] = h;
    this.arrivals.mark(L.key[s]!, "put");
    // (its depths came while it was on its way)
    const lacks = shallow.get(h);
    if (lacks && depthIn.has(lacks)) void this.deepen(L, x, y, L.key[s]!, h);
    // (NU5: the town's light kept from its z 10 tiles — their lights the coarser levels' encoding, VIIRS's enlarged)
    if (z === CITY_LIGHT_Z && col) {
      const a = new Uint8Array(TILE * TILE);
      for (let i = 0; i < a.length; i++) a[i] = col[i]! >>> 24;
      this.cityLights.delete(this.keyOf(L, x, y));
      this.cityLights.set(this.keyOf(L, x, y), a);
      if (this.cityLights.size > 48) this.cityLights.delete(this.cityLights.keys().next().value!);
    }
    // (J2-1: the page queued — its heights, its imagery when it changes —, written to the GPU and published at an image's start,
    // nearest the camera first, under the publication's budget: publish)
    const k = this.keyOf(L, x, y);
    const per = this.filtered ? 1 : 2;
    const page = `${L.z}/${s}`,
      now = performance.now();
    this.pages.queue(
      page,
      L.z,
      x,
      y,
      "heights",
      per * TILE * TILE * 4,
      () => this.timed(() => this.writeHeights(L, s, x, y, k, h, col)),
      now,
    );
    // (the same tile again without imagery over its own: kept — the filtered path's separate texture)
    if (col || L.imgKey[s] !== k || !this.filtered) {
      if (this.filtered && L.z <= IMG_Z1)
        this.pages.queue(page, L.z, x, y, "imagery", 2 * TILE * TILE * 4, () => this.timed(() => this.putImagery(L, s, col)), now);
      L.imgKey[s] = col ? k : "";
    }
  }
  /** a page's part written, its time the longest of the image's (pubProbe: partMaxMs) */
  private timed(run: () => void) {
    if (!this.pubProbe) return run();
    const t0 = performance.now();
    run();
    const ms = performance.now() - t0;
    if (ms > this.pubNow.partMaxMs) this.pubNow.partMaxMs = ms;
  }
  /** J2 (the peaks): a buffer of n words kept from page to page — what a page writes is copied by writeTexture at the call (no
   *  256 KiB garbage a part) */
  private scratchOf = new Map<number, Uint32Array<ArrayBuffer>>();
  private scratch(n: number): Uint32Array<ArrayBuffer> {
    let b = this.scratchOf.get(n);
    if (!b) this.scratchOf.set(n, (b = new Uint32Array(n)));
    return b;
  }
  /** the tiles written with their overground cut under a mask since the start (writeHeights — state().gis.models) */
  overgroundCutWrites = 0;
  /** the masks' boxes the overground was last cut under (remaskOverground) */
  private overMasks: BuildingMask["box"][] = [];
  /**
   * (PLAN-GIS-VIEWER-AAA G4-3D, 5 Dec 2026) The GIS objects' masks changed (building-masks.ts): the drawn tiles with an overground
   * (the far levels, z ≤ HLOD_Z1) under the old masks or the new ones put again from their kept heights — written cut where a
   * mask is (writeHeights), whole where one went. The tiles in memory only are cut when drawn. Returns the tiles put again.
   */
  remaskOverground(): number {
    const now = buildingMasks().masks.map((m) => m.box);
    const boxes = [...this.overMasks, ...now];
    this.overMasks = now;
    let n = 0;
    if (!boxes.length) return n;
    for (const L of this.levels) {
      if (!L || L.z > HLOD_Z1) continue;
      for (let s = 0; s < L.key.length; s++) {
        const k = L.key[s],
          h = L.data[s];
        if (!k || !h || h.length <= TILE * TILE) continue;
        const [, xs, ys] = k.split("/");
        const x = Number(xs),
          y = Number(ys);
        const tb = tileBox(L.z, x, y);
        if (!boxes.some((b) => b.e >= tb.w && b.w <= tb.e && b.n >= tb.s && b.s <= tb.n)) continue;
        // (the packed path — heights and imagery in one texture — without the tile's imagery held: left as it is)
        if (!this.filtered && !L.col[s]) continue;
        const ux = [x, x - L.n, x + L.n].find((u) => inside(L.want, u, y)) ?? x;
        this.put(L.z, ux, y, h, L.col[s] ?? null);
        n++;
      }
    }
    return n;
  }
  /** the slots drawn joined to neighbours still in the global data (tile-seams.ts): to which, a bit each (sideBit); and, since the
   *  start, the tiles joined and those drawn again for a neighbour's arrival */
  private seams = new Map<string, number>();
  readonly seamStats = { joined: 0, again: 0 };
  /** a tile's heights as drawn: a survey's beside the global data's joined to it — no wall where the two disagree */
  private joined(L: Level, s: number, x: number, y: number, h: Float32Array): Float32Array {
    const slot = `${L.z}/${s}`;
    this.seams.delete(slot);
    // (the packed texture's page, its imagery not held: it could not be drawn again once its neighbours are in — left as it is)
    if (!surveyed(h) || (!this.filtered && !L.col[s])) return h;
    const at = this.ownAt(L);
    const around = (dx: number, dy: number) => at(x + dx, y + dy);
    const texel = this.texelAt(L, y);
    const sides = seamSides(h, around, texel);
    if (!sides) return h;
    this.seams.set(slot, sides);
    this.seamStats.joined++;
    return seamed(h, around, texel);
  }
  /** a level's texel at a row of tiles [m] */
  private texelAt(L: Level, y: number): number {
    return (TAU * R) / (L.n * TILE) / Math.cosh(Math.PI * (1 - (2 * (y + 0.5)) / L.n));
  }
  /** A level's surveys come in and waiting to be put together: those that would be joined to a neighbour (tile-seams.ts) held HOLD_MS at
   *  most for the neighbours' own — each put alone had its neighbours drawn again two or three times, and the ground's cache baked again
   *  after each (terrain-cache.ts): the worst image of a glacier's arrival 9 ms longer (kerr-mini, 29 Dec 2026). */
  private groups = new Map<Level, { at: number; tiles: HeldTile[] }>();
  static readonly HOLD_MS = 400;
  /** a survey just in: held with its level's group if it is to be joined; false: put it now */
  private holdForGroup(L: Level, x: number, y: number, key: string, h: Float32Array, col: Uint32Array | null, gen: number): boolean {
    const s = this.slotOf(L, x, y);
    if (L.key[s] !== key || !surveyed(h)) return false;
    const at = this.ownAt(L);
    if (!seamSides(h, (dx, dy) => at(x + dx, y + dy), this.texelAt(L, y))) return false;
    const g = this.groups.get(L) ?? { at: performance.now(), tiles: [] };
    this.groups.set(L, g);
    g.tiles.push({ x, y, key, h, col, gen, over: L.data[s] ?? null });
    return true;
  }
  /** the groups held long enough, or whose level waits for no other survey, put (publish, at an image's start) */
  private putGroups(now: number) {
    if (!this.groups.size) return;
    const coming = new Set<Level>();
    for (const r of this.refining.values()) if (!r.surface && r.step !== "group") coming.add(r.L);
    for (const [L, g] of [...this.groups]) {
      if (now - g.at < EarthTiles.HOLD_MS && coming.has(L)) continue;
      this.groups.delete(L);
      for (const t of g.tiles) {
        if (t.gen !== this.gen) continue;
        const s = this.slotOf(L, t.x, t.y);
        // (its slot given to another tile, or newer heights of its own — its overground's pass — put since: not over them)
        if (L.key[s] === t.key && L.data[s] === t.over) this.put(L.z, t.x, t.y, t.h, t.col);
        else if (L.key[s] !== t.key && this.cache.has(t.key)) this.keep(t.key, t.h, t.col);
      }
    }
  }
  /** the heights a level's window draws, tile by tile, their own — not as joined; a survey put and about to be published, already
   *  (null: none there) */
  private ownAt(L: Level) {
    return (x: number, y: number): Float32Array | null => {
      if (!inside(L.want, x, y)) return null;
      const s = this.slotOf(L, x, y);
      const k = this.keyOf(L, x, y);
      const next = L.key[s] === k ? L.data[s] : null;
      if (next && next !== L.pubOwn[s] && surveyed(next)) return next;
      return L.pubKey[s] === k ? (L.pubOwn[s] ?? null) : null;
    };
  }
  /** a tile's own heights new: its neighbours joined to what it was, or to be joined to what it is, drawn again (publish, in its turn) */
  private joinAround(L: Level, x: number, y: number) {
    const at = this.ownAt(L);
    const now = performance.now();
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const [nx, ny] = [x + dx, y + dy];
        const h = at(nx, ny);
        if (!h || !surveyed(h)) continue;
        const s = this.slotOf(L, nx, ny);
        // (not drawn yet: joined when it is)
        if (L.pubOwn[s] !== h) continue;
        // (its edges looked at, no more: drawn again only if it is, or was, joined to this very tile, or its other joins change with it)
        const was = this.seams.get(`${L.z}/${s}`) ?? 0;
        const sides = seamSides(h, (ax, ay) => at(nx + ax, ny + ay), this.texelAt(L, ny));
        if (sides === was && !(sides & sideBit(-dx, -dy))) continue;
        // (newer heights waiting for their turn: joined then; without its imagery held, the packed texture's page is left as it is)
        const k = this.keyOf(L, nx, ny);
        const col = L.col[s] ?? null;
        if (L.data[s] !== h || L.key[s] !== k || (!this.filtered && !col)) continue;
        this.seamStats.again++;
        const bytes = (this.filtered ? 1 : 2) * TILE * TILE * 4;
        this.pages.queue(
          `${L.z}/${s}`,
          L.z,
          nx,
          ny,
          "heights",
          bytes,
          () => this.timed(() => this.writeHeights(L, s, nx, ny, k, h, col)),
          now,
        );
      }
  }
  /** J2-1: a page's heights written to the GPU (publish), the slot's page now that tile's */
  private writeHeights(L: Level, s: number, x: number, y: number, k: string, own: Float32Array, col: Uint32Array | null) {
    const h = this.joined(L, s, x, y, own);
    // (the same tile's heights again, drawn already — the IGN's over the Terrarium's, the far silhouettes' overground on its
    // ground —: logged, the relief cache's rings over it baked again; only the rectangle's changes were, the cache kept the
    // first heights — a city's SRTM, its blocks' tops — until a window moved)
    // (J2-2: derived from the table — every page published within the drawn rectangle is a change of that tile: the same tile again,
    // or a tile of the new sources over a stale one — L.stale, its key unpublished at the switch —, which the cache had kept)
    if (inside(L.valid, x, y)) this.logChange(L.z, { x0: x, x1: x + 1, y0: y, y1: y + 1 }, null);
    const hb = new Uint32Array(h.buffer, h.byteOffset, TILE * TILE);
    // (the heights alone where the imagery is filtered — T9c, r32uint —, with the packed imagery else)
    const per = this.filtered ? 1 : 2;
    // (an overground drawn on its ground — I6 —, the ground's source mark kept in the sum's last bit)
    const over = h.length > TILE * TILE ? h.subarray(TILE * TILE) : null;
    // (G4-3D, 5 Dec 2026: none under an imported object standing on the ground — building-masks.ts overgroundCut)
    const cut = over ? overgroundCut(L.z, ((x % L.n) + L.n) % L.n, y, TILE) : null;
    if (cut) this.overgroundCutWrites++;
    // (J2, the peaks: the heights' own bits written as they are when nothing is added to them — the same words, no 256 KiB copy a
    // page —; else into a buffer kept from page to page: writeTexture copies its data at the call)
    let texels = hb as Uint32Array<ArrayBuffer>;
    if (over || per === 2) {
      texels = this.scratch(per * TILE * TILE);
      for (let i = 0; i < hb.length; i++) {
        if (over && over[i]! > 0 && !cut?.[i]) {
          BITS[0] = h[i]! + over[i]!;
          texels[per * i] = (BITS_U[0]! & ~3) | (hb[i]! & 3);
        } else texels[per * i] = hb[i]!;
        if (per === 2) texels[2 * i + 1] = col ? col[i]! : 0;
      }
    }
    const slot = this.layout.levels[L.z - Z0]!;
    this.device.queue.writeTexture(
      {
        texture: this.texture,
        origin: [slot.x + (s % L.span) * TILE, slot.y + Math.floor(s / L.span) * TILE, slot.layer],
      },
      texels,
      { bytesPerRow: TILE * 4 * per },
      [TILE, TILE, 1],
    );
    this.pubWrote(texels.byteLength);
    const was = L.pubKey[s];
    L.pubKey[s] = k;
    L.pubData[s] = h;
    L.pubOwn[s] = own;
    // (its overground's pass: the same ground, its neighbours as they are. Its sides compared to what was drawn, not to the array it came in: the
    // sea's depths correct one in place — toCoast —, and a survey beside stayed joined to a hill of 16 m that was no more, a dark spike in the
    // water at the end of the Almanarre's beach, 31 Dec 2026)
    const edges = L.pubEdges[s];
    if (was !== k || !edges || !sameEdges(edges, own)) {
      L.pubEdges[s] = edgesOf(own);
      this.joinAround(L, x, y);
    }
    L.pubGen[s] = (L.pubGen[s]! + 1) & 0xfff;
    if (this.pubProbe) this.pubNow.tiles++;
  }

  /** The tiles each orthophotos' level's window wants (z, x, y). */
  orthoWanted(): [number, number, number][] {
    const out: [number, number, number][] = [];
    for (const O of this.ortho) {
      if (!O.want) continue;
      for (let y = O.want.y0; y < O.want.y1; y++) for (let x = O.want.x0; x < O.want.x1; x++) out.push([O.z, ((x % O.n) + O.n) % O.n, y]);
    }
    return out;
  }

  /**
   * PLAN-SCANNER-AAA SC3 — each level's window and its tiles' states, for the scanner's load map (scanner/load-map.ts): the relief's
   * levels, then the orthophotos'. A tile: on the GPU (published) fine; in memory, its page not yet written, coarse (a coarser level
   * stands in); fetching in flight; failed (or retried later); else waiting.
   */
  loadLevels(): LoadLevel[] {
    const out: LoadLevel[] = [];
    for (const L of this.levels) {
      const w = L.want;
      if (!w) continue;
      const W = w.x1 - w.x0,
        H = w.y1 - w.y0;
      const states = new Uint8Array(Math.max(0, W * H));
      for (let y = w.y0; y < w.y1; y++)
        for (let x = w.x0; x < w.x1; x++) {
          const key = this.keyOf(L, x, y);
          const s = this.slotOf(L, x, y);
          states[(y - w.y0) * W + (x - w.x0)] =
            L.pubKey[s] === key
              ? LOAD_STATE.fine
              : this.failures.has(key)
                ? LOAD_STATE.failed
                : this.inflight.has(key)
                  ? LOAD_STATE.inFlight
                  : L.key[s] === key || this.cache.has(key)
                    ? LOAD_STATE.coarse
                    : LOAD_STATE.waiting;
        }
      out.push({ kind: 0, z: L.z, x0: w.x0, y0: w.y0, w: W, h: H, n: L.n, states });
    }
    for (const O of this.ortho) {
      const w = O.want;
      if (!w) continue;
      const W = w.x1 - w.x0,
        H = w.y1 - w.y0;
      const states = new Uint8Array(Math.max(0, W * H));
      for (let y = w.y0; y < w.y1; y++)
        for (let x = w.x0; x < w.x1; x++) {
          const key = this.orthoKey(O, x, y);
          const s = orthoSlot(O.span, x, y);
          states[(y - w.y0) * W + (x - w.x0)] =
            O.pubKey[s] === key
              ? LOAD_STATE.fine
              : this.orthoRetry.has(key)
                ? LOAD_STATE.failed
                : this.orthoInflight.has(key)
                  ? LOAD_STATE.inFlight
                  : O.key[s] === key
                    ? LOAD_STATE.coarse
                    : LOAD_STATE.waiting;
        }
      out.push({ kind: 1, z: O.z, x0: w.x0, y0: w.y0, w: W, h: H, n: O.n, states });
    }
    return out;
  }

  /** The tiles each level's window wants (z, x, y): what the loads fetch. */
  wanted(): [number, number, number][] {
    const out: [number, number, number][] = [];
    for (const L of this.levels) {
      if (!L.want) continue;
      for (let y = L.want.y0; y < L.want.y1; y++) for (let x = L.want.x0; x < L.want.x1; x++) out.push([L.z, x, y]);
    }
    return out;
  }

  /** The level drawn whole once all its window's tiles are in. */
  private complete(L: Level) {
    const w = L.want;
    if (!w) return;
    let whole = true;
    // (J2-1: its pages published — their texels and mips on the GPU —, not only in on the CPU)
    for (let y = w.y0; y < w.y1 && whole; y++)
      for (let x = w.x0; x < w.x1; x++)
        if (L.pubKey[this.slotOf(L, x, y)] !== this.keyOf(L, x, y)) {
          whole = false;
          break;
        }
    if (!whole) {
      // (T8i: the window not whole yet — drawn already over the largest rectangle of its tiles in round the camera's, when it
      // covers more than what is drawn: the levels come out from the eye as their tiles come, not all at once at the end; the
      // tracer reads a rectangle smaller than its window as after a move — its edges faded —, the CPU the same)
      if (!L.stale) {
        const r = this.loadedRect(L, w);
        const area = (q: Rect | null) => (q ? (q.x1 - q.x0) * (q.y1 - q.y0) : 0);
        // (J2-1, step A: the camera's tile first — a rectangle holding it taken over one without it, even a smaller one; never a
        // larger one that leaves it out)
        const cam = this.cameraTile(L.n, w);
        const rCam = inside(r, cam.x, cam.y),
          vCam = inside(L.valid, cam.x, cam.y);
        if (r && ((rCam && !vCam) || (area(r) > area(L.valid) && (rCam || !vCam)))) this.setValid(L, r);
      }
      return;
    }
    // (taken again whole after a switch: its rectangle the same, its heights not — the ground built from them redone)
    if (L.stale && same(L.valid, w)) {
      L.stale = false;
      this.logChange(L.z, w, null);
      this.stamp++;
      this.onChange?.();
      return;
    }
    L.stale = false;
    this.setValid(L, w);
  }

  /** The largest rectangle of a window's pages all published that holds the camera's tile, and the loads' centre's (the camera led
   *  along its motion: the tiles come out from there) when one does (J2-1, step A: the ground under the camera never left to a coarser
   *  level for a larger rectangle elsewhere — measured in play, an outside view 1.5 km ahead of the craft: up to 1.5 s at z 14 under
   *  the camera instead of z 17); the loads' centre's alone while the camera's tile is not published, held within the window — (null:
   *  neither published). */
  private loadedRect(L: Level, w: Rect): Rect | null {
    const nx = w.x1 - w.x0,
      ny = w.y1 - w.y0;
    const at = (lon: number, sinLat: number) => {
      let px = Math.floor(cx0(lon) * L.n) - w.x0;
      px -= Math.round((px - nx / 2) / L.n) * L.n;
      return { i: px, j: Math.floor(mercY(sinLat, L.n)) - w.y0 };
    };
    const ok = (i: number, j: number) => L.pubKey[this.slotOf(L, w.x0 + i, w.y0 + j)] === this.keyOf(L, w.x0 + i, w.y0 + j);
    const c = at(this.lon, this.sinLat);
    const lead = at(this.priorityLon, this.prioritySinLat);
    const ld = { i: Math.min(Math.max(lead.i, 0), nx - 1), j: Math.min(Math.max(lead.j, 0), ny - 1) };
    const camIn = c.i >= 0 && c.i < nx && c.j >= 0 && c.j < ny && ok(c.i, c.j);
    const f = camIn ? c : ld;
    const fx = f.i,
      fy = f.j;
    if (!ok(fx, fy)) return null;
    // (every rectangle round that tile — 8 × 8 tiles at most: a few thousand looks, at a publication —; one holding the loads' centre
    // too first)
    let best: Rect | null = null,
      most = 0;
    const BOTH = 1 << 20;
    for (let j0 = fy; j0 >= 0 && ok(fx, j0); j0--)
      for (let j1 = fy; j1 < ny && ok(fx, j1); j1++)
        for (let i0 = fx; i0 >= 0; i0--) {
          let colOk = true;
          for (let j = j0; j <= j1 && colOk; j++) colOk = ok(i0, j);
          if (!colOk) break;
          for (let i1 = fx; i1 < nx; i1++) {
            let cc = true;
            for (let j = j0; j <= j1 && cc; j++) cc = ok(i1, j);
            if (!cc) break;
            const a = (i1 - i0 + 1) * (j1 - j0 + 1) + (camIn && ld.i >= i0 && ld.i <= i1 && ld.j >= j0 && ld.j <= j1 ? BOTH : 0);
            if (a > most) {
              most = a;
              best = { x0: w.x0 + i0, y0: w.y0 + j0, x1: w.x0 + i1 + 1, y1: w.y0 + j1 + 1 };
            }
          }
        }
    return best;
  }

  /** CM1: a tile's stand-in — the nearest coarser level's tile over it that is in (drawn, or kept past its window), its square
   *  enlarged (its bare ground), up to 7 levels up —; null if none is in. */
  private standInFor(L: Level, x: number, y: number): Float32Array | null {
    for (let k = 1; k <= 7 && L.z - k >= Z0; k++) {
      const P = this.levels[L.z - k - Z0];
      if (!P) break;
      const px = Math.floor(x / 2 ** k),
        py = y >> k;
      const pk = this.keyOf(P, px, py),
        s = this.slotOf(P, px, py);
      const h = P.key[s] === pk && P.data[s] ? P.data[s]! : (this.cache.get(pk)?.h ?? null);
      if (!h) continue;
      // (its column within its parent's: the key's x wrapped)
      const xw = ((x % L.n) + L.n) % L.n;
      return enlarge(h, k, xw, y);
    }
    return null;
  }

  /** a tile from the global map's heights — no longer drawn for a tile that will not load (CM1: its parent's stand in); the
   *  tests' reference ground */
  fromFallback(L: Level, x: number, y: number) {
    const h = new Float32Array(TILE * TILE);
    if (!this.fallback) return h;
    for (let j = 0; j < TILE; j++) {
      const m = (0.5 - (y + (j + 0.5) / TILE) / L.n) * TAU;
      const lat = Math.atan(Math.sinh(m));
      for (let i = 0; i < TILE; i++) {
        const lon = ((x + (i + 0.5) / TILE) / L.n - 0.5) * TAU;
        h[j * TILE + i] = this.fallback([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]);
      }
    }
    markFine(h, false);
    return h;
  }

  /**
   * The tracer's params (trace.wgsl: P.tiles, P.tileL): the reference (cos, sin of its longitude, the sine
   * of its latitude, on), then per level the reference's place in its valid rectangle [px], the
   * rectangle's corner in its layer [px], its size [px], its pixels per radian, its window's side in its layer [px]
   * (a power of two, the tracer's wrap: 0 off). The reference's on: 0 none, 2 drawn (its imagery's edges faded by the footprint —
   * J2-3; 1, the old fixed fade, retired with its lever, lot R1).
   */
  params(): Float32Array {
    const f = new Float32Array(TILE_PARAM_VEC4S * 4);
    let on = 0;
    for (let l = 0; l < LEVELS; l++) {
      const L = this.levels[l]!;
      const v = L.valid;
      if (!v) continue;
      on = 1;
      const S = L.n * TILE;
      let ax = (this.lon / TAU + 0.5) * S - v.x0 * TILE;
      if (ax > S / 2) ax -= S;
      else if (ax < -S / 2) ax += S;
      const ay = mercY(this.sinLat, L.n) * TILE - v.y0 * TILE;
      const o = 4 + 8 * l;
      const C = TILE * L.span;
      // (its quadrant's corner above the window's mask, its layer above 2¹⁶ — tileLayout, trace.wgsl tileAt)
      const at = this.layout.levels[l]!;
      f.set([ax, ay, at.x + ((((v.x0 * TILE) % C) + C) % C), at.y + ((((v.y0 * TILE) % C) + C) % C)], o);
      f.set([(v.x1 - v.x0) * TILE, (v.y1 - v.y0) * TILE, S / TAU, C + 65536 * at.layer], o + 4);
    }
    f.set([Math.cos(this.lon), Math.sin(this.lon), this.sinLat, on ? 2 : 0], 0);
    return f;
  }

  /**
   * The orthophotos' windows (I1): over France, the levels finer than the relief's the ground under the camera needs
   * (its texel within the pixel's footprint there), to `zMax` (offline, the zones' there), each led ahead as the relief's;
   * elsewhere, or off, none.
   */
  private updateOrtho(alt: number, pixAngle: number, cosLat: number, gLonT: number, gSinLat: number, zMax: number) {
    const lat = (Math.asin(this.sinLat) * 180) / Math.PI,
      lon = (this.lon * 180) / Math.PI;
    const B = nationalBoxNear(lat, lon, true) ?? NO_BOX;
    if (!this.orthoOn || lat < B.south - 0.1 || lat > B.north + 0.1 || lon < B.west - 0.1 || lon > B.east + 0.1) {
      if (this.ortho.some((O) => O.want)) this.clearOrtho();
      return;
    }
    const zNeed = Math.min(Math.ceil(Math.log2((TAU * R * cosLat) / (TILE * Math.max(alt * pixAngle, 0.1)))), zMax);
    for (const O of this.ortho) {
      if (O.z > zNeed) {
        if (O.want) {
          O.want = null;
          O.valid = null;
        }
        continue;
      }
      const cx0 = (this.lon / TAU + 0.5) * O.n,
        cy0 = mercY(this.sinLat, O.n);
      const gx = gLonT * O.n - cx0,
        gy = mercY(gSinLat, O.n) - cy0;
      const gl = Math.hypot(gx, gy);
      const span = O.span;
      const most = span / 2 - 0.75;
      const k = gl > most ? most / gl : 1;
      const cx = cx0 + gx * k,
        cy = cy0 + gy * k;
      const mid = span / 2;
      let want = O.want;
      if (
        !want ||
        Math.abs(cx - (want.x0 + mid)) > 0.8 ||
        Math.abs(cy - (want.y0 + mid)) > 0.8 ||
        cameraOutX(want, cx0, O.n) ||
        cameraOutY(want, cy0)
      ) {
        const x0 = Math.round(cx) - mid,
          y0 = Math.min(Math.max(Math.round(cy) - mid, 0), O.n - span);
        want = { x0, y0, x1: x0 + span, y1: y0 + span };
      }
      if (!same(want, O.want)) {
        O.want = want;
        O.valid = intersect(O.valid, want);
        this.orthoComplete(O);
      }
    }
    this.aimPhotos(pixAngle, zMax);
  }

  /** (the zoom's apart from the camera's: « O » — the same tile may be in both) */
  private orthoKey(O: OrthoLevel, x: number, y: number) {
    return `${O.at < ORTHO_LEVELS ? "o" : "O"}${O.z}/${((x % O.n) + O.n) % O.n}/${y}`;
  }

  /** The orthophotos' loads: the coarse levels first, each from the camera outwards, after the relief's. */
  private requestOrtho(lonT: number, sinLat: number) {
    const now = performance.now();
    let due = false;
    for (const r of this.orthoRetry.values()) if (r.at <= now) due = true;
    // (the camera's, then the zoom's: the wide one first, each from its middle outwards, only the tiles the image shows)
    for (const O of [...this.ortho, ...(this.photoAim ? [...this.zoomed].reverse() : [])]) {
      const zoom = O.at >= ORTHO_LEVELS;
      if (!O.want || (zoom ? !O.seen : same(O.valid, O.want) && !due)) continue;
      const cx = zoom ? (O.want.x0 + O.want.x1) / 2 : lonT * O.n,
        cy = zoom ? (O.want.y0 + O.want.y1) / 2 : mercY(sinLat, O.n);
      const todo: [number, number, number][] = [];
      for (let y = O.want.y0; y < O.want.y1; y++)
        for (let x = O.want.x0; x < O.want.x1; x++) {
          if (zoom && !O.seen!.has(`${x}/${y}`)) continue;
          const key = this.orthoKey(O, x, y);
          if (this.orthoInflight.has(key)) continue;
          // (in — or put empty after a failure, asked again when its retry is due)
          if (O.key[orthoSlot(O.span, x, y)] === key) {
            const r = due ? this.orthoRetry.get(key) : undefined;
            if (!r || r.at > now) continue;
          }
          // (one its source has not, or no national source's: none there at once — the coarser levels' imagery)
          const ts = tileSource(NATIONAL, O.n, x, y);
          if (this.orthoNone.has(key) || !ts || O.z > (ts.orthoZ1 ?? 99)) {
            this.putOrtho(O, x, y, null);
            continue;
          }
          todo.push([x, y, (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2]);
        }
      todo.sort((a, b) => a[2] - b[2]);
      for (const [x, y] of todo) {
        if (this.orthoInflight.size >= ORTHO_INFLIGHT || !this.startOk()) return;
        const s0 = performance.now();
        void this.loadOrtho(O, x, y);
        this.started(s0);
      }
    }
  }

  private async loadOrtho(O: OrthoLevel, x: number, y: number) {
    const key = this.orthoKey(O, x, y);
    const ctl = new AbortController();
    this.orthoInflight.set(key, ctl);
    this.orthoAt.set(key, [O, x, y]);
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    const xw = ((x % O.n) + O.n) % O.n;
    const src = tileSource(NATIONAL, O.n, xw, y);
    this.arrivals.begin(key, `ortho:${src?.id ?? "none"}`);
    let col: Uint32Array | null = null;
    let blob: Blob | null = null;
    let none = !src?.orthoUrl;
    let failed = false;
    try {
      const res = src?.orthoUrl ? await fetch(src.orthoUrl(O.z, xw, y), { signal: ctl.signal }) : null;
      if (!res) {
        // (no source: none)
      } else if (res.status === 404) none = true;
      else if (!res.ok) throw new Error(`HTTP ${res.status}`);
      else {
        // (decoded and brought into the Blue Marble's colours off the page's thread — tile-decode.ts orthoWords)
        blob = await res.blob();
        if (src!.orthoEmpty?.(blob)) none = true;
        else {
          const E = src!.orthoHoles?.(blob) ? eoxUnder(O.z, xw, y) : null;
          const under = E && { blob: await parentBlob(E.url), crop: E.crop };
          col = (await decodeOff({ op: "ortho", blob, fit: src!.fit, under })).words ?? null;
        }
        this.arrivals.mark(key, "got");
      }
    } catch {
      // (refused, timed out — offline —: none there this time, asked again in 2, 4, 8 s while in the window — orthoRetry —, then
      // once the window comes back to it)
      failed = true;
      this.arrivals.fail(key);
    } finally {
      clearTimeout(timer);
    }
    if (this.orthoInflight.get(key) !== ctl) {
      if (!this.orthoInflight.has(key)) this.orthoAt.delete(key);
      return; // (cleared meanwhile, or its window gone — dropUnwanted)
    }
    this.orthoAt.delete(key);
    this.orthoInflight.delete(key);
    if (col) this.orthoLoaded++;
    if (col && O.at >= ORTHO_LEVELS) this.zoomStats.loaded++;
    if (failed && !none) {
      const r = this.orthoRetry.get(key) ?? { n: 0, at: 0 };
      r.n++;
      r.at = performance.now() + 2000 * 2 ** (r.n - 1);
      if (r.n <= ORTHO_RETRIES) this.orthoRetry.set(key, r);
      else this.orthoRetry.delete(key);
      if (this.orthoRetry.size > 1024) this.orthoRetry.clear();
    } else this.orthoRetry.delete(key);
    // (the IGN has none there: not asked again)
    if (none) this.orthoNone.add(key);
    if (this.orthoNone.size > 4096) this.orthoNone.clear();
    this.putOrtho(O, x, y, col);
    // (L7b's prototype: shown as it came, then relit once the canopy under it is in — the same tile replaced)
    if (col && blob && this.delightOn && O.z >= DELIGHT_Z && src?.id === "ign") this.delightLater(O, x, y, blob, src.fit);
    this.requestSoon();
  }

  /** (L7b's prototype) a tile's de-lighting queued, DELIGHT_INFLIGHT at a time, the newest first (the camera's) */
  private delightLater(O: OrthoLevel, x: number, y: number, blob: Blob, fit: NationalSource["fit"]) {
    const key = this.orthoKey(O, x, y);
    this.delightQueue.push(async () => {
      // (gone from its window meanwhile: nothing)
      if (!O.key.includes(key) || !this.delightOn) return;
      const xw = ((x % O.n) + O.n) % O.n,
        f = DELIGHT_MARGIN / TILE,
        n = TILE + 2 * DELIGHT_MARGIN;
      let mnh: Float32Array | null = null;
      for (let attempt = 0; attempt < 3 && !mnh; attempt++)
        try {
          await this.delightGate.take();
          const r = await fetch(ignBoxUrl(IGN_MNH, O.z, xw - f, y - f, xw + 1 + f, y + 1 + f, n, n));
          const b = r.ok ? await r.arrayBuffer() : null;
          if (b && b.byteLength === n * n * 4) mnh = new Float32Array(b);
        } catch {
          // (refused now and then over the rate: asked again)
        }
      const left = (why: string) => (this.delightStats.left[why] = (this.delightStats.left[why] ?? 0) + 1);
      if (!mnh) return void left("fetch");
      // (the survey's no-data and the junk resampled into it: none)
      for (let i = 0; i < mnh.length; i++) {
        const h = mnh[i]!;
        if (!Number.isFinite(h) || h < -100 || h > 200) mnh[i] = Number.NaN;
      }
      const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / O.n)));
      const mpp = (TAU * R * Math.cos(lat)) / O.n / TILE;
      // (the Sun and k remembered by the z 13 tile around it)
      const area = `${Math.floor((xw * 2 ** 13) / O.n)}/${Math.floor((y * 2 ** 13) / O.n)}`;
      try {
        const r = await decodeOff({ op: "ortho", blob, fit, delight: { mnh, n, m: DELIGHT_MARGIN, mpp, area } }, "delight");
        const st = r.delight;
        if (st) {
          this.delightStats.ms += st.ms;
          this.delightStats.last = st;
        }
        if (!st?.done || !r.words) return void left(st?.why ?? "none");
        if (!O.key.includes(key) || !this.delightOn) return;
        this.delightStats.done++;
        this.putOrtho(O, x, y, r.words);
      } catch {
        left("decode");
      }
    });
    this.delightPump();
  }
  private delightPump() {
    while (this.delightRunning < DELIGHT_INFLIGHT && this.delightQueue.length) {
      const job = this.delightQueue.pop()!;
      this.delightRunning++;
      void job().finally(() => {
        this.delightRunning--;
        this.delightPump();
      });
    }
    // (a long flight's backlog: the oldest dropped)
    if (this.delightQueue.length > 64) this.delightQueue.splice(0, this.delightQueue.length - 64);
  }

  /** An orthophoto's tile into its window's slot (its imagery; null: none there — the coarser levels'): its level's layer of
   *  the orthophotos' texture, its mips made from it alone (T9a) */
  private putOrtho(O: OrthoLevel, x: number, y: number, col: Uint32Array | null) {
    if (this.probe || !inside(O.want, x, y)) return;
    const p0 = this.pubProbe ? performance.now() : 0;
    const key = this.orthoKey(O, x, y);
    O.key[orthoSlot(O.span, x, y)] = key;
    if (col) this.arrivals.mark(key, "put");
    this.queuePhoto(O, x, y, col);
    if (this.pubProbe) this.pubNow.putMs += performance.now() - p0;
  }
  /** (J2-1: the page queued, written and published at an image's start — publish) */
  private queuePhoto(O: OrthoLevel, x: number, y: number, col: Uint32Array | null) {
    const s = orthoSlot(O.span, x, y);
    const key = this.orthoKey(O, x, y);
    const write = () => this.timed(() => this.writeOrtho(O, O.at, s, key, col));
    this.pages.queue(`o${O.at}/${s}`, O.z, x, y, "ortho", TILE * TILE * 4, write, performance.now());
  }
  /** J2-1: an orthophoto's page written to the GPU (publish) — its texels and its mips —, the slot's page now that tile's */
  private writeOrtho(O: OrthoLevel, k: number, s: number, ok: string, col: Uint32Array | null) {
    const ox = (s % O.span) * TILE,
      oy = Math.floor(s / O.span) * TILE;
    // (an 8-tile window — T8e —: the 2048² texture's layer, after the relief levels')
    const big = O.span > ORTHO_SPAN;
    const tex = big ? this.imagery2k : this.orthoTexture;
    const layer = k >= ORTHO_LEVELS ? this.zoomLayer0 + k - ORTHO_LEVELS : big ? ORTHO_2K_LAYER0 + k : k;
    if (k >= ORTHO_LEVELS && this.zoomLayer0 < 0) return;
    if (this.filtered && tex.width > 1) {
      this.device.queue.writeTexture(
        { texture: tex, origin: [ox, oy, layer] },
        (col ?? new Uint32Array(TILE * TILE)) as Uint32Array<ArrayBuffer>,
        { bytesPerRow: TILE * 4 },
        [TILE, TILE, 1],
      );
      this.pubWrote(TILE * TILE * 4);
      this.orthoMips(ox, oy, layer, tex);
    }
    O.pubKey[s] = ok;
    O.pubGen[s] = (O.pubGen[s]! + 1) & 0xfff;
    if (this.pubProbe) this.pubNow.orthos++;
  }

  /** A tile's mips in an imagery texture (its region at each level, from the level above: never its neighbour's) — J2-1: gathered,
   *  made at the image's publication with every other page's, in one submission (flushMips) */
  private orthoMips(ox: number, oy: number, layer: number, tex: GPUTexture = this.orthoTexture) {
    this.mips.add(tex, layer, ox, oy);
    this.askOrthoMip();
  }

  /**
   * J2-1 — the image's publication (the renderer, at the start of each image, before anything of it is encoded; FrameDesc.pages):
   * the pages queued since the last one written to the GPU, nearest the camera first (in their level's tiles, the finer first in a
   * ring), until the budget of the page's thread is spent (PUB_BUDGET_MS, the next page only if it fits — its cost the mean of the last —, raised to PUB_CATCHUP_MS once a page has waited PUB_CATCHUP_AFTER_MS —
   * a cold load's backlog —; all of them for the leak probe) — at least one; every mip of every page written made in one encoder
   * and one submission; then the levels those pages belong to completed (their rectangles grown over the pages now published). A
   * page arrived during the image (a tile drawn from memory as the windows move) waits for the next one. Returns the pages written.
   */
  /** the image's budget opened at the last image's end (pubFrame) and not yet by a publication */
  private frameOpened = false;
  /** the publication's tail [ms] — its levels completed, its mips encoded and submitted —, a running mean (publish) */
  private pubTailMs = 0.2;
  publish(budgetMs?: number): number {
    const p0 = performance.now();
    // (J2, the peaks: the image's budget opened at the last one's end — pubFrame —, or here when none ended since — a converged image
    // returns before it —; the publication takes what the starts since have left)
    if (!this.frameOpened) this.frame.begin(p0);
    this.frameOpened = false;
    this.putGroups(p0);
    if (!this.pages.size && this.mips.empty) return 0;
    const budget =
      budgetMs ??
      (this.film
        ? Number.POSITIVE_INFINITY
        : Math.min(this.pages.oldest(p0) > PUB_CATCHUP_AFTER_MS ? PUB_CATCHUP_MS : PUB_BUDGET_MS, Math.max(this.frame.left(p0), 0)));
    const rank = (j: PageJob) => {
      const n = 2 ** j.z;
      let dx = j.x - Math.floor(cx0(this.lon) * n);
      dx -= Math.round(dx / n) * n;
      const ring = Math.max(Math.abs(dx), Math.abs(j.y - Math.floor(mercY(this.sinLat, n))));
      return ring * 64 - j.z;
    };
    // (J2, the peaks: the publication's tail — the levels completed, the mips encoded and submitted — within its budget too: its
    // pages written under what that tail leaves, its cost a running mean)
    const done = this.pages.drain(Math.max(budget - this.pubTailMs, 0), rank, () => performance.now());
    const tail0 = performance.now();
    if (done.length) {
      this.pages.version++;
      const levels = new Set<Level>(),
        orthos = new Set<OrthoLevel>();
      for (const j of done) {
        if (j.slot[0] === "o") {
          const k = Number(j.slot.slice(1, j.slot.indexOf("/")));
          const O = this.ortho[k] ?? this.zoomed[k - ORTHO_LEVELS];
          if (O) orthos.add(O);
        } else {
          const L = this.levels[j.z - Z0];
          if (L) levels.add(L);
        }
      }
      for (const L of levels) this.complete(L);
      for (const O of orthos) this.orthoComplete(O);
    }
    this.flushMips();
    const p1 = performance.now();
    this.pubTailMs = 0.8 * this.pubTailMs + 0.2 * (p1 - tail0);
    if (this.pubProbe) this.pubNow.tailMs += p1 - tail0;
    const ms = p1 - p0;
    cpuOf("put", p0);
    this.frame.add(ms);
    // (the loads' trace — load/trace.ts, lane « tiles »: the publication's pages and time, a span on the page's clock)
    if (done.length)
      loadTrace.span("tiles", `published · ${done.length} page${done.length > 1 ? "s" : ""}`, p0, p1, true, {
        pages: done.length,
        waiting: this.pages.size,
      });
    if (this.pubProbe) {
      this.pubNow.putMs += ms;
      this.pubNow.pubMs += ms;
      this.pubNow.waiting = this.pages.size;
    }
    return done.length;
  }

  /** the mips gathered since the last publication made: one render pass a texture, a mip and a layer, a draw a page (its viewport),
   *  each mip from the one above — the sRGB decoded, averaged in linear light, prémultiplied by the coverage —, one submission */
  private flushMips() {
    if (this.mips.empty) return;
    const d = this.device;
    // (its pipeline not in yet — the first images' few ms —: the pages' mips kept queued, made at the next publication — B5)
    if (!this.orthoMip) {
      this.askOrthoMip();
      return;
    }
    const m = this.orthoMip;
    const m0 = this.pubProbe ? performance.now() : 0;
    const enc = d.createCommandEncoder({ label: "imagery mips" });
    let passes = 0;
    for (const { tex, layers } of this.mips.take()) {
      for (let i = 1; i < ORTHO_MIPS; i++) {
        const n = TILE >> i;
        const src = tex.createView({ dimension: "2d-array", baseMipLevel: i - 1, mipLevelCount: 1 });
        for (const { layer, regions } of layers) {
          const group = d.createBindGroup({
            layout: m.pipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: m.uniform, offset: 256 * layer, size: 16 } },
              { binding: 1, resource: src },
            ],
          });
          const pass = enc.beginRenderPass({
            colorAttachments: [
              {
                view: tex.createView({ dimension: "2d", baseMipLevel: i, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }),
                loadOp: "load",
                storeOp: "store",
              },
            ],
            label: "imagery mips",
          });
          pass.setPipeline(m.pipeline);
          pass.setBindGroup(0, group);
          for (const r of regions) {
            pass.setViewport(r.ox >> i, r.oy >> i, n, n, 0, 1);
            pass.setScissorRect(r.ox >> i, r.oy >> i, n, n);
            pass.draw(3);
          }
          pass.end();
          passes++;
        }
      }
    }
    d.queue.submit([enc.finish()]);
    if (this.pubProbe) {
      this.pubNow.submits++;
      this.pubNow.mipPasses += passes;
      this.pubNow.mipMs += performance.now() - m0;
    }
  }

  /** A relief level's tile's imagery into its filtered texture (T9b): its window's layer — the 1024² texture's or the 2048²
   *  one's —, alpha its coverage (the night's lights stay in the relief texture's alpha), its mips; none: cleared */
  private putImagery(L: Level, s: number, col: Uint32Array | null) {
    if (L.z > IMG_Z1 || !this.filtered || this.probe) return;
    const big = L.span * TILE > ORTHO_CLIP;
    const tex = big ? this.imagery2k : this.orthoTexture;
    if (big && tex.width <= 1) return;
    const layer = big ? L.z - FINE_Z : IMG_LAYER0 + (L.z - Z0);
    const ox = (s % L.span) * TILE,
      oy = Math.floor(s / L.span) * TILE;
    const px = this.scratch(TILE * TILE);
    if (col) for (let i = 0; i < px.length; i++) px[i] = col[i] ? (col[i]! | 0xff000000) >>> 0 : 0;
    else px.fill(0);
    this.device.queue.writeTexture({ texture: tex, origin: [ox, oy, layer] }, px, { bytesPerRow: TILE * 4 }, [TILE, TILE, 1]);
    this.pubWrote(px.byteLength);
    this.orthoMips(ox, oy, layer, tex);
    // (T9c: the night's lights — GIBS's, z ≤ 8: their imagery's alpha — in their own layer, rgb the coverage; the relief's texture
    // holds the heights alone)
    // (NU1: the street levels' lights — VIIRS's along their streets, the imagery's alpha — in their own layer of the 1024² texture,
    // rgb the coverage; a 2048² window's at half its resolution, its 2 × 2 means)
    if (L.z >= ROAD_Z0 && this.orthoTexture.width > 1) {
      const ll = IMG_ROADS0 + (L.z - ROAD_Z0);
      const tex1 = this.orthoTexture;
      if (!big) {
        const lights = this.scratch(TILE * TILE);
        // (PLAN-J8 J8-E: g the inland water — waterOf —, r and b the coverage)
        const wat = col ? waterOf.get(col) : undefined;
        if (col) this.waterTiles[wat ? "with" : "without"]++;
        if (col)
          for (let i = 0; i < lights.length; i++)
            lights[i] = col[i] ? ((col[i]! & 0xff000000) | 0xff00ff | ((wat ? wat[i]! : 0) << 8)) >>> 0 : 0;
        else lights.fill(0);
        this.device.queue.writeTexture({ texture: tex1, origin: [ox, oy, ll] }, lights, { bytesPerRow: TILE * 4 }, [TILE, TILE, 1]);
        this.pubWrote(lights.byteLength);
        this.orthoMips(ox, oy, ll, tex1);
      } else {
        const H = TILE >> 1;
        const lights = this.scratch(H * H);
        const wat = col ? waterOf.get(col) : undefined;
        if (col) this.waterTiles[wat ? "with" : "without"]++;
        if (col)
          for (let j = 0; j < H; j++)
            for (let i = 0; i < H; i++) {
              // (the 2 × 2 texels' lights averaged — unrolled: an array a texel was 16 384 allocated a page)
              const b = 2 * j * TILE + 2 * i;
              const w0 = col[b]!,
                w1 = col[b + 1]!,
                w2 = col[b + TILE]!,
                w3 = col[b + TILE + 1]!;
              const n = (w0 ? 1 : 0) + (w1 ? 1 : 0) + (w2 ? 1 : 0) + (w3 ? 1 : 0);
              const a = (w0 ? w0 >>> 24 : 0) + (w1 ? w1 >>> 24 : 0) + (w2 ? w2 >>> 24 : 0) + (w3 ? w3 >>> 24 : 0);
              // (the water's 2 × 2 bytes averaged — near enough in their sRGB encoding for a cover)
              const g = wat ? (wat[b]! + wat[b + 1]! + wat[b + TILE]! + wat[b + TILE + 1]!) >> 2 : 0;
              lights[j * H + i] = n ? ((Math.round(a / n) << 24) | 0xff00ff | (g << 8)) >>> 0 : 0;
            }
        else lights.fill(0);
        this.device.queue.writeTexture({ texture: tex1, origin: [ox >> 1, oy >> 1, ll] }, lights, { bytesPerRow: H * 4 }, [H, H, 1]);
        this.pubWrote(lights.byteLength);
      }
    }
    if (L.z <= GIBS_Z1 && !big) {
      const lights = this.scratch(TILE * TILE);
      if (col) for (let i = 0; i < lights.length; i++) lights[i] = col[i] ? ((col[i]! & 0xff000000) | 0xffffff) >>> 0 : 0;
      else lights.fill(0);
      const ll = IMG_LIGHT0 + (L.z - Z0);
      this.device.queue.writeTexture({ texture: tex, origin: [ox, oy, ll] }, lights, { bytesPerRow: TILE * 4 }, [TILE, TILE, 1]);
      this.pubWrote(lights.byteLength);
      this.orthoMips(ox, oy, ll, tex);
    }
  }

  private orthoComplete(O: OrthoLevel) {
    const w = O.want;
    if (!w) return;
    for (let y = w.y0; y < w.y1; y++)
      for (let x = w.x0; x < w.x1; x++) if (O.pubKey[orthoSlot(O.span, x, y)] !== this.orthoKey(O, x, y)) return;
    if (!same(O.valid, w)) {
      O.valid = w;
      this.pages.version++;
      for (let y = w.y0; y < w.y1; y++) for (let x = w.x0; x < w.x1; x++) this.arrivals.mark(this.orthoKey(O, x, y), "drawn");
    }
  }

  /**
   * The orthophotos' params (the tracer's table: gpu-tables.ts TABLE_ORTHO, trace.wgsl earthImagery), three vec4s a
   * level: the reference in its valid rectangle [px] and the rectangle's corner in its window [px]; the rectangle's
   * size [px], the level's pixels per radian, on (1); its layer, its quadrant's corner in it [px], its z.
   */
  orthoParams(): Float32Array<ArrayBuffer> {
    const f = new Float32Array(ORTHO_PARAM_VEC4S * 4);
    for (let k = 0; k < ORTHO_LEVELS; k++) {
      const O = this.ortho[k]!;
      this.photoParams(f, 12 * k, O, O.span > ORTHO_SPAN ? ORTHO_2K_LAYER0 + k : k);
    }
    // (the box the relief's levels take the IGN's imagery in — z 9 … 14: theirs a photograph there too —, and whether)
    const B = this.photoBox ?? NO_BOX,
      rad = Math.PI / 180;
    f.set([B.west * rad, B.south * rad, B.east * rad, B.north * rad], 12 * ORTHO_LEVELS);
    f.set([this.orthoOn ? 1 : 0, this.zoomParams().finest, 0, 0], 12 * ORTHO_LEVELS + 4);
    return f;
  }
  /** a window's three vec4s (orthoParams), its layer in its texture */
  private photoParams(f: Float32Array, o: number, O: OrthoLevel, layer: number) {
    const v = O.valid;
    // (its window's side [texels] — 1024, or 2048: the tracer's texture and its coordinates' scale)
    const side = O.span * TILE;
    f.set([layer, side, 0, O.z], o + 8);
    if (!v) return;
    const S = O.n * TILE;
    let ax = (this.lon / TAU + 0.5) * S - v.x0 * TILE;
    ax -= Math.round(ax / S) * S;
    const ay = mercY(this.sinLat, O.n) * TILE - v.y0 * TILE;
    f.set([ax, ay, (((v.x0 * TILE) % side) + side) % side, (v.y0 * TILE) % side], o);
    f.set([(v.x1 - v.x0) * TILE, (v.y1 - v.y0) * TILE, S / TAU, 1], o + 4);
  }

  /**
   * The levels' heights at q (unit, the Earth's axes) for a footprint foot [m], as the tracer weighs them
   * (trace.wgsl: earthTiles): the finest level within the footprint and the next coarser, blended by the
   * footprint and towards the windows' edges; what is left to the global map in rem.
   */
  /** the ground under q at a footprint [m]: the bare ground, the first half of a far tile's array — its overground, drawn by the GPU, is the
   *  second (I6) */
  heightAt(q: Vec3, foot: number): TileSample {
    let h = 0,
      res = 0,
      rem = 1;
    const cosLat = Math.sqrt(Math.max(1 - q[2] * q[2], 1e-12));
    // (from the reference, as the tracer measures it)
    const c = Math.cos(this.lon),
      s = Math.sin(this.lon);
    const dlon = Math.atan2(-q[0] * s + q[1] * c, q[0] * c + q[1] * s);
    const sz = Math.min(Math.max(q[2], -0.999999), 0.999999);
    const dM = Math.atanh((sz - this.sinLat) / (1 - sz * this.sinLat));
    const zf = Math.log2((TAU * R * cosLat) / (TILE * Math.max(foot, 0.5)));
    let zTop = 0,
      zw = 0;
    for (let l = LEVELS - 1; l >= 0 && rem > 1e-4; l--) {
      const L = this.levels[l]!;
      const v = L.valid;
      if (!v) continue;
      const wz = Math.min(Math.max(zf - L.z + 1, 0), 1);
      if (wz <= 0) continue;
      const S = L.n * TILE;
      let ax = (this.lon / TAU + 0.5) * S - v.x0 * TILE;
      if (ax > S / 2) ax -= S;
      else if (ax < -S / 2) ax += S;
      const ay = mercY(this.sinLat, L.n) * TILE - v.y0 * TILE;
      const px = ax + (dlon * S) / TAU,
        py = ay - (dM * S) / TAU;
      const w = wz * edge(px, py, (v.x1 - v.x0) * TILE, (v.y1 - v.y0) * TILE);
      if (w <= 0) continue;
      const texel = (TAU * R * cosLat) / S;
      // (the cubic's texels held within the valid rectangle: a window drawn before it is whole — T8i — has empty slots beside it,
      // a texel or two past its edge — read there, a TypeError on null (reported by Sam, 4 Nov 2026: terrainAhead → gearHeight →
      // heightAt). The edge's weight there is under a thousandth: the tracer reads what its texture holds, the same to that)
      const wTex = (v.x1 - v.x0) * TILE,
        hTex = (v.y1 - v.y0) * TILE;
      const at = (i: number, j: number) => {
        const gx = v.x0 * TILE + Math.min(Math.max(i, 0), wTex - 1),
          gy = v.y0 * TILE + Math.min(Math.max(j, 0), hTex - 1);
        const tx = Math.floor(gx / TILE),
          ty = Math.floor(gy / TILE);
        // (J2-1: the heights the GPU draws — the page published —, not a newer tile's still queued: the contact is the ground drawn)
        const d = L.pubData[this.slotOf(L, tx, ty)],
          k = (gy - ty * TILE) * TILE + (gx - tx * TILE);
        if (!d) return 0;
        return d[k]!;
      };
      const hz = sampleLevel(at, px, py, zf - L.z, texel);
      if (!zTop) {
        zTop = L.z;
        zw = w;
      }
      h += rem * w * hz;
      // (the data's own resolution: a survey's its texel, the global data's no finer than SRTM's — the nearest texel's mark)
      const fine = isFine(at(Math.floor(px), Math.floor(py)));
      res += rem * w * Math.max(texel, fine ? TILE_RES_FINE : TILE_RES_MIN);
      rem *= 1 - w;
    }
    return { h, res, rem, z: zTop, zw };
  }

  /**
   * PLAN-J2 J2-2 — the contact ground under q (the crafts', their autopilots', heightOverGround's: renderer → earthHeightSampler):
   * the ground drawn (heightAt — the CPU's = the GPU's, J2-1) wherever it holds the contact's level there in full; else, near a craft
   * held (setAnchors), that level's own heights round it — the tiles the world keeps for it whatever the camera. Before J2-2 the
   * ground under a craft followed the camera's windows: a camera 1.5 km off, the craft's tile out of the fine levels, its ground
   * fell to a coarser level (z 15 for z 17 — metres on a hillside).
   */
  groundAt(q: Vec3, foot: number): TileSample {
    const t = this.heightAt(q, foot);
    // (the drawn ground holding the finest contact level there in full — the camera aboard, the common case —: it, nothing more
    // sampled)
    if (!this.anchorPts.length || t.z > this.anchorZs[0]! || (t.z === this.anchorZs[0] && t.zw >= 1 - 1e-6)) return t;
    const a = contactOf(t, this.anchorAt(q, foot));
    if (a !== t) this.contactStats.fromAnchor++;
    return a;
  }

  /** the contact level's heights at q from the tiles held round the crafts (or published), at a footprint; null: not all in */
  private anchorAt(q: Vec3, foot: number): TileSample | null {
    const sz = Math.min(Math.max(q[2], -0.999999), 0.999999);
    const cosLat = Math.sqrt(Math.max(1 - sz * sz, 1e-12));
    const lon = Math.atan2(q[1], q[0]);
    const zf = Math.log2((TAU * R * cosLat) / (TILE * Math.max(foot, 0.5)));
    for (const z of this.anchorZs) {
      // (a footprint coarser than the level: the drawn ground's own blend)
      if (zf < z) continue;
      const L = this.levels[z - Z0]!;
      const S = L.n * TILE;
      const gx = cx0(lon) * S,
        gy = mercY(sz, L.n) * TILE;
      // (the 6 × 6 texels the cubic reads, from x0 − 2: one or two tiles an axis)
      const x0 = Math.floor(gx - 0.5) - 2,
        y0 = Math.floor(gy - 0.5) - 2;
      const tx0 = Math.floor(x0 / TILE),
        ty0 = Math.floor(y0 / TILE);
      const tx1 = Math.floor((x0 + 5) / TILE),
        ty1 = Math.floor((y0 + 5) / TILE);
      if (ty0 < 0 || ty1 >= L.n) continue;
      const d: (Float32Array | null)[] = [];
      for (let ty = ty0; ty <= ty1; ty++)
        for (let tx = tx0; tx <= tx1; tx++) {
          const key = `${z}/${((tx % L.n) + L.n) % L.n}/${ty}`;
          const s = this.slotOf(L, tx, ty);
          // (published — the GPU's —, else the world's held tile)
          // (drawn no more: the slot's last state may be older than the held one)
          const drawn = L.pubKey[s] === key ? (L.pubData[s] ?? null) : null;
          const held = drawn && inside(L.valid, tx, ty) ? null : (this.anchorJoins.get(key)?.h ?? this.anchorH.get(key)?.h ?? null);
          d.push(held ?? drawn);
        }
      if (d.some((v) => !v)) continue;
      const wTiles = tx1 - tx0 + 1;
      const at = (i: number, j: number) => {
        const gi = i + tx0 * TILE,
          gj = j + ty0 * TILE;
        const tx = Math.floor(gi / TILE),
          ty = Math.floor(gj / TILE);
        return d[(ty - ty0) * wTiles + (tx - tx0)]![(gj - ty * TILE) * TILE + (gi - tx * TILE)]!;
      };
      const px = gx - tx0 * TILE,
        py = gy - ty0 * TILE;
      const texel = (TAU * R * cosLat) / S;
      const h = sampleLevel(at, px, py, zf - z, texel);
      const fine = isFine(at(Math.floor(px), Math.floor(py)));
      return { h, res: Math.max(texel, fine ? TILE_RES_FINE : TILE_RES_MIN), rem: 0, z, zw: 1 };
    }
    return null;
  }

  /** the contact level at a place [°]: the finest the windows would hold there low over it — the IGN's (national sources') z 17 in
   *  their boxes with their relief on (an offline zone's own at most), the global data's z 14 elsewhere. Not the camera's nor the
   *  graphics' choice */
  contactLevel(latD: number, lonD: number): number {
    const B = nationalBoxNear(latD, lonD) ?? NO_BOX;
    const inNational = latD > B.south - 0.1 && latD < B.north + 0.1 && lonD > B.west - 0.1 && lonD < B.east + 0.1;
    if (!this.reliefOn || !inNational) return ZG1;
    return Math.max(Math.min(Z1, this.held?.(latD, lonD)?.reliefZ1 ?? Z1), Z0);
  }

  /**
   * The tiles the windows will want over places the craft is coming to (arrival-prefetch.ts: the landing site's approach, asked ahead
   * during the entry), as `update` would choose them with the camera there: each place's height over the ground [m], the pixel's angle
   * now — the relief's levels to the finest its height asks (the national survey's past z 14, in its box, its relief on), each its
   * window's span round the place; the orthophotos' by the height, in their box. Nothing loaded, nothing changed.
   */
  arrivalTiles(
    points: readonly { lat: number; lon: number; agl: number }[],
    pixAngle: number,
  ): { relief: [number, number, number][]; ortho: [number, number, number][] } {
    const relief = new Map<string, [number, number, number]>(),
      ortho = new Map<string, [number, number, number]>();
    const add = (m: Map<string, [number, number, number]>, z: number, n: number, span: number, lonR: number, sinLat: number) => {
      const cx = (lonR / TAU + 0.5) * n,
        cy = mercY(sinLat, n);
      const mid = span / 2;
      const x0 = Math.round(cx) - mid,
        y0 = Math.min(Math.max(Math.round(cy) - mid, 0), n - span);
      for (let y = y0; y < y0 + span; y++)
        for (let x = x0; x < x0 + span; x++) {
          const xw = ((x % n) + n) % n;
          m.set(`${z}/${xw}/${y}`, [z, xw, y]);
        }
    };
    for (const p of points) {
      const la = (p.lat * Math.PI) / 180,
        lo = (p.lon * Math.PI) / 180;
      const sinLat = Math.sin(la),
        cosLat = Math.max(Math.cos(la), 1e-3);
      const alt = Math.max(p.agl, 1);
      const zNeed = Math.min(Math.ceil(Math.log2((TAU * R * cosLat) / (TILE * Math.max(alt * pixAngle, 0.5)))), ZG1);
      const B = nationalBoxNear(p.lat, p.lon) ?? NO_BOX;
      const inNational = p.lat > B.south - 0.1 && p.lat < B.north + 0.1 && p.lon > B.west - 0.1 && p.lon < B.east + 0.1;
      const zFine =
        this.reliefOn && inNational ? Math.min(Math.ceil(Math.log2((TAU * R * cosLat) / (TILE * Math.max(alt * pixAngle, 0.5)))), Z1) : ZG1;
      for (const L of this.levels) {
        if (L.z > ZG1 && L.z > zFine) continue;
        if (L.z <= ZG1 && L.z > zNeed) continue;
        add(relief, L.z, L.n, L.span, lo, sinLat);
      }
      const BO = nationalBoxNear(p.lat, p.lon, true) ?? NO_BOX;
      if (!this.orthoOn || p.lat < BO.south - 0.1 || p.lat > BO.north + 0.1 || p.lon < BO.west - 0.1 || p.lon > BO.east + 0.1) continue;
      const zO = Math.min(Math.ceil(Math.log2((TAU * R * cosLat) / (TILE * Math.max(alt * pixAngle, 0.1)))), ORTHO_Z1);
      for (const O of this.ortho) if (O.z <= zO) add(ortho, O.z, O.n, O.span, lo, sinLat);
    }
    // (the coarse levels first: the ground seen from farthest, the fall's first)
    const byZ = (a: [number, number, number], b: [number, number, number]) => a[0] - b[0];
    return { relief: [...relief.values()].sort(byZ), ortho: [...ortho.values()].sort(byZ) };
  }

  /**
   * PLAN-J2 J2-2 — the crafts whose ground the world holds (the renderer, each image: the flown craft; c on the Earth's axes [its
   * equatorial radii], agl its height over the ground [m]): one under ANCHOR_AGL_M has its contact level's tiles round it — and
   * round where it will be in ANCHOR_LEAD_S — held: taken from a window's slot or the memory when there (the same arrays: no copy),
   * kept as they arrive (put, keep, refine), loaded when no window wants them (`load` into memory, their national heights first in
   * the IGN's queue). The windows still follow the camera; only the contact reads these (groundAt).
   */
  setAnchors(list: readonly { c: Vec3; agl: number; id?: string }[]) {
    const now = performance.now();
    const tiles = new Map<string, [Level, number, number]>();
    const zs = new Set<number>();
    const seen = new Set<string>();
    for (const [i, a] of list.slice(0, ANCHOR_MAX).entries()) {
      if (!(a.agl < ANCHOR_AGL_M)) continue;
      const g = cartToGeodetic(1, WGS84_F, a.c);
      const z = this.contactLevel((g.lat * 180) / Math.PI, (g.lon * 180) / Math.PI);
      const L = this.levels[z - Z0];
      if (!L) continue;
      zs.add(z);
      const fx = cx0(g.lon) * L.n,
        fy = mercY(Math.sin(g.lat), L.n);
      const pts: [number, number][] = [[fx, fy]];
      // (each craft led along its motion, measured from its own last place — by its id: the flown craft's and the one the camera
      // follows kept apart, a craft that comes or goes never lending its place to another's)
      {
        const id = a.id ?? `#${i}`;
        seen.add(id);
        const p = this.anchorLast.get(id);
        const dt = p && p.z === z ? (now - p.t) / 1000 : 0;
        let v: [number, number] = p && p.z === z && dt < 1 ? p.v : [0, 0];
        if (p && dt > 0.005 && dt < 1) {
          let dx = fx - p.x;
          dx -= Math.round(dx / L.n) * L.n;
          const dy = fy - p.y;
          // (a jump — placed elsewhere —: no motion learnt from it)
          if (Math.hypot(dx, dy) > ANCHOR_LEAD_TILES) v = [0, 0];
          else {
            const k = Math.min(dt / 0.25, 1);
            v = [v[0] + (dx / dt - v[0]) * k, v[1] + (dy / dt - v[1]) * k];
          }
        }
        if (!p || dt > 0.005 || p.z !== z) this.anchorLast.set(id, { x: fx, y: fy, t: now, z, v });
        let lx = v[0] * ANCHOR_LEAD_S,
          ly = v[1] * ANCHOR_LEAD_S;
        const l = Math.hypot(lx, ly);
        if (l > ANCHOR_LEAD_TILES) {
          lx *= ANCHOR_LEAD_TILES / l;
          ly *= ANCHOR_LEAD_TILES / l;
        }
        // (its path sampled every half tile: no tile skipped between)
        const n = Math.ceil(l / 0.5);
        if (l > 0.05) for (let j = 1; j <= n; j++) pts.push([fx + (lx * j) / n, fy + (ly * j) / n]);
      }
      for (const [j, [px, py]] of pts.entries()) {
        const m = j ? ANCHOR_MARGIN : ANCHOR_JOIN;
        for (let y = Math.floor(py - m); y <= Math.floor(py + m); y++)
          for (let x = Math.floor(px - m); x <= Math.floor(px + m); x++) {
            if (y < 0 || y >= L.n) continue;
            const xw = ((x % L.n) + L.n) % L.n;
            tiles.set(`${z}/${xw}/${y}`, [L, xw, y]);
          }
      }
    }
    for (const id of [...this.anchorLast.keys()]) if (!seen.has(id)) this.anchorLast.delete(id);
    this.anchorTiles = tiles;
    this.anchorZs = [...zs].sort((a, b) => b - a);
    this.anchorPts = list.length && tiles.size ? list.slice(0, ANCHOR_MAX) : [];
    for (const k of this.anchorH.keys()) if (!tiles.has(k)) this.anchorH.delete(k);
    let held = 0;
    for (const [k, [L, x, y]] of tiles) {
      const e = this.anchorH.get(k);
      if (e && e.gen === this.gen) {
        held++;
        continue;
      }
      // (in a window's slot — its newest heights, never a stand-in's — or in memory: the same array)
      const s = this.slotOf(L, x, y);
      const h = L.key[s] === k && L.data[s] && !this.standInKeys.has(k) ? L.data[s] : (this.cache.get(k)?.h ?? null);
      if (h) {
        this.anchorH.set(k, { h, gen: this.gen });
        held++;
        continue;
      }
      // (a window wants it: it loads it — kept as it arrives —; else loaded into memory, whatever the windows)
      if (this.wantHas(L, x, y) || this.inflight.has(k)) continue;
      const f = this.failures.get(k);
      // (a few loads past the windows' own limit: a craft's ground never waits for the view's tiles)
      if ((f && now < f.at) || this.inflight.size >= MAX_INFLIGHT + ANCHOR_LOADS) continue;
      // (J2, the peaks: under the image's budget, before every other start of the image — setAnchors comes before update)
      if (!this.startOk()) continue;
      this.contactStats.loads++;
      const s0 = performance.now();
      void this.load(L, x, y, true);
      this.started(s0);
    }
    this.joinAnchors();
    this.contactStats.anchors = this.anchorPts.length;
    this.contactStats.tiles = tiles.size;
    this.contactStats.held = held;
  }
  /**
   * The held tiles joined to the global data beside them as the drawn ones are (`joined`): a craft near a survey's edge stood on another
   * ground — by the whole step, metres — once a view had drawn its tile (found by tests/zoom-contact.test.ts, 2 Jan 2027: a zoom from 4 km
   * over it). Not to a neighbour whose own survey is on its way: that join goes as it comes.
   */
  private joinAnchors() {
    const heldAt = (L: Level, x: number, y: number) => {
      const k = `${L.z}/${((x % L.n) + L.n) % L.n}/${y}`;
      return this.inflight.has(k) || this.refining.has(k) ? null : (this.anchorH.get(k)?.h ?? null);
    };
    for (const [k, [L, x, y]] of this.anchorTiles) {
      const own = this.anchorH.get(k)?.h;
      if (!own || !surveyed(own)) {
        this.anchorJoins.delete(k);
        continue;
      }
      const from: (Float32Array | null)[] = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) from.push(dx || dy ? heldAt(L, x + dx, y + dy) : own);
      // (the same arrays, their sides as they were — a coast's heights are corrected in place —: as it is)
      const was = this.anchorJoins.get(k);
      if (was && from.every((h, i) => h === was.from[i] && (!h || sameEdges(was.edges[i]!, h)))) continue;
      const h = seamed(own, (dx, dy) => from[(dy + 1) * 3 + dx + 1]!, this.texelAt(L, y));
      this.anchorJoins.set(k, { from, edges: from.map((e) => e && edgesOf(e)), h });
    }
    for (const k of this.anchorJoins.keys()) if (!this.anchorTiles.has(k)) this.anchorJoins.delete(k);
  }
  /** a level's window wants a tile (x wrapped or not) */
  private wantHas(L: Level, x: number, y: number) {
    return inside(L.want, x, y) || inside(L.want, x - L.n, y) || inside(L.want, x + L.n, y);
  }
  /**
   * The zoom's finer grid's tiles (terrain-zoom-fine.ts): a survey's alone, read where the loader has them already, else asked for it and
   * given to it — never put in a window, in the memory nor round a craft: what is touched cannot depend on where one looks.
   */
  readonly zoomSource: FineSource = {
    held: (z, x, y) => {
      const L = this.levels[z - Z0]!,
        k = this.keyOf(L, x, y),
        s = this.slotOf(L, x, y);
      const h = L.key[s] === k && !this.standInKeys.has(k) ? L.data[s] : this.cache.get(k)?.h;
      return h && surveyed(h) ? h : null;
    },
    get: async (z, x, y, signal) => {
      const n = 2 ** z,
        xw = ((x % n) + n) % n;
      const src = this.reliefOn ? tileSource(NATIONAL, n, xw, y) : null;
      if (!src || z < src.heightsFrom) return null;
      const all = AbortSignal.any([signal, AbortSignal.timeout(NATIONAL_TIMEOUT_MS)]);
      const h = await nationalHeights(src, z, xw, y, all);
      if (!surveyed(h)) return null;
      return flattenInland(z, xw, y, h, all, true, src.id === "ign");
    },
    // (after everything the ground waits for: the windows', the crafts', the photographs')
    idle: () => !this.inflight.size && !this.refining.size && !this.nationalQueue.length && !this.orthoInflight.size && !this.anyPending,
    // (the IGN's one at a time: a craft's own never waits for more than one turn of its rate)
    together: (z, x, y) => (tileSource(NATIONAL, 2 ** z, x, y)?.id === "ign" ? 1 : 3),
  };
  /** a tile's heights arriving (a load, a refine, the memory, a put): kept if a craft's ground wants them (never a stand-in's) */
  private anchorSeen(key: string, h: Float32Array) {
    if (this.anchorTiles.has(key) && !this.standInKeys.has(key)) this.anchorH.set(key, { h, gen: this.gen });
  }

  /**
   * PLAN-J2 J2-2 — the contact under a place [°] (a read for the tests and the e2e, nothing changed): the tiles' height there above
   * the sea [m] — before the detail, the runways' grading and the geoid (earthHeightSampler) —, the level it comes from, whether
   * from the drawn ground or the world's held tiles, and the drawn ground's own finest level and weight there.
   */
  contactAt(latD: number, lonD: number) {
    const la = (latD * Math.PI) / 180,
      lo = (lonD * Math.PI) / 180;
    const q: Vec3 = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const t = this.heightAt(q, 0.05);
    const g = this.anchorPts.length ? contactOf(t, this.anchorAt(q, 0.05)) : t;
    return {
      h: g.h,
      rem: g.rem,
      z: g.z,
      src: g === t ? "drawn" : "anchor",
      drawnH: t.h,
      drawnZ: t.z,
      drawnW: t.zw,
      contactZ: this.contactLevel(latD, lonD),
      ...this.contactStats,
    };
  }
}

/**
 * A tile's imagery (GIBS: the day's colour, the night's lights), packed rgba8 — the day's sRGB, the
 * lights' level —, never 0 (the tracer's mark of none); null if either will not come. The lights on the
 * global night map's scale (its Black Marble: a ground of 0.07 under them, cities bloomed to 1): VIIRS's
 * sharper, darker levels v as 0.07 + 0.93 · min(1.06 √v, 1) — its 99.5th percentile over the cities of
 * Japan, Europe and the United States at 1, as the map's.
 */
// (the z 8 lights' tiles the finer levels share — a z 13 window's sixteen tiles under one or four of them:
// fetched once, kept for the last few, never cancelled by one tile's abort)
const parents = new Map<string, Promise<Blob>>();
function parentBlob(url: string): Promise<Blob> {
  let p = parents.get(url);
  if (!p) {
    // (CM1, ST-05: under a time limit — a stalled request had stayed here, every tile under that parent timed out with it)
    p = fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.blob();
    });
    p.catch(() => {
      if (parents.get(url) === p) parents.delete(url);
    });
    parents.set(url, p);
    if (parents.size > 24) parents.delete(parents.keys().next().value!);
  }
  return p;
}
/** OpenFreeMap's vector tile at z/x/y (z ≤ 14) for its streets (NU1), null if it will not come in 15 s */
export const roadsUrl = (z: number, x: number, y: number) => `https://tiles.openfreemap.org/planet/latest/${z}/${x}/${y}.pbf`;
// (the vector tiles in, the last few kept — a z 13 one serves its four z 14 tiles —, never cancelled by one tile's abort)
const roadFiles = new Map<string, Promise<ArrayBuffer | null>>();
/** (25 Nov 2026) the relief's levels whose ground is levelled under the inland water (water-flatten.ts): a texel of 19 m and finer */
export const FLATTEN_Z0 = 13;
/** the depths, the last tiles' kept, a few asked at once: public services, about a second each */
const depthAsked = new LastUsed<Promise<Float32Array | null>>(64);
const depthIn = new Map<string, Float32Array>();
/** whether some measured depths are in (their credit) */
export const depthsRead = () => depthIn.size > 0;
let depthActive = 0;
const depthQueue: (() => void)[] = [];
/** the depths' tile over a relief's */
const depthPlace = (z: number, x: number, y: number) => {
  const k = Math.max(z - DEPTH_Z, 0);
  return `${z - k}/${x >> k}/${y >> k}`;
};
function seaDepths(key: string): Promise<Float32Array | null> {
  let p = depthAsked.get(key);
  if (p) return p;
  p = (async () => {
    if (depthActive >= 4) await new Promise<void>((go) => depthQueue.push(go));
    else depthActive++;
    try {
      const [z, x, y] = key.split("/").map(Number) as [number, number, number];
      for (const url of depthUrls(z, x, y)) {
        // (EMODnet's server answers 502 now and then, and the next second well: asked three times before the coarser one)
        let file: ArrayBuffer | null = null;
        for (let n = 0; n < 3 && !file; n++) {
          if (n) await new Promise((ok) => setTimeout(ok, 1200 * n));
          const r = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
          file = r?.ok ? await r.arrayBuffer().catch(() => null) : null;
          if (r && r.status < 500 && !file) break;
        }
        const grid = file && depthGrid(file, z, x, y);
        if (!grid) continue;
        const n = Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z),
          low = fromLowWater(url)
            ? tideReach(await tides.ask(Math.atan(Math.sinh(n)) * (180 / Math.PI), ((x + 0.5) / 2 ** z) * 360 - 180))
            : 0;
        toMeanSea(grid, low);
        depthIn.set(key, grid);
        for (const tell of onDepths) tell(key);
        return grid;
      }
      // (asked again by a tile a minute on)
      setTimeout(() => depthAsked.delete(key), 60_000);
      return null;
    } finally {
      const next = depthQueue.shift();
      if (next) next();
      else depthActive--;
    }
  })();
  for (const old of depthAsked.set(key, p)) depthIn.delete(old);
  return p;
}
/** told of the depths come in, by their tile */
const onDepths = new Set<(key: string) => void>();
/** the heights brought to their coast without their depths: the depths' tile they lack */
const shallow = new WeakMap<Float32Array, string>();
/** where the heights brought to their coast are dry (shore-relief.ts dryMask) */
const dryOf = new WeakMap<Float32Array, Uint8Array>();
function coasted(h: Float32Array, z: number, x: number, y: number, deep: boolean, r: { dry?: Uint8Array; sea?: boolean }) {
  if (r.dry) dryOf.set(h, r.dry);
  shallow.delete(h);
  if (deep || !r.sea) return;
  const place = depthPlace(z, x, y);
  shallow.set(h, place);
  void seaDepths(place);
}
/**
 * A relief tile's ground brought to its coast (shore-relief.ts), in place; whether it has some sea. With its depths if they are in; else
 * a gentle bed, they are asked, and the tiles under them are done again when they come (EarthTiles.depthsIn): nothing waits for them.
 */
async function toCoast(z: number, x: number, y: number, h: Float32Array, signal: AbortSignal): Promise<boolean> {
  if (z < SHORE_Z0) return false;
  let low = Number.POSITIVE_INFINITY;
  for (let i = 0; i < TILE * TILE; i++) if (h[i]! < low) low = h[i]!;
  if (low > SHORE_TOP_M) return false;
  const rk = Math.max(z - ROAD_MVT_Z1, 0),
    sub = { k: rk, x: x - ((x >> rk) << rk), y: y - ((y >> rk) << rk) };
  try {
    const mvt = await fetchRoads(z - rk, x >> rk, y >> rk, signal);
    if (!mvt || signal.aborted) return false;
    const shore = shoreIn(z, x, y);
    const r = await decodeOff({ op: "shore", heights: h.slice(0, TILE * TILE), mvt, z, y, sub, shore });
    if (!r.heights) return false;
    h.set(r.heights, 0);
    coasted(h, z, x, y, !!shore.depth, r);
    return !!r.sea;
  } catch {
    return false;
  }
}
const shoreIn = (z: number, x: number, y: number) => {
  const rk = Math.max(z - ROAD_MVT_Z1, 0);
  return { mvt: `${z - rk}/${x >> rk}/${y >> rk}`, x, depth: depthIn.get(depthPlace(z, x, y)) ?? null };
};
/** (25 Nov 2026) the far levels whose overground (I6, up to HLOD_Z1) is cleared over the inland water (water-flatten.ts clearOverWater):
 *  those whose OpenFreeMap tile the street levels fetch already (night-roads ROAD_Z0 — the offline zones hold it); z 11's kept */
export const OVER_WATER_Z0 = ROAD_Z0;
/**
 * A national relief tile's ground levelled under its inland water (water-flatten.ts — the bed's spikes, a deck's ridge, the river's
 * own surface level): OpenFreeMap's vector tile over it (night-roads' z 13, its square of it), the work in the decode worker. No tile,
 * a failure: the heights as they came.
 */
async function flattenInland(
  z: number,
  x: number,
  y: number,
  h: Float32Array,
  signal: AbortSignal,
  level = true,
  ign = false,
): Promise<Float32Array> {
  const rk = Math.max(z - ROAD_MVT_Z1, 0);
  const sub = { k: rk, x: x - ((x >> rk) << rk), y: y - ((y >> rk) << rk) };
  try {
    const mvt = await fetchRoads(z - rk, x >> rk, y >> rk, signal);
    if (!mvt || signal.aborted) return h;
    const shore = level ? shoreIn(z, x, y) : undefined;
    const r = await decodeOff({ op: "flatten", heights: h.slice(), mvt, z, y, sub, level, hydroX: ign ? x : undefined, shore });
    coasted(h, z, x, y, !!shore?.depth, r);
    if (r.heights && r.heights.length === h.length) h.set(r.heights, 0);
  } catch {
    /* the heights as they came */
  }
  return h;
}
async function fetchRoads(z: number, x: number, y: number, signal: AbortSignal): Promise<ArrayBuffer | null> {
  const url = roadsUrl(z, x, y);
  let p = roadFiles.get(url);
  if (!p) {
    const q: Promise<ArrayBuffer | null> = fetch(url, { signal: AbortSignal.timeout(15_000) })
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
    // (CM1, ST-20: a failure not kept — the tile's streets asked again with its next imagery)
    void q.then((b) => {
      if (!b && roadFiles.get(url) === q) roadFiles.delete(url);
    });
    p = q;
    roadFiles.set(url, p);
    if (roadFiles.size > 24) roadFiles.delete(roadFiles.keys().next().value!);
  }
  const got = await Promise.race([p, new Promise<null>((ok) => signal.addEventListener("abort", () => ok(null), { once: true }))]);
  // (a copy: the bytes handed to the worker are its own — the kept ones serve the other quarters)
  return got ? got.slice(0) : null;
}
async function imagery(
  z: number,
  x: number,
  y: number,
  signal: AbortSignal,
  ortho: NationalSource | null = null,
  roads = false,
  hydro = false,
): Promise<Uint32Array | null | undefined> {
  try {
    // (a file's bytes — the decoding the worker's —, a square of it to enlarge)
    type Got = { blob: Blob; crop: [number, number, number] | null };
    const get = async (url: string, crop?: [number, number, number]): Promise<Got> => {
      // (the shared parent raced against this tile's own abort: a stalled request never holds the tile — nor its
      // slot, nor the heights waiting on it)
      if (crop) {
        if (signal.aborted) throw new Error("aborted");
        let stop = () => {};
        const aborted = new Promise<never>((_, no) => {
          stop = () => no(new Error("aborted"));
          signal.addEventListener("abort", stop, { once: true });
        });
        // (its listener removed when the race is over, the parent's blob in or the tile given up)
        try {
          return { blob: await Promise.race([parentBlob(url), aborted]), crop };
        } finally {
          signal.removeEventListener("abort", stop);
        }
      }
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { blob: await res.blob(), crop: null };
    };
    // (finer than GIBS: EOX's day — over a national source's land its orthophotos instead (the IGN's, swisstopo's), the same
    // grid, EOX's where it has none; the lights' z 8 parent, the tile's square of it enlarged)
    const fine = z > GIBS_Z1;
    const night = nightOf(z, x, y);
    const day = async (): Promise<[Got, NationalSource | null, Got?]> => {
      if (fine && ortho?.orthoUrl)
        try {
          const got = await get(ortho.orthoUrl(z, x, y));
          if (ortho.orthoHoles?.(got.blob)) return [got, ortho, await get(eoxUrl(z, x, y))];
          if (!ortho.orthoEmpty?.(got.blob)) return [got, ortho];
        } catch {
          if (signal.aborted) throw new Error("aborted");
        }
      return [await get(fine ? eoxUrl(z, x, y) : dayUrl(z, x, y)), null];
    };
    // (NU1: a street level — OpenFreeMap's vector tile there, its streets the night's lights' —, by day too since PLAN-J8 J8-E: its
    // rivers and lakes the whole view's water (water-mask.ts); none — refused, timed out —: VIIRS's light as it is, no water, the
    // tile not failed for it. `roads` (the renderer's nightRoads) no longer gates it)
    void roads;
    const street = z >= ROAD_Z0 && z <= IMG_Z1;
    const rk = Math.max(z - ROAD_MVT_Z1, 0);
    const sub = { k: rk, x: x - ((x >> rk) << rk), y: y - ((y >> rk) << rk) };
    const mvt = street ? fetchRoads(z - rk, x >> rk, y >> rk, signal) : Promise.resolve(null);
    // (CM1, ST-05: the night's lights not needed for the day's photograph — refused, or later than NIGHT_GRACE_MS after the day:
    // the day drawn alone, its lights asked again with the tile's imagery — nightless, imageryLater)
    const nightP = get(nightUrl(night.z, night.x, night.y), night.crop ?? undefined).catch((e) => {
      if (signal.aborted) throw e;
      return null;
    });
    // (given up with the tile before the day came: its rejection handled here)
    nightP.catch(() => undefined);
    const [[d, photo, under], roadTile] = await Promise.all([day(), mvt]);
    let grace: ReturnType<typeof setTimeout> | undefined;
    const n = await Promise.race([nightP, new Promise<null>((ok) => (grace = setTimeout(() => ok(null), NIGHT_GRACE_MS)))]).finally(() =>
      clearTimeout(grace),
    );
    // (decoded and brought into the Blue Marble's colours off the page's thread — tile-decode.ts imageryWords)
    const r = await decodeOff({
      op: "imagery",
      day: d.blob,
      dayCrop: d.crop,
      night: n?.blob ?? null,
      nightCrop: n?.crop ?? null,
      fit: photo?.fit ?? null,
      under,
      fine,
      roads: street ? { z, y, mvt: roadTile, sub, hydroX: hydro ? x : undefined } : null,
    });
    if (r.words && !n) nightless.add(r.words);
    if (r.words && r.water) waterOf.set(r.words, r.water);
    return r.words ?? null;
  } catch {
    // (given up with its tile: none; refused, timed out: undefined — asked again while the tile is drawn, imageryLater)
    return signal.aborted &&
      signal.reason !== IMAGERY_TIMEOUT &&
      !(signal.reason instanceof DOMException && signal.reason.name === "TimeoutError")
      ? null
      : undefined;
  }
}

/** a relief tile's imagery (z ≤ 14: the day's photograph, the night's lights in alpha) — exported for its tests */
export const tileImagery = imagery;

/** The night's lights for a tile: its own (to z 8), else its z 8 parent and the square of it the tile covers
 *  (x, y, side [px]: enlarged to the tile). */
export function nightOf(z: number, x: number, y: number): { z: number; x: number; y: number; crop: [number, number, number] | null } {
  if (z <= GIBS_Z1) return { z, x, y, crop: null };
  const k = z - GIBS_Z1,
    side = TILE >> k;
  return { z: GIBS_Z1, x: x >> k, y: y >> k, crop: [(x - ((x >> k) << k)) * side, (y - ((y >> k) << k)) * side, side] };
}

/** EOX's imagery over an orthophotos' tile: its own, or past EOX's finest level the square of that level's over it. */
export function eoxUnder(z: number, x: number, y: number): { url: string; crop: [number, number, number] | null } {
  const k = Math.max(z - IMG_Z1, 0);
  if (!k) return { url: eoxUrl(z, x, y), crop: null };
  const side = TILE >> k;
  return { url: eoxUrl(z - k, x >> k, y >> k), crop: [(x - ((x >> k) << k)) * side, (y - ((y >> k) << k)) * side, side] };
}

/** the reference's longitude in turns from −½ (Mercator's x over the level's width) */
const cx0 = (lon: number) => lon / TAU + 0.5;

/** J2-1, step A: the camera (cx, cy [its level's tiles]) within CAMERA_EDGE of its window's edge or past it — the window recentred.
 *  A window led ahead where the view looks keeps the camera up to ¾ of a tile from its edge, and drifts 0.8 of a tile before it
 *  recentres: looking back on a moving craft the camera went past its own window's edge (measured in play: z 16, an outside view
 *  ahead of the craft). In the common case — looking ahead — it never comes nearer than ¼ of a tile: never recentred by this. */
export const CAMERA_EDGE = 0.2;
export function cameraOutX(w: { x0: number; x1: number }, cx: number, n: number): boolean {
  const x = cx - Math.round((cx - (w.x0 + w.x1) / 2) / n) * n;
  return x < w.x0 + CAMERA_EDGE || x > w.x1 - CAMERA_EDGE;
}
/** (the same across: at the poles' edges the window stays clamped — the caller's) */
export function cameraOutY(w: { y0: number; y1: number }, cy: number): boolean {
  return cy < w.y0 + CAMERA_EDGE || cy > w.y1 - CAMERA_EDGE;
}

/** an orthophotos' tile's slot in its window (span × span: 4, or 8 — T8e) */
export const orthoSlot = (span: number, x: number, y: number) => (((y % span) + span) % span) * span + (((x % span) + span) % span);
/**
 * PLAN-J2 J2-0, the leak probe (EarthTiles.leakProbe): the rectangle a window keeps published while the probe holds it — its valid
 * one, less one tile on an axis it spans whole (the window toroidal: whole, the texel past one edge is the other edge's — the
 * sentinel needs a column of slots of its own; one is enough, both edges meet it across the wrap). The tile taken off is the one
 * farther from `at` (the camera's tile, in the window's coordinates): the windows are led ahead of the craft, the camera's tile can
 * be the last row — taken off, the level no longer covered the ground under the camera. Tiles [x0, x1) × [y0, y1).
 */
export function probePublished(
  valid: { x0: number; y0: number; x1: number; y1: number },
  span: number,
  at: { x: number; y: number } | null = null,
): { x0: number; y0: number; x1: number; y1: number } {
  const r = { ...valid };
  if (valid.x1 - valid.x0 >= span) {
    if (at && at.x - valid.x0 > valid.x1 - 1 - at.x) r.x0++;
    else r.x1--;
  }
  if (valid.y1 - valid.y0 >= span) {
    if (at && at.y - valid.y0 > valid.y1 - 1 - at.y) r.y0++;
    else r.y1--;
  }
  return r;
}

/** J2-2: the contact from the drawn ground t and the crafts' held tiles a — the drawn wherever it holds a's level in full (the CPU's
 *  ground the GPU's), a where it does not */
export function contactOf(t: TileSample, a: TileSample | null): TileSample {
  return !a || t.z > a.z || (t.z === a.z && t.zw >= 1 - 1e-6) ? t : a;
}

/** A level's weight towards its window's edges [px]: none within 2 px of it, full 48 px in. */
export function edge(px: number, py: number, w: number, h: number) {
  const d = Math.min(px, py, w - px, h - py);
  const t = Math.min(Math.max((d - 2) / 46, 0), 1);
  return t * t * (3 - 2 * t);
}

/** A monotone cubic through four samples, at f between the middle two (trace.wgsl monoCubic: Fritsch–Butland's slopes). */
const monoCubic = (p0: number, p1: number, p2: number, p3: number, f: number) => {
  const d0 = p1 - p0,
    d1 = p2 - p1,
    d2 = p3 - p2;
  const m1 = d0 * d1 > 0 ? (2 * d0 * d1) / (d0 + d1) : 0;
  const m2 = d1 * d2 > 0 ? (2 * d1 * d2) / (d1 + d2) : 0;
  const f2 = f * f,
    f3 = f2 * f;
  return (2 * f3 - 3 * f2 + 1) * p1 + (f3 - 2 * f2 + f) * m1 + (-2 * f3 + 3 * f2) * p2 + (f3 - f2) * m2;
};

/** The relief's steepness [m/m] from which the tiles' cubic turns from the B-spline to the monotone one (trace.wgsl TILE_STEEP). */
export const TILE_STEEP = [0.3, 0.8] as const;
/** T1's pre-filter (trace.wgsl TUNE_TILE_PRE): the B-spline's nodes the texels' 3 × 3 binomial */
export const TILE_PRE = true;
const bspline4 = (t: number) => {
  const u = 1 - t;
  return [(u * u * u) / 6, (4 - 6 * t * t + 3 * t * t * t) / 6, (1 + 3 * t + 3 * t * t - 3 * t * t * t) / 6, (t * t * t) / 6];
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * A level's height at (px, py) [its pixels, from its rectangle's corner; texel its size, m]: bilinear, or — its texel more
 * than twice the footprint (mag: by how many octaves larger) — a cubic through its texels, the two blended over an octave
 * (trace.wgsl tileSample, the same): a B-spline where the relief is gentle — smooth over the global data's whole metres
 * (Terrarium's z ≤ 13, SRTM's rounding: its flats drawn as 1 m stairs by the monotone cubic alone — PLAN-REFRACTION-HORIZONS
 * T1) —, the monotone cubic where it is steep or a survey's (a cliff kept a cliff: the B-spline alone rounded Monument
 * Valley's buttes into domes); the share by the cell's four nodes' slopes and marks, blended across it.
 */
export function sampleLevel(at: (i: number, j: number) => number, px: number, py: number, mag: number, texel = 1) {
  const x = px - 0.5,
    y = py - 0.5;
  const x0 = Math.floor(x),
    y0 = Math.floor(y);
  const fx = x - x0,
    fy = y - y0;
  const k = Math.min(Math.max(mag - 1, 0), 1);
  let lin = 0;
  if (k < 1) lin = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  if (k <= 0) return lin;
  // (6 × 6 texels from x0 − 2: the pre-filter's ring)
  const t: number[] = [];
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 6; i++) t.push(TILE_PRE || (i > 0 && i < 5 && j > 0 && j < 5) ? at(x0 + i - 2, y0 + j - 2) : 0);
  const node = (i: number, j: number) => {
    const c = 6 * (j + 1) + i + 1;
    if (!TILE_PRE) return t[c]!;
    // (a gentle node's alone — the steep and the surveyed keep their own: a butte's top not lowered by its foot)
    const blur = (4 * t[c]! + 2 * (t[c - 1]! + t[c + 1]! + t[c - 6]! + t[c + 6]!) + t[c - 7]! + t[c - 5]! + t[c + 5]! + t[c + 7]!) / 16;
    const g = (Math.max(Math.abs(t[c + 1]! - t[c - 1]!), Math.abs(t[c + 6]! - t[c - 6]!)) * 0.5) / Math.max(texel, 1e-3);
    const m = Math.max(smooth(TILE_STEEP[0], TILE_STEEP[1], g), isFine(t[c]!) ? 1 : 0);
    return blur + (t[c]! - blur) * m;
  };
  const wx = bspline4(fx),
    wy = bspline4(fy);
  let bs = 0;
  const rows: number[] = [];
  for (let j = 0; j < 4; j++) {
    bs += wy[j]! * (wx[0]! * node(0, j) + wx[1]! * node(1, j) + wx[2]! * node(2, j) + wx[3]! * node(3, j));
    const c = 6 * (j + 1) + 1;
    rows.push(monoCubic(t[c]!, t[c + 1]!, t[c + 2]!, t[c + 3]!, fx));
  }
  const mono = monoCubic(rows[0]!, rows[1]!, rows[2]!, rows[3]!, fy);
  // (the four nodes' steepness — the larger central difference of the texels — and their survey marks)
  const sn = [0, 1, 2, 3].map((n) => {
    const k0 = 6 * (2 + (n >> 1)) + 2 + (n & 1);
    const g = (Math.max(Math.abs(t[k0 + 1]! - t[k0 - 1]!), Math.abs(t[k0 + 6]! - t[k0 - 6]!)) * 0.5) / Math.max(texel, 1e-3);
    return Math.max(smooth(TILE_STEEP[0], TILE_STEEP[1], g), isFine(t[k0]!) ? 1 : 0);
  });
  const s = (sn[0]! * (1 - fx) + sn[1]! * fx) * (1 - fy) + (sn[2]! * (1 - fx) + sn[3]! * fx) * fy;
  const b = bs + (mono - bs) * s;
  return lin + (b - lin) * k;
}

/**
 * The tiles' coordinates (trace.wgsl tileCoord: longitude from the reference [rad], Mercator's y from it) of the camera's
 * anchor A — on the Earth's squashed axes [radii], float32 values (renderer params 67) —, in float64, from the reference as
 * the tracer has it (cos, sin of its longitude, sine of its latitude: float32): the raster's ground near the camera is read
 * from there plus its small offset (trace.wgsl tileAnchor) — a unit-sphere point in float32 is good to ~0.4 m only.
 */
export function anchorTileCoord(A: readonly number[], cosRef: number, sinRef: number, sinLatRef: number): [number, number] {
  // (geodetic: the squashed z stretched again — trace.wgsl geoQ, EARTH_AB as float32 —, at the anchor's height over the figure:
  // its radius's own geodetic direction taken back to the point's — ellipsoid.ts geodeticDirAt; the camera 2 km up, 7 m)
  const ab = Math.fround(1.0033640898209764);
  const r = Math.hypot(A[0]!, A[1]!, A[2]!);
  const q: [number, number, number] = [A[0]! / r, A[1]! / r, A[2]! / r];
  const s = geodeticDirAt(q, 1 - 1 / ab, (r - 1) * squashedScale(q, 1 - 1 / ab))[2];
  let dl = Math.atan2(A[1]!, A[0]!) - Math.atan2(sinRef, cosRef);
  dl -= TAU * Math.round(dl / TAU);
  return [dl, Math.atanh(s) - Math.atanh(sinLatRef)];
}

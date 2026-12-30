// The Service Worker's rules, pure (tested): what kind of request a URL is, and which cached tiles to
// evict when the tiles' cache is over its budget. Shared by src/sw.ts (the worker) and the tests.

/** How a request is served:
 *  - `immutable`: a hashed build asset (index-a1b2c3d4.js, earth-3z05cvb5.ktx2…) — cache first, forever;
 *  - `shell`: the page and its unhashed files (/, index.html, version.json, the workers, the WASM, docs/) —
 *    network first, the cache when offline;
 *  - `tile`: the Earth's relief (S3 terrarium) and imagery (GIBS, EOX, the IGN's orthophotos) — cache first, under a
 *    budget, LRU;
 *  - `elements`: the station's orbital elements (CelesTrak) — network first, the cache when offline;
 *  - `pass`: anything else (POSTs, dev routes, other origins, the same origin outside this worker's own
 *    app) — straight to the network.
 * A worker's own app is its scope less the directories its build did not make (`dirs`, the build's
 * top-level directories; null — the dev server — the whole scope): the site shares its origin with a
 * preview deployed under it (the CI's test/ — its own worker, its own scope), and the site's worker must
 * neither serve nor cache that app's pages, nor be the one serving them before its worker takes over. */
export type Kind = "immutable" | "shell" | "tile" | "elements" | "pass";

/** the bundler's hash: a dash, eight [a-z0-9], then the extension */
const HASHED = /-[a-z0-9]{8}\.[a-z0-9]+$/;

export function classify(url: string, scope: string, method = "GET", dirs: readonly string[] | null = null): Kind {
  if (method !== "GET") return "pass";
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "pass";
  }
  const home = new URL(scope);
  if (u.origin === home.origin) {
    if (!u.pathname.startsWith(home.pathname)) return "pass";
    const path = u.pathname.slice(home.pathname.length);
    // The crew console owns its navigation and assets. Never serve the simulator shell here.
    if (path === "crew" || path.startsWith("crew/")) return "pass";
    if (path.startsWith("__")) return "pass";
    const dir = path.includes("/") ? path.slice(0, path.indexOf("/")) : null;
    if (dirs && dir !== null && !dirs.includes(dir)) return "pass";
    // Regional pages obey the shared tile LRU, including versioned/hashed page names.
    if (path.startsWith("earth-surface/")) return "tile";
    // (the world's runways — PLAN-RADAR-AAA RD10 —: kept offline as tiles, under the same budget)
    if (path.startsWith("runways/")) return "tile";
    // (PLAN-LUXEMBOURG-AAA LU-H / blocker #2: runtime manifest is network-first; content-addressed cells & hashed ground nets are tiles)
    if (path === "data/lux/manifest.json") return "elements";
    if (path.startsWith("data/lux/")) return "tile";
    return HASHED.test(u.pathname) ? "immutable" : "shell";
  }
  if (u.hostname === "s3.amazonaws.com" && u.pathname.startsWith("/elevation-tiles-prod/")) return "tile";
  if (u.hostname === "gibs.earthdata.nasa.gov") return "tile";
  // (the sea's depths — EMODnet's grid, NOAA's mosaic: shore-relief.ts depthUrls)
  if (u.hostname === "ows.emodnet-bathymetry.eu" && u.pathname === "/wcs") return "tile";
  if (u.hostname === "gis.ngdc.noaa.gov" && u.pathname.endsWith("/DEM_global_mosaic/ImageServer/exportImage")) return "tile";
  if (u.hostname === "tiles.maps.eox.at" && u.pathname.startsWith("/wmts/")) return "tile";
  // (the IGN's orthophotos over France — I1 —: the Géoplateforme's WMTS tiles)
  if (u.hostname === "data.geopf.fr" && u.pathname === "/wmts" && u.searchParams.get("REQUEST") === "GetTile") return "tile";
  // (and its heights — the IGN's relief, I2 —: the WMS-R's grids, one a tile)
  if (u.hostname === "data.geopf.fr" && u.pathname === "/wms-r" && u.searchParams.get("REQUEST") === "GetMap") return "tile";
  // (and its buildings — the BD TOPO, I5 —: the vector tiles of its TMS)
  if (u.hostname === "data.geopf.fr" && u.pathname.startsWith("/tms/1.0.0/BDTOPO/")) return "tile";
  // (and its bridges' surveyed heights — the WFS's 3D sections over a z 14 tile, street cells' format 6 (bdtopo.ts bdtopoDecksUrl) —:
  // kept as a tile, a zone's too)
  if (
    u.hostname === "data.geopf.fr" &&
    u.pathname === "/wfs/ows" &&
    u.searchParams.get("REQUEST") === "GetFeature" &&
    ((u.searchParams.get("TYPENAMES") ?? "").includes("BDTOPO_V3:troncon_de_route") ||
      u.searchParams.get("TYPENAMES") === "BDTOPO_V3:troncon_hydrographique")
  )
    return "tile";
  // (swisstopo's over Switzerland — I7 —: SWISSIMAGE's WMTS tiles, the terrain service's meshes)
  if (u.hostname === "wmts.geo.admin.ch" && u.pathname.startsWith("/1.0.0/ch.swisstopo.swissimage/")) return "tile";
  if (u.hostname === "3d.geo.admin.ch" && u.pathname.startsWith("/ch.swisstopo.terrain.3d/") && u.pathname.endsWith(".terrain"))
    return "tile";
  // (ACT Luxembourg — PLAN-LUXEMBOURG-AAA LU-1/LU-2 —: ortho_latest WMTS tiles & LiDAR 2024 terrain meshes)
  if (u.hostname === "wmts1.geoportail.lu" && u.pathname.startsWith("/opendata/wmts/")) return "tile";
  if (
    u.hostname === "acts3.geoportail.lu" &&
    u.pathname.startsWith("/3d-data/3d-tiles/ACT2024_LiDAR_Terrain/") &&
    u.pathname.endsWith(".terrain")
  )
    return "tile";
  if (u.hostname === "download.data.public.lu" && u.pathname.includes("bd-l-lidar2024") && u.pathname.endsWith(".tif")) return "tile";
  if (u.hostname === "samlepirate.org" && u.pathname === "/data/lux/manifest.json") return "elements";
  if (u.hostname === "samlepirate.org" && u.pathname.startsWith("/data/lux/")) return "tile";
  // (the USA's — lot D —: the National Map's imagery tiles, Mapterhorn's relief tiles)
  if (u.hostname === "basemap.nationalmap.gov" && u.pathname.startsWith("/arcgis/rest/services/USGSImageryOnly/MapServer/tile/"))
    return "tile";
  if (u.hostname === "tiles.mapterhorn.com") return "tile";
  if (u.hostname === "tiles.openfreemap.org" && u.pathname.startsWith("/planet/")) return "tile";
  // (Overture Maps' buildings — PLAN-BATIMENTS-AAA B7 —: its archive's byte ranges, each kept under a key of its own, and
  // its releases' listing — network first, kept for offline)
  if (u.hostname === "overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com") return "tile";
  if (u.hostname === "mapproxy.terrascope.be" && u.pathname === "/mapproxy/service" && u.searchParams.get("REQUEST") === "GetMap")
    return "tile";
  // (OpenStreetMap's own tiles, a layer of the GIS viewer — src/gis/catalogue.ts —: kept as tiles, their own headers obeyed)
  if (u.hostname === "tile.openstreetmap.org") return "tile";
  if (u.hostname === "celestrak.org") return "elements";
  return "pass";
}

/** Offline fallback order for `networkFirst` requests (Point B, counter-review #2):
 *  `/data/lux/manifest.json` is stored in ZONE_CACHE beside the zone's content-hashed cells so a new app BUILD
 *  (which deletes the old SHELL cache) still serves the matching manifest from ZONE_CACHE offline. */
export function networkFirstOfflineOrder(url: string): "zone-then-shell" | "shell" {
  try {
    const u = new URL(url);
    if (u.pathname === "/data/lux/manifest.json" || u.pathname.endsWith("/data/lux/manifest.json")) {
      return "zone-then-shell";
    }
  } catch {
    /* invalid URL -> shell */
  }
  return "shell";
}

/** The app's own page — its scope's root or index.html, whatever the query —: what an offline navigation
 *  falls back on (not a page of docs/, nor another app's). */
export function isAppPage(url: string, scope: string): boolean {
  const u = new URL(url),
    home = new URL(scope);
  return u.origin === home.origin && (u.pathname === home.pathname || u.pathname === `${home.pathname}index.html`);
}

/** the tiles' cache budgets a player chooses among (Settings › Offline) [bytes]: 1, 3, 10, 30 GB. Since 4 Dec 2026 (Sam: « le jeu ne
 *  tourne plus sur mobile et tablette … un gros budget, si y a pas de problème technique ») — before, 300 MB, 1 GB, 3 GB: chosen when the
 *  cache held Terrarium and GIBS alone; the IGN's grids, orthophotos and buildings, OpenFreeMap's, Overture's (~68 kB a tile kept, the
 *  lab's folder) overflowed 300 MB within one dense flight. */
export const TILE_BUDGETS = [2 ** 30, 3 * 2 ** 30, 10 * 2 ** 30, 30 * 2 ** 30];
/** the default budget at most [bytes]: 10 GB */
export const TILE_BUDGET = 10 * 2 ** 30;
/** The budget until the player chooses one: the largest of TILE_BUDGETS within a quarter of the origin's quota (Chrome's: ~60 % of the
 *  disk) and TILE_BUDGET, the smallest when the quota is unknown or small — never more than the browser would let the site keep. */
export function defaultTileBudget(quota?: number): number {
  if (!quota || !Number.isFinite(quota)) return TILE_BUDGETS[0]!;
  const fit = TILE_BUDGETS.filter((b) => b <= TILE_BUDGET && b <= quota / 4);
  return fit.length ? fit[fit.length - 1]! : TILE_BUDGETS[0]!;
}

export interface TileEntry {
  url: string;
  /** when it was last served [ms] */
  t: number;
  /** its body [bytes] */
  size: number;
}

/** The tiles to evict, oldest first, until the cache is under 90 % of the budget (none when under it). */
export function evictions(entries: TileEntry[], budget = TILE_BUDGET): string[] {
  let total = 0;
  for (const e of entries) total += e.size;
  if (total <= budget) return [];
  const out: string[] = [];
  const goal = 0.9 * budget;
  for (const e of [...entries].sort((a, b) => a.t - b.t)) {
    if (total <= goal) break;
    out.push(e.url);
    total -= e.size;
  }
  return out;
}

/**
 * The caches' names. A shell's carries its worker's scope and its build: the apps sharing an origin
 * (the site, its preview under test/) share its Cache Storage too, and each drops only its own older
 * builds' shells. The tiles' — other origins' bytes, the same for every app — is shared, under one
 * budget (its index: the "kerr-sw" database), and outlives builds. (The colon: the workers of before,
 * which drop every `kerr-shell-…` but their own, leave these alone.)
 */
export const SHELL_CACHE = (scope: string, build: string) => `kerr-shell:${new URL(scope).pathname}:${build}`;
export const TILE_CACHE = "kerr-tiles-v1";
/** A tile's kind, for the caches' figures by kind (the sizes measured): the IGN's canopy grids (the scenery's survey) and
 *  relief grids (256², 512²), the swisstopo meshes, Terrarium's relief, the scenery's vector tiles (OpenFreeMap's, the BD
 *  TOPO's buildings) and land cover (WorldCover's cells), the tactical map's OSM tiles (never in a zone — §9.4), the
 *  world's runways, a player's GIS tiles through the game's proxy (straight to their service: counted with the imagery), the
 *  rest imagery. */
export function tileKind(
  url: string,
):
  | "canopy"
  | "relief"
  | "relief512"
  | "mapterhorn"
  | "mesh"
  | "terrarium"
  | "depth"
  | "osm"
  | "buildings"
  | "overture"
  | "overture-base"
  | "overture-list"
  | "cover"
  | "map"
  | "runways"
  | "gis"
  | "imagery" {
  if (url.includes("LIDAR-HD_MNH") || (url.includes("bd-l-lidar2024") && url.endsWith(".tif"))) return "canopy";
  if (url.includes("/data/lux/trees/")) return "canopy";
  if (url.includes("/data/lux/airportnet-")) return "runways";
  if (url.includes("/data/lux/")) return "buildings";
  if (url.includes("image/x-bil")) return url.includes("WIDTH=512") ? "relief512" : "relief";
  if (url.includes("tiles.openfreemap.org")) return "osm";
  if (url.includes("gis.ngdc.noaa.gov") || url.includes("ows.emodnet-bathymetry.eu")) return "depth";
  // (Mapterhorn's heights — the USA's 3DEP, the world's surveys: lot D/E —, told apart from the imagery)
  if (url.includes("tiles.mapterhorn.com")) return "mapterhorn";
  if (url.includes("/BDTOPO/")) return "buildings";
  // (its releases' listing apart: network first, asked again by every scene online)
  // (its base theme — the wind turbines, the pylons: Q8 D1, up to 15 km — apart from its buildings)
  if (url.includes("overturemaps-extras"))
    return url.includes("list-type=") ? "overture-list" : url.includes("/base.pmtiles") ? "overture-base" : "overture";
  if (url.includes("mapproxy.terrascope.be")) return "cover";
  if (url.includes("tile.openstreetmap.org")) return "map";
  // (a player's GIS service through the game's proxy — PLAN-GIS-VIEWER-AAA G3)
  if (url.includes("/gis-proxy?")) return "gis";
  // (the approaches' tiles — PLAN-APPROCHES — kept as the runways', their neighbours)
  if (url.includes("/runways/") || url.includes("/approaches/") || url.includes("/nav/v1/")) return "runways";
  if (url.includes(".terrain")) return "mesh";
  if (url.includes("terrarium")) return "terrarium";
  return "imagery";
}
/** the offline zones' tiles (I8a — system/zones.ts): never evicted by TILE_BUDGET, a tile kept while a zone holds it */
export const ZONE_CACHE = "kerr-zones-v1";
/** a zone's record (the worker's index) */
export interface ZoneRecord {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radiusKm: number;
  profile: string;
  /** its detailed core's radius [km] (system/zones.ts ZONE_CORE: the airfield's levels round its centre; 0 or none: none) */
  coreKm?: number;
  /** its corridor (PLAN-J8 J8-9 (2), system/zones.ts ZoneCorridor): the airfield's levels along a track, half-width either side */
  corridor?: { points: [number, number][]; halfWidthM: number };
  /** its tiles' chains of fetches (system/zones.ts zoneChains), and how many of their links are in */
  total: number;
  done: number;
  bytes: number;
  /** its tiles the sources have none of (a 404: an orthophoto at sea) */
  none: number;
  /** its chains asked and failed after every try (left out: asked again with "resume") */
  failed: number;
  /** those chains (8 at most): the last try's error and the URL — what failed and why, said */
  failedUrls?: string[];
  /** this download's time [ms] waiting while the game's own tiles loaded (busy), and in its batches — where the time went */
  waitMs?: number;
  batchMs?: number;
  state: "downloading" | "paused" | "ready";
  /** its building cells prepared (PLAN-J8 J8-6, system/zone-cells.ts): offline, read from the prepared cache, no decoding */
  cells?: { count: number; buildings: number; bytes: number; failed: number; ms: number };
  /** its street cells prepared (PLAN-J8 J8-L, street-cells.ts): the lamps and the cars' roads round it */
  streets?: { count: number; bytes: number; failed: number; ms: number };
  /** its near meshes' cells prepared (PLAN-J8 J8-8, mesh-cells.ts): within MESH_NEAR_M of its corridor's track */
  meshes?: { count: number; buildings: number; bytes: number; failed: number; ms: number };
  /** its forest cells prepared (PLAN-J8 J8-8b, forest-cells.ts): the same selection as its meshes'; `buildings` their candidate trees */
  forests?: { count: number; buildings: number; bytes: number; failed: number; ms: number };
  /** the sources' version its last whole download followed (system/zones.ts ZONE_SCHEMA; none: 1, before 6 Nov 2026) */
  schema?: number;
  /** the next chain to ask (their list rebuilt from the record: system/zones.ts zoneChains) */
  cursor: number;
  /** the sources its URLs followed (earth-tiles.ts orthoOn, reliefOn, hlodOn; the fine windows' side) */
  sources: {
    ortho: boolean;
    relief: boolean;
    hlod: boolean;
    span?: number;
    /** the world scenery's (system/zones.ts ZoneSources: absent in a zone of before — none) */
    scenery?: { mode: "off" | "balanced" | "high"; satellite: boolean; reach: number; overture?: boolean } | null;
  };
  created: number;
  /** its last download's end [ms since 1970] (an update's: the sources' vintage then) */
  updated?: number;
  /** an update under way: its tiles asked again (the worker's `fresh`) */
  fresh?: boolean;
}
/** a tile of the zones' cache: the zones that hold it */
export interface ZoneTile {
  url: string;
  zones: string[];
  size: number;
}
/** A zone's tiles to drop with it: those no other zone holds; the others' lists without it. */
export function zoneRelease(tiles: readonly ZoneTile[], id: string): { drop: string[]; keep: ZoneTile[] } {
  const drop: string[] = [],
    keep: ZoneTile[] = [];
  for (const t of tiles) {
    if (!t.zones.includes(id)) continue;
    const zones = t.zones.filter((z) => z !== id);
    if (zones.length) keep.push({ ...t, zones });
    else drop.push(t.url);
  }
  return { drop, keep };
}
export const isOwnShellCache = (name: string, scope: string) => name.startsWith(`kerr-shell:${new URL(scope).pathname}:`);

/** a shell named before the scope was in the name (`kerr-shell-<build>`: one worker per origin assumed) */
export const isLegacyShell = (name: string) => name.startsWith("kerr-shell-");

/**
 * Such a legacy shell is this worker's to drop when it is an older build of this very app: it holds the
 * scope's page, and nothing of this origin outside the scope (a nested app's has no page at this root;
 * the parent's, when this worker is the nested one's, holds the parent's page).
 */
export function ownsLegacyShell(urls: readonly string[], scope: string): boolean {
  const origin = new URL(scope).origin;
  return urls.includes(scope) && urls.every((u) => !u.startsWith(`${origin}/`) || u.startsWith(scope));
}

/** (the network audit, 6 Nov 2026) a Géoplateforme request's class in the Service Worker's budget (sw.ts geopfPump): 0 the
 *  ground's heights (the LiDAR HD's terrain, RGE ALTI — the relief seen near), 1 the orthophotos, the BD TOPO's buildings and
 *  the canopy's height model, 2 the rest (the far silhouettes' surfaces, …) — a request waiting rising a class every
 *  GEOPF_AGE_MS (sw.ts: none starved) */
export const GEOPF_AGE_MS = 1500;
/** (CM2) a Géoplateforme request's service — its WMS-R (the grids: rate-limited, 40 a second documented), its WMTS (the
 *  orthophotos), its TMS (the BD TOPO's vector tiles), else "other" — the Service Worker's journal of who answers 429 */
export type GeopfService = "wms-r" | "wmts" | "tms" | "other";
export function geopfService(url: string): GeopfService {
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  if (path.startsWith("/wms-r")) return "wms-r";
  if (path.startsWith("/wmts")) return "wmts";
  if (path.startsWith("/tms")) return "tms";
  return "other";
}
/** (CM2) the Service Worker's budget a Géoplateforme request takes: "rate" — its WMS-R (the documented limit) and the rest, a rate
 *  and a concurrency —, "tiles" — its WMTS and TMS tiles (no usage limit documented): a concurrency alone. The 429s seen came
 *  from the WMS-R alone (cold passes over Paris, 12 Nov 2026), the orthophotos having waited 5 s on average behind the grids. */
export const geopfBudget = (url: string): "rate" | "tiles" => {
  const s = geopfService(url);
  return s === "wmts" || s === "tms" ? "tiles" : "rate";
};
export function geopfClass(url: string): number {
  if (url.includes("/wms-r") && !/MNS|MNH/i.test(url) && /ELEVATION/i.test(url)) return 0;
  // (the scenery near the craft: the orthophotos, the BD TOPO's buildings, the canopy's height model — its trees; left last,
  // the canopy's survey waited 15–35 s behind the relief on a cold final, its trees late — kerr-mini A/B, 6 Nov 2026)
  if (url.includes("ORTHOIMAGERY") || /BDTOPO/i.test(url) || /MNH/i.test(url)) return 1;
  return 2;
}

/** the IGN's height layers as earth-tiles.ts names them (IGN_RGEALTI, IGN_LIDAR — tests/pwa-rules.test.ts holds them equal) */
export const RGEALTI_LAYER = "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES";
export const LIDAR_LAYER = "IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G";
/**
 * PLAN-J8 J8-A, the offline relief's rule (17 Nov 2026, agreed between the sessions): a RGE ALTI grid's LiDAR twin — the same request
 * on the LiDAR's layer — or null for any other URL. The Service Worker answers a RGE ALTI no zone holds, beside a LiDAR a zone holds,
 * with a 404 at once (the game keeps the LiDAR: earth-tiles.ts ignGrid takes a 404 for none); a zone on the coast holds both
 * (zones.ts seaCheck).
 */
export function lidarTwinOf(url: string): string | null {
  if (!url.includes("data.geopf.fr/wms-r") || !url.includes(`LAYERS=${RGEALTI_LAYER}&`)) return null;
  return url.replace(`LAYERS=${RGEALTI_LAYER}&`, `LAYERS=${LIDAR_LAYER}&`);
}

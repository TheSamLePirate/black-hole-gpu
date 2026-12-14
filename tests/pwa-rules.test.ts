import { expect, test } from "bun:test";
import { bdtopoUrl } from "../src/system/bdtopo";
import { luxOrthoUrl, luxTerrainUrl, swissimageUrl, swissTerrainUrl } from "../src/system/national";
import { IGN_LIDAR, IGN_RGEALTI, ignHeightUrl, orthoUrl } from "../src/system/earth-tiles";
import {
  LIDAR_LAYER,
  lidarTwinOf,
  RGEALTI_LAYER,
  geopfBudget,
  geopfClass,
  tileKind,
  geopfService,
  classify,
  evictions,
  isAppPage,
  isLegacyShell,
  isOwnShellCache,
  networkFirstOfflineOrder,
  ownsLegacyShell,
  SHELL_CACHE,
  defaultTileBudget,
  TILE_BUDGET,
  TILE_BUDGETS,
} from "../src/pwa/rules";

const O = "https://thesamlepirate.github.io";
/** the site's worker, and its preview's under it (the CI's test/) */
const SITE = `${O}/black-hole-gpu/`;
const TEST = `${SITE}test/`;
const DIRS = ["docs", "icons"];

test("crew shell and assets bypass the simulator worker, even when crew is a build directory", () => {
  for (const scope of [SITE, TEST])
    for (const page of ["crew", "crew/", "crew/index.html", "crew/index-a1b2c3d4.js"]) {
      expect(classify(`${scope}${page}`, scope, "GET", ["crew", "docs"])).toBe("pass");
      expect(classify(`${scope}${page}`, scope)).toBe("pass");
      expect(isAppPage(`${scope}${page}`, scope)).toBe(false);
    }
});

test("a request's kind: hashed assets, the shell, the tiles, the elements, the rest", () => {
  expect(classify(`${SITE}index-a1b2c3d4.js`, SITE)).toBe("immutable");
  expect(classify(`${SITE}earth-3z05cvb5.ktx2`, SITE)).toBe("immutable");
  expect(classify(`${SITE}trees-v1-1a95a303e00030d6-hpzdxfmm.bin`, SITE)).toBe("immutable");
  expect(classify(`${SITE}assets/vegetation/trees-v1-1a95a303e00030d6-hpzdxfmm.bin`, SITE)).toBe("immutable");
  expect(classify(SITE, SITE)).toBe("shell");
  expect(classify(`${SITE}version.json`, SITE)).toBe("shell");
  expect(classify(`${SITE}plan-worker.js`, SITE)).toBe("shell");
  expect(classify(`${SITE}docs/comment-jouer.html`, SITE)).toBe("shell");
  expect(classify("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/9/148/198.png", SITE)).toBe("tile");
  expect(
    classify(
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/default/GoogleMapsCompatible_Level8/8/99/74.jpeg",
      SITE,
    ),
  ).toBe("tile");
  expect(classify("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/13/2924/4266.jpg", SITE)).toBe(
    "tile",
  );
  // (the IGN's orthophotos and heights: their tiles kept; the Géoplateforme's other services not)
  expect(classify(orthoUrl(17, 66391, 45092), SITE)).toBe("tile");
  expect(classify("https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetCapabilities", SITE)).toBe("pass");
  expect(classify("https://data.geopf.fr/wms-r?SERVICE=WMS&REQUEST=GetMap", SITE)).toBe("tile");
  expect(classify("https://data.geopf.fr/wms-r?SERVICE=WMS&REQUEST=GetCapabilities", SITE)).toBe("pass");
  expect(classify(bdtopoUrl(16592, 11272), SITE)).toBe("tile");
  // (swisstopo's: SWISSIMAGE's tiles and the terrain's meshes kept; its layer description not)
  expect(classify(swissimageUrl(17, 68434, 46289), SITE)).toBe("tile");
  expect(classify(swissTerrainUrl(16, 68435, 49711), SITE)).toBe("tile");
  expect(classify("https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json", SITE)).toBe("pass");
  // (ACT Luxembourg's: ortho_latest WMTS tiles, LiDAR 2024 terrain meshes & COGs kept; layer.json not)
  expect(classify(luxOrthoUrl(18, 135539, 89552), SITE)).toBe("tile");
  expect(classify(luxTerrainUrl(15, 33889, 25410), SITE)).toBe("tile");
  expect(classify("https://acts3.geoportail.lu/3d-data/3d-tiles/ACT2024_LiDAR_Terrain/layer.json", SITE)).toBe("pass");
  expect(
    classify(
      "https://download.data.public.lu/resources/bd-l-lidar2024-releve-3d-du-territoire-luxembourgeois/20241223-093912/MNT_Lidar2024.tif",
      SITE,
    ),
  ).toBe("tile");
  expect(classify("https://samlepirate.org/data/lux/trees/16944-11194-a1b2c3d4.kfc", SITE)).toBe("tile");
  expect(classify("https://samlepirate.org/data/lux/airportnet-ELLX-199565fc.json", SITE)).toBe("tile");
  // Blocker #2 & Counter-review #2 Point B: runtime manifest is network-first ("elements") online,
  // and falls back to ZONE_CACHE before SHELL offline so a new app BUILD still reads the zone's manifest
  expect(classify("https://samlepirate.org/data/lux/manifest.json", SITE)).toBe("elements");
  expect(classify(`${SITE}data/lux/manifest.json`, SITE)).toBe("elements");
  expect(networkFirstOfflineOrder("https://samlepirate.org/data/lux/manifest.json")).toBe("zone-then-shell");
  expect(networkFirstOfflineOrder(`${SITE}data/lux/manifest.json`)).toBe("zone-then-shell");
  expect(networkFirstOfflineOrder(`${SITE}version.json`)).toBe("shell");
  expect(networkFirstOfflineOrder("https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json")).toBe("shell");
  expect(tileKind("https://samlepirate.org/data/lux/airportnet-ELLX-199565fc.json")).toBe("runways");
  expect(classify("https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json", SITE)).toBe("elements");
  expect(classify("https://openrouter.ai/api/v1/chat/completions", SITE)).toBe("pass");
  expect(classify(`${O}/__snapshot?name=x`, `${O}/`)).toBe("pass");
  expect(classify(`${SITE}index-a1b2c3d4.js`, SITE, "POST")).toBe("pass");
  // (a page with a query — the tests' e2e=…: still the shell, cached under the scope's root too)
  expect(classify(`${O}/?e2e=0.5`, `${O}/`)).toBe("shell");
  expect(classify("not a url", SITE)).toBe("pass");
});

test("the site's worker keeps to its own app: not a preview under it, nor another app of the origin", () => {
  // (the build's directories and files: its own)
  expect(classify(`${SITE}docs/comment-jouer.html`, SITE, "GET", DIRS)).toBe("shell");
  expect(classify(`${SITE}icons/icon.svg`, SITE, "GET", DIRS)).toBe("shell");
  expect(classify(`${SITE}index-a1b2c3d4.js`, SITE, "GET", DIRS)).toBe("immutable");
  expect(classify(`${SITE}?e2e=1`, SITE, "GET", DIRS)).toBe("shell");
  // (the preview under it — its pages, its assets: a directory the site's build did not make)
  expect(classify(TEST, SITE, "GET", DIRS)).toBe("pass");
  expect(classify(`${TEST}?scene=x`, SITE, "GET", DIRS)).toBe("pass");
  expect(classify(`${TEST}index-a1b2c3d4.js`, SITE, "GET", DIRS)).toBe("pass");
  // (the same origin outside the scope: another repository's pages)
  expect(classify(`${O}/other-repo/index.html`, SITE, "GET", DIRS)).toBe("pass");
  // (the preview's own worker: its whole scope; the site above it is not its own)
  expect(classify(`${TEST}index-a1b2c3d4.js`, TEST, "GET", DIRS)).toBe("immutable");
  expect(classify(`${SITE}index-a1b2c3d4.js`, TEST, "GET", DIRS)).toBe("pass");
});

test("the app's page: its root or index.html, not docs/ nor a nested app's", () => {
  expect(isAppPage(SITE, SITE)).toBe(true);
  expect(isAppPage(`${SITE}?e2e=1#scene=x`, SITE)).toBe(true);
  expect(isAppPage(`${SITE}index.html`, SITE)).toBe(true);
  expect(isAppPage(`${SITE}docs/comment-jouer.html`, SITE)).toBe(false);
  expect(isAppPage(TEST, SITE)).toBe(false);
  expect(isAppPage(TEST, TEST)).toBe(true);
});

test("evictions: none under the budget; the oldest first, down to 90 % of it", () => {
  const MB = 1024 * 1024;
  const e = (url: string, t: number, mb: number) => ({ url, t, size: mb * MB });
  expect(evictions([e("a", 1, 100), e("b", 2, 100)])).toEqual([]);
  const out = evictions([e("old", 1, 100), e("mid", 2, 100), e("new", 3, 100), e("newest", 4, 50)], 300 * MB);
  // (350 MB: over; dropping "old" leaves 250 ≤ 270)
  expect(out).toEqual(["old"]);
  const out2 = evictions([e("old", 1, 100), e("mid", 2, 100), e("new", 3, 100), e("newest", 4, 200)], 300 * MB);
  expect(out2).toEqual(["old", "mid", "new"]);
  expect(TILE_BUDGET).toBeGreaterThan(100 * MB);
});

test("the default budget (4 Dec 2026, desktop only): up to 10 GB, within a quarter of the quota, one of the choices", () => {
  const GB = 2 ** 30;
  // (a Mac's Chrome: ~60 % of a 1 TB disk)
  expect(defaultTileBudget(600 * GB)).toBe(10 * GB);
  expect(defaultTileBudget(20 * GB)).toBe(3 * GB);
  expect(defaultTileBudget(5 * GB)).toBe(GB);
  // (unknown, or too small for any: the smallest)
  expect(defaultTileBudget(undefined)).toBe(GB);
  expect(defaultTileBudget(2 * GB)).toBe(GB);
  for (const q of [undefined, 2 * GB, 20 * GB, 600 * GB, 1e15]) expect(TILE_BUDGETS).toContain(defaultTileBudget(q));
});

test("the shells' caches carry the scope and the build: each worker drops only its own", () => {
  const site = SHELL_CACHE(SITE, "4cb035a");
  const test = SHELL_CACHE(TEST, "ea2590f");
  expect(isOwnShellCache(site, SITE)).toBe(true);
  expect(isOwnShellCache(SHELL_CACHE(SITE, "1234567"), SITE)).toBe(true);
  expect(isOwnShellCache(test, SITE)).toBe(false);
  expect(isOwnShellCache(site, TEST)).toBe(false);
  expect(isOwnShellCache("kerr-tiles-v1", SITE)).toBe(false);
  // (a worker of before drops every "kerr-shell-…" but its own: not these)
  expect(isLegacyShell(site) || isLegacyShell(test)).toBe(false);
  expect(isLegacyShell("kerr-shell-4cb035a")).toBe(true);
});

test("a legacy shell: the site's older build is the site's to drop, never the preview's", () => {
  const elements = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json";
  // (the site's: its page, its assets — and, the old bug, the preview's first visit it served)
  const site = [SITE, `${SITE}index-a1b2c3d4.js`, elements, TEST, `${TEST}index-e5f6g7h8.js`];
  // (the preview's: its own page and assets only)
  const test = [TEST, `${TEST}index-e5f6g7h8.js`, elements];
  expect(ownsLegacyShell(site, SITE)).toBe(true);
  expect(ownsLegacyShell(site, TEST)).toBe(false);
  expect(ownsLegacyShell(test, TEST)).toBe(true);
  expect(ownsLegacyShell(test, SITE)).toBe(false);
});
test("regional surface pages are bounded tiles within their own scope", () => {
  const base = "https://example.org/";
  expect(classify(`${base}earth-surface/v1/bourget/1-2-aabbccdd.ktx2`, base)).toBe("tile");
  expect(classify(`${base}test/earth-surface/v1/bourget/1-2-aabbccdd.classes.gz`, `${base}test/`)).toBe("tile");
  expect(classify("https://tiles.openfreemap.org/planet/latest/14/8298/5636.pbf", base)).toBe("tile");
  expect(classify("https://mapproxy.terrascope.be/mapproxy/service?REQUEST=GetMap&LAYERS=esa-worldcover-map-10m-2021-v2_map", base)).toBe(
    "tile",
  );
  expect(classify("https://mapproxy.terrascope.be/mapproxy/service?REQUEST=GetCapabilities", base)).toBe("pass");
  expect(classify(`${base}test/earth-surface/v1/bourget/1-2-aabbccdd.ktx2`, base, "GET", ["earth-surface", "docs"])).toBe("pass");
});

test("the Géoplateforme's budget in the Service Worker: the ground's heights first, the orthophotos next, the rest after", () => {
  const wms = (layer: string) => `https://data.geopf.fr/wms-r?SERVICE=WMS&REQUEST=GetMap&LAYERS=${layer}&FORMAT=image/x-bil;bits=32`;
  expect(geopfClass(wms("IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G"))).toBe(0);
  expect(geopfClass(wms("ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES"))).toBe(0);
  expect(geopfClass("https://data.geopf.fr/wmts?SERVICE=WMTS&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&TILEMATRIX=17")).toBe(1);
  expect(geopfClass(wms("IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G"))).toBe(2);
  expect(geopfClass(wms("ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES.MNS"))).toBe(2);
  expect(geopfClass(wms("IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G"))).toBe(1);
  expect(geopfClass("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/16800/11900.pbf")).toBe(1);
});

test("CM2: a Géoplateforme request's service — the WMS-R's grids, the WMTS's orthophotos, the TMS's BD TOPO", () => {
  expect(geopfService("https://data.geopf.fr/wms-r?SERVICE=WMS&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES")).toBe("wms-r");
  expect(geopfService("https://data.geopf.fr/wmts?SERVICE=WMTS&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&TILEMATRIX=17")).toBe("wmts");
  expect(geopfService("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/16800/11900.pbf")).toBe("tms");
  expect(geopfService("https://data.geopf.fr/geocodage/search?q=x")).toBe("other");
  // (the grids under the rate, the tiles a concurrency alone)
  expect(geopfBudget("https://data.geopf.fr/wms-r?SERVICE=WMS&LAYERS=IGNF_LIDAR-HD_MNT_ELEVATION")).toBe("rate");
  expect(geopfBudget("https://data.geopf.fr/wmts?SERVICE=WMTS&LAYER=ORTHOIMAGERY.ORTHOPHOTOS")).toBe("tiles");
  expect(geopfBudget("https://data.geopf.fr/tms/1.0.0/BDTOPO/15/16800/11900.pbf")).toBe("tiles");
  expect(geopfBudget("https://data.geopf.fr/geocodage/search?q=x")).toBe("rate");
});

test("the offline relief's rule (PLAN-J8 J8-A): a RGE ALTI grid's LiDAR twin, the layers earth-tiles.ts's", () => {
  expect(RGEALTI_LAYER).toBe(IGN_RGEALTI);
  expect(LIDAR_LAYER).toBe(IGN_LIDAR);
  const rge = ignHeightUrl(IGN_RGEALTI, 17, 66380, 45080, 256);
  expect(lidarTwinOf(rge)).toBe(ignHeightUrl(IGN_LIDAR, 17, 66380, 45080, 256));
  expect(lidarTwinOf(ignHeightUrl(IGN_LIDAR, 17, 66380, 45080, 256))).toBeNull();
  expect(lidarTwinOf("https://data.geopf.fr/wmts?LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&x=1")).toBeNull();
});

test("IGN hydrography is a rate-limited persistent tile with a canonical URL", async () => {
  const { hydroUrl } = await import("../src/system/bdtopo");
  const u = hydroUrl(8289, 5666, 14);
  expect(classify(u, SITE)).toBe("tile");
  expect(geopfBudget(u)).toBe("rate");
  expect(classify(u.replace("troncon_hydrographique", "other"), SITE)).toBe("pass");
});

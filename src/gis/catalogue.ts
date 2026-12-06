// The GIS viewer's catalogue (docs/PLAN-GIS-VIEWER-AAA.md; Sam's ask of 6 Dec 2026): public geographic layers on the web,
// each with the place where it says something — XYZ templates, WMTS and WMS capabilities, GeoJSON, a WFS answering GeoJSON.
// One list for the explorer's « Catalogue » tab, `__bh.gis.catalogue`, TARS's `gis catalogue` and the e2e that checks every
// entry against its server (tests/e2e/gis-catalogue.e2e.test.ts): an entry added here is an entry tested there.
// Nothing is copied: each source is read from its own server when added (direct, or through the game's GIS proxy), under its
// own terms — its credit given here and in the source's attribution.

import type { GisService } from "./service";

/** where to look from: `dist` m from the place on a bearing [°] from it, `up` m over the place's ground; `aim` m over it */
export interface CatalogueView {
  lat: number;
  lon: number;
  dist: number;
  bearing: number;
  up: number;
  aim?: number;
}
export type CatalogueTheme = "maps" | "outdoors" | "risks" | "history" | "city" | "sea" | "world";
export const CATALOGUE_THEMES: CatalogueTheme[] = ["maps", "outdoors", "risks", "history", "city", "sea", "world"];
export interface CatalogueEntry {
  id: string;
  theme: CatalogueTheme;
  /** the e2e's batch (one IGN-heavy batch at a time across the lab's Macs) */
  group: "alps" | "towns" | "world";
  title: string;
  url: string;
  /** the layer shown (its name in the capabilities); none: all the source's layers */
  layer?: string;
  /** where it is worth seeing; none: a world-wide vector layer (the 2D map shows it whole) */
  view?: CatalogueView;
  /** (the e2e) a vector source's features, at least */
  features?: number;
  /** (the e2e) the share of the view it changes, at least (0.005 by default; points and thin lines less) */
  minChanged?: number;
  /** (the e2e) read through the game's proxy (a server without CORS) */
  proxy?: boolean;
  /** what it shows */
  why: string;
  credit: string;
}

const CHAMONIX: CatalogueView = { lat: 45.918, lon: 6.868, dist: 2600, bearing: 200, up: 1500 };
const PARIS: CatalogueView = { lat: 48.857, lon: 2.345, dist: 9000, bearing: 180, up: 6000 };
const IGN = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetCapabilities";
const SWISS = "https://wmts.geo.admin.ch/EPSG/3857/1.0.0/WMTSCapabilities.xml";
const OPEN_PARIS = "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets";

export const GIS_CATALOGUE: CatalogueEntry[] = [
  // ---------------------------------------------------------------- the Alps
  {
    id: "opentopomap",
    theme: "maps",
    group: "alps",
    title: "OpenTopoMap",
    url: "https://tile.opentopomap.org/{z}/{x}/{y}.png",
    view: CHAMONIX,
    why: "A topographic map of OpenStreetMap's data: contours, hillshade, paths",
    credit: "© OpenStreetMap contributors, SRTM; style © OpenTopoMap (CC-BY-SA)",
  },
  {
    id: "waymarked-hiking",
    theme: "outdoors",
    group: "alps",
    title: "Waymarked Trails · hiking",
    url: "https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png",
    view: CHAMONIX,
    why: "Marked hiking routes, an overlay",
    credit: "© waymarkedtrails.org, OpenStreetMap contributors (CC-BY-SA)",
  },
  {
    id: "opensnowmap",
    theme: "outdoors",
    group: "alps",
    title: "OpenSnowMap · ski pistes",
    url: "https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png",
    view: { lat: 45.93, lon: 6.84, dist: 2200, bearing: 160, up: 1300 },
    why: "Ski pistes and lifts (Brévent, Flégère), an overlay",
    credit: "© OpenSnowMap.org, OpenStreetMap contributors (CC-BY-SA)",
  },
  {
    id: "esri-hillshade",
    theme: "maps",
    group: "alps",
    title: "Esri · world hillshade",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}",
    view: CHAMONIX,
    why: "The relief's shading, grey, over the whole world",
    credit: "Esri, Airbus DS, USGS, NGA, NASA, CGIAR, NLS, OS, NMA, Geodatastyrelsen, GSA, GSI and the GIS User Community",
  },
  {
    id: "ign-slopes",
    theme: "risks",
    group: "alps",
    title: "IGN · mountain slopes",
    url: IGN,
    layer: "GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN",
    view: CHAMONIX,
    why: "Slope classes over 30°: the avalanche terrain",
    credit: "© IGN (Licence Ouverte)",
  },
  {
    id: "ign-cadastre",
    theme: "city",
    group: "alps",
    title: "IGN · cadastre (Parcellaire Express)",
    url: IGN,
    layer: "CADASTRALPARCELS.PARCELLAIRE_EXPRESS",
    view: { lat: 45.9237, lon: 6.8694, dist: 500, bearing: 180, up: 350 },
    minChanged: 0.002,
    why: "The land parcels of Chamonix's centre",
    credit: "© IGN, DGFiP (Licence Ouverte)",
  },
  {
    id: "brgm-geol50",
    theme: "maps",
    group: "alps",
    title: "BRGM · geological map 1:50,000",
    url: "https://geoservices.brgm.fr/geologie?SERVICE=WMS&REQUEST=GetCapabilities",
    layer: "SCAN_D_GEOL50",
    view: CHAMONIX,
    why: "France's harmonised geological map",
    credit: "© BRGM",
  },
  {
    id: "georisques-avalanche",
    theme: "risks",
    group: "alps",
    title: "Géorisques · approved avalanche plans",
    url: "https://georisques.gouv.fr/services?SERVICE=WMS&REQUEST=GetCapabilities",
    layer: "PPRN_COMMUNE_AVALANCHE_APPROUV",
    view: { lat: 45.92, lon: 6.87, dist: 12000, bearing: 200, up: 7000 },
    why: "The communes with an approved avalanche risk plan",
    credit: "© Ministère de la Transition écologique, Géorisques",
  },
  {
    id: "swisstopo-map",
    theme: "maps",
    group: "alps",
    title: "swisstopo · national map",
    url: SWISS,
    layer: "ch.swisstopo.pixelkarte-farbe",
    view: { lat: 45.976, lon: 7.66, dist: 3500, bearing: 20, up: 1800 },
    why: "The Swiss national map at the Matterhorn",
    credit: "© swisstopo",
  },
  {
    id: "swisstopo-slopes30",
    theme: "risks",
    group: "alps",
    title: "swisstopo · slopes over 30°",
    url: SWISS,
    layer: "ch.swisstopo.hangneigung-ueber_30",
    view: { lat: 45.976, lon: 7.66, dist: 3500, bearing: 20, up: 1800 },
    why: "Slopes over 30° (30–35°, 35–40°, 40–45°, over 45°) around Zermatt",
    credit: "© swisstopo",
  },
  // ---------------------------------------------------------------- the towns
  {
    id: "ign-cassini",
    theme: "history",
    group: "towns",
    title: "IGN · Cassini map (18th c.)",
    url: IGN,
    layer: "BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI",
    view: PARIS,
    why: "Paris on the Cassini map, the first map of the whole kingdom",
    credit: "© BnF, IGN",
  },
  {
    id: "ign-etatmajor",
    theme: "history",
    group: "towns",
    title: "IGN · État-major map (1820–1866)",
    url: IGN,
    layer: "GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40",
    view: PARIS,
    why: "Paris and its villages on the 19th century's staff map",
    credit: "© IGN (Licence Ouverte)",
  },
  {
    id: "openrailwaymap",
    theme: "city",
    group: "towns",
    title: "OpenRailwayMap",
    url: "https://tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png",
    view: { lat: 48.842, lon: 2.37, dist: 2500, bearing: 200, up: 1500 },
    why: "The railway lines into Gare de Lyon and Austerlitz, an overlay",
    credit: "© OpenRailwayMap, OpenStreetMap contributors (CC-BY-SA)",
  },
  {
    id: "cyclosm",
    theme: "outdoors",
    group: "towns",
    title: "CyclOSM",
    url: "https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png",
    view: { lat: 48.853, lon: 2.35, dist: 1800, bearing: 180, up: 1100 },
    why: "A cyclist's map: lanes, tracks, parkings",
    credit: "© CyclOSM, OpenStreetMap contributors",
  },
  {
    id: "paris-arrondissements",
    theme: "city",
    group: "towns",
    title: "Paris · arrondissements",
    url: `${OPEN_PARIS}/arrondissements/exports/geojson`,
    view: PARIS,
    features: 20,
    why: "The 20 arrondissements (GeoJSON, opendata.paris.fr)",
    credit: "© Ville de Paris (ODbL)",
  },
  {
    id: "paris-velib",
    theme: "city",
    group: "towns",
    title: "Paris · Vélib' stations",
    url: `${OPEN_PARIS}/velib-emplacement-des-stations/exports/geojson`,
    view: { lat: 48.853, lon: 2.35, dist: 1200, bearing: 180, up: 800 },
    features: 1000,
    why: "The bike-sharing stations, points",
    credit: "© Ville de Paris, Smovengo (ODbL)",
  },
  {
    id: "paris-arbres",
    theme: "city",
    group: "towns",
    title: "Paris · notable trees",
    url: `${OPEN_PARIS}/arbresremarquablesparis/exports/geojson`,
    view: { lat: 48.846, lon: 2.337, dist: 900, bearing: 180, up: 600 },
    features: 100,
    minChanged: 0.001,
    why: "The city's notable trees (the Jardin du Luxembourg and around), points",
    credit: "© Ville de Paris (ODbL)",
  },
  {
    id: "lu-ortho-1967",
    theme: "history",
    group: "towns",
    title: "geoportail.lu · aerial photo 1967",
    url: "https://wms.geoportail.lu/opendata/service?SERVICE=WMS&REQUEST=GetCapabilities",
    layer: "ortho_1967",
    view: { lat: 49.611, lon: 6.131, dist: 1800, bearing: 180, up: 1100 },
    why: "Luxembourg city from the air in 1967",
    credit: "© Administration du cadastre et de la topographie (CC0)",
  },
  // ---------------------------------------------------------------- Sam's list of 6 Dec (sources_sig_catalogue-v3.md), checked
  {
    id: "esri-imagery",
    theme: "maps",
    group: "alps",
    title: "Esri · world imagery",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    view: { lat: 45.976, lon: 7.66, dist: 3500, bearing: 20, up: 1800 },
    why: "Satellite and aerial imagery of the whole world",
    credit: "Esri, Maxar, Earthstar Geographics and the GIS User Community",
  },
  {
    id: "osm-standard",
    theme: "maps",
    group: "towns",
    title: "OpenStreetMap",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    view: { lat: 48.853, lon: 2.35, dist: 1800, bearing: 180, up: 1100 },
    why: "The standard OpenStreetMap map (light use only: its tile policy)",
    credit: "© OpenStreetMap contributors (ODbL)",
  },
  {
    id: "carto-positron",
    theme: "maps",
    group: "towns",
    title: "CARTO · Positron",
    url: "https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
    view: { lat: 48.853, lon: 2.35, dist: 1800, bearing: 180, up: 1100 },
    why: "A plain light base map, to make other data stand out",
    credit: "© OpenStreetMap contributors, © CARTO",
  },
  {
    id: "carto-dark",
    theme: "maps",
    group: "towns",
    title: "CARTO · Dark Matter",
    url: "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
    view: { lat: 48.853, lon: 2.35, dist: 1800, bearing: 180, up: 1100 },
    why: "A plain dark base map, for night views",
    credit: "© OpenStreetMap contributors, © CARTO",
  },
  {
    id: "ign-drones",
    theme: "risks",
    group: "towns",
    title: "IGN · drone restrictions",
    url: IGN,
    layer: "TRANSPORTS.DRONES.RESTRICTIONS",
    view: { lat: 48.857, lon: 2.345, dist: 15000, bearing: 180, up: 9000 },
    why: "Where recreational drones may not fly, or only up to a height",
    credit: "© IGN, DGAC (Licence Ouverte)",
  },
  {
    id: "paris-velib-live",
    theme: "city",
    group: "towns",
    title: "Paris · Vélib' live",
    url: `${OPEN_PARIS}/velib-disponibilite-en-temps-reel/exports/geojson`,
    view: { lat: 48.853, lon: 2.35, dist: 1200, bearing: 180, up: 800 },
    features: 1000,
    minChanged: 0.002,
    why: "The bikes and docks free at each station, every minute",
    credit: "© Ville de Paris, Smovengo (ODbL)",
  },
  {
    id: "emodnet-bathymetry",
    theme: "sea",
    group: "world",
    title: "EMODnet · bathymetry",
    url: "https://tiles.emodnet-bathymetry.eu/wmts/1.0.0/WMTSCapabilities.xml",
    layer: "baselayer",
    view: { lat: 43.05, lon: 6.0, dist: 30000, bearing: 0, up: 15000 },
    why: "Europe's sea floor, shaded by depth",
    credit: "EMODnet Bathymetry Consortium",
  },
  {
    id: "usgs-topo",
    theme: "maps",
    group: "world",
    title: "USGS · topographic map",
    url: "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/WMTS/1.0.0/WMTSCapabilities.xml",
    layer: "USGSTopo",
    view: { lat: 37.745, lon: -119.59, dist: 4000, bearing: 230, up: 2000 },
    why: "The United States' national map at Yosemite",
    credit: "USGS The National Map",
  },
  {
    id: "submarine-cables",
    theme: "world",
    group: "world",
    title: "TeleGeography · submarine cables",
    url: "https://www.submarinecablemap.com/api/v3/cable/cable-geo.json",
    view: { lat: 43.3, lon: 5.37, dist: 60000, bearing: 180, up: 40000 },
    features: 300,
    minChanged: 0.002,
    proxy: true,
    why: "The world's telecommunication cables under the sea (Marseille's landings), read through the proxy",
    credit: "TeleGeography (CC BY-NC-SA)",
  },
  {
    id: "nasa-eonet",
    theme: "world",
    group: "world",
    title: "NASA EONET · natural events",
    url: "https://eonet.gsfc.nasa.gov/api/v3/events/geojson",
    features: 50,
    why: "Wildfires, storms, volcanoes and icebergs under way in the world",
    credit: "NASA Earth Observatory Natural Event Tracker",
  },
  {
    id: "faa-routes",
    theme: "world",
    group: "world",
    title: "FAA · ATS routes (airways)",
    url: "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Route_Airspace/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson",
    view: { lat: 37.62, lon: -122.38, dist: 80000, bearing: 200, up: 50000 },
    features: 1000,
    minChanged: 0.002,
    why: "The United States' official airways around San Francisco (28 MB)",
    credit: "U.S. Federal Aviation Administration",
  },
  // ---------------------------------------------------------------- the sea and the world
  {
    id: "openseamap",
    theme: "sea",
    group: "world",
    title: "OpenSeaMap · sea marks",
    url: "https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png",
    view: { lat: 43.105, lon: 5.92, dist: 2500, bearing: 180, up: 1500 },
    minChanged: 0.003,
    why: "Buoys, beacons and lights of Toulon's roads, an overlay",
    credit: "© OpenSeaMap contributors (CC-BY-SA)",
  },
  {
    id: "gebco",
    theme: "sea",
    group: "world",
    title: "GEBCO · bathymetry",
    url: "https://wms.gebco.net/mapserv?SERVICE=WMS&REQUEST=GetCapabilities",
    layer: "GEBCO_LATEST",
    view: { lat: 43.05, lon: 6.0, dist: 30000, bearing: 0, up: 15000 },
    why: "The sea floor's depths and the land's heights, coloured, off Toulon",
    credit: "© GEBCO Compilation Group",
  },
  {
    id: "gibs-black-marble",
    theme: "world",
    group: "world",
    title: "NASA GIBS · Black Marble",
    url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml",
    layer: "VIIRS_Black_Marble",
    view: { lat: 48.0, lon: 4.0, dist: 250000, bearing: 180, up: 200000 },
    why: "The Earth's lights at night (VIIRS, 2016), seen from high up",
    credit: "NASA Earth Observatory, NASA GIBS",
  },
  {
    id: "usgs-quakes",
    theme: "world",
    group: "world",
    title: "USGS · M2.5+ earthquakes this week",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson",
    features: 30,
    why: "A live feed: the week's earthquakes, points",
    credit: "U.S. Geological Survey",
  },
  {
    id: "fr-departements",
    theme: "world",
    group: "world",
    title: "France · départements",
    url: "https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements-version-simplifiee.geojson",
    view: { lat: 45.75, lon: 4.85, dist: 150000, bearing: 180, up: 100000 },
    features: 96,
    why: "The départements' outlines (GeoJSON on GitHub)",
    credit: "Grégoire David, from IGN's Admin Express (Licence Ouverte)",
  },
  {
    id: "ne-countries",
    theme: "world",
    group: "world",
    title: "Natural Earth · countries",
    url: "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson",
    features: 170,
    why: "The world's countries at 1:110 million",
    credit: "Natural Earth (public domain)",
  },
  {
    id: "gvp-volcanoes",
    theme: "world",
    group: "world",
    title: "Smithsonian · Holocene volcanoes (WFS)",
    url: "https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes&outputFormat=application/json",
    features: 1000,
    proxy: true,
    why: "The world's volcanoes active since the last ice age: a WFS answering GeoJSON, read through the proxy",
    credit: "Global Volcanism Program, Smithsonian Institution",
  },
];

/** The catalogue's entry already among the sources (the same URL): its source's id, or null. */
export function catalogueSource(g: GisService, e: CatalogueEntry): string | null {
  for (const s of g.sources.values()) if (s.url === e.url) return s.id;
  return null;
}

/** An entry of the catalogue added (or found among the sources), its layer shown alone in its source, the camera over its place:
 *  its source's id and why not (null: done). */
export async function addFromCatalogue(g: GisService, id: string): Promise<{ sourceId: string | null; why: string | null }> {
  const e = GIS_CATALOGUE.find((x) => x.id === id);
  if (!e) return { sourceId: null, why: `no « ${id} » in the catalogue` };
  const sid = catalogueSource(g, e) ?? (await g.addUrl(e.url));
  const s = g.sources.get(sid);
  if (!s || s.state === "error") return { sourceId: sid, why: s?.error ?? "not read" };
  // (its name and credit in the tree: the catalogue's, not a template's host)
  if (s.title !== e.title) g.describe(sid, { title: e.title, attribution: e.credit });
  if (e.layer) {
    const L = [...g.layers.values()].find((l) => l.sourceId === sid && l.name === e.layer);
    if (!L) return { sourceId: sid, why: `no layer « ${e.layer} » in this service any more` };
    for (const r of s.layers) g.setVisible(r, false, false);
    g.setVisible(L.id, true);
  } else for (const r of s.layers) g.setVisible(r, true);
  return { sourceId: sid, why: e.view ? g.lookOver(e.view) : null };
}

// The GIS viewer's catalogue (docs/PLAN-GIS-VIEWER-AAA.md; Sam's ask of 6 Dec 2026): public geographic layers on the web,
// each with the place where it says something — XYZ templates, WMTS and WMS capabilities, GeoJSON, a WFS answering GeoJSON.
// One list for the explorer's « Catalogue » tab, `__bh.gis.catalogue`, TARS's `gis catalogue` and the e2e that checks every
// entry against its server (tests/e2e/gis-catalogue.e2e.test.ts): an entry added here is an entry tested there.
// Nothing is copied: each source is read from its own server when added (direct, or through the game's GIS proxy), under its
// own terms — its credit given here and in the source's attribution.

import { tf } from "../i18n";
import type { GisBody } from "./body";
import { builtinMissionDoc } from "./planetary-places";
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
export type CatalogueTheme = "maps" | "outdoors" | "risks" | "history" | "city" | "sea" | "world" | "science" | "missions";
export const CATALOGUE_THEMES: CatalogueTheme[] = ["maps", "outdoors", "risks", "history", "city", "sea", "world", "science", "missions"];
export interface CatalogueEntry {
  id: string;
  /** (LM4) which body this entry belongs to (absent: `"earth"`) */
  body?: GisBody;
  theme: CatalogueTheme;
  /** the e2e's batch (one IGN-heavy batch at a time across the lab's Macs) */
  group: "alps" | "towns" | "world" | "moon" | "mars";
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
  // ---------------------------------------------------------------- (LM4) the Moon — scientific & mission layers (probed 6 Dec 2026)
  {
    id: "moon-geol-unified",
    body: "moon",
    theme: "science",
    group: "moon",
    title: "USGS · Unified Geologic Map of the Moon (1:5M)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/Unified_Geologic_Map_of_the_Moon_RASTER/1.0.0/WMTSCapabilities.xml",
    view: { lat: 9.62, lon: -20.08, dist: 120_000, bearing: 180, up: 90_000 },
    why: "Global 1:5M stratigraphic geologic units, basins and crater ejecta (Fortezzo et al. 2020)",
    credit: "USGS Astrogeology / NASA Moon Trek (Public Domain)",
  },
  {
    id: "moon-grail-bouguer",
    body: "moon",
    theme: "science",
    group: "moon",
    title: "NASA GRAIL · Bouguer gravity (L1200)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/gggrx_1200a_boug_l1200.eq/1.0.0/WMTSCapabilities.xml",
    view: { lat: 17.0, lon: 59.1, dist: 350_000, bearing: 180, up: 300_000 },
    why: "Subsurface mass concentrations (mascons) under lunar basins, measured by GRAIL",
    credit: "NASA / JPL / MIT GRAIL, Moon Trek",
  },
  {
    id: "moon-feo",
    body: "moon",
    theme: "science",
    group: "moon",
    title: "Clementine · FeO iron abundance (wt%)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/Clem_UVVIS_FeO_Clr_Global_152ppd/1.0.0/WMTSCapabilities.xml",
    view: { lat: 8.5, lon: 31.4, dist: 350_000, bearing: 180, up: 280_000 },
    why: "Iron oxide weight percent: basaltic maria vs anorthositic highlands",
    credit: "NASA / USGS Clementine UVVIS, Moon Trek",
  },
  {
    id: "moon-tio2",
    body: "moon",
    theme: "science",
    group: "moon",
    title: "Clementine · TiO2 titanium abundance (wt%)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/Clem_UVVIS_TiO2_Clr_Global_152ppd/1.0.0/WMTSCapabilities.xml",
    view: { lat: 8.5, lon: 31.4, dist: 350_000, bearing: 180, up: 280_000 },
    why: "Titanium dioxide (ilmenite) concentration — key ISRU oxygen/metal resource",
    credit: "NASA / USGS Clementine UVVIS, Moon Trek",
  },
  {
    id: "moon-he3",
    body: "moon",
    theme: "science",
    group: "moon",
    title: "LRO + Kaguya · Helium-3 potential (« 3He Dig Here »)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/3He_Dig_Here_Layer/1.0.0/WMTSCapabilities.xml",
    view: { lat: 8.5, lon: 31.4, dist: 350_000, bearing: 180, up: 280_000 },
    why: "Estimated Helium-3 abundance across lunar maria",
    credit: "NASA LRO / JAXA Kaguya, Moon Trek",
  },
  {
    id: "moon-minirf-ice",
    body: "moon",
    theme: "science",
    group: "moon",
    title: "LRO Mini-RF · radar circular polarisation (CPR)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/LRO_MiniRF_CPR_Gray_Global_128ppd/1.0.0/WMTSCapabilities.xml",
    view: { lat: -43.31, lon: -11.36, dist: 120_000, bearing: 180, up: 85_000 },
    why: "S-band radar circular polarisation ratio: fresh blocky ejecta & polar water-ice signatures",
    credit: "NASA / JHU-APL LRO Mini-RF, Moon Trek",
  },
  {
    id: "moon-psr-south",
    body: "moon",
    theme: "missions",
    group: "moon",
    title: "LRO LOLA · South Pole Permanently Shadowed Regions (Artemis)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/LRO_LOLA_Illumination_SPole65S_240m_EQ/1.0.0/WMTSCapabilities.xml",
    view: { lat: -80.0, lon: 0.0, dist: 180_000, bearing: 0, up: 140_000 },
    why: "Permanently shadowed cold traps & illumination near the lunar South Pole (65°S–90°S)",
    credit: "NASA GSFC LRO LOLA, Moon Trek",
  },
  {
    id: "moon-apollo15-nac",
    body: "moon",
    theme: "missions",
    group: "moon",
    title: "LRO NAC · Apollo 15 Hadley Rille (~0.5 m/px)",
    url: "https://trek.nasa.gov/tiles/Moon/EQ/LRO_NAC_Apollo15_Mosaic_p/1.0.0/WMTSCapabilities.xml",
    view: { lat: 26.1322, lon: 3.6339, dist: 3500, bearing: 180, up: 2200 },
    why: "Sub-metre LRO Narrow Angle Camera orthomosaic of the Apollo 15 landing site & Rima Hadley",
    credit: "NASA / GSFC / ASU LROC, Moon Trek",
  },
  {
    id: "moon-lola-color",
    body: "moon",
    theme: "maps",
    group: "moon",
    title: "USGS · LOLA colour shaded elevation",
    url: "https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/earth/moon_simp_cyl.map&SERVICE=WMS&REQUEST=GetCapabilities",
    layer: "LOLA_color",
    view: { lat: -43.31, lon: -11.36, dist: 160_000, bearing: 180, up: 120_000 },
    why: "Global LOLA colour hypsometry over Tycho and the southern highlands",
    credit: "USGS Astrogeology / NASA LRO LOLA",
  },
  {
    id: "moon-opm-basemap",
    body: "moon",
    theme: "maps",
    group: "moon",
    title: "OpenPlanetaryMap · Moon named map (IAU)",
    url: "https://cartocdn-gusc.global.ssl.fastly.net/opmbuilder/api/v1/map/named/opm-moon-basemap-v0-1/all/{z}/{x}/{y}.png",
    view: { lat: 9.62, lon: -20.08, dist: 140_000, bearing: 180, up: 100_000 },
    why: "Stylised lunar topographic map with official IAU crater & mare labels",
    credit: "OpenPlanetaryMap (CC-BY)",
  },
  {
    id: "moon-missions",
    body: "moon",
    theme: "missions",
    group: "moon",
    title: "Moon · landing sites (Apollo, Luna, Surveyor, Chang'e, Chandrayaan-3, SLIM)",
    url: "kerr:missions/moon",
    view: { lat: 0.6742, lon: 23.4731, dist: 35_000, bearing: 180, up: 25_000 },
    features: 20,
    why: "Every historic and modern soft landing on the Moon, with mission attributes (offline GeoJSON)",
    credit: "NASA NSSDC / PDS / CNSA / ISRO / JAXA",
  },
  // ---------------------------------------------------------------- (LM4) Mars — scientific & live rover layers (probed 6 Dec 2026)
  {
    id: "mars-m20-traverse",
    body: "mars",
    theme: "missions",
    group: "mars",
    title: "NASA MMGIS · Perseverance live traverse (Jezero)",
    url: "https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_traverse.json",
    view: { lat: 18.4447, lon: 77.4508, dist: 4500, bearing: 180, up: 3000 },
    features: 10,
    proxy: true,
    why: "Live Perseverance rover drive path across Jezero Crater delta, direct from NASA JPL MMGIS",
    credit: "NASA / JPL-Caltech (MMGIS Mars 2020)",
  },
  {
    id: "mars-m20-waypoints",
    body: "mars",
    theme: "missions",
    group: "mars",
    title: "NASA MMGIS · Perseverance live waypoints (sols)",
    url: "https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json",
    view: { lat: 18.4447, lon: 77.4508, dist: 4500, bearing: 180, up: 3000 },
    features: 50,
    proxy: true,
    why: "Every Perseverance rover stop with sol, RMC and drive telemetry, live from NASA JPL",
    credit: "NASA / JPL-Caltech (MMGIS Mars 2020)",
  },
  {
    id: "mars-msl-traverse",
    body: "mars",
    theme: "missions",
    group: "mars",
    title: "NASA MMGIS · Curiosity live traverse (Gale Crater)",
    url: "https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/MSL_traverse.json",
    view: { lat: -4.66, lon: 137.4, dist: 9000, bearing: 180, up: 6000 },
    features: 10,
    proxy: true,
    why: "Live Curiosity rover path climbing Mount Sharp in Gale Crater, from NASA JPL MMGIS",
    credit: "NASA / JPL-Caltech (MMGIS MSL)",
  },
  {
    id: "mars-msl-waypoints",
    body: "mars",
    theme: "missions",
    group: "mars",
    title: "NASA MMGIS · Curiosity live waypoints (sols)",
    url: "https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/MSL_waypoints.json",
    view: { lat: -4.66, lon: 137.4, dist: 9000, bearing: 180, up: 6000 },
    features: 50,
    proxy: true,
    why: "Every Curiosity rover stop in Gale Crater with sol and distance telemetry",
    credit: "NASA / JPL-Caltech (MMGIS MSL)",
  },
  {
    id: "mars-jezero-hirise",
    body: "mars",
    theme: "missions",
    group: "mars",
    title: "MRO HiRISE · Jezero Crater 25 cm/px",
    url: "https://trek.nasa.gov/tiles/Mars/EQ/JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first_dd/1.0.0/WMTSCapabilities.xml",
    view: { lat: 18.4447, lon: 77.4508, dist: 2500, bearing: 180, up: 1800 },
    why: "25 cm/pixel HiRISE orthomosaic of Perseverance's landing site and river delta (40× sharper than CTX)",
    credit: "NASA / JPL / University of Arizona (HiRISE), Mars Trek",
  },
  {
    id: "mars-gale-hirise",
    body: "mars",
    theme: "missions",
    group: "mars",
    title: "MRO HiRISE · Gale Crater (Curiosity)",
    url: "https://trek.nasa.gov/tiles/Mars/EQ/curiosity_hirise_mosaic/1.0.0/WMTSCapabilities.xml",
    view: { lat: -4.5895, lon: 137.4417, dist: 3000, bearing: 180, up: 2200 },
    why: "Ultra-high-resolution HiRISE mosaic of Bradbury Landing and Mount Sharp foothills",
    credit: "NASA / JPL / University of Arizona (HiRISE), Mars Trek",
  },
  {
    id: "mars-sim3292-geology",
    body: "mars",
    theme: "science",
    group: "mars",
    title: "USGS SIM 3292 · Global Geologic Map of Mars",
    url: "https://trek.nasa.gov/tiles/Mars/EQ/SIM3292_Global_Geology/1.0.0/WMTSCapabilities.xml",
    view: { lat: -13.9, lon: -59.2, dist: 450_000, bearing: 180, up: 350_000 },
    why: "Global Martian chronostratigraphy: Noachian, Hesperian and Amazonian units (Tanaka et al. 2014)",
    credit: "USGS Astrogeology (SIM 3292), Mars Trek",
  },
  {
    id: "mars-themis-night",
    body: "mars",
    theme: "science",
    group: "mars",
    title: "Mars Odyssey · THEMIS Night IR 100 m (thermal inertia)",
    url: "https://trek.nasa.gov/tiles/Mars/EQ/THEMIS_NightIR_ControlledMosaics_100m_v2_oct2018/1.0.0/WMTSCapabilities.xml",
    view: { lat: -13.9, lon: -59.2, dist: 250_000, bearing: 180, up: 180_000 },
    why: "Nighttime infrared: exposed bedrock glows warm while fine dust cools rapidly",
    credit: "NASA / JPL / ASU THEMIS, Mars Trek",
  },
  {
    id: "mars-tes-inertia",
    body: "mars",
    theme: "science",
    group: "mars",
    title: "MGS TES · global thermal inertia",
    url: "https://trek.nasa.gov/tiles/Mars/EQ/TES_Thermal_Inertia/1.0.0/WMTSCapabilities.xml",
    view: { lat: -13.9, lon: -59.2, dist: 500_000, bearing: 180, up: 400_000 },
    why: "Global surface thermal inertia derived from Mars Global Surveyor TES",
    credit: "NASA / JPL / ASU MGS TES, Mars Trek",
  },
  {
    id: "mars-mola-roughness",
    body: "mars",
    theme: "science",
    group: "mars",
    title: "MGS MOLA · global surface roughness",
    url: "https://trek.nasa.gov/tiles/Mars/EQ/mola_roughness/1.0.0/WMTSCapabilities.xml",
    view: { lat: 18.65, lon: -133.8, dist: 450_000, bearing: 180, up: 350_000 },
    why: "Laser altimeter pulse-spread surface roughness: lava flows, boulder fields & landing hazards",
    credit: "NASA GSFC MGS MOLA, Mars Trek",
  },
  {
    id: "mars-mola-color",
    body: "mars",
    theme: "maps",
    group: "mars",
    title: "MOLA + HRSC · colour shaded elevation (200 m)",
    url: "https://trek.nasa.gov/tiles/Mars/EQ/Mars_MOLA_blend200ppx_HRSC_ClrShade_clon0dd_200mpp_lzw/1.0.0/WMTSCapabilities.xml",
    view: { lat: -13.9, lon: -59.2, dist: 450_000, bearing: 180, up: 350_000 },
    why: "Colour hypsometry from Olympus Mons (+21 km) to Hellas Planitia (−8 km)",
    credit: "NASA MOLA / ESA HRSC / USGS, Mars Trek",
  },
  {
    id: "mars-opm-basemap",
    body: "mars",
    theme: "maps",
    group: "mars",
    title: "OpenPlanetaryMap · Mars named map (IAU)",
    url: "https://cartocdn-gusc.global.ssl.fastly.net/opmbuilder/api/v1/map/named/opm-mars-basemap-v0-2/all/{z}/{x}/{y}.png",
    view: { lat: -13.9, lon: -59.2, dist: 450_000, bearing: 180, up: 350_000 },
    why: "Stylised Martian topographic map with official IAU names",
    credit: "OpenPlanetaryMap (CC-BY)",
  },
  {
    id: "mars-missions",
    body: "mars",
    theme: "missions",
    group: "mars",
    title: "Mars · landing sites (Viking, Pathfinder, Spirit, Opportunity, Curiosity, InSight, Perseverance, Zhurong)",
    url: "kerr:missions/mars",
    view: { lat: 18.4447, lon: 77.4508, dist: 40_000, bearing: 180, up: 28_000 },
    features: 10,
    why: "Every successful surface mission on Mars, with agency, year and notes (offline GeoJSON)",
    credit: "NASA NSSDC / JPL / CNSA",
  },
];

/** The catalogue's entry already among the sources (the same URL and body): its source's id, or null. */
export function catalogueSource(g: GisService, e: CatalogueEntry): string | null {
  const b = e.body ?? "earth";
  for (const s of g.sources.values()) if ((s.body ?? "earth") === b && (s.url === e.url || s.url === `file:${e.id}.geojson`)) return s.id;
  return null;
}

/** An entry of the catalogue added (or found among the sources), its layer shown alone in its source, the camera over its place:
 *  its source's id and why not (null: done). */
export async function addFromCatalogue(g: GisService, id: string): Promise<{ sourceId: string | null; why: string | null }> {
  const e = GIS_CATALOGUE.find((x) => x.id === id);
  if (!e) return { sourceId: null, why: tf("no « {0} » in the catalogue", id) };
  const b = e.body ?? "earth";
  g.setBody(b);
  const builtin = builtinMissionDoc(e.url);
  const sid =
    catalogueSource(g, e) ??
    (builtin
      ? await g.addFile(`${e.id}.geojson`, builtin.text, { kind: "geojson", title: e.title, body: b })
      : await g.addUrl(e.url, { body: b, ...(e.proxy ? { proxy: true } : {}) }));
  const s = g.sources.get(sid);
  if (!s || s.state === "error") return { sourceId: sid, why: s?.error ?? tf("not read") };
  // (its name and credit in the tree: the catalogue's, not a template's host)
  if (s.title !== e.title) g.describe(sid, { title: e.title, attribution: e.credit });
  if (e.layer) {
    const L = [...g.layers.values()].find((l) => l.sourceId === sid && l.name === e.layer);
    if (!L) return { sourceId: sid, why: tf("no layer « {0} » in this service any more", e.layer) };
    for (const r of s.layers) g.setVisible(r, false, false);
    g.setVisible(L.id, true);
  } else for (const r of s.layers) g.setVisible(r, true);
  return { sourceId: sid, why: e.view ? g.lookOver(e.view, b) : null };
}

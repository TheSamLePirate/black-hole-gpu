// PLAN-GIS-VIEWER-AAA G0 — how many real public GIS services a page could read straight (CORS from the game's origin, over
// HTTPS), and how many need the GIS proxy (server/gis-proxy.ts). A sample of well-known WMS/WMTS endpoints, each asked its
// capabilities once with the game's Origin; their answer's Access-Control-Allow-Origin read. One request each: no load.
//
//   bun scripts/gis-cors-survey.ts [--json out.json]

const ORIGIN = "https://samlepirate.org";
const SAMPLE: [string, string][] = [
  ["IGN Géoplateforme WMS raster", "https://data.geopf.fr/wms-r/wms?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["IGN Géoplateforme WMS vecteur", "https://data.geopf.fr/wms-v/ows?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["IGN Géoplateforme WMTS", "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetCapabilities"],
  ["swisstopo WMS", "https://wms.geo.admin.ch/?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["swisstopo WMTS", "https://wmts.geo.admin.ch/EPSG/3857/1.0.0/WMTSCapabilities.xml"],
  ["terrestris OSM WMS", "https://ows.terrestris.de/osm/service?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["mundialis WMS", "https://ows.mundialis.de/services/service?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["NASA GIBS WMS", "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["NASA GIBS WMTS", "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml"],
  ["EOX WMS", "https://tiles.maps.eox.at/wms?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["BRGM géologie", "http://geoservices.brgm.fr/geologie?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["Sandre (eau)", "https://services.sandre.eaufrance.fr/geo/sandre?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["Géorisques", "https://georisques.gouv.fr/services?SERVICE=WMS&REQUEST=GetCapabilities"],
  [
    "EEA Corine (ArcGIS)",
    "https://image.discomap.eea.europa.eu/arcgis/services/Corine/CLC2018_WM/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities",
  ],
  [
    "USGS Topo (ArcGIS)",
    "https://basemap.nationalmap.gov/arcgis/services/USGSTopo/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities",
  ],
  ["geoportail.lu", "https://wms.geoportail.lu/opendata/service?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["Bayern DOP20", "https://geoservices.bayern.de/od/wms/dop/v1/dop20?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["NOAA nowCOAST", "https://nowcoast.noaa.gov/geoserver/ows?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["GEBCO", "https://wms.gebco.net/mapserv?SERVICE=WMS&REQUEST=GetCapabilities"],
  ["Geonorge topo", "https://wms.geonorge.no/skwms1/wms.topo?SERVICE=WMS&REQUEST=GetCapabilities"],
];

interface Row {
  name: string;
  host: string;
  https: boolean;
  status: number | string;
  acao: string | null;
  direct: boolean;
  ms: number;
}

const rows: Row[] = [];
await Promise.all(
  SAMPLE.map(async ([name, url]) => {
    const t0 = performance.now();
    const u = new URL(url);
    let status: number | string = "?";
    let acao: string | null = null;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20_000);
      const r = await fetch(url, { headers: { origin: ORIGIN, "user-agent": "kerr-gis-survey" }, signal: ctl.signal });
      clearTimeout(timer);
      status = r.status;
      acao = r.headers.get("access-control-allow-origin");
      await r.body?.cancel();
    } catch (e) {
      status = (e as Error).name === "AbortError" ? "timeout" : "unreachable";
    }
    const https = u.protocol === "https:";
    rows.push({
      name,
      host: u.host,
      https,
      status,
      acao,
      direct: https && typeof status === "number" && status < 400 && (acao === "*" || acao === ORIGIN),
      ms: Math.round(performance.now() - t0),
    });
  }),
);
rows.sort((a, b) => a.name.localeCompare(b.name));
const reached = rows.filter((r) => typeof r.status === "number" && r.status < 400);
const direct = rows.filter((r) => r.direct);
for (const r of rows)
  console.log(
    `${r.direct ? "DIRECT" : "PROXY "}  ${String(r.status).padEnd(11)} ${(r.acao ?? "—").padEnd(24)} ${r.https ? "https" : "http "}  ${r.name} (${r.host}, ${r.ms} ms)`,
  );
console.log(
  `\n${direct.length}/${reached.length} reachable services readable straight from the page; ${reached.length - direct.length} need the proxy; ${rows.length - reached.length} unreachable from here.`,
);
const out = process.argv.indexOf("--json");
if (out > 0) await Bun.write(process.argv[out + 1]!, JSON.stringify({ when: new Date().toISOString(), origin: ORIGIN, rows }, null, 1));

// The GIS viewer's witness service (docs/PLAN-GIS-VIEWER-AAA.md G0): a small WMS 1.1.1/1.3.0 and WMTS under Bun.serve,
// reproducible and offline, for the unit tests and the e2e. Its images carry control points whose place is known exactly
// — an asymmetric cross (a long arm east, a short one north) at each, a coloured border — so that an axis swapped, a box
// shifted or a tile flipped shows at once (the plan's positive witness). It also sends an exception with HTTP 200, a
// GetFeatureInfo answer, and lists a layer only in Lambert-93 (refused by the viewer, said).
//
//   const w = startGisFixture();  …  w.url  …  w.stop()

import { deflateSync } from "node:zlib";

/** The control points [lon, lat] (Chamonix's valley, a summit, and one across the antimeridian). */
export const CONTROL_POINTS: [number, number][] = [
  [6.8694, 45.9237],
  [6.865, 45.8326],
  [179.9, -16.5],
];

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** RGBA pixels → PNG bytes. */
export function encodePng(w: number, h: number, rgba: Uint8Array): Uint8Array {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", new Uint8Array(deflateSync(raw))),
    chunk("IEND", new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const R = 6378137;
const fromMerc = (x: number, y: number) => [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];

/**
 * A GetMap image: transparent, a thin border, and at each control point inside the box an asymmetric cross — 9 px east,
 * 4 px north, 1 px west and south — in red; the pixel's place computed exactly from the box and the CRS (rows linear
 * in latitude for degrees, in Mercator metres for EPSG:3857).
 */
export function renderMap(crs: string, version: string, bbox: number[], w: number, h: number): Uint8Array {
  let [minx, miny, maxx, maxy] = bbox as [number, number, number, number];
  const geo = crs !== "EPSG:3857";
  if (geo && version === "1.3.0" && crs === "EPSG:4326") [minx, miny, maxx, maxy] = [miny, minx, maxy, maxx];
  const px = new Uint8Array(w * h * 4);
  const set = (x: number, y: number, c: [number, number, number, number]) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    px.set(c, (y * w + x) * 4);
  };
  for (let x = 0; x < w; x++) {
    set(x, 0, [0, 90, 255, 160]);
    set(x, h - 1, [0, 90, 255, 160]);
  }
  for (let y = 0; y < h; y++) {
    set(0, y, [0, 90, 255, 160]);
    set(w - 1, y, [0, 90, 255, 160]);
  }
  const toPx = (lon: number, lat: number): [number, number] => {
    let X = lon,
      Y = lat;
    if (!geo) {
      X = (R * lon * Math.PI) / 180;
      Y = R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    }
    return [Math.floor(((X - minx) / (maxx - minx)) * w), Math.floor(((maxy - Y) / (maxy - miny)) * h)];
  };
  for (const [lon, lat] of CONTROL_POINTS) {
    const [cx, cy] = toPx(lon, lat);
    if (cx < -10 || cy < -10 || cx > w + 10 || cy > h + 10) continue;
    const red: [number, number, number, number] = [255, 0, 0, 255];
    for (let k = -1; k <= 9; k++) set(cx + k, cy, red);
    for (let k = -1; k <= 4; k++) set(cx, cy - k, red);
  }
  void fromMerc;
  return encodePng(w, h, px);
}

const CAPS_130 = (base: string) => `<?xml version="1.0" encoding="UTF-8"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink">
<Service><Name>WMS</Name><Title>Témoin GIS (kerr)</Title></Service>
<Capability>
 <Request>
  <GetCapabilities><Format>text/xml</Format><DCPType><HTTP><Get><OnlineResource xlink:href="${base}/wms?"/></Get></HTTP></DCPType></GetCapabilities>
  <GetMap><Format>image/png</Format><DCPType><HTTP><Get><OnlineResource xlink:href="${base}/wms?"/></Get></HTTP></DCPType></GetMap>
  <GetFeatureInfo><Format>text/plain</Format><DCPType><HTTP><Get><OnlineResource xlink:href="${base}/wms?"/></Get></HTTP></DCPType></GetFeatureInfo>
 </Request>
 <Layer><Title>Témoin</Title><CRS>EPSG:2154</CRS>
  <EX_GeographicBoundingBox><westBoundLongitude>-180</westBoundLongitude><eastBoundLongitude>180</eastBoundLongitude><southBoundLatitude>-85</southBoundLatitude><northBoundLatitude>85</northBoundLatitude></EX_GeographicBoundingBox>
  <Layer queryable="1"><Name>controle</Name><Title>Points de contrôle</Title><CRS>EPSG:4326</CRS><CRS>CRS:84</CRS><CRS>EPSG:3857</CRS>
   <EX_GeographicBoundingBox><westBoundLongitude>6.7</westBoundLongitude><eastBoundLongitude>7.1</eastBoundLongitude><southBoundLatitude>45.7</southBoundLatitude><northBoundLatitude>46.1</northBoundLatitude></EX_GeographicBoundingBox>
   <Style><Name>default</Name><Title>Défaut</Title></Style></Layer>
  <Layer><Name>geo</Name><Title>Contrôle en degrés seulement</Title><CRS>EPSG:4326</CRS></Layer>
  <Layer><Name>lambert</Name><Title>Lambert-93 seulement</Title></Layer>
 </Layer>
</Capability></WMS_Capabilities>`;

export interface GisFixture {
  url: string;
  port: number;
  /** requests seen, by kind (GetMap, GetFeatureInfo, …) */
  seen: Map<string, number>;
  /** (E4) every request's host, path and query, in order */
  log: string[];
  stop(): void;
}

/** (E4) A WFS 1.1.0's capabilities: two feature types over Chamonix, GeoJSON announced. */
const WFS_CAPS = (base: string) => `<?xml version="1.0" encoding="UTF-8"?>
<wfs:WFS_Capabilities version="1.1.0" xmlns:wfs="http://www.opengis.net/wfs" xmlns:ows="http://www.opengis.net/ows" xmlns:xlink="http://www.w3.org/1999/xlink">
<ows:ServiceIdentification><ows:Title>Témoin WFS (kerr)</ows:Title></ows:ServiceIdentification>
<ows:OperationsMetadata><ows:Operation name="GetFeature"><ows:DCP><ows:HTTP><ows:Get xlink:href="${base}/wfs?"/></ows:HTTP></ows:DCP>
<ows:Parameter name="outputFormat"><ows:Value>text/xml; subtype=gml/3.1.1</ows:Value><ows:Value>application/json</ows:Value></ows:Parameter></ows:Operation></ows:OperationsMetadata>
<FeatureTypeList>
 <FeatureType><Name>kerr:refuges</Name><Title>Refuges</Title><ows:WGS84BoundingBox><ows:LowerCorner>6.8 45.85</ows:LowerCorner><ows:UpperCorner>6.95 45.95</ows:UpperCorner></ows:WGS84BoundingBox></FeatureType>
 <FeatureType><Name>kerr:lacs</Name><Title>Lacs</Title><ows:WGS84BoundingBox><ows:LowerCorner>6.8 45.85</ows:LowerCorner><ows:UpperCorner>6.95 45.95</ows:UpperCorner></ows:WGS84BoundingBox></FeatureType>
</FeatureTypeList></wfs:WFS_Capabilities>`;

/** (E4) The WFS's features in GeoJSON, by type. */
export const WFS_FEATURES: Record<string, unknown> = {
  "kerr:refuges": {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { nom: "Refuge du Lac Blanc", alt: 2352 },
        geometry: { type: "Point", coordinates: [6.8848, 45.9692] },
      },
      {
        type: "Feature",
        properties: { nom: "Refuge de Bellachat", alt: 2136 },
        geometry: { type: "Point", coordinates: [6.8357, 45.8986] },
      },
    ],
  },
  "kerr:lacs": {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { nom: "Lac témoin" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [6.85, 45.9],
              [6.87, 45.9],
              [6.87, 45.91],
              [6.85, 45.91],
              [6.85, 45.9],
            ],
          ],
        },
      },
    ],
  },
};

/** (E4) A GPX: a waypoint and a track of two segments over Chamonix. */
export const GPX_WITNESS = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="kerr" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>Trace témoin</name></metadata>
<wpt lat="45.9237" lon="6.8694"><ele>1035</ele><name>Église</name></wpt>
<trk><name>Sentier</name><trkseg><trkpt lat="45.90" lon="6.85"/><trkpt lat="45.91" lon="6.86"/><trkpt lat="45.92" lon="6.87"/></trkseg>
<trkseg><trkpt lat="45.93" lon="6.88"/><trkpt lat="45.94" lon="6.89"/></trkseg></trk></gpx>`;

/** (E4) A CSV of places by lat/lon (semicolons, a comma decimal), and one by WKT. */
export const CSV_WITNESS = "nom;lat;lon;alt\nÉglise;45,9237;6,8694;1035\nTacul;45,8326;6,865;4248\nsans lieu;;;0\n";
export const WKT_CSV_WITNESS =
  'id,wkt\n1,"POLYGON ((6.85 45.9, 6.87 45.9, 6.87 45.91, 6.85 45.91, 6.85 45.9))"\n2,"LINESTRING (6.84 45.89, 6.88 45.93)"\n';

/** The witness service started on a free port. `cors`: whether it sends CORS headers (false: the proxy's case). */
export function startGisFixture(o: { cors?: boolean; port?: number } = {}): GisFixture {
  const seen = new Map<string, number>();
  const log: string[] = [];
  const head = (type: string) => ({ "content-type": type, ...(o.cors !== false ? { "access-control-allow-origin": "*" } : {}) });
  const server = Bun.serve({
    port: o.port ?? 0,
    fetch(req) {
      const u = new URL(req.url);
      const q = new Map([...u.searchParams].map(([k, v]) => [k.toUpperCase(), v]));
      const base = `http://${u.host}`;
      log.push(`${u.host}${u.pathname}${u.search}`);
      if (log.length > 5000) log.splice(0, 1000);
      if (u.pathname === "/rando.kml") return new Response(KML_WITNESS, { headers: head("application/vnd.google-earth.kml+xml") });
      // (E4) a GPX, CSV files, a WFS
      if (u.pathname === "/trace.gpx") return new Response(GPX_WITNESS, { headers: head("application/gpx+xml") });
      if (u.pathname === "/lieux.csv") return new Response(CSV_WITNESS, { headers: head("text/csv") });
      if (u.pathname === "/zones.csv") return new Response(WKT_CSV_WITNESS, { headers: head("text/csv") });
      if (u.pathname === "/wfs") {
        const r = (q.get("REQUEST") ?? "").toUpperCase();
        seen.set(`WFS ${r}`, (seen.get(`WFS ${r}`) ?? 0) + 1);
        if (r === "GETCAPABILITIES") return new Response(WFS_CAPS(base), { headers: head("text/xml") });
        const fc = WFS_FEATURES[q.get("TYPENAME") ?? q.get("TYPENAMES") ?? ""];
        if (r === "GETFEATURE" && fc && /json/i.test(q.get("OUTPUTFORMAT") ?? ""))
          return new Response(JSON.stringify(fc), { headers: head("application/json") });
        return new Response('<ExceptionReport><Exception exceptionCode="InvalidParameterValue"/></ExceptionReport>', {
          headers: head("text/xml"),
        });
      }
      // (E1) a plain XYZ layer of one colour: /xyz/<r>,<g>,<b>/{z}/{x}/{y}.png — two of them over each other show their order
      const xyz = /^\/xyz\/(\d+),(\d+),(\d+)\/\d+\/\d+\/\d+\.png$/.exec(u.pathname);
      if (xyz) {
        const px = new Uint8Array(256 * 256 * 4);
        for (let i = 0; i < px.length; i += 4) px.set([Number(xyz[1]), Number(xyz[2]), Number(xyz[3]), 255], i);
        seen.set("XYZ", (seen.get("XYZ") ?? 0) + 1);
        return new Response(encodePng(256, 256, px) as Uint8Array<ArrayBuffer>, { headers: head("image/png") });
      }
      if (u.pathname !== "/wms") return new Response("not found", { status: 404 });
      const r = (q.get("REQUEST") ?? "").toUpperCase();
      seen.set(r, (seen.get(r) ?? 0) + 1);
      if (r === "GETCAPABILITIES") return new Response(CAPS_130(base), { headers: head("text/xml") });
      const layer = q.get("LAYERS") ?? q.get("QUERY_LAYERS") ?? "";
      const crs = q.get("CRS") ?? q.get("SRS") ?? "";
      if (layer === "lambert" || !["EPSG:4326", "CRS:84", "EPSG:3857"].includes(crs))
        // (the exception sent with HTTP 200, as many servers do)
        return new Response(
          `<?xml version="1.0"?><ServiceExceptionReport version="1.3.0"><ServiceException code="InvalidCRS">CRS ${crs} not served for ${layer}</ServiceException></ServiceExceptionReport>`,
          {
            headers: head("text/xml"),
          },
        );
      const bbox = (q.get("BBOX") ?? "").split(",").map(Number);
      const w = Number(q.get("WIDTH") ?? 256),
        h = Number(q.get("HEIGHT") ?? 256);
      const version = q.get("VERSION") ?? "1.3.0";
      if (r === "GETMAP")
        return new Response(renderMap(crs, version, bbox, w, h) as Uint8Array<ArrayBuffer>, { headers: head("image/png") });
      if (r === "GETFEATUREINFO") {
        const i = q.get("I") ?? q.get("X"),
          j = q.get("J") ?? q.get("Y");
        return new Response(`layer=${layer}\ncrs=${crs}\npixel=${i},${j}\nbbox=${bbox.join(",")}`, { headers: head("text/plain") });
      }
      return new Response("bad request", { status: 400 });
    },
  });
  return { url: `http://localhost:${server.port}`, port: server.port!, seen, log, stop: () => server.stop(true) };
}

/** A hiking KML over the witness's control points (a refuge, a path, a zone with a hole). */
export const KML_WITNESS = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Témoin Chamonix</name>
<Style id="path"><LineStyle><color>ff00a5ff</color><width>4</width></LineStyle></Style>
<Style id="zone"><LineStyle><color>ffffff00</color><width>2</width></LineStyle><PolyStyle><color>4000ffff</color></PolyStyle></Style>
<Folder><name>Randonnée</name>
<Placemark id="eglise"><name>Église de Chamonix</name><description>Point de contrôle 1</description><ExtendedData><Data name="ref"><value>CP1</value></Data></ExtendedData><Point><coordinates>6.8694,45.9237,0</coordinates></Point></Placemark>
<Placemark id="sommet"><name>Mont Blanc du Tacul</name><description>Point de contrôle 2</description><ExtendedData><Data name="ref"><value>CP2</value></Data></ExtendedData><Point><coordinates>6.865,45.8326,0</coordinates></Point></Placemark>
<Placemark><name>Sentier</name><styleUrl>#path</styleUrl><LineString><tessellate>1</tessellate><coordinates>6.8694,45.9237 6.88,45.90 6.875,45.87 6.865,45.8326</coordinates></LineString></Placemark>
<Placemark><name>Zone</name><styleUrl>#zone</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>6.84,45.90 6.90,45.90 6.90,45.94 6.84,45.94 6.84,45.90</coordinates></LinearRing></outerBoundaryIs>
<innerBoundaryIs><LinearRing><coordinates>6.86,45.915 6.88,45.915 6.88,45.93 6.86,45.93 6.86,45.915</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark>
</Folder></Document></kml>`;

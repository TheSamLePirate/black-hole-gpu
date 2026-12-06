// The GIS viewer's pure core (docs/PLAN-GIS-VIEWER-AAA.md G0–G1): the XML reader, the reference systems and the WMS axis
// order, the capabilities, the KML reader, the tile requests and the framing of « Aller à ».

import { describe, expect, test } from "bun:test";
import { parseWmsCaps, parseWmtsCaps, pickFormat, ServiceError, capsKind } from "../src/gis/capabilities";
import {
  boxCentre,
  boxOf,
  boxesMeet,
  fromMerc,
  inBox,
  latFirst,
  pickCrs,
  tileLonLat,
  tileMerc,
  tilesOver,
  toMerc,
  wmsBbox,
} from "../src/gis/crs";
import { boxAround, boxRadius, frameBox } from "../src/gis/frame";
import { kmlColour, kmlCoords, parseKml } from "../src/gis/kml";
import { featureInfoRequest, tileRequest } from "../src/gis/tiles";
import { attr, child, parseXml, text, XmlError } from "../src/gis/xml";

describe("xml", () => {
  test("elements, attributes, text, CDATA, entities, prefixes", () => {
    const x = parseXml(
      `<?xml version="1.0"?><!-- c --><kml xmlns:gx="g"><gx:Track a='1' b="x &amp; y">A &lt; B<![CDATA[<b>raw</b>]]>&#233;</gx:Track><e/></kml>`,
    );
    expect(x.local).toBe("kml");
    const t = child(x, "Track")!;
    expect(t.name).toBe("gx:Track");
    expect(t.attrs.b).toBe("x & y");
    expect(text(t)).toBe("A < B<b>raw</b>é");
    expect(child(x, "e")).toBeDefined();
    expect(attr(parseXml(`<a xlink:href="u"/>`), "href")).toBe("u");
  });
  test("a DTD is skipped, never expanded (no entity bomb)", () => {
    const bomb = `<!DOCTYPE r [<!ENTITY a "aaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;">]><r>&b;</r>`;
    const r = parseXml(bomb);
    expect(text(r)).toBe("&b;");
  });
  test("malformed documents throw", () => {
    expect(() => parseXml("<a><b></a>")).toThrow(XmlError);
    expect(() => parseXml("<a>")).toThrow(XmlError);
    expect(() => parseXml("just text")).toThrow(XmlError);
  });
});

describe("reference systems", () => {
  test("Web Mercator round trip and tiles", () => {
    const [x, y] = toMerc(6.87, 45.92);
    const [lon, lat] = fromMerc(x, y);
    expect(lon).toBeCloseTo(6.87, 9);
    expect(lat).toBeCloseTo(45.92, 9);
    const [a, , c] = tileMerc(0, 0, 0);
    expect(a).toBeCloseTo(-20037508.34, 1);
    expect(c).toBeCloseTo(20037508.34, 1);
    const b = tileLonLat(1, 1, 0);
    expect(b.w).toBeCloseTo(0, 9);
    expect(b.s).toBeCloseTo(0, 9);
    expect(b.n).toBeCloseTo(85.0511, 3);
  });
  test("the WMS axis order (the plan's Chamonix witness)", () => {
    const b = { minx: 6.8, miny: 45.8, maxx: 7.0, maxy: 46.0 };
    expect(wmsBbox("1.3.0", "EPSG:4326", b)).toBe("45.8,6.8,46,7");
    expect(wmsBbox("1.3.0", "CRS:84", b)).toBe("6.8,45.8,7,46");
    expect(wmsBbox("1.1.1", "EPSG:4326", b)).toBe("6.8,45.8,7,46");
    expect(latFirst("1.3.0", "EPSG:3857")).toBe(false);
    expect(pickCrs(["EPSG:2154", "CRS:84", "EPSG:4326"])).toBe("EPSG:4326");
    expect(pickCrs(["EPSG:900913"])).toBe("EPSG:3857");
    expect(pickCrs(["EPSG:2154"])).toBeNull();
  });
  test("boxes across the antimeridian", () => {
    const b = boxOf([
      [179, -17],
      [-179, -16],
    ])!;
    expect(b.w).toBe(179);
    expect(b.e).toBe(-179);
    expect(boxCentre(b)[0]).toBeCloseTo(180, 9);
    expect(inBox(b, 179.5, -16.5)).toBe(true);
    expect(inBox(b, 0, -16.5)).toBe(false);
    expect(boxesMeet(b, { w: -179.5, s: -16.8, e: -179.2, n: -16.2 })).toBe(true);
    const t = tilesOver(b, 4);
    expect(t.some((q) => q.x === 0) && t.some((q) => q.x === 15)).toBe(true);
  });
});

const WMS13 = `<?xml version="1.0"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink">
 <Service><Title>Témoin</Title></Service>
 <Capability>
  <Request>
   <GetMap><Format>image/jpeg</Format><Format>image/png</Format>
    <DCPType><HTTP><Get><OnlineResource xlink:href="https://w.example/wms?map=a&amp;"/></Get></HTTP></DCPType></GetMap>
   <GetFeatureInfo><Format>text/plain</Format><Format>application/json</Format>
    <DCPType><HTTP><Get><OnlineResource xlink:href="https://w.example/wms?"/></Get></HTTP></DCPType></GetFeatureInfo>
  </Request>
  <Layer><Title>Racine</Title><CRS>EPSG:4326</CRS><CRS>EPSG:3857</CRS>
   <EX_GeographicBoundingBox><westBoundLongitude>-5</westBoundLongitude><eastBoundLongitude>10</eastBoundLongitude><southBoundLatitude>41</southBoundLatitude><northBoundLatitude>52</northBoundLatitude></EX_GeographicBoundingBox>
   <Layer queryable="1"><Name>sentiers</Name><Title>Sentiers</Title>
    <Style><Name>default</Name><Title>Défaut</Title><LegendURL><OnlineResource xlink:href="https://w.example/leg.png"/></LegendURL></Style>
    <Dimension name="time" default="2024">2020/2024/P1Y</Dimension>
   </Layer>
   <Layer><Name>lambert</Name><Title>Seulement Lambert</Title><CRS>EPSG:2154</CRS></Layer>
  </Layer>
 </Capability>
</WMS_Capabilities>`;

describe("capabilities", () => {
  test("WMS 1.3.0: tree, inheritance, operations", () => {
    expect(capsKind(WMS13)).toBe("wms");
    const c = parseWmsCaps(WMS13);
    expect(c.version).toBe("1.3.0");
    expect(c.title).toBe("Témoin");
    expect(c.getMap).toBe("https://w.example/wms?map=a&");
    expect(pickFormat(c.getMapFormats)).toBe("image/png");
    const [s, l] = c.root.children;
    expect(s!.name).toBe("sentiers");
    expect(s!.queryable).toBe(true);
    expect(s!.crs).toContain("EPSG:3857");
    expect(s!.box).toEqual({ w: -5, s: 41, e: 10, n: 52 });
    expect(s!.styles[0]!.legend).toBe("https://w.example/leg.png");
    expect(s!.dims.TIME!.default).toBe("2024");
    // (CRS inherited, its own added)
    expect(l!.crs).toEqual(["EPSG:4326", "EPSG:3857", "EPSG:2154"]);
  });
  test("WMS 1.1.1 and an exception sent with HTTP 200", () => {
    const x = `<WMT_MS_Capabilities version="1.1.1"><Capability><Request><GetMap><Format>image/png</Format><DCPType><HTTP><Get><OnlineResource xmlns:xlink="x" xlink:href="http://o.example/wms"/></Get></HTTP></DCPType></GetMap></Request>
      <Layer><Title>T</Title><SRS>EPSG:4326 EPSG:3857</SRS><LatLonBoundingBox minx="1" miny="2" maxx="3" maxy="4"/><Layer><Name>n</Name><Title>N</Title></Layer></Layer></Capability></WMT_MS_Capabilities>`;
    const c = parseWmsCaps(x);
    expect(c.version).toBe("1.1.1");
    expect(c.root.children[0]!.crs).toEqual(["EPSG:4326", "EPSG:3857"]);
    expect(c.root.children[0]!.box).toEqual({ w: 1, s: 2, e: 3, n: 4 });
    expect(() =>
      parseWmsCaps(
        `<ServiceExceptionReport><ServiceException code="LayerNotDefined">no such layer</ServiceException></ServiceExceptionReport>`,
      ),
    ).toThrow(ServiceError);
  });
  test("WMTS: Web Mercator sets and their levels", () => {
    const x = `<Capabilities xmlns="http://www.opengis.net/wmts/1.0" xmlns:ows="http://www.opengis.net/ows/1.1" version="1.0.0">
      <ows:ServiceIdentification><ows:Title>Tuiles</ows:Title></ows:ServiceIdentification>
      <ows:OperationsMetadata><ows:Operation name="GetTile"><ows:DCP><ows:HTTP><ows:Get xlink:href="https://t.example/wmts?" xmlns:xlink="x"/></ows:HTTP></ows:DCP></ows:Operation></ows:OperationsMetadata>
      <Contents>
       <Layer><ows:Title>Plan</ows:Title><ows:Identifier>PLAN</ows:Identifier>
        <ows:WGS84BoundingBox><ows:LowerCorner>-5 41</ows:LowerCorner><ows:UpperCorner>10 52</ows:UpperCorner></ows:WGS84BoundingBox>
        <Style isDefault="true"><ows:Identifier>normal</ows:Identifier></Style><Format>image/png</Format>
        <TileMatrixSetLink><TileMatrixSet>PM</TileMatrixSet></TileMatrixSetLink><TileMatrixSetLink><TileMatrixSet>LAMB93</TileMatrixSet></TileMatrixSetLink></Layer>
       <TileMatrixSet><ows:Identifier>PM</ows:Identifier><ows:SupportedCRS>EPSG:3857</ows:SupportedCRS>
        <TileMatrix><ows:Identifier>0</ows:Identifier><ScaleDenominator>559082264.0287178</ScaleDenominator></TileMatrix>
        <TileMatrix><ows:Identifier>12</ows:Identifier><ScaleDenominator>136494.69336638</ScaleDenominator></TileMatrix></TileMatrixSet>
       <TileMatrixSet><ows:Identifier>LAMB93</ows:Identifier><ows:SupportedCRS>EPSG:2154</ows:SupportedCRS>
        <TileMatrix><ows:Identifier>0</ows:Identifier><ScaleDenominator>1000</ScaleDenominator></TileMatrix></TileMatrixSet>
      </Contents></Capabilities>`;
    expect(capsKind(x)).toBe("wmts");
    const c = parseWmtsCaps(x);
    expect(c.title).toBe("Tuiles");
    expect(c.getTile).toBe("https://t.example/wmts?");
    const l = c.layers[0]!;
    expect(l.sets.map((s) => s.id)).toEqual(["PM"]);
    expect(l.sets[0]!.matrices).toEqual([
      { id: "0", z: 0 },
      { id: "12", z: 12 },
    ]);
    expect(l.dims).toEqual({});
  });
  test("WMTS: a dimension's default fills its template (swisstopo's {Time}, 6 Dec); in KVP, a parameter", () => {
    const x = `<Capabilities xmlns="http://www.opengis.net/wmts/1.0" xmlns:ows="http://www.opengis.net/ows/1.1" version="1.0.0"><Contents>
       <Layer><ows:Title>Carte</ows:Title><ows:Identifier>ch.carte</ows:Identifier><Format>image/jpeg</Format>
        <Dimension><ows:Identifier>Time</ows:Identifier><Default>current</Default><Value>current</Value><Value>2019</Value></Dimension>
        <TileMatrixSetLink><TileMatrixSet>3857_19</TileMatrixSet></TileMatrixSetLink>
        <ResourceURL format="image/jpeg" resourceType="tile" template="https://w.example/1.0.0/ch.carte/default/{Time}/3857/{TileMatrix}/{TileCol}/{TileRow}.jpeg"/></Layer>
       <TileMatrixSet><ows:Identifier>3857_19</ows:Identifier><ows:SupportedCRS>urn:ogc:def:crs:EPSG:3857</ows:SupportedCRS>
        <TileMatrix><ows:Identifier>12</ows:Identifier><ScaleDenominator>136494.69336638</ScaleDenominator></TileMatrix></TileMatrixSet>
      </Contents></Capabilities>`;
    const l = parseWmtsCaps(x).layers[0]!;
    expect(l.dims).toEqual({ Time: "current" });
    const spec = {
      wmts: {
        template: l.template!,
        matrixSet: "3857_19",
        matrices: l.sets[0]!.matrices,
        format: "image/jpeg",
        style: "default",
        dims: l.dims,
      },
      maxZ: 19,
    };
    expect(tileRequest(spec, l.id, 12, 2133, 1458).url).toBe("https://w.example/1.0.0/ch.carte/default/current/3857/12/2133/1458.jpeg");
    // (KVP: the dimension a parameter; a project kept before, without dims: unchanged)
    const kvp = new URL(tileRequest({ ...spec, wmts: { ...spec.wmts, template: "https://w.example/wmts?" } }, l.id, 12, 1, 2).url);
    expect(kvp.searchParams.get("Time")).toBe("current");
    const old = tileRequest({ ...spec, wmts: { ...spec.wmts, dims: undefined, template: "https://w.example/wmts?" } }, l.id, 12, 1, 2).url;
    expect(new URL(old).searchParams.has("Time")).toBe(false);
  });
});

const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><name>Rando</name>
 <Style id="red"><LineStyle><color>ff0000ff</color><width>3</width></LineStyle><PolyStyle><color>7f00ff00</color><fill>1</fill><outline>0</outline></PolyStyle></Style>
 <StyleMap id="m"><Pair><key>normal</key><styleUrl>#red</styleUrl></Pair><Pair><key>highlight</key><styleUrl>#red</styleUrl></Pair></StyleMap>
 <Folder><name>Tracé</name>
  <Placemark id="p1"><name>Refuge</name><description><![CDATA[<b>Gîte</b> &amp; eau]]></description>
   <ExtendedData><Data name="alt"><value>2100</value></Data></ExtendedData>
   <Point><coordinates>6.87,45.92,2100</coordinates></Point></Placemark>
  <Placemark><name>Sentier</name><styleUrl>#m</styleUrl><LineString><tessellate>1</tessellate><coordinates>6.86,45.91 6.87,45.92
   6.88,45.93</coordinates></LineString></Placemark>
  <Placemark><name>Zone</name><styleUrl>#red</styleUrl><Polygon><altitudeMode>relativeToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>6.8,45.8 6.9,45.8 6.9,45.9 6.8,45.8</coordinates></LinearRing></outerBoundaryIs>
   <innerBoundaryIs><LinearRing><coordinates>6.82,45.82 6.84,45.82 6.84,45.84 6.82,45.82</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark>
 </Folder>
 <Placemark><name>Maison</name><Model><Link><href>m.dae</href></Link></Model></Placemark>
 <GroundOverlay><name>Carte</name></GroundOverlay>
</Document></kml>`;

describe("KML", () => {
  test("colours and coordinates", () => {
    expect(kmlColour("ff0000ff")).toBe("rgba(255, 0, 0, 1)");
    expect(kmlColour("7f00ff00")).toBe("rgba(0, 255, 0, 0.498)");
    expect(kmlCoords(" 1,2,3\n4,5 bad 6,7,")).toEqual([
      [1, 2, 3],
      [4, 5],
      [6, 7],
    ]);
  });
  test("folders, placemarks, styles, data, notes", () => {
    const r = parseKml(KML, "s1");
    expect(r.title).toBe("Rando");
    expect(r.layers.map((l) => l.title)).toEqual(["Rando", "Tracé"]);
    const [p, l, z, m] = r.features;
    expect(p!.srcId).toBe("p1");
    expect(p!.description).toBe("Gîte & eau");
    expect(p!.props.alt).toBe("2100");
    expect(p!.geom).toEqual({ type: "Point", c: [6.87, 45.92, 2100] });
    expect(l!.style.line).toBe("rgba(255, 0, 0, 1)");
    expect(l!.style.lineWidth).toBe(3);
    expect(l!.tessellate).toBe(true);
    expect(z!.alt).toBe("relativeToGround");
    expect(z!.geom!.type === "Polygon" && z!.geom!.c.length).toBe(2);
    expect(z!.style.filled).toBe(true);
    expect(z!.style.outlined).toBe(false);
    expect(m!.geom).toBeNull();
    // (a Model without its Location: noted, not drawn — G4-3D)
    expect(r.notes.join(" ")).toContain("3D models without a place");
    expect(r.notes.join(" ")).toContain("ground overlays");
    expect(r.layers[1]!.box).toEqual({ w: 6.8, s: 45.8, e: 6.9, n: 45.93 });
    expect(r.layers[0]!.features).toBe(4); // (its folder's three counted in it)
    expect(r.layers[1]!.features).toBe(3);
  });
});

describe("tile requests", () => {
  const wms = (version: "1.1.1" | "1.3.0", crs: "EPSG:3857" | "EPSG:4326" | "CRS:84") => ({
    wms: {
      version,
      getMap: "https://w.example/wms?map=a&",
      getFeatureInfo: "https://w.example/wms?",
      crs,
      format: "image/png",
      style: "",
      infoFormats: ["text/plain"],
      dims: { TIME: "2024" },
    },
    maxZ: 18,
  });
  test("WMS GetMap in 3857, and in 4326 (lat first in 1.3.0, warped)", () => {
    const a = tileRequest(wms("1.3.0", "EPSG:3857"), "sentiers", 1, 1, 0);
    const u = new URL(a.url);
    expect(a.warp).toBe("merc");
    expect(u.searchParams.get("map")).toBe("a");
    expect(u.searchParams.get("CRS")).toBe("EPSG:3857");
    expect(u.searchParams.get("TIME")).toBe("2024");
    expect(u.searchParams.get("BBOX")).toBe("0,0,20037508.342789244,20037508.342789244");
    const b = tileRequest(wms("1.3.0", "EPSG:4326"), "s", 1, 1, 0);
    expect(b.warp).toBe("geo");
    expect(new URL(b.url).searchParams.get("BBOX")!.split(",").map(Number)[0]).toBe(0);
    expect(new URL(b.url).searchParams.get("BBOX")!.split(",").map(Number)[1]).toBe(0);
    expect(new URL(b.url).searchParams.get("BBOX")!.split(",").map(Number)[2]).toBeCloseTo(85.0511, 3);
    const c = tileRequest(wms("1.1.1", "EPSG:4326"), "s", 1, 1, 0);
    expect(new URL(c.url).searchParams.get("SRS")).toBe("EPSG:4326");
    expect(new URL(c.url).searchParams.get("BBOX")!.split(",").map(Number)[3]).toBeCloseTo(85.0511, 3);
  });
  test("GetFeatureInfo repeats the tile's request (I/J in 1.3.0, X/Y in 1.1.1)", () => {
    const u = new URL(featureInfoRequest(wms("1.3.0", "EPSG:3857"), "sentiers", 1, 1, 0, 10.7, 300, "text/plain")!);
    expect(u.searchParams.get("REQUEST")).toBe("GetFeatureInfo");
    expect(u.searchParams.get("I")).toBe("10");
    expect(u.searchParams.get("J")).toBe("255");
    expect(u.searchParams.get("QUERY_LAYERS")).toBe("sentiers");
    const v = new URL(featureInfoRequest(wms("1.1.1", "EPSG:3857"), "s", 1, 1, 0, 5, 6, "text/plain")!);
    expect(v.searchParams.get("X")).toBe("5");
  });
  test("WMTS KVP and RESTful, XYZ", () => {
    const k = tileRequest(
      {
        wmts: {
          template: "https://t.example/wmts?",
          matrixSet: "PM",
          matrices: [{ id: "12", z: 12 }],
          format: "image/png",
          style: "normal",
        },
        maxZ: 18,
      },
      "PLAN",
      12,
      2100,
      1460,
    );
    const q = new URL(k.url).searchParams;
    expect(q.get("TILEMATRIX")).toBe("12");
    expect(q.get("TILEROW")).toBe("1460");
    expect(q.get("TILECOL")).toBe("2100");
    const r = tileRequest(
      {
        wmts: {
          template: "https://t.example/{Layer}/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png",
          matrixSet: "PM",
          matrices: [],
          format: "image/png",
          style: "s",
        },
        maxZ: 18,
      },
      "L",
      3,
      4,
      5,
    );
    expect(r.url).toBe("https://t.example/L/s/PM/3/5/4.png");
    expect(tileRequest({ xyz: { template: "https://x.example/{z}/{x}/{y}.png" }, maxZ: 19 }, "", 3, 4, 5).url).toBe(
      "https://x.example/3/4/5.png",
    );
  });
});

describe("framing", () => {
  test("a valley is framed above its relief, from the south", () => {
    const box = { w: 6.8, s: 45.8, e: 7.0, n: 46.0 };
    const r = boxRadius(box);
    expect(r).toBeGreaterThan(12_000);
    expect(r).toBeLessThan(15_000);
    const f = frameBox(box, { fovV: 60, aspect: 16 / 9, hLow: 1000, hHigh: 4860 });
    expect(f.lat).toBeLessThan(45.9);
    expect(f.lon).toBeCloseTo(6.9, 9);
    expect(f.hM).toBeGreaterThan(4860 + 150);
    expect(f.pitch).toBe(45);
    // (the whole box within the field: its radius seen under less than half the field from the distance)
    expect(Math.atan(r / f.dist) * (180 / Math.PI)).toBeLessThan(30);
  });
  test("a continent from above; a point at the minimum distance; across ±180°", () => {
    expect(frameBox({ w: -10, s: 35, e: 30, n: 60 }, { fovV: 60, aspect: 1.5, hLow: 0, hHigh: 4800 }).pitch).toBe(90);
    const p = frameBox({ w: 6.87, s: 45.92, e: 6.87, n: 45.92 }, { fovV: 60, aspect: 1.5, hLow: 2000, hHigh: 2000, minDist: 800 });
    expect(p.dist).toBe(800);
    const a = frameBox({ w: 179.5, s: -17, e: -179.5, n: -16 }, { fovV: 60, aspect: 1.5, hLow: 0, hHigh: 0 });
    expect(Math.abs(a.lon)).toBeCloseTo(180, 6);
    const b = boxAround(45.92, 6.87, 1000);
    expect(boxRadius(b)).toBeCloseTo(Math.SQRT2 * 1000, -1);
  });
});

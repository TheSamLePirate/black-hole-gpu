// E4 of docs/PLAN-GIS-VIEWER-AAA.md §10: GPX, CSV (lat/lon or WKT), WKT and pasted text read as GeoJSON (src/gis/gpx.ts).

import { describe, expect, test } from "bun:test";
import { asGeoJsonText, csvToGeoJson, gpxToGeoJson, isGpx, parseCsv, sniffText, wktToGeometry } from "../src/gis/gpx";

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="kerr" xmlns="http://www.topografix.com/GPX/1/1">
 <metadata><name>Tour du lac</name></metadata>
 <wpt lat="45.9237" lon="6.8694"><ele>1035</ele><name>Église</name><sym>Church</sym></wpt>
 <wpt lat="95" lon="6"><name>hors du monde</name></wpt>
 <rte><name>Route</name><rtept lat="45.92" lon="6.86"/><rtept lat="45.93" lon="6.87"/></rte>
 <trk><name>Trace</name>
  <trkseg><trkpt lat="45.90" lon="6.85"><ele>1100</ele></trkpt><trkpt lat="45.91" lon="6.86"/><trkpt lat="45.92" lon="6.87"/></trkseg>
  <trkseg><trkpt lat="45.95" lon="6.90"/><trkpt lat="45.96" lon="6.91"/></trkseg>
 </trk>
</gpx>`;

describe("GPX", () => {
  test("waypoints, routes and tracks (several segments: a MultiLineString); heights kept as attributes", () => {
    expect(isGpx(GPX)).toBe(true);
    expect(isGpx("<kml/>")).toBe(false);
    const fc = gpxToGeoJson(GPX);
    expect(fc.name).toBe("Tour du lac");
    const kinds = fc.features.map((f) => [f.properties.kind, f.geometry?.type]);
    expect(kinds).toEqual([
      ["waypoint", "Point"],
      ["route", "LineString"],
      ["track", "MultiLineString"],
    ]);
    expect(fc.features[0]!.geometry).toEqual({ type: "Point", coordinates: [6.8694, 45.9237] });
    expect(fc.features[0]!.properties).toMatchObject({ name: "Église", ele: 1035, sym: "Church" });
    expect(fc.features[2]!.properties.points).toBe(5);
    expect(() => gpxToGeoJson("<gpx></gpx>")).toThrow();
  });
});

describe("WKT", () => {
  test("each kind, Z dropped, SRID prefix, bad input refused", () => {
    expect(wktToGeometry("POINT (6.87 45.92)")).toEqual({ type: "Point", coordinates: [6.87, 45.92] });
    expect(wktToGeometry("POINT Z (6.87 45.92 1035)")).toEqual({ type: "Point", coordinates: [6.87, 45.92] });
    expect(wktToGeometry("SRID=4326;LINESTRING(6 45, 7 46)")).toEqual({
      type: "LineString",
      coordinates: [
        [6, 45],
        [7, 46],
      ],
    });
    const poly = wktToGeometry("POLYGON ((6 45, 7 45, 7 46, 6 45), (6.2 45.2, 6.4 45.2, 6.4 45.4, 6.2 45.2))");
    expect(poly?.type).toBe("Polygon");
    expect((poly as { coordinates: number[][][] }).coordinates.length).toBe(2);
    expect(wktToGeometry("MULTIPOINT ((6 45), (7 46))")?.type).toBe("MultiPoint");
    expect(wktToGeometry("MULTIPOINT (6 45, 7 46)")?.type).toBe("MultiPoint");
    expect(wktToGeometry("MULTIPOLYGON (((6 45, 7 45, 7 46, 6 45)), ((8 45, 9 45, 9 46, 8 45)))")?.type).toBe("MultiPolygon");
    expect(wktToGeometry("MULTILINESTRING ((6 45, 7 46), (8 45, 9 46))")?.type).toBe("MultiLineString");
    expect(wktToGeometry("POINT (200 45)")).toBeNull();
    expect(wktToGeometry("POLYGON ((6 45, 7 45))")).toBeNull();
    expect(wktToGeometry("CIRCLE (1 2)")).toBeNull();
    expect(wktToGeometry("POINT (6 45")).toBeNull();
  });
});

describe("CSV", () => {
  test("separators, quotes, line breaks inside; lat/lon by their names, a comma decimal", () => {
    const { sep, rows } = parseCsv('nom;lat;lon\n"Refuge ""du"" lac";45,92;6,87\n"deux\nlignes";45.93;6.88\n');
    expect(sep).toBe(";");
    expect(rows[1]![0]).toBe('Refuge "du" lac');
    expect(rows[2]![0]).toBe("deux\nlignes");
    const fc = csvToGeoJson('nom;lat;lon\n"Refuge ""du"" lac";45,92;6,87\n"deux\nlignes";45.93;6.88\nvide;;\n');
    expect(fc.features.length).toBe(2);
    expect(fc.skipped).toBe(1);
    expect(fc.features[0]!.geometry).toEqual({ type: "Point", coordinates: [6.87, 45.92] });
    expect(fc.features[0]!.properties).toEqual({ nom: 'Refuge "du" lac' });
    // (tab-separated, other names)
    const t = csvToGeoJson("name\tLatitude\tLongitude\tpop\nA\t45.9\t6.8\t120\n");
    expect(t.features[0]!.properties).toEqual({ name: "A", pop: "120" });
  });
  test("a WKT column; a CSV without places refused", () => {
    const fc = csvToGeoJson('id,wkt\n1,"POLYGON ((6 45, 7 45, 7 46, 6 45))"\n2,"LINESTRING (6 45, 7 46)"\n3,nope\n');
    expect(fc.features.map((f) => f.geometry?.type)).toEqual(["Polygon", "LineString"]);
    expect(fc.skipped).toBe(1);
    expect(fc.features[0]!.properties).toEqual({ id: "1" });
    expect(() => csvToGeoJson("a,b\n1,2\n")).toThrow();
  });
});

describe("pasted text", () => {
  test("sniffed, then read as GeoJSON", () => {
    expect(sniffText('  {"type":"FeatureCollection","features":[]}')).toBe("geojson");
    expect(sniffText(GPX)).toBe("gpx");
    expect(sniffText('<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"></kml>')).toBe("kml");
    expect(sniffText("POINT (6.87 45.92)\nLINESTRING (6 45, 7 46)")).toBe("wkt");
    expect(sniffText("lat,lon\n45,6\n")).toBe("csv");
    expect(sniffText("hello world")).toBeNull();
    const w = JSON.parse(asGeoJsonText("POINT (6.87 45.92)\nLINESTRING (6 45, 7 46)\nnope", "wkt").text);
    expect(w.features.length).toBe(2);
    const g = asGeoJsonText(GPX, "gpx");
    expect(g.name).toBe("Tour du lac");
    expect(JSON.parse(g.text).features.length).toBe(3);
  });
});

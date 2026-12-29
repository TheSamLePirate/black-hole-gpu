import { describe, expect, test } from "bun:test";
import { atlasGis } from "../src/gis/atlas-layers";
import { bodyFigure, authalicRadius, sketchSourceOf, type GisBody } from "../src/gis/body";
import { parseWmtsCaps } from "../src/gis/capabilities";
import { drapeGeo, drapeLevels, pixelGeo, pixelGeoExact, polarToLatLon, polarXY } from "../src/gis/drape-math";
import { boxAround, boxRadius, frameBox } from "../src/gis/frame";
import { ellipsoidArea, geodesicDistance, pathLength } from "../src/gis/measure";
import { GIS_SAMPLES } from "../src/gis/samples";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { eqTilesForMerc, tileRequest } from "../src/gis/tiles";
import { addFromCatalogue, GIS_CATALOGUE } from "../src/gis/catalogue";
import { parsePlanetaryCoords, searchPlanetaryPlaces } from "../src/gis/planetary-places";
import { geodeticToCart } from "../src/system/ellipsoid";

const D = Math.PI / 180;

describe("LM0 · planetary figures and per-body GIS projects", () => {
  test("bodyFigure matches solarBody single authority for Earth, Moon and Mars", () => {
    const e = bodyFigure("earth");
    const m = bodyFigure("moon");
    const r = bodyFigure("mars");
    expect(e.a).toBe(6378137);
    expect(e.f).toBeGreaterThan(0.003);
    expect(m.a).toBe(1737400);
    expect(m.f).toBe(0);
    expect(r.a).toBe(3389500);
    expect(r.f).toBe(0);
    expect(authalicRadius(m)).toBe(1737400);
    expect(authalicRadius(r)).toBe(3389500);
  });

  test("geodesicDistance and ellipsoidArea are analytically exact on Moon and Mars spheres", () => {
    // 1 degree of latitude on a sphere = a * π / 180
    expect(geodesicDistance(0, 0, 1, 0, "moon")).toBeCloseTo(1737400 * D, 3);
    expect(geodesicDistance(0, 0, 1, 0, "mars")).toBeCloseTo(3389500 * D, 3);
    // 90° quarter meridian on Moon and Mars
    expect(geodesicDistance(0, 0, 90, 0, "moon")).toBeCloseTo((Math.PI / 2) * 1737400, 2);
    expect(geodesicDistance(0, 0, 90, 0, "mars")).toBeCloseTo((Math.PI / 2) * 3389500, 2);
    expect(
      pathLength(
        [
          [0, 0],
          [0, 1],
          [0, 2],
        ],
        "moon",
      ),
    ).toBeCloseTo(2 * 1737400 * D, 3);
    // Octant of a sphere: area = (1/8) * 4πR² = (π/2) R²
    const octant = [
      [0, 0],
      [90, 0],
      [90, 90],
      [0, 90],
    ];
    expect(ellipsoidArea(octant, "moon")).toBeCloseTo((Math.PI / 2) * 1737400 ** 2, -4);
    expect(ellipsoidArea(octant, "mars")).toBeCloseTo((Math.PI / 2) * 3389500 ** 2, -4);
  });

  test("drapeGeo + pixelGeo in f32 floats hold centimetre accuracy on Moon and Mars", () => {
    for (const body of ["moon", "mars"] as GisBody[]) {
      const fig = bodyFigure(body);
      const lat = body === "moon" ? -43.31 : 18.44;
      const lon = body === "moon" ? -11.36 : 77.45;
      const p0 = geodeticToCart(fig.a, fig.f, lat * D, lon * D, 2500);
      const G = drapeGeo(p0, body);
      expect(G.a).toBe(fig.a);
      const d: [number, number, number] = [4200, -3100, -1800];
      const f32 = pixelGeo(d, G, Math.fround);
      const exact = pixelGeoExact(p0, d, body);
      expect(Math.abs(f32.dLon - exact.dLon) * fig.a).toBeLessThan(0.05);
      expect(Math.abs(f32.dLat - exact.dLat) * fig.a).toBeLessThan(0.05);
      expect(Math.abs(f32.dPsi - exact.dPsi) * fig.a).toBeLessThan(0.05);
      // drapeLevels chooses a coarser zoom on a smaller body for the same ground footprint [m]
      const earthLv = drapeLevels(0, 0, 10, 21, "earth");
      const bodyLv = drapeLevels(0, 0, 10, 21, body);
      expect(bodyLv[0]!.z).toBeLessThan(earthLv[0]!.z);
    }
  });

  test("frameBox and boxAround scale with body radius", () => {
    const bMoon = boxAround(0, 0, 10_000, "moon");
    const bEarth = boxAround(0, 0, 10_000, "earth");
    expect(bMoon.n - bMoon.s).toBeGreaterThan((bEarth.n - bEarth.s) * 3.5);
    expect(boxRadius(bMoon, "moon")).toBeCloseTo(Math.SQRT2 * 10_000, -1);
    const f = frameBox(bMoon, { fovV: 60, aspect: 1.6, hLow: 0, hHigh: 1000, body: "moon" });
    expect(f.hM).toBeGreaterThan(1000);
    expect(f.lat).toBeLessThan(0);
  });

  test("GisService isolates Earth, Moon and Mars sources, sketches, measures and views across reload", async () => {
    const store = memoryStore();
    const gotos: { body?: GisBody; lat: number }[] = [];
    const host = {
      why: () => null,
      goto: (f: { lat: number }, body?: GisBody) => {
        gotos.push({ body, lat: f.lat });
        return null;
      },
      view: () => ({ fovV: 60, aspect: 1.6 }),
      ground: () => 0,
      pose: () => ({ lat: 0.67, lon: 23.47, hM: 2000, aimLat: 0.67, aimLon: 23.47, aimH: 0, dist: 2000, pitch: 45 }),
    };
    const g = new GisService(store, host);
    const pt = (name: string, lon: number, lat: number) =>
      JSON.stringify({
        type: "FeatureCollection",
        features: [{ type: "Feature", properties: { name }, geometry: { type: "Point", coordinates: [lon, lat] } }],
      });

    const sEarth = await g.addFile("paris.geojson", pt("Paris", 2.35, 48.85));
    const sMoon = await g.addFile("apollo11.geojson", pt("Tranquility", 23.47, 0.67), { body: "moon" });
    const sMars = await g.addFile("jezero.geojson", pt("Jezero", 77.45, 18.44), { body: "mars" });

    expect(g.bodyOf(sEarth)).toBe("earth");
    expect(g.bodyOf(sMoon)).toBe("moon");
    expect(g.bodyOf(sMars)).toBe("mars");

    // Active body = earth: only Paris shown
    expect([...g.shownFeatures()].map((f) => f.name)).toEqual(["Paris"]);
    expect(g.bodySources("earth").map((s) => s.id)).toEqual([sEarth]);

    // Switch to moon: only Tranquility shown, sketch isolated to moon, measure uses Moon radius
    g.setBody("moon");
    expect([...g.shownFeatures()].map((f) => f.name)).toEqual(["Tranquility"]);
    g.setDraw("point");
    g.drawAdd(0.674, 23.473);
    expect(g.sources.has(sketchSourceOf("moon"))).toBe(true);
    expect(g.sources.has(sketchSourceOf("earth"))).toBe(false);
    g.setMeasure("distance");
    g.measureAdd(0, 0);
    g.measureAdd(1, 0);
    expect(g.measureResult().length).toBeCloseTo(1737400 * D, 2);
    expect(g.saveView("Apollo 11")).toBeNull();

    // Switch to mars: only Jezero shown, Mars sketch empty
    g.setBody("mars");
    expect([...g.shownFeatures()].map((f) => f.name)).toEqual(["Jezero"]);
    expect(g.sketch.length).toBe(0);

    // gotoView("Apollo 11") while on Mars passes body="moon" to host
    expect(g.gotoView("Apollo 11")).toBeNull();
    expect(gotos.at(-1)?.body).toBe("moon");

    // Reload preserves body tags and per-body sketches
    await g.flush();
    const g2 = new GisService(store, host);
    await g2.load();
    expect(g2.bodyOf(sEarth)).toBe("earth");
    expect(g2.bodyOf(sMoon)).toBe("moon");
    expect(g2.bodyOf(sMars)).toBe("mars");
    g2.setBody("moon");
    expect(g2.sketch.length).toBe(1);
    expect(g2.views.find((v) => v.name === "Apollo 11")?.body).toBe("moon");
  });
});

const MOON_TREK_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Capabilities xmlns="http://www.opengis.net/wmts/1.0" xmlns:ows="http://www.opengis.net/ows/1.1" version="1.0.0">
  <ows:ServiceIdentification><ows:Title>Unified_Geologic_Map_of_the_Moon_RASTER</ows:Title></ows:ServiceIdentification>
  <Contents>
    <Layer>
      <ows:Title>Unified_Geologic_Map_of_the_Moon_RASTER</ows:Title>
      <ows:Identifier>Unified_Geologic_Map_of_the_Moon_RASTER</ows:Identifier>
      <ows:WGS84BoundingBox><ows:LowerCorner>-180.0 -90.0</ows:LowerCorner><ows:UpperCorner>180.0 90.0</ows:UpperCorner></ows:WGS84BoundingBox>
      <Style isDefault="true"><ows:Identifier>default</ows:Identifier></Style>
      <Format>image/png</Format>
      <TileMatrixSetLink><TileMatrixSet>default028mm</TileMatrixSet></TileMatrixSetLink>
      <ResourceURL format="image/png" resourceType="tile" template="https://trek.nasa.gov/tiles/Moon/EQ/Unified_Geologic_Map_of_the_Moon_RASTER/1.0.0//{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png"/>
    </Layer>
    <TileMatrixSet>
      <ows:Identifier>default028mm</ows:Identifier>
      <ows:SupportedCRS>urn:ogc:def:crs:EPSG::104903</ows:SupportedCRS>
      <TileMatrix><ows:Identifier>0</ows:Identifier><ScaleDenominator>2.79227636E+08</ScaleDenominator><TopLeftCorner>-180.0 90.0</TopLeftCorner><TileWidth>256</TileWidth><TileHeight>256</TileHeight><MatrixWidth>2.0</MatrixWidth><MatrixHeight>1.0</MatrixHeight></TileMatrix>
      <TileMatrix><ows:Identifier>1</ows:Identifier><ScaleDenominator>1.39613818E+08</ScaleDenominator><TopLeftCorner>-180.0 90.0</TopLeftCorner><TileWidth>256</TileWidth><TileHeight>256</TileHeight><MatrixWidth>4.0</MatrixWidth><MatrixHeight>2.0</MatrixHeight></TileMatrix>
      <TileMatrix><ows:Identifier>2</ows:Identifier><ScaleDenominator>6.98069090E+07</ScaleDenominator><TopLeftCorner>-180.0 90.0</TopLeftCorner><TileWidth>256</TileWidth><TileHeight>256</TileHeight><MatrixWidth>8.0</MatrixWidth><MatrixHeight>4.0</MatrixHeight></TileMatrix>
    </TileMatrixSet>
  </Contents>
</Capabilities>`;

describe("LM1 · equirectangular WMTS (NASA Trek) and multi-body 2D Atlas", () => {
  test("parseWmtsCaps reads NASA Moon Trek default028mm (EPSG:104903) and normalises double slashes", () => {
    const c = parseWmtsCaps(MOON_TREK_XML);
    expect(c.layers.length).toBe(1);
    const l = c.layers[0]!;
    expect(l.sets.length).toBe(1);
    expect(l.sets[0]!.grid).toBe("eq");
    expect(l.sets[0]!.matrices).toEqual([
      { id: "0", z: 0 },
      { id: "1", z: 1 },
      { id: "2", z: 2 },
    ]);
    expect(l.template).toBe(
      "https://trek.nasa.gov/tiles/Moon/EQ/Unified_Geologic_Map_of_the_Moon_RASTER/1.0.0/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png",
    );
    const req = tileRequest(
      {
        wmts: {
          template: l.template!,
          matrixSet: "default028mm",
          matrices: l.sets[0]!.matrices,
          format: "image/png",
          style: "default",
          grid: "eq",
        },
        maxZ: 3,
      },
      l.id,
      1,
      2,
      0,
    );
    expect(req.warp).toBe("geo");
    expect(req.url).toBe(
      "https://trek.nasa.gov/tiles/Moon/EQ/Unified_Geologic_Map_of_the_Moon_RASTER/1.0.0/default/default028mm/1/0/2.png",
    );
  });

  test("eqTilesForMerc maps Web Mercator tiles cleanly onto 2:1 equirectangular tiles", () => {
    // At Mercator z=0 (whole globe), ez=0 gives both west [-180..0] and east [0..180] EQ tiles
    const t0 = eqTilesForMerc(0, 0, 0, 5);
    expect(t0.map((t) => [t.ez, t.col, t.row])).toEqual([
      [0, 0, 0],
      [0, 1, 0],
    ]);
    // At Mercator z=2, x=2 (0..90°E), y=1 (0..66.5°N): ez=1 has 90°×90° tiles → col=2, row=0 (0..90°N)
    const t2 = eqTilesForMerc(2, 2, 1, 5);
    expect(t2.map((t) => [t.ez, t.col, t.row])).toEqual([[1, 2, 0]]);
    // Capped at maxEqZ=1 when asking Mercator z=6
    const t6 = eqTilesForMerc(6, 32, 31, 1);
    expect(t6.every((t) => t.ez === 1)).toBe(true);
  });

  test("atlasGis filters layers and picks by body (earth / moon / mars)", async () => {
    const g = new GisService(memoryStore(), null);
    const pt = (name: string, lon: number, lat: number) =>
      JSON.stringify({
        type: "FeatureCollection",
        features: [{ type: "Feature", properties: { name }, geometry: { type: "Point", coordinates: [lon, lat] } }],
      });
    await g.addFile("earth.geojson", pt("Chamonix", 6.87, 45.92), { body: "earth" });
    await g.addFile("moon.geojson", pt("Tycho", -11.36, -43.31), { body: "moon" });
    await g.addFile("mars.geojson", pt("Jezero", 77.45, 18.44), { body: "mars" });
    const ag = atlasGis(g);
    expect(ag.pick(-43.31, -11.36, 5000, "earth")).toBeNull();
    expect(ag.pick(-43.31, -11.36, 5000, "moon")?.name).toBe("Tycho");
    expect(ag.pick(-43.31, -11.36, 5000, "moon")?.body).toBe("moon");
    expect(ag.pick(18.44, 77.45, 5000, "mars")?.name).toBe("Jezero");
    expect(ag.pick(18.44, 77.45, 5000, "mars")?.body).toBe("mars");
  });
});

test("the Atlas shows a player's own layers at once, the game's 3D examples only when their box is ticked; a crane has a name, not a number", async () => {
  const g = new GisService(memoryStore(), null);
  const at = (name: string, lon: number, lat: number) =>
    `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>${name}</name><Point><coordinates>${lon},${lat}</coordinates></Point></Placemark></Document></kml>`;
  const cranes = GIS_SAMPLES.find((x) => x.id === "osm-tower-cranes")!;
  // (a KML in the example's own file name: what decides is where it comes from)
  await g.addFile(cranes.file.replace(".kmz", ".kml"), at("Mine", 6.87, 45.92));
  await g.addFile("cranes.kml", at("Tower crane · node/322037858", 7.5, 50.3));
  const src = [...g.sources.values()].find((x) => x.url === "file:cranes.kml")!;
  src.url = `file:${cranes.file}`;
  const ag = atlasGis(g);
  expect(ag.objects!.any()).toBe(true);
  expect(ag.pick(45.92, 6.87, 5000)?.name).toBe("Mine");
  expect(ag.pick(50.3, 7.5, 5000)).toBeNull();
  ag.objects!.on = true;
  expect(ag.pick(50.3, 7.5, 5000)?.name).toBe("Tower crane");
});

describe("LM3 & LM4 · offline planetary nomenclature and verified Moon/Mars catalogues", () => {
  test("searchPlanetaryPlaces finds Moon and Mars features offline, accent-insensitively", () => {
    expect(searchPlanetaryPlaces("moon", "tycho")[0]?.name).toBe("Tycho");
    expect(searchPlanetaryPlaces("moon", "shackleton")[0]?.lat).toBeCloseTo(-89.67, 1);
    expect(searchPlanetaryPlaces("moon", "von karman")[0]?.name).toContain("Kármán");
    expect(searchPlanetaryPlaces("mars", "jezero")[0]?.name).toContain("Jezero");
    expect(searchPlanetaryPlaces("mars", "olympus")[0]?.name).toBe("Olympus Mons");
    expect(searchPlanetaryPlaces("mars", "valles marineris")[0]?.name).toBe("Valles Marineris");
  });

  test("parsePlanetaryCoords normalises east-positive 0..360° longitudes", () => {
    expect(parsePlanetaryCoords("18.44, 77.45")).toEqual({ lat: 18.44, lon: 77.45 });
    expect(parsePlanetaryCoords("20S, 300E")).toEqual({ lat: -20, lon: -60 });
    expect(parsePlanetaryCoords("0.674N 23.473E")).toEqual({ lat: 0.674, lon: 23.473 });
    expect(parsePlanetaryCoords("not coords")).toBeNull();
  });

  test("GIS_CATALOGUE has verified Moon (11) and Mars (13) entries alongside Earth (36), and offline missions load cleanly", async () => {
    const earth = GIS_CATALOGUE.filter((e) => (e.body ?? "earth") === "earth");
    const moon = GIS_CATALOGUE.filter((e) => e.body === "moon");
    const mars = GIS_CATALOGUE.filter((e) => e.body === "mars");
    expect(earth.length).toBe(36);
    expect(moon.length).toBe(11);
    expect(mars.length).toBe(13);
    expect(new Set(GIS_CATALOGUE.map((e) => e.id)).size).toBe(GIS_CATALOGUE.length);

    const g = new GisService(memoryStore(), {
      why: () => null,
      goto: () => null,
      view: () => ({ fovV: 60, aspect: 1.6 }),
      ground: () => 0,
    });
    const mRes = await addFromCatalogue(g, "moon-missions");
    expect(mRes.why).toBeNull();
    expect(mRes.sourceId).not.toBeNull();
    expect(g.body).toBe("moon");
    expect([...g.shownFeatures()].length).toBe(20);

    const rRes = await addFromCatalogue(g, "mars-missions");
    expect(rRes.why).toBeNull();
    expect(rRes.sourceId).not.toBeNull();
    expect(g.body).toBe("mars");
    expect([...g.shownFeatures()].length).toBe(10);
  });
});

describe("LM6 · polar azimuthal equidistant draping (Shackleton South Pole & Mars polar caps)", () => {
  test("polarXY / polarToLatLon round-trip cleanly around the South Pole (-89.67°)", () => {
    const lat = -89.67 * D;
    const lon = 129.78 * D;
    const [px, py] = polarXY(lat, lon, -1);
    const [lat2, lon2] = polarToLatLon(px, py, -1);
    expect(lat2).toBeCloseTo(lat, 9);
    expect(lon2).toBeCloseTo(lon, 9);
    // drapeLevels switches to polar=-1 at Shackleton Crater and keeps the camera centred inside [0.25, 0.75]
    const lv = drapeLevels(lat, lon, 20, 14, "moon");
    expect(lv[0]!.polar).toBe(-1);
    const u = lv[0]!.u + px * lv[0]!.s;
    const v = lv[0]!.v + py * lv[0]!.s;
    expect(u).toBeGreaterThan(0.2);
    expect(u).toBeLessThan(0.8);
    expect(v).toBeGreaterThan(0.2);
    expect(v).toBeLessThan(0.8);
  });
});

// The GIS viewer's formats (docs/PLAN-GIS-VIEWER-AAA.md G4): KMZ archives read as hostile (bombs, paths leaving the archive,
// lying headers, damaged entries), their icons and ground overlays kept offline, ground overlays placed (rotated boxes, quads),
// Regions and network links (a superoverlay read as the view wants it, never kept in the project), GeoJSON (RFC 7946:
// geometries, holes, simplestyle, heights over the ellipsoid, another CRS refused).

import { describe, expect, test } from "bun:test";
import { regionPx } from "../src/gis/draw2d";
import { isGeoJson, parseGeoJson } from "../src/gis/geojson";
import { overlayAt, parseKml, regionActive } from "../src/gis/kml";
import type { GroundOverlay } from "../src/gis/model";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { crc32, isZip, kmzMain, safePath, unzip, ZipError, zipEntries, zipResolve, zipWrite } from "../src/gis/zip";

const enc = new TextEncoder();
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);

describe("ZIP archives, read as hostile", () => {
  test("stored and deflated entries read back, CRC checked", async () => {
    const big = enc.encode("Chamonix ".repeat(5000));
    const z = await zipWrite([
      { name: "doc.kml", data: enc.encode("<kml/>") },
      { name: "files/a.txt", data: big, deflate: true },
    ]);
    expect(isZip(z)).toBe(true);
    const m = await unzip(z);
    expect(new TextDecoder().decode(m.get("doc.kml"))).toBe("<kml/>");
    expect(m.get("files/a.txt")!.length).toBe(big.length);
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
  });
  test("paths leaving the archive refused; inside ones normalised", async () => {
    expect(safePath("a/./b\\c.png")).toBe("a/b/c.png");
    expect(safePath("a/../b.png")).toBe("b.png");
    for (const p of ["../evil.kml", "/etc/passwd", "C:/x", "a/../../x"]) expect(safePath(p)).toBeNull();
    const z = await zipWrite([{ name: "../evil.kml", data: enc.encode("<kml/>") }]);
    expect(() => zipEntries(z)).toThrow(/leaving the archive/);
  });
  test("a bomb's ratio, too many entries, too much once inflated: refused before inflating", async () => {
    const zeros = new Uint8Array(4 * 2 ** 20);
    const z = await zipWrite([{ name: "doc.kml", data: zeros, deflate: true }]);
    expect(() => zipEntries(z, { entries: 10, total: 2 ** 30, ratio: 100 })).toThrow(/bomb/);
    expect(() => zipEntries(z, { entries: 10, total: 2 ** 20, ratio: 1e6 })).toThrow(/MiB once inflated/);
    const many = await zipWrite(Array.from({ length: 12 }, (_, i) => ({ name: `f${i}.txt`, data: enc.encode("x") })));
    expect(() => zipEntries(many, { entries: 10, total: 2 ** 30, ratio: 1000 })).toThrow(/entries/);
  });
  test("a lying header (more inflated than announced) stops the inflating; a damaged entry fails its CRC", async () => {
    const data = enc.encode("x".repeat(10_000));
    const z = await zipWrite([{ name: "doc.kml", data, deflate: true }]);
    // (the central directory's size: announced 100 bytes)
    const cd = z.length - 22 - (46 + 7);
    new DataView(z.buffer).setUint32(cd + 24, 100, true);
    await expect(unzip(z)).rejects.toThrow(/larger than announced/);
    const s = await zipWrite([{ name: "doc.kml", data: enc.encode("<kml>abc</kml>") }]);
    s[30 + 7 + 6] = 0x5a;
    await expect(unzip(s)).rejects.toThrow(/CRC/);
  });
  test("encrypted entries refused; the main document found; relative hrefs inside", async () => {
    const z = await zipWrite([{ name: "doc.kml", data: enc.encode("<kml/>") }]);
    const cd = z.length - 22 - (46 + 7);
    new DataView(z.buffer).setUint16(cd + 8, 1, true);
    expect(() => zipEntries(z)).toThrow(ZipError);
    expect(kmzMain(["files/b.kml", "a.kml", "x.png"])).toBe("a.kml");
    expect(kmzMain(["x/y.kml", "DOC.KML"])).toBe("DOC.KML");
    expect(zipResolve("sub/doc.kml", "../files/i.png")).toBe("files/i.png");
    expect(zipResolve("doc.kml", "../../i.png")).toBeNull();
  });
});

const kmzDoc = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document>
<name>Témoin KMZ</name>
<Style id="s"><IconStyle><Icon><href>files/icon.png</href></Icon></IconStyle></Style>
<Placemark><name>Refuge</name><styleUrl>#s</styleUrl><Point><coordinates>6.87,45.92,0</coordinates></Point></Placemark>
<GroundOverlay><name>Plan</name><color>80ffffff</color><drawOrder>2</drawOrder><Icon><href>files/plan.png</href></Icon>
<LatLonBox><north>45.93</north><south>45.91</south><east>6.89</east><west>6.85</west><rotation>0</rotation></LatLonBox></GroundOverlay>
<NetworkLink><name>Détail</name><Region><LatLonAltBox><north>45.93</north><south>45.91</south><east>6.89</east><west>6.85</west></LatLonAltBox>
<Lod><minLodPixels>256</minLodPixels></Lod></Region><Link><href>sub/detail.kml</href><viewRefreshMode>onRegion</viewRefreshMode></Link></NetworkLink>
</Document></kml>`;
const detailDoc = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Détail</name>
<GroundOverlay><Icon><href>../files/plan.png</href></Icon><drawOrder>3</drawOrder>
<LatLonBox><north>45.92</north><south>45.91</south><east>6.87</east><west>6.85</west></LatLonBox></GroundOverlay>
<NetworkLink><Link><href>deeper.kml</href></Link></NetworkLink></Document></kml>`;
const deeperDoc = `<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>Fond</name><LineString><coordinates>6.86,45.915 6.865,45.916</coordinates></LineString></Placemark></kml>`;

async function kmz() {
  return zipWrite([
    { name: "doc.kml", data: enc.encode(kmzDoc), deflate: true },
    { name: "sub/detail.kml", data: enc.encode(detailDoc), deflate: true },
    { name: "sub/deeper.kml", data: enc.encode(deeperDoc) },
    { name: "files/icon.png", data: PNG },
    { name: "files/plan.png", data: PNG },
  ]);
}

describe("a KMZ in the service", () => {
  test("its icons and overlays inside the archive, kept for offline; its link read when the view wants it", async () => {
    const store = memoryStore();
    const g = new GisService(store);
    const id = await g.addFile("temoin.kmz", await kmz());
    const s = g.sources.get(id)!;
    expect(s.state).toBe("ready");
    expect(s.kind).toBe("kml");
    const fs = g.search("");
    const refuge = fs.find((f) => f.name === "Refuge")!;
    expect(refuge.style.icon).toBe(`kmz:${id}:files/icon.png`);
    const plan = fs.find((f) => f.name === "Plan")!;
    expect(plan.overlay?.href).toBe(`kmz:${id}:files/plan.png`);
    expect(plan.overlay?.alpha).toBeCloseTo(128 / 255, 3);
    expect(g.resourceUrl(plan.overlay!.href, id)?.startsWith("blob:")).toBe(true);
    // the link: waiting for its Region (256 px)
    expect(g.links.size).toBe(1);
    expect(g.linksWaiting()).toBe(true);
    g.wantLinks(() => 100);
    expect([...g.links.values()][0]!.state).toBe("idle");
    g.wantLinks(() => 300);
    for (let i = 0; i < 20 && g.links.size < 2; i++) await Bun.sleep(5);
    // (its document read: its overlay under the link's folder, the Region carried; its own link — no Region — read at once)
    for (let i = 0; i < 20 && !g.search("Fond").length; i++) await Bun.sleep(5);
    const sub = g.search("").filter((f) => f.overlay && f.name !== "Plan");
    expect(sub.length).toBe(1);
    expect(sub[0]!.overlay!.href).toBe(`kmz:${id}:files/plan.png`);
    expect(sub[0]!.regions?.[0]?.minPx).toBe(256);
    expect(g.search("Fond").length).toBe(1);
    // the project kept without the links' documents; read again offline, from the kept archive
    await g.flush();
    const p = await store.loadProject();
    expect(p!.layers.some((l) => l.transient)).toBe(false);
    const g2 = new GisService(store);
    await g2.load();
    expect(g2.sources.get(id)!.state).toBe("ready");
    expect(g2.search("Refuge")[0]!.style.icon).toBe(`kmz:${id}:files/icon.png`);
    expect(g2.resourceUrl(`kmz:${id}:files/icon.png`, id)?.startsWith("blob:")).toBe(true);
    expect(g2.search("Fond").length).toBe(0);
  });
  test("a trapped archive gives its reason", async () => {
    const g = new GisService(memoryStore());
    const bad = await zipWrite([{ name: "../../doc.kml", data: enc.encode(kmzDoc) }]);
    const id = await g.addFile("piege.kmz", bad);
    expect(g.sources.get(id)!.state).toBe("error");
    expect(g.sources.get(id)!.error).toMatch(/leaving the archive/);
    const none = await zipWrite([{ name: "a.txt", data: enc.encode("x") }]);
    const id2 = await g.addFile("vide.kmz", none);
    expect(g.sources.get(id2)!.error).toMatch(/without a KML/);
  });
});

describe("ground overlays and Regions", () => {
  const box: GroundOverlay = { href: "x", n: 46, s: 45, e: 7, w: 6, rot: 0, alpha: 1, drawOrder: 0 };
  test("a box's corners; rotated a quarter turn about its centre (in the local flat frame)", () => {
    expect(overlayAt(box, 0, 0)).toEqual([6, 46]);
    expect(overlayAt(box, 1, 1)).toEqual([7, 45]);
    const r = { ...box, rot: 90 };
    const k = Math.cos((45.5 * Math.PI) / 180);
    // (the north-west corner turned anticlockwise: to the south-west of the centre, its offsets swapped in metres)
    const [lon, lat] = overlayAt(r, 0, 0);
    expect(lon).toBeCloseTo(6.5 - 0.5 / k, 9);
    expect(lat).toBeCloseTo(45.5 - 0.5 * k, 9);
  });
  test("a gx:LatLonQuad maps its corners (lower left first, anticlockwise)", () => {
    const kml = `<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><GroundOverlay><Icon><href>https://t.example/q.png</href></Icon>
      <gx:LatLonQuad><coordinates>6,45 7,45.1 7.1,46 5.9,45.9</coordinates></gx:LatLonQuad></GroundOverlay></kml>`;
    const f = parseKml(kml, "s").features[0]!;
    expect(overlayAt(f.overlay!, 0, 1)).toEqual([6, 45]);
    expect(overlayAt(f.overlay!, 1, 0)).toEqual([7.1, 46]);
    expect(overlayAt(f.overlay!, 0, 0)).toEqual([5.9, 45.9]);
    expect(f.box).toEqual({ w: 5.9, s: 45, e: 7.1, n: 46 });
  });
  test("a Region active between its Lod sizes; its size on a map; off the screen none", () => {
    const r = { n: 46, s: 45, e: 7, w: 6, minPx: 128, maxPx: 1024 };
    expect(regionActive(r, 100)).toBe(false);
    expect(regionActive(r, 500)).toBe(true);
    expect(regionActive(r, 2000)).toBe(false);
    expect(regionActive({ ...r, maxPx: -1 }, 2000)).toBe(true);
    const to = (lat: number, lon: number): [number, number] => [(lon - 6) * 400, (46 - lat) * 400];
    expect(regionPx(r, to, 1000, 1000)).toBeCloseTo(400, 6);
    expect(regionPx({ ...r, w: 10, e: 11 }, to, 1000, 1000)).toBeNull();
  });
  test("relative hrefs of a KML from the Internet resolved against its URL; a file's left unresolved", () => {
    const kml = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Style id="a"><IconStyle><Icon><href>../i/p.png</href></Icon></IconStyle></Style>
      <Placemark><styleUrl>#a</styleUrl><Point><coordinates>6,45</coordinates></Point></Placemark></Document></kml>`;
    const g = new GisService(memoryStore());
    const r = (g as unknown as { urlResolver(b: string): (h: string) => string }).urlResolver("https://ex.org/k/doc.kml");
    expect(parseKml(kml, "s", { resolve: r }).features[0]!.style.icon).toBe("https://ex.org/i/p.png");
    const f = (g as unknown as { urlResolver(b: string): (h: string) => string }).urlResolver("file:x.kml");
    expect(parseKml(kml, "s", { resolve: f }).features[0]!.style.icon).toBeUndefined();
  });
});

describe("GeoJSON", () => {
  const fc = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: 7,
        properties: { name: "Refuge", alt: 2400, tags: { a: 1 } },
        geometry: { type: "Point", coordinates: [6.87, 45.92, 2400] },
      },
      {
        type: "Feature",
        properties: { nom: "Sentier", stroke: "#f00", "stroke-width": 3, "stroke-opacity": 0.5 },
        geometry: {
          type: "LineString",
          coordinates: [
            [6.86, 45.91, 1100],
            [6.87, 45.92, 2400],
          ],
        },
      },
      {
        type: "Feature",
        properties: { title: "Zone", fill: "#0a0", "fill-opacity": 0.3, description: "<b>x</b> & y" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [6.8, 45.9],
              [6.9, 45.9],
              [6.9, 46],
              [6.8, 46],
              [6.8, 45.9],
            ],
            [
              [6.84, 45.94],
              [6.86, 45.94],
              [6.86, 45.96],
              [6.84, 45.94],
            ],
          ],
        },
      },
      {
        type: "Feature",
        properties: null,
        geometry: {
          type: "MultiPolygon",
          coordinates: [
            [
              [
                [1, 1],
                [2, 1],
                [2, 2],
                [1, 1],
              ],
            ],
            [
              [
                [3, 3],
                [4, 3],
                [4, 4],
                [3, 3],
              ],
            ],
          ],
        },
      },
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "GeometryCollection",
          geometries: [
            { type: "Point", coordinates: [1, 2] },
            {
              type: "MultiPoint",
              coordinates: [
                [3, 4],
                [5, 6],
              ],
            },
          ],
        },
      },
      { type: "Feature", properties: {}, geometry: null },
    ],
  };
  test("its geometries, holes, names, attributes, simplestyle; heights over the ellipsoid", () => {
    const text = JSON.stringify(fc);
    expect(isGeoJson(text)).toBe(true);
    expect(isGeoJson("<kml/>")).toBe(false);
    const r = parseGeoJson(text, "s", { title: "t.geojson" });
    expect(r.features.length).toBe(6);
    // biome-ignore lint/suspicious/noExplicitAny: the test reads the geometries' shapes directly
    type F = any;
    const [p, l, z, mp, gc, none] = r.features as [F, F, F, F, F, F];
    expect(p.name).toBe("Refuge");
    expect(p.srcId).toBe("7");
    expect(p.props.tags).toBe('{"a":1}');
    expect(p.alt).toBe("ellipsoid");
    expect(l.name).toBe("Sentier");
    expect(l.style.line).toBe("rgba(255, 0, 0, 0.5)");
    expect(l.style.lineWidth).toBe(3);
    expect(z.geom.c.length).toBe(2);
    expect(z.style.fill).toBe("rgba(0, 170, 0, 0.3)");
    expect(z.description).toBe("x & y");
    expect(mp.geom.type).toBe("Multi");
    expect(mp.geom.g.length).toBe(2);
    expect(gc.geom.g.length).toBe(2);
    expect(none.geom).toBeNull();
    expect(r.notes.some((n) => /drawn on it/.test(n))).toBe(true);
    expect(r.layers[0]!.box).toEqual({ w: 1, s: 1, e: 6.9, n: 46 });
  });
  test("heights all 0 are no heights; another CRS refused; not JSON refused", () => {
    const flat = { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [6, 45, 0] } };
    expect(parseGeoJson(JSON.stringify(flat), "s").features[0]!.alt).toBe("clampToGround");
    const lambert = { ...fc, crs: { type: "name", properties: { name: "urn:ogc:def:crs:EPSG::2154" } } };
    expect(() => parseGeoJson(JSON.stringify(lambert), "s")).toThrow(/not WGS84/);
    const crs84 = { ...fc, crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } } };
    expect(parseGeoJson(JSON.stringify(crs84), "s").features.length).toBe(6);
    expect(() => parseGeoJson("{nope", "s")).toThrow(/not JSON/);
  });
  test("added as a file, kept, read again", async () => {
    const store = memoryStore();
    const g = new GisService(store);
    const id = await g.addFile("randos.geojson", JSON.stringify(fc));
    expect(g.sources.get(id)!.kind).toBe("geojson");
    expect(g.search("Sentier").length).toBe(1);
    await g.flush();
    const g2 = new GisService(store);
    await g2.load();
    expect(g2.search("Sentier").length).toBe(1);
    expect(g2.sources.get(id)!.title).toBe("randos.geojson");
  });
});

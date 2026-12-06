// E4 of docs/PLAN-GIS-VIEWER-AAA.md §10 — the import against the witness service (tests/e2e/lib/gis-fixture.ts): a kind forced and
// a title; a WMS's options (version, format, style, CRS, TIME) changing its requests; an XYZ's options (levels, {s}, size, credit);
// a WFS's types read and one added; GPX and CSV by URL and by file; pasted text; the proxy forced; all kept and read back.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { parseWfsCaps, wfsGetFeatureUrl } from "../src/gis/capabilities";
import { capabilitiesUrl, cleanWms, cleanXyz, GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { levelsOf, specKey, tileRequest } from "../src/gis/tiles";
import { CSV_WITNESS, GPX_WITNESS, type GisFixture, startGisFixture } from "./e2e/lib/gis-fixture";

let fx: GisFixture;
const realLocation = (globalThis as { location?: unknown }).location;
const realFetch = globalThis.fetch;
beforeAll(() => {
  fx = startGisFixture();
  (globalThis as { location?: unknown }).location = { protocol: "http:", hostname: "localhost", host: "localhost:3000" };
});
afterAll(() => {
  fx.stop();
  globalThis.fetch = realFetch;
  (globalThis as { location?: unknown }).location = realLocation;
});

describe("requests", () => {
  test("an XYZ's {s} in turn by tile, its levels and size; a WMS's options in its GetMap", () => {
    const xyz = { xyz: { template: "https://{s}.tile.example/{z}/{x}/{y}.png", subdomains: ["p", "q"] }, maxZ: 19 };
    expect(tileRequest(xyz, "", 3, 1, 2).url).toBe("https://q.tile.example/3/1/2.png");
    expect(tileRequest(xyz, "", 3, 2, 2).url).toBe("https://p.tile.example/3/2/2.png");
    // (by default a, b, c)
    expect(tileRequest({ xyz: { template: "https://{s}.x/{z}/{x}/{y}" }, maxZ: 19 }, "", 1, 1, 1).url).toBe("https://c.x/1/1/1");
    expect(levelsOf({ xyz: { template: "", size: 512, minZ: 5 }, maxZ: 19 })).toEqual({ minZ: 5, shift: 1 });
    expect(levelsOf({ xyz: { template: "" }, maxZ: 19 })).toEqual({ minZ: 0, shift: 0 });
    const wms = (
      o: Partial<{
        version: "1.1.1" | "1.3.0";
        format: string;
        style: string;
        crs: "EPSG:3857" | "EPSG:4326";
        dims: Record<string, string>;
      }>,
    ) => ({
      wms: {
        version: "1.3.0" as const,
        getMap: "https://w.example/wms?",
        crs: "EPSG:3857" as const,
        format: "image/png",
        style: "",
        infoFormats: [],
        dims: {},
        ...o,
      },
      maxZ: 20,
    });
    const a = new URL(tileRequest(wms({}), "L", 10, 530, 360).url).searchParams;
    const b = new URL(
      tileRequest(
        wms({ version: "1.1.1", format: "image/jpeg", style: "gris", crs: "EPSG:4326", dims: { TIME: "2026-12-01" } }),
        "L",
        10,
        530,
        360,
      ).url,
    ).searchParams;
    expect([a.get("VERSION"), a.get("CRS"), a.get("FORMAT"), a.get("STYLES"), a.get("TIME")]).toEqual([
      "1.3.0",
      "EPSG:3857",
      "image/png",
      "",
      null,
    ]);
    expect([b.get("VERSION"), b.get("SRS"), b.get("FORMAT"), b.get("STYLES"), b.get("TIME")]).toEqual([
      "1.1.1",
      "EPSG:4326",
      "image/jpeg",
      "gris",
      "2026-12-01",
    ]);
    expect(specKey(wms({}))).not.toBe(specKey(wms({ style: "gris" })));
    expect(capabilitiesUrl("https://w.example/wms?version=1.1.1", "wms", "1.3.0")).toContain("VERSION=1.3.0");
  });
  test("options checked: unknown versions, systems, odd formats and sizes refused", () => {
    expect(
      cleanWms({ version: "9" as never, crs: "EPSG:2154" as never, format: "<script>", style: " s ", time: "2026-12-01T00:00Z\u0000" }),
    ).toEqual({
      style: "s",
      time: "2026-12-01T00:00Z",
    });
    expect(cleanXyz({ minZ: -3, maxZ: 99, subdomains: ["a", "b c", "évil/"], size: 300 as never, credit: " © moi " })).toEqual({
      minZ: 0,
      maxZ: 22,
      subdomains: ["a"],
      credit: "© moi",
    });
  });
  test("a WFS's capabilities: its types, its GeoJSON format; GetFeature in 1.0.0 (longitude first)", () => {
    const c =
      parseWfsCaps(`<WFS_Capabilities version="1.0.0"><Service><Title>T</Title></Service><Capability><Request><GetFeature><ResultFormat><GML2/><GeoJSON/></ResultFormat><DCPType><HTTP><Get onlineResource="https://w.example/ows?"/></HTTP></DCPType></GetFeature></Request></Capability>
      <FeatureTypeList><FeatureType><Name>a:b</Name><Title>B</Title><LatLongBoundingBox minx="1" miny="2" maxx="3" maxy="4"/></FeatureType></FeatureTypeList></WFS_Capabilities>`);
    expect(c.types).toEqual([{ name: "a:b", title: "B", box: { w: 1, s: 2, e: 3, n: 4 } }]);
    expect(c.getFeature).toBe("https://w.example/ows?");
    expect(c.json).toBe("GeoJSON");
    const u = new URL(wfsGetFeatureUrl("https://w.example/ows?typeName=x&foo=1", "a:b"));
    expect([
      u.searchParams.get("VERSION"),
      u.searchParams.get("TYPENAME"),
      u.searchParams.get("OUTPUTFORMAT"),
      u.searchParams.get("foo"),
    ]).toEqual(["1.0.0", "a:b", "application/json", "1"]);
    expect(() => parseWfsCaps("<WMS_Capabilities/>")).toThrow();
  });
});

describe("the service", () => {
  test("a WMS with its options: the capabilities asked in its version, its requests changed; changed again later", async () => {
    const g = new GisService(memoryStore(), null);
    const n0 = fx.log.length;
    const id = await g.addUrl(`${fx.url}/wms`, {
      kind: "wms",
      title: "Mon WMS",
      wms: { version: "1.1.1", format: "image/jpeg", time: "2026-12-01" },
    });
    const s = g.sources.get(id)!;
    expect(s.state).toBe("ready");
    expect(s.title).toBe("Mon WMS");
    expect(fx.log.slice(n0).some((l) => /REQUEST=GetCapabilities/.test(l) && /VERSION=1\.1\.1/.test(l))).toBe(true);
    const l = [...g.layers.values()].find((x) => x.sourceId === id && x.name === "controle")!;
    const q = new URL(tileRequest(l.image!, l.name, 10, 530, 360).url).searchParams;
    expect([q.get("VERSION"), q.get("FORMAT"), q.get("TIME"), q.get("SRS")]).toEqual([
      "1.1.1",
      "image/jpeg",
      "2026-12-01",
      l.image!.wms!.crs,
    ]);
    // (a style and a system changed after)
    const rev = s.rev;
    expect(g.setWmsOptions(id, { style: "gris", crs: "EPSG:4326", time: "" })).toBe(true);
    const q2 = new URL(tileRequest(l.image!, l.name, 10, 530, 360).url).searchParams;
    expect([q2.get("STYLES"), q2.get("SRS"), q2.get("TIME")]).toEqual(["gris", "EPSG:4326", null]);
    expect(s.rev).toBeGreaterThan(rev);
    expect(g.setWmsOptions("nope", {})).toBe(false);
  });
  test("an XYZ with its options; its credit; the proxy forced for its tiles", async () => {
    const g = new GisService(memoryStore(), null);
    const id = await g.addUrl("https://{s}.tiles.example/{z}/{x}/{y}.png", {
      xyz: { minZ: 3, maxZ: 14, subdomains: ["t1", "t2"], size: 512, credit: "© Témoin" },
      proxy: true,
      title: "Tuiles",
    });
    const s = g.sources.get(id)!;
    expect(s.state).toBe("ready");
    expect([s.title, s.attribution, s.access]).toEqual(["Tuiles", "© Témoin", "proxy"]);
    const l = g.layers.get(s.layers[0]!)!;
    expect(l.image).toEqual({
      xyz: { template: "https://{s}.tiles.example/{z}/{x}/{y}.png", subdomains: ["t1", "t2"], size: 512, minZ: 3 },
      maxZ: 14,
    });
    g.setXyzOptions(id, { size: 256, subdomains: ["only"] });
    expect(tileRequest(l.image!, "", 5, 1, 1).url).toBe("https://only.tiles.example/5/1/1.png");
    expect(levelsOf(l.image!).shift).toBe(0);
  });
  test("a WFS: its types read, one added as GeoJSON titled by it; kept and read back", async () => {
    const store = memoryStore();
    const g = new GisService(store, null);
    const c = await g.wfsTypes(`${fx.url}/wfs`);
    expect(c.types.map((t) => t.name)).toEqual(["kerr:refuges", "kerr:lacs"]);
    expect(c.json).toBe("application/json");
    const id = await g.addUrl(`${fx.url}/wfs`, { kind: "wfs", wfsType: "kerr:refuges" });
    const s = g.sources.get(id)!;
    expect([s.state, s.kind, s.format, s.title]).toEqual(["ready", "geojson", "wfs", "Refuges"]);
    expect(
      [...g.features.values()]
        .filter((f) => g.layers.get(f.layerId)?.sourceId === id)
        .map((f) => f.name)
        .sort(),
    ).toEqual(["Refuge de Bellachat", "Refuge du Lac Blanc"]);
    expect(fx.log.some((l) => /REQUEST=GetFeature/.test(l) && /TYPENAME=kerr%3Arefuges/.test(l) && /VERSION=1\.0\.0/.test(l))).toBe(true);
    await expect(g.addUrl(`${fx.url}/wfs`, { kind: "wfs" })).rejects.toThrow();
    // (a WFS added as a plain URL: said, its types named)
    const plain = g.sources.get(await g.addUrl(`${fx.url}/wfs?service=WFS&request=GetCapabilities`, { kind: "wms" }))!;
    expect(plain.state).toBe("error");
    expect(plain.error).toContain("kerr:refuges");
    await g.flush();
    const g2 = new GisService(store, null);
    await g2.load();
    expect(g2.sources.get(id)?.state).toBe("ready");
    expect(g2.sources.get(id)?.format).toBe("wfs");
    expect([...g2.features.values()].filter((f) => g2.layers.get(f.layerId)?.sourceId === id).length).toBe(2);
  });
  test("GPX and CSV by URL and by file; pasted text; a kind forced; a title", async () => {
    const store = memoryStore();
    const g = new GisService(store, null);
    const count = (id: string) => [...g.features.values()].filter((f) => g.layers.get(f.layerId)?.sourceId === id).length;
    const gpxU = await g.addUrl(`${fx.url}/trace.gpx`);
    expect([g.sources.get(gpxU)!.state, g.sources.get(gpxU)!.format, count(gpxU)]).toEqual(["ready", "gpx", 2]);
    const csvU = await g.addUrl(`${fx.url}/lieux.csv`);
    expect([g.sources.get(csvU)!.state, g.sources.get(csvU)!.format, count(csvU)]).toEqual(["ready", "csv", 2]);
    expect(g.sources.get(csvU)!.notes).toContain("1 rows without a place left out");
    const wktU = await g.addUrl(`${fx.url}/zones.csv`, { kind: "csv", title: "Zones" });
    expect([g.sources.get(wktU)!.title, count(wktU)]).toEqual(["Zones", 2]);
    const gpxF = await g.addFile("trace.gpx", new TextEncoder().encode(GPX_WITNESS));
    expect([g.sources.get(gpxF)!.format, count(gpxF)]).toEqual(["gpx", 2]);
    const csvF = await g.addFile("lieux.txt", CSV_WITNESS, { kind: "csv", title: "Lieux" });
    expect([g.sources.get(csvF)!.title, count(csvF)]).toEqual(["Lieux", 2]);
    const txt = await g.addText("POINT (6.87 45.92)\nLINESTRING (6.86 45.91, 6.88 45.93)", { title: "Collé" });
    expect([g.sources.get(txt)!.state, g.sources.get(txt)!.format, g.sources.get(txt)!.title, count(txt)]).toEqual([
      "ready",
      "wkt",
      "Collé",
      2,
    ]);
    const json = await g.addText('{"type":"Feature","properties":{"name":"x"},"geometry":{"type":"Point","coordinates":[6.9,45.9]}}');
    expect([g.sources.get(json)!.state, g.sources.get(json)!.format]).toEqual(["ready", "text"]);
    await expect(g.addText("hello")).rejects.toThrow();
    // (a bad CSV: said, not thrown)
    const bad = await g.addFile("vide.csv", "a,b\n1,2\n");
    expect(g.sources.get(bad)!.state).toBe("error");
    await g.flush();
    const g2 = new GisService(store, null);
    await g2.load();
    for (const id of [gpxU, csvU, wktU, gpxF, csvF, txt]) expect(g2.sources.get(id)?.state).toBe("ready");
    expect(g2.sources.get(csvF)?.title).toBe("Lieux");
  });
  test("the proxy forced: the direct request not tried", async () => {
    const asked: string[] = [];
    globalThis.fetch = (async (u: string | URL | Request) => {
      asked.push(String(u));
      return new Response(GPX_WITNESS, { headers: { "content-type": "application/gpx+xml" } });
    }) as typeof fetch;
    try {
      const g = new GisService(memoryStore(), null);
      const id = await g.addUrl("https://far.example/t.gpx", { proxy: true });
      expect(g.sources.get(id)!.access).toBe("proxy");
      expect(asked.length).toBe(1);
      expect(asked[0]).toContain("gis-proxy");
      // (witness: without it, straight first)
      asked.length = 0;
      await new GisService(memoryStore(), null).addUrl("https://far.example/u.gpx");
      expect(asked[0]).toStartWith("https://far.example/u.gpx");
      expect(asked.some((u) => u.includes("gis-proxy"))).toBe(false);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

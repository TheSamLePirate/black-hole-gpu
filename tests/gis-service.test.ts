// The GIS viewer's service (src/gis/service.ts — docs/PLAN-GIS-VIEWER-AAA.md G0–G1) against the witness service
// (tests/e2e/lib/gis-fixture.ts): a WMS read, its layers shown and ordered, the axis order checked on the witness's
// own images (positive witness: a swapped order puts the cross elsewhere), a KML read, picked, framed, kept and read back.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { inflateSync } from "node:zlib";
import { tileLonLat, toMerc } from "../src/gis/crs";
import { capabilitiesUrl, GisService, guessKind, sourceIdOf } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { tileRequest } from "../src/gis/tiles";
import { CONTROL_POINTS, KML_WITNESS, startGisFixture, type GisFixture } from "./e2e/lib/gis-fixture";

let fx: GisFixture;
const realLocation = (globalThis as { location?: unknown }).location;
beforeAll(() => {
  fx = startGisFixture();
  // (the page's place: localhost, so the witness is fetched straight)
  (globalThis as { location?: unknown }).location = { protocol: "http:", hostname: "localhost", host: "localhost:3000" };
});
afterAll(() => {
  fx.stop();
  (globalThis as { location?: unknown }).location = realLocation;
});

/** The red pixels of a PNG (RGBA, 8 bits, filter 0 only — the witness's own). */
function redPixels(png: Uint8Array): [number, number][] {
  const v = new DataView(png.buffer, png.byteOffset);
  const w = v.getUint32(16),
    h = v.getUint32(20);
  let at = 8;
  const idat: Uint8Array[] = [];
  while (at < png.length) {
    const len = v.getUint32(at);
    const type = new TextDecoder().decode(png.subarray(at + 4, at + 8));
    if (type === "IDAT") idat.push(png.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const out: [number, number][] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = y * (w * 4 + 1) + 1 + x * 4;
      if (raw[o] === 255 && raw[o + 1] === 0 && raw[o + 3] === 255) out.push([x, y]);
    }
  return out;
}

const host = {
  why: () => null,
  goto: () => null,
  view: () => ({ fovV: 60, aspect: 16 / 9 }),
  ground: (lat: number) => (lat > 45.85 ? 1040 : 3500),
};

describe("kinds and URLs", () => {
  test("guessed from the URL, capabilities asked", () => {
    expect(guessKind("https://t/{z}/{x}/{y}.png")).toBe("xyz");
    expect(guessKind("https://a/b.kml")).toBe("kml");
    expect(guessKind("https://data.geopf.fr/wmts?SERVICE=WMTS")).toBe("wmts");
    expect(guessKind("https://data.geopf.fr/wms-v/ows?")).toBe("wms");
    expect(guessKind("https://example.org/data")).toBeNull();
    const c = new URL(capabilitiesUrl("https://w/wms?map=a&service=wms", "wms"));
    expect(c.searchParams.get("map")).toBe("a");
    expect(c.searchParams.get("REQUEST")).toBe("GetCapabilities");
    expect(c.searchParams.has("SERVICE")).toBe(false);
    expect(sourceIdOf("x")).toBe(sourceIdOf("x"));
  });
});

describe("the witness WMS", () => {
  test("read, its layers listed, the Lambert-only one said; the control cross where it belongs (3857 and 4326, 1.3.0)", async () => {
    const g = new GisService(memoryStore(), host);
    const id = await g.addUrl(`${fx.url}/wms`);
    const s = g.sources.get(id)!;
    expect(s.state).toBe("ready");
    expect(s.access).toBe("direct");
    expect(s.title).toBe("Témoin GIS (kerr)");
    const ctl = [...g.layers.values()].find((l) => l.name === "controle")!;
    expect(ctl.image?.wms?.crs).toBe("EPSG:3857");
    expect(ctl.queryable).toBe(true);
    expect([...g.layers.values()].find((l) => l.name === "geo")!.image!.wms!.crs).toBe("EPSG:4326");
    expect(s.notes.join(" ")).toContain("lambert");
    // the tile over the church at z 14, in each CRS: the cross at the pixel the place projects to (±1 px)
    const [lon, lat] = CONTROL_POINTS[0]!;
    const z = 14,
      n = 2 ** z;
    const x = Math.floor(((lon + 180) / 360) * n);
    const la = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n);
    const [mx, my] = toMerc(lon, lat);
    const W = 2 * Math.PI * 6378137;
    const ex = ((mx + W / 2) / (W / n) - x) * 256,
      ey = ((W / 2 - my) / (W / n) - y) * 256;
    for (const layer of ["controle", "geo"]) {
      const spec = [...g.layers.values()].find((l) => l.name === layer)!.image!;
      const req = tileRequest(spec, layer, z, x, y);
      const png = new Uint8Array(await (await fetch(req.url)).arrayBuffer());
      const red = redPixels(png);
      expect(red.length).toBeGreaterThan(10);
      // (the cross's centre: the pixel with arms both ways)
      const cx = Math.min(...red.map((p) => p[0]!)) + 1,
        cy = Math.max(...red.map((p) => p[1]!)) - 1;
      if (req.warp === "merc") {
        expect(Math.abs(cx - ex)).toBeLessThanOrEqual(1);
        expect(Math.abs(cy - ey)).toBeLessThanOrEqual(1);
      } else {
        // (in degrees: rows linear in latitude across the tile)
        const b = tileLonLat(z, x, y);
        const gy = ((b.n - lat) / (b.n - b.s)) * 256;
        expect(Math.abs(cx - ex)).toBeLessThanOrEqual(1);
        expect(Math.abs(cy - gy)).toBeLessThanOrEqual(1);
      }
    }
  });
  test("positive witness: the axes swapped by hand put the cross off the tile", async () => {
    const g = new GisService(memoryStore(), host);
    await g.addUrl(`${fx.url}/wms`);
    const spec = structuredClone([...g.layers.values()].find((l) => l.name === "geo")!.image!);
    const [lon, lat] = CONTROL_POINTS[0]!;
    const z = 12,
      n = 2 ** z;
    const x = Math.floor(((lon + 180) / 360) * n);
    const la = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n);
    // (1.1.1's order sent as 1.3.0: the box read latitude first by the server — the classic bug)
    const good = new URL(tileRequest(spec, "geo", z, x, y).url);
    const bad = new URL(good);
    const [a, b, c, d] = good.searchParams.get("BBOX")!.split(",");
    bad.searchParams.set("BBOX", [b, a, d, c].join(","));
    expect(redPixels(new Uint8Array(await (await fetch(good)).arrayBuffer())).length).toBeGreaterThan(10);
    expect(redPixels(new Uint8Array(await (await fetch(bad)).arrayBuffer())).length).toBe(0);
  });
  test("visibility, order, opacity, GetFeatureInfo on the right pixel", async () => {
    const g = new GisService(memoryStore(), host);
    await g.addUrl(`${fx.url}/wms`);
    const ctl = [...g.layers.values()].find((l) => l.name === "controle")!;
    const geo = [...g.layers.values()].find((l) => l.name === "geo")!;
    g.setVisible(ctl.id, true);
    g.setVisible(geo.id, true);
    expect(g.imageLayers().map((l) => l.name)).toEqual(["controle", "geo"]);
    g.move(geo.id, -1);
    expect(g.imageLayers().map((l) => l.name)).toEqual(["geo", "controle"]);
    g.setOpacity(ctl.id, 0.4);
    expect(g.layers.get(ctl.id)!.opacity).toBe(0.4);
    const info = await g.featureInfo(ctl.id, 45.9237, 6.8694, 14);
    expect(info).toContain("layer=controle");
    expect(info).toContain("crs=EPSG:3857");
    expect(fx.seen.get("GETFEATUREINFO")).toBeGreaterThan(0);
    expect(await g.featureInfo(geo.id, 45.9, 6.8, 14)).toContain("no query");
  });
  test("a layer turned on under a hidden group turns its groups on (6 Dec, e2e gis-catalogue); alone; a whole source", async () => {
    const g = new GisService(memoryStore(), host);
    const id = await g.addUrl(`${fx.url}/wms`);
    const s = g.sources.get(id)!;
    const ctl = [...g.layers.values()].find((l) => l.name === "controle")!;
    const geo = [...g.layers.values()].find((l) => l.name === "geo")!;
    expect(ctl.parent).not.toBeNull();
    for (const r of s.layers) g.setVisible(r, false);
    expect(g.imageLayers()).toEqual([]);
    // (witness of the old fault: its switch alone left it unseen under its hidden group)
    ctl.visible = true;
    expect(g.shown(ctl.id)).toBe(false);
    ctl.visible = false;
    g.setVisible(ctl.id, true);
    expect(g.imageLayers().map((l) => l.name)).toEqual(["controle"]);
    // (its siblings untouched)
    expect(g.shown(geo.id)).toBe(false);
    g.setVisible(geo.id, true);
    g.solo(geo.id);
    expect(g.imageLayers().map((l) => l.name)).toEqual(["geo"]);
    g.showSource(id, false);
    expect(g.imageLayers()).toEqual([]);
    g.showSource(id, true);
    expect(
      g
        .imageLayers()
        .map((l) => l.name)
        .sort(),
    ).toEqual(["controle", "geo"]);
  });
  test("lookOver: the camera on the bearing, its height over the place's ground", () => {
    let framed: { lat: number; lon: number; hM: number; aimLat: number; aimH: number } | null = null;
    const g = new GisService(memoryStore(), { ...host, goto: (f) => ((framed = f as typeof framed), null) });
    expect(g.lookOver({ lat: 45.86, lon: 6.87, dist: 2000, bearing: 180, up: 1500 })).toBeNull();
    expect(framed!.lat).toBeCloseTo(45.86 - 2000 / 111_132, 6);
    // (the place at 1040 m, the camera south of 45.85 over 3500 m: 1500 m over the place would be under its own ground — 5 m over it)
    expect(framed!.hM).toBe(3505);
    expect(framed!.aimH).toBe(1040);
    expect(g.lookOver({ lat: 46.2, lon: 6.87, dist: 2000, bearing: 0, up: 1500 })).toBeNull();
    expect(framed!.hM).toBe(1040 + 1500);
  });
  test("an unreachable or wrong URL is an error said, not a throw", async () => {
    const g = new GisService(memoryStore(), host);
    const id = await g.addUrl(`${fx.url}/nothing-here?SERVICE=WMS`);
    expect(g.sources.get(id)!.state).toBe("error");
  });
});

describe("KML", () => {
  test("by URL and by file: layers, features, search, pick, framing, kept and read back", async () => {
    const store = memoryStore();
    let framed: unknown = null;
    const g = new GisService(store, { ...host, goto: (f) => ((framed = f), null) });
    const id = await g.addUrl(`${fx.url}/rando.kml`);
    expect(g.sources.get(id)!.state).toBe("ready");
    expect(g.sources.get(id)!.title).toBe("Témoin Chamonix");
    expect(g.features.size).toBe(4);
    expect(g.search("CP2").map((f) => f.name)).toEqual(["Mont Blanc du Tacul"]);
    // a click 30 m from the church picks it; one inside the zone's hole picks nothing of the zone
    const near = g.pick(45.9239, 6.8696, 60);
    expect(near[0]!.name).toBe("Église de Chamonix");
    expect(g.pick(45.92, 6.87, 5).some((f) => f.name === "Zone")).toBe(false);
    expect(g.pick(45.905, 6.85, 5).some((f) => f.name === "Zone")).toBe(true);
    expect(g.goto(id)).toBeNull();
    const f = framed as { hM: number; lat: number; aimLat: number };
    expect(f.hM).toBeGreaterThan(3500);
    expect(f.lat).toBeLessThan(f.aimLat);
    // selection, then a reload: the same feature found again
    const church = g.search("Église")[0]!;
    g.select(church.id);
    await g.flush();
    const g2 = new GisService(store, host);
    await g2.load();
    expect(g2.features.get(church.id)?.name).toBe("Église de Chamonix");
    expect(g2.sources.get(id)!.state).toBe("ready");
    // a file
    const fid = await g2.addFile("rando.kml", KML_WITNESS);
    expect(g2.sources.get(fid)!.kind).toBe("kml");
    expect(g2.remove(fid)).toBe(true);
    expect([...g2.layers.values()].some((l) => l.sourceId === fid)).toBe(false);
  });
  test("E1: one order for image layers and vector documents; a hidden layer keeps its place; global opacity; kept", async () => {
    const store = memoryStore();
    const g = new GisService(store, host);
    const wms = await g.addUrl(`${fx.url}/wms`);
    const ctl = [...g.layers.values()].find((l) => l.name === "controle")!;
    g.setVisible(ctl.id, true);
    const kml = await g.addFile("rando.kml", KML_WITNESS);
    const doc = g.sources.get(kml)!.layers[0]!;
    // (a document added: on top of the images, as before E1)
    expect(g.stack().map((l) => l.id)).toEqual([ctl.id, doc]);
    // (a KML folder's features belong to their document's place)
    const folder = [...g.layers.values()].find((l) => l.sourceId === kml && l.parent !== null);
    if (folder) expect(g.orderOf(folder.id)).toBe(doc);
    expect(g.reorder(doc, 0)).toBe(true);
    expect(g.stack().map((l) => l.id)).toEqual([doc, ctl.id]);
    // hidden then shown again: its place kept (QGIS), not sent to the top
    g.setVisible(doc, false);
    expect(g.stack().map((l) => l.id)).toEqual([ctl.id]);
    expect(g.orderList().map((l) => l.id)).toEqual([doc, ctl.id]);
    g.setVisible(doc, true);
    expect(g.stack().map((l) => l.id)).toEqual([doc, ctl.id]);
    expect(g.move(doc, 1)).toBe(true);
    expect(g.stack().map((l) => l.id)).toEqual([ctl.id, doc]);
    g.setGlobalOpacity(0.35);
    g.setOpacity(doc, 0.5);
    // taken out of the view: hidden and out of the list; its source stays
    g.unlist(ctl.id);
    expect(g.orderList().map((l) => l.id)).toEqual([doc]);
    expect(g.sources.has(wms)).toBe(true);
    g.setVisible(ctl.id, true);
    g.setOrder([ctl.id, doc]);
    expect(g.stack().map((l) => l.id)).toEqual([ctl.id, doc]);
    g.setOrder([doc, ctl.id]);
    await g.flush();
    const g2 = new GisService(store, host);
    await g2.load();
    expect(g2.stack().map((l) => l.id)).toEqual([doc, ctl.id]);
    expect(g2.globalOpacity).toBe(0.35);
    expect(g2.layers.get(doc)!.opacity).toBe(0.5);
  });
  test("a truncated KMZ and a non-KML file refused with their reason (KMZ read since G4: tests/gis-formats.test.ts)", async () => {
    const g = new GisService(memoryStore(), host);
    const kid = await g.addFile("a.kmz", new Uint8Array([80, 75, 3, 4]).buffer);
    expect(g.sources.get(kid)!.state).toBe("error");
    expect(g.sources.get(kid)!.error).toMatch(/central directory/);
    const id = await g.addFile("x.kml", "<html></html>");
    expect(g.sources.get(id)!.state).toBe("error");
  });
});

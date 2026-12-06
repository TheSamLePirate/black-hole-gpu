// The GIS viewer's catalogue (src/gis/catalogue.ts): every entry well formed — one id each, a URL whose kind the service
// recognises, a layer named for a capabilities service, a theme, a credit — and added by addFromCatalogue as the panel does:
// its layer alone in its source, the camera over its place. Their servers are checked by tests/e2e/gis-catalogue.e2e.test.ts.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { addFromCatalogue, CATALOGUE_THEMES, catalogueSource, GIS_CATALOGUE } from "../src/gis/catalogue";
import { GisService, guessKind } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { type GisFixture, startGisFixture } from "./e2e/lib/gis-fixture";

let fx: GisFixture;
// (the service asks the page's location: a page on localhost, restored after)
const G = globalThis as { location?: unknown };
const realLocation = G.location;
beforeAll(async () => {
  fx = await startGisFixture();
  G.location = { protocol: "http:", hostname: "localhost", host: "localhost:3000", origin: "http://localhost:3000" };
});
afterAll(() => {
  fx?.stop();
  G.location = realLocation;
});

describe("the catalogue", () => {
  test("each entry well formed", () => {
    const ids = new Set<string>();
    for (const e of GIS_CATALOGUE) {
      expect(ids.has(e.id)).toBe(false);
      ids.add(e.id);
      expect(CATALOGUE_THEMES).toContain(e.theme);
      expect(() => new URL(e.url.replace(/\{[xyz]\}/g, "0"))).not.toThrow();
      expect(e.credit.length).toBeGreaterThan(3);
      expect(e.why.length).toBeGreaterThan(10);
      const k = guessKind(e.url);
      // (a layer chosen: a capabilities service; a template: XYZ; else read and sniffed — GeoJSON, a WFS answering it)
      if (e.layer) expect(["wms", "wmts"]).toContain(k ?? "");
      if (/\{z\}/.test(e.url)) expect(k).toBe("xyz");
      if (e.view) {
        expect(Math.abs(e.view.lat)).toBeLessThan(85);
        expect(e.view.dist).toBeGreaterThan(0);
      }
    }
    expect(GIS_CATALOGUE.length).toBeGreaterThanOrEqual(20);
  });

  test("added as the panel does: its layer alone, the camera over its place; found again once added", async () => {
    let framed: { lat: number } | null = null;
    const g = new GisService(memoryStore(), {
      why: () => null,
      goto: (f) => ((framed = f as { lat: number }), null),
      view: () => ({ fovV: 60, aspect: 16 / 9 }),
      ground: () => 1000,
    });
    // (the witness WMS standing in for a catalogue entry's server)
    const e = { ...GIS_CATALOGUE.find((x) => x.layer)!, url: `${fx.url}/wms`, layer: "geo" };
    GIS_CATALOGUE.push(e as (typeof GIS_CATALOGUE)[number]);
    e.id = "test-witness";
    try {
      const r = await addFromCatalogue(g, "test-witness");
      expect(r.why).toBeNull();
      expect(g.imageLayers().map((l) => l.name)).toEqual(["geo"]);
      expect(framed).not.toBeNull();
      expect(catalogueSource(g, e)).toBe(r.sourceId);
      // (again: the same source, not a second)
      const n = g.sources.size;
      expect((await addFromCatalogue(g, "test-witness")).sourceId).toBe(r.sourceId);
      expect(g.sources.size).toBe(n);
      // (a layer gone from the service: said)
      e.layer = "gone";
      expect((await addFromCatalogue(g, "test-witness")).why).toContain("gone");
      expect((await addFromCatalogue(g, "nothing")).why).toContain("nothing");
    } finally {
      GIS_CATALOGUE.pop();
    }
  });
});

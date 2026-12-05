// The GIS viewer offline (docs/PLAN-GIS-VIEWER-AAA.md G3): the Service Worker's rules for the player's tiles (straight and through
// the game's proxy; capabilities, GetFeatureInfo and other hosts not taken), and the GIS chains of an offline zone (the drape's
// pyramid over the disc, held to the layer's finest level and to MAX_TILES).

import { describe, expect, test } from "bun:test";
import type { ImageLayerSpec } from "../src/gis/model";
import { viaAccess } from "../src/gis/net";
import { gisTileRules, isGisTile } from "../src/gis/sw-rules";
import { tileRequest } from "../src/gis/tiles";
import { gisZoneChains, gisZoneTiles, MAX_TILES } from "../src/gis/zone-chains";
import { ZONE_PROFILES, zoneChains } from "../src/system/zones";

const WMS: ImageLayerSpec = {
  wms: {
    version: "1.3.0",
    getMap: "https://geo.example.org/geoserver/wms?map=topo&",
    crs: "EPSG:3857",
    format: "image/png",
    style: "",
    infoFormats: ["text/plain"],
    dims: {},
  },
  maxZ: 18,
};
const WMTS_REST: ImageLayerSpec = {
  wmts: {
    template: "https://tiles.example.net/wmts/1.0.0/ortho/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.jpeg",
    matrixSet: "GoogleMapsCompatible",
    matrices: [],
    format: "image/jpeg",
    style: "default",
  },
  maxZ: 19,
};
const WMTS_KVP: ImageLayerSpec = {
  wmts: { template: "https://kvp.example.net/service/wmts?", matrixSet: "PM", matrices: [], format: "image/png", style: "normal" },
  maxZ: 17,
};
const XYZ: ImageLayerSpec = { xyz: { template: "https://a.tiles.example.com/hike/{z}/{x}/{y}.png" }, maxZ: 16 };
const PROXY = "https://stream.samlepirate.org";

describe("the worker's rules", () => {
  const rules = gisTileRules([WMS, WMTS_REST, WMTS_KVP, XYZ]);
  test("one rule a service, by its kind", () => {
    expect(rules).toEqual([
      { at: "https://geo.example.org/geoserver/wms", kind: "GetMap" },
      { at: "https://tiles.example.net/wmts/1.0.0/ortho/", kind: "head" },
      { at: "https://kvp.example.net/service/wmts", kind: "GetTile" },
      { at: "https://a.tiles.example.com/hike/", kind: "head" },
    ]);
  });
  test("the layers' tiles are taken, straight and through the proxy", () => {
    for (const [spec, name] of [
      [WMS, "topo"],
      [WMTS_REST, "ortho"],
      [WMTS_KVP, "plan"],
      [XYZ, ""],
    ] as const) {
      const u = tileRequest(spec, name, 14, 8500, 5800).url;
      expect(isGisTile(u, rules)).toBe(true);
      expect(isGisTile(viaAccess(u, "proxy", PROXY), rules)).toBe(true);
    }
  });
  test("negative witness: capabilities, GetFeatureInfo, other paths and hosts are not tiles", () => {
    for (const u of [
      "https://geo.example.org/geoserver/wms?SERVICE=WMS&REQUEST=GetCapabilities",
      "https://geo.example.org/geoserver/wms?SERVICE=WMS&REQUEST=GetFeatureInfo&I=1&J=2",
      "https://geo.example.org/geoserver/ows?SERVICE=WMS&REQUEST=GetMap",
      "https://kvp.example.net/service/wmts?SERVICE=WMTS&REQUEST=GetCapabilities",
      "https://tiles.example.net/wmts/1.0.0/other/x.jpeg",
      "https://a.tiles.example.com/other/1/2/3.png",
      `${PROXY}/gis-proxy?url=${encodeURIComponent("https://evil.example/x.png")}`,
      "https://samlepirate.org/index.html",
    ])
      expect(isGisTile(u, rules)).toBe(false);
    expect(isGisTile("https://a.tiles.example.com/hike/1/2/3.png", [])).toBe(false);
  });
  test("a bare host is no rule (it would take every request there)", () => {
    expect(gisTileRules([{ xyz: { template: "https://t.example/{z}/{x}/{y}.png" }, maxZ: 10 }])).toEqual([]);
  });
});

describe("an offline zone's GIS chains", () => {
  test("the pyramid over the disc: every level, the camera's window round it, the core finer", () => {
    const t = gisZoneTiles(45.92, 6.87, 5000, 14, 1000, 16);
    const by = (z: number) => t.filter((q) => q[0] === z).length;
    expect(by(6)).toBeGreaterThan(0);
    expect(by(14)).toBeGreaterThan(by(13));
    expect(by(15)).toBeGreaterThan(0);
    expect(by(16)).toBeGreaterThan(0);
    expect(by(17)).toBe(0);
    // (the core's levels only near the centre: fewer than the full disc's would be)
    expect(by(16)).toBeLessThan(gisZoneTiles(45.92, 6.87, 5000, 16).filter((q) => q[0] === 16).length);
  });
  test("held to the layer's finest level and to MAX_TILES", () => {
    const L = [{ spec: XYZ, name: "", access: "direct" as const }];
    const small = gisZoneChains(45.92, 6.87, 3000, L, 18);
    expect(small.every((c) => c.length === 1)).toBe(true);
    expect(small.some((c) => c[0]!.includes("/hike/16/"))).toBe(true);
    expect(small.some((c) => c[0]!.includes("/hike/17/"))).toBe(false);
    const big = gisZoneChains(45.92, 6.87, 80_000, [{ spec: WMTS_REST, name: "ortho", access: "proxy" }], 18);
    expect(big.length).toBeLessThanOrEqual(MAX_TILES);
    expect(big.length).toBeGreaterThan(MAX_TILES / 8);
    // (through the proxy as the drape asks it: the room server's outside localhost)
    expect(big[0]![0]!.startsWith("https://stream.samlepirate.org/gis-proxy?url=https%3A%2F%2Ftiles.example.net%2F")).toBe(true);
  });
  test("a zone's chains carry them after the ground's, none without", () => {
    const base = { ortho: false, relief: false, hlod: false };
    const without = zoneChains(45.92, 6.87, 3000, ZONE_PROFILES.valley, base);
    const withGis = zoneChains(45.92, 6.87, 3000, ZONE_PROFILES.valley, { ...base, gis: [{ spec: XYZ, name: "", access: "direct" }] });
    expect(withGis.length).toBeGreaterThan(without.length);
    expect(withGis.slice(0, without.length)).toEqual(without);
    expect(withGis.slice(without.length).every((c) => c[0]!.startsWith("https://a.tiles.example.com/hike/"))).toBe(true);
  });
});

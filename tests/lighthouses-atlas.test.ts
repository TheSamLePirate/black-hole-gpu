// PH7 — the Atlas's lighthouses (src/ui/atlas-lighthouses.ts): a sector's arc on the light's side (bearings from seaward + 180°),
// the tiles a box covers (across the antimeridian too); off Ouessant a chart — the Créac'h lit and named, sectors drawn — and a
// click on it picks it; from afar the world's dots. Witnesses: the layer off draws and picks nothing; a click far from any misses.

import { describe, expect, test } from "bun:test";
import { AtlasLighthouseLayer, sectorAngles, tilesOfBox } from "../src/ui/atlas-lighthouses";
import { lighthouseNamesNow, setLighthouseNamesBase } from "../src/world/lighthouses/api";
import { loadTile, setLighthousesBase } from "../src/world/lighthouses/tiles";

const DIR = `file://${import.meta.dir}/../assets/lighthouses/v1/`;
setLighthousesBase(DIR);
setLighthouseNamesBase(DIR);

/** a canvas context that counts its calls */
function fakeCtx() {
  const calls: Record<string, number> = {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_o, k: string) =>
      k === "measureText"
        ? () => ({ width: 10 })
        : (...a: unknown[]) => {
            calls[k] = (calls[k] ?? 0) + 1;
            return a;
          },
    set: () => true,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

/** a Mercator view centred on (lat0, lon0), `span` degrees of longitude across W pixels */
function view(lat0: number, lon0: number, span: number, W = 1000, H = 700) {
  const worldPx = (W * 360) / span;
  const my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const to = (lat: number, lon: number): [number, number] => [
    W / 2 + ((lon - lon0) / 360) * worldPx,
    H / 2 - ((my(lat) - my(lat0)) / (2 * Math.PI)) * worldPx,
  ];
  const placeAt = (x: number, y: number): [number, number] => {
    const m = my(lat0) - ((y - H / 2) / worldPx) * 2 * Math.PI;
    return [((2 * Math.atan(Math.exp(m)) - Math.PI / 2) * 180) / Math.PI, lon0 + ((x - W / 2) / worldPx) * 360];
  };
  return { to, placeAt, W, H, worldPx };
}

describe("PH7 the Atlas's lighthouses", () => {
  test("a sector's arc stands on the light's side, clockwise; a whole turn when a = b", () => {
    // (seen from seaward between N and E: the observers lie S to W of the light — canvas angles π/2 (down) to π (left))
    const [a0, a1] = sectorAngles([0, 90]);
    expect(a0).toBeCloseTo(Math.PI / 2, 9);
    expect(a1).toBeCloseTo(Math.PI, 9);
    const [b0, b1] = sectorAngles([350, 10]);
    expect(b1 - b0).toBeCloseTo((20 * Math.PI) / 180, 9);
    const [c0, c1] = sectorAngles([42, 42]);
    expect(c1 - c0).toBeCloseTo(2 * Math.PI, 9);
  });

  test("the tiles a box covers, across the antimeridian too", () => {
    expect(tilesOfBox(46, -6, 49, -4)).toEqual(["t45_-10", "t45_-5"]);
    expect(tilesOfBox(-17, 178, -16, -178)).toEqual(["t-20_175", "t-20_-180"]);
  });

  test("off Ouessant a chart: lights, sectors, names; a click on the Créac'h picks it; witnesses: off, and far", async () => {
    await loadTile("t45_-10");
    const L = new AtlasLighthouseLayer();
    const V = view(48.46, -5.0, 1.2);
    const { ctx, calls } = fakeCtx();
    L.draw(ctx, V.to, V.W, V.H, V.worldPx, V.placeAt);
    expect(L.stats.lights).toBeGreaterThan(5);
    expect(L.stats.sectors).toBeGreaterThan(3);
    expect(L.stats.named).toBeGreaterThan(5);
    expect(calls.arc).toBeGreaterThan(5);
    const hit = L.pick(48.4594, -5.1269, 800);
    expect(hit?.lighthouse).toBeDefined();
    expect(hit?.name).toBe("Phare du Créac'h");
    expect(hit?.detail).toBe("Fl(2) W 10s");
    // (witnesses: a click on open sea misses; the layer off draws and picks nothing)
    expect(L.pick(48.2, -5.6, 800)).toBeNull();
    L.on = false;
    const off = fakeCtx();
    L.draw(off.ctx, V.to, V.W, V.H, V.worldPx, V.placeAt);
    expect(off.calls.arc ?? 0).toBe(0);
    expect(L.pick(48.4594, -5.1269, 800)).toBeNull();
  });

  test("from afar the world's dots, no chart", async () => {
    await new Promise<void>((ok) => (lighthouseNamesNow(ok) ? ok() : undefined));
    const L = new AtlasLighthouseLayer();
    const V = view(30, 0, 360);
    const { ctx } = fakeCtx();
    L.draw(ctx, V.to, V.W, V.H, V.worldPx, V.placeAt);
    expect(L.stats.dots).toBeGreaterThan(10_000);
    expect(L.stats.sectors).toBe(0);
  });
});

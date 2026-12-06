// E3 of docs/PLAN-GIS-VIEWER-AAA.md §10: the measures on the WGS84 ellipsoid (src/gis/measure.ts) and the service's selection,
// framings, history of views, named views (kept with the project) and measure.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Framing } from "../src/gis/frame";
import { ellipsoidArea, geodesicDistance, pathLength, R_AUTHALIC } from "../src/gis/measure";
import { type GisHost, GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";

const realLocation = (globalThis as { location?: unknown }).location;
beforeAll(() => {
  (globalThis as { location?: unknown }).location = { protocol: "http:", hostname: "localhost", host: "localhost:3000" };
});
afterAll(() => {
  (globalThis as { location?: unknown }).location = realLocation;
});

/** a cell 1° × 1° from the equator on WGS84: a²(1 − e²) Δλ / 2 · [sin φ / (1 − e² sin² φ) + atanh(e sin φ) / e] from 0 to 1° */
const CELL = (() => {
  const a = 6378137,
    f = 1 / 298.257223563,
    e2 = f * (2 - f),
    e = Math.sqrt(e2),
    s = Math.sin(Math.PI / 180);
  return ((a * a * (1 - e2) * (Math.PI / 180)) / 2) * (s / (1 - e2 * s * s) + Math.atanh(e * s) / e);
})();

describe("measure.ts", () => {
  test("Vincenty's inverse on a reference line (Flinders Peak – Buninyong: 54 972.271 m)", () => {
    const lat1 = -(37 + 57 / 60 + 3.7203 / 3600),
      lon1 = 144 + 25 / 60 + 29.5244 / 3600;
    const lat2 = -(37 + 39 / 60 + 10.1561 / 3600),
      lon2 = 143 + 55 / 60 + 35.3839 / 3600;
    expect(Math.abs(geodesicDistance(lat1, lon1, lat2, lon2) - 54972.271)).toBeLessThan(0.001);
    // (a meridian degree at the equator: 110 574.4 m on WGS84; one along the equator: 111 319.5 m)
    expect(Math.abs(geodesicDistance(0, 0, 1, 0) - 110574.4)).toBeLessThan(0.5);
    expect(Math.abs(geodesicDistance(0, 0, 0, 1) - 111319.49)).toBeLessThan(0.05);
    expect(geodesicDistance(45, 6, 45, 6)).toBe(0);
    // (nearly antipodal: a finite figure, about half the meridian, 20 003.9 km)
    const anti = geodesicDistance(0, 0, 0.5, 179.7);
    expect(anti).toBeGreaterThan(19.9e6);
    expect(anti).toBeLessThan(20.01e6);
  });
  test("areas on the ellipsoid: the authalic radius, a 1° cell, either way round, closed or not", () => {
    expect(Math.abs(R_AUTHALIC - 6371007.18)).toBeLessThan(0.01);
    const cell = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const a = ellipsoidArea(cell);
    // (the 1° cell at the equator, bounded by its parallels: the ellipsoid's zone formula, ≈ 1.23085 × 10¹⁰ m²)
    expect(Math.abs(a / CELL - 1)).toBeLessThan(1e-9);
    expect(ellipsoidArea([...cell].reverse())).toBeCloseTo(a, 0);
    expect(ellipsoidArea([...cell, cell[0]!])).toBeCloseTo(a, 0);
    expect(ellipsoidArea(cell.slice(0, 2))).toBe(0);
    // (across the antimeridian: the same cell)
    const across = ellipsoidArea([
      [179.5, 0],
      [-179.5, 0],
      [-179.5, 1],
      [179.5, 1],
    ]);
    expect(across / a).toBeCloseTo(1, 4);
    expect(pathLength(cell)).toBeCloseTo(geodesicDistance(0, 0, 0, 1) + geodesicDistance(0, 1, 1, 1) + geodesicDistance(1, 1, 1, 0), 6);
  });
});

/** a host as the game's: the camera's pose the last framing gone to */
function fakeHost(): GisHost & { at: Framing; gone: Framing[]; pose(): Framing } {
  const h = {
    at: { lat: 45, lon: 6, hM: 2000, aimLat: 45.01, aimLon: 6, aimH: 1000 } as Framing,
    gone: [] as Framing[],
    why: () => null,
    goto(f: Framing) {
      h.gone.push(f);
      h.at = f;
      return null;
    },
    view: () => ({ fovV: 60, aspect: 1.6 }),
    ground: () => 0,
    pose: () => ({ ...h.at }),
  };
  return h;
}

const GJ = JSON.stringify({
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "A" }, geometry: { type: "Point", coordinates: [6.8, 45.9] } },
    { type: "Feature", properties: { name: "B" }, geometry: { type: "Point", coordinates: [6.9, 45.95] } },
    { type: "Feature", properties: { name: "C" }, geometry: { type: "Point", coordinates: [7.3, 46.2] } },
  ],
});

describe("the service", () => {
  test("a selection by Shift, its framing, the history back and forward", async () => {
    const host = fakeHost();
    const g = new GisService(memoryStore(), host);
    await g.addFile("pts.geojson", GJ);
    const ids = [...g.features.values()].map((f) => f.id);
    const [a, b, c] = ids as [string, string, string];
    expect(g.select(a)).toBe(true);
    expect(g.selection).toEqual([a]);
    g.toggleSelect(b);
    g.toggleSelect(c);
    expect(g.selection).toEqual([a, b, c]);
    expect(g.selected).toBe(c);
    g.toggleSelect(c);
    expect(g.selection).toEqual([a, b]);
    expect(g.selected).toBe(b);
    expect(g.focus(a)).toBe(true);
    expect(g.selected).toBe(a);
    expect(g.focus(c)).toBe(false);
    expect(g.selectMany([c, "nope", c])).toBe(1);
    // the selection framed: A and B together, in the view
    g.selectMany([a, b]);
    const p0 = { ...host.at };
    expect(g.frameSelection()).toBeNull();
    const f1 = host.at;
    expect(Math.min(f1.aimLat, f1.lat)).toBeLessThan(45.95);
    expect(g.viewSteps()).toEqual({ back: 1, forward: 0 });
    // all shown: a wider framing, further up
    expect(g.frameAll()).toBeNull();
    expect(host.at.hM).toBeGreaterThan(f1.hM);
    // back twice: the first pose again; forward once: the selection's framing
    expect(g.stepView(-1)).toBeNull();
    expect(g.stepView(-1)).toBeNull();
    expect(host.at).toEqual(p0);
    expect(g.stepView(-1)).toBe("no view before");
    expect(g.viewSteps()).toEqual({ back: 0, forward: 2 });
    expect(g.stepView(1)).toBeNull();
    expect(host.at).toEqual(f1);
    // a new move forgets what was ahead
    expect(g.gotoPlace(45.92, 6.87, 2000)).toBeNull();
    expect(g.viewSteps()).toEqual({ back: 2, forward: 0 });
    expect(g.gotoPlace(91, 0)).toBe("not a place");
    // nothing selected
    g.select(null);
    expect(g.frameSelection()).toBe("nothing selected");
  });
  test("named views kept with the project, replaced by name, dropped", async () => {
    const store = memoryStore();
    const host = fakeHost();
    const g = new GisService(store, host);
    host.at = { lat: 45.5, lon: 6.5, hM: 3100, aimLat: 45.51, aimLon: 6.5, aimH: 900 } as Framing;
    expect(g.saveView("  Col  ")).toBeNull();
    host.at = { lat: 46, lon: 7, hM: 5000, aimLat: 46.01, aimLon: 7, aimH: 1500 } as Framing;
    expect(g.saveView("Sommet")).toBeNull();
    host.at = { lat: 46.1, lon: 7.1, hM: 6000, aimLat: 46.11, aimLon: 7.1, aimH: 1500 } as Framing;
    expect(g.saveView("Sommet")).toBeNull();
    expect(g.views.map((v) => v.name)).toEqual(["Col", "Sommet"]);
    await g.flush();
    const host2 = fakeHost();
    const g2 = new GisService(store, host2);
    await g2.load();
    expect(g2.views.map((v) => v.name)).toEqual(["Col", "Sommet"]);
    expect(g2.gotoView("Col")).toBeNull();
    expect(host2.at as unknown).toEqual({ lat: 45.5, lon: 6.5, hM: 3100, aimLat: 45.51, aimLon: 6.5, aimH: 900 });
    expect(g2.gotoView("Sommet")).toBeNull();
    expect(host2.at.hM).toBe(6000);
    expect(g2.gotoView("Nulle part")).toBe("no such view");
    expect(g2.dropView("Col")).toBe(true);
    expect(g2.dropView("Col")).toBe(false);
    // (without a camera: nothing kept)
    expect(new GisService(memoryStore(), null).saveView("x")).toBe("no view");
  });
  test("a measure: its points, its figures on the ellipsoid, its drawing", () => {
    const g = new GisService(memoryStore(), null);
    expect(g.measureAdd(0, 0)).toBe(false);
    g.setMeasure("distance");
    g.measureAdd(0, 0);
    expect(g.measureFeature()).toBeNull();
    g.measureAdd(0, 1);
    g.measureAdd(1, 1);
    let r = g.measureResult();
    expect(r.points).toBe(3);
    expect(r.length).toBeCloseTo(geodesicDistance(0, 0, 0, 1) + geodesicDistance(0, 1, 1, 1), 6);
    expect(r.area).toBeNull();
    expect(g.measureFeature()?.geom?.type).toBe("LineString");
    g.measureUndo();
    expect(g.measureResult().points).toBe(2);
    // the kind changed: its points forgotten
    g.setMeasure("area");
    expect(g.measureResult().points).toBe(0);
    for (const [la, lo] of [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ] as const)
      g.measureAdd(la, lo);
    r = g.measureResult();
    expect(Math.abs(r.area! / CELL - 1)).toBeLessThan(1e-9);
    // (its perimeter: the ring closed)
    expect(r.length).toBeCloseTo(
      pathLength([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ]),
      3,
    );
    expect(g.measureFeature()?.geom?.type).toBe("Polygon");
    g.measureUndo(true);
    expect(g.measureResult().points).toBe(0);
    g.setMeasure(null);
    expect(g.measureFeature()).toBeNull();
  });
});

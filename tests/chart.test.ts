import { describe, expect, test } from "bun:test";
import { warnFrom, Placer } from "../src/ui/chart/ground";
import { vectorZ } from "../src/ui/chart/load";
import { cropHeights, heightsOf } from "../src/ui/chart/paint";
import * as urls from "../src/ui/chart/urls";
import { autoRange, ChartView, MAX_ZOOM, MIN_ZOOM } from "../src/ui/chart/view";
import * as earth from "../src/system/earth-tiles";

// The flight's chart (docs/PLAN-CARTES-AAA.md C1): its view's mathematics, its files, its heights — no canvas.

const view = (lat = 45.9, lon = 6.6, zoom = 9) => {
  const v = new ChartView();
  v.w = 800;
  v.h = 600;
  v.setZoom(zoom);
  v.track(lat, lon, 0);
  return v;
};
const settle = (v: ChartView, s = 4) => {
  for (let t = 0; t < s; t += 1 / 60) v.step(1 / 60);
};

describe("the chart's view", () => {
  test("a place there and back, turned any way, at any zoom", () => {
    for (const rot of [0, 0.7, -2.4, 3])
      for (const z of [3, 8.4, 15]) {
        const v = view(45.9, 6.6, z);
        v.rot = v.rotTo = rot;
        for (const [x, y] of [
          [0, 0],
          [800, 600],
          [412, 77],
        ] as const) {
          const [lat, lon] = v.unproject(x, y);
          const [a, b] = v.project(lat, lon);
          expect(Math.abs(a - x)).toBeLessThan(1e-3);
          expect(Math.abs(b - y)).toBeLessThan(1e-3);
        }
      }
  });

  test("heading up: what lies ahead stands above the craft", () => {
    const v = view();
    // (a heading of 90°: the map turned by −90°)
    v.track(45.9, 6.6, -Math.PI / 2);
    settle(v);
    const [x0, y0] = v.project(45.9, 6.6);
    const [x1, y1] = v.project(45.9, 6.9);
    expect(Math.abs(x1 - x0)).toBeLessThan(1);
    expect(y1).toBeLessThan(y0 - 20);
  });

  test("followed: the craft never leaves its place; dragged: the map stays put; called back: it comes home", () => {
    const v = view();
    settle(v);
    const at0 = v.project(45.9, 6.6);
    v.track(45.95, 6.7, 0);
    v.step(1 / 60);
    const at1 = v.project(45.95, 6.7);
    expect(Math.hypot(at1[0] - at0[0], at1[1] - at0[1])).toBeLessThan(0.01);
    v.panBy(120, -40);
    settle(v);
    const c = [v.lat, v.lon];
    v.track(46.2, 7.2, 0);
    settle(v);
    expect([v.lat, v.lon]).toEqual(c);
    v.recentre();
    settle(v);
    const at2 = v.project(46.2, 7.2);
    expect(Math.hypot(at2[0] - at0[0], at2[1] - at0[1])).toBeLessThan(0.01);
  });

  test("a zoom about the pointer leaves the place under it", () => {
    const v = view();
    v.panBy(1, 0);
    settle(v);
    const [lat, lon] = v.unproject(610, 130);
    v.zoomBy(1.3, 610, 130);
    settle(v);
    const [x, y] = v.project(lat, lon);
    expect(Math.hypot(x - 610, y - 130)).toBeLessThan(0.5);
  });

  test("a range asked is the range had; the zoom kept within its ends", () => {
    const v = view();
    for (const km of [2, 20, 320]) {
      v.setZoom(v.zoomForRange(km));
      expect(v.rangeKm).toBeCloseTo(km, 6);
    }
    v.zoomBy(99);
    settle(v);
    expect(v.zoom).toBe(MAX_ZOOM);
    v.zoomBy(-99);
    settle(v);
    expect(v.zoom).toBe(MIN_ZOOM);
  });

  test("the range by the flight: close rolling, wide in cruise, a continent from orbit", () => {
    expect(autoRange(5, 0)).toBeLessThan(2);
    expect(autoRange(60, 300)).toBeLessThan(8);
    expect(autoRange(240, 11_000)).toBeGreaterThan(18);
    expect(autoRange(7600, 420_000)).toBeGreaterThan(500);
  });
});

describe("the chart's ground", () => {
  test("its files are the scenery's own sources", () => {
    expect(urls.reliefUrl(10, 527, 375)).toBe(earth.tileUrl(10, 527, 375));
    expect(urls.dayUrl(5, 16, 11)).toBe(earth.dayUrl(5, 16, 11));
    expect(urls.eoxUrl(12, 2111, 1500)).toBe(earth.eoxUrl(12, 2111, 1500));
    expect(urls.vectorUrl(14, 8446, 6003)).toBe(earth.roadsUrl(14, 8446, 6003));
    expect(urls.GIBS_URL_MAX).toBe(earth.GIBS_Z1);
    // (round the world: a column of −1 is the last)
    expect(urls.reliefUrl(3, -1, 2)).toBe(earth.tileUrl(3, 7, 2));
  });

  test("a vector level for every tile's: never finer than it, 14 at most", () => {
    for (let z = 0; z <= 18; z++) {
      expect(vectorZ(z)).toBeLessThanOrEqual(Math.min(z, 14));
      if (z) expect(vectorZ(z)).toBeGreaterThanOrEqual(vectorZ(z - 1));
    }
  });

  test("Terrarium's heights read, a part of them cut out", () => {
    // (0 m, 256 m, −1 m, 0.5 m)
    const h = heightsOf(new Uint8ClampedArray([128, 0, 0, 255, 129, 0, 0, 255, 127, 255, 0, 255, 128, 0, 128, 255]));
    expect([...h]).toEqual([0, 256, -1, 0.5]);
    const N = 16;
    const slope = Float32Array.from({ length: N * N }, (_, i) => (i % N) * 10);
    const c = cropHeights(slope, N, 0.5, 0, 0.5, 8);
    // (the right half: from column 8 on, a tile's own spacing)
    expect(c[0]).toBeCloseTo(80, 4);
    expect(c[7]).toBeCloseTo(150, 0);
  });

  test("the terrain's warning: a wide margin high, almost none by the ground — a field is not lit on the way to its runway", () => {
    const [lo, hi] = warnFrom(3000, 1500);
    expect(lo).toBe(2700);
    expect(hi).toBeGreaterThan(3000);
    // (40 m over a field at 100 m: the field itself is under the margin)
    expect(warnFrom(140, 40)[0]).toBeGreaterThan(100);
    expect(warnFrom(140, 0)[0]).toBe(140);
  });

  test("no name over another", () => {
    const p = new Placer();
    expect(p.put(0, 0, 50, 10)).toBe(true);
    expect(p.put(40, 5, 90, 15)).toBe(false);
    expect(p.put(51, 0, 90, 10)).toBe(true);
    p.clear();
    expect(p.put(40, 5, 90, 15)).toBe(true);
  });
});

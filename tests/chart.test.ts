import { describe, expect, test } from "bun:test";
import { warnFrom, Placer } from "../src/ui/chart/ground";
import { vectorZ } from "../src/chart/load";
import { cropHeights, heightsOf, labelsOf } from "../src/chart/paint";
import { nextName } from "../src/ui/chart/plan";
import { boxOf, demLevel } from "../src/chart/planets";
import { barb, ChartWeather } from "../src/ui/chart/weather";
import * as urls from "../src/chart/urls";
import { autoRange, ChartView, footRange, footZoom, MAX_ZOOM, MIN_ZOOM, stepWords } from "../src/ui/chart/view";
import { unitsOf } from "../src/ui/unitsys";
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
/** The chart as the page draws it for `s` seconds, a new datum ten times a second and a drawing at each image: how often another zoom was
 *  asked for once settled (two seconds). `under`: the ground's height the chart reads, by its level of tiles and the time (null: none yet). */
const asked = (
  v: ChartView,
  d: { gs: number; alt: number; foot?: boolean; body?: string },
  under: (level: number, s: number) => number | null,
  choose = (V: ChartView, x: Datum, u: number | null) => V.rangeItself(x, u),
  s = 8,
) => {
  let x: Datum = { ...d, lat: 48.97 };
  let n = 0;
  for (let f = 0; f < s * 60; f++) {
    if (f % 6 === 0) x = { ...d, lat: 48.97 };
    const was = v.zoomTo;
    const u = under(Math.floor(v.zoom + 0.62), f / 60);
    choose(v, x, u);
    if (u !== null) x.agl ??= x.alt - Math.max(0, u);
    v.step(1 / 60);
    if (f >= 120 && v.zoomTo !== was) n++;
  }
  return n;
};
interface Datum {
  gs: number;
  alt: number;
  agl?: number;
  lat: number;
  foot?: boolean;
  body?: string;
}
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

  // (Sam, 30 Dec 2026: « la carte et mini carte […] elle vibre/blink » — parked, its range the closest by itself, it went in and out)
  describe("nothing asked and nothing moving, no other zoom asked for once settled", () => {
    const sizes = [
      [360, 240],
      [1600, 1000],
      [3840, 2160],
    ] as const;
    const sized = (w: number, h: number, zoom = 9) => Object.assign(view(48.97, 2.44, zoom), { w, h });

    test("parked at any height over the sea, in the panel or over the whole screen, wherever it starts from", () => {
      for (const [w, h] of sizes)
        for (const ground of [-300, 0, 5, 31, 66, 700, 2500])
          for (const from of [MIN_ZOOM, 9, MAX_ZOOM]) {
            const v = sized(w, h, from);
            const n = asked(v, { gs: 0, alt: Math.max(0, ground) + 2 }, () => ground);
            expect([w, ground, from, n]).toEqual([w, ground, from, 0]);
            expect(v.rangeKm).toBeCloseTo(1.2, 1);
          }
    });
    test("its relief read higher or lower as the level of its tiles changes, or not there a moment: neither", () => {
      for (const [w, h] of sizes) {
        // (a mountain airfield: 25 m apart from a level to the next)
        expect(asked(sized(w, h), { gs: 0, alt: 1002 }, (z) => (z % 2 ? 1000 : 975))).toBe(0);
        // (the ground changed: a second without its tiles)
        expect(asked(sized(w, h), { gs: 0, alt: 1002 }, (_, s) => (s > 4 && s < 5 ? null : 1000))).toBe(0);
      }
    });
    test("on foot and at the two ends of the zoom, on every world", () => {
      for (const [w, h] of sizes)
        for (const body of ["earth", "moon", "mars", "miller"])
          expect(asked(sized(w, h), { gs: 0, alt: 66, foot: true, body }, () => 64)).toBe(0);
      // (in orbit about a small window: the widest there is)
      const v = sized(80, 60, 5);
      expect(asked(v, { gs: 7600, alt: 3e6 }, () => null)).toBe(0);
      expect(v.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
    });
    test("rolling at 25 to 30 m/s, hovering at 30 to 60 m: one range or the other, not both in turn", () => {
      const v = sized(360, 240);
      let k = 0;
      const jitter = (V: ChartView, x: Datum, u: number | null) => V.rangeItself({ ...x, gs: 25 + (k++ % 2 ? 0.4 : -0.4) }, u);
      expect(asked(v, { gs: 25, alt: 68 }, () => 66, jitter)).toBe(0);
      const hover = (V: ChartView, x: Datum, u: number | null) => V.rangeItself({ ...x, alt: x.alt + (k++ % 2 ? 0.5 : -0.5) }, u);
      expect(asked(sized(360, 240), { gs: 1, alt: 96 }, () => 66, hover)).toBe(0);
    });
    test("the witness: the range chosen before the relief is read, as until then — seen", () => {
      const before = (V: ChartView, x: Datum) => {
        const want = V.zoomForRange(autoRange(x.gs, x.agl ?? x.alt), x.lat);
        if (Math.abs(want - V.zoomTo) > 0.45) V.zoomBy(want - V.zoomTo);
      };
      expect(asked(sized(360, 240), { gs: 0, alt: 68 }, () => 66, before)).toBeGreaterThan(50);
      expect(asked(sized(360, 240), { gs: 0, alt: 2 }, () => 0, before)).toBe(0);
    });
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

describe("on foot", () => {
  const street = (name: string, a: number[], cls = "minor") => ({
    ...{ type: 2, cls, parts: [new Float32Array(a)], box: [0, 0, 1, 1] as [number, number, number, number], p: { name, class: cls } },
  });
  const labels = (z: number, over: number, ox: number, oy: number, l: ReturnType<typeof street>[]) =>
    labelsOf({ transportation_name: l }, { z, x: ox, y: oy, px: 512, base: "night", lang: "en" }, { over, ox, oy });

  test("the streets named from level 15, each once a tile, where it passes nearest the tile's middle", () => {
    // (a straight street of two points across the whole vector tile: named in a child tile neither end lies in)
    const S = [street("Rue Cler", [0, 0.4, 1, 0.4]), street("Rue Cler", [0, 0.41, 1, 0.41]), street("", [0, 0.4, 1, 0.4])];
    const got = labels(16, 4, 1, 1, S);
    expect(got.map((l) => l.text)).toEqual(["Rue Cler"]);
    expect(got[0]!.k).toBe("street");
    // (inside its tile: 1/4 … 2/4 of the vector tile, at its own level's place)
    expect(got[0]!.x * 2 ** 16 - 1).toBeCloseTo(0.5, 0);
    expect(labels(14, 1, 0, 0, S)).toEqual([]);
    // (a street that does not pass by the tile: not named there)
    expect(labels(16, 4, 1, 3, S)).toEqual([]);
  });

  test("closer than a craft on the Earth; wide on the Moon and Mars, their pictures coarse", () => {
    expect(footRange("earth")).toBeLessThan(autoRange(0, 0));
    expect(footRange("mars")).toBeGreaterThan(5);
    expect(footRange("edmunds")).toBe(footRange("earth"));
    expect(footZoom(16, "earth")).toBe(16);
    expect(footZoom(16, "moon")).toBe(11);
  });

  test("a round distance under a kilometre is in metres; in miles, as before", () => {
    expect(stepWords(0.05, { distM: 1000, distName: "KM" })).toBe("50 m");
    expect(stepWords(2, { distM: 1000, distName: "KM" })).toBe("2 km");
    expect(stepWords(0.5, { distM: 1852, distName: "NM" })).toBe("0.5 nm");
  });
});

describe("the plan, the weather, the other worlds", () => {
  test("a point laid by hand takes the next free number", () => {
    expect(nextName([])).toBe("WP01");
    expect(nextName([{ name: "PPOS" }, { name: "WP01" }, { name: "WP07" }, { name: "LFML" }])).toBe("WP08");
  });

  test("a wind barb's strokes: 5, 10 and 50 kt", () => {
    expect(barb(2)).toEqual({ flags: 0, long: 0, short: 0 });
    expect(barb(15)).toEqual({ flags: 0, long: 1, short: 1 });
    expect(barb(65)).toEqual({ flags: 1, long: 1, short: 1 });
    expect(barb(48)).toEqual({ flags: 1, long: 0, short: 0 });
  });

  test("the chart's weather is the weather flown: a preset everywhere; the real one unsaid until it is in", () => {
    const src = { days: () => 9500, real: () => null, at: () => null, mosaic: () => null };
    const storm = new ChartWeather({ weather: "storm", wind: 1 } as never, src);
    expect(storm.said(43, 5, unitsOf("metric"))!.category).not.toBe("VFR");
    expect(storm.at(43, 5)).toEqual(storm.at(-20, 140));
    expect(new ChartWeather({ weather: "real", wind: 1 } as never, src).said(43, 5, unitsOf("metric"))).toBeNull();
  });

  test("the Moon's and Mars's tiles: their box, the heights fine enough and never too many", () => {
    const b = boxOf(1, 0, 0);
    expect([b.w, b.e, b.s]).toEqual([-180, 0, 0]);
    expect(b.n).toBeCloseTo(85.0511, 3);
    // (a view of a continent: no heights; from there on, tiles of heights at least as wide as the chart's, 1° at the finest)
    expect(demLevel(4)).toBeNull();
    expect(demLevel(6)).toBe(3);
    for (let z = 6; z <= 18; z++) expect(2 ** demLevel(z)!).toBeGreaterThanOrEqual(Math.min(360 / 2 ** z, 8));
    expect(demLevel(18)).toBe(0);
  });

  test("a distance on the Moon is the Moon's", () => {
    const v = view();
    v.setZoom(v.zoomForRange(50));
    const z = v.zoom;
    v.k = urls.BODY_RADIUS.moon / urls.BODY_RADIUS.earth;
    expect(v.rangeKm).toBeCloseTo(50 * v.k, 6);
    v.setZoom(v.zoomForRange(50));
    expect(v.rangeKm).toBeCloseTo(50, 6);
    expect(v.zoom).toBeLessThan(z);
  });
});

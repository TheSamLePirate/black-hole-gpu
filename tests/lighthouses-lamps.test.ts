// PLAN-PHARES-AAA PH2–PH3: the lighthouses' records read (world/lighthouses/tiles.ts), the light facing the eye by its sectors, the
// lamps of a frame (lamps.ts): the bearing, the cull at the sea's horizon, the illuminance by the day's visibility; the shipped tiles
// read whole (every record valid, every stored notation readable). Positive witnesses: a sector read from the light instead of from
// seaward, the horizon's cull removed, fail here.
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { characterOf } from "../src/world/lighthouses/character";
import type { LighthouseIndex, LighthouseRec } from "../src/world/lighthouses/format";
import { bearingTo, inSector, lightFacing, lighthouseLamps, unitLuminance } from "../src/world/lighthouses/lamps";
import { readLighthouse, tileOf, tilesAbout } from "../src/world/lighthouses/tiles";

const D = Math.PI / 180;
type V3 = [number, number, number];

/** a lighthouse at (lat, lon) with lights */
const house = (over: Partial<LighthouseRec> = {}) =>
  readLighthouse({ i: "n1", n: "Test", la: 48, lo: -5, f: 50, L: [{ c: "Fl W 5s", r: 20 }], s: "oo-o", ...over });

/** a view at a place, the camera's axes the ECEF ones (the test reads distances, not screen places) */
const view = (lat: number, lon: number, eyeMsl = 2) => {
  const p0 = geodeticToCart(WGS84_A, WGS84_F, lat * D, lon * D, eyeMsl) as V3;
  return { lat, lon, eyeMsl, p0, toCam: (v: V3) => v, geoid: () => 0 };
};

describe("sectors", () => {
  test("a bearing from seaward in a sector, clockwise, across north", () => {
    expect(inSector(10, [350, 20])).toBe(true);
    expect(inSector(340, [350, 20])).toBe(false);
    expect(inSector(100, [90, 180])).toBe(true);
    expect(inSector(200, [90, 180])).toBe(false);
  });

  test("the light facing an eye: its sector read from seaward (the eye due south of the light looks north, 0°)", () => {
    const l = house({
      L: [
        { c: "Oc W 4s", r: 15, a: [340, 20] },
        { c: "Oc R 4s", r: 12, a: [20, 90] },
        { c: "Oc G 4s", r: 12, a: [270, 340] },
        { c: "Oc W 4s", a: [90, 270], x: 1 },
      ],
    });
    // the eye south of the light: bearing from the light 180°, from seaward 0° → the white sector
    expect(lightFacing(l.lights, 180)!.ch.colours[0]).toBe("W");
    // the eye south-west of the light: from seaward 45° → red
    expect(lightFacing(l.lights, 225)!.ch.colours[0]).toBe("R");
    // the eye south-east: from seaward 315° → green
    expect(lightFacing(l.lights, 135)!.ch.colours[0]).toBe("G");
    // the eye north of the light: from seaward 180° → obscured
    expect(lightFacing(l.lights, 0)).toBeNull();
  });

  test("a fixed light and a turning one of the same range (Saint-Mathieu): the turning one, a far stronger fixed one all the same", () => {
    const both = house({
      L: [
        { c: "F W", r: 28 },
        { c: "Fl W 15s", r: 28 },
      ],
    });
    for (let b = 0; b < 360; b += 30) expect(lightFacing(both.lights, b)!.ch.rotating).toBe(true);
    const aids = house({
      L: [
        { c: "F W", r: 25 },
        { c: "Fl R 4s", r: 5 },
      ],
    });
    expect(lightFacing(aids.lights, 0)!.ch.rotating).toBe(false);
  });
});

describe("lamps", () => {
  test("the bearing from the light to the eye", () => {
    const a = geodeticToCart(WGS84_A, WGS84_F, 48 * D, -5 * D, 0) as V3;
    const north = geodeticToCart(WGS84_A, WGS84_F, 48.1 * D, -5 * D, 0) as V3;
    const east = geodeticToCart(WGS84_A, WGS84_F, 48 * D, -4.9 * D, 0) as V3;
    expect(bearingTo(48, -5, a, north)).toBeCloseTo(0, 0);
    expect(bearingTo(48, -5, a, east)).toBeCloseTo(90, 0);
  });

  test("a lamp at its distance, its illuminance falling with the visibility; none beyond the horizon", () => {
    const l = house();
    // 10 km south of the light, at sea level
    const V = view(48 - 10_000 / 111_195, -5);
    const lamps = (vis: number) => lighthouseLamps([{ l, d: 10_000 }], V, { visibility: vis, t: 0, reach: 80_000 });
    const clear = lamps(40_000);
    expect(clear.length).toBe(1);
    expect(clear[0]!.distance).toBeGreaterThan(9_900);
    expect(clear[0]!.distance).toBeLessThan(10_100);
    // the same flash in fog: dimmer
    const lit = (x: ReturnType<typeof lamps>) => x[0]?.lux ?? 0;
    for (let t = 0; t < 5; t += 0.05) {
      const a = lighthouseLamps([{ l, d: 10_000 }], V, { visibility: 40_000, t, reach: 80_000 });
      const b = lighthouseLamps([{ l, d: 10_000 }], V, { visibility: 5_000, t, reach: 80_000 });
      if (lit(a) > 0) expect(lit(b)).toBeLessThan(lit(a));
    }
    // 60 km away from a 50 m light and a 2 m eye (geographic range ~ 30 km): culled
    const far = view(48 - 60_000 / 111_195, -5);
    expect(lighthouseLamps([{ l, d: 60_000 }], far, { visibility: 50_000, t: 0, reach: 80_000 }).length).toBe(0);
    // the same from 1 000 m up (its horizon ~120 km): seen
    const high = view(48 - 60_000 / 111_195, -5, 1000);
    expect(lighthouseLamps([{ l, d: 60_000 }], high, { visibility: 50_000, t: 0, reach: 80_000 }).length).toBe(1);
  });

  test("a disused lighthouse and one with no light give no lamp", () => {
    const V = view(48 - 5_000 / 111_195, -5);
    expect(lighthouseLamps([{ l: house({ d: 1 }), d: 5_000 }], V, { visibility: 20_000, t: 0, reach: 80_000 }).length).toBe(0);
    expect(lighthouseLamps([{ l: house({ L: undefined }), d: 5_000 }], V, { visibility: 20_000, t: 0, reach: 80_000 }).length).toBe(0);
  });

  test("a colour scaled to luminance 1", () => {
    const c = unitLuminance([1, 0.06, 0.03]);
    expect(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]).toBeCloseTo(1, 9);
  });
});

describe("tiles", () => {
  test("the tile of a place and the tiles about it", () => {
    expect(tileOf(48.4, -4.8)).toBe("t45_-5");
    expect(tileOf(-0.1, 179.9)).toBe("t-5_175");
    expect(tileOf(10, 180)).toBe("t10_-180");
    const k = tilesAbout(44.99, 4.99, 20_000);
    expect(k).toContain("t40_0");
    expect(k).toContain("t45_5");
  });

  test("a record without focal height: from its tower's, else assumed, said so", () => {
    expect(house({ f: undefined, h: 40 }).focal).toBeCloseTo(36, 6);
    expect(house({ f: undefined, h: undefined }).focalKnown).toBe(false);
  });

  // the shipped tiles (assets/lighthouses/v1, scripts/build-lighthouses.ts): every record valid, its notation readable
  test("the shipped tiles: valid records, readable lights, the index's counts", async () => {
    const dir = new URL("../assets/lighthouses/v1/", import.meta.url);
    const index: LighthouseIndex = await Bun.file(new URL("index.json", dir)).json();
    expect(index.attribution).toContain("OpenStreetMap");
    expect(index.license).toContain("odbl");
    let n = 0,
      lit = 0;
    const files = readdirSync(dir).filter((f) => /^t-?\d+_-?\d+\.json$/.test(f));
    expect(files.length).toBe(Object.keys(index.tiles).length);
    for (const f of files) {
      const { items } = (await Bun.file(new URL(f, dir)).json()) as { items: LighthouseRec[] };
      expect(items.length).toBe(index.tiles[f.replace(".json", "")]!);
      for (const r of items) {
        n++;
        expect(tileOf(r.la, r.lo)).toBe(f.replace(".json", ""));
        expect(r.s).toMatch(/^[ow][ow-][ow-][ow-]$/);
        for (const l of r.L ?? []) expect(characterOf(l.c, l.q)).not.toBeNull();
        if (readLighthouse(r).lit) lit++;
      }
    }
    expect(n).toBe(index.count);
    // (19 Dec 2026's build: 19 977 lighthouses, 11 904 lit — a rebuild may move them a little, not halve them)
    expect(n).toBeGreaterThan(15_000);
    expect(lit).toBeGreaterThan(9_000);
  });
});

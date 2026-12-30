import { expect, test } from "bun:test";
import { PbfWriter } from "pbf";
import { isFine, markFine } from "../src/system/earth-tiles";
import {
  beachTop,
  bedUnder,
  clearRidges,
  DEPTH_MARGIN,
  DEPTH_N,
  DEPTH_SIDE,
  depthGrid,
  fromLowWater,
  depthUrls,
  dryMask,
  floatTiff,
  inMediterranean,
  landOver,
  markDry,
  SEA_NOISE_M,
  shapeShore,
  toMeanSea,
  shoreChart,
  depthTiles,
  LastUsed,
} from "../src/system/shore-relief";
import { decodeTile } from "../src/system/tile-decode";
import { waterMask } from "../src/system/water-mask";

// The coast's own line and depths given to the relief (shore-relief.ts — PLAN-MER-PROCHE-AAA MP8). A pass teaches that a radar's walls over
// the sea go, its drowned islands come out, a survey's ground stays; without the step (`raw`) each witness fails.
const T = 256;
const zz = (n: number) => (n << 1) ^ (n >> 31);
type Feat = { props: Record<string, string>; box: [number, number, number, number] };
/** a vector tile (extent 4096) of rectangles x0, y0, x1, y1 */
function tile(layers: Record<string, Feat[]>): Uint8Array {
  const pbf = new PbfWriter();
  for (const [name, feats] of Object.entries(layers)) {
    const keys = [...new Set(feats.flatMap((f) => Object.keys(f.props)))],
      values = [...new Set(feats.flatMap((f) => Object.values(f.props)))];
    pbf.writeMessage(
      3,
      (_: null, p: PbfWriter) => {
        p.writeVarintField(15, 2);
        p.writeStringField(1, name);
        for (const { props, box } of feats)
          p.writeMessage(
            2,
            (_: null, f: PbfWriter) => {
              f.writePackedVarint(
                2,
                Object.entries(props).flatMap(([k, v]) => [keys.indexOf(k), values.indexOf(v)]),
              );
              f.writeVarintField(3, 3);
              const [x0, y0, x1, y1] = box;
              f.writePackedVarint(4, [9, zz(x0), zz(y0), (3 << 3) | 2, zz(x1 - x0), 0, 0, zz(y1 - y0), zz(x0 - x1), 0, 15]);
            },
            null,
          );
        for (const k of keys) p.writeStringField(3, k);
        for (const v of values) p.writeMessage(4, (_: null, q: PbfWriter) => q.writeStringField(1, v), null);
        p.writeVarintField(5, 4096);
      },
      null,
    );
  }
  return pbf.finish();
}
const WHOLE = { k: 0, x: 0, y: 0 };
/** the sea west of the middle, a beach 5 texels wide along it, the rest a town; 10 m a texel */
const COAST = tile({
  water: [
    { props: { class: "ocean" }, box: [-64, -64, 2048, 4160] },
    { props: { class: "lake" }, box: [3200, 3200, 3600, 3600] },
  ],
  landcover: [{ props: { class: "sand", subclass: "beach" }, box: [2048, -64, 2128, 4160] }],
});
const MPP = 10;
const shape = (h: Float32Array, depth: Float32Array | null = null, mvt = COAST) =>
  shapeShore(h, waterMask(mvt, MPP, WHOLE, false, true)!, shoreChart(mvt)!, WHOLE, MPP, depth, WHOLE);
const at = (x: number, y = 128) => y * T + x;

test("a radar's wall over the sea goes under it; the front row's height comes down to the beach, the town behind it kept", () => {
  const h = new Float32Array(T * T).fill(24);
  shape(h);
  for (const x of [0, 60, 120, 126, 127]) expect(h[at(x)]!).toBeLessThan(0);
  // (no wall left at the water's edge: 1 to 2 m of beach, its slope, then the town)
  expect(h[at(128)]!).toBeLessThan(1.6);
  expect(h[at(131)]!).toBeLessThan(3.5);
  for (let x = 129; x < 170; x++) expect(h[at(x)]!).toBeGreaterThanOrEqual(h[at(x - 1)]! - 1e-3);
  expect(h[at(200)]).toBe(24);
});

test("an island the radar drowned comes out; a polder far from the sea, a lake's bed and a cliff without a beach stay", () => {
  const h = new Float32Array(T * T).fill(-206);
  shape(h);
  expect(h[at(130)]!).toBeGreaterThan(0.7);
  expect(h[at(250)]!).toBeGreaterThan(0.7);
  // (the lake: 3200 … 3600 of 4096)
  expect(h[at(212, 212)]).toBe(-206);
  const low = new Float32Array(T * T).fill(-2.5);
  shape(low);
  expect(low[at(130)]!).toBeGreaterThan(0.7);
  expect(low[at(200)]).toBe(-2.5);
  const cliff = new Float32Array(T * T).fill(60);
  shape(cliff, null, tile({ water: [{ props: { class: "ocean" }, box: [-64, -64, 2048, 4160] }] }));
  expect(cliff[at(128)]).toBe(60);
  expect(cliff[at(127)]!).toBeLessThan(0);
});

test("a survey's breakwater, its land and its marks kept; the water's own surface in it is no floor (Nice's bay, 25 Nov 2026)", () => {
  const h = new Float32Array(T * T).fill(0.43);
  h[at(40, 40)] = 3.5;
  h[at(50, 50)] = 0.99 * SEA_NOISE_M;
  markFine(h, true);
  const town = h[at(200)]!;
  shape(h);
  expect(h[at(40, 40)]!).toBeCloseTo(3.5, 5);
  expect(h[at(60)]!).toBeLessThan(0);
  expect(h[at(50, 50)]!).toBeLessThan(0);
  expect(isFine(h[at(60)]!)).toBe(true);
  expect(h[at(200)]).toBe(town);
  const world = new Float32Array(T * T).fill(24);
  shape(world);
  for (const x of [60, 128, 131]) expect(isFine(world[at(x)]!)).toBe(false);
});

test("a survey's ridges over the sea go down with it; a tidal flat, a high rock and the land stay", () => {
  // (2 m a texel: a ridge 5 texels wide, 2.6 m high, out of the shore; a flat 60 wide at 2 m; a rock of 7 m)
  const sea = new Float32Array(T * T),
    h = new Float32Array(T * T);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      sea[at(x, y)] = x < 200 ? 1 : 0;
      h[at(x, y)] = x >= 200 ? 2.6 : y >= 20 && y < 25 ? 2.6 : y > 150 && y < 211 && x < 150 ? 2 : 0.2;
    }
  for (let y = 80; y < 84; y++) for (let x = 40; x < 44; x++) h[at(x, y)] = 7;
  markFine(h, true);
  expect(clearRidges(h, sea, 2)).toBeGreaterThan(900);
  expect(h[at(100, 22)]!).toBeLessThan(0.3);
  expect(h[at(80, 180)]!).toBeCloseTo(2, 4);
  expect(h[at(42, 82)]!).toBeCloseTo(7, 4);
  expect(h[at(230, 22)]!).toBeCloseTo(2.6, 4);
  expect(isFine(h[at(100, 22)]!)).toBe(true);
});

test("a survey's wide sheets over the sea go under it where the bed is measured deep, or where no tide bares a flat (Porquerolles, 29 Dec 2026)", () => {
  const grid = (deep: number) => {
    const v = new Float32Array(DEPTH_N * DEPTH_N).fill(deep);
    toMeanSea(v, 0);
    return v;
  };
  // (an « island » 300 m wide at 2.4 m, 400 to 700 m off the shore; a breakwater of 5 m; the land)
  const made = () => {
    const h = new Float32Array(T * T).fill(0.3);
    for (let y = 100; y < 130; y++) for (let x = 58; x < 88; x++) h[at(x, y)] = 2.4;
    h[at(40, 40)] = 5;
    for (let y = 0; y < T; y++) for (let x = 128; x < T; x++) h[at(x, y)] = 2.4;
    markFine(h, true);
    return h;
  };
  const run = (depth: Float32Array | null, tideless: boolean) => {
    const h = made();
    shapeShore(h, waterMask(COAST, MPP, WHOLE, false, true)!, shoreChart(COAST)!, WHOLE, MPP, depth, WHOLE, tideless);
    return h;
  };
  // the fault is there without what tells it: no measure, a sea with a tide — and a true flat, its bed measured near the surface, stays
  expect(run(null, false)[at(70, 115)]!).toBeCloseTo(2.4, 4);
  expect(run(grid(-0.5), false)[at(70, 115)]!).toBeCloseTo(2.4, 4);
  for (const h of [run(grid(-9), false), run(null, true)]) {
    expect(h[at(70, 115)]!).toBeLessThan(-1);
    expect(h[at(40, 40)]!).toBeCloseTo(5, 4);
    expect(h[at(200, 115)]!).toBeCloseTo(2.4, 4);
    expect(isFine(h[at(70, 115)]!)).toBe(true);
  }
});

test("a survey's low sheets over a sea without tide go under it though the bed is measured near the surface (Cavalière, 30 Dec 2026)", () => {
  const depth = new Float32Array(DEPTH_N * DEPTH_N).fill(-0.4);
  toMeanSea(depth, 0);
  const run = (sheet: number, tideless: boolean) => {
    const h = new Float32Array(T * T).fill(0.05);
    for (let y = 100; y < 130; y++) for (let x = 58; x < 88; x++) h[at(x, y)] = sheet;
    markFine(h, true);
    shapeShore(h, waterMask(COAST, MPP, WHOLE, false, true)!, shoreChart(COAST)!, WHOLE, MPP, depth, WHOLE, tideless);
    return h[at(70, 115)]!;
  };
  // (0.3 to 0.6 m over the sea, less than a metre from the bed as measured: taken for the bed itself, dry banks stood in the bay)
  for (const sheet of [0.35, 0.5, 0.58]) expect(run(sheet, true)).toBeLessThan(-0.2);
  // the bed itself, where a survey has it: under the water, kept
  expect(run(-0.9, true)).toBeCloseTo(-0.9, 4);
  // a sea with a tide: a flat it bares, kept
  expect(run(0.5, false)).toBeCloseTo(0.5, 4);
});

test("where a tide runs, a survey's ground over the sea is kept as before Cavalière's rule: every height, every bed", () => {
  // (the Mont-Saint-Michel, Saint-Malo, the North Sea; Cavalière and Porquerolles the witness)
  const rad = (d: number) => (d * Math.PI) / 180;
  for (const [lat, lon] of [
    [48.636, -1.511],
    [48.65, -2.03],
    [53.4, 5.4],
  ] as const)
    expect(inMediterranean(rad(lat), rad(lon))).toBe(false);
  for (const [lat, lon] of [
    [43.1495, 6.4318],
    [43.0068, 6.2272],
  ] as const)
    expect(inMediterranean(rad(lat), rad(lon))).toBe(true);
  const sea = waterMask(COAST, MPP, WHOLE, false, true)!,
    chart = shoreChart(COAST)!;
  // (a height a texel, −3 to 3 m over the sea, thirty metres off and more)
  const rows = Array.from({ length: 61 }, (_, k) => (k - 30) / 10);
  let kept = 0,
    away = 0;
  for (const bed of [-0.2, -0.4, -0.8, -1.4]) {
    const depth = new Float32Array(DEPTH_N * DEPTH_N).fill(bed);
    const run = (tideless: boolean) => {
      const h = new Float32Array(T * T).fill(0.05);
      for (const [k, was] of rows.entries()) for (let x = 58; x < 88; x++) h[at(x, 90 + k)] = was;
      markFine(h, true);
      const had = h.slice();
      shapeShore(h, sea, chart, WHOLE, MPP, depth, WHOLE, tideless);
      return rows.map((was, k) => ({ was, stays: h[at(70, 90 + k)] === had[at(70, 90 + k)] }));
    };
    // (the rule until then: over the noise of the sea, or less than a metre from the bed; within 0.3 m of the sea it is the sea's own)
    for (const { was, stays } of run(false)) {
      const near = Math.abs(was - bed);
      if (Math.abs(near - 1) < 0.05 || Math.abs(was) < 0.31 || Math.abs(was - SEA_NOISE_M) < 0.05) continue;
      expect(stays, `${was} m over a bed at ${bed}`).toBe(was > SEA_NOISE_M || near < 1);
      if (stays) kept++;
    }
    for (const { was, stays } of run(true)) if (was > 0.3 && !stays) away++;
  }
  expect(kept).toBeGreaterThan(100);
  expect(away, "the Mediterranean's: under the water").toBeGreaterThan(100);
});

test("the measured depths offshore, a slope to them from the shore; where the grid says land, a gentle bed", () => {
  const w = DEPTH_N;
  // (30 m deep west of the tile's quarter, the grid's land from there: it knows no better than its 150 m)
  const v = new Float32Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) v[j * w + i] = i < 33 ? -30 : 12;
  toMeanSea(v, 0);
  const h = new Float32Array(T * T).fill(24);
  shape(h, v);
  expect(h[at(20)]).toBeCloseTo(-30, 3);
  expect(h[at(100)]!).toBeLessThan(-3.9);
  expect(h[at(100)]!).toBeGreaterThan(-5);
  expect(h[at(127)]!).toBeGreaterThan(-4.5);
  // (an unknown is no depth)
  const none = new Float32Array(T * T).fill(24);
  shape(
    none,
    v.map(() => Number.NaN),
  );
  expect(none[at(20)]!).toBeGreaterThan(-5);
});

test("the same bed on both sides of two tiles' edge", () => {
  // (the tile's two halves as two tiles a level finer)
  const w = DEPTH_N,
    v = Float32Array.from({ length: w * w }, (_, c) => -5 - 0.2 * (c % w) - 0.1 * Math.floor(c / w));
  const run = (x: number) => {
    const h = new Float32Array(T * T).fill(24),
      sub = { k: 1, x, y: 0 };
    shapeShore(h, waterMask(COAST, MPP / 2, sub, false, true)!, shoreChart(COAST)!, sub, MPP / 2, v, sub);
    return h;
  };
  // (the first's bottom row against the second's top one, a texel apart: no step past the slope's)
  const a = run(0);
  const sub = { k: 1, x: 0, y: 1 };
  const b = new Float32Array(T * T).fill(24);
  shapeShore(b, waterMask(COAST, MPP / 2, sub, false, true)!, shoreChart(COAST)!, sub, MPP / 2, v, sub);
  for (const x of [10, 100, 200, 240]) expect(Math.abs(a[at(x, 255)]! - b[at(x, 0)]!)).toBeLessThan(0.1);
});

test("dry is what the map has dry, whatever its height: a polder is, a lake and the sea are not", () => {
  const dry = dryMask(waterMask(COAST, MPP, WHOLE, false, true)!, shoreChart(COAST)!, WHOLE, MPP);
  const is = (x: number, y = 128) => ((dry[at(x, y) >> 3]! >> (at(x, y) & 7)) & 1) === 1;
  // (by the water its own height tells: 10 m a texel, the shore at 128)
  expect([is(20), is(126), is(129), is(133), is(200), is(212, 212)]).toEqual([false, false, false, true, true, false]);
  // (the lake, in the second half: an inland water; neither the sea nor the land is)
  const lake = (x: number, y = 128) => ((dry[(T * T) / 8 + (at(x, y) >> 3)]! >> (at(x, y) & 7)) & 1) === 1;
  expect([lake(20), lake(200), lake(212, 212)]).toEqual([false, false, true]);
  // (written in the heights, the survey's mark kept, none moved by a hair)
  const h = new Float32Array(T * T).fill(-2.5);
  markFine(h, true);
  markDry(h, dry);
  const bits = new Uint32Array(h.buffer);
  expect([bits[at(200)]! & 3, bits[at(20)]! & 3]).toEqual([3, 1]);
  expect(h[at(200)]!).toBeCloseTo(-2.5, 5);
});

test("the decode worker's step: a coast's tile, and one inland whose fields lie under the sea's level", async () => {
  const ask = (mvt: Uint8Array, name: string) =>
    decodeTile({
      id: 0,
      op: "shore",
      heights: new Float32Array(T * T).fill(-2.5),
      mvt: mvt.slice().buffer as ArrayBuffer,
      z: 13,
      y: 2700,
      sub: WHOLE,
      shore: { mvt: name, x: 4000, depth: null },
    });
  const coast = await ask(COAST, "a"),
    inland = await ask(tile({ water: [{ props: { class: "lake" }, box: [0, 0, 64, 64] }] }), "b");
  expect([coast.sea, inland.sea]).toEqual([true, false]);
  const bit = (h: Float32Array, c: number) => (new Uint32Array(h.buffer)[c]! >> 1) & 1;
  expect([bit(coast.heights!, at(20)), bit(coast.heights!, at(200)), bit(inland.heights!, at(20))]).toEqual([0, 1, 1]);
  expect(inland.heights![at(20)]!).toBeCloseTo(-2.5, 5);
  // (dry all over; its lake is not told apart: no sea to keep it from)
  expect(inland.dry!.every((b, c) => b === (c < (T * T) / 8 ? 255 : 0))).toBe(true);
});

test("no sea, no chart; the rules' own bounds", () => {
  expect(shoreChart(tile({ water: [{ props: { class: "lake" }, box: [0, 0, 4096, 4096] }] }))).toBeNull();
  expect(shoreChart(tile({}))).toBeNull();
  expect(bedUnder(0, -30)).toBeCloseTo(-0.3, 6);
  expect(bedUnder(1000, -30)).toBe(-30);
  // (a flat the tide bares, far enough from the land to be no mixed cell; nothing told: a gentle bed; a lagoon's own metre of water)
  expect(bedUnder(1000, 2.5)).toBe(2.5);
  expect(bedUnder(40, 2.5)).toBeLessThan(-0.3);
  expect(bedUnder(1000, 0)).toBeCloseTo(-4.3, 6);
  expect(bedUnder(1000, -1.2)).toBeCloseTo(-1.2, 6);
  expect(bedUnder(1000, Number.NaN)).toBeCloseTo(-4.3, 6);
  for (let d = 1; d < 400; d++) expect(bedUnder(d, -12)).toBeLessThanOrEqual(bedUnder(d - 1, -12));
  expect(landOver(1000, -3)).toBe(-3);
  expect(landOver(20, 5)).toBe(5);
  expect(beachTop(30, 200)).toBe(Number.POSITIVE_INFINITY);
});

/** a float TIFF as the services write them: in strips or in tiles, tied to a place in degrees or not (west, north, a cell's sides) */
function tiff(
  w: number,
  h: number,
  value: (x: number, y: number) => number,
  tiled: boolean,
  place?: [number, number, number, number],
  le = true,
) {
  const tw = tiled ? 16 : w,
    th = tiled ? 16 : 2;
  const across = Math.ceil(w / tw),
    count = across * Math.ceil(h / th);
  const entries: [number, 3 | 4 | 12, number[]][] = [
    [256, 3, [w]],
    [257, 3, [h]],
    [258, 3, [32]],
    [259, 3, [1]],
    [277, 3, [1]],
    [339, 3, [3]],
  ];
  if (place && !le) entries.push([34264, 12, [place[2], 0, 0, place[0], 0, -place[3], 0, place[1], 0, 0, 0, 0, 0, 0, 0, 1]]);
  else if (place) entries.push([33550, 12, [place[2], place[3], 0]], [33922, 12, [0, 0, 0, place[0], place[1], 0]]);
  const size = { 3: 2, 4: 4, 12: 8 };
  let head = 8 + 2 + 12 * (entries.length + (tiled ? 3 : 2)) + 4;
  const data = head + 4 * count + 160;
  const at = Array.from({ length: count }, (_, k) => data + k * tw * th * 4);
  if (tiled) entries.push([322, 3, [tw]], [323, 3, [th]], [324, 4, at]);
  else entries.push([273, 4, at], [278, 3, [th]]);
  const b = new ArrayBuffer(data + count * tw * th * 4),
    d = new DataView(b);
  d.setUint16(0, le ? 0x4949 : 0x4d4d);
  d.setUint16(2, 42, le);
  d.setUint32(4, 8, le);
  d.setUint16(8, entries.length, le);
  for (const [i, [tag, type, vals]] of entries.entries()) {
    const e = 10 + 12 * i;
    d.setUint16(e, tag, le);
    d.setUint16(e + 2, type, le);
    d.setUint32(e + 4, vals.length, le);
    let p = e + 8;
    if (vals.length * size[type] > 4) {
      d.setUint32(p, head, le);
      p = head;
      head += vals.length * size[type];
    }
    for (const [k, v] of vals.entries())
      if (type === 3) d.setUint16(p + 2 * k, v, le);
      else if (type === 4) d.setUint32(p + 4 * k, v, le);
      else d.setFloat64(p + 8 * k, v, le);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      d.setFloat32(at[Math.floor(y / th) * across + Math.floor(x / tw)]! + 4 * ((y % th) * tw + (x % tw)), value(x, y), le);
  return b;
}

test("a depths' file read, in strips and in tiles; anything else refused", () => {
  for (const [tiled, le] of [
    [false, true],
    [true, true],
    [true, false],
  ] as const) {
    const r = floatTiff(tiff(20, 18, (x, y) => y * 100 + x, tiled, undefined, le))!;
    expect([r.w, r.h, r.place]).toEqual([20, 18, null]);
    expect(Array.from(r.v)).toEqual(Array.from({ length: 360 }, (_, c) => Math.floor(c / 20) * 100 + (c % 20)));
  }
  expect(floatTiff(new TextEncoder().encode("<html>busy</html>").buffer as ArrayBuffer)).toBeNull();
  expect(floatTiff(tiff(20, 18, () => 0, true).slice(0, 60))).toBeNull();
});

test("the depths at their place: EMODnet's degrees brought to the tile's own pixels, its holes unknown, NOAA's as asked", () => {
  // (12/2121/1493 holds 43.1°…, 6.4…6.5° E: heights that say where they are)
  const [z, x, y] = [12, 2121, 1500];
  const lonOf = (u: number) => ((x + u) / 2 ** z) * 360 - 180,
    latOf = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + v)) / 2 ** z))) * 180) / Math.PI;
  const step = 1 / 960,
    west = Math.floor(lonOf(0) / step - 2) * step,
    north = Math.ceil(latOf(0) / step + 2) * step;
  const f = (lon: number, lat: number) => -10 - 100 * (lon - west) - 300 * (north - lat);
  for (const le of [true, false]) {
    const file = tiff(
      96,
      80,
      (i, j) => (i > 60 ? -99999 : f(west + (i + 0.5) * step, north - (j + 0.5) * step)),
      true,
      [west, north, step, step],
      le,
    );
    const g = depthGrid(file, z, x, y)!;
    for (const [i, j] of [
      [1, 1],
      [40, 90],
      [70, 128],
    ] as const) {
      const u = (i - DEPTH_MARGIN + 0.5) / DEPTH_SIDE,
        v = (j - DEPTH_MARGIN + 0.5) / DEPTH_SIDE;
      expect(g[j * DEPTH_N + i]!).toBeCloseTo(f(lonOf(u), latOf(v)), 2);
    }
    expect(g[60 * DEPTH_N + 128]).toBeNaN();
  }
  const own = depthGrid(
    tiff(DEPTH_N, DEPTH_N, (i, j) => -i - j / 1000, false),
    z,
    x,
    y,
  )!;
  expect(own[3 * DEPTH_N + 7]!).toBeCloseTo(-7.003, 4);
  expect(
    depthGrid(
      tiff(DEPTH_N, DEPTH_N, () => -3.4e38, false),
      z,
      x,
      y,
    ),
  ).toBeNull();
  expect(
    depthGrid(
      tiff(20, 20, () => -5, false),
      z,
      x,
      y,
    ),
  ).toBeNull();
  // (Europe asks EMODnet first, the rest of the world NOAA alone)
  expect(depthUrls(z, x, y).map((u) => new URL(u).hostname)).toEqual(["ows.emodnet-bathymetry.eu", "gis.ngdc.noaa.gov"]);
  expect(depthUrls(12, 1556, 2318).map((u) => new URL(u).hostname)).toEqual(["gis.ngdc.noaa.gov"]);
});

test("EMODnet's heights count from the lowest water: brought to the mean sea, its flats kept, the land its cells mix in told as nothing", () => {
  const [first, other] = depthUrls(12, 2030, 1410);
  expect(fromLowWater(first!)).toBe(true);
  expect(fromLowWater(other!)).toBe(false);
  // (off the Mont-Saint-Michel, the tide 6.6 m either way: a marsh at the highest water, a flat, a channel, the cliffs)
  const bay = new Float32Array([13, 7.5, 4.5, -3, 55, Number.NaN]);
  toMeanSea(bay, 6.6);
  expect([...bay].map((h) => +h.toFixed(1))).toEqual([6.4, 0.9, -2.1, -9.6, 0, Number.NaN]);
  // (the Mediterranean: what stands over the water is the shore's, no flat)
  const beach = new Float32Array([0.5, -0.4, -8]);
  toMeanSea(beach, 0.2);
  expect([...beach].map((h) => +h.toFixed(1))).toEqual([0, -0.6, -8.2]);
});

test("the depths of the shore one is at outlast those a far relief asks for (Porquerolles, 30 Dec 2026)", () => {
  const here = depthTiles((43.01206 * Math.PI) / 180, (6.23107 * Math.PI) / 180, 1200);
  expect(here.length).toBeGreaterThan(0);
  expect(here.length).toBeLessThan(5);
  const kept = new LastUsed<number>(64);
  for (const k of here) kept.set(k, 1);
  kept.hold(here);
  let gone: string[] = [];
  for (let i = 0; i < 500; i++) gone = gone.concat(kept.set(`12/${i}/0`, i));
  for (const k of here) expect(kept.get(k)).toBe(1);
  expect(gone.length).toBe(500 + here.length - 64);
  // (what is used stays, what is left goes first)
  const two = new LastUsed<string>(2);
  two.set("a", "a");
  two.set("b", "b");
  two.get("a");
  expect(two.set("c", "c")).toEqual(["b"]);
  // (nothing held, nothing used, as it was: the shore's are the first to go)
  const was = new LastUsed<number>(64);
  for (const k of here) was.set(k, 1);
  const lost = Array.from({ length: 64 }, (_, i) => was.set(`12/${i}/0`, i)).flat();
  expect(lost).toEqual(here);
});

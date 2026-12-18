import { expect, test } from "bun:test";
import {
  curvatureRadius,
  SCAN_FLAGS,
  SCAN_FLOATS,
  SCAN_HORIZON_K,
  scanHeldRadius,
  scanInputs,
  scanModeIndex,
  scanReach,
  scanStart,
  scanWaveRadius,
} from "../src/scanner/pass";
import {
  buildLoadMap,
  LOAD_FRESH_MS,
  LOAD_LEVEL_FLOATS,
  LOAD_MAP_ROWS,
  LOAD_MAP_W,
  LOAD_STATE,
  type LoadLevel,
} from "../src/scanner/load-map";
import { SCAN_MODES, Scanner } from "../src/scanner/state";
import { WGS84_A, WGS84_F } from "../src/system/ellipsoid";

// PLAN-SCANNER-AAA SC1 — the scanner pass's inputs (scanner/pass.ts): the pulse's reach and law, the curvature, the uniform's layout
// as shaders/scanner.wgsl reads it.

test("the reach: the horizon from the eye's height (10 % past it), 3 km at least, 6 000 km at most", () => {
  const R = 6.371e6;
  expect(scanReach(0, R)).toBeCloseTo(scanReach(2, R), 9); // (the eye 2 m up at least: a man's horizon, 5.5 km)
  expect(scanReach(0, 1000)).toBe(3000);
  expect(scanReach(1000, R)).toBeCloseTo(1.1 * Math.sqrt(2 * R * 1000 + 1e6), 6);
  expect(scanReach(1e7, R)).toBe(6e6);
  expect(scanStart(0)).toBe(15);
  expect(scanStart(1000)).toBe(500);
});

test("the pulse's front: from r0 to the horizon by SCAN_HORIZON_K, growing as a power, then on over the sky; width ≥ 4 m, 3 %", () => {
  const r0 = 50;
  const reach = 120_000;
  expect(scanWaveRadius(0, r0, reach).R).toBeCloseTo(r0, 9);
  expect(scanWaveRadius(SCAN_HORIZON_K, r0, reach).R).toBeCloseTo(reach, 6);
  expect(scanWaveRadius(1, r0, reach).R).toBeCloseTo(2 * reach, 6);
  // (monotonic, and a power: the half-way point is the geometric mean's side of linear — far below reach / 2)
  let last = 0;
  for (let k = 0; k <= 1.0001; k += 0.01) {
    const { R, width } = scanWaveRadius(k, r0, reach);
    expect(R).toBeGreaterThanOrEqual(last);
    expect(width).toBeCloseTo(Math.max(4, 0.03 * R), 9);
    last = R;
  }
  expect(scanWaveRadius(SCAN_HORIZON_K / 2, r0, reach).R).toBeLessThan(reach / 4);
  // (out of range: clamped)
  expect(scanWaveRadius(-1, r0, reach).R).toBeCloseTo(r0, 9);
  expect(scanWaveRadius(2, r0, reach).R).toBeCloseTo(2 * reach, 6);
  // (the held scan's front: the same law while easing in, past everything once held)
  expect(scanHeldRadius(0.3, r0, reach)).toBeCloseTo(scanWaveRadius(0.3, r0, reach).R, 9);
  expect(scanHeldRadius(1, r0, reach)).toBe(3 * reach);
});

test("the radius of curvature: Gauss's √(MN) — the equator's √(a·b²/a…), the pole's a²/b; a sphere its radius", () => {
  const a = WGS84_A;
  const b = a * (1 - WGS84_F);
  expect(curvatureRadius(a, WGS84_F, 0)).toBeCloseTo(Math.sqrt(((b * b) / a) * a), 3);
  expect(curvatureRadius(a, WGS84_F, Math.PI / 2)).toBeCloseTo((a * a) / b, 3);
  expect(curvatureRadius(1737e3, 0, 0.7)).toBe(1737e3);
});

test("the uniform: 11 vec4 in shaders/scanner.wgsl's order — the pulse, the held scan, the eye, the up, the depth, the flags", () => {
  const sc = new Scanner();
  sc.pulse(0, "topo");
  sc.hold(0, true, "ident");
  const view = sc.view(SCAN_HORIZON_K * 3600);
  const f = scanInputs({
    view,
    eye: { height: 1200, agl: 800, up: [0, 0.6, 0.8], radius: 6.38e6 },
    craft: 1150,
    intensity: 0.8,
    depthW: 1920,
    depthH: 1080,
    mPerM: 1476.625,
    flags: SCAN_FLAGS.raster | SCAN_FLAGS.taws,
    time: 5000,
    frame: 42,
  });
  expect(f.length).toBe(SCAN_FLOATS);
  const reach = scanReach(800, 6.38e6);
  const w = scanWaveRadius(view.wave!.k, scanStart(800), reach);
  expect(f[0]).toBeCloseTo(w.R, 0);
  expect(f[1]).toBeCloseTo(w.width, 2);
  expect(f[2]).toBeCloseTo(view.wave!.k, 6);
  expect(f[3]).toBe(scanModeIndex("topo")); // (the pulse keeps the mode it left in; the held scan took "ident")
  expect(f[4]).toBeCloseTo(view.held, 6);
  expect(f[5]).toBe(2); // (on)
  expect(f[6]).toBe(scanModeIndex("ident"));
  expect(f[7]).toBeCloseTo(0.8, 6);
  expect([f[8], f[9], f[11]]).toEqual([1200, 1150, Math.fround(reach)]);
  expect(f[10]).toBeCloseTo(6.38e6, -1);
  expect([f[12], f[13], f[14]].map((x) => Math.round(x! * 10) / 10)).toEqual([0, 0.6, 0.8]);
  expect([f[16], f[17], f[19]]).toEqual([1920, 1080, SCAN_FLAGS.raster | SCAN_FLAGS.taws]);
  expect(f[40]).toBe(5000 % 4096);
  // (the modes' indices are the shader's MODE_*)
  expect(SCAN_MODES.map(scanModeIndex)).toEqual([0, 1, 2, 3, 4]);
  // (no pulse, no eye: the pulse's k and mode < 0; the craft's height the eye's; the intensity bounded)
  const g = scanInputs({
    view: new Scanner().view(0),
    eye: null,
    craft: null,
    intensity: 5,
    depthW: 0,
    depthH: 0,
    mPerM: 1,
    flags: 0,
    time: 0,
    frame: 0,
  });
  expect(g[2]).toBe(-1);
  expect(g[3]).toBe(-1);
  expect(g[7]).toBe(1);
  expect(g[9]).toBe(0);
});

test("the uniform's load counts and ground: slot 5 the load map's levels and tiles waiting, in flight, failed; slot 10 w the ground MSL under the eye", () => {
  const f = scanInputs({
    view: new Scanner().view(0),
    eye: { height: 1200, agl: 800, up: [0, 0, 1], radius: 6.38e6 },
    craft: null,
    intensity: 1,
    depthW: 1,
    depthH: 1,
    mPerM: 1,
    flags: 0,
    time: 0,
    frame: 0,
    load: { levels: 7, waiting: 3, inFlight: 2, failed: 1 },
    kernel: 4,
  });
  expect([f[20], f[21], f[22], f[23], f[24]]).toEqual([7, 3, 2, 1, 4]);
  expect(f[43]).toBe(400);
  // (an eye under the ground's datum — a negative AGL: the ground is the eye's own height)
  const g = scanInputs({
    view: new Scanner().view(0),
    eye: { height: 50, agl: -3, up: [0, 0, 1], radius: 6.38e6 },
    craft: null,
    intensity: 1,
    depthW: 1,
    depthH: 1,
    mPerM: 1,
    flags: 0,
    time: 0,
    frame: 0,
  });
  expect(g[43]).toBe(50);
});

test("the load map: finest level first in each kind (relief before orthophotos), a texel a tile, its state × 32, its table row", () => {
  const coarse: LoadLevel = {
    kind: 0,
    z: 10,
    x0: 5,
    y0: 6,
    w: 2,
    h: 2,
    n: 1024,
    states: [LOAD_STATE.fine, LOAD_STATE.coarse, LOAD_STATE.waiting, LOAD_STATE.failed],
  };
  const fine: LoadLevel = {
    kind: 0,
    z: 12,
    x0: 4094,
    y0: 30,
    w: 3,
    h: 1,
    n: 4096,
    states: [LOAD_STATE.inFlight, LOAD_STATE.fine, LOAD_STATE.none],
  };
  const ortho: LoadLevel = { kind: 1, z: 14, x0: 1, y0: 2, w: 1, h: 1, n: 16384, states: [LOAD_STATE.fine] };
  const seen = new Map<string, number>();
  const m = buildLoadMap([ortho, coarse, fine], 1000, seen);
  expect(m.count).toBe(3);
  const row = (r: number) => Array.from(m.table.subarray(r * LOAD_LEVEL_FLOATS, (r + 1) * LOAD_LEVEL_FLOATS));
  expect(row(0)).toEqual([12, 4094, 30, 3, 1, 4096, 0, 0]);
  expect(row(1)).toEqual([10, 5, 6, 2, 2, 1024, 0, 1]);
  expect(row(2)).toEqual([14, 1, 2, 1, 1, 16384, 1, 2]);
  const texel = (r: number, i: number) => m.texels[(r * LOAD_MAP_W + i) * 4];
  expect([texel(0, 0), texel(0, 1), texel(0, 2)]).toEqual([3 * 32, 5 * 32, 1 * 32]);
  expect([texel(1, 0), texel(1, 1), texel(1, 2), texel(1, 3)]).toEqual([5 * 32, 4 * 32, 2 * 32, 6 * 32]);
  expect(m.counts).toEqual({ none: 1, waiting: 1, inFlight: 1, coarse: 1, fine: 3, failed: 1 });
  // (a window too big for a row, or empty, left out; more levels than rows cut at LOAD_MAP_ROWS)
  const big: LoadLevel = { kind: 0, z: 9, x0: 0, y0: 0, w: 17, h: 17, n: 512, states: [] };
  const many = Array.from(
    { length: LOAD_MAP_ROWS + 4 },
    (_, z): LoadLevel => ({ kind: 0, z, x0: 0, y0: 0, w: 1, h: 1, n: 2 ** z, states: [1] }),
  );
  expect(buildLoadMap([big, { ...big, w: 0 }], 0, new Map()).count).toBe(0);
  expect(buildLoadMap(many, 0, new Map()).count).toBe(LOAD_MAP_ROWS);
});

test("the load map's freshness: tiles in at a scan's start do not shine; one come in after shines 1 → 0 over LOAD_FRESH_MS; one gone and back shines again", () => {
  const L = (s: number): LoadLevel => ({ kind: 0, z: 3, x0: 7, y0: 1, w: 2, h: 1, n: 8, states: [LOAD_STATE.fine, s] });
  const fresh = (m: ReturnType<typeof buildLoadMap>, i: number) => m.texels[i * 4 + 1]! / 255;
  const seen = new Map<string, number>();
  let m = buildLoadMap([L(LOAD_STATE.inFlight)], 0, seen);
  expect(fresh(m, 0)).toBe(0); // (in at the start: not news)
  m = buildLoadMap([L(LOAD_STATE.fine)], 100, seen);
  expect(fresh(m, 1)).toBe(1); // (come in now)
  m = buildLoadMap([L(LOAD_STATE.fine)], 100 + LOAD_FRESH_MS / 2, seen);
  expect(fresh(m, 1)).toBeCloseTo(0.5, 1);
  m = buildLoadMap([L(LOAD_STATE.fine)], 100 + LOAD_FRESH_MS, seen);
  expect(fresh(m, 1)).toBe(0);
  // (x wraps: the second tile is x = 0 at z 3)
  expect(seen.has("0/3/0/1")).toBe(true);
  m = buildLoadMap([L(LOAD_STATE.waiting)], 5000, seen);
  expect(seen.has("0/3/0/1")).toBe(false);
  m = buildLoadMap([L(LOAD_STATE.fine)], 5100, seen);
  expect(fresh(m, 1)).toBe(1);
  // (a state the map does not know is not counted)
  expect(buildLoadMap([{ ...L(0), states: [0, 0] }], 0, new Map()).counts.fine).toBe(0);
});

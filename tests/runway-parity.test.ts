import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { geodeticNormal, geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { gradeAt, levelOver } from "../src/game/runway-grade";
import { EARTH_RUNWAYS, gradedGrounds, runwayFrame, runwayGrade, runwayWeight, setWorldRunways } from "../src/game/sites";
import { liteTilesShader } from "../src/system/lite-tiles";

// CPU boundary cases in physical WGS84 metres. GPU numerical parity runs in ellipsoid.e2e.test.ts.

test("runwayWeight: graded on the strip, faded off it, nothing far away", () => {
  // (Edwards: a real airfield since 2 Nov 2026 — 05R/23L, 5 120 m × 91 m, landed on 23L —: graded as a world runway, its own
  // width and 80 m beside it, its strip and its own width and 100 m levelled, no made-up apron)
  const r = EARTH_RUNWAYS.find((x) => x.site.name.startsWith("Edwards"))!;
  const L = r.len,
    hw = r.halfWidth;
  expect(L).toBe(5120);
  expect(hw).toBe(45.5);
  const at = (a: number, c: number): [number, number, number] => {
    return geodeticNormal(WGS84_A, WGS84_F, r.origin.map((v, i) => v + a * r.along[i]! + c * r.across[i]!) as [number, number, number]);
  };
  expect(runwayWeight(at(1000, 0))).toBeCloseTo(1, 6);
  expect(runwayWeight(at(-2500, 40))).toBeCloseTo(1, 6);
  // (beside it: the clear zone to its width and 80 m, the level to its width and 100 m, eased over 200)
  expect(runwayWeight(at(1000, hw + 79))).toBeCloseTo(1, 6);
  expect(runwayWeight(at(1000, hw + 100))).toBeCloseTo(1, 6);
  expect(runwayWeight(at(1000, hw + 200))).toBeCloseTo(0.5, 2);
  // (graded 3 km past the far end too: the clear zone of the runway landed the other way — W4)
  expect(runwayWeight(at(L + 150, 0))).toBeCloseTo(1, 6);
  expect(runwayWeight(at(L + 3150, 0))).toBeCloseTo(0.5, 2);
  expect(runwayWeight(at(1000, hw + 320))).toBeCloseTo(0, 6);
  expect(runwayWeight(at(20000, 0))).toBe(0);
});

test("runwayGrade: the airfield brought to its runway's level, eased back to the relief", () => {
  for (const r of EARTH_RUNWAYS) {
    const L = r.len,
      hw = r.halfWidth;
    const at = (a: number, c: number): [number, number, number] =>
      geodeticNormal(WGS84_A, WGS84_F, r.origin.map((v, i) => v + a * r.along[i]! + c * r.across[i]!) as [number, number, number]);
    expect(r.elev).toBe(r.site.elev!);
    // (the strip, its ends' 300 m, its own width and 100 m beside it: level)
    for (const [a, c] of [
      [0, 0],
      [L / 2, 0],
      [L, 0],
      [-300, 0],
      [L + 300, 0],
      [L / 2, -(hw + 100)],
      [L / 2, hw + 100],
    ] as const) {
      const g = runwayGrade(at(a, c));
      expect(g.level).toBeCloseTo(1, 6);
      expect(g.elev).toBe(r.elev);
      expect(g.flat).toBeCloseTo(1, 6);
    }
    // (eased back: half way down the embankment, then the relief)
    expect(runwayGrade(at(-600, 0)).level).toBeCloseTo(0.5, 2);
    expect(runwayGrade(at(L + 600, 0)).level).toBeCloseTo(0.5, 2);
    expect(runwayGrade(at(L / 2, hw + 200)).level).toBeCloseTo(0.5, 2);
    expect(runwayGrade(at(-950, 0)).level).toBe(0);
    expect(runwayGrade(at(L / 2, hw + 330)).level).toBe(0);
  }
});

test("a world runway (OurAirports' — PLAN-RADAR-AAA RD13): levelled as the sites' are, to its own length and width", () => {
  // (a 2 400 m × 45 m paved runway, lit: its strip and 300 m past its ends level, its width and 100 m beside, eased over 200)
  const r = runwayFrame(
    { body: "earth", name: "LFOB 13", lat: 49.46, lon: 2.1, runway: true, rwy: 130, icao: "LFOB", elev: 109, len: 2400 },
    2400,
    22.5,
    16 | 32,
  );
  r.world = { field: "LFOB", measuring: false };
  setWorldRunways([r]);
  try {
    const at = (a: number, c: number): [number, number, number] =>
      geodeticNormal(WGS84_A, WGS84_F, r.origin.map((v, i) => v + a * r.along[i]! + c * r.across[i]!) as [number, number, number]);
    for (const [a, c] of [
      [0, 0],
      [1200, 0],
      [2400, 0],
      [-300, 0],
      [2700, 0],
      [1200, 120],
    ] as const) {
      const g = runwayGrade(at(a, c));
      expect(g.level).toBeCloseTo(1, 6);
      expect(g.elev).toBe(109);
    }
    // (beside it, its own width and 100 m — not the sites' 320 m of made-up apron: the town's houses kept)
    expect(runwayGrade(at(1200, 222.5)).level).toBeCloseTo(0.5, 2);
    expect(runwayGrade(at(1200, 330)).level).toBe(0);
    // (its length's: the far end's ease at 2 400 + 300 + 300)
    expect(runwayGrade(at(3000, 0)).level).toBeCloseTo(0.5, 2);
    // (measured: left out of the grading meanwhile)
    r.world.measuring = true;
    expect(runwayGrade(at(1200, 0)).level).toBe(0);
  } finally {
    setWorldRunways([]);
  }
});

test("runwayGrade: the near runways' list (T8c) gives the full scan's answers, after a jump and after the runways change", () => {
  // (the full scan as it was before the near lists: every runway tested)
  const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const reference = (q: [number, number, number]) => {
    const point = geodeticToCart(WGS84_A, WGS84_F, Math.atan2(q[2], Math.hypot(q[0], q[1])), Math.atan2(q[1], q[0]), 0);
    const g = { flat: 0, level: 0, elev: 0, cut: 0, past: 0 };
    // (the launch pads grade their ground as a strip does)
    for (const r of gradedGrounds()) {
      if (r.world?.measuring) continue;
      const d = point.map((v, i) => v - r.origin[i]!);
      const cut = r.len + 19655;
      if (Math.abs(d[0]!) > cut || Math.abs(d[1]!) > cut || Math.abs(d[2]!) > cut || Math.hypot(...d) > cut) continue;
      const a = d[0]! * r.along[0] + d[1]! * r.along[1] + d[2]! * r.along[2];
      const c = Math.abs(d[0]! * r.across[0] + d[1]! * r.across[1] + d[2]! * r.across[2]);
      const wa = a < -3000 ? Math.max(0, 1 + (a + 3000) / 300) : a > r.len + 3000 ? Math.max(0, 1 - (a - r.len - 3000) / 300) : 1;
      const world = (r.flags & 16) !== 0;
      const side = world ? r.halfWidth + 80 : 280;
      const wc = c < side ? 1 : Math.max(0, 1 - (c - side) / 60);
      const out = Math.max(-300 - a, a - r.len - 300, 0);
      const la = 1 - ease(out / 600);
      const lc = 1 - ease((c - (world ? r.halfWidth + 100 : 320)) / (world ? 200 : 300));
      const level = la * lc;
      if (level > g.level) {
        g.level = level;
        g.elev = r.elev;
        // (25 Nov 2026: off a real airfield's paved strip, eased over 30 m — the level lifts the land alone there: levelOver)
        g.past = world ? ease(Math.max(-a, a - r.len, c - r.halfWidth, 0) / 30) : 0;
      }
      g.flat = Math.max(g.flat, wa * wc, level);
      // (PLAN-J7 J7-1: a real airfield's approach funnel — its width and 80 m at the threshold, widening by the slope of ±300 m 10 km
      // out, to 18.5 km — Sam, 16 Nov 2026 —, faded over 300 m)
      const x = a < 0 ? -a : a > r.len ? a - r.len : 0;
      const start = r.halfWidth + 80;
      const half = start + ((Math.max(300, start) - start) * x) / 10000;
      const funnel = world && x > 0 ? (1 - ease((x - 18500) / 300)) * (1 - ease((c - half) / 300)) : 0;
      g.cut = Math.max(g.cut, wa * wc, level, funnel);
    }
    return g;
  };
  // (points within 12 km of each runway — half within 1.5 km of its axis —, in a shuffled order — the list rebuilt as they jump from one airfield to another)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const check = () => {
    let graded = 0;
    for (let k = 0; k < 4000; k++) {
      const r = EARTH_RUNWAYS[Math.floor(rnd() * EARTH_RUNWAYS.length)]!;
      const a = (rnd() * 2 - 0.5) * (r.len + 21000),
        c = (rnd() * 2 - 1) * (rnd() < 0.5 ? 1500 : 12000);
      const q = geodeticNormal(
        WGS84_A,
        WGS84_F,
        r.origin.map((v, i) => v + a * r.along[i]! + c * r.across[i]!) as [number, number, number],
      );
      const got = runwayGrade(q),
        want = reference(q);
      expect(got).toEqual(want);
      if (want.cut > 0) graded++;
    }
    return graded;
  };
  expect(check()).toBeGreaterThan(100);
  // (the runways changed: a world runway put by Paris — its list rebuilt, it graded)
  const saved = EARTH_RUNWAYS.filter((r) => r.world);
  const orly = runwayFrame({ body: "earth", name: "LFPO 06", lat: 48.7233, lon: 2.3794, runway: true, rwy: 62, elev: 89 }, 3650, 30, 16);
  const q = geodeticNormal(WGS84_A, WGS84_F, orly.origin.map((v, i) => v + 1000 * orly.along[i]!) as [number, number, number]);
  runwayGrade(q);
  setWorldRunways([orly]);
  expect(runwayGrade(q)).toEqual(reference(q));
  expect(runwayGrade(q).level).toBeCloseTo(1, 6);
  expect(check()).toBeGreaterThan(100);
  setWorldRunways(saved);
});

test("J7-1: the approach funnel — the detail off under a real airfield's finals, its data and its other grading untouched", () => {
  const r = EARTH_RUNWAYS.find((x) => x.site.name.startsWith("Edwards"))!;
  const L = r.len,
    hw = r.halfWidth;
  const at = (a: number, c: number): [number, number, number] =>
    geodeticNormal(WGS84_A, WGS84_F, r.origin.map((v, i) => v + a * r.along[i]! + c * r.across[i]!) as [number, number, number]);
  // (on the final's axis, 4.6 km out — OIFK's bump —: the detail off; the relief neither levelled nor flattened there)
  expect(runwayGrade(at(-4600, 0)).cut).toBeCloseTo(1, 6);
  expect(runwayGrade(at(-4600, 0)).flat).toBe(0);
  expect(runwayGrade(at(-4600, 0)).level).toBe(0);
  // (the far end's final too: the runway lands both ways)
  expect(runwayGrade(at(L + 4600, 0)).cut).toBeCloseTo(1, 6);
  // (the cone: its width and 80 m at the threshold, ±300 m 10 km out, on to the initial point 18.5 km out — ~±460 m there —; faded
  // over 300 m across and along)
  expect(runwayGrade(at(-500, hw + 70)).cut).toBeCloseTo(1, 6);
  expect(runwayGrade(at(-9990, 295)).cut).toBeCloseTo(1, 3);
  expect(runwayGrade(at(-9990, 300 + 150)).cut).toBeCloseTo(0.5, 1);
  expect(runwayGrade(at(-14000, 0)).cut).toBeCloseTo(1, 6);
  const half185 = hw + 80 + ((300 - hw - 80) * 18400) / 10000;
  expect(runwayGrade(at(-18400, half185 - 10)).cut).toBeCloseTo(1, 2);
  expect(runwayGrade(at(-18650, 0)).cut).toBeCloseTo(0.5, 2);
  expect(runwayGrade(at(-18900, 0)).cut).toBe(0);
  expect(runwayGrade(at(-6000, 700)).cut).toBe(0);
  // (beside the strip, out of the funnel: as before)
  expect(runwayGrade(at(1000, hw + 320)).cut).toBeCloseTo(0, 6);
  // (a runway not a real airfield's — no flag 16 —: no funnel)
  const made = runwayFrame({ body: "earth", name: "X 09", lat: 10, lon: 10, runway: true, rwy: 90, elev: 0 }, 3000, 30, 0);
  const saved = EARTH_RUNWAYS.filter((x) => x.world);
  setWorldRunways([made]);
  try {
    const q = geodeticNormal(WGS84_A, WGS84_F, made.origin.map((v, i) => v - 5000 * made.along[i]!) as [number, number, number]);
    expect(runwayGrade(q).cut).toBe(0);
  } finally {
    setWorldRunways(saved);
  }
});

// (25 Nov 2026 — PROBLEMES « L'eau de la baie de San Francisco »: SFO's bay before 28L, its data at −0.3 to −1.5 m, was raised to the
// runway's 3.1 m out to 900 m past its end — drawn and felt as land. Off a real airfield's strip the level lifts the land alone. The
// positive witness fails on the code before: the bay lifted whole)
test("off a real airfield's strip the level lifts the land alone: the bay before SFO's 28L stays the sea's; the strip and the land lifted", () => {
  const sfo = runwayFrame(
    { body: "earth", name: "KSFO 28L", lat: 37.6117, lon: -122.3578, runway: true, rwy: 298, elev: 3.1 },
    3618,
    30,
    16,
  );
  const saved = EARTH_RUNWAYS.filter((r) => r.world);
  setWorldRunways([sfo]);
  try {
    const at = (a: number, c: number) =>
      geodeticNormal(WGS84_A, WGS84_F, sfo.origin.map((v, i) => v + a * sfo.along[i]! + c * sfo.across[i]!) as [number, number, number]);
    // (450 m before the threshold on the axis: the level's place, past the strip — the bay's data −1 m: not lifted; land at 3 m: lifted)
    const bay = runwayGrade(at(-450, 0));
    expect(bay.level).toBeGreaterThan(0.5);
    expect(bay.past).toBeCloseTo(1, 6);
    expect(levelOver(bay, -1)).toBe(0);
    expect(levelOver(bay, 3)).toBeCloseTo(bay.level, 6);
    // (beside the strip, 150 m off its axis: the same)
    const side = runwayGrade(at(1000, 150));
    expect(side.past).toBeCloseTo(1, 6);
    expect(levelOver(side, -1)).toBe(0);
    // (on the strip: whatever the data — a runway on the shore, its embankment — lifted whole)
    const strip = runwayGrade(at(1000, 0));
    expect(strip.past).toBe(0);
    expect(levelOver(strip, -1)).toBeCloseTo(1, 6);
  } finally {
    setWorldRunways(saved);
  }
});

test("a made-up airfield (no world runway's flag) keeps its level over the map's sea — its embankment on the shore", () => {
  const r = runwayFrame({ body: "earth", name: "made-up", lat: 30.4, lon: 130.97, runway: true, rwy: 90, elev: 20 }, 2000, 30, 0);
  const q = r.origin.map((v, i) => v - 200 * r.along[i]!) as [number, number, number];
  const g = gradeAt(q, [r]);
  expect(g.level).toBeGreaterThan(0.5);
  expect(g.past).toBe(0);
  expect(levelOver(g, -1)).toBe(g.level);
});

test("no town's light in a runway's strip: dark beside it and at its ends, whole 180 m out, its tiles sorted that far", () => {
  const wgsl = readFileSync(new URL("../src/shaders/trace.wgsl", import.meta.url), "utf8");
  const body = wgsl.match(/fn runwayDark\(a: f32, c: f32, L: f32\) -> f32 \{\s*return ([^;]+);/)![1]!;
  const smoothstep = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  const dark = new Function("smoothstep", "abs", "max", `return (a, c, L) => ${body}`)(smoothstep, Math.abs, Math.max) as (
    a: number,
    c: number,
    L: number,
  ) => number;
  // (the Shuttle Landing Facility: 4 572 m; its service road runs ~100 m west of the axis)
  for (const c of [-150, -100, 0, 100, 150]) expect(dark(2000, c, 4572)).toBe(0);
  expect(dark(-50, 0, 4572)).toBe(0);
  for (const [a, c] of [
    [2000, 180],
    [2000, -180],
    [-90, 0],
    [4662, 0],
    [2000, 900],
  ] as const)
    expect(dark(a, c, 4572)).toBe(1);
  // (both the traced ground's and the raster's town light take it)
  expect(wgsl.match(/town \* tileNightLights\(/g)?.length).toBe(2);
  // (a tile the bare ground's kernel shades knows no runway: sorted out of it as far as the strip's dark reaches)
  expect(liteTilesShader(0, 0, 0)).toContain("rc <= max(along.w + 60.0, 180.0) + margin && rc >= -210.0 - margin");
});

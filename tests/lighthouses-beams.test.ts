// The lighthouses' beams (docs/PLAN-PHARES-AAA.md PH5, src/world/lighthouses/beams.ts — the reference of shaders/lighthouse-beams.wgsl):
// the equiangular integral over the beam's few widths against a brute integration along the ray; the beam where it points (none
// behind it, none beyond what the ray meets); the haze's extinction; the beams of the frame (a turning optic's, a fixed light's none,
// a sector's limits, the brightest lighthouses kept).

import { describe, expect, test } from "bun:test";
import {
  BEAM_SIGMA_V,
  type Beam,
  beamRadiance,
  hazeSigma,
  lighthouseBeams,
  MAX_BEAM_LIGHTHOUSES,
  phaseHG,
  placeOf,
} from "../src/world/lighthouses/beams";
import { readLighthouse } from "../src/world/lighthouses/tiles";

type V3 = [number, number, number];
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** the integral by brute force: 200 000 steps along the ray, the beam's profile read from the true angles */
function brute(b: Beam, d: V3, tmax: number, sigma: number): number {
  const N = 200_000;
  const dt = tmax / N;
  let acc = 0;
  const U = b.up;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) * dt;
    const v: V3 = [t * d[0] - b.o[0], t * d[1] - b.o[1], t * d[2] - b.o[2]];
    const r = Math.max(Math.hypot(...v), 1);
    const vu = dot(v, U);
    const vh: V3 = [v[0] - U[0] * vu, v[1] - U[1] * vu, v[2] - U[2] * vu];
    const az = Math.acos(Math.min(Math.max(dot(norm(vh), b.axis), -1), 1));
    const el = Math.asin(vu / r);
    const prof = Math.exp(-((az / b.sh) ** 2) - (el / b.sv) ** 2);
    acc += ((prof * phaseHG(-dot(v, d) / r) * Math.exp(-sigma * (r + t))) / (r * r)) * dt;
  }
  return sigma * b.intensity * acc;
}

const beam = (o: V3, axis: V3, sh = 0.08): Beam => ({
  id: "x",
  o,
  axis: norm(axis),
  up: [0, 1, 0],
  intensity: 1e7,
  rgb: [1, 1, 1],
  sh,
  sv: BEAM_SIGMA_V,
  h: 1e4,
});

describe("the integral", () => {
  const sigma = hazeSigma(20_000);
  test("matches a brute integration along the ray within 2 %: across the beam, along it, near the lantern", () => {
    const cases: { b: Beam; d: V3; tmax: number }[] = [
      // (the beam crossing the view 2 km out, seen across)
      { b: beam([0, 30, 2000], [1, 0, 0]), d: norm([0.3, 0.012, 1]), tmax: 20_000 },
      // (seen at a slant, a narrow beam)
      { b: beam([-500, 60, 3000], [1, 0, 0.6], 0.03), d: norm([0.05, 0.02, 1]), tmax: 30_000 },
      // (looking along it, the lantern at the side)
      { b: beam([300, 20, 0], [0, 0, 1]), d: norm([0.05, 0.005, 1]), tmax: 15_000 },
      // (a ray stopped by the ground short of the beam's crossing: less)
      { b: beam([0, 30, 2000], [1, 0, 0]), d: norm([0.3, 0.012, 1]), tmax: 2500 },
    ];
    for (const { b, d, tmax } of cases) {
      const ref = brute(b, d, tmax, sigma);
      const got = beamRadiance([b], d, tmax, sigma)[0];
      expect(ref).toBeGreaterThan(0);
      expect(Math.abs(got - ref) / ref).toBeLessThan(0.02);
    }
  });
  test("the beam pointing at the eye, the ray's line through the lantern (the black wedge of 19 Dec): the brute integration's", () => {
    // (the camera in the beam 3 km off, 40 m under the lantern; rays over the lamp, a hair to its side, and straight at it)
    const b = beam([0, 40, 3000], [0, 0, -1], 0.08);
    // (the last straight through the source — its singularity, the halo's to draw —: 10 %)
    for (const [d, tol] of [
      [norm([0, 0.02, 1]), 0.02],
      [norm([1e-5, 0.03, 1]), 0.02],
      [norm([0.002, 0.05, 1]), 0.02],
      [norm([0, 0.0133, 1]), 0.1],
    ] as [V3, number][]) {
      const ref = brute(b, d, 20_000, sigma);
      const got = beamRadiance([b], d, 20_000, sigma)[0];
      expect(ref).toBeGreaterThan(0);
      expect(Math.abs(got - ref) / ref).toBeLessThan(tol);
    }
  });
  test("the sea under the beam met analytically: the coarse depth beyond it ignored, a nearer one kept", () => {
    // (the lantern 70 m over the sea, the eye 30 m: the sea's plane 30 m under the eye)
    const b = { ...beam([0, 40, 3000], [1, 0, 0]), h: 70 };
    const d = norm([0.25, -0.004, 1]);
    const exact = brute(b, d, 30 / -d[1], sigma);
    // (the depth read far beyond the sea — the sky's, a coarse texel —: the sea's reach taken)
    expect(Math.abs(beamRadiance([b], d, 60_000, sigma)[0] - exact) / exact).toBeLessThan(0.02);
    expect(Math.abs(beamRadiance([b], d, 30 / -d[1] + 900, sigma)[0] - exact) / exact).toBeLessThan(0.02);
    // (a ship nearer than the sea: its depth stops the ray)
    expect(beamRadiance([b], d, 1500, sigma)[0]).toBe(0);
  });
  test("none behind the beam, none above it, none with the ray stopped before it", () => {
    const b = beam([0, 30, 2000], [1, 0, 0]);
    // (the ray to the left of the lantern: the beam points right)
    expect(beamRadiance([b], norm([-0.5, 0.01, 1]), 20_000, sigma)[0]).toBeLessThan(
      1e-6 * beamRadiance([b], norm([0.3, 0.012, 1]), 20_000, sigma)[0],
    );
    // (the ray stopped 500 m out: the beam 2 km away)
    expect(beamRadiance([b], norm([0.3, 0.012, 1]), 500, sigma)[0]).toBe(0);
    // (looking high up through the beam's plane: its height ±2.5° not met)
    expect(beamRadiance([b], norm([0.3, 1, 1]), 20_000, sigma)[0]).toBeLessThan(
      1e-3 * beamRadiance([b], norm([0.3, 0.012, 1]), 20_000, sigma)[0],
    );
  });
  test("thicker haze: brighter close, dimmer far", () => {
    const near = beam([0, 30, 1500], [1, 0, 0]),
      far = beam([0, 30, 25_000], [1, 0, 0]);
    const d = norm([0.2, 0.012, 1]);
    const dfar = norm([0.012, 0.001, 1]);
    expect(beamRadiance([near], d, 60_000, hazeSigma(5000))[0]).toBeGreaterThan(beamRadiance([near], d, 60_000, hazeSigma(30_000))[0]);
    expect(beamRadiance([far], dfar, 60_000, hazeSigma(2000))[0]).toBeLessThan(beamRadiance([far], dfar, 60_000, hazeSigma(30_000))[0]);
  });
});

describe("the frame's beams", () => {
  const lat = 48.4592,
    lon = -5.129;
  const P0 = placeOf(lat, lon, 0);
  // (the camera's axes: the body-fixed ones — the test reads the beams' axes there)
  const view = { lat: lat - 0.05, lon, eyeMsl: 10, p0: P0, toCam: (v: V3) => v, geoid: () => 0 };
  const rec = (i: string, c: string, la = lat, lo = lon, a?: [number, number]) =>
    readLighthouse({ i, la, lo, s: "oooo", f: 70, L: [{ c, r: 32, ...(a ? { a } : {}) }] });
  test("a turning optic's beams, horizontal at the lantern; a fixed light none", () => {
    const l = rec("w1", "Fl(2) W 10s");
    const B = lighthouseBeams([{ l, d: 5000 }], view, { t: 3, visibility: 20_000 });
    expect(B.length).toBe(2);
    for (const b of B) {
      expect(Math.abs(dot(b.axis, b.up))).toBeLessThan(1e-9);
      expect(b.intensity).toBeGreaterThan(1e6);
    }
    expect(lighthouseBeams([{ l: rec("w2", "F W"), d: 5000 }], view, { t: 3, visibility: 20_000 })).toEqual([]);
    expect(lighthouseBeams([{ l: rec("w3", "Oc(2) W 6s"), d: 5000 }], view, { t: 3, visibility: 20_000 })).toEqual([]);
  });
  test("a sector: the beam only where the light shows", () => {
    // (a light seen from seaward between 90° and 180°: the beams at bearings 270…360 from it)
    const l = rec("w4", "Fl W 5s", lat, lon, [90, 180]);
    let inside = 0,
      total = 0;
    for (let t = 0; t < 5; t += 0.05) {
      total++;
      const B = lighthouseBeams([{ l, d: 5000 }], view, { t, visibility: 20_000 });
      inside += B.length;
    }
    // (a quarter of the turn)
    expect(inside / total).toBeGreaterThan(0.2);
    expect(inside / total).toBeLessThan(0.3);
  });
  test("the brightest lighthouses kept, the far ones left", () => {
    const about = Array.from({ length: 8 }, (_, k) => ({ l: rec(`w${10 + k}`, "Fl W 5s", lat + k * 0.01), d: 1000 + k * 3000 }));
    const B = lighthouseBeams(about, view, { t: 1, visibility: 20_000 });
    const ids = new Set(B.map((b) => b.id));
    expect(ids.size).toBe(MAX_BEAM_LIGHTHOUSES);
    expect([...ids].sort()).toEqual(["w10", "w11", "w12", "w13"]);
    expect(lighthouseBeams([{ l: rec("w30", "Fl W 5s"), d: 50_000 }], view, { t: 1, visibility: 20_000 })).toEqual([]);
  });
});

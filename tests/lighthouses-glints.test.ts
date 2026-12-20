// The lighthouses' lights on the sea (src/world/lighthouses/glints.ts, Sam 19 Dec 2026): the sea met where a sphere of its radius
// says; the glitter brightest at the mirror point between the lamp and the eye, drawn out towards the eye (longer than wide), wider
// and dimmer in a wind; the lamps kept the brightest showing, their intensity back from their illuminance. Witnesses: a ray over the
// horizon, a ray stopped by land in front, a lamp in its eclipse send nothing.

import { describe, expect, test } from "bun:test";
import {
  type Glint,
  type GlintSea,
  glintRadiance,
  lighthouseGlints,
  MAX_GLINTS,
  peaked,
  seaHit,
  seaRadius,
  slopeVariance,
} from "../src/world/lighthouses/glints";
import type { Lamp } from "../src/world/lighthouses/lamps";

type V3 = [number, number, number];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const R = seaRadius(48.46);
const sea = (u10 = 5, h = 20): GlintSea => ({ up: [0, 1, 0], h, R, slope2: slopeVariance(u10) });
/** a lamp 3 km ahead, 50 m over the sea (the eye 20 m over it), 1 Mcd, white */
const G: Glint[] = [{ o: [0, 50 - 20 - 3000 ** 2 / (2 * R), 3000], cd: 1e6, rgb: [1, 1, 1] }];
/** the ray at a pitch [°] (negative: down) and a yaw [°] (positive: right) */
const ray = (pitch: number, yaw = 0): V3 => {
  const p = (pitch * Math.PI) / 180,
    y = (yaw * Math.PI) / 180;
  return unit([Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]);
};
const lum = (c: V3) => c[0];
/** the pitch of the brightest point straight ahead */
function peakPitch(s: GlintSea): number {
  let best = 0,
    at = 0;
  for (let p = -5; p < 0; p += 0.005) {
    const L = lum(glintRadiance(G, s, ray(p), 1e9, 0));
    if (L > best) [best, at] = [L, p];
  }
  return at;
}

describe("the lighthouses' glitter on the sea", () => {
  test("the sea met where its sphere says (no R² in the sum: f32-safe), nothing over the horizon", () => {
    const s = sea();
    const d = ray(-1);
    // (the same intersection solved the plain way in doubles)
    const C: V3 = [0, -(R + s.h), 0];
    const b = 2 * (d[0] * -C[0] + d[1] * -C[1] + d[2] * -C[2]);
    const c = C[0] ** 2 + C[1] ** 2 + C[2] ** 2 - R * R;
    const plain = (-b - Math.sqrt(b * b - 4 * c)) / 2;
    expect(seaHit(s, d)).toBeCloseTo(plain, 3);
    expect(seaHit(s, ray(0.5))).toBe(Infinity);
    // (the horizon from 20 m: √(2Rh) ≈ 16 km, its dip ≈ 0.144°)
    expect(Number.isFinite(seaHit(s, ray(-0.15)))).toBe(true);
    expect(seaHit(s, ray(-0.13))).toBe(Infinity);
  });

  test("on the line to the lamp, from the mirror point to the horizon — brightest towards the horizon, as the low Sun's path", () => {
    // (the flat sea's mirror point: 3000·20/70 ≈ 857 m ahead, at a dip of atan(20/857) ≈ 1.34°; a rough sea seen grazing sends more
    // the farther out — 1/μv —, the shadowing of the facets bounding it: the peak between that point and the horizon's 0.144°)
    const p = peakPitch(sea());
    expect(p).toBeGreaterThan(-1.4);
    expect(p).toBeLessThan(-0.144);
    const peak = lum(glintRadiance(G, sea(), ray(p), 1e9, 0));
    expect(peak).toBeGreaterThan(0.01);
    expect(lum(glintRadiance(G, sea(), ray(-1.34), 1e9, 0))).toBeGreaterThan(peak * 0.005);
    expect(lum(glintRadiance(G, sea(), ray(p, 8), 1e9, 0))).toBeLessThan(peak * 0.01);
  });

  test("a streak drawn out towards the eye: longer than wide; wider and dimmer in a wind", () => {
    const width = (s: GlintSea, axis: "pitch" | "yaw") => {
      const p0 = peakPitch(s);
      const L0 = lum(glintRadiance(G, s, ray(p0), 1e9, 0));
      let a = 0;
      while (a < 30) {
        a += 0.01;
        const L = lum(glintRadiance(G, s, axis === "pitch" ? ray(p0 - a) : ray(p0, a), 1e9, 0));
        if (L < L0 / 2) break;
      }
      return a;
    };
    const calm = sea(2),
      windy = sea(12);
    // (along the view the half-width in angle is smaller — foreshortened —, but on the sea it is a length: compare the sea's extents)
    const tCalm = seaHit(calm, ray(peakPitch(calm)));
    const along = tCalm - seaHit(calm, ray(peakPitch(calm) - width(calm, "pitch")));
    const across = tCalm * Math.tan((width(calm, "yaw") * Math.PI) / 180);
    expect(along).toBeGreaterThan(3 * across);
    expect(width(windy, "yaw")).toBeGreaterThan(1.5 * width(calm, "yaw"));
    expect(lum(glintRadiance(G, windy, ray(peakPitch(windy)), 1e9, 0))).toBeLessThan(
      lum(glintRadiance(G, calm, ray(peakPitch(calm)), 1e9, 0)),
    );
  });

  test("the haze dims it on both legs", () => {
    const d = ray(peakPitch(sea()));
    const clear = lum(glintRadiance(G, sea(), d, 1e9, 0));
    const hazy = lum(glintRadiance(G, sea(), d, 1e9, 3.912 / 4000));
    const t = seaHit(sea(), d);
    const Rl = Math.hypot(G[0]!.o[0] - t * d[0], G[0]!.o[1] - t * d[1], G[0]!.o[2] - t * d[2]);
    expect(hazy / clear).toBeCloseTo(Math.exp((-3.912 / 4000) * (Rl + t)), 6);
  });

  test("witnesses: land in front stops it, the sea's own depth does not; nothing over the horizon", () => {
    const d = ray(peakPitch(sea()));
    const t = seaHit(sea(), d);
    // (something 200 m out, 15 m over the sea there: land or a ship)
    expect(lum(glintRadiance(G, sea(), d, 200, 0))).toBe(0);
    // (the depth the sea's own, a little short — coarse —: still the sea)
    expect(lum(glintRadiance(G, sea(), d, t * 0.98, 0))).toBeGreaterThan(0);
    expect(lum(glintRadiance(G, sea(), ray(1), 1e9, 0))).toBe(0);
  });

  test("the lamps kept: the brightest showing (an eclipse sends nothing), their intensity back from the eye's lux", () => {
    const sigma = 3.912 / 20_000;
    const lamp = (lux: number, distance: number): Lamp => ({
      id: `l${lux}`,
      at: [0, 30, distance],
      lux,
      rgb: [1, 1, 1],
      distance,
      bearing: 0,
      level: lux > 0 ? 1 : 0,
    });
    const lamps = [lamp(1e-2, 3000), lamp(0, 2000), ...Array.from({ length: 12 }, (_, i) => lamp(1e-3 / (i + 1), 5000))];
    const g = lighthouseGlints(lamps, sigma);
    expect(g.length).toBe(MAX_GLINTS);
    expect(g.every((x) => x.cd > 0)).toBe(true);
    expect(g[0]!.cd).toBeCloseTo(1e-2 * 3000 ** 2 * Math.exp(sigma * 3000), 3);
    expect(lighthouseGlints([lamp(0, 2000)], sigma)).toEqual([]);
  });
});

test("the sea's slopes are peaked: same mass and variance as the Gaussian, a heavier tail (20 Dec 2026)", () => {
  // (∫ over the slope plane in polar coordinates, q = s²/σ² with σ² = 1: mass ∫ p·2πs ds, variance ∫ s²·p·2πs ds)
  let mass = 0;
  let varS = 0;
  for (let s = 0.0005; s < 12; s += 0.001) {
    const p = peaked(s * s) / Math.PI;
    mass += p * 2 * Math.PI * s * 0.001;
    varS += s * s * p * 2 * Math.PI * s * 0.001;
  }
  expect(mass).toBeCloseTo(1, 3);
  expect(varS).toBeCloseTo(1, 2);
  // (positive witness: 3σ out, the tail is ten times the Gaussian's; negative: at the peak it is the same order)
  expect(peaked(9) / Math.exp(-9)).toBeGreaterThan(10);
  expect(peaked(0)).toBeGreaterThan(0.9);
  expect(peaked(0)).toBeLessThan(1.3);
});

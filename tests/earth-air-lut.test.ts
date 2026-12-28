import { expect, test } from "bun:test";
import { TABLE_TLUT } from "../src/gpu-tables";
import {
  lutThrough,
  opticalDepthExact,
  ozoneAt,
  setTransmittanceLut,
  sunThrough,
  TLUT_H,
  TLUT_W,
  transmittanceLut,
} from "../src/system/earth-air";
import { EARTH_RM } from "../src/terrain";

// Q5 C1 — the Earth's air's transmittance table (system/earth-air.ts): read as the shader reads it, against the integral
const f = transmittanceLut();
const exact = (h: number, mu: number) => opticalDepthExact(EARTH_RM + h, mu, 4000).map((t) => Math.exp(-t));

test("the table within 1 % of the integral where T > 1 % (under 40 km), 15 % on the darkest rays (T 0.1–1 %: their depth ~2 % off)", () => {
  let bright = 0,
    dark = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let k = 0; k < 3000; k++) {
    const h = rnd() ** 2 * (k < 2000 ? 40e3 : 99e3);
    const r = EARTH_RM + h;
    const muH = -Math.sqrt(Math.max(1 - (EARTH_RM / r) ** 2, 0));
    const mu = muH + 1e-4 + rnd() * (1 - muH - 1e-4);
    const e = exact(h, mu)[1]!;
    if (e < 1e-3) continue;
    const err = Math.abs(lutThrough(f, h, mu)[1]! / e - 1);
    if (e > 1e-2 && k < 2000) bright = Math.max(bright, err);
    else dark = Math.max(dark, err);
  }
  console.log(`  worst: ${(100 * bright).toFixed(2)} % (T > 1 %, under 40 km), ${(100 * dark).toFixed(2)} % (darker, or higher)`);
  expect(bright).toBeLessThan(0.01);
  expect(dark).toBeLessThan(0.15);
});

test("the low Sun's light within 1 % of the integral at the sea (Chapman's column, the drawn thicker air's, was 10–35 % off)", () => {
  const D = Math.PI / 180;
  for (const el of [1, 2, 5, 10]) {
    const e = exact(0, Math.sin(el * D))[1]!;
    expect(Math.abs(lutThrough(f, 0, Math.sin(el * D))[1]! / e - 1)).toBeLessThan(0.01);
  }
  // (the drawn table: earth-air.ts's sunThrough — the light meter's — its numbers)
  setTransmittanceLut(f);
  try {
    expect(sunThrough(500, 0.03)[1]!).toBeCloseTo(lutThrough(f, 500, 0.03)[1]!, 12);
  } finally {
    setTransmittanceLut(null);
  }
});

test("over the air's top (a station at 420 km): the Sun's ray through the air from where it enters it", () => {
  const D = Math.PI / 180;
  const r = EARTH_RM + 420e3;
  // (the station's Sun 19.5° under its horizontal: the ray grazes the air some tens of km up — reddened, not lost, not whole)
  const mu = Math.sin(-19.5 * D);
  const b = r * mu;
  const tMin = -b; // (the ray's lowest point)
  const hMin = Math.sqrt(r * r - b * b) - EARTH_RM;
  expect(hMin).toBeGreaterThan(0);
  const T = lutThrough(f, 420e3, mu);
  // (against the integral along the whole chord through the air: twice the depth from its lowest point up — the lowest point's
  // zenith cosine 0)
  const tau = opticalDepthExact(EARTH_RM + hMin, 0, 4000)[1]! * 2;
  expect(tMin).toBeGreaterThan(0);
  expect(Math.abs(T[1]! / Math.exp(-tau) - 1)).toBeLessThan(0.05);
  expect(lutThrough(f, 420e3, 0.2)[1]!).toBe(1);
});

test("under the geometric horizon the ground's shade takes the Sun down; over the air's top nothing is lost", () => {
  const D = Math.PI / 180;
  expect(lutThrough(f, 0, Math.sin(-2 * D))[1]!).toBe(0);
  expect(lutThrough(f, 400e3, 0.5)[1]!).toBeCloseTo(1, 4);
  expect(f[0]).toBe(1);
  expect(f[1]).toBe(TLUT_W);
  expect(f[2]).toBe(TLUT_H);
});

test("the ozone in its layer: the same column overhead, no green lost along a level sight", async () => {
  // (the vertical column: 15 km at the layer's heart — 0.0396, 0.0249, 0 overhead: tests/earth-air-spectral.test.ts)
  let col = 0;
  for (let h = 50; h < 60e3; h += 100) col += ozoneAt(h) * 100;
  expect(col).toBeCloseTo(15000, -1);
  const over = opticalDepthExact(EARTH_RM + 10e3, 1, 4000, 0);
  const rayleigh = [6.35e-6, 12.41e-6, 29.7e-6].map((b) => b * 8000 * Math.exp(-10 / 8));
  [0.0396, 0.0249, 0].forEach((t, i) => expect(over[i]! - rayleigh[i]!).toBeCloseTo(t, 3));
  // (the Sun 4° under a point at the sea lights its zenith through the layer: red goes the most, green next — blue, not purple)
  const graze = opticalDepthExact(EARTH_RM + 18e3, 0, 4000, 0);
  const column = graze.map((t, i) => t / [6.35e-6, 12.41e-6, 29.7e-6][i]!);
  // (per unit of Rayleigh, the ozone weighs most on the red, then the green)
  expect(column[0]!).toBeGreaterThan(1.5 * column[1]!);
  expect(column[1]!).toBeGreaterThan(column[2]!);
  expect(ozoneAt(0)).toBe(0);
  expect(ozoneAt(9_000)).toBe(0);
  expect(ozoneAt(25_000)).toBe(1);
  // (50 km level at 1 500 m: nothing taken; the witness, the old profile with the molecules, a seventh of the green)
  expect(Math.exp(-1.66e-6 * ozoneAt(1500) * 50e3)).toBe(1);
  expect(Math.exp(-3.53e-6 * Math.exp(-1500 / 8000) * 50e3)).toBeLessThan(0.87);
  const wgsl = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  expect(wgsl).toContain("vec3f(6.35e-6, 12.41e-6, 29.7e-6), vec3f(2.64e-6, 1.66e-6, 0.0), // br, bo");
  expect(wgsl).toContain("return max(1.0 - abs(h / airK() - 25000.0) / 15000.0, 0.0);");
  expect(wgsl).toContain("AIR.bo * (airOzone(h) / airK())");
});

test("the shader reads the same table: its offset and its grid's sizes", async () => {
  const wgsl = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  expect(wgsl).toContain(`const TLUT_OFF = ${TABLE_TLUT}u;`);
  expect(wgsl).toContain(`vec2f(${TLUT_W - 1}.0, ${TLUT_H - 1}.0)`);
  expect(wgsl).toContain(`vec2u(${TLUT_W - 2}u, ${TLUT_H - 2}u)`);
  expect(wgsl).toContain(`(ij.y + o.y) * ${TLUT_W}u + ij.x + o.x`);
});

test("the multiple scattering's table: lit past the terminator, falling with the Sun, read where the shader reads it", async () => {
  const { msThrough, multipleScattering, MSLUT_OFF, MSLUT_N } = await import("../src/system/earth-air");
  const D = Math.PI / 180;
  const at = (el: number, h = 0) => msThrough(f, h, Math.sin(el * D))[1]!;
  // (falling with the Sun, still lit past the terminator — the twilight's sky —, not at night)
  expect(at(90)).toBeGreaterThan(at(20));
  expect(at(20)).toBeGreaterThan(at(0));
  expect(at(0)).toBeGreaterThan(at(-6));
  expect(at(-6)).toBeGreaterThan(0);
  expect(at(-30)).toBeLessThan(at(-6) * 1e-2);
  // (the table's texel against the function itself, at its centre)
  const h = (0.5 / MSLUT_N) * 300e3;
  expect(msThrough(f, h, 2 * (16.5 / MSLUT_N) - 1)[1]!).toBeCloseTo(multipleScattering(f, h, 2 * (16.5 / MSLUT_N) - 1)[1]!, 8);
  const wgsl = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  expect(wgsl).toContain(`const MSLUT_OFF = ${MSLUT_OFF}u;`);
  expect(wgsl).toContain(`* ${MSLUT_N}.0 - 0.5, vec2f(0.0), vec2f(${MSLUT_N - 1}.0))`);
  expect(wgsl).toContain(`(ij.y + q.y) * ${MSLUT_N}u + ij.x + q.x`);
});

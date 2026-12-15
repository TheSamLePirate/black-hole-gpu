import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  earthshine,
  lambertPhase,
  lsPhase,
  moonPhaseCurve,
  pointGain,
  regolithPhase,
  SKY_EYE_INCIDENT,
  skyAnchorEV,
  skyAnchorScale,
} from "../src/system/sky-photometry";

// The sky's photometry (src/system/sky-photometry.ts): its scale, the point gain, the regolith's phase curve, the earthshine — and
// their WGSL twins in trace.wgsl.

const R_SUN_AU2 = (6.957e8 / 1.495978707e11) ** 2;

test("the sky's scale is the 2^−EV of the night's exposure, whatever the scene's units", () => {
  for (const lumSun of [1e-3, 1, 4e5]) {
    const s = skyAnchorScale(lumSun, R_SUN_AU2);
    // (the meter's m for the night's floor: 0.4 / (0.3 · E☉ · incident))
    const m = 0.4 / (0.3 * lumSun * R_SUN_AU2 * SKY_EYE_INCIDENT);
    expect(skyAnchorEV(lumSun, R_SUN_AU2)).toBeCloseTo(Math.log2(m), 9);
    expect(s * m).toBeCloseTo(1, 12);
  }
});

test("the point gain is the catalogue's night look over the physical flux: ~14", () => {
  expect(pointGain()).toBeCloseTo(14.09, 1);
  // (the renderer's pointScale at the anchor: (½ · bg · STAR_FLUX_SCALE · 10^(0.4·26.74)) / fSun1AU, fSun1AU = lumSun π (R☉/AU)²)
  const lumSun = 3.7;
  const bg = skyAnchorScale(lumSun, R_SUN_AU2);
  const pointScale = (0.5 * bg * (1 / 4250) * 10 ** (0.4 * 26.74)) / (lumSun * Math.PI * R_SUN_AU2);
  expect(pointScale).toBeCloseTo(pointGain(), 9);
});

test("Lommel–Seeliger's integrated phase, the Lambert sphere's", () => {
  expect(lsPhase(0)).toBe(1);
  expect(lsPhase(Math.PI / 2)).toBeCloseTo(0.3768, 3);
  expect(lambertPhase(0)).toBeCloseTo(1, 9);
  expect(lambertPhase(Math.PI / 2)).toBeCloseTo(1 / Math.PI, 9);
});

test("the regolith's phase function gives the Moon's measured magnitudes", () => {
  // full Moon: geometric albedo 0.12 at 384 400 km — V −12.71 (measured −12.74)
  const dil = (1737.4 / 384400) ** 2;
  const mag = (p: number) => -26.74 - 2.5 * Math.log10(p * dil);
  expect(mag(0.12 * lsPhase(0) * regolithPhase(0))).toBeCloseTo(-12.71, 1);
  // the quarter: 2.6 mag under the full (1/11)
  const q = 0.12 * lsPhase(Math.PI / 2) * regolithPhase(Math.PI / 2);
  expect(mag(q) - mag(0.12)).toBeCloseTo(-2.5 * Math.log10(moonPhaseCurve(90)), 6);
  expect(mag(q) - mag(0.12)).toBeGreaterThan(2.5);
  expect(mag(q) - mag(0.12)).toBeLessThan(2.7);
  // (positive witness: the old law — Hapke's surge normalised at the quarter — made the quarter 1.5 mag too bright)
  const old = (a: number) => (1 + 1 / (1 + Math.tan(a / 2) / 0.06)) / 1.0566;
  const qOld = 0.12 * lsPhase(Math.PI / 2) * old(Math.PI / 2);
  expect(mag(q) - mag(qOld)).toBeGreaterThan(1.3);
  // it falls with the phase, never negative, held past 170°
  let last = Infinity;
  for (let d = 0; d <= 180; d += 5) {
    const v = regolithPhase((d * Math.PI) / 180);
    expect(v).toBeGreaterThan(0);
    if (d <= 120) expect(v).toBeLessThanOrEqual(last + 1e-9);
    last = v;
  }
});

test("the earthshine: ~10⁻⁴ of the sunlight from a full Earth", () => {
  const k = earthshine(0, 6371, 384400);
  expect(k).toBeGreaterThan(0.9e-4);
  expect(k).toBeLessThan(1.1e-4);
  expect(earthshine(Math.PI, 6371, 384400)).toBeCloseTo(0, 12);
});

test("the WGSL twins carry the same constants", () => {
  const w = readFileSync(`${import.meta.dir}/../src/shaders/trace.wgsl`, "utf8");
  // (Allen's curve, 170°, the Earth's geometric albedo, the point gain's fade, the veil off, the surge kept for the lever)
  expect(w).toContain("0.026 * ad + 4e-9 * ad * ad * ad * ad");
  expect(w).toContain("2.96706");
  expect(w).toContain("0.367 * ph");
  expect(w).toContain("smoothstep(0.25, 0.5, ratio)");
  expect(w).toMatch(/let veil = select\(.*, 1\.0, skyPhysical\(\)\)/);
  expect(w).toContain("fn skyPhysical() -> bool { return P.skyZ.w > 0.5; }");
});

test("a point's flux: its lit disc integrated (pointFlux), a crescent seen — not its sub-observer point's alone", async () => {
  const { pointFluxLune, lambertPhase: lp, lsPhase } = await import("../src/system/sky-photometry");
  // a sphere of radius 1 lit from a phase angle a, seen along +z (its near side z < 0, the Sun's way (sin a, 0, −cos a)): ∫ L dA
  // over the disc, L Lambert's (albedo 1: μ₀/π — the exact flux 2/3 Φ(a)) or Lommel–Seeliger's (2μ₀/(μ₀ + μ)/π)
  const L = (law: "lam" | "ls", a: number, x: number, y: number) => {
    const mu = Math.sqrt(Math.max(1 - x * x - y * y, 0));
    const mu0 = Math.max(x * Math.sin(a) + mu * Math.cos(a), 0);
    return law === "lam" ? mu0 / Math.PI : (2 * mu0) / Math.max(mu0 + mu, 1e-9) / Math.PI;
  };
  const lune = (law: "lam" | "ls", a: number) => pointFluxLune(a).reduce((s, [x, y, w]) => s + L(law, a, x, y) * w, 0);
  // (a fine grid over the whole disc: the reference)
  const fine = (law: "lam" | "ls", a: number) => {
    let s = 0;
    const n = 400;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = -1 + (2 * (i + 0.5)) / n,
          y = -1 + (2 * (j + 0.5)) / n;
        if (x * x + y * y < 1) s += L(law, a, x, y) * (4 / (n * n));
      }
    return s;
  };
  expect(pointFluxLune(0.3).length).toBe(16);
  for (const d of [0, 30, 60, 90, 120, 140, 160, 170]) {
    const a = (d * Math.PI) / 180;
    // (Lambert: within 3.5 % of the law at every phase; Lommel–Seeliger, the regolith's: within 3.5 % of the fine grid)
    expect(Math.abs(lune("lam", a) / ((2 / 3) * lp(a)) - 1)).toBeLessThan(0.035);
    expect(Math.abs(lune("ls", a) / fine("ls", a) - 1)).toBeLessThan(0.035);
  }
  // (the regolith's integrated law at full phase is the Lommel–Seeliger disc's: lsPhase(0) = 1)
  expect(lsPhase(0)).toBeCloseTo(1, 9);
  // the witness: the sub-observer point alone — the old flux — is black past 90°; the lit disc's integral is not
  const a120 = (120 * Math.PI) / 180;
  expect(L("lam", a120, 0, 0)).toBe(0);
  expect(lune("lam", a120)).toBeGreaterThan(0.1 * (2 / 3));
  // its WGSL twin: the same points and weights
  const w = readFileSync(`${import.meta.dir}/../src/shaders/trace.wgsl`, "utf8");
  expect(w).toContain("let th = (f32(i) + 0.5) * (PI / 4.0);");
  expect(w).toContain("let x = -h * ca + (f32(s) + 0.5) * 0.25 * w;");
  expect(w).toContain("* (h * (PI / 4.0) * 0.25 * w);");
});

test("the ISS's point: its magnitude, the gain's fade, the half floats it is written in", async () => {
  const { issMagnitude, pointFadeMag, packHalf2, halfBits, pointGain: g } = await import("../src/system/sky-photometry");
  // overhead at 420 km, the Sun behind the eye (phase ~0): −4.9; half lit at 1 000 km: −1.8
  expect(issMagnitude(420, 0)).toBeCloseTo(-4.93, 2);
  expect(issMagnitude(1000, Math.PI / 2)).toBeCloseTo(-1.8, 6);
  // the fade: none under ¼ px, the whole point gain at ½ (the mesh's flux then)
  expect(pointFadeMag(0.1)).toBe(0);
  expect(pointFadeMag(0.5)).toBeCloseTo(2.5 * Math.log10(g()), 9);
  // half floats as WGSL's unpack2x16float reads them (x low)
  const f16 = (h: number) => {
    const s = h & 0x8000 ? -1 : 1,
      e = (h >> 10) & 31,
      m = h & 1023;
    return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15);
  };
  for (const v of [-5.04, 0, 1.25, 3.0, 5.8, 6.5, -1.46]) expect(f16(halfBits(v))).toBeCloseTo(v, 2);
  const w = packHalf2(-4.5, 5.8);
  expect(f16(w & 0xffff)).toBeCloseTo(-4.5, 2);
  expect(f16(w >>> 16)).toBeCloseTo(5.8, 2);
});

import { expect, test } from "bun:test";
import { blurred, cropped, flicker, flip, type Img, noisy, psnr, sharpness, shifted, ssim } from "./e2e/lib/image-quality";

// RM3 (PLAN-REGLAGES-MACHINES, D24): the quality probes' measures — their witnesses (rule 3) on a synthetic view: the same image
// measured as the same (A/A: FLIP 0, SSIM 1), the injected defects (blur, noise, a shift) seen, and seen more as they grow; FLIP's
// scale read against the paper (black against white near 1); the flicker zero on a still run, seen on a noisy one, and a pan's shift
// found and taken out.

/** a view-like test image: a sky gradient, a horizon, a checkered ground, a few sharp bright points */
function scene(w = 192, h = 128): Img {
  const rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      if (y < h / 2) {
        const t = y / (h / 2);
        rgb[i] = 0.35 + 0.3 * t;
        rgb[i + 1] = 0.5 + 0.25 * t;
        rgb[i + 2] = 0.85;
      } else {
        const c = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? 0.55 : 0.3;
        rgb[i] = c * 0.8;
        rgb[i + 1] = c;
        rgb[i + 2] = c * 0.6;
      }
      if (x % 37 === 5 && y % 23 === 7) rgb[i] = rgb[i + 1] = rgb[i + 2] = 1;
    }
  return { w, h, rgb };
}
const flat = (w: number, h: number, v: number): Img => ({ w, h, rgb: new Float32Array(w * h * 3).fill(v) });

test("A/A: the same image is the same (FLIP 0, SSIM 1, PSNR infinite)", () => {
  const a = scene();
  expect(flip(a, a).mean).toBe(0);
  expect(ssim(a, a)).toBeCloseTo(1, 6);
  expect(psnr(a, a)).toBe(Infinity);
});

test("FLIP's scale: black against white near its maximum (the paper's redistribution: ≈ 0.97), symmetric", () => {
  const k = flip(flat(48, 32, 0), flat(48, 32, 1)).mean;
  expect(k).toBeGreaterThan(0.9);
  expect(k).toBeLessThanOrEqual(1);
  const a = scene(),
    b = noisy(a, 0.05, 3);
  expect(flip(a, b).mean).toBeCloseTo(flip(b, a).mean, 5);
});

test("positive witnesses: blur and noise seen, and seen more as they grow (FLIP up, SSIM down, PSNR down)", () => {
  const a = scene();
  const b1 = blurred(a, 0.8),
    b3 = blurred(a, 2.5),
    n1 = noisy(a, 0.02, 7),
    n2 = noisy(a, 0.08, 7);
  expect(flip(a, b1).mean).toBeGreaterThan(0.005);
  expect(flip(a, b3).mean).toBeGreaterThan(flip(a, b1).mean);
  expect(flip(a, n2).mean).toBeGreaterThan(flip(a, n1).mean);
  expect(ssim(a, b3)).toBeLessThan(ssim(a, b1));
  expect(ssim(a, n2)).toBeLessThan(ssim(a, n1));
  expect(psnr(a, n2)).toBeLessThan(psnr(a, n1));
});

test("positive witness: an image one frame late (shifted 3 px) is seen", () => {
  const a = scene();
  expect(flip(a, shifted(a, 3, 0)).mean).toBeGreaterThan(0.02);
  expect(ssim(a, shifted(a, 3, 0))).toBeLessThan(0.95);
});

test("sharpness: a blurred image is softer, a noisy one reads sharper (the ratio's two sides)", () => {
  const a = scene();
  expect(sharpness(blurred(a, 1.5)) / sharpness(a)).toBeLessThan(0.5);
  expect(sharpness(noisy(a, 0.05, 2)) / sharpness(a)).toBeGreaterThan(1);
});

test("flicker: zero on a still run (A/A), seen on a noisy run", () => {
  const a = scene();
  expect(flicker([a, a, a, a]).mean).toBe(0);
  const run = [1, 2, 3, 4].map((s) => noisy(a, 0.03, s));
  expect(flicker(run).mean).toBeGreaterThan(0.01);
});

test("flicker in a pan: each pair's shift found and taken out (a clean pan flickers nothing); left in, it would", () => {
  const a = scene(240, 128);
  const run = [0, 1, 2, 3].map((k) => cropped(shifted(a, 5 * k, 0), 0, 0, 240, 128));
  const raw = flicker(run, 0),
    aligned = flicker(run, 12);
  expect(aligned.shifts).toEqual([
    [5, 0],
    [5, 0],
    [5, 0],
  ]);
  expect(raw.mean).toBeGreaterThan(0.01);
  expect(aligned.mean).toBeLessThan(1e-6);
  // (a noisy pan: its flicker seen through the alignment)
  const noisyRun = run.map((f, k) => noisy(f, 0.03, k + 1));
  expect(flicker(noisyRun, 12).mean).toBeGreaterThan(0.01);
});

test("FLIP against NVIDIA's reference implementation (flip-evaluator 1.7, LDR, 16 Dec 2026): the same means to 4 decimals", () => {
  // (the pairs written as 8-bit PNGs and measured by the reference — scratch venv, not a dependency —; on a capture of the game too:
  // blur 1 0.0302, blur 3 0.0567, noise 2 % 0.0438, noise 8 % 0.1375, shift 3 px 0.0490, all equal)
  const w = 320,
    h = 200,
    rgb = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3,
        c = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? 0.6 : 0.25;
      rgb[i] = y < h / 2 ? 0.4 : c * 0.8;
      rgb[i + 1] = y < h / 2 ? 0.55 : c;
      rgb[i + 2] = y < h / 2 ? 0.9 : c * 0.6;
    }
  // (8 bits, as the files the reference read)
  const q = (a: Img): Img => ({ ...a, rgb: a.rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))) / 255) });
  const a = q({ w, h, rgb });
  const ref = { blur1: 0.089, blur3: 0.224, noise2: 0.0544, noise8: 0.1561, shift3: 0.1942 };
  const got = {
    blur1: flip(a, q(blurred(a, 1))).mean,
    blur3: flip(a, q(blurred(a, 3))).mean,
    noise2: flip(a, q(noisy(a, 0.02, 5))).mean,
    noise8: flip(a, q(noisy(a, 0.08, 5))).mean,
    shift3: flip(a, q(shifted(a, 3, 0))).mean,
  };
  for (const k of Object.keys(ref) as (keyof typeof ref)[]) expect(Math.abs(got[k] - ref[k])).toBeLessThan(6e-4);
});

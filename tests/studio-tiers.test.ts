// RV5 — the Studio's quality tiers: each tier's fields recognised back (a hand edit leaves it), a job's tier filled in where the job
// is silent, the ratio kept within the GPU's textures, the settings a film holds (its view, the blur's gate for its shutter).

import { expect, test } from "bun:test";
import { withTier } from "../src/renderdialog";
import { convergeOptions, filmSettings, fitRatio, STUDIO_TIERS, TIERS, tierOf } from "../src/studio/tiers";

test("each tier but the draft is recognised from its fields; a field changed leaves it", () => {
  for (const id of STUDIO_TIERS) {
    if (id === "draft") continue;
    expect(tierOf(TIERS[id])).toBe(id);
  }
  expect(tierOf({ ...TIERS.quick, ratio: 1.5 })).toBeNull();
  expect(tierOf({ ...TIERS.balanced, traced: 64 })).toBeNull();
  // (a live tracer: its integrator does not matter)
  expect(tierOf({ ...TIERS.quick, integrator: "reference" })).toBe("quick");
});

test("the tiers grow: ratio, samples, blur, rate", () => {
  expect(TIERS.draft.draft).toBe(true);
  expect(TIERS.draft.wait).toBe("shaders");
  expect(TIERS.quick).toMatchObject({ ratio: 1, subsampling: 1, wait: "all", traced: "live", shutter: 0.5 });
  expect(TIERS.balanced).toMatchObject({ ratio: 2, traced: 16 });
  expect(TIERS.maximal).toMatchObject({ ratio: 2, traced: 64, integrator: "reference", bitrate: "constant" });
});

test("a job's tier fills what the job leaves unsaid, never what it says", () => {
  const j = withTier({ shot: "live", tier: "balanced", shutter: 0 });
  expect(j).toMatchObject({ ratio: 2, traced: 16, shutter: 0, bitrate: "higher", detailReach: "veryFar", draft: false });
  expect(withTier({ shot: "live", tier: "quick" }).detailReach).toBeUndefined();
  expect(withTier({ shot: "live" })).toEqual({ shot: "live" });
});

test("the ratio lowered to fit the device's textures", () => {
  expect(fitRatio(1920, 1080, 2, 16384)).toEqual({ ratio: 2, scale: 1, lowered: false });
  const r = fitRatio(3840, 2160, 2, 7000);
  expect(r.lowered).toBe(true);
  expect(r.ratio).toBeCloseTo(7000 / 3840, 9);
  expect(fitRatio(8192, 100, 2, 8192)).toEqual({ ratio: 1, scale: 1, lowered: true });
});

test("the scene's target kept within the raster's pixel budget: the ratio lowered, a 4K film drawn at a scale under 1", () => {
  const cap = 4_194_304;
  const hd = fitRatio(1920, 1080, 2, 16384, cap);
  expect(hd.lowered).toBe(true);
  expect(hd.scale).toBe(1);
  expect(hd.ratio).toBeGreaterThan(1.4);
  expect(1920 * hd.ratio * 1080 * hd.ratio).toBeLessThanOrEqual(cap);
  const uhd = fitRatio(3840, 2160, 2, 16384, cap);
  expect(uhd.ratio).toBe(1);
  expect(uhd.scale).toBeLessThan(0.71);
  expect(3840 * uhd.scale * 2160 * uhd.scale).toBeLessThanOrEqual(cap);
  // (720p at ratio 2 — the promo's — fits)
  expect(fitRatio(1280, 720, 2, 16384, cap)).toEqual({ ratio: 2, scale: 1, lowered: false });
});

test("a film's held settings: its sub-sampling, its view's given keys, the blur on for a shutter", () => {
  const s = filmSettings({ subsampling: 1, shutter: 0.5, view: { dof: true, lensFlare: undefined }, played: { motionBlur: 0 } });
  expect(s).toEqual({ realtimeSubsampling: 1, motionBlur: 0.5, dof: true });
  expect(filmSettings({ subsampling: 2, shutter: 0, played: { motionBlur: 0.3 } }).motionBlur).toBe(0);
  expect(filmSettings({ subsampling: 1, shutter: 1, played: { motionBlur: 0.3 } }).motionBlur).toBe(0.3);
});

test("the reference integrator's converged frames: 1e-6, a longer cap", () => {
  expect(convergeOptions(16, "high")).toEqual({ spp: 16 });
  expect(convergeOptions(64, "reference")).toMatchObject({ spp: 64, tolerance: 1e-6, capS: 300 });
});

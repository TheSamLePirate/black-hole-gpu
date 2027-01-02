import { expect, test } from "bun:test";
import { Governor } from "../src/game/governor";
import { defaultSettings } from "../src/settings";

// The resolution governor out of main() (src/game/governor.ts; audit AR-12, wave 4.8): the scale a resize makes the targets at, a
// forced scale and its release, the raster's own scale held and moving, the GPU's time averaged per finished frame.

const make = (o: { raster?: boolean; dyn?: boolean } = {}) => {
  const s = defaultSettings();
  s.quality = o.dyn ? "game" : "high";
  s.dynamicResolution = !!o.dyn;
  s.earthRasterScale = 0.75;
  let resizes = 0;
  const renderer = {
    rasterPrimaryNow: !!o.raster,
    rasterHold: false,
    photoStill: false,
    completedFrames: 0,
    lastFrameDense: false,
    lastGpuMs: 0,
  };
  const g = new Governor({
    renderer: renderer as never,
    settings: s,
    canvas: { clientWidth: 1280, clientHeight: 800 } as never,
    resize: () => resizes++,
    benching: () => false,
  });
  return { g, s, renderer, resizes: () => resizes };
};

test("a forced scale first; released, the canvas's again", () => {
  const { g, resizes } = make();
  g.force(0.6);
  expect(g.scaleForResize()).toBe(0.6);
  g.force(3);
  expect(g.forcedScale).toBe(1);
  g.force(null);
  expect(g.renderScale).toBe(1);
  expect(resizes()).toBe(3);
});

test("the raster's own scale without dynamic resolution: the full one held, its ceiling in motion", () => {
  const { g } = make({ raster: true });
  g.heldFor = 1;
  expect(g.rasterScale()).toBe(1);
  g.heldFor = 0;
  g.movingFor = 0.2;
  expect(g.rasterScale()).toBe(0.75);
  expect(g.scaleForResize()).toBe(0.75);
  // (a forced scale takes over the raster's)
  g.forcedScale = 0.5;
  expect(g.rasterScale()).toBeNull();
});

test("the photo mode's view kept to the raster's drawing: the full scale once still, the motion's as it moves", () => {
  for (const dyn of [false, true]) {
    const { g, renderer, resizes } = make({ raster: true, dyn });
    Object.assign(renderer, {
      ...{ rasterHold: true, frameBudget: () => 16, calibrationReady: true, rasterLiteActive: true, resetQualityTiming() {} },
      ...{ tier: { level: 3, capMpx: 9 }, effectiveQuality: () => ({ capped: false }) },
    });
    const run = (photoStill: boolean, n: number) => {
      renderer.photoStill = photoStill;
      for (let k = 0; k < n; k++) {
        g.tick(1 / 30, "realtime");
        g.scaleForResize();
      }
      return g.renderScale;
    };
    const is = (scale: number, full: boolean) => expect([dyn, g.renderScale, g.photoFull]).toEqual([dyn, scale, full]);
    run(false, 60);
    is(0.75, false);
    run(true, 30);
    is(1, true);
    // (one frame as if it had moved: no going back and forth)
    const made = resizes();
    run(false, 1);
    run(true, 30);
    is(1, true);
    expect(resizes()).toBe(made);
    run(false, 30);
    is(0.75, false);
  }
});

test("the GPU's time averaged once per finished frame, not a dense one", () => {
  const { g, renderer } = make();
  renderer.completedFrames = 1;
  renderer.lastGpuMs = 10;
  g.measure();
  g.measure();
  expect(g.gpuEma).toBe(10);
  renderer.completedFrames = 2;
  renderer.lastGpuMs = 20;
  g.measure();
  expect(g.gpuEma).toBeCloseTo(11, 9);
  renderer.completedFrames = 3;
  renderer.lastFrameDense = true;
  renderer.lastGpuMs = 100;
  g.measure();
  expect(g.gpuEma).toBeCloseTo(11, 9);
});

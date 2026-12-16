import { expect, test } from "bun:test";
import { STAGE0_FLOATS, STAGE0_STYLES, type Stage0View, shadowSine, stage0Inputs, stage0Look } from "../src/system/stage0";

// PLAN-REGLAGES-MACHINES B2 — stage 0's inputs (system/stage0.ts): the uniform shaders/stage0.wgsl reads, built from the camera, the
// near body and the hole. The GPU side is proved by the e2e `stage0` (the image drawn, class V).

const base: Stage0View = {
  width: 1600,
  height: 1000,
  frame: 7,
  right: [0, 1, 0],
  up: [0, 0, 1],
  fwd: [1, 0, 0],
  tanH: Math.tan((60 * Math.PI) / 360),
  near: null,
  holeR: null,
  gain: 0.25,
  time: 5000,
};

test("the layout: what is drawn in res.w (1 the body, 2 the hole), the axes and their w as the shader reads them", () => {
  const f = stage0Inputs({
    ...base,
    near: {
      centre: [3, 0, 0],
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      light: [0, 0, 1],
      radius: 12,
    },
    body: stage0Look("earth", true),
    holeR: 40,
  });
  expect(f.length).toBe(STAGE0_FLOATS);
  expect([...f.subarray(0, 4)]).toEqual([1600, 1000, 7, 3]);
  expect(f[7]).toBeCloseTo(base.tanH, 6); // right.w: tan(fov/2)
  expect(f[11]).toBeCloseTo(1.6, 6); // up.w: the aspect
  expect(f[15]).toBeCloseTo(0.25, 6); // fwd.w: the gain
  expect([...f.subarray(16, 20)]).toEqual([3, 0, 0, 1]); // the centre, with air
  expect(f[23]).toBeCloseTo((2 * base.tanH) / 1000, 9); // ax0.w: the pixel's angle
  expect(f[31]).toBeCloseTo(5000 % 4096, 3); // ax2.w: the time, wrapped
  expect(f[35]).toBeCloseTo(shadowSine(40), 6); // light.w: the shadow's sine
  expect(f[43]).toBe(12); // tint.w: the radius, the depth's unit
});

test("nothing near, no hole: only the stars (res.w 0)", () => {
  expect(stage0Inputs(base)[3]).toBe(0);
});

test("the shadow's size: 3√3 M seen from afar, the whole sky at the horizon", () => {
  expect(shadowSine(1e6)).toBeCloseTo((3 * Math.sqrt(3)) / 1e6, 9);
  expect(shadowSine(2)).toBe(1);
  // (from the photon sphere, r = 3: sin α = √3 · √(1/3) = 1 — the shadow half the sky)
  expect(shadowSine(3)).toBeCloseTo(1, 9);
  expect(shadowSine(10)).toBeLessThan(shadowSine(5));
});

test("the looks: the Earth blue, Jupiter ochre, an unknown body grey; the air passed through", () => {
  expect(stage0Look("earth", true).tint[2]).toBeGreaterThan(stage0Look("earth", true).tint[0]);
  expect(stage0Look("jupiter", true).tint[0]).toBeGreaterThan(stage0Look("jupiter", true).tint[2]);
  expect(stage0Look("ceres", false)).toEqual({ air: false, albedo: 0.2, tint: [0.62, 0.62, 0.62], ab: 1 });
  expect(stage0Look("moon", false).air).toBe(false);
});

test("the figures squashed as the tracer squashes them (trace.wgsl EARTH_AB, JUPITER_AB, SATURN_AB)", async () => {
  const src = await Bun.file(new URL("../src/shaders/trace.wgsl", import.meta.url)).text();
  const read = (name: string) => Number(new RegExp(`const ${name} = ([0-9.]+);`).exec(src)?.[1]);
  expect(stage0Look("earth", true).ab).toBeCloseTo(read("EARTH_AB"), 12);
  expect(stage0Look("jupiter", true).ab).toBe(read("JUPITER_AB"));
  expect(stage0Look("saturn", true).ab).toBe(read("SATURN_AB"));
  expect(stage0Inputs({ ...base, body: stage0Look("earth", true) })[39]).toBeCloseTo(read("EARTH_AB"), 6);
});

test("D27 — the look in anim (y), the mesh's lines bound only for style 1 (z), the wall clock wrapped (x), metres per depth unit (w)", () => {
  const f = stage0Inputs({ ...base, style: 1, wire: true, wall: 5000, mPerM: 1476.625 });
  expect([...f.subarray(48, 52)].map((x) => Math.round(x * 1000) / 1000)).toEqual([5000 % 4096, 1, 1, 1476.625]);
  // (the lines bound but another look: not read)
  expect(stage0Inputs({ ...base, style: 3, wire: true })[50]).toBe(0);
  // (the default: the graticule, no lines)
  expect([...stage0Inputs(base).subarray(49, 51)]).toEqual([0, 0]);
  expect(STAGE0_STYLES).toEqual(["grid", "mesh", "scan", "holo"]);
});

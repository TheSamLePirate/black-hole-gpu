import { expect, test } from "bun:test";
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { BODY_GRID_N, BODY_LEVELS_MAX, bodyGridMesh, bodyRasterFrame, bodyRasterShader, reliefMax } from "../src/system/body-raster";
import type { LocalPatch } from "../src/system/local-patch";

test("the body raster's relief reach is the tracer's (trace.wgsl reliefMax)", () => {
  const m = /fn reliefMax\(surf: u32\) -> f32 \{([\s\S]*?)\n\}/.exec(traceWGSL);
  expect(m).not.toBeNull();
  const body = m![1]!;
  for (const [surf, h] of [...body.matchAll(/surf == (\d+)u\) \{ return ([\d.]+); \}/g)].map((x) => [Number(x[1]), Number(x[2])]))
    expect(reliefMax(surf!)).toBe(h!);
  // (the airless worlds and Mars — its craters, P7 —: 500 m; the Earth and the giants, none)
  expect(reliefMax(4 + 1)).toBe(500);
  expect(reliefMax(4 + 2)).toBe(500);
  expect(reliefMax(4 + 0)).toBe(0);
});

test("the vertex shader's library takes the relief and what it calls, with the craters' private globals", () => {
  const src = bodyRasterShader(traceWGSL);
  for (const name of ["fn relief(", "fn reliefBase(", "fn craterRelief(", "fn tfbm(", "fn demH0(", "fn bodyVs(", "fn bodyFs("])
    expect(src).toContain(name);
  expect(src).toContain("var<private> CRATER_GRAD");
  expect(src).toContain("var hdRelief: texture_2d<f32>");
});

test("its module is whole: every structure, function and global its code names is in it", () => {
  const src = bodyRasterShader(traceWGSL).replace(/\/\/.*$/gm, "");
  const BUILT_IN =
    /^(?:if|for|while|switch|return|fn|select|min|max|abs|clamp|mix|floor|ceil|round|trunc|fract|sign|sqrt|exp|exp2|log|log2|pow|sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|dot|cross|length|distance|normalize|reflect|smoothstep|step|saturate|fma|all|any|transpose|determinant|countOneBits|firstLeadingBit|firstTrailingBit|reverseBits|extractBits|insertBits|bitcast|arrayLength|textureLoad|textureSample|textureSampleLevel|textureDimensions|textureNumLayers|textureNumLevels|unpack\w+|pack\w+|vec[234][fuih]?|mat\dx\d[fh]?|f32|u32|i32|bool|array|group|binding|location|builtin|interpolate|workgroup_size|override|var|ptr|degrees|radians|inverseSqrt|modf|frexp|ldexp|dpdx|dpdy|fwidth|discard|loop|let|const|else|textureGather|textureSampleGrad|textureStore|isNan|isInf|size|align)$/;
  const made = new Set([...src.matchAll(/^(?:@[^\n]*\s)?(?:fn|struct)\s+(\w+)/gm), ...src.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]!));
  const called = new Set([...src.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]!));
  expect([...called].filter((c) => !made.has(c) && !BUILT_IN.test(c))).toEqual([]);
  // (and what a function gives back)
  const given = new Set([...src.matchAll(/->\s*([A-Z]\w*)/g)].map((m) => m[1]!));
  expect([...given].filter((g) => !made.has(g))).toEqual([]);
});

test("the grid: the finest level whole, the coarser ones rings about the finer one's square", () => {
  const m = bodyGridMesh();
  const cells = (BODY_GRID_N - 1) ** 2;
  expect(m.vertices.length).toBe(BODY_GRID_N * BODY_GRID_N * 2);
  expect(m.full.length).toBe(cells * 6);
  // (a hole of 60 × 60 cells: the finer level's 64 × 64, a two-cell band drawn by both)
  expect(m.ring.length).toBe((cells - 60 * 60) * 6);
});

test("the frame: the camera's ground point on the tangent plane, the levels to the horizon, the anchor kept", () => {
  const R = 1737e3;
  const mPerM = 1476.625e8;
  const radius = R / mPerM;
  // (3 km over the Moon, the body's axes the camera's)
  const near = {
    centre: [0, 0, -(1 + 3000 / R)],
    axes: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    radius,
    distance: radius * (1 + 3000 / R),
  } as unknown as LocalPatch;
  const camera = { right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1] } as never;
  const view = { near, camera, surf: 5, image: { width: 1600, height: 1000 }, fovDegrees: 60, mPerM, jitter: [0, 0] as [number, number] };
  const f = bodyRasterFrame(view, null)!;
  expect(f).not.toBeNull();
  // (the finest cell 32 m — 3 000 / 100 to a power of two —, the levels reaching ~100 km and more)
  expect(f.uniform[39]).toBe(32);
  // (the reference, whole: its float32 and what that left out, to a tenth of a millimetre — Mann's crevasses are read from it)
  for (let k = 0; k < 3; k++) expect(Math.abs(f.uniform[4 + k]! + f.uniform[32 + k]! - f.anchor.r0[k]!) * 6.4e6).toBeLessThan(1e-4);
  expect(f.levels).toBeGreaterThan(5);
  expect(f.levels).toBeLessThanOrEqual(BODY_LEVELS_MAX);
  // (the reference point is the camera's ground point: the origin R r0 − eye straight down, 3 km)
  expect(Math.hypot(f.uniform[0]!, f.uniform[1]!, f.uniform[2]!)).toBeCloseTo(3000, 0);
  // (a frame after: the anchor kept)
  expect(bodyRasterFrame(view, f.anchor)!.anchor).toBe(f.anchor);
  // (too high — half a radius over the ground —: nothing drawn)
  const high = { ...near, centre: [0, 0, -1.6] } as unknown as LocalPatch;
  expect(bodyRasterFrame({ ...view, near: high }, null)).toBeNull();
  // (a walker 2 m over a measured ground 4 km under the sphere — Mars's Coprates — drawn, its cells over that ground: out of
  // the relief's 500 m below it, nothing was)
  const deep = { ...near, centre: [0, 0, -(1 - 3998 / R)] } as unknown as LocalPatch;
  expect(bodyRasterFrame({ ...view, near: deep }, null)).toBeNull();
  const walker = bodyRasterFrame({ ...view, near: deep, ground: -4000 }, null)!;
  expect(walker).not.toBeNull();
  // (an airless world's finest cell a sixteenth of a metre on foot: its cobbles in the geometry — trace.wgsl airlessRocks)
  expect(walker.uniform[39]).toBe(0.0625);
});

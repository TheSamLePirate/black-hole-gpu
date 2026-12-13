import { expect, test } from "bun:test";
import trace from "../src/shaders/trace.wgsl" with { type: "text" };
import {
  BLUE_Z,
  FORM_COUNT,
  FORM_LEVELS,
  FORM_Z,
  GFORM_COUNT,
  GFORM_LEVELS,
  GFORM_Z,
  NOISE_DEPTH,
  TILE_FRAMES,
  TILE_Z0,
} from "../src/noise3d";
import { GIANT_TILE } from "../src/system/giant-tile";

// The noise texture's halves (PLAN-PLANETES-AAA P9 G8): the tracer reads them where noise3d.ts and giant-tile.ts write
// them — the noises in slices 1–128 between their guards, the giants' tile from TILE_Z0, its frames in time, blue noise,
// Earth weather atlas, and giant-planet Cloud Lab formation atlas.

const constOf = (name: string) => Number(trace.match(new RegExp(`^const ${name} = ([\\d.]+);`, "m"))?.[1]);

test("the tracer's noise and tile slices are the textures'", () => {
  expect(constOf("NOISE_DZ")).toBe(NOISE_DEPTH);
  expect(constOf("GTILE_Z0")).toBe(TILE_Z0);
  expect(constOf("GTILE_FRAMES")).toBe(TILE_FRAMES);
  // (the noises and their guards, then the tile's guard: its first frame just after)
  expect(TILE_Z0).toBe(128 + 2 + 1);
  // (the tile's last guard, then the blue noise's slice — PLAN-GEANTES-VOLUME V6 —, before the weather atlas)
  expect(TILE_Z0 + TILE_FRAMES + 1).toBe(BLUE_Z);
  expect(constOf("BLUE_Z")).toBe(BLUE_Z);
  expect(BLUE_Z + 1).toBe(FORM_Z);
  expect(constOf("FORM_Z")).toBe(FORM_Z);
  expect(constOf("FORM_LEVELS")).toBe(FORM_LEVELS);
  expect(FORM_Z + FORM_COUNT * FORM_LEVELS).toBe(GFORM_Z);
  expect(constOf("GFORM_Z")).toBe(GFORM_Z);
  expect(constOf("GFORM_LEVELS")).toBe(GFORM_LEVELS);
  expect(GFORM_Z + GFORM_COUNT * GFORM_LEVELS).toBe(NOISE_DEPTH);
});

test("the tile's flow is unstable where it should be: its jets roll up (U0 n² > β), its steps within the CFL", () => {
  const { jetU, jetN, beta, dt } = GIANT_TILE;
  expect(jetU * jetN * jetN).toBeGreaterThan(beta);
  // (the jets' speed over a cell of the 128² square, a step: under half a cell)
  expect((jetU * dt) / ((2 * Math.PI) / 128)).toBeLessThan(0.5);
});

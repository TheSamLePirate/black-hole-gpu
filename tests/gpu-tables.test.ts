import { expect, test } from "bun:test";
import {
  PATH_CHUNK,
  PATH_MAX,
  TABLE_LUT,
  TABLE_PATH,
  TABLE_SH,
  TABLE_TERRAIN,
  TABLE_SKY,
  TABLE_SUN,
  SUN_SHADOW_VEC4S,
  SKY_AMBIENT_VEC4S,
  CSM_VEC4S,
  TSM_VEC4S,
  TABLE_VEC4S,
  TABLE_WALK,
  TABLE_WARP,
  TABLE_GEOID,
  TABLE_RING,
  TABLE_WIND,
  WIND_VEC4S,
  TABLE_RINGSUM,
  RINGSUM_VEC4S,
  TABLE_TERRAIN_PREV,
  TABLE_HORIZON,
  HORIZON_VEC4S,
  TABLE_EARTH_HORIZON,
  EARTH_HORIZON_VEC4S,
  TABLE_TOPS,
  TERRAIN_PREV_VEC4S,
  TOPS_VEC4S,
  RING_VEC4S,
  RING_N,
  RING_R0_KM,
  GEOID_VEC4S,
  TABLE_ORTHO,
  ORTHO_VEC4S,
  TABLE_WATER,
  WATER_VEC4S,
  TABLE_SHORE,
  SHORE_VEC4S,
  TABLE_SWELL,
  TABLE_PHOTO_ZOOM,
  PHOTO_ZOOM_VEC4S,
  SWELL_VEC4S,
  TABLE_REFR,
  TABLE_TLUT,
  TABLE_CLV,
  TABLE_MIR,
  TABLE_LIFT,
  LIFT_VEC4S,
  TABLE_PREFR,
  PREFR_VEC4S,
  TABLE_CSM,
  TABLE_WXGRID,
  TLUT_VEC4S,
  WXGRID_VEC4S,
  CLV_VEC4S,
  MIRAGE_VEC4S,
  REFR_VEC4S,
} from "../src/gpu-tables";
import { GEOID_H, GEOID_W } from "../src/system/geoid-grid";
import { SHORE_HEADER_VEC4S, SHORE_NODE_VEC4S, SWELL_HEADER_VEC4S, SWELL_NODE_VEC4S } from "../src/system/earth-shore-layout";
import { GIANT_WINDS } from "../src/system/giant-winds";
import { GIANT_TOPS_TABLE } from "../src/system/giant-tops";
import { TERRAIN_CACHE_VEC4S } from "../src/system/terrain-cache-layout";
import { WARP_LEVELS, WARP_N } from "../src/system/warp-grid";
import { sceneryShader } from "../src/system/scenery";
import { SCENERY_STORAGE_LIMIT } from "../src/system/scenery-data";

// The tracer's read-only tables in one buffer (PLAN-MONDE M9): the offsets the renderer writes at are the
// ones trace.wgsl reads at — 8 storage buffers at WebGPU's default, one optional worldwide scenery buffer.

const wgsl = await Bun.file(`${import.meta.dir}/../src/shaders/trace.wgsl`).text();
const constU = (name: string) => Number(new RegExp(`const ${name} = (\\d+)u;`).exec(wgsl)![1]);

test("the tables' offsets: the renderer's and the shader's the same", () => {
  // (T7: the sea's water, last)
  expect(constU("WATER_OFF")).toBe(TABLE_WATER);
  expect(TABLE_WATER).toBe(TABLE_EARTH_HORIZON + EARTH_HORIZON_VEC4S);
  expect(constU("SHORE_OFF")).toBe(TABLE_SHORE);
  expect(TABLE_SHORE).toBe(TABLE_WATER + WATER_VEC4S);
  expect(constU("SHORE_HEADER_VEC4S")).toBe(SHORE_HEADER_VEC4S);
  expect(constU("SHORE_NODE_VEC4S")).toBe(SHORE_NODE_VEC4S);
  expect(constU("REFR_OFF")).toBe(TABLE_REFR);
  expect(TABLE_REFR).toBe(TABLE_SHORE + SHORE_VEC4S);
  expect(constU("SWELL_OFF")).toBe(TABLE_SWELL);
  expect(constU("SWELL_HEADER_VEC4S")).toBe(SWELL_HEADER_VEC4S);
  expect(constU("SWELL_NODE_VEC4S")).toBe(SWELL_NODE_VEC4S);
  expect(TABLE_TLUT).toBe(TABLE_REFR + REFR_VEC4S);
  expect(constU("TLUT_OFF")).toBe(TABLE_TLUT);
  expect(TABLE_WXGRID).toBe(TABLE_TLUT + TLUT_VEC4S);
  expect(constU("WXGRID_OFF")).toBe(TABLE_WXGRID);
  expect(TABLE_CLV).toBe(TABLE_WXGRID + WXGRID_VEC4S);
  expect(constU("CLV_OFF")).toBe(TABLE_CLV);
  expect(constU("TABLE_CSM_OFF")).toBe(TABLE_CSM);
  expect(TABLE_MIR).toBe(TABLE_CLV + CLV_VEC4S);
  expect(TABLE_LIFT).toBe(TABLE_MIR + MIRAGE_VEC4S);
  expect(constU("LIFT_OFF")).toBe(TABLE_LIFT);
  expect(TABLE_PREFR).toBe(TABLE_LIFT + LIFT_VEC4S);
  expect(constU("PREFR_OFF")).toBe(TABLE_PREFR);
  expect(TABLE_SWELL).toBe(TABLE_PREFR + PREFR_VEC4S);
  expect(constU("PHOTO_ZOOM_OFF")).toBe(TABLE_PHOTO_ZOOM);
  expect(TABLE_PHOTO_ZOOM).toBe(TABLE_SWELL + SWELL_VEC4S);
  expect(TABLE_VEC4S).toBe(TABLE_PHOTO_ZOOM + PHOTO_ZOOM_VEC4S);
  expect(constU("SH_BASE")).toBe(TABLE_SH);
  expect(constU("LUT_OFF")).toBe(TABLE_LUT);
  expect(constU("PATH_OFF")).toBe(TABLE_PATH);
  expect(constU("PATH_MAX")).toBe(PATH_MAX);
  expect(constU("PATH_CHUNK")).toBe(PATH_CHUNK);
  expect(TABLE_WALK).toBe(TABLE_PATH + PATH_MAX + PATH_MAX / PATH_CHUNK);
  expect(TABLE_WARP).toBe(TABLE_WALK + Math.ceil((65 * 65) / 4));
  expect(constU("WARP_OFF")).toBe(TABLE_WARP);
  expect(constU("SKY_OFF")).toBe(TABLE_SKY);
  expect(constU("SUNI_OFF")).toBe(TABLE_SUN + 5);
  expect(constU("WARP_LEVELS")).toBe(WARP_LEVELS);
  expect(constU("WARP_N")).toBe(WARP_N);
  expect(TABLE_TERRAIN).toBe(TABLE_WARP + WARP_LEVELS * WARP_N * WARP_N);
  expect(TABLE_VEC4S).toBe(
    TABLE_TERRAIN +
      TERRAIN_CACHE_VEC4S +
      SUN_SHADOW_VEC4S +
      SKY_AMBIENT_VEC4S +
      CSM_VEC4S +
      TSM_VEC4S +
      GEOID_VEC4S +
      ORTHO_VEC4S +
      RING_VEC4S +
      WIND_VEC4S +
      RINGSUM_VEC4S +
      TOPS_VEC4S +
      TERRAIN_PREV_VEC4S +
      HORIZON_VEC4S +
      EARTH_HORIZON_VEC4S +
      WATER_VEC4S +
      SHORE_VEC4S +
      REFR_VEC4S +
      TLUT_VEC4S +
      WXGRID_VEC4S +
      CLV_VEC4S +
      MIRAGE_VEC4S +
      LIFT_VEC4S +
      PREFR_VEC4S +
      SWELL_VEC4S +
      PHOTO_ZOOM_VEC4S,
  );
  expect(constU("GEOID_OFF")).toBe(TABLE_GEOID);
  expect(constU("ORTHO_OFF")).toBe(TABLE_ORTHO);
  expect(TABLE_ORTHO).toBe(TABLE_GEOID + GEOID_VEC4S);
  expect(TABLE_RING).toBe(TABLE_ORTHO + ORTHO_VEC4S);
  expect(TABLE_WIND).toBe(TABLE_RING + RING_VEC4S);
  expect(TABLE_RINGSUM).toBe(TABLE_WIND + WIND_VEC4S);
  expect(TABLE_TOPS).toBe(TABLE_RINGSUM + RINGSUM_VEC4S);
  expect(TABLE_TERRAIN_PREV).toBe(TABLE_TOPS + TOPS_VEC4S);
  expect(TABLE_HORIZON).toBe(TABLE_TERRAIN_PREV + TERRAIN_PREV_VEC4S);
  expect(TABLE_EARTH_HORIZON).toBe(TABLE_HORIZON + HORIZON_VEC4S);
  expect(constU("TOPS_OFF")).toBe(TABLE_TOPS);
  expect(GIANT_TOPS_TABLE.length).toBe(TOPS_VEC4S * 4);
  expect(constU("RINGSUM_OFF")).toBe(TABLE_RINGSUM);
  expect(constU("WIND_OFF")).toBe(TABLE_WIND);
  expect(GIANT_WINDS.length).toBeLessThanOrEqual(WIND_VEC4S * 4);
  expect(constU("RING_OFF")).toBe(TABLE_RING);
  expect(constU("RING_N")).toBe(RING_N);
  expect(Number(/const RING_R0_KM = ([\d.]+);/.exec(wgsl)?.[1])).toBe(RING_R0_KM);
  expect([constU("GEOID_W"), constU("GEOID_H")]).toEqual([GEOID_W, GEOID_H]);
});

test("the trace stage retains eight-buffer compatibility and requires only one optional scenery buffer", () => {
  const storage = (code: string) => [...code.matchAll(/@group\(0\) @binding\((\d+)\) var<storage/g)].map((m) => Number(m[1]));
  // (the probe's own entry point binds its buffer at 12 — not in the main layout)
  const main = storage(wgsl).filter((b) => b !== 12);
  expect(main.length).toBeLessThanOrEqual(SCENERY_STORAGE_LIMIT);
  const baseline = storage(sceneryShader(wgsl, false)).filter((b) => b !== 12);
  expect(baseline.length).toBeLessThanOrEqual(8);
  expect(main.filter((b) => !baseline.includes(b))).toEqual([32]);
});

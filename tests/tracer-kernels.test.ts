import { describe, expect, test } from "bun:test";
import { InlineModel, prune } from "../scripts/lib/wgsl-inline";
import {
  FEATURE_TERRAIN_CACHE,
  FEATURE_TERRAIN_RASTER,
  liteByTiles,
  tracerConstants,
  tracerEntryPoint,
} from "../src/system/tracer-kernels";

describe("tracer kernels: the constants of a features key", () => {
  test("feature bits map to their HAS_* constants", () => {
    const c = tracerConstants(4 | 512, "main");
    expect(c.HAS_JET).toBe(1);
    expect(c.HAS_KERR).toBe(1);
    expect(c.HAS_BODIES).toBe(0);
    expect(c.DISC_ONLY).toBe(0);
    expect(c.QUALITY_PIPELINE).toBe(0);
  });
  test("the discs' kernel is main with DISC_ONLY, without the raster or the cache", () => {
    const key = 128 | FEATURE_TERRAIN_CACHE | FEATURE_TERRAIN_RASTER;
    const c = tracerConstants(key, "discs", { rasterHint: true });
    expect(tracerEntryPoint("discs")).toBe("main");
    expect(c.DISC_ONLY).toBe(1);
    expect(c.HAS_TERRAIN_RASTER).toBe(0);
    expect(c.HAS_TERRAIN_CACHE).toBe(0);
  });
  test("the raster's material kernels carry the runways' code; main does not without the bit", () => {
    const key = 128 | FEATURE_TERRAIN_RASTER;
    expect(tracerConstants(key, "shadeLite", { rasterHint: true }).HAS_RWY).toBe(1);
    expect(tracerConstants(key, "main", { rasterHint: true }).HAS_RWY).toBe(0);
    expect(tracerConstants(key, "shadeLite", { rasterHint: true, quality: true }).HAS_RWY).toBe(0);
  });
  test("the raster's distances only where the device takes them, never in the quality kernel", () => {
    const key = 128 | FEATURE_TERRAIN_RASTER;
    expect(tracerConstants(key, "main", { rasterHint: false }).HAS_TERRAIN_RASTER).toBe(0);
    expect(tracerConstants(key, "main", { rasterHint: true }).HAS_TERRAIN_RASTER).toBe(1);
    expect(tracerConstants(key, "main", { rasterHint: true, quality: true }).HAS_TERRAIN_RASTER).toBe(0);
    expect(tracerConstants(key, "env", { rasterHint: true }).HAS_TERRAIN_RASTER).toBe(0);
  });
  test("cost view and tune from the key's high bits", () => {
    const c = tracerConstants(3 << 16, "main", { tune: { TUNE_AIR_N: 8 } });
    expect(c.COST_VIEW).toBe(3);
    expect(c.TUNE_AIR_N).toBe(8);
  });
});

describe("the inline-size analyzer", () => {
  const src = `
override HAS_X: bool = true;
fn big() -> f32 { let a = 1.0;
  let b = 2.0;
  return a + b; }
fn helper() -> bool { return HAS_X && true; }
fn user() -> f32 {
  var seg = 0u;
  let on = HAS_X && seg == 0u;
  if (on) { seg = 1u; }
  if (seg == 1u) { return big() + big(); }
  if (helper()) { return big(); }
  return 0.0;
}
@compute @workgroup_size(1)
fn main() { let x = user() + big(); }
`;
  test("calls are inlined copies", () => {
    const m = new InlineModel(src, { HAS_X: 1 });
    // (big: 3 lines; user calls it 3 times; main once more)
    expect(m.size("main").inlined).toBeGreaterThan(m.size("main").unique);
    expect(m.multipliers("main").find((x) => x.name === "big")?.copies).toBe(4);
  });
  test("branches dead under the constants are pruned, through locals, helpers and constant vars", () => {
    const m = new InlineModel(src, { HAS_X: 0 });
    // (on false → seg never 1 → its block gone; helper() false → its block gone: big only from main)
    expect(m.multipliers("main").find((x) => x.name === "big")?.copies).toBe(1);
  });
  test("prune keeps live blocks", () => {
    expect(prune("if (HAS_X && y) { a(); }", { HAS_X: 1 }, new Set())).toContain("a()");
    expect(prune("if (HAS_X && y) { a(); }", { HAS_X: 0 }, new Set())).not.toContain("a()");
    expect(prune("if (HAS_X || y) { a(); }", { HAS_X: 0 }, new Set())).toContain("a()");
  });
  // (EW2's fourth lot: a disjunction is false when each of its terms is — `(HAS_RWY || HAS_SCENERY) && WS.w > 0.5` with both off;
  // before, a `||` anywhere left the condition alone, windsockShade compiled in kernels without either)
  test("a disjunction whose every term is false is pruned; one live term keeps it", () => {
    const none = { HAS_X: 0, HAS_Y: 0 };
    expect(prune("if ((HAS_X || HAS_Y) && z) { a(); }", none, new Set())).not.toContain("a()");
    expect(prune("if (HAS_X || HAS_Y) { a(); }", none, new Set())).not.toContain("a()");
    expect(prune("if (HAS_X && q || K == 2u && r) { a(); }", { HAS_X: 0, K: 1 }, new Set())).not.toContain("a()");
    expect(prune("if ((HAS_X || HAS_Y) && z) { a(); }", { HAS_X: 0, HAS_Y: 1 }, new Set())).toContain("a()");
    expect(prune("if (HAS_X && q || r) { a(); }", { HAS_X: 0 }, new Set())).toContain("a()");
    expect(prune("if (HAS_X || f(a || b)) { a(); }", { HAS_X: 0 }, new Set())).toContain("a()");
    // (the else of a pruned disjunction kept)
    expect(prune("if (HAS_X || HAS_Y) { a(); } else { b(); }", none, new Set())).toContain("b()");
  });
});

describe("the source specialisation (P1b)", () => {
  const src = `
override HAS_A: bool = true;
@group(0) @binding(1) var<storage, read> table: array<vec4f>;
fn onlyA() -> f32 { return table[0].x; }
@group(0) @binding(2) var<storage, read> other: array<vec4f>;
fn always() -> f32 { return other[0].y; }
// a comment
fn helper(k: u32) -> bool { return HAS_A && k > 0u; }
fn user(k: u32) -> f32 {
  var r = 0.0;
  if (HAS_A) { r += onlyA(); }
  if (helper(k)) { r += 1.0; } else { r -= 1.0; }
  if (HAS_A || k > 2u) { r += 2.0; }
  return r + always();
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) { let x = user(gid.x); }
@compute @workgroup_size(64)
fn other2() { let y = always(); }
`;
  test("dead branches and the functions only they reached go; the module's declarations stay", async () => {
    const { WgslSpecialiser } = await import("../src/system/wgsl-specialise");
    const out = new WgslSpecialiser(src).specialise({ HAS_A: 0 }, "main");
    expect(out).not.toContain("fn onlyA");
    expect(out).not.toContain("fn other2");
    expect(out).toContain("var<storage, read> table");
    expect(out).toContain("var<storage, read> other");
    expect(out).toContain("fn always");
    expect(out).toContain("override HAS_A");
    // (the else of a dead if kept; an || condition left alone)
    expect(out).toContain("r -= 1.0");
    expect(out).toContain("HAS_A || k > 2u");
    expect(out).not.toContain("a comment");
  });
  test("entry-only pruning visits exactly the full analyser's live calls across key changes", async () => {
    const { WgslSpecialiser } = await import("../src/system/wgsl-specialise");
    const shader = new WgslSpecialiser(src);
    for (const HAS_A of [0, 1, 0]) {
      const all = shader.bodies({ HAS_A });
      const live = shader.bodies({ HAS_A }, "main");
      expect(live.has("onlyA")).toBe(Boolean(HAS_A));
      expect(new Set(live.keys())).toEqual(shader.reach(all, "main"));
      for (const [name, body] of live) expect(body).toBe(all.get(name)!);
    }
  });
  test("live branches untouched", async () => {
    const { WgslSpecialiser } = await import("../src/system/wgsl-specialise");
    const out = new WgslSpecialiser(src).specialise({ HAS_A: 1 }, "main");
    expect(out).toContain("fn onlyA");
    expect(out).toContain("r += onlyA()");
    expect(out).toContain("r += 1.0");
  });
  test("a local of a module name, or declared twice, is not taken for a constant", async () => {
    const { WgslSpecialiser } = await import("../src/system/wgsl-specialise");
    const s2 = `
override HAS_A: bool = false;
fn f(on: bool) -> f32 {
  if (on) { return 1.0; }
  { let on2 = HAS_A && true; if (on2) { return 2.0; } }
  { let on3 = HAS_A; }
  { let on3 = true; if (on3) { return 3.0; } }
  return 0.0;
}
@compute @workgroup_size(1)
fn main() { let x = f(true); }
`;
    const out = new WgslSpecialiser(s2).specialise({}, "main");
    expect(out).toContain("return 1.0");
    expect(out).not.toContain("return 2.0");
    expect(out).toContain("return 3.0");
  });
});

describe("the Earth-raster profile (P3)", () => {
  test("one set of constants for the whole flight: the bits that come and go fixed", async () => {
    const { FEATURE_RASTER_PRIMARY } = await import("../src/system/tracer-kernels");
    const base = 128 | 512 | 64 | 32 | FEATURE_TERRAIN_RASTER | FEATURE_RASTER_PRIMARY;
    for (const entry of ["main", "env", "shadeLite", "shadeWater", "clouds", "discs"] as const) {
      const a = tracerConstants(base, entry, { rasterHint: true });
      // (surface, scenery, weather, aurora, a shadow: whatever the key says, the same constants)
      for (const bits of [4096, 8192, 4096 | 8192, 1024, 16384, 2048, 1024 | 4096 | 8192 | 16384 | 2048])
        expect(tracerConstants(base | bits, entry, { rasterHint: true })).toEqual(a);
    }
    // (the material's kernels carry the surface's and the scenery's code; the traced ones do not)
    expect(tracerConstants(base, "shadeLite", { rasterHint: true }).HAS_SCENERY).toBe(1);
    expect(tracerConstants(base, "main", { rasterHint: true }).HAS_SCENERY).toBe(0);
    expect(tracerConstants(base, "main", { rasterHint: true }).HAS_SURFACE).toBe(0);
    expect(tracerConstants(base, "main", { rasterHint: true }).HAS_WX).toBe(1);
    // (the refining kernel — photo mode — and keys without the profile untouched)
    expect(tracerConstants(base | 8192, "main", { quality: true }).HAS_SCENERY).toBe(1);
    expect(tracerConstants((base & ~FEATURE_RASTER_PRIMARY) | 8192, "main", { rasterHint: true }).HAS_SCENERY).toBe(1);
    expect(tracerConstants(base & ~FEATURE_RASTER_PRIMARY, "main", { rasterHint: true }).HAS_WX).toBe(0);
  });
  test("the Earth's main without the near ground — the far ground's mesh draws it —, nothing else's", async () => {
    const { FEATURE_RASTER_PRIMARY, NEAR_KIND_SHIFT } = await import("../src/system/tracer-kernels");
    const raster = 128 | 512 | FEATURE_TERRAIN_RASTER | FEATURE_RASTER_PRIMARY;
    const earth = raster | (1 << NEAR_KIND_SHIFT);
    const ground = (key: number, entry: Parameters<typeof tracerConstants>[1], o = {}) =>
      tracerConstants(key, entry, { rasterHint: true, ...o }).NEAR_GROUND;
    expect(ground(earth, "main")).toBe(0);
    // (its light probe, its material: the ground theirs)
    for (const entry of ["env", "shadeLite", "discs"] as const) expect(ground(earth, entry)).toBe(1);
    // (the lever off, over the raster's ceiling, photo mode, another world's raster: the ground traced)
    expect(ground(earth, "main", { farGround: false })).toBe(1);
    expect(ground(earth & ~FEATURE_RASTER_PRIMARY, "main")).toBe(1);
    expect(ground(earth, "main", { quality: true })).toBe(1);
    for (const kind of [2, 3, 5, 8]) expect(ground(raster | (kind << NEAR_KIND_SHIFT), "main")).toBe(1);
  });
  test("CLOUD_MARCH: out of the Earth-raster profile's main alone, and only where the cloud pass draws them", async () => {
    const { FEATURE_RASTER_PRIMARY, NEAR_KIND_SHIFT } = await import("../src/system/tracer-kernels");
    const raster = 128 | 512 | FEATURE_TERRAIN_RASTER | FEATURE_RASTER_PRIMARY;
    const earth = raster | (1 << NEAR_KIND_SHIFT);
    const march = (key: number, entry: Parameters<typeof tracerConstants>[1], o = {}) =>
      tracerConstants(key, entry, { rasterHint: true, ...o }).CLOUD_MARCH;
    expect(march(earth, "main")).toBe(0);
    for (const entry of ["env", "clouds", "discs"] as const) expect(march(earth, entry)).toBe(1);
    // (no cloud pass, the far ground traced again — a ridge before a cloud —, photo mode, the profile off, another world)
    expect(march(earth, "main", { cloudPass: false })).toBe(1);
    expect(march(earth, "main", { farGround: false })).toBe(1);
    expect(march(earth, "main", { quality: true })).toBe(1);
    expect(march(earth & ~FEATURE_RASTER_PRIMARY, "main")).toBe(1);
    for (const kind of [2, 3, 5, 8]) expect(march(raster | (kind << NEAR_KIND_SHIFT), "main")).toBe(1);
  });
  test("LITE_TILES: the Earth-raster profile's material launched by tiles, in two kernels; elsewhere over the whole screen", async () => {
    const { FEATURE_RASTER_PRIMARY, NEAR_KIND_SHIFT } = await import("../src/system/tracer-kernels");
    const raster = 128 | 512 | FEATURE_TERRAIN_RASTER | FEATURE_RASTER_PRIMARY;
    const earth = raster | (1 << NEAR_KIND_SHIFT);
    const tiles = (key: number, entry: Parameters<typeof tracerConstants>[1]) =>
      tracerConstants(key, entry, { rasterHint: true }).LITE_TILES;
    expect(tiles(earth, "shadeLite")).toBe(1);
    expect(tiles(earth, "shadeLiteBare")).toBe(2);
    expect(tiles(earth, "shadeLiteUnder")).toBe(3);
    expect(liteByTiles(earth)).toBe(true);
    // (its light's by the same tiles, in two kernels too; its finishing's: every pixel)
    expect(tiles(earth, "shadeLiteLight")).toBe(1);
    expect(tiles(earth, "shadeLiteLightBare")).toBe(2);
    for (const entry of ["shadeLiteFinish", "main", "env"] as const) expect(tiles(earth, entry)).toBe(0);
    // (another world's ground, any near body's, the profile off: the whole screen — the renderer launches it so by the same test)
    for (const key of [...[0, 2, 3, 5, 8].map((k) => raster | (k << NEAR_KIND_SHIFT)), earth & ~FEATURE_RASTER_PRIMARY]) {
      expect(tiles(key, "shadeLite")).toBe(0);
      expect(liteByTiles(key)).toBe(false);
    }
    // (the two differ by that constant alone)
    const { LITE_TILES: _a, ...whole } = tracerConstants(earth, "shadeLite", { rasterHint: true });
    const { LITE_TILES: _b, ...bare } = tracerConstants(earth, "shadeLiteBare", { rasterHint: true });
    expect(bare).toEqual(whole);
  });
});

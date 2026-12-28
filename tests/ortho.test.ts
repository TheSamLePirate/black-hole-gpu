import { expect, test } from "bun:test";
import {
  eoxColour,
  LEVELS,
  ORTHO_BINDINGS,
  ORTHO_FIT,
  orthoColour,
  orthoImageryWgsl,
  orthoUrl,
  tileLayout,
  withOrthoImagery,
} from "../src/system/earth-tiles";
import { eoxUnder, eoxUrl } from "../src/system/earth-tiles";
import { usgsEmpty, usgsHoles } from "../src/system/usa-ground";
import { imageryWords, orthoWords } from "../src/system/tile-decode";

// (25 Dec 2026: the USGS's mosaic leaves Edwards' range out — the tiles across its border, transparent past it, drew a dark lake)
test("an orthophoto with a hole: EOX's imagery there, the photograph elsewhere", () => {
  const n = 256 * 256;
  const photo = new Uint8ClampedArray(4 * n),
    under = new Uint8ClampedArray(4 * n),
    night = new Uint8ClampedArray(4 * n);
  for (let i = 0; i < n; i++) {
    // (its right half transparent: zeros)
    if (i % 256 < 128) photo.set([120, 110, 90, 255], 4 * i);
    under.set([150, 130, 100, 255], 4 * i);
  }
  const eox = imageryWords(under, night, null, true)[0]! & 0xffffff;
  for (const words of [imageryWords(photo, night, ORTHO_FIT, true, null, under), orthoWords(photo, ORTHO_FIT, under)]) {
    expect(words[200]! & 0xffffff).toBe(eox);
    expect(words[10]! & 0xffffff).toBe(orthoWords(photo, ORTHO_FIT)[10]! & 0xffffff);
  }
  // (the positive witness: without it, the hole is black)
  expect(imageryWords(photo, night, ORTHO_FIT, true)[200]! & 0xffffff).toBe(1);
  const png = (size: number) => ({ type: "image/png", size });
  expect([usgsHoles(png(1347)), usgsHoles(png(872)), usgsEmpty(png(872)), usgsHoles({ type: "image/jpeg", size: 9000 })]).toEqual([
    true,
    false,
    true,
    false,
  ]);
  expect(eoxUnder(14, 5, 7)).toEqual({ url: eoxUrl(14, 5, 7), crop: null });
  expect(eoxUnder(16, 4 * 5 + 3, 4 * 7 + 1)).toEqual({ url: eoxUrl(14, 5, 7), crop: [192, 64, 64] });
});

test("the orthophotos' colours: the survey's brightness brought to the Earth's, a white kept white, a dark field greened", () => {
  const [r, g, b] = orthoColour(255, 255, 255);
  expect(Math.abs(r - g)).toBeLessThanOrEqual(1);
  expect(Math.abs(g - b)).toBeLessThanOrEqual(1);
  // (a mid grey darkened — the survey 2.7 times the ground's light on average —, its hue barely moved)
  const grey = orthoColour(128, 128, 128);
  expect(grey[1]).toBeLessThan(110);
  expect(Math.abs(grey[0] - grey[1])).toBeLessThan(12);
  // (a dark green field: darker, its blue taken down as the Blue Marble's ground has it)
  const field = orthoColour(70, 90, 60);
  expect(field[1]).toBeLessThan(90);
  expect(field[2]).toBeLessThan(field[0]);
  expect(orthoColour(0, 0, 0)).toEqual([0, 0, 0]);
});

// (B14, 28 Dec 2026: the promenade of Nice, Paris's streets drawn as lawns)
test("the leaves' gains on the leaves alone: a street stays grey, a lagoon turquoise, a tile roof red, a wood green", () => {
  const spread = (c: number[]) => Math.max(...c) - Math.min(...c);
  for (const v of [60, 90, 120, 150, 180]) {
    expect(spread(orthoColour(v, v, v))).toBeLessThanOrEqual(2);
    // (a shadow in a street, bluish: never turned green)
    const s = orthoColour(v - 8, v, v + 8);
    expect(s[2]).toBeGreaterThanOrEqual(s[1]);
  }
  const lagoon = orthoColour(90, 150, 155);
  expect(lagoon[2]).toBeGreaterThanOrEqual(lagoon[1]);
  const roof = orthoColour(165, 115, 100);
  expect(roof[0]).toBeGreaterThan(roof[1] * 1.3);
  const wood = orthoColour(62, 78, 58);
  expect(wood[1]).toBeGreaterThan(wood[0] * 1.2);
  expect(wood[1]).toBeGreaterThan(wood[2] * 1.4);
  // (no step along a hue: from the grey to the leaf by single levels, no channel jumps)
  let was = orthoColour(80, 90, 90);
  for (let b = 89; b >= 50; b--) {
    const c = orthoColour(80, 90, b);
    for (let k = 0; k < 3; k++) expect(Math.abs(c[k]! - was[k]!)).toBeLessThanOrEqual(5);
    was = c;
  }
});

test("the orthophotos out of the relief's texture (T9a: their own filtered texture), its stub and reader", () => {
  // (the relief's layers alone: one a level at the normal reach, the 2048² layers whole)
  expect(tileLayout(1024, Array(LEVELS).fill(1024)).layers).toBe(LEVELS);
  expect(tileLayout(2048, Array(LEVELS).fill(2048)).layers).toBe(LEVELS);
  const stub =
    "a\n// BEGIN_ORTHO_IMAGERY x\nfn orthoAt(k: u32, uv: vec2f, lod: f32) -> vec4f { return vec4f(0.0); }\n// END_ORTHO_IMAGERY\nb";
  expect(withOrthoImagery(stub, false)).toBe(stub);
  const on = withOrthoImagery(stub, true);
  expect(on).toContain(`@binding(${ORTHO_BINDINGS[0]}) var orthoTex: texture_2d_array<f32>;`);
  expect(on).toContain(`@binding(${ORTHO_BINDINGS[1]}) var orthoSamp: sampler;`);
  expect(on).toContain("textureSampleGrad(orthoTex, orthoSamp, uv, k, gx, gy)");
  // (T9b: the relief levels' imagery — the 2048² texture's binding, both readers)
  expect(on).toContain(`@binding(${ORTHO_BINDINGS[2]}) var imgTex2k: texture_2d_array<f32>;`);
  expect(on).toContain("fn tileImgAt(l: u32, p: vec2f, lod: f32) -> vec4f {");
  expect(on).toContain("fn tileImgGrad(l: u32, p: vec2f, gx: vec2f, gy: vec2f) -> vec4f {");
  expect(() => withOrthoImagery("nothing", true)).toThrow();
  // (PLAN-J1 J1-3: the same module for another pipeline — a raster fragment's group and bindings —, the tracer's its own)
  expect(on).toContain(orthoImageryWgsl(0, ORTHO_BINDINGS));
  const raster = orthoImageryWgsl(1, [0, 1, 2]);
  expect(raster).toContain("@group(1) @binding(0) var orthoTex: texture_2d_array<f32>;");
  expect(raster).toContain("@group(1) @binding(2) var imgTex2k: texture_2d_array<f32>;");
  expect(raster.replace(/@group\(1\) @binding\(\d\)/g, "")).toBe(
    orthoImageryWgsl(0, ORTHO_BINDINGS).replace(/@group\(0\) @binding\(\d+\)/g, ""),
  );
  expect(orthoUrl(17, 66391, 45092)).toContain(
    "LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=17&TILEROW=45092&TILECOL=66391",
  );
});

test("T8a: a tile's words as the decode worker makes them — the colours' fits per pixel, the lights in alpha, no image never 0", () => {
  const n = 256 * 256;
  const day = new Uint8ClampedArray(4 * n),
    night = new Uint8ClampedArray(4 * n);
  for (let i = 0; i < n; i++) {
    day.set([(i * 7) % 256, (i * 13) % 256, (i * 29) % 256, 255], 4 * i);
    night.set([(i * 3) % 256, 0, 0, i % 2 ? 255 : 0], 4 * i);
  }
  const eox = imageryWords(day, night, null, true),
    gibs = imageryWords(day, night, null, false),
    photo = imageryWords(day, night, ORTHO_FIT, true),
    ortho = orthoWords(day, ORTHO_FIT);
  for (const i of [0, 1, 777, 4242, 65535]) {
    const [r, g, b] = [day[4 * i]!, day[4 * i + 1]!, day[4 * i + 2]!];
    const [er, eg, eb] = eoxColour(r, g, b);
    expect(eox[i]! & 0xffffff).toBe((Math.max(er, 1) | (eg << 8) | (eb << 16)) >>> 0);
    expect(gibs[i]! & 0xffffff).toBe((Math.max(r, 1) | (g << 8) | (b << 16)) >>> 0);
    const [or, og, ob] = orthoColour(r, g, b, ORTHO_FIT);
    expect(photo[i]! & 0xffffff).toBe((Math.max(or, 1) | (og << 8) | (ob << 16)) >>> 0);
    expect(ortho[i]! >>> 24).toBe(255);
    // (the lights: none where the night's alpha is 0)
    if (i % 2 === 0) expect(eox[i]! >>> 24).toBe(0);
  }
  // (the tone curve tabulated: a white kept neutral, the survey's brightness brought down as before — 233)
  const [wr, wg, wb] = orthoColour(255, 255, 255);
  expect(Math.max(wr, wg, wb) - Math.min(wr, wg, wb)).toBeLessThanOrEqual(1);
  expect(wg).toBe(233);
});

test("the shader's walk over the imagery's levels runs over the loader's own", async () => {
  // (trace.wgsl earthImageryAniso: one loop from ORTHO_ZT down to TILE_Z0, the orthophotos' table from ORTHO_ZB on — a level added in
  // earth-tiles.ts alone would be read from the wrong table, or not at all)
  const wgsl = await Bun.file("src/shaders/trace.wgsl").text();
  const of = (name: string) => Number(wgsl.match(new RegExp(`^const ${name} = (\\d+)u?;`, "m"))?.[1]);
  const tiles = await import("../src/system/earth-tiles");
  expect(of("ORTHO_ZB")).toBe(tiles.ORTHO_Z0);
  expect(of("ORTHO_ZT")).toBe(tiles.ORTHO_Z1);
  expect(of("ORTHO_LEVELS")).toBe(tiles.ORTHO_LEVELS);
  expect(of("TILE_Z0")).toBe(tiles.Z0);
  expect(of("TILE_Z0") + of("TILE_IMG_LEVELS")).toBe(tiles.ORTHO_Z0);
  expect(tiles.IMG_Z1 + 1).toBe(tiles.ORTHO_Z0);
});

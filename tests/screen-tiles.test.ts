import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { liteTilesShader } from "../src/system/lite-tiles";
import { TILE_ROW, TILE_ROWS_WGSL, tileRows, WATER_TILE_HEAD, WATER_TILES_WGSL } from "../src/system/screen-tiles";
import { parseFunctions, stripComments } from "../src/system/wgsl-specialise";

// The screen's tiles launched in rows (system/screen-tiles.ts): a dispatch takes 65 535 workgroups at most in one dimension and WebGPU
// drops an indirect one past it without an error — the sea of a film at 3840 × 2160 (129 600 tiles) was black, 23 Dec 2026 (e2e
// studio-sea-4k). The witnesses: the launch as it was, [count, 1, 1], seen past the limit and right under it.

const LIMIT = 65_535;
type Launch = [number, number, number];
/** a list of `count` tiles as the GPU runs it: the workgroups that find a tile (each once), those let go; none past the limit */
const run = (count: number, [x, y, z]: Launch) => {
  if (Math.max(x, y, z) > LIMIT) return { drawn: 0, twice: 0, spare: 0 };
  const seen = new Uint8Array(count);
  let twice = 0;
  let spare = 0;
  for (let wy = 0; wy < y; wy++)
    for (let wx = 0; wx < x; wx++) {
      const i = wy * TILE_ROW + wx;
      if (i >= count) spare++;
      else if (seen[i]) twice++;
      else seen[i] = 1;
    }
  return { drawn: seen.reduce((a, b) => a + b, 0), twice, spare };
};
const before = (count: number): Launch => [count, 1, 1];
const tiles = (w: number, h: number) => Math.ceil(w / 8) * Math.ceil(h / 8);
const UNDER = [0, 1, 1023, 1024, 1025, tiles(1920, 1080), LIMIT];
// (the game's own raster budget, 4 194 304 px, is a tile over the limit; 4K; a film's largest budget, 16 777 216 px)
const PAST = [LIMIT + 1, tiles(2048, 2048), tiles(3840, 2160), tiles(5452, 3066)];

describe("a list of the screen's tiles launched in rows", () => {
  test("under 65 535 tiles and past it: every tile once, less than a row let go", () => {
    for (const n of [...UNDER, ...PAST]) {
      const r = run(n, tileRows(n));
      expect({ n, drawn: r.drawn, twice: r.twice }).toEqual({ n, drawn: n, twice: 0 });
      expect(r.spare).toBeLessThan(TILE_ROW);
    }
  });
  test("witness: one row of all the tiles, as before, loses them all past the limit — and is right under it", () => {
    for (const n of PAST) expect(run(n, before(n)).drawn).toBe(0);
    for (const n of UNDER) expect(run(n, before(n)).drawn).toBe(n);
  });
});

/** a one-line WGSL function's vec3u of its u32 argument, its text run as JavaScript (whole divisions) */
const wgslRows = (code: string) => {
  const m = /fn tileRows\(count: u32\) -> vec3u \{\s*return vec3u\((.*)\);\s*\}/.exec(code);
  if (!m) throw new Error("tileRows not found");
  const js = m[1]!.replace(/(\d+)u\b/g, "$1").replace(/(\([^()]*\)) \/ (\d+)/g, "Math.floor($1 / $2)");
  return new Function("count", "min", `return [${js}];`) as (count: number, min: typeof Math.min) => Launch;
};

describe("the shaders' side", () => {
  test("tileRows in WGSL gives tileRows' figures, in both lists' kernels", () => {
    for (const code of [TILE_ROWS_WGSL, WATER_TILES_WGSL, liteTilesShader(256, 64, 8)])
      for (const n of [...UNDER, ...PAST]) expect(wgslRows(code)(n, Math.min)).toEqual(tileRows(n));
  });
  test("witness: a row's rounding left out is seen", () => {
    const off = wgslRows(TILE_ROWS_WGSL.replace(`count + ${TILE_ROW - 1}u`, "count + 0u"));
    expect(off(tiles(3840, 2160), Math.min)).not.toEqual(tileRows(tiles(3840, 2160)));
  });

  const trace = readFileSync(`${import.meta.dir}/../src/shaders/trace.wgsl`, "utf8");
  const fns = parseFunctions(stripComments(trace));
  const body = (name: string) => fns.get(name)!.body.replace(/\s+/g, " ").trim();
  test("the tracer reads the lists by the same rows, the count before the water's", () => {
    expect(trace).toContain(`const TILE_ROW = ${TILE_ROW}u;`);
    for (const f of ["waterTilePixel", "liteTilePixel"]) expect(body(f)).toContain("let i = wid.y * TILE_ROW + wid.x;");
    expect(body("waterTilePixel")).toContain("if (i >= stamps[base - 1u]) { return vec3u(NO_TILE, 0u, 0u); }");
    // (copied from the head's last word on: the count, then the list)
    expect(WATER_TILES_WGSL).toContain("struct TileOut { x: u32, y: u32, z: u32, count: atomic<u32>, list: array<u32> }");
    expect(WATER_TILE_HEAD).toBe(4);
  });
  test("each kernel over the water's tiles lets a spare thread go before anything else", () => {
    const users = [...fns.values()].filter((f) => f.entry && f.body.includes("waterTilePixel(")).map((f) => f.name);
    expect(users.sort()).toEqual(["shadeWater", "shadeWaterFinish"]);
    for (const f of users) expect(body(f)).toStartWith("var gid = waterTilePixel(wid, lid); if (gid.x == NO_TILE) { return; }");
  });
});

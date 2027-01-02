// Validates every WGSL shader with the browser's own WebGPU compiler (headless Chrome over the DevTools
// protocol): getCompilationInfo on each module — an error here is a black screen for a player. The
// shaders that include a module at load (the tracer and the near field: the forests, src/forest-shader.ts)
// are checked alone (their stubs) and composed, as the app builds them — the tracer also as the smaller
// devices build it (no world scenery, no surface textures).
//
//   bun scripts/check-wgsl.ts        (CHROME=/path/to/chrome to choose the browser)
//
// Exit 1 on a compile error. Without a WebGPU adapter (a machine with neither GPU nor SwiftShader) it
// says so and exits 0: nothing could be checked, nothing is known to be broken — except in CI (CI set): there it exits 1, the
// shaders' check lost is a failure, not a silence (audit QA-26: the runner's Chrome losing SwiftShader would have gone unseen).
import { Glob } from "bun";
import { craftBeamsShader } from "../src/craft-beams";
import { earthShoreShader } from "../src/system/earth-shore";
import { SWELL_NODE_VEC4S } from "../src/system/earth-shore-layout";
import { earthSwellShader } from "../src/system/earth-swell";
import { FORM_BAKE, GIANT_FORM_BAKE } from "../src/noise3d";
import { BAKE_WGSL as TREE_BAKE_WGSL, DOWN_WGSL as TREE_DOWN_WGSL } from "../src/vegetation/tree-impostors";
import { TERRAIN_CACHE_N } from "../src/system/terrain-cache-layout";
import { WGS84_A } from "../src/system/ellipsoid";
import { wgslLibraryModule } from "../src/system/wgsl-library";
import { withForest } from "../src/forest-shader";
import { surfaceShader } from "../src/system/earth-surface";
import { aerialShader } from "../src/system/aerial";
import { sceneryShader } from "../src/system/scenery";
import { warpShader } from "../src/system/warp-grid";
import { terrainCacheShader, withTerrainCache } from "../src/system/terrain-cache";
import { earthHorizonShader } from "../src/system/earth-horizons";
import { liteTilesShader } from "../src/system/lite-tiles";
import { WATER_TILES_WGSL } from "../src/system/screen-tiles";
import { terrainRasterShader } from "../src/system/terrain-raster";
import { zoomRasterShader } from "../src/system/terrain-zoom";
import { bodyRasterShader } from "../src/system/body-raster";
import { COMPOSITE_WGSL, HOT_WGSL, INSET_WGSL, MESH_WGSL } from "../src/system/thermal-view";
import { forestModuleOf, sceneryRasterShader } from "../src/system/scenery-raster";
import { withSunShadow, withTerrainRaster } from "../src/system/terrain-raster-hint";
import { withCloudPass } from "../src/system/cloud-pass";
import { withCloudShadow } from "../src/system/cloud-shadow";
import { withTreeShadow } from "../src/system/tree-shadow";
import { TREE_FEET_WGSL } from "../src/system/tree-feet";
import { withHorizonMaps } from "../src/system/horizon-maps";
import { ORTHO_MIP_WGSL, withOrthoImagery } from "../src/system/earth-tiles";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LAB_DIR } from "./lib/chrome-lock";
import { CHROME, withGpuPage } from "./lib/headless-gpu";
import { PROFILES, profileConstants, tracerSource } from "./lib/kernel-profiles";
import { composeTracer } from "../src/system/tracer-source";
import { specialiseWgsl } from "./lib/wgsl-inline";
import { tracerConstants, tracerEntryPoint } from "../src/system/tracer-kernels";
import { STUDIO_ACCUMULATE_WGSL } from "../src/studio/accumulate";

const shaders: Record<string, string> = {};
for await (const f of new Glob("src/shaders/*.wgsl").scan(".")) shaders[f.split("/").pop()!] = await Bun.file(f).text();
for (const host of ["trace.wgsl", "character.wgsl"]) shaders[`${host} + forest.wgsl`] = withForest(shaders[host]!, shaders["forest.wgsl"]!);
// (PLAN-SCANNER-AAA SC1: the scanner is stage 0's module with its entry appended — scanner/pass.ts —, not a module alone)
shaders["stage0.wgsl + scanner.wgsl (module « scanner »)"] = `${shaders["stage0.wgsl"]}\n${shaders["scanner.wgsl"]}`;
delete shaders["scanner.wgsl"];
// (the tracer as smaller devices build it: no world scenery — 8 storage buffers —, no surface textures)
const traced = withTerrainCache(shaders["trace.wgsl + forest.wgsl"]!);
shaders["trace.wgsl + forest + terrain cache"] = traced;
shaders["terrain height cache bake (system/terrain-cache.ts)"] = terrainCacheShader(traced);
shaders["earth horizons bake (system/earth-horizons.ts)"] = earthHorizonShader();
shaders["terrain raster pilot (system/terrain-raster.ts)"] = terrainRasterShader(traced);
shaders["terrain zoom grid (system/terrain-zoom.ts)"] = zoomRasterShader(terrainRasterShader(traced));
// (the EOTS's thermal view — PLAN-GUERRE-AAA W13b: its hot spots and its composite into the PCD)
shaders["eots hot spots (system/thermal-view.ts)"] = HOT_WGSL;
shaders["eots composite (system/thermal-view.ts)"] = COMPOSITE_WGSL;
shaders["eots inset (system/thermal-view.ts)"] = INSET_WGSL;
shaders["eots target mesh (system/thermal-view.ts)"] = MESH_WGSL;
shaders["scenery raster instances (system/scenery-raster.ts)"] = sceneryRasterShader(forestModuleOf(traced));
shaders["the trees' feet on the drawn ground (system/tree-feet.ts)"] = TREE_FEET_WGSL;
// (the tracer as the full device builds it: the raster patch's distances read by the ground march)
shaders["trace.wgsl with the raster hint"] = withTerrainRaster(traced, true);
shaders[
  "trace.wgsl with the raster hint, the relief's shadow map, the cloud pass, the clouds' and the trees' shadow maps, the horizon maps, the orthophotos"
] = withOrthoImagery(
  withHorizonMaps(
    withTreeShadow(withCloudShadow(withCloudPass(withSunShadow(withTerrainRaster(traced, true), true), true), true), true),
    true,
  ),
  true,
);
shaders["trace.wgsl without scenery"] = sceneryShader(surfaceShader(traced, true), false);
shaders["trace.wgsl without surface textures"] = sceneryShader(surfaceShader(traced, false), true);
shaders["trace.wgsl without the aerial table"] = aerialShader(traced, false);
shaders["trace.wgsl without the aerial table, surface textures, scenery"] = aerialShader(
  sceneryShader(surfaceShader(traced, false), false),
  false,
);
// (the tracer as the renderer composes it for the smaller devices — composeTracer —: WebGPU's default limits, 16 sampled textures and 8
// storage buffers, then 18 — under the sea's FFT (19): a reader of a cut binding left behind failed there, the game not starting —
// audit, 14 Nov 2026; tests/tracer-limits.test.ts checks the names, this the browser's compile)
for (const tex of [16, 18])
  shaders[`trace.wgsl composed for ${tex} sampled textures, 8 storage buffers`] = composeTracer(
    shaders["trace.wgsl"]!,
    shaders["forest.wgsl"]!,
    { maxSampledTexturesPerShaderStage: tex, maxStorageBuffersPerShaderStage: 8 },
  );
shaders["the orthophotos' mips (system/earth-tiles.ts)"] = ORTHO_MIP_WGSL;
shaders["the shore's distances' bake (system/earth-shore.ts)"] = earthShoreShader();
shaders["the coastal swell field's bake (system/earth-swell.ts, L1)"] = earthSwellShader(TERRAIN_CACHE_N, WGS84_A, SWELL_NODE_VEC4S);
shaders["Weather formations"] = FORM_BAKE;
shaders["Giant cloud formations"] = GIANT_FORM_BAKE;
shaders["the trees' impostors' bake (vegetation/tree-impostors.ts, V2b)"] = TREE_BAKE_WGSL;
shaders["the trees' impostors' 2 × 2 down (vegetation/tree-impostors.ts, V2b)"] = TREE_DOWN_WGSL;
// (PLAN-J1 J1-3: the ground's families taken from the full tracer as stand-alone modules — what the forward ground fragment of
// J1-4 starts from: each compiles alone, its closure whole)
{
  const full = tracerSource();
  const entry = (body: string) => `@compute @workgroup_size(1) fn groundFamily() { ${body} }`;
  shaders["J1-3 ground library: the sky (liteSky)"] = wgslLibraryModule(
    full,
    ["liteSky"],
    entry("_ = liteSky(vec3f(0.0, 0.0, 1.0), 10.0, vec3f(1.0), vec3f(0.0, 0.0, 1.0), 1.0);"),
  );
  shaders["J1-3 ground library: the imagery (earthImageryAniso)"] = wgslLibraryModule(
    full,
    ["earthImageryAniso"],
    entry("_ = earthImageryAniso(vec3f(0.0, 0.0, 1.0), vec3f(1e-6, 0.0, 0.0), vec3f(0.0, 1e-6, 0.0));"),
  );
  shaders["J1-3 ground library: the sun (liteSun)"] = wgslLibraryModule(
    full,
    ["liteSun"],
    entry(
      "_ = liteSun(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, 1.0), 10.0, vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, 1.0), vec3f(1.0), vec3f(1e-6, 0.0, 0.0), vec3f(0.0, 1e-6, 0.0), vec3f(0.0, 0.0, 1.0), 100.0, vec3f(0.0, 0.0, 1.0), false);",
    ),
  );
}
// (the mountains' warp's grid pass: the tracer's noise taken from its source)
shaders["the craft's beams, the runway's paint the tracer's (craft-beams.ts)"] = craftBeamsShader();
shaders["the ground's tiles (system/lite-tiles.ts)"] = liteTilesShader(256, 64, 8);
shaders["the water's tiles (system/screen-tiles.ts)"] = WATER_TILES_WGSL;
shaders["the warp grid's pass (system/warp-grid.ts)"] = warpShader(shaders["trace.wgsl"]!);
// (the other worlds' ground: a function or a structure left out of it was seen by nobody, the march drawn in its place — 1 Jan 2027)
shaders["the worlds' ground, its mesh (system/body-raster.ts)"] = bodyRasterShader(traced);
// (each reference scene's pipelines as the renderer makes their modules: specialised as source, their dead branches and the
// functions only those reached removed — src/system/wgsl-specialise.ts, docs/PLAN-LEAN-TRACER-KERNELS.md P1b)
{
  const full = tracerSource();
  const seen = new Set<string>();
  for (const p of PROFILES)
    for (const entry of p.entries) {
      const code = specialiseWgsl(full, profileConstants(p, entry), tracerEntryPoint(entry));
      if (seen.has(code)) continue;
      seen.add(code);
      shaders[`specialised: ${p.id} ${entry}${p.quality ? " (quality)" : ""}`] = code;
    }
  // (PLAN-RENDU-VIDEO-AAA RV6: the Studio's full-rate water — WATER_HALF 0, a thread a pixel — on the first profile that has the water)
  const sea = PROFILES.find((p) => p.entries.includes("shadeWater") && !p.quality);
  if (sea)
    for (const entry of ["shadeWater", "shadeWaterOpen", "shadeWaterFinish"] as const)
      shaders[`specialised: ${sea.id} ${entry} (full rate, RV6)`] = specialiseWgsl(
        full,
        tracerConstants(sea.key, entry, { rasterHint: true, waterReflDefer: true, waterFull: true }),
        tracerEntryPoint(entry),
      );
}
shaders["the Studio's sub-images (studio/accumulate.ts, RV6)"] = STUDIO_ACCUMULATE_WGSL;

// (the same shaders, character for character, already compiled whole by this very Chrome on this machine: the answer is known. A push
// that touches no shader waited for the machine's Chrome, held by an e2e, until it was refused — 28 times in six weeks, 4 min each.
// Never on the CI, where every run compiles; --fresh compiles anyway.)
const KNOWN = join(LAB_DIR, "wgsl-ok.json");
const chromeFile = statSync(CHROME, { throwIfNoEntry: false });
const digest = new Bun.CryptoHasher("sha256")
  .update(JSON.stringify([shaders, CHROME, chromeFile?.size, chromeFile?.mtimeMs, process.platform, process.arch]))
  .digest("hex");
const known = (): string[] => {
  try {
    return JSON.parse(readFileSync(KNOWN, "utf8")) as string[];
  } catch {
    return [];
  }
};
if (!process.env.CI && !process.argv.includes("--fresh") && known().includes(digest)) {
  console.log(
    `${Object.keys(shaders).length} / ${Object.keys(shaders).length} shaders compile (unchanged since this Chrome compiled them)`,
  );
  process.exit(0);
}

try {
  const v = await withGpuPage((evaluate) =>
    evaluate<{ adapter: string | null; why?: string; out?: Record<string, string[]> }>(`(async () => {
      const shaders = ${JSON.stringify(shaders)};
      const ua = navigator.userAgent.match(/Chrome\\/[0-9.]+/)?.[0] ?? navigator.userAgent;
      if (!navigator.gpu) return { adapter: null, why: "no navigator.gpu (" + ua + ")" };
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) return { adapter: null, why: "requestAdapter() gave null (" + ua + ")" };
      const device = await adapter.requestDevice();
      const out = {};
      for (const [name, code] of Object.entries(shaders)) {
        const info = await device.createShaderModule({ code }).getCompilationInfo();
        out[name] = info.messages.filter((m) => m.type === "error").map((m) => m.lineNum + ":" + m.linePos + " " + m.message);
      }
      return { adapter: adapter.info?.description || adapter.info?.vendor || "an adapter", out };
    })()`),
  );
  if (!v?.adapter) {
    console.warn(`check-wgsl: no WebGPU adapter in this browser (${CHROME}${v?.why ? `: ${v.why}` : ""}) — nothing checked`);
    process.exit(process.env.CI ? 1 : 0);
  }
  let bad = 0;
  for (const [name, errs] of Object.entries(v.out!)) {
    if (errs.length) {
      bad++;
      console.error(`✗ ${name}\n  ${errs.join("\n  ")}`);
    } else console.log(`✓ ${name}`);
  }
  console.log(`${Object.keys(v.out!).length - bad} / ${Object.keys(v.out!).length} shaders compile (${v.adapter})`);
  if (!bad && !process.env.CI) {
    if (!existsSync(LAB_DIR)) mkdirSync(LAB_DIR, { recursive: true });
    writeFileSync(KNOWN, JSON.stringify([digest, ...known().filter((d) => d !== digest)].slice(0, 50)));
  }
  process.exit(bad ? 1 : 0);
} catch (e) {
  console.error("check-wgsl:", (e as Error).message);
  process.exit(1);
}

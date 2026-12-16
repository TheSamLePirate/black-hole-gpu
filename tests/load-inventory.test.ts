// The loadings' inventory (scripts/load-inventory.ts — docs/lore/PLAN-VERIFICATION-CHARGEMENTS.md, VC2): what it reads in a
// source's syntax tree, and what its check says of a map. Its witnesses (rule 3): a site written into a source is seen, a
// look-alike that loads nothing is not; a map that forgets a file, a bit or a stage is refused, one that names them passes.
import { expect, test } from "bun:test";
import { check, keyBit, mapNames, mapPatterns, mapRefs, scanSource, type Site } from "../scripts/load-inventory";

const kinds = (sites: Site[]) => sites.map((s) => s.kind);

test("a pipeline is a site, async or not, with the function it stands in", () => {
  const sites = scanSource(
    "src/x.ts",
    `class Pass {
       constructor(d: GPUDevice) { this.a = d.createRenderPipeline({ label: "sky: draw", layout }); }
       late(d: GPUDevice) { return d.createComputePipeline({ layout }); }
       async warm(d: GPUDevice) { return d.createComputePipelineAsync({ layout }); }
       mod(d: GPUDevice) { return d.createShaderModule({ code }); }
     }`,
  );
  expect(sites.map((s) => [s.kind, s.within, s.atCreation, s.async ?? null, s.what])).toEqual([
    ["pipeline", "Pass.constructor", true, false, "sky: draw"],
    ["pipeline", "Pass.late", false, false, "createComputePipeline"],
    ["pipeline", "Pass.warm", false, true, "createComputePipelineAsync"],
    ["module", "Pass.mod", false, null, "createShaderModule"],
  ]);
});

test("a constructor's helper closure only called there runs at creation; one kept or called late does not (B5, witnesses)", () => {
  const sites = scanSource(
    "src/x.ts",
    `class Ship {
       constructor(d: GPUDevice) {
         const cp = (e: string) => d.createComputePipeline({ layout, compute: { entryPoint: e } });
         this.a = cp("a");
         this.p = { ...(() => { const plume = (i: boolean) => d.createRenderPipeline({ layout }); return { plume: plume(false) }; })() };
         const glass = (m: number) => d.createRenderPipeline({ layout });
         this.glass = glass;
         const lazy = (m: number) => d.createRenderPipeline({ layout });
         this.draw = () => lazy(1);
       }
     }`,
  );
  expect(sites.map((s) => [s.within, s.atCreation])).toEqual([
    ["Ship.cp", true],
    ["Ship.plume", true],
    // (kept in a field: the frame calls it — late)
    ["Ship.glass", false],
    // (called from a closure that outlives the constructor — late)
    ["Ship.lazy", false],
  ]);
});

test("a look-alike is not a site: a type-only import, a comment, a string, an inherited method's name", () => {
  const sites = scanSource(
    "src/x.ts",
    `// d.createRenderPipeline({}) and fetch("a") in a comment
     let pose: import("./f35/model").F35Pose | null = null;
     const text = "new Worker(url) loading.stage('x') import('./y')";
     const s = (12).toString() + String(key.valueOf()) + o.constructor(1);
     function fetchAll() { return other.fetch("a"); }`,
  );
  expect(sites).toEqual([]);
});

test("a real dynamic import, a worker, the global fetch: sites — the service worker's own fetch is not", () => {
  const src = `async function load() { const m = await import("unkernel/web"); const w = new Worker(new URL("a.js", location.href)); return fetch(u); }`;
  expect(kinds(scanSource("src/x.ts", src))).toEqual(["import", "worker", "fetch"]);
  expect(kinds(scanSource("src/sw.ts", src))).toEqual(["import", "worker"]);
});

test("the kernels' key: each bit of featuresOf, each write of the key and of the lab's levers", () => {
  const sites = scanSource(
    "src/renderer.ts",
    `class Renderer {
       private featuresOf(s: Settings) { return (s.jet ? 4 : 0) | (s.wormhole ? 32 : 0); }
       writeParams() {
         this.featureKey = this.featuresOf(s);
         if (bodies.length) this.featureKey |= 128;
         if (near) this.featureKey |= nearKindOf(nb) << NEAR_KIND_SHIFT;
         if (cache) this.featureKey |= FEATURE_TERRAIN_CACHE;
         this.tuneKey = k;
         const local = this.featureKey | 4096;
       }
     }`,
  );
  expect(kinds(sites).every((k) => k === "key")).toBe(true);
  expect(sites.map((s) => keyBit(s.what))).toEqual(["4", "32", null, "128", "NEAR_KIND_SHIFT", "FEATURE_TERRAIN_CACHE", null]);
});

test("what is asked ahead, what the player is told, the veil", () => {
  const sites = scanSource(
    "src/main.ts",
    `function go() {
       renderer.prewarmNear(id);
       renderer.departure = d ? { body: "earth" } : null;
       loading.stage("scene-tracer", label);
       loading.track("ranger", "", job);
       loading.fetch(u, "earth");
       loading.done("scene-tracer");
       gameEntry.play(show, launch);
       audio.play("click");
     }`,
  );
  expect(sites.map((s) => [s.kind, s.what])).toEqual([
    ["prewarm", "prewarmNear()"],
    ["prewarm", "renderer.departure = …"],
    ["stage", "stage scene-tracer"],
    ["stage", "track ranger"],
    ["stage", "fetch earth"],
    ["veil", "gameEntry.play()"],
  ]);
});

const site = (over: Partial<Site>): Site => ({
  kind: "fetch",
  file: "src/system/metar.ts",
  line: 3,
  within: "f",
  atCreation: false,
  what: "u",
  ...over,
});

test("the check: a map that names the file, the bit and the stage passes; one that forgets each is refused (witnesses)", () => {
  const lines = new Map([
    ["src/system/metar.ts", 40],
    ["src/gis/net.ts", 10],
    ["src/renderer.ts", 100],
  ]);
  const sites = [
    site({}),
    site({ file: "src/gis/net.ts" }),
    site({ kind: "key", file: "src/renderer.ts", what: "featureKey |= 512" }),
    site({ kind: "stage", file: "src/renderer.ts", what: "track ranger" }),
  ];
  const good = "Météo `metar.ts`, SIG `gis/*.ts`, `renderer.ts:42` : le bit 512, l'étape `ranger`.";
  expect(check(good, sites, lines)).toEqual([]);
  // (each thing forgotten in turn)
  expect(check(good.replace("`metar.ts`", "le METAR"), sites, lines).join()).toContain("ne nomme pas src/system/metar.ts");
  expect(check(good.replace("`gis/*.ts`", "le SIG"), sites, lines).join()).toContain("ne nomme pas src/gis/net.ts");
  expect(check(good.replace("512", "5120"), sites, lines).join()).toContain("bit « 512 »");
  expect(check(good.replace("`ranger`", "du Ranger"), sites, lines).join()).toContain("étape de chargement « ranger »");
  // (the map against the code: a file that is gone, a line past the file's end)
  expect(check(`${good} Voir \`system/gone.ts\`.`, sites, lines).join()).toContain("cite system/gone.ts");
  expect(check(good.replace("renderer.ts:42", "renderer.ts:4200"), sites, lines).join()).toContain("au-delà de la fin");
});

test("the map's patterns and references", () => {
  const body =
    "`system/scenery*.ts`, `cell-*.ts`, `src/ui/entry.ts`, `ship.ts:3518`, `tests/e2e/probes/kernel-compile.e2e.test.ts`, `scripts/patch.ts`";
  const p = mapPatterns(body);
  expect(mapNames(body, p, "src/system/scenery-worker.ts")).toBe(true);
  expect(mapNames(body, p, "src/system/cell-overture.ts")).toBe(true);
  expect(mapNames(body, p, "src/system/hd-maps.ts")).toBe(false);
  expect(mapRefs(body)).toEqual([
    { path: "ui/entry.ts", line: null },
    { path: "ship.ts", line: 3518 },
  ]);
});

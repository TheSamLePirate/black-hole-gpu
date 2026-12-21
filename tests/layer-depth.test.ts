import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { FOREST_DEPTH_FAR, FOREST_DEPTH_NEAR } from "../src/edmunds-forest";
import { LayerDepth } from "../src/layer-depth";

/** a device that records: the uniforms written (by buffer), the passes and their grids */
function fakeGpu() {
  // (WebGPU's flags, absent under Bun)
  (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8 };
  const writes = new Map<object, ArrayBuffer>();
  const passes: { label: string; pipe: unknown; grid: number[] }[] = [];
  let pipes = 0;
  const device = {
    createShaderModule: () => ({}),
    createComputePipelineAsync: async (d: { compute: { entryPoint: string } }) => ({
      entry: d.compute.entryPoint,
      n: pipes++,
      getBindGroupLayout: () => ({}),
    }),
    createBuffer: (d: { label: string }) => ({ label: d.label }),
    createBindGroup: (d: unknown) => d,
    queue: { writeBuffer: (b: object, _o: number, data: ArrayBuffer) => writes.set(b, data.slice(0)) },
  } as unknown as GPUDevice;
  const enc = {
    beginComputePass: (d: { label: string }) => {
      const p = { label: d.label, pipe: null as unknown, grid: [] as number[] };
      passes.push(p);
      return {
        setPipeline: (x: unknown) => (p.pipe = x),
        setBindGroup: () => {},
        dispatchWorkgroups: (...g: number[]) => (p.grid = g),
        end: () => {},
      };
    },
  } as unknown as GPUCommandEncoder;
  return { device, enc, writes, passes };
}
const tex = (width: number, height: number) => ({ width, height, createView: () => ({}) }) as unknown as GPUTexture;
const buf = {} as GPUBuffer;

test("the merges: none before their pipelines, none with the lever; each slot its uniform, the grid over the texture", async () => {
  const { device, enc, writes, passes } = fakeGpu();
  const ld = new LayerDepth(device, "");
  // (before ready: nothing encoded, the pipelines asked)
  ld.mergeBox(enc, 0, buf, 1200, 750, tex(256, 128), 10, 20, 1.5e11);
  expect(passes.length).toBe(0);
  await ld.prepare();
  expect(ld.ready).toBe(true);
  // the lever (edmundsSkip 64): nothing — the negative witness
  ld.skip = true;
  ld.mergeBox(enc, 0, buf, 1200, 750, tex(256, 128), 10, 20, 1.5e11);
  ld.mergeLog(enc, 1, buf, tex(1200, 750), 1.5e11, 1.2, 0.75, FOREST_DEPTH_NEAR, FOREST_DEPTH_FAR);
  expect(passes.length).toBe(0);
  ld.skip = false;
  ld.mergeBox(enc, 0, buf, 1200, 750, tex(256, 128), 10.7, -3, 1.5e11);
  ld.mergeLog(enc, 1, buf, tex(1200, 750), 1.5e11, 1.2, 0.75, FOREST_DEPTH_NEAR, FOREST_DEPTH_FAR);
  ld.mergeBox(enc, 2, buf, 1200, 750, tex(64, 64), 600, 300, 1.5e11);
  expect(passes.map((p) => p.label)).toEqual(["layer depth: box", "layer depth: log", "layer depth: box"]);
  expect(passes.map((p) => p.grid)).toEqual([
    [32, 16],
    [150, 94],
    [8, 8],
  ]);
  expect(ld.stats).toEqual({ box: 2, log: 1, failed: 0 });
  // three slots, three uniforms (one buffer rewritten would give every merge the last one's: writeBuffer lands before the work)
  expect(writes.size).toBe(3);
  const [u0, u1, u2] = [...writes.values()];
  // the box's corner floored and clamped at 0; the image's size; mPerM
  expect([...new Uint32Array(u0!, 0, 4)]).toEqual([1200, 750, 10, 0]);
  expect(new Float32Array(u0!, 16, 1)[0]).toBeCloseTo(1.5e11, -6);
  expect([...new Uint32Array(u2!, 0, 4)]).toEqual([1200, 750, 600, 300]);
  // the log merge: the texture's size, tan(fov/2)·aspect and tan(fov/2), near and log2(far / near)
  expect([...new Uint32Array(u1!, 0, 4)]).toEqual([1200, 750, 0, 0]);
  const f1 = new Float32Array(u1!, 16, 8);
  expect(f1[1]).toBeCloseTo(1.2, 6);
  expect(f1[2]).toBeCloseTo(0.75, 6);
  expect(f1[4]).toBeCloseTo(FOREST_DEPTH_NEAR, 6);
  expect(f1[5]).toBeCloseTo(Math.log2(FOREST_DEPTH_FAR / FOREST_DEPTH_NEAR), 5);
});

// One depth for Edmunds' raster layers (PLAN-EDMUNDS-AAA E1, 21 Dec 2026): what the GPU merge reads back must be what the layers
// wrote, and the order of the renderer's calls must give each layer the depth of those before it. (The behaviour's proof is the e2e
// tests/e2e/edmunds-depth.e2e.test.ts: sceneDepth read with and without the merge; these keep its inputs true between runs.)

const dir = `${import.meta.dir}/../src`;
const forest = readFileSync(`${dir}/shaders/edmunds-forest.wgsl`, "utf8");
const merge = readFileSync(`${dir}/shaders/layer-depth.wgsl`, "utf8");
const renderer = readFileSync(`${dir}/renderer.ts`, "utf8");

const constOf = (src: string, name: string) => Number(src.match(new RegExp(`const ${name}\\s*=\\s*([0-9.e+-]+)`))?.[1]);

test("the forest's log depth is read back with its own near and far", () => {
  expect(constOf(forest, "DEPTH_NEAR")).toBe(FOREST_DEPTH_NEAR);
  expect(constOf(forest, "DEPTH_FAR")).toBe(FOREST_DEPTH_FAR);
  // (witness: a shader with another far is told apart)
  expect(constOf(forest.replace("DEPTH_FAR = 25000.0", "DEPTH_FAR = 30000.0"), "DEPTH_FAR")).not.toBe(FOREST_DEPTH_FAR);
  // the trees and the billboards both write clipDepth = log2(z / near) / log2(far / near); the merge inverts it
  expect(forest).toMatch(/log2\(max\(qz, DEPTH_NEAR\) \/ DEPTH_NEAR\) \/ log2\(DEPTH_FAR \/ DEPTH_NEAR\)/);
  expect(merge).toMatch(/let z = u\.c\.x \* exp2\(d \* u\.c\.y\)/);
});

test("the inversion: a distance written as the forest's depth comes back within a centimetre per 10 m (24-bit depth)", () => {
  // (the shader's maths, in f64 then quantised as depth24plus: z → d → z')
  const L = Math.log2(FOREST_DEPTH_FAR / FOREST_DEPTH_NEAR);
  for (const z of [0.5, 3, 12, 80, 450, 3000, 18000]) {
    const d = Math.round((Math.log2(z / FOREST_DEPTH_NEAR) / L) * (2 ** 24 - 1)) / (2 ** 24 - 1);
    const back = FOREST_DEPTH_NEAR * 2 ** (d * L);
    expect(Math.abs(back - z)).toBeLessThan(1e-3 * z + 1e-4);
  }
});

test("each layer's depth is written after it is drawn and before what comes after it", () => {
  const body = renderer.slice(renderer.indexOf("private encodeEdmundsWorld("));
  const end = body.indexOf("\n  }\n");
  const fn = body.slice(0, end);
  const at = (s: string) => {
    const i = fn.indexOf(s);
    expect(i).toBeGreaterThan(0);
    return i;
  };
  const props = at("this.edmundsProps.encode(");
  const propsMerge = at("this.layerDepth.mergeBox(enc, 0,");
  const trees = at("this.edmundsForest.encodeTrees(");
  const treesMerge = at("this.layerDepth.mergeLog(enc, 1,");
  const camp = at("this.camp.encode(");
  const campMerge = at("this.layerDepth.mergeBox(enc, 2,");
  expect(props < propsMerge && propsMerge < trees && trees < treesMerge && treesMerge < camp && camp < campMerge).toBe(true);
  // and the whole Edmunds world before the astronaut and the living ground, which test against it
  expect(renderer.indexOf("this.encodeEdmundsWorld(enc, t, s")).toBeLessThan(renderer.indexOf("this.encodeCharacter(enc, t, s"));
});

// The clouds, the fog and the rain over the layers (21 Dec 2026): the march stops at `sceneDepth`, so it must hold the layers' distances
// when it runs — drawn first, every tree stood crisp over the fog. First only when the merges are off (not compiled, or ablated).
const cloudOrder = (src: string) => {
  const body = src.slice(src.indexOf("private encodeEdmundsWorld("));
  const fn = body.slice(0, body.indexOf("\n  }\n"));
  const early = fn.indexOf("if (!cloudsLast) drawClouds();");
  const late = fn.indexOf("if (cloudsLast) drawClouds();");
  const campMerge = fn.indexOf("this.layerDepth.mergeBox(enc, 2,");
  const trees = fn.indexOf("this.edmundsForest.encodeTrees(");
  const gate = /const cloudsLast = this\.layerDepth\.ready && !this\.layerDepth\.skip;/.test(fn);
  const encodes = fn.split("this.edmundsClouds.encode(").length - 1;
  return gate && encodes === 1 && early > 0 && early < trees && late > campMerge;
};
test("the clouds are marched after every layer's depth is merged, before them only without the merges", () => {
  expect(cloudOrder(renderer)).toBe(true);
  // (witnesses: the march back before the layers whatever the merges, or the gate lost, are told apart)
  expect(cloudOrder(renderer.replace("if (cloudsLast) drawClouds();", ""))).toBe(false);
  expect(
    cloudOrder(renderer.replace("const cloudsLast = this.layerDepth.ready && !this.layerDepth.skip;", "const cloudsLast = false;")),
  ).toBe(false);
});

// A bird near the eye (21 Dec 2026): hidden nearer than 15 of its wingspans, whole beyond 30, the whole bird by its centre — a flat
// silhouette over ~4° of the image read as a black polygon (the flocks wheel within ~150 m of the eye).
const birdNear = (src: string) => {
  const vs = src.slice(src.indexOf("fn vsBird("), src.indexOf("fn evalBird("));
  const ev = src.slice(src.indexOf("fn evalBird("), src.indexOf("fn fsBird("));
  return {
    hide: constOf(src, "BIRD_NEAR_HIDE_SPANS"),
    whole: constOf(src, "BIRD_NEAR_WHOLE_SPANS"),
    byCentre: /let qc = toCam\(p0\.xyz, 1\.0\);/.test(vs) && /dc < BIRD_NEAR_HIDE_SPANS \* span/.test(vs),
    noVertexCull: !/if \(q\.z < 1\.5/.test(vs),
    faded: /\* in\.near;/.test(ev),
  };
};
test("a bird nearer than 15 wingspans is hidden, faded in to 30, by its centre", () => {
  expect(birdNear(forest)).toEqual({ hide: 15, whole: 30, byCentre: true, noVertexCull: true, faded: true });
  // (witnesses: the old per-vertex cut and a fade left out are told apart)
  const old = forest.replace("o.near = smoothstep(", "if (q.z < 1.5 || q.z > 900.0) {}\n  o.near = smoothstep(");
  expect(birdNear(old).noVertexCull).toBe(false);
  expect(birdNear(forest.replace("* in.near;", ";")).faded).toBe(false);
});

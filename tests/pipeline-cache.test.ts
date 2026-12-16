// PLAN-REGLAGES-MACHINES B5 (LOAD-4) — the late pipelines made once a device: the giant tile's seven (asynchronously) and the map's
// six (asynchronously, shared by the map and the ground track). A fake device counts what is created.
import { expect, test } from "bun:test";
import { giantTilePipes } from "../src/system/giant-tile";
import { mapPipelines } from "../src/ui/map3d/gpu";

(globalThis as { GPUShaderStage?: unknown }).GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };

function fakeDevice(failFirst = false) {
  const n = { modules: 0, compute: 0, render: 0 };
  let fail = failFirst;
  const pipe = () => ({ getBindGroupLayout: () => ({}) });
  const dev = {
    createShaderModule: () => (n.modules++, {}),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createComputePipelineAsync: async () => {
      n.compute++;
      if (fail) throw new Error("refused");
      return pipe();
    },
    createRenderPipelineAsync: async () => {
      n.render++;
      if (fail) throw new Error("refused");
      return pipe();
    },
    pushErrorScope: () => {},
    popErrorScope: async () => null,
  };
  return { dev: dev as unknown as GPUDevice, n, ok: () => (fail = false) };
}

test("the giant tile's pipelines: seven, made once a device, whatever the bakes", async () => {
  const { dev, n } = fakeDevice();
  const a = await giantTilePipes(dev);
  const b = await giantTilePipes(dev);
  expect(a).toBe(b);
  expect(Object.keys(a.pipe).sort()).toEqual(["colsInv", "frame", "rowsFwd", "rowsInv", "seed", "start", "update"]);
  expect(n.compute).toBe(7);
  expect(n.modules).toBe(1);
  // (another device: its own)
  const other = fakeDevice();
  await giantTilePipes(other.dev);
  expect(other.n.compute).toBe(7);
});

test("the giant tile's pipelines refused: not kept, asked again at the next bake", async () => {
  const f = fakeDevice(true);
  await expect(giantTilePipes(f.dev)).rejects.toThrow("refused");
  await Promise.resolve();
  f.ok();
  await giantTilePipes(f.dev);
  expect(f.n.compute).toBe(14);
});

test("the map's pipelines: six a device and canvas format, shared by its instances; a refusal asked again", async () => {
  const { dev, n } = fakeDevice();
  const a = await mapPipelines(dev, "bgra8unorm");
  expect(await mapPipelines(dev, "bgra8unorm")).toBe(a);
  expect(n.render).toBe(6);
  await mapPipelines(dev, "rgba8unorm");
  expect(n.render).toBe(12);
  const f = fakeDevice(true);
  await expect(mapPipelines(f.dev, "bgra8unorm")).rejects.toThrow("refused");
  await Promise.resolve();
  f.ok();
  await mapPipelines(f.dev, "bgra8unorm");
  expect(f.n.render).toBe(12);
});

test("B5, 2nd lot — the traffic lamps' pipeline: asked once, asynchronously; no pass until it is in, drawn from then; a refusal asked again", async () => {
  (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 };
  const { TrafficLightRenderer } = await import("../src/traffic/light-renderer");
  const { dev, n, ok } = fakeDevice(true);
  let passes = 0;
  const d = dev as unknown as Record<string, unknown>;
  d.createBuffer = () => ({});
  d.createBindGroup = () => ({});
  d.queue = { writeBuffer: () => {} };
  const enc = {
    beginRenderPass: () => (passes++, { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} }),
  } as unknown as GPUCommandEncoder;
  const hdr = { width: 4, height: 4, createView: () => ({}) } as unknown as GPUTexture;
  const lamp = [{ at: [0, 0, 1], colour: [1, 1, 1], size: 1 }];
  const r = new TrafficLightRenderer(dev);
  const draw = () => r.encode(enc, hdr, {} as GPUBuffer, lamp, 60, 1, 1);
  // (refused: no pass, asked again at the next frame)
  draw();
  await Bun.sleep(0);
  expect(passes).toBe(0);
  ok();
  draw();
  draw();
  expect(n.render).toBe(2);
  expect(passes).toBe(0);
  await Bun.sleep(0);
  draw();
  expect(passes).toBe(1);
  expect(n.render).toBe(2);
  // (no lamps: nothing asked, nothing drawn)
  r.encode(enc, hdr, {} as GPUBuffer, [], 60, 1, 1);
  expect(passes).toBe(1);
});

test("B5, 3rd lot — the craft's glass variants (the A320's, the deck's highlight): asked once, asynchronously, never in a frame; null until in; a refusal asked again", async () => {
  const { ShipRenderer } = await import("../src/ship");
  let asked = 0;
  let refuse = true;
  const resolves: (() => void)[] = [];
  const me = {
    glassPipes: new Map<string, GPURenderPipeline | null>(),
    glassCompile: (mode: number, a320: boolean) => {
      asked++;
      return new Promise<GPURenderPipeline>((res, rej) =>
        resolves.push(() => (refuse ? rej(new Error("refused")) : res({ label: `${mode}:${a320}` } as GPURenderPipeline))),
      );
    },
  };
  const glassOf = (mode: number, a320?: boolean) => ShipRenderer.prototype.glassOf.call(me as never, mode, a320);
  // (negative: refused — none kept, asked again)
  expect(glassOf(0, true)).toBeNull();
  expect(glassOf(0, true)).toBeNull();
  expect(asked).toBe(1);
  resolves.shift()!();
  await Bun.sleep(0);
  expect(glassOf(0, true)).toBeNull();
  expect(asked).toBe(2);
  // (positive: compiled once, then the same pipeline every frame; the deck's highlight its own variant, A320 code by default)
  refuse = false;
  resolves.shift()!();
  await Bun.sleep(0);
  expect(glassOf(0, true)?.label).toBe("0:true");
  expect(glassOf(3)).toBeNull();
  resolves.shift()!();
  await Bun.sleep(0);
  expect(glassOf(3)?.label).toBe("3:true");
  expect(asked).toBe(3);
});

test("B5, 4th lot — the canvases' mips: no compile in a run; before the pipeline, the texture owed its mips, made whole once it is in", async () => {
  const { MipGen } = await import("../src/mipgen");
  const { dev, n, ok } = fakeDevice(true);
  let passes = 0;
  const d = dev as unknown as Record<string, unknown>;
  d.createSampler = () => ({});
  d.createBindGroup = () => ({});
  d.createCommandEncoder = () => ({
    beginRenderPass: () => (passes++, { setPipeline() {}, setBindGroup() {}, draw() {}, setScissorRect() {}, end() {} }),
    finish: () => ({}),
  });
  d.queue = { submit: () => {} };
  const tex = { format: "rgba8unorm", width: 8, height: 8, mipLevelCount: 4, createView: () => ({}) } as unknown as GPUTexture;
  const m = new MipGen(dev);
  // (negative: refused — nothing made, asked again at the next run)
  expect(m.run(tex)).toBe(false);
  await Bun.sleep(0);
  expect(passes).toBe(0);
  ok();
  expect(m.run(tex, undefined, [[0, 0, 4, 4]])).toBe(false);
  expect(m.run(tex)).toBe(false);
  expect(n.render).toBe(2);
  // (positive: in — the owed texture's mips made whole, its three levels; then each run makes them at once)
  await Bun.sleep(0);
  expect(passes).toBe(3);
  expect(m.run(tex)).toBe(true);
  expect(passes).toBe(6);
  expect(n.render).toBe(2);
});

test("B5, 4th lot — the block encoder (BC7/BC5): compiled asynchronously once a device, a refusal asked again", async () => {
  const { blockPipeline } = await import("../src/system/bc-encode");
  const { dev, n, ok } = fakeDevice(true);
  await expect(blockPipeline(dev, "bc7")).rejects.toThrow("refused");
  await Bun.sleep(0);
  ok();
  const a = await blockPipeline(dev, "bc7");
  expect(await blockPipeline(dev, "bc7")).toBe(a);
  await blockPipeline(dev, "bc5");
  expect(n.compute).toBe(3);
});

test("B5, 5th lot — the day's clouds: their two pipelines asked once, asynchronously; nothing built until both are in; a refusal asked again", async () => {
  (globalThis as { GPUColorWrite?: unknown }).GPUColorWrite ??= { GREEN: 2 };
  const { dayCloudsReady } = await import("../src/system/day-clouds");
  const { dev, n, ok } = fakeDevice(true);
  // (negative: refused — not ready, asked again)
  expect(dayCloudsReady(dev, "rg8unorm")).toBe(false);
  expect(dayCloudsReady(dev, "rg8unorm")).toBe(false);
  expect(n.render).toBe(2);
  await Bun.sleep(0);
  ok();
  expect(dayCloudsReady(dev, "rg8unorm")).toBe(false);
  expect(n.render).toBe(4);
  // (positive: in — ready, nothing asked any more)
  await Bun.sleep(0);
  expect(dayCloudsReady(dev, "rg8unorm")).toBe(true);
  expect(n.render).toBe(4);
});

test("B5, 5th lot — the sky chart's late pipelines: null until in (the pass left out), asked once a key, a refusal asked again", async () => {
  const { ChartOverlay } = await import("../src/chartoverlay");
  const { dev, n, ok } = fakeDevice(true);
  const me = { device: dev, late: new Map<string, GPURenderPipeline | null>() };
  const lateOf = (k: string) =>
    (
      ChartOverlay.prototype as unknown as { lateOf: (k: string, d: () => GPURenderPipelineDescriptor) => GPURenderPipeline | null }
    ).lateOf.call(me, k, () => ({}) as GPURenderPipelineDescriptor);
  expect(lateOf("composite/rgba16float")).toBeNull();
  await Bun.sleep(0);
  ok();
  expect(lateOf("composite/rgba16float")).toBeNull();
  expect(lateOf("composite/rgba16float")).toBeNull();
  expect(n.render).toBe(2);
  await Bun.sleep(0);
  expect(lateOf("composite/rgba16float")).not.toBeNull();
  expect(n.render).toBe(2);
});

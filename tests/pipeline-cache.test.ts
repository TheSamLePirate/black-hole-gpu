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

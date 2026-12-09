import { expect, test } from "bun:test";
import { pipelineCensus, pipelinesFailed, pipelinesPending, trackPipelines } from "../src/gpu-pipelines";

// PLAN-RENDU-VIDEO-AAA RV1 — the device's compiles counted until they settle (method rule 3): the positive witness — a compile held
// open is seen, by its label, and a failed one is recorded — and the negative — none asked, none seen; all settled, none left.

function fakeDevice() {
  const open: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
  const make = () =>
    new Promise((resolve, reject) => {
      open.push({ resolve, reject });
    });
  return {
    open,
    createComputePipelineAsync: (_d: { label?: string }) => make(),
    createRenderPipelineAsync: (_d: { label?: string }) => make(),
  };
}

test("none asked: none pending (negative)", () => {
  const d = fakeDevice();
  trackPipelines(d);
  expect(pipelinesPending(d)).toEqual([]);
  expect(pipelinesPending({})).toEqual([]);
});

test("a compile held open is seen by its label, then gone once it settles (positive)", async () => {
  const d = fakeDevice();
  trackPipelines(d);
  trackPipelines(d); // (wrapped once)
  const a = d.createComputePipelineAsync({ label: "trace: main" });
  const b = d.createRenderPipelineAsync({});
  expect(pipelinesPending(d).sort()).toEqual(["render pipeline", "trace: main"]);
  d.open[0]!.resolve("pipe");
  expect(await a).toBe("pipe");
  expect(pipelinesPending(d)).toEqual(["render pipeline"]);
  d.open[1]!.reject(new Error("bad WGSL"));
  await expect(b).rejects.toThrow("bad WGSL");
  expect(pipelinesPending(d)).toEqual([]);
  expect(pipelinesFailed(d)).toEqual(["createRenderPipelineAsync"]);
});

test("a creator that throws at once leaves nothing pending", () => {
  const d = {
    createComputePipelineAsync: () => {
      throw new Error("lost");
    },
  };
  trackPipelines(d);
  expect(() => (d.createComputePipelineAsync as (x: object) => unknown)({ label: "x" })).toThrow("lost");
  expect(pipelinesPending(d)).toEqual([]);
});

// PLAN-REGLAGES-MACHINES M2 (9 Dec 2026) — the census of what the device made: the positive witness — two pipelines and a shader
// module made are counted, with their labels and code size —; the negative — a pending or failed compile counts nothing, an untracked
// device has no census.
test("pipelineCensus counts what was made (positive) and nothing else (negative)", async () => {
  const d = {
    ...fakeDevice(),
    createRenderPipeline: (_d: { label?: string }) => "rp",
    createShaderModule: (_d: { label?: string; code?: string }) => "sm",
  };
  expect(pipelineCensus(d)).toBeNull();
  trackPipelines(d);
  expect(pipelineCensus(d)).toMatchObject({ pipelines: 0, shaders: 0, shaderKiB: 0, log: [] });
  expect(d.createShaderModule({ label: "scenery: raster", code: "x".repeat(2048) })).toBe("sm");
  expect(d.createRenderPipeline({ label: "scenery: forward" })).toBe("rp");
  const a = d.createComputePipelineAsync({ label: "cells: build" });
  const b = d.createComputePipelineAsync({ label: "bad" });
  expect(pipelineCensus(d)?.pipelines).toBe(1);
  d.open[0]?.resolve("cp");
  await a;
  d.open[1]?.reject(new Error("bad WGSL"));
  await expect(b).rejects.toThrow("bad WGSL");
  const c = pipelineCensus(d);
  expect(c?.pipelines).toBe(2);
  expect(c?.shaders).toBe(1);
  expect(c?.shaderKiB).toBe(2);
  expect(c?.log.map((e) => `${e.kind} ${e.label}`)).toEqual([
    "shader scenery: raster",
    "render scenery: forward",
    "compute async cells: build",
  ]);
  expect(pipelineCensus(d, Number.POSITIVE_INFINITY)?.log).toEqual([]);
});

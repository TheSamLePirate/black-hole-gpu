import { expect, test } from "bun:test";
import { pipelinesFailed, pipelinesPending, trackPipelines } from "../src/gpu-pipelines";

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

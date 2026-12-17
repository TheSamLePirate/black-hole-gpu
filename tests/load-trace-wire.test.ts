// The loads' trace wired to the page (src/load/trace-wire.ts, src/gpu-pipelines.ts): the fetches, the workers' messages, the GPU device's pipelines and shader
// modules become spans and marks — on fakes here (the globals restored after: a wrapped fetch or Worker
// left behind would trace the other test files).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { loadTrace } from "../src/load/trace";
import { trackPipelines } from "../src/gpu-pipelines";
import { traceFetch, traceWorkers } from "../src/load/trace-wire";

const realFetch = globalThis.fetch;
const realWorker = globalThis.Worker;

/** a worker that answers each message on the next tick, or never ("silent") */
class FakeWorker extends EventTarget {
  constructor(
    readonly url: string | URL,
    readonly options?: WorkerOptions,
  ) {
    super();
  }
  postMessage(m: unknown) {
    if (m !== "silent") queueMicrotask(() => this.dispatchEvent(new Event("message")));
  }
  terminate() {}
}

beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("broken")) throw new Error("network down");
    return new Response("x".repeat(4096), { status: url.includes("missing") ? 404 : 200, headers: { "content-length": "4096" } });
  }) as typeof fetch;
  (globalThis as { Worker: unknown }).Worker = FakeWorker;
  traceFetch();
  traceWorkers();
});
afterAll(() => {
  globalThis.fetch = realFetch;
  (globalThis as { Worker: unknown }).Worker = realWorker;
});

describe("the trace's wiring", () => {
  test("fetch: each request a span in its family's lane — status, size, failures", async () => {
    loadTrace.reset();
    await fetch("https://example.test/tiles/12/2048/1400.png");
    await fetch("https://example.test/assets/moon.ktx2");
    await fetch("https://example.test/models/f35.glb?v=2");
    await fetch("https://example.test/data/missing.json");
    await expect(fetch("https://example.test/broken.json")).rejects.toThrow("network down");
    const d = loadTrace.dump();
    expect(d.running).toEqual([]);
    expect(d.ended.map((s) => s.lane)).toEqual(["tiles", "textures", "network", "network", "network"]);
    expect(d.ended[1]!.detail).toMatchObject({ kind: "textures", status: 200, kb: 4 });
    expect(d.ended[2]!.label).toBe("example.test/models/f35.glb");
    expect(d.ended.map((s) => s.ok)).toEqual([true, true, true, false, false]);
    expect(String(d.ended[4]!.detail.error)).toContain("network down");
    expect(d.lanes.network.failed).toBe(2);
  });

  test("workers: a message answered is a span; one never answered stays running (its age seen)", async () => {
    loadTrace.reset();
    const w = new Worker("/assets/ktx2-worker-1a2b3c4d5e.js", { name: "ktx2" });
    w.postMessage({ file: 1 });
    w.postMessage("silent");
    await Bun.sleep(1);
    const d = loadTrace.dump();
    // (the first answered: closed; the second still waits — the next reply would close it, an approximation said so in the panel)
    expect(d.ended.map((s) => [s.lane, s.label, s.ok])).toEqual([["workers", "ktx2", true]]);
    expect(d.running.map((s) => s.label)).toEqual(["ktx2"]);
  });

  test("the device's one tracker (gpu-pipelines.ts): pipelines (async and sync) timed in their lane, a tracer kernel by its key, modules marked", async () => {
    loadTrace.reset();
    const dev = {
      createComputePipelineAsync: () => new Promise((r) => setTimeout(() => r({}), 5)),
      createRenderPipelineAsync: () => Promise.reject(new Error("bad vertex")),
      createComputePipeline: () => ({}),
      createRenderPipeline: () => ({}),
      createShaderModule: () => ({}),
    };
    trackPipelines(dev);
    trackPipelines(dev); // (once a device: not wrapped twice)
    const D = dev as unknown as GPUDevice;
    const kernel = D.createComputePipelineAsync({ label: "trace main (quality) 8192" } as GPUComputePipelineDescriptor);
    const broken = D.createRenderPipelineAsync({ label: "water" } as GPURenderPipelineDescriptor).catch(() => "caught");
    D.createRenderPipeline({ label: "sky" } as GPURenderPipelineDescriptor);
    D.createShaderModule({ label: "trace.wgsl", code: "x".repeat(3000) });

    expect(
      loadTrace
        .running()
        .filter((s) => s.lane === "kernels")
        .map((s) => [s.lane, s.detail.entry, s.detail.key, s.detail.quality]),
    ).toEqual([["kernels", "main", "8192", 1]]);
    await kernel;
    expect(await broken).toBe("caught");
    await Bun.sleep(1);
    const d = loadTrace.dump();
    const byLabel = Object.fromEntries(d.ended.map((s) => [s.label, s]));
    expect(byLabel["trace main (quality) 8192"]!.ok).toBe(true);
    expect(byLabel.water!.ok).toBe(false);
    expect(String(byLabel.water!.detail.error)).toContain("bad vertex");
    expect(byLabel.sky!.detail.sync).toBe(1);
    expect(d.marks.map((m) => [m.lane, m.label, m.detail.kb])).toEqual([["pipelines", "module trace.wgsl", 3]]);
  });
});

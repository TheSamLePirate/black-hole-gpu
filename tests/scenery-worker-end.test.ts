import { expect, test } from "bun:test";
import { D, packScenery, SCENERY_GRID, type SceneryReply, type SceneryRequest } from "../src/system/scenery-data";
import { EarthScenery } from "../src/system/scenery";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

// PLAN-REGLAGES-MACHINES M2 — lightSceneryWorker (10 Dec 2026, small machines only, its toggle): the scene's worker ended once its
// scene is handed — a full scene's build left ~250 MiB more in Safari's page on the iPad over KLAX, the GPU process then killed at
// the approach's start —, made again for the next scene. Positive witness: on, the worker ended at the reply and a new one asked
// for the next scene; negative: off, the same worker kept (T8m: its network's answers with it).

function harness(endWorker: boolean) {
  (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage ??= { STORAGE: 128, COPY_DST: 8 };
  const jobs: { request: SceneryRequest; worker: Worker & { terminated: boolean } }[] = [];
  let made = 0;
  const device = {
    limits: { maxStorageBuffersPerShaderStage: 9 },
    createBuffer: (v: { size: number }) => ({ size: v.size, destroy() {} }),
    queue: { writeBuffer() {}, onSubmittedWorkDone: () => Promise.resolve() },
  } as unknown as GPUDevice;
  const factory = () => {
    made++;
    const w = {
      terminated: false,
      onmessage: null,
      onerror: null,
      terminate() {
        this.terminated = true;
      },
      postMessage(request: SceneryRequest) {
        if ("id" in request) jobs.push({ request, worker: this as unknown as Worker & { terminated: boolean } });
      },
    };
    return w as unknown as Worker;
  };
  const scenery = new EarthScenery(device, factory);
  scenery.endWorker = endWorker;
  const at = (lat: number) => geodeticToCart(1, WGS84_F, lat * D, 2.35 * D, 400 / WGS84_A);
  const reply = (k: number) => {
    const j = jobs[k]!;
    j.worker.onmessage!({
      data: {
        id: j.request.id,
        lat: j.request.lat,
        lon: j.request.lon,
        bounds: [2.3, 48.8, 2.4, 48.9],
        buffer: packScenery([], new Uint32Array(SCENERY_GRID ** 2)),
      } satisfies SceneryReply,
    } as MessageEvent<SceneryReply>);
  };
  return { scenery, jobs, at, reply, made: () => made };
}

test("lightSceneryWorker on: the worker ended once its scene is handed, a new one for the next scene (positive)", async () => {
  const h = harness(true);
  h.scenery.update(h.at(48.86), "balanced", true, true);
  expect(h.jobs).toHaveLength(1);
  h.reply(0);
  expect(h.jobs[0]!.worker.terminated).toBe(true);
  expect(h.scenery.workersEnded).toBe(1);
  expect(h.scenery.active).toBe(true);
  // (another centre, 4.5 km on — within the 8 km that clear the scene and its worker anyway)
  // (the 3 s between two asks passed)
  (h.scenery as unknown as { attempted: number }).attempted = -Infinity;
  for (let i = 0; i < 5; i++) await Promise.resolve();
  h.scenery.update(h.at(48.9), "balanced", true, true);
  expect(h.jobs).toHaveLength(2);
  expect(h.made()).toBe(2);
  h.scenery.dispose();
});

test("lightSceneryWorker off: the worker kept for the next scene (negative)", async () => {
  const h = harness(false);
  h.scenery.update(h.at(48.86), "balanced", true, true);
  h.reply(0);
  expect(h.jobs[0]!.worker.terminated).toBe(false);
  expect(h.scenery.workersEnded).toBe(0);
  // (the 3 s between two asks passed)
  (h.scenery as unknown as { attempted: number }).attempted = -Infinity;
  for (let i = 0; i < 5; i++) await Promise.resolve();
  h.scenery.update(h.at(48.9), "balanced", true, true);
  expect(h.jobs).toHaveLength(2);
  expect(h.made()).toBe(1);
  h.scenery.dispose();
});

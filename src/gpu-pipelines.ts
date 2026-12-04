// PLAN-RENDU-VIDEO-AAA RV1 — every pipeline the device is compiling, whoever asked for it (the tracer's cascade, the scenery's raster,
// the craft, the far layer, the water, the clouds…): the device's two asynchronous creators wrapped once, each call counted until it
// settles, its label kept. A frame drawn while one compiles may hold a stand-in (renderer.rasterStandIn, a covering key) or skip a
// pass; the Studio's films wait until none is left (renderer.frameCompleteness). One owner: the device's creation (renderer.ts).

interface Tracked {
  pending: Map<number, string>;
  seq: number;
  /** compiles that failed since the device was made: their labels (a failed one is no longer pending) */
  failed: string[];
}

const tracked = new WeakMap<object, Tracked>();

type AsyncCreator = (desc: { label?: string }) => Promise<unknown>;

/** Wraps the device's createComputePipelineAsync and createRenderPipelineAsync (once; a device without them is left alone). */
export function trackPipelines(device: object): void {
  if (tracked.has(device)) return;
  const t: Tracked = { pending: new Map(), seq: 0, failed: [] };
  tracked.set(device, t);
  const d = device as Record<string, unknown>;
  for (const name of ["createComputePipelineAsync", "createRenderPipelineAsync"]) {
    const f = d[name];
    if (typeof f !== "function") continue;
    const orig = (f as AsyncCreator).bind(device);
    d[name] = (desc: { label?: string }) => {
      const id = ++t.seq;
      t.pending.set(id, desc?.label || (name === "createComputePipelineAsync" ? "compute pipeline" : "render pipeline"));
      let p: Promise<unknown>;
      try {
        p = orig(desc);
      } catch (e) {
        t.pending.delete(id);
        throw e;
      }
      return p.then(
        (v) => {
          t.pending.delete(id);
          return v;
        },
        (e) => {
          t.pending.delete(id);
          t.failed.push(desc?.label || name);
          throw e;
        },
      );
    };
  }
}

/** The labels of the pipelines the device is compiling now (none: an untracked device). */
export function pipelinesPending(device: object): string[] {
  const t = tracked.get(device);
  return t ? [...t.pending.values()] : [];
}

/** The labels of the compiles that failed on this device. */
export function pipelinesFailed(device: object): string[] {
  return tracked.get(device)?.failed.slice() ?? [];
}

// PLAN-RENDU-VIDEO-AAA RV1 — every pipeline the device is compiling, whoever asked for it (the tracer's cascade, the scenery's raster,
// the craft, the far layer, the water, the clouds…): the device's two asynchronous creators wrapped once, each call counted until it
// settles, its label kept. A frame drawn while one compiles may hold a stand-in (renderer.rasterStandIn, a covering key) or skip a
// pass; the Studio's films wait until none is left (renderer.frameCompleteness). One owner: the device's creation (renderer.ts).
// PLAN-REGLAGES-MACHINES M2 (9 Dec 2026): every pipeline and shader module the device made is also counted, with when and how long
// (pipelineCensus) — on the iPad, Safari's GPU process grows from ~232 to ~380 MB when the scenery appears and is then killed by
// jetsam (its ActiveSoft limit is 300 MB): the compiles made then are the suspects, read here against the process's memory.
// 17 Dec 2026: each also in the loads' trace (load/trace.ts — the Labo's loads debugger): a pipeline a span from its call to its
// settling, in the kernels' lane for the tracer's (« trace <entry> <key> ») and the pipelines' for the others; a shader module a mark.

import { loadTrace, pipelineLane } from "./load/trace";

/** One pipeline or shader module the device made: when [ms since the page's start], which creator, its label, how long it took [ms]
 *  (a synchronous creator: its call; an asynchronous one: until it settled; a shader module: its call), its code's size [chars]. */
export interface MadeEntry {
  at: number;
  kind: "compute" | "render" | "compute async" | "render async" | "shader";
  label: string;
  ms: number;
  chars: number;
}

/** The device's pipelines and shader modules made since it was created: counts, WGSL size, and the last LOG_MAX of them. */
export interface PipelineCensus {
  pipelines: number;
  shaders: number;
  /** the WGSL given to createShaderModule [KiB] */
  shaderKiB: number;
  /** the time spent creating them: synchronous calls and asynchronous compiles until settled [ms] */
  ms: number;
  log: MadeEntry[];
}

interface Tracked {
  pending: Map<number, string>;
  seq: number;
  /** compiles that failed since the device was made: their labels (a failed one is no longer pending) */
  failed: string[];
  made: { pipelines: number; shaders: number; chars: number; ms: number; log: MadeEntry[] };
}

const tracked = new WeakMap<object, Tracked>();
const LOG_MAX = 1500;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

type AsyncCreator = (desc: { label?: string }) => Promise<unknown>;
type SyncCreator = (desc: { label?: string; code?: string }) => unknown;

function record(t: Tracked, kind: MadeEntry["kind"], label: string, t0: number, chars = 0) {
  const ms = now() - t0;
  if (kind === "shader") {
    t.made.shaders++;
    t.made.chars += chars;
  } else t.made.pipelines++;
  t.made.ms += ms;
  t.made.log.push({ at: Math.round(t0), kind, label, ms: Math.round(ms * 10) / 10, chars });
  if (t.made.log.length > LOG_MAX) t.made.log.shift();
}

/** Wraps the device's createComputePipelineAsync and createRenderPipelineAsync (once; a device without them is left alone), and counts
 *  its synchronous pipelines and its shader modules. */
export function trackPipelines(device: object): void {
  if (tracked.has(device)) return;
  const t: Tracked = { pending: new Map(), seq: 0, failed: [], made: { pipelines: 0, shaders: 0, chars: 0, ms: 0, log: [] } };
  tracked.set(device, t);
  const d = device as Record<string, unknown>;
  for (const name of ["createComputePipelineAsync", "createRenderPipelineAsync"]) {
    const f = d[name];
    if (typeof f !== "function") continue;
    const orig = (f as AsyncCreator).bind(device);
    const kind = name === "createComputePipelineAsync" ? "compute async" : "render async";
    d[name] = (desc: { label?: string }) => {
      const id = ++t.seq;
      const label = desc?.label || (name === "createComputePipelineAsync" ? "compute pipeline" : "render pipeline");
      t.pending.set(id, label);
      const t0 = now();
      const { lane, detail } = pipelineLane(label);
      const span = loadTrace.begin(lane, label, { ...detail, async: 1 });
      let p: Promise<unknown>;
      try {
        p = orig(desc);
      } catch (e) {
        t.pending.delete(id);
        loadTrace.end(span, false, { error: String((e as Error)?.message ?? e).slice(0, 160) });
        throw e;
      }
      return p.then(
        (v) => {
          t.pending.delete(id);
          record(t, kind, label, t0);
          loadTrace.end(span, true);
          return v;
        },
        (e) => {
          t.pending.delete(id);
          t.failed.push(desc?.label || name);
          loadTrace.end(span, false, { error: String((e as Error)?.message ?? e).slice(0, 160) });
          throw e;
        },
      );
    };
  }
  for (const [name, kind] of [
    ["createComputePipeline", "compute"],
    ["createRenderPipeline", "render"],
    ["createShaderModule", "shader"],
  ] as const) {
    const f = d[name];
    if (typeof f !== "function") continue;
    const orig = (f as SyncCreator).bind(device);
    d[name] = (desc: { label?: string; code?: string }) => {
      const t0 = now();
      const v = orig(desc);
      const label = desc?.label || name;
      record(t, kind, label, t0, kind === "shader" ? (desc?.code?.length ?? 0) : 0);
      // (the loads' trace: a module a mark — its size, its time —; a synchronous pipeline a span — the main thread held for it)
      if (kind === "shader")
        loadTrace.mark("pipelines", `module ${label}`, {
          kb: Math.round((desc?.code?.length ?? 0) / 1024),
          ms: Math.round((now() - t0) * 10) / 10,
        });
      else {
        const { lane, detail } = pipelineLane(label);
        loadTrace.span(lane, label, t0, now(), true, { ...detail, sync: 1 });
      }
      return v;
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

/** The pipelines and shader modules the device made (null: an untracked device); `since` [ms, the page's clock]: only the log's
 *  entries made after it. */
export function pipelineCensus(device: object, since = 0): PipelineCensus | null {
  const t = tracked.get(device);
  if (!t) return null;
  const m = t.made;
  return {
    pipelines: m.pipelines,
    shaders: m.shaders,
    shaderKiB: Math.round(m.chars / 102.4) / 10,
    ms: Math.round(m.ms),
    log: m.log.filter((e) => e.at >= since),
  };
}

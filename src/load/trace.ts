// The loads' trace (Sam's ask, 17 Dec 2026: « un debug panel qui montre tout l'état des compilations, prédictions, préchargements… »):
// every work the game does to get its pictures ready — pipelines and the tracer's kernels compiled, keys asked ahead (title, menus,
// voyages, calibration), the start's stages, the network's downloads (tiles, textures, models, data), the textures transcoded, the
// workers' messages, the tiles' publication — as spans on a common clock, beside each frame's interval and class (I/V/A/B, the
// register's — load/register.ts). The Labo's « Loads debugger » (ui/loads-debug.ts) draws it as a timeline; __bh.loads.trace() returns
// it; e2e read it.
//
// Pure: no DOM, no GPU. The producers call the singleton `loadTrace` (load/trace-wire.ts wraps fetch, Worker and the GPU device; the
// anticipation queue, the stages, the tiles call it themselves). Bounded: the oldest ended spans, marks and frames dropped past their
// caps — a ring, never a growing log. Tested under Bun (tests/load-trace.test.ts).

import type { LoadClass } from "./register";

/** the families of work, one lane each in the timeline, in their order */
export const TRACE_LANES = ["kernels", "pipelines", "ahead", "stages", "network", "textures", "tiles", "workers"] as const;
export type TraceLane = (typeof TRACE_LANES)[number];

/** a work with a start and, once over, an end */
export interface TraceSpan {
  id: number;
  lane: TraceLane;
  label: string;
  /** [ms, the page's clock] */
  start: number;
  /** null while it runs */
  end: number | null;
  /** null while it runs; false: failed or given up */
  ok: boolean | null;
  /** what the reader is told on hover: a key decoded, a size, a source… */
  detail: Record<string, string | number>;
}

/** an instant: a key used, a page published, a frame's stand-in… */
export interface TraceMark {
  lane: TraceLane;
  t: number;
  label: string;
  detail: Record<string, string | number>;
}

/** a frame as the loop saw it */
export interface TraceFrame {
  t: number;
  /** from the frame before [ms] */
  ms: number;
  cls: LoadClass;
  /** the GPU's last frame time [ms], -1 unknown */
  gpuMs: number;
}

/** the caps: spans ended kept, marks, frames (≈ 5 min at 60 images/s) */
export const TRACE_SPANS = 3000;
export const TRACE_MARKS = 2000;
export const TRACE_FRAMES = 18_000;
/** spans still running past this long are kept but said stuck [ms] (a compile of minutes on a weak D3D12 driver is real: they stay) */
export const TRACE_LONG_MS = 60_000;

export class LoadTrace {
  private next = 1;
  private open = new Map<number, TraceSpan>();
  private ended: TraceSpan[] = [];
  private marks: TraceMark[] = [];
  private frames: TraceFrame[] = [];
  private lastFrame = Number.NaN;
  /** per lane: spans begun, failed, since the page began (or the last reset) */
  private counts = new Map<TraceLane, { begun: number; failed: number }>();

  constructor(private clock: () => number = () => performance.now()) {}

  /** a work begun now: its id, for `end` */
  begin(lane: TraceLane, label: string, detail: Record<string, string | number> = {}): number {
    const id = this.next++;
    this.open.set(id, { id, lane, label, start: this.clock(), end: null, ok: null, detail: { ...detail } });
    const c = this.counts.get(lane) ?? { begun: 0, failed: 0 };
    c.begun++;
    this.counts.set(lane, c);
    return id;
  }

  /** a work over: ok, or failed / given up; more detail merged in (its size, its outcome) */
  end(id: number, ok = true, detail?: Record<string, string | number>) {
    const s = this.open.get(id);
    if (!s) return;
    this.open.delete(id);
    s.end = Math.max(s.start, this.clock());
    s.ok = ok;
    if (detail) Object.assign(s.detail, detail);
    if (!ok) this.counts.get(s.lane)!.failed++;
    this.push(this.ended, s, TRACE_SPANS);
  }

  /** a work known only once over (its start and end given) */
  span(lane: TraceLane, label: string, start: number, end: number, ok = true, detail: Record<string, string | number> = {}) {
    const id = this.begin(lane, label, detail);
    const s = this.open.get(id)!;
    s.start = start;
    this.open.delete(id);
    s.end = Math.max(start, end);
    s.ok = ok;
    if (!ok) this.counts.get(lane)!.failed++;
    this.push(this.ended, s, TRACE_SPANS);
  }

  mark(lane: TraceLane, label: string, detail: Record<string, string | number> = {}, t = this.clock()) {
    this.push(this.marks, { lane, t, label, detail: { ...detail } }, TRACE_MARKS);
  }

  /** a frame of the loop: its interval from the last, its class */
  frame(cls: LoadClass, gpuMs = -1, t = this.clock()) {
    const ms = Number.isFinite(this.lastFrame) ? t - this.lastFrame : 0;
    this.lastFrame = t;
    this.push(this.frames, { t, ms, cls, gpuMs }, TRACE_FRAMES);
  }

  /** the works running now, oldest first */
  running(): TraceSpan[] {
    return [...this.open.values()].sort((a, b) => a.start - b.start);
  }

  /** what overlaps [t0, t1]: the spans (running ones too), the marks and frames within */
  window(t0: number, t1: number): { spans: TraceSpan[]; marks: TraceMark[]; frames: TraceFrame[] } {
    const spans = [...this.ended.filter((s) => s.end! >= t0 && s.start <= t1), ...[...this.open.values()].filter((s) => s.start <= t1)];
    return {
      spans,
      marks: this.marks.filter((m) => m.t >= t0 && m.t <= t1),
      frames: this.frames.filter((f) => f.t >= t0 && f.t <= t1),
    };
  }

  /** per lane: running now, begun and failed since the reset */
  laneCounts(): Record<TraceLane, { running: number; begun: number; failed: number }> {
    const out = {} as Record<TraceLane, { running: number; begun: number; failed: number }>;
    for (const l of TRACE_LANES) out[l] = { running: 0, begun: this.counts.get(l)?.begun ?? 0, failed: this.counts.get(l)?.failed ?? 0 };
    for (const s of this.open.values()) out[s.lane].running++;
    return out;
  }

  /** the last frames' intervals: median, 95th percentile, longest [ms], and the shares of each class, over `seconds` */
  frameStats(seconds: number, now = this.clock()) {
    const f = this.frames.filter((x) => x.t >= now - seconds * 1000 && x.ms > 0);
    const ms = f.map((x) => x.ms).sort((a, b) => a - b);
    const q = (p: number) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(p * ms.length))]! : 0);
    const cls: Record<LoadClass, number> = { I: 0, V: 0, A: 0, B: 0 };
    for (const x of f) cls[x.cls]++;
    return { n: f.length, p50: q(0.5), p95: q(0.95), max: ms.at(-1) ?? 0, cls };
  }

  /** the whole trace, for __bh and the e2e (copies) */
  dump() {
    return {
      at: this.clock(),
      running: this.running().map((s) => ({ ...s, detail: { ...s.detail } })),
      ended: this.ended.map((s) => ({ ...s, detail: { ...s.detail } })),
      marks: this.marks.map((m) => ({ ...m, detail: { ...m.detail } })),
      frames: this.frames.slice(),
      lanes: this.laneCounts(),
    };
  }

  reset() {
    this.open.clear();
    this.ended = [];
    this.marks = [];
    this.frames = [];
    this.counts.clear();
    this.lastFrame = Number.NaN;
  }

  private push<T>(list: T[], v: T, cap: number) {
    list.push(v);
    // (dropped by blocks — a tenth at a time —: a shift per push would be quadratic)
    if (list.length > cap) list.splice(0, list.length - cap + Math.floor(cap / 10));
  }
}

/** the page's one trace */
export const loadTrace = new LoadTrace();

/**
 * The timeline's rows: each lane's spans packed into rows where none overlaps (the first row that is free at a span's start), at most
 * `maxRows` a lane — the others counted in `hidden`. `now` closes the running ones for the packing.
 */
export function packRows(spans: readonly TraceSpan[], now: number, maxRows: number) {
  const byLane = new Map<TraceLane, { rows: TraceSpan[][]; hidden: number }>();
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const L = byLane.get(s.lane) ?? { rows: [], hidden: 0 };
    byLane.set(s.lane, L);
    const end = (x: TraceSpan) => x.end ?? now;
    const row = L.rows.find((r) => end(r.at(-1)!) <= s.start);
    if (row) row.push(s);
    else if (L.rows.length < maxRows) L.rows.push([s]);
    else L.hidden++;
  }
  return byLane;
}

/** a pipeline's lane from its label: « trace <entry>[ (quality)] <key> » (renderer.ts) a kernel of the tracer, its entry and key
 *  decoded; any other a pipeline */
export function pipelineLane(label: string): { lane: "kernels" | "pipelines"; detail: Record<string, string | number> } {
  const m = /^trace (\S+)( \(quality\))? (\S+)$/.exec(label);
  if (m) return { lane: "kernels", detail: { entry: m[1]!, key: m[3]!, ...(m[2] ? { quality: 1 } : {}) } };
  return { lane: "pipelines", detail: {} };
}

/** a URL's family in the network lane: the tiles, the textures, the models, the data */
export function urlKind(url: string): "tiles" | "textures" | "models" | "shaders" | "data" {
  const u = url.toLowerCase().split("?")[0]!;
  if (/\/(tiles?|wmts|terrarium|elevation|ortho)\b|geopf|\/\d+\/\d+\/\d+(\.\w+)?$|\.(pbf|mvt|terrain)$/.test(u)) return "tiles";
  if (/\.(ktx2|basis|jpe?g|png|webp|avif|exr|hdr)$/.test(u)) return "textures";
  if (/\.(glb|gltf|kmesh|mesh|bin|obj)$/.test(u)) return "models";
  if (/\.(wgsl|wasm)$/.test(u)) return "shaders";
  return "data";
}

/** The GPU's memory as the debugger reads it: the page's VRAM census (bench/vram.ts — installed on every page by load/trace-boot.ts,
 *  the one book of the page's allocations): the total, its peak and the part the GPU writes itself [MiB], the largest entries by label.
 *  Null: no census (no WebGPU). An estimate from the descriptors: the drivers pad and align. */
export interface GpuMemory {
  mib: number;
  peakMiB: number;
  gpuWrittenMiB: number;
  top: { label: string; kind: "texture" | "buffer"; n: number; mib: number }[];
}

/** the trace in short, for TARS (`loads trace`): the lanes' counts, the works running (their age), the last 20 ended (their length),
 *  the last 10 failures, the GPU memory (its total, peak and 8 largest entries) — figures rounded, nothing the player typed */
export interface TraceDigest {
  lanes: ReturnType<LoadTrace["laneCounts"]>;
  running: { lane: TraceLane; label: string; ageS: number }[];
  recent: { lane: TraceLane; label: string; ms: number; ok: boolean }[];
  failures: { lane: TraceLane; label: string; detail: Record<string, string | number> }[];
  memory: GpuMemory | null;
}

export function traceDigest(trace: LoadTrace, memory: GpuMemory | null, now = performance.now()): TraceDigest {
  const d = trace.dump();
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    lanes: d.lanes,
    running: d.running.map((s) => ({ lane: s.lane, label: s.label, ageS: Math.round((now - s.start) / 100) / 10 })),
    recent: d.ended.slice(-20).map((s) => ({ lane: s.lane, label: s.label, ms: Math.round(s.end! - s.start), ok: s.ok !== false })),
    failures: d.ended
      .filter((s) => s.ok === false)
      .slice(-10)
      .map((s) => ({ lane: s.lane, label: s.label, detail: s.detail })),
    memory: memory && {
      mib: r1(memory.mib),
      peakMiB: r1(memory.peakMiB),
      gpuWrittenMiB: r1(memory.gpuWrittenMiB),
      top: memory.top.slice(0, 8).map((e) => ({ ...e, mib: r1(e.mib) })),
    },
  };
}

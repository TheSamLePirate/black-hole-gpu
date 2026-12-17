import { describe, expect, test } from "bun:test";
import { AnticipationQueue } from "../src/load/anticipation";
import { LoadTrace, packRows, TRACE_FRAMES, TRACE_LANES, TRACE_SPANS, type TraceSpan, traceDigest, urlKind } from "../src/load/trace";

// The loads' trace (src/load/trace.ts — the Labo's loads debugger, __bh.loads.trace()): spans with a start and an end on the page's
// clock, marks, frames with their class; bounded; the timeline's rows packed without overlap; the network's URLs sorted by family; the
// anticipation queue's keys traced with their outcome.

const clocked = () => {
  let t = 0;
  const trace = new LoadTrace(() => t);
  return { trace, at: (x: number) => void (t = x) };
};

describe("spans, marks and frames", () => {
  test("a span begun runs until it ends; its outcome and detail merged; failed ones counted per lane", () => {
    const { trace, at } = clocked();
    at(100);
    const a = trace.begin("kernels", "trace main 1342", { key: 1342 });
    at(150);
    const b = trace.begin("network", "tile 14/3/5");
    expect(trace.running().map((s) => s.label)).toEqual(["trace main 1342", "tile 14/3/5"]);
    at(400);
    trace.end(a, true, { kb: 300 });
    trace.end(b, false, { status: 404 });
    // (ended twice: nothing more)
    trace.end(a, false);
    expect(trace.running()).toEqual([]);
    const all = trace.window(0, 1000).spans;
    expect(all.find((s) => s.id === a)).toMatchObject({ start: 100, end: 400, ok: true, detail: { key: 1342, kb: 300 } });
    expect(all.find((s) => s.id === b)).toMatchObject({ ok: false, detail: { status: 404 } });
    expect(trace.laneCounts().kernels).toEqual({ running: 0, begun: 1, failed: 0 });
    expect(trace.laneCounts().network).toEqual({ running: 0, begun: 1, failed: 1 });
  });
  test("a window holds what overlaps it — a running span from before it too —, the marks and frames within", () => {
    const { trace, at } = clocked();
    at(0);
    const long = trace.begin("pipelines", "sky");
    at(10);
    trace.span("tiles", "published · 3 pages", 10, 12, true, { pages: 3 });
    at(500);
    trace.mark("ahead", "used · 7");
    trace.frame("I", 4);
    at(517);
    trace.frame("V", 30);
    const w = trace.window(400, 600);
    expect(w.spans.map((s) => s.id)).toEqual([long]);
    expect(w.marks.map((m) => m.label)).toEqual(["used · 7"]);
    expect(w.frames).toEqual([
      { t: 500, ms: 0, cls: "I", gpuMs: 4 },
      { t: 517, ms: 17, cls: "V", gpuMs: 30 },
    ]);
    expect(trace.window(0, 20).spans.length).toBe(2);
  });
  test("bounded: the oldest ended spans and frames dropped past their caps, the running ones kept", () => {
    const { trace, at } = clocked();
    const keep = trace.begin("kernels", "a long compile");
    for (let i = 0; i < TRACE_SPANS + 500; i++) {
      at(i);
      trace.span("network", `f${i}`, i, i + 1);
    }
    for (let i = 0; i < TRACE_FRAMES + 500; i++) trace.frame("I", -1, i);
    const d = trace.dump();
    expect(d.ended.length).toBeLessThanOrEqual(TRACE_SPANS);
    expect(d.ended.length).toBeGreaterThan(TRACE_SPANS * 0.8);
    expect(d.ended.at(-1)!.label).toBe(`f${TRACE_SPANS + 499}`);
    expect(d.frames.length).toBeLessThanOrEqual(TRACE_FRAMES);
    expect(d.running.map((s) => s.id)).toEqual([keep]);
  });
  test("the frames' statistics over the last seconds: median, 95th, longest, the classes' counts", () => {
    const { trace, at } = clocked();
    let t = 0;
    for (let i = 0; i < 100; i++) trace.frame(i === 50 ? "A" : "I", -1, (t += i === 50 ? 1200 : 16));
    at(t);
    const s = trace.frameStats(60);
    expect(s.p50).toBe(16);
    expect(s.max).toBe(1200);
    // (the first frame has no interval: left out)
    expect(s.cls).toEqual({ I: 98, V: 0, A: 1, B: 0 });
    // (negative: an older window sees none)
    at(t + 120_000);
    expect(trace.frameStats(60).n).toBe(0);
  });
});

describe("the timeline's rows", () => {
  const span = (id: number, lane: TraceSpan["lane"], start: number, end: number | null): TraceSpan => ({
    id,
    lane,
    label: `s${id}`,
    start,
    end,
    ok: end === null ? null : true,
    detail: {},
  });
  test("each lane's spans in rows where none overlaps, at most maxRows — the rest counted", () => {
    const rows = packRows(
      [
        span(1, "kernels", 0, 10),
        span(2, "kernels", 5, 15),
        span(3, "kernels", 10, 20),
        span(4, "kernels", 6, 8),
        span(5, "tiles", 0, null),
      ],
      30,
      2,
    );
    const k = rows.get("kernels")!;
    expect(k.rows.map((r) => r.map((s) => s.id))).toEqual([[1, 3], [2]]);
    expect(k.hidden).toBe(1);
    expect(rows.get("tiles")!.rows).toHaveLength(1);
    // (every row free of overlap — the running one closed at now)
    for (const L of rows.values())
      for (const r of L.rows) for (let i = 1; i < r.length; i++) expect(r[i]!.start).toBeGreaterThanOrEqual(r[i - 1]!.end ?? 30);
  });
});

describe("the network's families", () => {
  test("tiles, textures, models, shaders and data told apart", () => {
    expect(urlKind("https://data.geopf.fr/wmts?LAYER=x&TILEMATRIX=14")).toBe("tiles");
    expect(urlKind("/tiles/terrarium/12/2048/1400.png")).toBe("tiles");
    expect(urlKind("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/5/6.png")).toBe("tiles");
    expect(urlKind("/assets/planets/ktx2/mars.ktx2")).toBe("textures");
    expect(urlKind("/assets/planets/moon.jpg?v=3")).toBe("textures");
    expect(urlKind("/assets/f35/f35b.glb")).toBe("models");
    expect(urlKind("/basis_transcoder.wasm")).toBe("shaders");
    expect(urlKind("/api/metar?ids=LFPG")).toBe("data");
    expect(new Set(TRACE_LANES).size).toBe(TRACE_LANES.length);
  });
});

describe("the anticipation queue in the trace (lane « ahead »)", () => {
  test("a key asked: its span until ready, its use marked with its head start; a late one closed at its use; a dropped one failed", () => {
    const { trace, at } = clocked();
    const q = new AnticipationQueue(trace);
    at(0);
    q.ask("calibration", 11, 0);
    q.ask("menu", 22, 0);
    q.ask("title", 33, 0);
    at(4000);
    q.frame(4000, -1, (k) => k === 11);
    at(9000);
    q.frame(9000, 11, () => false);
    at(9500);
    q.frame(9500, 22, () => false);
    at(9600);
    q.drop("title", 9600);
    const spans = trace.window(0, 10_000).spans;
    const of = (k: number) => spans.find((s) => s.detail.key === k)!;
    expect(of(11)).toMatchObject({ start: 0, end: 4000, ok: true, detail: { outcome: "ready", source: "calibration" } });
    expect(of(22)).toMatchObject({ end: 9500, ok: true, detail: { outcome: "late" } });
    expect(of(33)).toMatchObject({ end: 9600, ok: false, detail: { outcome: "dropped" } });
    expect(trace.window(0, 10_000).marks).toEqual([
      { lane: "ahead", t: 9000, label: "used · 11", detail: { source: "calibration", key: 11, headStartMs: 5000 } },
    ]);
    expect(trace.running()).toEqual([]);
  });
});

describe("the trace in short, for TARS (traceDigest)", () => {
  test("lanes, running with their age, the last ended, the failures, the memory rounded", () => {
    let t = 0;
    const T = new LoadTrace(() => t);
    const a = T.begin("kernels", "trace main 1");
    T.end(T.begin("tiles", "12/2048/1400"), false, { status: 404 });
    t = 1234;
    T.end(a);
    T.begin("workers", "ktx2");
    t = 2000;
    const d = traceDigest(
      T,
      { mib: 512.34, peakMiB: 600.06, gpuWrittenMiB: 100.01, top: [{ label: "earth tiles", kind: "texture", n: 3, mib: 144.04 }] },
      t,
    );
    expect(d.running).toEqual([{ lane: "workers", label: "ktx2", ageS: 0.8 }]);
    expect(d.recent.map((r) => [r.label, r.ms, r.ok])).toEqual([
      ["12/2048/1400", 0, false],
      ["trace main 1", 1234, true],
    ]);
    expect(d.failures).toEqual([{ lane: "tiles", label: "12/2048/1400", detail: { status: 404 } }]);
    expect(d.memory).toEqual({
      mib: 512.3,
      peakMiB: 600.1,
      gpuWrittenMiB: 100,
      top: [{ label: "earth tiles", kind: "texture", n: 3, mib: 144 }],
    });
    expect(traceDigest(T, null, t).memory).toBeNull();
    expect(d.lanes.tiles.failed).toBe(1);
  });
});

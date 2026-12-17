// The Labo's loads debugger, its model (src/load/loads-debug-model.ts): the seven cards from the sources, their tones, both languages.
import { describe, expect, test } from "bun:test";
import { AnticipationQueue } from "../src/load/anticipation";
import { type DebugSources, debugCards, LANE_NAMES, overallTone, spanTone } from "../src/load/loads-debug-model";
import { LoadTrace, TRACE_LANES, TRACE_LONG_MS } from "../src/load/trace";
import { NO_WAIT } from "../src/load/wait-state";

function sources(over: Partial<DebugSources> = {}): DebugSources {
  const T = new LoadTrace(() => 0);
  return {
    now: 10_000,
    budgetMs: 16.7,
    gpuMs: 9,
    scale: 0.75,
    frames: T.frameStats(10, 10_000),
    compiles: null,
    anticipation: null,
    calibration: null,
    wait: NO_WAIT,
    tiles: null,
    ktx: { queued: 0, inFlight: false },
    lanes: T.laneCounts(),
    running: [],
    passes: [],
    memory: null,
    ...over,
  };
}

const card = (s: DebugSources, id: string) => debugCards(s).find((c) => c.id === id)!;

describe("loads debugger model", () => {
  test("seven cards, in their order, every word in both languages", () => {
    const cards = debugCards(sources());
    expect(cards.map((c) => c.id)).toEqual(["image", "compiles", "predictions", "wait", "tiles", "assets", "gpu"]);
    for (const c of cards) {
      expect(c.title.fr.length && c.title.en.length).toBeGreaterThan(0);
      expect(c.unit.fr.length && c.unit.en.length).toBeGreaterThan(0);
      for (const r of c.rows) {
        expect(r.k.fr.length && r.k.en.length).toBeGreaterThan(0);
        if (typeof r.v !== "string") expect(r.v.fr.length && r.v.en.length).toBeGreaterThan(0);
      }
    }
    for (const l of TRACE_LANES) expect(LANE_NAMES[l].name.fr && LANE_NAMES[l].what.en).toBeTruthy();
  });

  test("the frame card: idle with no frame, ok under the budget, bad far over it (positive and negative witness)", () => {
    expect(card(sources(), "image").tone).toBe("idle");
    let t = 0;
    const T = new LoadTrace(() => t);
    for (let i = 0; i < 120; i++) T.frame("I", 8, (t = i * 16));
    const ok = card(sources({ frames: T.frameStats(10, t) }), "image");
    expect(ok.tone).toBe("ok");
    expect(ok.big).toBe("63");
    const S = new LoadTrace(() => t);
    for (let i = 0; i < 120; i++) S.frame(i % 2 ? "B" : "V", 50, (t = i * 50));
    const bad = card(sources({ frames: S.frameStats(10, t) }), "image");
    expect(bad.tone).toBe("bad");
    expect(bad.rows.find((r) => r.k.en.startsWith("B"))!.tone).toBe("bad");
  });

  test("the compiles card: running, queued, failed, the last ones", () => {
    const T = new LoadTrace(() => 0);
    const report = {
      count: 2,
      cold: 1,
      seconds: 31,
      compiles: [
        { pipeline: "main", key: 8192, seconds: 30, ok: true, cached: false, startedAt: 0 },
        { pipeline: "env", key: 0, seconds: 1, ok: true, cached: true, startedAt: 0 },
      ],
    };
    const c = card(
      sources({ compiles: { running: ["the tracer (scenery)"], pending: 3, heldQuiet: 1, etaS: 12, report }, lanes: T.laneCounts() }),
      "compiles",
    );
    expect(c.tone).toBe("busy");
    expect(c.big).toBe("3");
    expect(c.sub.en).toContain("12 s");
    expect(c.rows.find((r) => r.k.en === "Queued")!.v).toBe("2");
    expect(c.rows.some((r) => r.k.en === "env · 0" && (r.v as { en: string }).en.includes("cached"))).toBe(true);
    // (a failed pipeline in the trace: the card says it, bad)
    T.end(T.begin("pipelines", "water"), false);
    const f = card(sources({ compiles: { running: [], pending: 0, heldQuiet: 0, etaS: null, report }, lanes: T.laneCounts() }), "compiles");
    expect(f.tone).toBe("bad");
    // (and nothing running, nothing failed: ok)
    expect(card(sources({ compiles: { running: [], pending: 0, heldQuiet: 0, etaS: null, report } }), "compiles").tone).toBe("ok");
  });

  test("the predictions card from the anticipation queue: in time, late, wasted", () => {
    const T = new LoadTrace(() => 0);
    const q = new AnticipationQueue(T);
    q.ask("title", 1, 0);
    q.ask("voyage", 2, 0);
    q.frame(100, -1, (k) => k === 1);
    q.frame(200, 1, () => true);
    const inTime = card(sources({ anticipation: q.report() }), "predictions");
    expect(inTime.big).toBe("1/2");
    expect(inTime.tone).toBe("busy");
    const q2 = new AnticipationQueue(T);
    q2.ask("voyage", 7, 0);
    q2.frame(50, 7, () => false);
    const late = card(sources({ anticipation: q2.report() }), "predictions");
    expect(late.tone).toBe("bad");
    expect(late.rows.find((r) => r.k.en === "Late")!.v).toBe("1");
    expect(card(sources(), "predictions").tone).toBe("idle");
  });

  test("the wait card: none, then a wait growing bad past 10 s", () => {
    expect(card(sources(), "wait").tone).toBe("ok");
    const w = { ...NO_WAIT, waiting: true, kind: "compile" as const, what: ["main 8192"], since: 5_000, world: "stage0" as const };
    expect(card(sources({ wait: w }), "wait").tone).toBe("warn");
    expect(card(sources({ wait: { ...w, since: -1 } }), "wait").tone).toBe("bad");
  });

  test("span tones: running, stuck, failed, the predictions' outcomes", () => {
    const T = new LoadTrace(() => 0);
    const id = T.begin("kernels", "trace main 1");
    const run = T.running()[0]!;
    expect(spanTone(run, 1000)).toBe("busy");
    expect(spanTone(run, TRACE_LONG_MS + 1)).toBe("bad");
    T.end(id, false);
    expect(spanTone(T.dump().ended[0]!, 2000)).toBe("bad");
    T.span("ahead", "voyage · 2", 0, 10, true, { outcome: "late" });
    T.span("ahead", "voyage · 3", 0, 10, true, { outcome: "ready" });
    T.span("ahead", "voyage · 4", 0, 10, false, { outcome: "dropped" });
    expect(
      T.dump()
        .ended.slice(1)
        .map((s) => spanTone(s, 20)),
    ).toEqual(["warn", "ok", "idle"]);
  });

  test("the GPU card and the overall tone", () => {
    const memory = {
      mib: 66,
      peakMiB: 132,
      gpuWrittenMiB: 2,
      top: [
        { label: "earth tiles", kind: "texture" as const, n: 3, mib: 64 },
        { label: "trace uniforms", kind: "buffer" as const, n: 1, mib: 2 },
      ],
    };
    const g = card(sources({ memory, passes: [{ label: "trace", ms: 9 }] }), "gpu");
    expect(g.big).toBe("66");
    expect(g.unit).toEqual({ fr: "Mio", en: "MiB" });
    expect(g.meter).toBe(0.5);
    expect(g.rows.map((r) => r.k.en)).toEqual(["trace", "earth tiles ×3", "trace uniforms"]);
    expect(g.sub.en).toContain("peak 132 MiB");
    // (no census: said, not a zero)
    const none = card(sources({ passes: [] }), "gpu");
    expect([none.big, none.tone, none.unit.en]).toEqual(["—", "idle", "memory unknown"]);
    expect(overallTone(debugCards(sources()))).toBe("ok");
    expect(overallTone(debugCards(sources({ wait: { ...NO_WAIT, waiting: true, kind: "veil", what: ["scene"], since: 9_000 } })))).toBe(
      "warn",
    );
  });
});

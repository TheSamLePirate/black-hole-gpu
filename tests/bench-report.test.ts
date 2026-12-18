import { describe, expect, test } from "bun:test";
import {
  costSheetOf,
  DEPTH_ENVS,
  type EnvResult,
  estimateSeconds,
  histogram,
  HIST_EDGES_MS,
  kerrScore,
  knobRow,
  labMachineOf,
  loadsOf,
  playOf,
  readReport,
  reportFileName,
  SCHEMA,
  scoreOf,
  verdictOf,
} from "../src/bench/report";
import type { TraceSpan } from "../src/load/trace";

// The Kerr Bench's report (kerr-bench/3): the figures of a play, the floor's verdict (profile-floor's rule), the Kerr Score against the
// lab's reference (its run = 1000), the loads read from the trace, a knob's A B B A, and a report read back through its schema (what
// it does not name dropped — no personal data passes —, an older one recognised and never compared).

const steady = (ms: number, n = 200) => Array.from({ length: n }, () => ms);

const env = (id: string, p95: number, fps = 1000 / p95): EnvResult => ({
  id,
  env: "E-ESP",
  seen: "E-ESP",
  label: id,
  status: "ok",
  missing: [],
  place: null,
  waits: { kernelsMs: 0, dataMs: 0, againMs: 0 },
  loads: loadsOf([]),
  play: { ...playOf(steady(1000 / fps), [5], 10), p95 },
  profile: null,
  verdict: "held",
  costs: null,
  vramMiB: null,
});

describe("the figures", () => {
  test("a play: the median's rate, the centiles, the frames over 33 ms, the histogram", () => {
    const iv = [...steady(16.7, 95), 40, 40, 40, 40, 40];
    const p = playOf(iv, [8, 9, 10], 10, { block: 2, budgetMs: 16.66, canvas: [1600, 1000] });
    expect(p.images).toBe(100);
    expect(p.fps).toBeCloseTo(59.9, 1);
    expect(p.p95).toBe(40);
    expect(p.over33).toBe(5);
    expect(p.gpuP50).toBe(9);
    expect(p.budgetMs).toBe(16.7);
    expect(p.histogram.reduce((a, x) => a + x, 0)).toBe(100);
    expect(histogram([5]).length).toBe(HIST_EDGES_MS.length);
  });

  test("the floor's verdict: held, near, under, unknown (profile-floor's rule)", () => {
    expect(verdictOf(playOf(steady(30), [], 10), 30)).toBe("held");
    // (the median at the floor but the 95th centile over 1.5 × its interval: not held)
    expect(verdictOf(playOf([...steady(30, 90), ...steady(60, 10)], [], 10), 30)).toBe("near");
    expect(verdictOf(playOf(steady(37), [], 10), 30)).toBe("near");
    expect(verdictOf(playOf(steady(60), [], 10), 30)).toBe("under");
    expect(verdictOf(playOf(steady(30, 5), [], 10), 30)).toBe("unknown");
    expect(verdictOf(null, 30)).toBe("unknown");
  });

  test("the Kerr Score: 1000 on the reference's own figures, twice as steady 2000, none to compare null", () => {
    const ref = { a: 25, b: 20 };
    expect(kerrScore([env("a", 40), env("b", 50)], ref)).toBe(1000);
    expect(kerrScore([env("a", 20), env("b", 25)], ref)).toBe(2000);
    // (an environment the reference did not measure is left out)
    expect(kerrScore([env("a", 40), env("z", 5)], ref)).toBe(1000);
    expect(kerrScore([env("z", 5)], ref)).toBeNull();
    expect(kerrScore([env("a", 40)], {})).toBeNull();
    // (counted up to 60 images/s, the reference's as a player's: a 120 Hz screen's 8 ms is a 60 Hz screen's 16.7 — the display, not
    // the machine; under 60 nothing changes)
    expect(kerrScore([env("a", 8)], { a: 60 })).toBe(1000);
    expect(kerrScore([env("a", 1000 / 60)], { a: 125 })).toBe(1000);
    expect(kerrScore([env("a", 8)], { a: 30 })).toBe(2000);
    const s = scoreOf([env("a", 40), env("b", 50)], "quick", ref);
    expect(s).toMatchObject({ kerrScore: 1000, partial: true, held: 2, measured: 2 });
    expect(
      scoreOf(
        DEPTH_ENVS.standard.map((id) => env(id, 20)),
        "standard",
        {},
      ).partial,
    ).toBe(false);
  });

  test("the loads behind a wait, by the trace's lanes", () => {
    const span = (lane: TraceSpan["lane"], start: number, end: number, ok = true): TraceSpan => ({
      id: start,
      lane,
      label: lane,
      start,
      end,
      ok,
      detail: {},
    });
    const l = loadsOf(
      [
        span("kernels", 0, 3000),
        span("kernels", 100, 600, false),
        span("pipelines", 0, 40),
        span("tiles", 0, 10),
        span("tiles", 0, 10, false),
      ],
      ["sky", "sky", "tiles"],
    );
    expect(l.kernels).toEqual({ n: 2, ms: 3500, longestMs: 3000, failed: 1 });
    expect(l.pipelines.n).toBe(1);
    expect(l.tiles).toEqual({ n: 2, failed: 1 });
    expect(l.stages).toEqual(["sky", "tiles"]);
  });

  test("a knob's A B B A: the saving the medians' gap, the noise the A/A gap", () => {
    const k = knobRow("pixelRatio", 0.75, 1, { p50: 10, p95: 12 }, { p50: 14, p95: 16 }, { p50: 14.4, p95: 17 }, { p50: 10.2, p95: 12 });
    expect(k.saving).toBe(4.1);
    expect(k.noise).toBe(0.2);
    expect(k.a).toEqual([10, 10.2]);
  });

  test("the estimate grows with the depth; the file's name carries no more than the label typed or the class", () => {
    expect(estimateSeconds("quick")).toBeLessThan(estimateSeconds("standard"));
    expect(estimateSeconds("standard")).toBeLessThan(estimateSeconds("complete"));
    expect(reportFileName({ date: "2026-12-17T21:00:00Z", machineLabel: "PC de Max / RTX", class: null, depth: "quick" })).toBe(
      "kerr-bench-pc-de-max-rtx-quick-2026-12-17.json",
    );
  });
});

describe("a report read back", () => {
  const report = () => ({
    schema: SCHEMA,
    runId: "abc",
    depth: "standard",
    date: "2026-12-17T21:00:00Z",
    build: "51d695f",
    url: "https://example.org/",
    machineLabel: "",
    durationS: 300,
    cancelled: false,
    browser: { platform: "macOS", engine: "Chrome 143" },
    gpu: { vendor: "apple", architecture: "metal-3", description: "", fallback: false },
    features: ["timestamp-query"],
    limits: { maxBufferSize: 1e9 },
    fingerprint: null,
    tier: { level: 3, label: "high" },
    class: { id: "m1max", label: "M1 Max", floorFps: 30, aimFps: 60, recognised: true, estimated: false },
    screen: { css: [1512, 982], dpr: 2, gamut: "p3", hdr: true },
    viewport: [1512, 860, 2],
    boot: { firstImageMs: 2100, stages: [{ id: "sky", ms: 300 }] },
    envs: [env("gargantua", 20)],
    journey: null,
    witness: null,
    proposed: null,
    score: { kerrScore: 1000, partial: true, held: 1, near: 0, under: 0, measured: 1 },
    memory: { peakMiB: 1200 },
    errors: { gpu: 0, caught: {}, deviceLost: null },
  });

  test("a lab machine's entry from its run (scripts/bench.ts --lab): the played environments only; cancelled or empty refused", () => {
    const r = readReport(JSON.parse(JSON.stringify(report())));
    if (r.kind !== "v3") throw new Error("v3 expected");
    const broken = { ...env("high", 30), status: "error" as const, play: null };
    const m = labMachineOf({ ...r.report, envs: [...r.report.envs, broken] }, "m1max");
    expect(m).toMatchObject({ classId: "m1max", label: "M1 Max", depth: "standard", build: "51d695f", journey: null });
    expect(Object.keys(m.envs)).toEqual(["gargantua"]);
    expect(m.envs.gargantua).toMatchObject({ p95: 20, verdict: "held" });
    // (its steady images make the reference: the same run scores 1000 against itself)
    expect(kerrScore(r.report.envs, { gargantua: 1000 / m.envs.gargantua!.p95 })).toBe(1000);
    expect(() => labMachineOf({ ...r.report, cancelled: true }, "m1max")).toThrow(/cancelled/);
    expect(() => labMachineOf({ ...r.report, envs: [broken] }, "m1max")).toThrow(/no environment/);
  });

  test("a report of this schema: whole, nothing dropped", () => {
    const r = readReport(JSON.parse(JSON.stringify(report())));
    expect(r.kind).toBe("v3");
    if (r.kind !== "v3") return;
    expect(r.dropped).toEqual([]);
    expect(r.report.envs[0]!.play!.p95).toBe(20);
    expect(r.report.class!.id).toBe("m1max");
  });

  test("what the schema does not name never passes (a host name, a user, a place injected)", () => {
    const raw = report() as Record<string, unknown>;
    raw.hostname = "sams-macbook";
    (raw.browser as Record<string, unknown>).userAgent = "Mozilla/5.0 (Macintosh) user=olivier";
    (raw.envs as Record<string, unknown>[])[0]!.address = "1 rue X";
    (raw.limits as Record<string, unknown>)["user name"] = "sam";
    const r = readReport(raw);
    if (r.kind !== "v3") throw new Error("v3 expected");
    expect(r.dropped.sort()).toEqual(["browser.userAgent", "envs.0.address", "hostname", "limits.user name"].sort());
    const text = JSON.stringify(r.report);
    expect(text).not.toContain("sams-macbook");
    expect(text).not.toContain("olivier");
    expect(text).not.toContain("rue X");
  });

  test("an older report (the tracer's, kerr-bench/2) recognised, its score said — never compared; another file refused", () => {
    const r = readReport({
      schema: "kerr-bench/2",
      app: { date: "2026-10-09" },
      system: { gpu: { vendor: "nvidia" } },
      score: { kerrScore: 2632 },
    });
    expect(r).toMatchObject({ kind: "legacy", schema: "kerr-bench/2", kerrScore: 2632, gpu: "nvidia" });
    expect(() => readReport({ format: "kerr-machine-sheet" })).toThrow(/not a Kerr Bench report/);
    expect(() => readReport({ ...report(), depth: "full" })).toThrow(/depth/);
  });
});

describe("a complete run's costs as the cost bench's sheet (the machine kit, scripts/profiles.ts)", () => {
  test("the environments with costs, named by the class — never a host's name; none: null", () => {
    const e = env("high", 30);
    e.env = "E-HAUT";
    e.costs = {
      pinnedBlock: 2,
      base: { p50: 30, p95: 36 },
      rows: [knobRow("pixelRatio", 0.75, 1, { p50: 20, p95: 22 }, { p50: 30, p95: 33 }, { p50: 30, p95: 33 }, { p50: 20, p95: 22 })],
    };
    const r = {
      envs: [e, env("orbit", 20)],
      class: { id: "volunteer-acme-8c", recognised: false },
      build: "abc",
      date: "2026-12-17T21:00:00Z",
      runId: "0123456789",
      fingerprint: null,
      witness: { full: 30, half: 15, seen: true, aaMaxMs: 0.1 },
    } as unknown as Parameters<typeof costSheetOf>[0];
    const s = costSheetOf(r, "pc-de-max")!;
    expect(s.machine).toBe("pc-de-max");
    expect(s.envs.map((x) => x.id)).toEqual(["high"]);
    expect(s.envs[0]!.costs[0]!.saving).toBe(10);
    expect(s.witness).toEqual({ full: 30, half: 15 });
    expect(costSheetOf({ ...r, envs: [env("orbit", 20)] } as typeof r)).toBeNull();
  });
});

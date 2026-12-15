import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { App, E2E, stopServer } from "../lib/app";
import { ENVS, type Env, placeEnv } from "../lib/environments";

// probe-perf — the pipeline's matrix (PLAN-REGLAGES-MACHINES A2): each pass of the frame, in each environment of the first set (Q23),
// on the machine it runs on — its GPU time, the frame's, the memory alive by creator, the pipelines and kernels made, the compiles
// the environment asked for and their time. The figures are read, not judged (a measure — QA-08); the script
// `bun scripts/pipeline-matrix.ts --write` joins them to the passes' sites read in the code (pipeline-inventory) and writes the matrix
// into GRAPHICS-PIPELINE.md (annexe C).
//
// Each environment: set, its data and kernels awaited (capped: what is missing is said, the measure goes on and says it), then
//  - the whole frame: FRAMES frames touched with the profiler off — the GPU's completed frames' durations (__bh.gpu.frames()),
//    the intervals between new images;
//  - the passes: FRAMES frames profiled (prof.every = 1) — each pass's median; on Apple the render passes' stamps overlap (BH-API
//    `prof`): the compute passes' times are theirs, a render pass's is an interval;
//  - the memory: __bh.bench.vramCensus() (the address carries #vram), its total and its 12 largest creators;
//  - the compiles: compileReport() since the environment was set (count, cold, seconds) and the pipelines made (pipelineCensus).
//
// Witnesses (rule 3), WITNESS=1: negative — the first environment measured twice (A/A), its frame's p50 within 15 %; positive — the
// orbit's realtime blocks forced from 1 to 2 pixels (a quarter of the rays): the matrix must see the pass named "trace" fall by 30 %
// at least.
//
// Env: ENVS=a,b (the ids below; default all), FRAMES (60), MATRIX_MACHINE (the label, default the host name), MATRIX_OUT
// (default docs/progress/pipeline-matrix), DATA_MAX_S (60: the data's wait cap per environment).
// Duration: ~1 min per environment on this Mac (the data from the lab's cache).

// (the environments and their setting — tests/e2e/lib/environments.ts, shared with D2's cost bench)

/** this machine's thermal line (scripts/thermal.ts: pressure, GPU clock, temperatures), "" when it cannot say */
const thermal = () =>
  Bun.spawnSync(["bun", "scripts/thermal.ts"], { stderr: "pipe" })
    .stdout.toString()
    .split("\n")[0]!
    .replace(/^this Mac\s+/, "")
    .trim();
let thermalStart = "";
const FRAMES = Number(process.env.FRAMES ?? 60);
const DATA_MAX_S = Number(process.env.DATA_MAX_S ?? 60);
const MACHINE = process.env.MATRIX_MACHINE ?? hostname().replace(/\.local$/, "");
const OUT = process.env.MATRIX_OUT ?? "docs/progress/pipeline-matrix";
const WITNESS = process.env.WITNESS === "1";
const picked = process.env.ENVS ? process.env.ENVS.split(",") : null;
const list = picked ? ENVS.filter((e) => picked.includes(e.id)) : ENVS;

export interface MatrixEnv {
  id: string;
  code: string;
  label: string;
  /** what the wait left missing (empty: all in) */
  missing: string[];
  /** a flight's attitude when measured (a level flight, its view on the ground ahead: a pitch within ±10°) */
  attitude?: { pitchDeg: number; bankDeg: number; altSea: number; lat: number; lon: number } | null;
  frame: { gpuP50: number; gpuP95: number; ivP50: number; ivP95: number; n: number };
  passes: { label: string; ms: number; n: number }[];
  vram: { totalMiB: number; top: { label: string; count: number; mib: number }[] } | null;
  compiles: { count: number; cold: number; seconds: number; list: { label: string; seconds: number; cached: boolean }[] };
  pipelines: { pipelines: number; shaders: number; shaderKiB: number; ms: number } | null;
  scale: number;
  canvas: [number, number];
}

const MEASURE = `(async (frames) => {
  const r = __bh.renderer, frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; };
  for (let i = 0; i < 20; i++) { __bh.touch(); await frame(); }
  // the whole frame, the profiler off
  r.prof.enabled = false;
  const f0 = __bh.gpu.frames().completedFrames;
  const iv = []; let tl = performance.now(), done = r.completedFrames;
  for (let i = 0; i < frames; i++) {
    __bh.touch(); await frame();
    const now = performance.now();
    if (r.completedFrames !== done) { iv.push((now - tl) / (r.completedFrames - done)); done = r.completedFrames; tl = now; }
  }
  const g = __bh.gpu.frames().durationsMs.slice(-Math.min(frames, __bh.gpu.frames().completedFrames - f0));
  // the passes, profiled
  r.prof.enabled = true; r.prof.every = 1; r.prof.reset();
  const all = {}; let seen = r.prof.frames; const t0 = performance.now(); let n = 0;
  while (n < frames && performance.now() - t0 < 30000) {
    __bh.touch(); await frame();
    if (r.prof.frames === seen) continue;
    seen = r.prof.frames; n++;
    for (const p of r.prof.table(1)) (all[p.label] ??= []).push(p.last);
  }
  r.prof.enabled = false; r.prof.every = 8;
  const passes = Object.entries(all).map(([label, v]) => ({ label, ms: +med(v).toFixed(3), n: v.length })).sort((a, b) => b.ms - a.ms);
  const census = __bh.bench.vramCensus ? __bh.bench.vramCensus(400) : null;
  const vram = census ? {
    totalMiB: +census.reduce((a, e) => a + e.mib, 0).toFixed(1),
    top: census.slice(0, 12).map((e) => ({ label: e.label, count: e.n, mib: +e.mib.toFixed(1) })),
  } : null;
  return {
    frame: { gpuP50: +q(g, 0.5).toFixed(2), gpuP95: +q(g, 0.95).toFixed(2), ivP50: +q(iv.slice(2), 0.5).toFixed(2), ivP95: +q(iv.slice(2), 0.95).toFixed(2), n: g.length },
    passes, vram,
    scale: devicePixelRatio,
    canvas: [document.querySelector('canvas')?.width ?? 0, document.querySelector('canvas')?.height ?? 0],
  };
})`;

describe.skipIf(!E2E)("the pipeline's matrix: each pass, each environment, this machine", () => {
  let app: App;
  const rows: MatrixEnv[] = [];
  beforeAll(async () => {
    mkdirSync(`${OUT}/${MACHINE}`, { recursive: true });
    thermalStart = thermal();
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=game:artemis&vram`, tiles: true });
    await app.waitFor("__bh.camera && __bh.renderer.firstFrameDoneAt > 0", 120_000);
  }, 300_000);
  afterAll(() => {
    if (rows.length) {
      const day = new Date().toISOString().slice(0, 10);
      const commit = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim();
      const file = `${OUT}/${MACHINE}/matrix-${day}.json`;
      // (the machine's thermal state at the start and the end — scripts/thermal.ts: a measure under pressure is a map, not a verdict)
      const thermalEnd = thermal();
      writeFileSync(
        file,
        JSON.stringify(
          { machine: MACHINE, commit, at: new Date().toISOString(), frames: FRAMES, thermal: [thermalStart, thermalEnd], envs: rows },
          null,
          1,
        ),
      );
      console.log(`  written: ${file}`);
    }
    app?.close();
    stopServer();
  });

  const measureEnv = async (e: Env): Promise<MatrixEnv> => {
    const { missing, since, attitude } = await placeEnv(app, e, DATA_MAX_S);
    const m = await app.js<Omit<MatrixEnv, "id" | "code" | "label" | "missing" | "compiles" | "pipelines" | "attitude">>(
      `${MEASURE}(${FRAMES})`,
    );
    const compiles = await app.js<MatrixEnv["compiles"]>(`(() => {
      const r = __bh.renderer.compileReport(); const mine = r.compiles.filter((c) => c.startedAt >= ${since});
      return { count: mine.length, cold: mine.filter((c) => !c.cached).length, seconds: +mine.reduce((a, c) => a + c.seconds, 0).toFixed(1), list: mine.map((c) => ({ label: c.pipeline + " · " + c.key, seconds: +c.seconds.toFixed(2), cached: c.cached })) };
    })()`);
    const pipelines = await app.js<MatrixEnv["pipelines"]>(`(() => {
      const c = __bh.renderer.pipelineCensus(${since});
      return c ? { pipelines: c.pipelines, shaders: c.shaders, shaderKiB: +c.shaderKiB.toFixed(0), ms: Math.round(c.ms) } : null;
    })()`);
    return { id: e.id, code: e.code, label: e.label, missing, attitude, ...m, compiles, pipelines };
  };

  for (const e of list)
    test(`${e.id}: ${e.label}`, async () => {
      const row = await measureEnv(e);
      rows.push(row);
      const top = row.passes
        .slice(0, 6)
        .map((p) => `${p.label} ${p.ms}`)
        .join(" · ");
      console.log(
        `  ${e.id}: GPU p50 ${row.frame.gpuP50} / p95 ${row.frame.gpuP95} ms, images p50 ${row.frame.ivP50} ms; VRAM ${row.vram?.totalMiB ?? "?"} MiB; compiles ${row.compiles.count} (${row.compiles.cold} cold, ${row.compiles.seconds} s)${row.attitude ? `; pitch ${row.attitude.pitchDeg}°, bank ${row.attitude.bankDeg}°, ${row.attitude.altSea} m over the sea` : ""}${row.missing.length ? ` — MISSING: ${row.missing.join("; ")}` : ""}`,
      );
      console.log(`    passes: ${top}`);
      await app.shot(`${OUT}/${MACHINE}/${e.id}.png`);
      expect(row.passes.length).toBeGreaterThan(0);
    }, 420_000);

  test.skipIf(!WITNESS)(
    "witnesses: A/A back to back on the first environment; the orbit's trace pass cut by blocks of 2 pixels",
    async () => {
      // (back to back: the first environment's own row came right after the boot, its data and the other kernels still coming —
      // kerr-mini, 15 Dec 2026: orbit 22.3 then 17.2 ms at the run's end; the A/A compares two measures in a row)
      const first = list[0]!;
      const once = await measureEnv(first);
      const again = await measureEnv(first);
      const a = once.frame.gpuP50,
        b = again.frame.gpuP50;
      console.log(`  A/A ${first.id}: ${a} → ${b} ms (images ${once.frame.ivP50} → ${again.frame.ivP50} ms)`);
      expect(Math.abs(b - a) / Math.max(a, 1e-3)).toBeLessThan(0.15);
      const orbit = ENVS.find((x) => x.id === "orbit")!;
      await app.js(`(__bh.settings.realtimeSubsampling = 1, true)`);
      const base = await measureEnv(orbit);
      await app.js(`(__bh.settings.realtimeSubsampling = 2, __bh.touch(), true)`);
      await Bun.sleep(1000);
      const light = await app.js<{ passes: { label: string; ms: number }[] }>(`${MEASURE}(${FRAMES})`);
      await app.js(`(__bh.settings.realtimeSubsampling = "auto", __bh.touch(), true)`);
      const tr = (ps: { label: string; ms: number }[]) => ps.find((p) => p.label === "trace")?.ms ?? 0;
      console.log(`  positive: trace ${tr(base.passes)} → ${tr(light.passes)} ms with blocks of 2 pixels (a quarter of the rays)`);
      expect(tr(base.passes)).toBeGreaterThan(0);
      expect(tr(light.passes)).toBeLessThan(tr(base.passes) * 0.7);
    },
    900_000,
  );
});

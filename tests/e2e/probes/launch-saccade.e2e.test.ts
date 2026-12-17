import { afterAll, expect, test } from "bun:test";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { App, E2E, stopServer } from "../lib/app";
import { type CdpProfile, longRuns } from "../lib/cpu-profile";

// probe-perf — PLAN-REGLAGES-MACHINES « Fin de B » (Sam's go, 17 Dec 2026): what makes the cold launch's saccade? load-walk's `pace`
// (16 Dec, kerr-mini, the Metal cache emptied): the launch's frames 48 times over 250 ms apart, the longest 1.37 s, while its kernels
// compile; warm, none. Here the same launch (a fresh profile, the cache emptied — LS_COLD=1, only where nothing else of Chrome runs),
// every frame's time recorded from the page's start, and every module and pipeline the page makes: createShaderModule (its source's
// size, its synchronous time), create*Pipeline(Async) (its label, its start, its end — the promise settled). Each gap over 250 ms set
// against what was under way: the modules made just before it, the pipelines whose compile spanned it, those that came in within it.
// Observed, not asserted (0 JS error asserted). Output: remote-results/launch-saccade/<class>.json. Duration: ~2 min cold on kerr-mini.
//   MACHINE=kerr-mini LS_COLD=1 E2E=1 bun test tests/e2e/probes/launch-saccade.e2e.test.ts --timeout 600000
const OUT = process.env.LS_OUT ?? "remote-results/launch-saccade";
const MACHINE = process.env.MACHINE ?? "unknown";
const PROFILE = `${tmpdir()}/kerr-launch-saccade-profile`;
afterAll(stopServer);

/** the page's frames and GPU objects, from before its first script (an init script) */
const RECORD = `(() => {
  const L = (window.__ls = { frames: [], modules: [], pipes: [] });
  L.gpu = []; L.spp = []; L.scale = []; L.heavy = []; L.profiled = []; L.pf = -1; L.long = [];
  // (the main thread's long tasks — over 50 ms —: a gap with one is the page's own work, not the GPU's)
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) L.long.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch {} let s0 = 0;
  const f = (t) => { const r = window.__bh?.renderer; L.frames.push(t); L.gpu.push(r?.lastGpuMs ?? -1);
    // (the refinement under way: its sample index — growing while a still view converges at full scale — and the realtime block)
    // (and the phase — realtime, converging, converged — with the converging band's rows: a still view refines by bands)
    L.spp.push(r ? [r.sampleIndex ?? -1, r.lastBlock ?? -1, r.lastPhase ?? "", r.bandRows ?? -1] : [-1, -1, "", -1]);
    // (a heavy GPU frame — over 150 ms summed over its passes, the profiler's — its passes named, the dearest first)
    const pf = r?.prof; if (pf && pf.frames !== L.pf) { L.pf = pf.frames; L.profiled.push([t, pf.frameMs]); if (pf.frameMs > 150) L.heavy.push({ t, ms: +pf.frameMs.toFixed(1),
      phase: r.lastPhase ?? "", band: r.bandRows ?? -1, passes: pf.table(2).slice(0, 6).map((p) => p.label + " " + p.last.toFixed(1)) }); }
    if (t - s0 > 250 && window.__bh?.game?.perf) { s0 = t; try { const g = window.__bh.game.perf({ gpu: false }); L.scale.push([t, g?.renderScale ?? -1, g?.image ?? ""]); } catch {} }
    requestAnimationFrame(f); }; requestAnimationFrame(f);
  const D = GPUDevice.prototype;
  const csm = D.createShaderModule;
  D.createShaderModule = function (d) { const t0 = performance.now(); const m = csm.call(this, d);
    L.modules.push({ at: t0, ms: performance.now() - t0, kb: Math.round((d.code?.length ?? 0) / 1024), label: d.label ?? "" }); return m; };
  for (const name of ["createComputePipelineAsync", "createRenderPipelineAsync"]) {
    const orig = D[name];
    D[name] = function (d) { const e = { kind: name.includes("Compute") ? "compute" : "render", label: d.label ?? "", at: performance.now(), end: null };
      L.pipes.push(e); const p = orig.call(this, d); p.then(() => (e.end = performance.now()), () => (e.end = -performance.now())); return p; };
  }
  for (const name of ["createComputePipeline", "createRenderPipeline"]) {
    const orig = D[name];
    D[name] = function (d) { const t0 = performance.now(); const p = orig.call(this, d);
      L.pipes.push({ kind: name.includes("Compute") ? "compute-sync" : "render-sync", label: d.label ?? "", at: t0, end: performance.now() }); return p; };
  }
})();`;

/** a distribution: count, median, 95th, max, the share over 100 ms */
function dist(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => +(s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(1);
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: q(1), over100: s.filter((x) => x > 100).length };
}

function emptyMetalCache() {
  const base = Bun.spawnSync(["getconf", "DARWIN_USER_CACHE_DIR"]).stdout.toString().trim();
  for (const app of ["com.google.Chrome.helper", "com.google.Chrome"])
    for (const sub of ["com.apple.metal", "com.apple.metalfe"]) {
      const dir = join(base, app, sub);
      try {
        for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
      } catch {
        /* (none yet) */
      }
    }
}

const KERNELS_IN =
  "(() => { const r = __bh.renderer, c = r.frameCompleteness(); return c.complete && c.standIns.length === 0 && !r.skyWaiting && r.sceneFresh; })()";
const IN_GAME = `!document.querySelector("[data-testid=entry]") && __bh.camera.piloting && ${KERNELS_IN} && __bh.loads.report().now === "I"`;

interface Rec {
  frames: number[];
  /** each frame's lastGpuMs (the renderer's last GPU frame time, -1 before it) */
  gpu: number[];
  /** each frame's [sample index, realtime block, phase, converging band's rows] */
  spp: [number, number, string, number][];
  /** [t, render scale, image size] every 250 ms */
  scale: [number, number, string][];
  /** the heavy GPU frames (> 150 ms over their passes) and their dearest passes */
  heavy: { t: number; ms: number; phase: string; band: number; passes: string[] }[];
  /** every profiled frame: [t, its passes' GPU time summed] */
  profiled: [number, number][];
  /** the main thread's long tasks: [start, duration] */
  long: [number, number][];
  modules: { at: number; ms: number; kb: number; label: string }[];
  pipes: { kind: string; label: string; at: number; end: number | null }[];
}

test.skipIf(!E2E)(
  "the cold launch's saccade: each frame gap set against the modules and pipelines under way",
  async () => {
    mkdirSync(OUT, { recursive: true });
    rmSync(PROFILE, { recursive: true, force: true });
    if (process.env.LS_COLD === "1") emptyMetalCache();
    const app = await App.boot({ width: 1440, height: 900, profile: PROFILE, initScript: RECORD });
    try {
      // (the launch as load-walk's: by ship, the Ranger, Gargantua's side)
      await app.waitFor(`!!document.querySelector("[data-testid=title-mode-ship]")`, 60_000);
      // (LS_REAL=1: the title as a player's page has it — a test's page, ?e2e=, skips it —: 8 s after the title, the Earth flight's
      // kernels and the calibration asked ahead (main.ts titleHold); LS_TITLE_S: the seconds the player stays on the title before choosing)
      if (process.env.LS_REAL === "1") {
        for (let i = 0; i < 8; i++) await Bun.sleep(1000);
        await app.js("(__bh.renderer.prewarmEarthFlight(__bh.settings), __bh.loads.calibrate(), true)");
      }
      for (let i = 0; i < Number(process.env.LS_TITLE_S ?? 0); i++) await Bun.sleep(1000);
      // (LS_PROFILE=1: the main thread's CPU profile over the launch — the long tasks' functions named)
      if (process.env.LS_PROFILE === "1") {
        await app.cdp.send("Profiler.enable");
        await app.cdp.send("Profiler.setSamplingInterval", { interval: 500 });
        await app.cdp.send("Profiler.start");
      }
      const tLaunch = await app.js<number>("performance.now()");
      await app.click("[data-testid=title-mode-ship]");
      await app.waitFor(`!!document.querySelector(".tt-root [data-mode=ship]")`, 10_000);
      await Bun.sleep(500);
      await app.click("[data-testid=title-vessel-ranger]");
      await app.waitFor(`document.querySelector(".tt-root [data-mode=ship]")?.dataset.vessel === "ranger"`, 5000);
      await app.js(`(document.querySelector("[data-testid=title-ship-dest-gargantua]").scrollIntoView({ block: "center" }), true)`);
      await Bun.sleep(500);
      const tChoose = await app.js<number>("performance.now()");
      await app.click("[data-testid=title-ship-dest-gargantua]");
      await app.waitFor(`__bh.settings.vessel === "ranger" && ${IN_GAME}`, 300_000);
      const tEnd = await app.js<number>("performance.now()");
      // (the launch's own key: its realtime kernel's compile — its start and end against the destination chosen [s]: ended before 0,
      // compiled ahead; started after, the launch waited for it)
      const keyAtLaunch = await app.js<{ key: number; startS: number | null; endS: number | null }>(
        `(() => { const r = __bh.renderer, k = r.kernelKey, c = r.compileReport().compiles.find((x) => x.key === k && x.pipeline === "main");
          return { key: k, startS: c ? +((c.startedAt - ${tChoose}) / 1000).toFixed(1) : null,
            endS: c ? +((c.startedAt + 1000 * c.seconds - ${tChoose}) / 1000).toFixed(1) : null }; })()`,
      );
      if (process.env.LS_PROFILE === "1") {
        const { profile } = await app.cdp.send<{ profile: CdpProfile }>("Profiler.stop", {}, 60);
        const lr = longRuns(profile, 150, 40);
        console.log(`    CPU: ${lr.runs} runs ≥ 150 ms, ${lr.totalMs} ms in all, longest ${lr.longest.join(", ")} ms`);
        for (const f of lr.fns) console.log(`      ${f.inclMs} ms incl, ${f.selfMs} self — ${f.f}`);
      }
      const r = await app.js<Rec>("window.__ls");
      const gaps = r.frames
        .slice(1)
        .flatMap((t, i) => (t - r.frames[i]! > 250 ? [{ from: r.frames[i]!, to: t, ms: t - r.frames[i]! }] : []));
      const placed = gaps.map((g) => ({
        at: +g.from.toFixed(0),
        ms: +g.ms.toFixed(0),
        inLaunch: g.from >= tLaunch && g.to <= tEnd,
        // (the GPU's own frame time read at the gap's end, and the render scale then: a heavy frame, not a compile, makes a gap too)
        gpuMs: +(r.gpu[r.frames.indexOf(g.to)] ?? -1).toFixed(1),
        scale: r.scale.filter((x) => x[0] <= g.to).at(-1)?.[1] ?? null,
        image: r.scale.filter((x) => x[0] <= g.to).at(-1)?.[2] ?? null,
        spp: r.spp[r.frames.indexOf(g.to)] ?? null,
        // (the main thread's long tasks within the gap: their total, the longest)
        longMs: +r.long
          .filter(([a, d]) => a < g.to && a + d > g.from)
          .reduce((s, [, d]) => s + d, 0)
          .toFixed(0),
        // (the three frames before the gap: their GPU time, phase and band — a band sized on a cheap region overshooting a dear one)
        before: [3, 2, 1].map((k) => {
          const i = r.frames.indexOf(g.from) - k + 1;
          return i >= 0 ? { gpu: +(r.gpu[i] ?? -1).toFixed(1), spp: r.spp[i] } : null;
        }),
        // (modules made in the 300 ms before the gap or during it — a module's translation is the GPU process's)
        modules: r.modules.filter((m) => m.at >= g.from - 300 && m.at <= g.to).map((m) => `${m.label || "?"} ${m.kb} KB`),
        // (pipelines whose compile spans the gap's start, and those that came in during it)
        compiling: r.pipes.filter((p) => p.at <= g.from && (p.end === null || Math.abs(p.end) >= g.from)).map((p) => p.label || p.kind),
        landed: r.pipes.filter((p) => p.end !== null && Math.abs(p.end) > g.from && Math.abs(p.end) <= g.to).map((p) => p.label || p.kind),
      }));
      const inLaunch = placed.filter((p) => p.inLaunch);
      const summary = {
        machine: MACHINE,
        at: new Date().toISOString(),
        cold: process.env.LS_COLD === "1",
        launchS: +((tEnd - tLaunch) / 1000).toFixed(1),
        frames: r.frames.length,
        gaps: inLaunch.length,
        gapMs: inLaunch.map((p) => p.ms),
        // (the gaps' total, and the main thread's long tasks within the launch: what the page held, what it waited for)
        gapTotalMs: inLaunch.reduce((s, p) => s + p.ms, 0),
        real: process.env.LS_REAL === "1",
        titleS: Number(process.env.LS_TITLE_S ?? 0),
        keyAtLaunch,
        longTotalMs: +r.long
          .filter(([a]) => a >= tLaunch && a <= tEnd)
          .reduce((s, [, d]) => s + d, 0)
          .toFixed(0),
        withModule: inLaunch.filter((p) => p.modules.length).length,
        withLanded: inLaunch.filter((p) => p.landed.length).length,
        withNeither: inLaunch.filter((p) => !p.modules.length && !p.landed.length).length,
        modules: r.modules.length,
        moduleSyncMsMax: Math.max(0, ...r.modules.map((m) => m.ms)),
        pipes: r.pipes.length,
        placed,
        heavy: r.heavy.filter((h) => h.t >= tLaunch && h.t <= tEnd),
        // (the launch's frame intervals and profiled GPU frames, as distributions: a steady 6 images/s has no gap over 250 ms)
        intervals: dist(
          r.frames
            .slice(1)
            .map((t, i) => [t, t - r.frames[i]!] as [number, number])
            .filter(([t]) => t >= tLaunch && t <= tEnd)
            .map(([, d]) => d),
        ),
        profiledGpu: dist(r.profiled.filter(([t]) => t >= tLaunch && t <= tEnd).map(([, ms]) => ms)),
        pipeList: r.pipes.map((p) => ({ ...p, at: +p.at.toFixed(0), end: p.end === null ? null : +p.end.toFixed(0) })),
        moduleList: r.modules.map((m) => ({ ...m, at: +m.at.toFixed(0), ms: +m.ms.toFixed(1) })),
      };
      await Bun.write(`${OUT}/${MACHINE}.json`, JSON.stringify(summary, null, 1));
      console.log(
        `  ${MACHINE}${summary.cold ? " (cold)" : ""}: launch ${summary.launchS} s, ${summary.gaps} gaps > 250 ms (${summary.gapMs.join(", ")} ms); ${summary.withModule} with a module made, ${summary.withLanded} with a pipeline landing, ${summary.withNeither} with neither; ${summary.modules} modules (longest synchronous ${summary.moduleSyncMsMax.toFixed(0)} ms), ${summary.pipes} pipelines`,
      );
      console.log(`    the launch's key ${JSON.stringify(summary.keyAtLaunch)} (real title: ${summary.real}, ${summary.titleS} s on it)`);
      console.log(
        `    intervals ${JSON.stringify(summary.intervals)}; gaps ${summary.gapTotalMs} ms in all; long tasks ${summary.longTotalMs} ms; profiled GPU ${JSON.stringify(summary.profiledGpu)}`,
      );
      for (const h of summary.heavy.slice(0, 40))
        console.log(`    heavy ${h.ms} ms at ${h.t.toFixed(0)} (${h.phase}, band ${h.band}): ${h.passes.join("; ")}`);
      for (const p of inLaunch.slice(0, 30))
        console.log(
          `    gap ${p.ms} ms at ${p.at} (long tasks ${p.longMs} ms, GPU ${p.gpuMs} ms, scale ${p.scale}, ${p.image}, spp/block/phase/band ${p.spp?.join("/")}; before ${JSON.stringify(p.before)}): modules [${p.modules.join("; ")}] landed [${p.landed.join("; ")}] compiling ${p.compiling.length}`,
        );
      expect(app.cdp.errors.filter((e) => !/WebGPU device lost/i.test(e))).toEqual([]);
    } finally {
      await app.close();
    }
  },
  600_000,
);

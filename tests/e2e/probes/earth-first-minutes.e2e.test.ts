import { afterAll, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { App, E2E, stopServer } from "../lib/app";

// (a measure — no assertion on its figures: they are read, not judged — audit QA-08, tests/e2e-honesty.test.ts)
// The first minutes of an Earth flight as a player gets them where nothing is in the browser's shader cache (a Windows PC: Chrome
// keeps 6 MB of WebGPU pipelines, the Earth's need 30 — docs/GRAPHICS-PIPELINE.md §5.5): a fresh profile, the title, By plane ›
// Free flight (its default field), the title left open EFM_TITLE_S seconds (8: the player choosing), Fly; then for EFM_S seconds
// (330: past the Earth's last big kernel on louis-pc), every 2 s, what the player has: the entry's veil (its phase), the loads'
// register class of the frames since the last sample (B the inputs held, A the image frozen, V the waiting sky or a stand-in,
// I the full image — __bh.loads, docs/lore/CARTE-CHARGEMENTS.md §1), the works under way (compiles, stages, tiles), the waiting
// sky drawn, the scene's own kernel ready, the frames drawn; a screenshot at the lift and at EFM_SHOTS seconds. At the end the
// register's report and the compile report.
// EFM_LEVERS=off: the renderer's levers of 22 Dec 2026 off (rasterMapsHoldOn, compileParallelOn) — their A/B on the same code.
// EFM_PREWARM=1: the title's Earth flight compiled ahead as a player's title does it (main.ts: never on a test's page) — asked once
// the title is up, then EFM_TITLE_S seconds on it (22 Dec 2026: it showed the title compiling « any » body's key, not the flight's).
// Output: remote-results/earth-first-minutes/ (efm.json, efm-<s>s.png). Run it on the PC (remote.ts --host louis-pc).
// Done when: EFM_S seconds watched after Fly (the veil must lift within 120 s, else said and stopped), no GPU error.
// Duration: ~6.5 min (one cold launch).
const OUT = process.env.EFM_OUT ?? "remote-results/earth-first-minutes";
const TITLE_S = Number(process.env.EFM_TITLE_S ?? 8);
const WATCH_S = Number(process.env.EFM_S ?? 330);
const SHOTS = (process.env.EFM_SHOTS ?? "5,15,30,60,120,180,240,300").split(",").map(Number);
afterAll(stopServer);

type Sample = {
  s: number;
  phase: string;
  cls: Record<string, number>;
  works: string[];
  skyWaiting: boolean;
  sceneFresh: boolean;
  variantReady: boolean;
  frames: number;
  pending: number;
  awaitsMaps: boolean;
};

test.skipIf(!E2E)(
  "the first minutes of an Earth flight from the title, the shader cache empty",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const profile = mkdtempSync(join(tmpdir(), "kerr-efm-"));
    const app = await App.boot({ width: 1280, height: 800, tiles: true, profile });
    const samples: Sample[] = [];
    let out: Record<string, unknown> = {};
    try {
      await app.waitFor(`!!document.querySelector("[data-testid=title-mode-plane]") && !!window.__bh?.renderer`, 120_000);
      await Bun.sleep(500);

      if (process.env.EFM_PREWARM === "1") await app.js(`(__bh.renderer.prewarmEarthFlight(__bh.settings), true)`);
      const titleT0 = await app.js<number>(`performance.now()`);
      await app.click("[data-testid=title-mode-plane]");
      await app.waitFor(`!!document.querySelector(".tt-root [data-mode=plane]")`, 5000);
      await Bun.sleep(400);
      await app.click("[data-testid=title-tab-free]");
      await app.waitFor(`document.querySelector(".tt-root [data-mode=plane]")?.dataset.tab === "free"`, 3000);
      await Bun.sleep(TITLE_S * 1000);
      const atFly = await app.js<Record<string, unknown>>(`(() => { const r = __bh.renderer, c = r.compileReport();
        return { compiles: c.count, cold: c.cold, pending: c.pending, field: document.querySelector("[data-testid=title-flight-field] b")?.textContent ?? "",
          parallel: r.compileParallel?.() ?? null, threads: navigator.hardwareConcurrency ?? null,
          prewarm: ${process.env.EFM_PREWARM === "1"}, titleT0: ${titleT0} }; })()`);
      // (EFM_LEVERS=off: the renderer's two levers of 22 Dec 2026 off — the traced key held for the maps, the compiles side by side —:
      // the run before them, on the same code)
      if (process.env.EFM_LEVERS === "off")
        await app.js(`(() => { __bh.renderer.rasterMapsHoldOn = false; __bh.renderer.compileParallelOn = false; return 1; })()`);
      await app.js(`(() => { __bh.loads.reset(); window.__efmT0 = performance.now(); return 1; })()`);
      await app.click("[data-testid=title-flight-fly]");
      const t0 = Date.now();
      let seen = false;
      let liftS: number | null = null;
      let lastFrames = 0;
      const shots = new Set(SHOTS);
      for (;;) {
        const r = await app.js<Omit<Sample, "s">>(`(() => {
          const R = __bh.renderer, v = document.querySelector("[data-testid=entry]"), rep = __bh.loads.report();
          const since = window.__efmLast ?? 0; window.__efmLast = performance.now();
          const cls = { I: 0, V: 0, A: 0, B: 0 };
          for (const e of rep.episodes) if (e.end >= since) cls[e.cls] = (cls[e.cls] ?? 0) + 1;
          return { phase: v ? v.dataset.phase ?? "?" : "gone", cls, works: __bh.loads.running().map((w) => w.id), awaitsMaps: !!R.rasterAwaitsMaps,
            skyWaiting: !!R.skyWaiting, sceneFresh: !!R.sceneFresh, variantReady: !!R.variantReady,
            frames: __bh.gpu.frames().completedFrames, pending: R.earthTiles.pending };
        })()`);
        const s = Math.round((Date.now() - t0) / 100) / 10;
        samples.push({ s, ...r });
        console.log(
          `  ${s.toFixed(0).padStart(4)} s  veil ${r.phase.padEnd(8)} ${r.variantReady ? "kernel" : "------"} ${r.awaitsMaps ? "maps" : "    "} ${r.skyWaiting ? "waiting-sky" : "           "} ${r.sceneFresh ? "fresh " : "frozen"} +${r.frames - lastFrames} frames  tiles ${r.pending}  ${r.works.join(", ")}`,
        );
        lastFrames = r.frames;
        if (r.phase !== "gone") seen = true;
        if (liftS === null && seen && (r.phase === "out" || r.phase === "gone")) {
          liftS = s;
          await app.snap(`${OUT}/efm-lift.png`).catch(() => undefined);
        }
        for (const at of shots)
          if (s >= at) {
            shots.delete(at);
            await app.snap(`${OUT}/efm-${at}s.png`).catch(() => undefined);
          }
        if (s > WATCH_S) break;
        if (liftS === null && s > 120) {
          console.log(`  the veil never lifted within 120 s (phase ${r.phase})`);
          break;
        }
        await Bun.sleep(2000);
      }
      out = {
        titleS: TITLE_S,
        atFly,
        liftS,
        wait: await app.js(`__bh.entry?.lastWait ?? null`),
        report: await app.js(`(() => { const r = __bh.loads.report(); return { counts: r.counts, longestFrozenMs: r.longestFrozenMs,
          longestHitchMs: r.longestHitchMs, works: r.works, episodes: r.episodes.slice(-200) }; })()`),
        compiles: await app.js(`__bh.renderer.compileReport()`),
        flyT0: await app.js<number>(`window.__efmT0`),
        gpuErrors: await app.js<number>(`__bh.renderer.gpuErrors`),
      };
      console.log(`  veil lifted at ${liftS} s; frames by class ${JSON.stringify((out.report as { counts: unknown }).counts)}`);
    } finally {
      writeFileSync(`${OUT}/efm.json`, JSON.stringify({ ...out, samples }, null, 1));
      await app.quit();
      rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    }
  },
  12 * 60_000,
);

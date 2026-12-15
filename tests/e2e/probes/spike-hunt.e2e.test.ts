import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { App, E2E, stopServer } from "../lib/app";
import { ENVS, placeEnv } from "../lib/environments";

// probe-perf — the hitches in flight, hunted (PLAN-REGLAGES-MACHINES, D's big e2e, 15 Dec 2026): kerr-mini at Tarifa held its 24
// images/s in the median but its 95th centile at 66 ms, the GPU frame doubling one frame in twenty; frozen, the same view's p95 fell
// to 42 ms — the motion's work. Here each completed frame's GPU time beside what arrived since the frame before (the Earth's tiles,
// the ortho images, the surface's and the scenery's publications, the far buildings resident): the GPU time of the frames with an
// arrival against those without, by kind. A diagnosis: what it learns is which arrival the long frames follow.
// Env: ENVS (default sea), SECONDS_EACH (20), HUNT_OUT. Duration: ~1.5 min an environment.

const SECONDS = Number(process.env.SECONDS_EACH ?? 20);
const OUT = process.env.HUNT_OUT ?? "remote-results/spike-hunt";
const MACHINE = hostname().replace(/\.local$/, "");
const list = ENVS.filter((e) => (process.env.ENVS ?? "sea").split(",").includes(e.id));

const HUNT = `(async (seconds) => {
  const r = __bh.renderer, frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
  const T = r.earthTiles, Sf = r.earthSurface, Sc = r.earthScenery;
  const read = () => ({ tiles: T.stamp, loaded: T.loaded, ortho: T.orthoLoaded, surface: Sf.stamp, scenery: Sc.stamp,
    far: r.buildingFar?.recordsResident?.() ?? 0, roads: T.roadsRefreshed ?? 0, flashes: r.lightning.n ?? 0 });
  r.prof.enabled = false;
  const rows = []; let done = r.completedFrames, prev = read(); const t0 = performance.now();
  while (performance.now() - t0 < seconds * 1000) {
    await frame();
    if (r.completedFrames === done) continue;
    done = r.completedFrames;
    const now = read(), d = {};
    for (const k in now) d[k] = now[k] - prev[k];
    rows.push({ gpu: r.lastGpuMs, d, lit: r.lightning.flash ? 1 : 0 }); prev = now;
  }
  return rows.slice(5);
})`;

describe.skipIf(!E2E)("the hitches in flight: each long frame beside what arrived", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0 && !!__bh.machine().fingerprint", 120_000);
    await app.js(
      `(Object.assign(__bh.settings, { quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", realtimeBudget: 16, fpsCap: 0 }), __bh.touch(), true)`,
    );
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  for (const e of list)
    test(`${e.id}: ${e.label}`, async () => {
      await placeEnv(app, e, 60);
      await Bun.sleep(4000);
      const rows = await app.js<{ gpu: number; d: Record<string, number> }[]>(`${HUNT}(${SECONDS})`);
      const q = (a: number[], p: number) => {
        const b = [...a].sort((x, y) => x - y);
        return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))]! : 0;
      };
      const all = rows.map((r) => r.gpu);
      const long = q(all, 0.9);
      console.log(`  ${e.id}: ${rows.length} frames, GPU p50 ${q(all, 0.5).toFixed(1)} ms, p90 ${long.toFixed(1)} ms`);
      const kinds = Object.keys(rows[0]?.d ?? {});
      const table: Record<string, unknown> = {};
      for (const k of kinds) {
        const w = rows.filter((r) => r.d[k]! !== 0).map((r) => r.gpu);
        const wo = rows.filter((r) => r.d[k]! === 0).map((r) => r.gpu);
        // (and the frame after an arrival — its upload may land in the next frame's work)
        const next = rows
          .slice(1)
          .filter((_, i) => rows[i]!.d[k]! !== 0)
          .map((r) => r.gpu);
        const longShare = rows.filter((r) => r.gpu >= long && r.d[k]! !== 0).length / Math.max(1, rows.filter((r) => r.gpu >= long).length);
        table[k] = {
          frames: w.length,
          with: +q(w, 0.5).toFixed(1),
          next: +q(next, 0.5).toFixed(1),
          without: +q(wo, 0.5).toFixed(1),
          longShare: +longShare.toFixed(2),
        };
        console.log(
          `    ${k.padEnd(8)} arrivals in ${String(w.length).padStart(4)} frames — GPU p50 with ${q(w, 0.5).toFixed(1)}, the frame after ${q(next, 0.5).toFixed(1)}, without ${q(wo, 0.5).toFixed(1)} ms; of the long frames ${(longShare * 100).toFixed(0)} % had one`,
        );
      }
      // (a storm's flash lit at the frame: the long frames' share against all frames')
      const lit = rows.filter((r) => (r as { lit?: number }).lit).length / Math.max(1, rows.length);
      const litLong =
        rows.filter((r) => r.gpu >= long && (r as { lit?: number }).lit).length / Math.max(1, rows.filter((r) => r.gpu >= long).length);
      console.log(`    a flash lit in ${(lit * 100).toFixed(0)} % of the frames, ${(litLong * 100).toFixed(0)} % of the long ones`);
      writeFileSync(`${OUT}/${MACHINE}-${e.id}.json`, JSON.stringify({ env: e.id, rows, table }, null, 1));
      expect(rows.length).toBeGreaterThan(50);
    }, 600_000);
});

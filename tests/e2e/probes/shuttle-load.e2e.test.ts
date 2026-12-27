import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { emptyMetalCache } from "../lib/metal-cache";

// probe-perf — what choosing the Space Shuttle costs a flight under way (PLAN-NAVETTE N17): from a quiet orbit in the Ranger, the orbiter
// chosen, its pad, its flight deck, its launch. For each step: how long until it is all drawn, the main thread's long tasks meanwhile (a
// frame held over 50 ms), the pipelines made and their time, the bytes fetched.
// Learnt: what holds the image when the Shuttle comes in. Asserted: every step comes in within its cap, no page error.
// SHUTTLE_LOAD_COLD=1: Chrome's Metal cache emptied first, a new player's (only on kerr-mini, nothing else of Chrome running).
// Writes remote-results/shuttle-load/<out>.json (SHUTTLE_LOAD_OUT names it). Duration: ~1 min on the M1 Max, 3 min cold on kerr-mini.
const OUT = "remote-results/shuttle-load";

const RECORD = `(() => {
  const L = (window.__sl = { long: [], pipes: [], frames: [] });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) L.long.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch {}
  let last = 0; const f = (t) => { if (last) L.frames.push([t, t - last]); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
  const D = GPUDevice.prototype;
  for (const name of ["createComputePipelineAsync", "createRenderPipelineAsync"]) {
    const was = D[name];
    D[name] = function (d) { const t0 = performance.now(); const p = was.call(this, d);
      p.then(() => L.pipes.push([d.label ?? "", t0, performance.now() - t0]), () => {}); return p; };
  }
})()`;

describe.skipIf(!E2E)("the Shuttle's coming in", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    if (process.env.SHUTTLE_LOAD_COLD === "1") emptyMetalCache();
    app = await App.boot({ hash: "scene=game:artemis", width: 1440, height: 810, tiles: true, initScript: RECORD });
    app.steps(["en orbite dans le Ranger", "la navette choisie", "son pas de tir", "son poste", "son décollage"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.settled(180_000);
    await Bun.sleep(3000);
  }, 400_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("its hull, its pad, its deck, its launch", async () => {
    const out: Record<string, unknown> = {};
    const step = async (name: string, act: string, done: string) => {
      const t0 = await app.js<number>(`(() => { const t = performance.now(); ${act}; return t; })()`);
      await app.waitFor(done, 60_000);
      const t1 = await app.js<number>(`performance.now()`);
      // (what it set going goes on a moment after)
      await Bun.sleep(2500);
      const r = await app.js<{
        long: number[];
        frames: number[];
        pipes: [string, number][];
        kb: number;
      }>(`(() => { const L = __sl, a = ${t0};
        const b = ${t1} + 2500;
        return { long: L.long.filter((x) => x[0] >= a - 5 && x[0] < b).map((x) => Math.round(x[1])).sort((x, y) => y - x),
          frames: L.frames.filter((x) => x[0] >= a && x[0] < b && x[1] > 50).map((x) => Math.round(x[1])).sort((x, y) => y - x),
          pipes: L.pipes.filter((x) => x[1] >= a && x[1] < b).map((x) => [x[0], Math.round(x[2])]).sort((x, y) => y[1] - x[1]),
          kb: Math.round(performance.getEntriesByType("resource").filter((e) => e.startTime >= a && e.startTime < b).reduce((s, e) => s + e.encodedBodySize, 0) / 1024) }; })()`);
      out[name] = { ms: Math.round(t1 - t0), ...r };
      console.log(
        `    ${name}: ${((t1 - t0) / 1000).toFixed(1)} s · ${r.long.length} tâches longues, la pire ${r.long[0] ?? 0} ms, ${r.long.reduce((a, x) => a + x, 0)} en tout · images > 50 ms : ${r.frames.length}, la pire ${r.frames[0] ?? 0} · ${r.pipes.length} programmes, ${(r.pipes[0]?.[1] ?? 0) / 1000} s le plus long (${r.pipes[0]?.[0] ?? "—"}) · ${r.kb} Ko`,
      );
    };
    const S = "__bh.renderer.ship";
    await step(
      "la navette",
      `__bh.settings.vessel = "shuttle"`,
      `__bh.fleet.active === "shuttle" && !!${S}.shuttle && !!${S}.shuttleMaps && !!${S}.families.get("shuttle")?.pipe`,
    );
    await step(
      "son pas de tir",
      `__bh.game.setDate("2026-06-21T14:30:00Z"); __bh.camera.padPlace("lc39a"); __bh.settings.shipMount = "around"`,
      `["lc39-base","lc39-field","lc39-mlp","lc39-fss","lc39-rss","lc39-oaa","lc39-gox","lc39-hood","lc39-vent","lc39-line","shuttle-tank","shuttle-srb"].every((k) => ${S}.meshes[k]) && !!${S}.families.get("pad")?.pipe`,
    );
    await step(
      "son poste",
      `__bh.settings.shipMount = "cockpit"`,
      `!!${S}.deckOf("shuttle") && !!${S}.shuttleDeckMaps && !!${S}.families.get("shuttle-deck")?.pipe`,
    );
    await step(
      "son décollage",
      `__bh.settings.shipMount = "around"; __bh.camera.padDo("start", { from: 31 })`,
      `!!__bh.renderer.launchFxRenderer?.ready`,
    );
    await Bun.write(`${OUT}/${process.env.SHUTTLE_LOAD_OUT ?? "last"}.json`, JSON.stringify(out, null, 1));
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);
});

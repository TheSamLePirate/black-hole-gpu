import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./../lib/app";

// The Earth's fixed views from the ground to the edge of space — one build's captures and its passes' GPU times, to be compared with
// another build's by scripts/earth-views-compare.ts (the shaders' diet, 23 Dec 2026: the same image, fewer milliseconds). No craft, no
// flight: a pose and a held clock, so two builds draw the same thing. Run on both sides of an A/B:
//   AB_ROUNDS=2 AB_E2E=tests/e2e/probes/earth-views-ab.e2e.test.ts AB_E2E_OUT_ENV=EV_OUT AB_CMD=scripts/ab-e2e.ts \
//     AB_OUT=remote-results/ev bun scripts/ab-commit.ts <rev> && bun scripts/earth-views-compare.ts remote-results/ev
// EV_POSES=a,b: those alone. EV_OUT: the folder written (default remote-results/earth-views).
// Duration: ~4 min a side on an M1 Max (the kernels compiled once, the tiles on the disk).
// Done when: every pose is drawn by the raster, captured and timed.

const NOON = "2026-06-21T11:00:00Z";
const POSES = [
  { name: "alps-3km", at: [45.9, 6.95], altKm: 3, off: [0, 82], date: NOON },
  { name: "alps-11km", at: [45.9, 6.95], altKm: 11, off: [0, 84], date: NOON },
  { name: "alps-11km-dusk", at: [45.9, 6.95], altKm: 11, off: [120, 84], date: "2026-06-21T19:00:00Z" },
  { name: "alps-30km", at: [45.9, 6.95], altKm: 30, off: [0, 80], date: NOON },
  { name: "alps-60km", at: [45.9, 6.95], altKm: 60, off: [0, 75], date: NOON },
  { name: "alps-100km", at: [45.9, 6.95], altKm: 100, off: [180, 70], date: NOON },
  { name: "coast-2km", at: [43.0, 6.1], altKm: 2, off: [40, 84], date: NOON },
  { name: "sea-11km", at: [41.5, 6.5], altKm: 11, off: [0, 84], date: NOON },
  { name: "night-11km", at: [45.4, 9.2], altKm: 11, off: [200, 82], date: "2026-06-21T23:30:00Z" },
];
const only = process.env.EV_POSES?.split(",");
const OUT = process.env.EV_OUT ?? "remote-results/earth-views";

describe.skipIf(!E2E)("the Earth's fixed views, captured and timed", () => {
  let app: App;
  const rows: Record<string, unknown>[] = [];
  afterAll(async () => {
    await Bun.write(`${OUT}/views.json`, JSON.stringify(rows, null, 1));
    app?.close();
    stopServer();
  });
  test("each pose: the image and the passes", async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, width: 1440, height: 900, tiles: true });
    await app.js(
      `(() => { window.__t = true; const tick = () => { if (!window.__t) return; __bh.touch(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`,
    );
    for (const pose of POSES.filter((p) => !only || only.includes(p.name))) {
      await app.js(`(() => { __bh.game.setDate(${JSON.stringify(pose.date)});
        __bh.presets["EV"] = {...__bh.presets["Earth: the Blue Marble"], animate:false, ship:false, time:__bh.sim.time, earthClouds:0.25,
          dynamicResolution:false, realtimeSubsampling:4, pixelRatio:1, fpsCap:0, targetSpp:0, traffic:false, earthPipeline:"raster", earthSurface:"satellite",
          pose:{body:"earth", at:${JSON.stringify(pose.at)}, altKm:${pose.altKm}, look:"earth", off:${JSON.stringify(pose.off)}}};
        __bh.preset("EV"); __bh.resize(); return true; })()`);
      await app.waitFor("__bh.renderer.variantReady && __bh.renderer.compilesPending === 0", 180_000);
      const settled = await app.js<boolean>(`(async () => { const r = __bh.renderer, t0 = performance.now(); let calm = 0;
        while (performance.now() - t0 < 60000) { const ok = r.earthTiles.pending === 0 && r.compilesPending === 0; calm = ok ? calm || performance.now() : 0;
          if (calm && performance.now() - calm > 4000) return true; await new Promise((q) => requestAnimationFrame(q)); } return false; })()`);
      const w = await app.js<number>("__bh.renderer.completedFrames");
      await app.waitFor(`__bh.renderer.completedFrames >= ${w + 60}`, 60_000);
      await app.shot(`${OUT}/${pose.name}.png`);
      const m = await app.js<{ passes: Record<string, number>; n: number; pipe: string; key: number }>(`(async () => {
        const r = __bh.renderer, p = r.prof, frame = () => new Promise((q) => requestAnimationFrame(q));
        p.enabled = true; p.every = 1; p.reset(); const got = {}; let seen = p.frames, n = 0; const t0 = performance.now();
        while (n < 90 && performance.now() - t0 < 15000) { await frame(); if (p.frames === seen) continue; seen = p.frames; n++;
          for (const x of p.table()) (got[x.label] ??= []).push(x.last); }
        p.enabled = false; p.every = 8;
        const med = (a) => { const b = [...a].sort((x, y) => x - y); return +(b[b.length >> 1] ?? 0).toFixed(3); };
        return { passes: Object.fromEntries(Object.entries(got).map(([k, v]) => [k, med(v)])), n, pipe: r.earthPipelineNow(__bh.settings), key: r.featureKey }; })()`);
      // (the display's pass left out: its time is the wait for the screen's image, 16–23 ms on an M1 Max, not work)
      const total = Object.entries(m.passes).reduce((a, [k, v]) => a + (k === "display" ? 0 : v), 0);
      console.log(
        `  ${pose.name}: ${total.toFixed(2)} ms of passes (${m.n} frames), trace ${m.passes.trace ?? 0}, ${m.pipe}${settled ? "" : " (tiles still arriving)"}`,
      );
      rows.push({ pose: pose.name, settled, total: +total.toFixed(3), ...m });
      expect(m.pipe).toBe("raster");
      expect(m.n).toBeGreaterThanOrEqual(30);
    }
  }, 1_500_000);
});

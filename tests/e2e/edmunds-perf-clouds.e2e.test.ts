// Duration: at most 10 min — a budget, never timed.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

const OUT = process.env.OUT ?? "remote-results/edmunds-perf-clouds";

describe.skipIf(!E2E)("Edmunds clouds visibility & high-altitude free-camera movement FPS", () => {
  let app: App;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      width: 1600,
      height: 1000,
      hash: `scene=${encodeURIComponent("Edmunds: the canyon oasis")}`,
    });
    await app.js(`(() => { __bh.settings.showFps = true; __bh.settings.dynamicResolution = false; return 1; })()`);
  }, 300_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  const settle = () =>
    app.js(`(async () => {
      const r = __bh.renderer;
      const t0 = performance.now();
      for (let i = 0; i < 6; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      while (
        (!r.kernelsSettled ||
          r.compilesPending > 0 ||
          r.compilingNow.length > 0 ||
          r.edmundsClouds?.preparing ||
          r.edmundsForest?.preparing ||
          r.edmundsProps?.preparing) &&
        performance.now() - t0 < 300000
      ) {
        __bh.touch();
        await new Promise((q) => requestAnimationFrame(q));
      }
      for (let i = 0; i < 20; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      return 1;
    })()`);

  test("clouds render visibly in cloudy & storm weather on Edmunds", async () => {
    await app.js(`(() => {
      __bh.game.preset("Edmunds: the canyon oasis");
      __bh.settings.weather = "cloudy";
      __bh.settings.animate = true;
      return 1;
    })()`);
    await settle();

    const cloudy = await app.js<{
      weather: string;
      cloudReady: boolean;
      cloudDraws: number;
      gpuErrors: number;
    }>(`(() => {
      const r = __bh.renderer;
      return {
        weather: __bh.settings.weather,
        cloudReady: !!r.edmundsClouds?.ready,
        cloudDraws: r.edmundsClouds?.stats?.draws ?? 0,
        gpuErrors: r.gpuErrors,
      };
    })()`);
    console.log("  clouds-cloudy:", JSON.stringify(cloudy));
    await app.shot(`${OUT}/clouds-cloudy.png`);

    await app.js(`(() => { __bh.settings.weather = "storm"; return 1; })()`);
    await settle();
    const storm = await app.js<{
      weather: string;
      cloudDraws: number;
      gpuErrors: number;
    }>(`(() => {
      const r = __bh.renderer;
      return {
        weather: __bh.settings.weather,
        cloudDraws: r.edmundsClouds?.stats?.draws ?? 0,
        gpuErrors: r.gpuErrors,
      };
    })()`);
    console.log("  clouds-storm:", JSON.stringify(storm));
    await app.shot(`${OUT}/clouds-storm.png`);

    expect(cloudy.cloudReady).toBe(true);
    expect(cloudy.cloudDraws).toBeGreaterThan(0);
    expect(storm.cloudDraws).toBeGreaterThan(cloudy.cloudDraws);
    expect(storm.gpuErrors).toBe(0);
  }, 300_000);

  test("free-camera climb from surface (55 m) to 20 km + fast 2 km cruise stay smooth (no CPU rebuild stalls)", async () => {
    // 1. Continuous climb from Canyon Oasis surface (~55 m) all the way up to 20 km (20 000 m)
    await app.js(`(() => {
      __bh.game.preset("Edmunds: the canyon oasis");
      __bh.settings.rotation = "free";
      __bh.settings.weather = "cloudy";
      __bh.settings.animate = true;
      return 1;
    })()`);
    await settle();

    const climb = await app.js<{
      startAltM: number;
      endAltM: number;
      frames: number;
      avgMs: number;
      maxMs: number;
      bands: Record<string, { n: number; avgMs: number; maxMs: number }>;
      cloudDrawsDelta: number;
      gpuErrors: number;
    }>(`(async () => {
      const c = __bh.camera;
      const r = __bh.renderer;
      const altNow = () => {
        const b = c.cameraBodyPos()?.qM;
        const n = r.lastNear;
        const R = (n?.radius ?? 0) * 1476.625 * __bh.settings.massSolar;
        if (b && R > 0) return Math.hypot(b[0], b[1], b[2]) - R;
        if (n && R > 0) return Math.hypot(n.centre[0], n.centre[1], n.centre[2]) * R - R;
        return 0;
      };
      const startAltM = Math.round(altNow());
      const cd0 = r.edmundsClouds?.stats?.draws ?? 0;
      const all = [];
      const bMap = { "0-1km": [], "1-5km": [], "5-12km": [], "12-20km": [] };
      let last = performance.now();
      let curAlt = startAltM;
      for (let i = 0; i < 160 && curAlt < 20500; i++) {
        // Climb straight up + slightly forward in free camera (fast Shift mode)
        c.rigStep(1 / 30, [0.25, 0, 1], true, 1);
        __bh.touch();
        await new Promise((q) => requestAnimationFrame(q));
        const now = performance.now();
        const dt = now - last;
        last = now;
        all.push(dt);
        curAlt = altNow();
        if (curAlt < 1000) bMap["0-1km"].push(dt);
        else if (curAlt < 5000) bMap["1-5km"].push(dt);
        else if (curAlt < 12000) bMap["5-12km"].push(dt);
        else bMap["12-20km"].push(dt);
      }
      const stat = (arr) =>
        arr.length
          ? { n: arr.length, avgMs: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1), maxMs: +Math.max(...arr).toFixed(1) }
          : { n: 0, avgMs: 0, maxMs: 0 };
      return {
        startAltM,
        endAltM: Math.round(curAlt),
        frames: all.length,
        avgMs: +(all.reduce((a, b) => a + b, 0) / all.length).toFixed(1),
        maxMs: +Math.max(...all).toFixed(1),
        bands: {
          "0-1km": stat(bMap["0-1km"]),
          "1-5km": stat(bMap["1-5km"]),
          "5-12km": stat(bMap["5-12km"]),
          "12-20km": stat(bMap["12-20km"]),
        },
        cloudDrawsDelta: (r.edmundsClouds?.stats?.draws ?? 0) - cd0,
        gpuErrors: r.gpuErrors,
      };
    })()`);
    console.log("  climb-0-to-20km:", JSON.stringify(climb));
    await app.shot(`${OUT}/climb-20km.png`);

    expect(climb.gpuErrors).toBe(0);
    expect(climb.endAltM).toBeGreaterThan(20000);
    expect(climb.cloudDrawsDelta).toBeGreaterThan(10);
    expect(climb.avgMs).toBeLessThan(45);
    expect(climb.maxMs).toBeLessThan(120);

    // 2. Fast horizontal cruise at 2 km altitude across > 4 km (tests far-forest rebuild speed!)
    await app.js(`(() => {
      __bh.presets.edHighFree = {
        ...__bh.presets["Edmunds: the canyon oasis"],
        ship: false,
        pose: { body: "edmunds", at: [-54, 174], altKm: 2.0, heading: 305, off: [0, -15] },
      };
      __bh.game.preset("edHighFree");
      __bh.settings.rotation = "free";
      __bh.settings.weather = "cloudy";
      __bh.settings.animate = true;
      return 1;
    })()`);
    await settle();

    const posNow = () =>
      app.js<[number, number, number]>(`(() => {
        const b = __bh.camera.cameraBodyPos()?.qM;
        if (b) return b;
        const n = __bh.renderer.lastNear;
        if (!n) return [0, 0, 0];
        const R = n.radius * 1476.625 * __bh.settings.massSolar;
        return n.axes.map((a) => -(n.centre[0] * a[0] + n.centre[1] * a[1] + n.centre[2] * a[2]) * R);
      })()`);

    const p0 = await posNow();
    const sh0 = await app.js<number>(`__bh.renderer.edmundsForest?.stats?.shadowDraws ?? 0`);
    const move = await app.js<{ avg: number; max: number }>(`(async () => {
      const c = __bh.camera;
      const times = [];
      let last = performance.now();
      for (let i = 0; i < 40; i++) {
        c.rigStep(1 / 30, [1, 0, 0], true, 1);
        __bh.touch();
        await new Promise((q) => requestAnimationFrame(q));
        const now = performance.now();
        times.push(now - last);
        last = now;
      }
      return {
        avg: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(1),
        max: +Math.max(...times).toFixed(1),
      };
    })()`);
    const p1 = await posNow();
    const sh1 = await app.js<number>(`__bh.renderer.edmundsForest?.stats?.shadowDraws ?? 0`);
    const gpuErrors = await app.js<number>(`__bh.renderer.gpuErrors`);
    const distMovedM = Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]));
    const perf = { moveAvgMs: move.avg, moveMaxMs: move.max, distMovedM, shDelta: sh1 - sh0, gpuErrors };

    console.log("  cruise-2km:", JSON.stringify(perf));
    expect(perf.gpuErrors).toBe(0);
    expect(perf.distMovedM).toBeGreaterThan(2000);
    expect(perf.shDelta).toBe(0);
    expect(perf.moveAvgMs).toBeLessThan(45);
    expect(perf.moveMaxMs).toBeLessThan(120);

    // 3. Verify live forest distance / LOD / density sliders rebuild smoothly with 0 GPU errors
    const sliderCheck = await app.js<{ treesLow: number; treesHigh: number; farHigh: number; gpuErrors: number }>(`(async () => {
      __bh.game.preset("Edmunds: the canyon oasis");
      __bh.settings.edmundsTreeDist = 400;
      __bh.settings.edmundsTreeDensity = 0.6;
      for (let i = 0; i < 6; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      const treesLow = __bh.renderer.edmundsForest?.stats?.trees ?? 0;
      __bh.settings.edmundsTreeDist = 900;
      __bh.settings.edmundsTreeLod = 240;
      __bh.settings.edmundsFarTreeDist = 22;
      __bh.settings.edmundsTreeDensity = 1.2;
      for (let i = 0; i < 10; i++) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); }
      return {
        treesLow,
        treesHigh: __bh.renderer.edmundsForest?.stats?.trees ?? 0,
        farHigh: __bh.renderer.edmundsForest?.stats?.farTrees ?? 0,
        gpuErrors: __bh.renderer.gpuErrors,
      };
    })()`);
    console.log("  forest-sliders:", JSON.stringify(sliderCheck));
    await app.shot(`${OUT}/forest-seamless-high.png`);
    expect(sliderCheck.treesHigh).toBeGreaterThan(sliderCheck.treesLow);
    expect(sliderCheck.farHigh).toBeGreaterThan(2000);
    expect(sliderCheck.gpuErrors).toBe(0);
  }, 300_000);
});

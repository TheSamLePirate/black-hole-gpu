import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";
import { EARTH_SETTINGS } from "./lib/plan-views";

// PLAN-CLOTURES-PISCINES-AAA CP4 — class: contract. The walls, fences, hedges and pools of Overture's base theme (system/barriers.ts:
// their triangles in the near scene's meshes, scenery-raster.ts meshVs/meshShade, trace.wgsl barrierLook): over Hyères' detached houses
// from 70 m and 12 m over the ground, and over Paris' Passy from 70 m — each view without them (renderer.barriersOn false — the A/B's
// lever: the scene rebuilt), with them (counted: barriers, pools, triangles), then without again (the A/A: the noise floor); the pixels
// they change where the two without agree must be over 0.25 % (a global PSNR drowns at 12 m in a near tree's and the lamps' own
// change from one scene to the next), the frame's interval each way (the GPU's completions — a look, not the pass's cost:
// barriers-cp5-cp6 measures it). Each shot once the tiles, the scene and the far buildings' layer are all in.
// What it learns: passing, the barriers and pools are drawn where the data put them; failing, a count or the image's change.
// BP_OUT: the shots (remote-results/barriers-pools). BP_ISO: the time (a July morning).
// Duration: ~8 min on the M1 Max headless (~5 views' scenes rebuilt three times).
// Done when: each view's scene holds barriers (and Hyères' pools), they change its image beyond the A/A's noise, no GPU error.
const OUT = process.env.BP_OUT ?? "remote-results/barriers-pools";
const ISO = process.env.BP_ISO ?? "2026-07-10T08:30:00Z";
const VIEWS = [
  { key: "hyeres-70", lat: 43.1177, lon: 6.1217, alt: 70, hdg: 30, pitch: -32, pools: true },
  { key: "hyeres-12", lat: 43.1172, lon: 6.1205, alt: 12, hdg: 60, pitch: -9, pools: true },
  { key: "passy-70", lat: 48.8606, lon: 2.2885, alt: 70, hdg: 140, pitch: -26, pools: false },
];
afterAll(stopServer);
test.skipIf(!E2E)(
  "CP4: walls, fences, hedges and pools near the ground — counted, shot with and without",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    const out: Record<string, Record<string, unknown>> = {};
    let gpuErrors = -1;
    app.steps(VIEWS.flatMap((v) => [`${v.key} : sans`, `${v.key} : avec`, `${v.key} : sans (A/A)`]));
    try {
      await app.js(
        `(() => { __bh.settings.vessel = "f35"; Object.assign(__bh.settings, ${EARTH_SETTINGS}, { lookProfile: "neutral", f35Invulnerable: true, motionBlur: 0, dof: false, earthPipeline: "raster", weather: "fair" }); __bh.game.set("earthClouds", 0); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      const stats = () =>
        app.js<{ barriers: number; pools: number; detailTriangles: number; barrierReachM: number; budgetLimited: boolean }>(
          `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); return { tiles: r.earthTiles.pending, ortho: r.earthTiles.orthoPending, status: sc.status, pending: sc.pending, barriers: sc.barriers, pools: sc.pools, detailTriangles: sc.detailTriangles, barrierReachM: sc.barrierReachM, surveyError: sc.surveyError ?? null, budgetLimited: sc.budgetLimited }; })()`,
        );
      const ready = async (cond: string) => {
        const ok = await app.waitOptional(
          `(() => { __bh.touch(); const r = __bh.renderer, sc = r.earthScenery.stats(); return r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && sc.status === "ready" && !sc.pending && ${cond}; })()`,
          90_000,
        );
        if (ok === null) console.warn(`  not all in after 90 s — ${JSON.stringify(await stats())}`);
        // (the far buildings' layer: its wanted cells resident — the far towers in every shot alike)
        const far = await app.waitOptional(
          `(async () => { __bh.touch(); const f = await __bh.renderer.farBuildings?.(); return !f || !f.layer || f.layer.missing === 0; })()`,
          60_000,
        );
        if (far === null) console.warn("  the far buildings' layer not whole after 60 s");
        await app.settled(90_000);
      };
      const frames = (n: number) =>
        app.js(
          `(async () => { const f = () => new Promise((q) => requestAnimationFrame(q)); for (let i = 0; i < ${n}; i++) { __bh.touch(); await f(); } return 1; })()`,
        );
      const frameMs = () =>
        app.js<number>(`(async () => {
          const r = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q));
          await f(); const c0 = r.completedFrames, t0 = performance.now();
          while (performance.now() - t0 < 2500) { __bh.touch(); await f(); }
          return +((performance.now() - t0) / Math.max(1, r.completedFrames - c0)).toFixed(1); })()`);
      const psnr = (a: Uint8Array, b: Uint8Array) => {
        let se = 0;
        for (let i = 0; i < a.length; i++) se += (a[i]! - b[i]!) ** 2;
        return +(10 * Math.log10((255 * 255) / Math.max(se / a.length, 1e-9))).toFixed(2);
      };
      // (% of the pixels the barriers change — "avec" differs from both "sans" — where the two "sans" agree: the A/A's
      // own noise, the wind in a near tree or a lamp, left out; a global PSNR drowns at 12 m in that noise)
      const signal = (on: Uint8Array, off: Uint8Array, off2: Uint8Array, ch: number) => {
        const d = (a: Uint8Array, b: Uint8Array, i: number) =>
          Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 24;
        let n = 0;
        for (let i = 0; i < on.length; i += ch) if (!d(off, off2, i) && d(on, off, i) && d(on, off2, i)) n++;
        return +((100 * ch * n) / on.length).toFixed(2);
      };
      // (sans → avec → sans : the three scenes rebuilt at the same centre; the A/A is sans against sans)
      const put = async (on: boolean, cond: string, n: number, file: string) => {
        await app.js(`(() => { __bh.renderer.barriersOn = ${on}; __bh.touch(); return 1; })()`);
        await app.waitOptional(`(() => { __bh.touch(); return __bh.renderer.earthScenery.stats().pending; })()`, 15_000);
        await ready(cond);
        await frames(n);
        const st = { ...(await stats()), frameMs: await frameMs() };
        await app.shot(file);
        const px = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
        return { st, img: px.data, ch: px.channels };
      };
      const NONE = "sc.barriers === 0 && sc.pools === 0";
      for (const v of VIEWS) {
        await app.scenario(`${v.key} (${v.lat}, ${v.lon}, ${v.alt} m)`);
        await app.step(`${v.key} : sans`);
        await app.js(`(() => { __bh.renderer.barriersOn = false; return 1; })()`);
        // (rule 13: frozen before it is placed — its cockpit set by ten steps of the frozen clock —, frozen while the world loads)
        await app.js(
          `(() => { __bh.freeze(true); __bh.game.setDate("${ISO}"); __bh.game.flyAt(${v.lat}, ${v.lon}, ${v.alt}, ${v.hdg}, 0); __bh.settings.shipMount = "cockpit"; for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.refresh(); __bh.camera.viewReset(); __bh.camera.setLook(0, ${v.pitch}); document.body.classList.add("hide-ui"); return 1; })()`,
        );
        // (the cockpit applied: a mount set while frozen is not — the world let run 0.8 s, then frozen again)
        await app.js(
          `(() => { __bh.freeze(false); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); __bh.camera.setLook(0, ${v.pitch}); return 1; })()`,
        );
        await Bun.sleep(800);
        await app.js(`(() => { __bh.freeze(true); __bh.camera.setLook(0, ${v.pitch}); return 1; })()`);
        await app.waitOptional(`(() => { __bh.touch(); return __bh.renderer.earthScenery.stats().pending; })()`, 15_000);
        await ready(NONE);
        await frames(90);
        await app.js(`(() => { __bh.settings.autoExposure = false; __bh.settings.exposure = __bh.renderer.autoEV; return 1; })()`);
        const off = await put(false, NONE, 30, `${OUT}/${v.key}-off.png`);
        await app.stepDone(`${off.st.frameMs} ms sans`);
        await app.step(`${v.key} : avec`);
        const on = await put(true, v.pools ? "sc.barriers > 0 && sc.pools > 0" : "sc.barriers > 0", 60, `${OUT}/${v.key}-on.png`);
        await app.stepDone(
          `${on.st.barriers} barrières, ${on.st.pools} piscines, ${on.st.detailTriangles} triangles, ${on.st.frameMs} ms ; PSNR avec/sans ${psnr(on.img, off.img)} dB`,
        );
        await app.step(`${v.key} : sans (A/A)`);
        const off2 = await put(false, NONE, 60, `${OUT}/${v.key}-off2.png`);
        out[v.key] = {
          view: v,
          on: on.st,
          off: off.st,
          again: off2.st,
          psnr: psnr(on.img, off.img),
          psnrAA: psnr(off.img, off2.img),
          signalPct: signal(on.img, off.img, off2.img, on.ch),
        };
        await app.stepDone(
          `PSNR sans/sans ${out[v.key]!.psnrAA} dB (le bruit), avec/sans ${out[v.key]!.psnr} dB ; ${out[v.key]!.signalPct} % de pixels changés hors bruit`,
        );
        console.log(`  ${v.key}: ${JSON.stringify(out[v.key])}`);
        await app.js(`(() => { __bh.settings.autoExposure = true; __bh.settings.exposure = 0; return 1; })()`);
      }
      gpuErrors = await app.js<number>(`__bh.renderer.gpuErrors`);
    } finally {
      await Bun.write(`${OUT}/barriers-pools.json`, JSON.stringify({ iso: ISO, gpuErrors, views: out }, null, 1));
      await app.close();
    }
    for (const v of VIEWS) {
      const r = out[v.key]!,
        on = r.on as { barriers: number; pools: number },
        off = r.off as { barriers: number };
      expect(on.barriers).toBeGreaterThan(0);
      if (v.pools) expect(on.pools).toBeGreaterThan(0);
      expect(off.barriers).toBe(0);
      // (the image changed where they stand, outside the A/A's noise: hyeres-70 3.1 %, hyeres-12 0.7 %, passy-70 1.9 % on 19 Dec)
      expect(r.signalPct as number).toBeGreaterThan(0.25);
    }
    expect(gpuErrors).toBe(0);
  },
  12 * 60_000,
);

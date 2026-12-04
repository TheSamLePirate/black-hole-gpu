import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { J0_FIXED, J0_SCENE } from "./lib/j0-scene";
import { readPng, writePng } from "./lib/png";

// PLAN-RENDU-VIDEO-AAA RV0 — what the player's video renders against what the screen shows, at the same instant: a sea under a low
// sun (J0's start, Toulon-Hyères, raster + water), a valley (Chamonix, raster ground and forests) and a traced scene (Gargantua). For
// each, the world frozen and the interface hidden: the screen (a DevTools capture), the live image exported (`exportRGBA` shown),
// then the player's video frame as it is made today — `renderer.startOffline` at the canvas's size, 8 samples a pixel, the quality
// kernel — exported, with its time; then 24 frames of the live image stepped as the promo films step them (`__bh.film.frame`),
// their time each. The images' block colours compared (screen against live export: the floor; screen against offline: the gap).
// Shots and a board kept (docs/progress/rendu-video/rv0-*.jpg). Asserts: no GPU error, every image read.
// Duration: ~6 min on this Mac.
// Done when: the three scenes' screen, live export, offline frame and stepped times are taken and the board written.

afterAll(stopServer);
const OUT = process.env.RV0_OUT ?? "remote-results/studio-rv0";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const W = 1600;
const H = 900;
/** the offline frame's samples a pixel, and its longest wait [s] */
const SPP = Number(process.env.RV0_SPP ?? 8);
const OFFLINE_CAP_S = 110;

type Px = { width: number; height: number; channels: number; data: Uint8Array | Uint8ClampedArray };
const BW = 16;
const BH = 9;
const blocks = (p: Px) => {
  const out = new Float64Array(BW * BH * 3);
  const n = new Float64Array(BW * BH);
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++) {
      const b = Math.min(BH - 1, Math.floor((y * BH) / p.height)) * BW + Math.min(BW - 1, Math.floor((x * BW) / p.width));
      const i = (y * p.width + x) * p.channels;
      for (let c = 0; c < 3; c++) out[b * 3 + c]! += p.data[i + c]!;
      n[b]!++;
    }
  for (let b = 0; b < BW * BH; b++) for (let c = 0; c < 3; c++) out[b * 3 + c]! /= Math.max(n[b]!, 1);
  return out;
};
const diff = (a: Float64Array, b: Float64Array) => {
  let sum = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i]! - b[i]!);
    sum += d;
    max = Math.max(max, d);
  }
  return { mean: +(sum / a.length).toFixed(2), max: +max.toFixed(1) };
};
const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return { median: s[s.length >> 1] ?? 0, p95: s[Math.floor(s.length * 0.95)] ?? 0, max: s.at(-1) ?? 0 };
};

/** the render settings of a film's frame (the promo films' finals: every pixel, the full scale, no dynamic resolution) */
const FILM_SETTINGS = `{ earthRasterShading: "every", realtimeSubsampling: 1, pixelRatio: 1, dynamicResolution: false, dof: false, motionBlur: 0,
  lensFlare: 0, pathInView: false, hudPath: false }`;

const SCENES = [
  {
    id: "toulon-mer",
    label: "Toulon-Hyères, 500 m sur la mer (raster + eau)",
    setup: `Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("${J0_SCENE.date}"); __bh.refresh();
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(${J0_SCENE.start.join(", ")}); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();`,
    tiles: true,
  },
  {
    id: "chamonix",
    label: "Chamonix, 260 m sol (raster, forêts, relief)",
    setup: `Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("2026-07-10T16:40:00Z");
      __bh.game.flyAt(45.89, 6.83, 260, 50, 170); __bh.freeze(true); __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.camera.viewReset();`,
    tiles: true,
  },
  {
    id: "gargantua",
    label: "Gargantua, l'Endurance (traceur seul)",
    setup: `__bh.preset("Interstellar: the Endurance before Gargantua"); __bh.freeze(true);`,
    tiles: false,
  },
];

describe.skipIf(!E2E)("RV0 — the player's video frame against the screen", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const rgbaOf = async (shown: boolean) => {
    const ex = await app.js<{ width: number; height: number; b64: string }>(`(async () => {
      const r = await __bh.renderer.exportRGBA(__bh.settings, ${shown}); let s = ""; const d = r.data;
      for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
      return { width: r.width, height: r.height, b64: btoa(s) }; })()`);
    return { width: ex.width, height: ex.height, channels: 4, data: Uint8Array.from(atob(ex.b64), (c) => c.charCodeAt(0)) };
  };
  const savePx = async (p: Px, file: string) => {
    const rgb = new Uint8Array(p.width * p.height * 3);
    for (let k = 0; k < p.width * p.height; k++) for (let c = 0; c < 3; c++) rgb[k * 3 + c] = p.data[k * p.channels + c]!;
    await Bun.write(file, writePng(p.width, p.height, rgb));
  };

  const results: Record<string, unknown>[] = [];

  test("three scenes: screen, live export, offline frame, stepped frames", async () => {
    app.steps(
      SCENES.flatMap((s) => [
        `${s.id} : la scène posée`,
        `${s.id} : l'écran`,
        `${s.id} : l'image hors ligne`,
        `${s.id} : 24 images pas à pas`,
      ]),
    );
    for (const sc of SCENES) {
      await app.scenario(`RV0 · ${sc.label}`);
      await app.step(`${sc.id} : la scène posée`);
      await app.js(
        `(async () => { ${sc.setup} Object.assign(__bh.settings, ${FILM_SETTINGS}); __bh.forceScale?.(1); __bh.touch(); return 1; })()`,
      );
      if (sc.tiles)
        await app.dataSettled(`RV0 ${sc.id}`, { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
      await app.settled(120_000);
      await app.js(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
        for (let i = 0; i < 20; i++) { __bh.touch(); await f(); }
        __bh.renderer.settleExposure?.(); const ev = __bh.renderer.ev(__bh.settings);
        Object.assign(__bh.settings, { autoExposure: false, exposure: ev }); document.body.classList.add("hide-ui");
        for (let i = 0; i < 60; i++) { __bh.touch(); await f(); } return 1; })()`);
      await app.stepDone("posée");

      await app.step(`${sc.id} : l'écran`);
      await app.shot(`${OUT}/${sc.id}-screen.png`);
      const screen = readPng(new Uint8Array(await Bun.file(`${OUT}/${sc.id}-screen.png`).arrayBuffer()));
      const live = await rgbaOf(true);
      await savePx(live, `${OUT}/${sc.id}-live-export.png`);
      await app.stepDone(`écran ${screen.width}×${screen.height}, export ${live.width}×${live.height}`);

      await app.step(`${sc.id} : l'image hors ligne`);
      const t0 = performance.now();
      await app.js(`(() => { const cv = document.getElementById("view");
        __bh.renderer.startOffline(__bh.settings, __bh.sim.time, { width: cv.width & ~1, height: cv.height & ~1, spp: ${SPP}, tolerance: 1e-5,
          eps: 0.03, maxSteps: 6000, noiseThreshold: 0, minSpp: ${SPP}, shutter: 0, budgetMs: 250 }); return 1; })()`);
      let st: { spp: number; done: boolean; error?: string } = { spp: 0, done: false };
      let said = 0;
      for (;;) {
        st = await app.js(
          `(() => { const o = __bh.renderer.offlineState; return o ? { spp: o.spp, done: o.done, error: o.error } : { spp: 0, done: false }; })()`,
        );
        const s = (performance.now() - t0) / 1000;
        if (st.done || st.error || s > OFFLINE_CAP_S) break;
        if (s - said >= 10) {
          said = s;
          await app.progress(`hors ligne ${st.spp.toFixed(1)} / ${SPP} éch. · ${s.toFixed(0)} / ${OFFLINE_CAP_S} s`);
        }
        await Bun.sleep(200);
      }
      const offlineS = +((performance.now() - t0) / 1000).toFixed(1);
      const off = await rgbaOf(false);
      await savePx(off, `${OUT}/${sc.id}-offline.png`);
      await app.js(`(__bh.renderer.cancelOffline(), 1)`);
      await app.stepDone(
        `${st.done ? "convergée" : `arrêtée à ${st.spp.toFixed(1)} éch.`} en ${offlineS} s${st.error ? ` — ${st.error}` : ""}`,
        !st.error,
      );

      await app.step(`${sc.id} : 24 images pas à pas`);
      const ms = await app.js<number[]>(`(async () => {
        const f = () => new Promise((q) => requestAnimationFrame(q)); const out = [];
        __bh.film.start({ fps: 24, audio: false, shutter: 0.25 });
        try {
          for (let k = 0; k < 24; k++) {
            const t = performance.now(); const r = __bh.film.frame();
            while (__bh.renderer.completedFrames <= r.before && performance.now() - t < 30000) await f();
            out.push(Math.round(performance.now() - t));
          }
        } finally { __bh.film.stop(); __bh.freeze(true); }
        return out; })()`);
      const stepped = med(ms);
      await app.stepDone(`médiane ${stepped.median} ms, p95 ${stepped.p95} ms`);

      const [bs, bl, bo] = [screen, live, off].map(blocks) as Float64Array[];
      const r = {
        scene: sc.id,
        screen: [screen.width, screen.height],
        liveExport: [live.width, live.height],
        offline: { size: [off.width, off.height], spp: +st.spp.toFixed(1), done: st.done, s: offlineS, error: st.error ?? null },
        screenVsLiveExport: diff(bs!, bl!),
        screenVsOffline: diff(bs!, bo!),
        stepped,
      };
      results.push(r);
      console.log(`  RV0 ${JSON.stringify(r)}`);
      // (the board: the screen beside the player's video frame today, each 800 px wide)
      const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
      const b = Bun.spawnSync([
        ff,
        "-y",
        "-loglevel",
        "error",
        "-i",
        `${OUT}/${sc.id}-screen.png`,
        "-i",
        `${OUT}/${sc.id}-offline.png`,
        "-filter_complex",
        "[0]scale=800:-2[a];[1]scale=800:-2[b];[a][b]hstack",
        "-q:v",
        "3",
        `${BOARD}/rv0-${sc.id}.jpg`,
      ]);
      if (b.exitCode !== 0) console.log(`  (board ${sc.id}: ffmpeg ${b.stderr.toString().slice(0, 200)})`);
      await app.js(
        `(() => { document.body.classList.remove("hide-ui"); Object.assign(__bh.settings, { autoExposure: true, exposure: 0 }); __bh.forceScale?.(null); return 1; })()`,
      );
    }
    await Bun.write(`${OUT}/rv0.json`, `${JSON.stringify(results, null, 1)}\n`);
    expect(results.length).toBe(SCENES.length);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 1_200_000);
});

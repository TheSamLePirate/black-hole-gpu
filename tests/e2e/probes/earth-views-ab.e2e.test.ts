import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./../lib/app";

// The Earth's fixed views from the ground to the edge of space — one build's captures and its passes' GPU times, to be compared with
// another build's by scripts/earth-views-compare.ts (the shaders' diet, 23 Dec 2026: the same image, fewer milliseconds). No craft, no
// flight: a pose and a held clock, so two builds draw the same thing. Run on both sides of an A/B:
//   AB_ROUNDS=2 AB_E2E=tests/e2e/probes/earth-views-ab.e2e.test.ts AB_E2E_OUT_ENV=EV_OUT AB_CMD=scripts/ab-e2e.ts \
//     AB_OUT=remote-results/ev bun scripts/ab-commit.ts <rev> && bun scripts/earth-views-compare.ts remote-results/ev
// EV_POSES=a,b: those alone, in that order. EV_OUT: the folder written (default remote-results/earth-views).
// Duration: ~4 min a side on an M1 Max (the kernels compiled once, the tiles on the disk).
// Done when: every pose is drawn by the raster, captured and timed (its light probe's key and sky read back beside).

const NOON = "2026-06-21T11:00:00Z";
const POSES = [
  { name: "alps-3km", at: [45.9, 6.95], altKm: 3, off: [0, 82], date: NOON },
  // (the same in January: the season's snow from its line up, the valleys' ground bare under it)
  { name: "alps-winter", at: [45.9, 6.95], altKm: 3, off: [0, 75], date: "2026-01-15T11:00:00Z" },
  { name: "alps-11km", at: [45.9, 6.95], altKm: 11, off: [0, 84], date: NOON },
  { name: "alps-11km-dusk", at: [45.9, 6.95], altKm: 11, off: [120, 84], date: "2026-06-21T19:00:00Z" },
  { name: "alps-30km", at: [45.9, 6.95], altKm: 30, off: [0, 80], date: NOON },
  { name: "alps-60km", at: [45.9, 6.95], altKm: 60, off: [0, 75], date: NOON },
  { name: "alps-100km", at: [45.9, 6.95], altKm: 100, off: [180, 70], date: NOON },
  { name: "coast-2km", at: [43.0, 6.1], altKm: 2, off: [40, 84], date: NOON },
  // (the desert's runway at dusk: the default field of the title's free flight, earth-first-minutes's own scene)
  { name: "edwards-dusk", at: [34.9, -117.88], altKm: 0.05, off: [238, 80], date: "2026-12-24T00:50:00Z" },
  { name: "airport-1km", at: [43.64, 7.17], altKm: 1, off: [45, 60], date: NOON },
  // (inland water falling steeply — shadeWater's falls. The Rhine's at Schaffhausen, 23 m, are not steep enough to be drawn white)
  { name: "iguazu", at: [-25.7, -54.44], altKm: 1.2, off: [0, 35], date: "2026-06-21T15:30:00Z" },
  // (the same shore from 60 m: the foam, its lace and the bed seen through the water, each finer than a pixel is wide)
  { name: "coast-60m", at: [43.0, 6.1], altKm: 0.06, off: [40, 80], date: NOON },
  // (Niagara's Horseshoe Falls from downstream: the falling water of the inland rivers — shadeWater's falls)
  { name: "niagara", at: [43.094, -79.066], altKm: 0.5, off: [203, 80], date: "2026-06-21T17:00:00Z" },
  // (a dense city by its buildings, a forest by its trees: the ground's built and planted tiles)
  { name: "paris-600m", at: [48.853, 2.349], altKm: 0.6, off: [300, 70], date: NOON },
  { name: "forest-300m", at: [48.03, 7.0], altKm: 1.3, off: [20, 65], date: NOON },
  { name: "sea-11km", at: [41.5, 6.5], altKm: 11, off: [0, 84], date: NOON },
  { name: "night-11km", at: [45.4, 9.2], altKm: 11, off: [200, 82], date: "2026-06-21T23:30:00Z" },
];
// (EV_LEVERS='[["before","__bh.renderer.farGround = false"],["now","__bh.renderer.farGround = true"]]': at each pose, each lever's
// JavaScript run, its kernels waited for, its passes timed, EV_ROUNDS times over in turn — A B A B in one page, the same view, tiles
// and heat: what two builds side by side cannot give on a Mac at work. The same lever twice under two names: the witness A/A.)
// (EV_LEVERS_FILE: the same list in a file — Windows refuses a command line over 8 kB)
const LEVERS = JSON.parse(
  process.env.EV_LEVERS_FILE ? await Bun.file(process.env.EV_LEVERS_FILE).text() : (process.env.EV_LEVERS ?? "[]"),
) as [string, string][];
const ROUNDS = Number(process.env.EV_ROUNDS ?? 3);
// (EV_RATIO 1.4: more pixels, both sides over the screen's refresh — at 1 an M1 Max holds its 60 Hz over the Alps: the frame waits there,
// the GPU clocks down and the gain hides; 23 Dec 2026)
const RATIO = Number(process.env.EV_RATIO ?? 1);
const only = process.env.EV_POSES?.split(",");
const OUT = process.env.EV_OUT ?? "remote-results/earth-views";
// (EV_FLY=1: each pose flown from the F-35's cockpit, frozen — the same place and height, heading off[0] —, the image at the game's own
// 75 % of the canvas: what the player pays, the craft's passes with it — __bh.renderer.debugSkipShip, ship.debugSkip to cut them)
const FLY = process.env.EV_FLY === "1";
// (EV_GAME=1, with EV_FLY: the player's own setting — the Game quality, its budget and its cap, the blocks and the scale governed —,
// each lever then held 5 s for the governors to settle)
const GAME = process.env.EV_GAME === "1";
// (EV_SCALE=1, with EV_FLY without EV_GAME: the image's scale, 0.75 by default — more pixels, the frame over the screen's 16.7 ms, where
// what a cut gives back is seen whole)
const SCALE = Number(process.env.EV_SCALE ?? 0.75);
// (EV_FPS=60: the images a second capped — 0, none, by default. On louis-pc: uncapped at 144 Hz its processor stood at 97 °C, 23 Dec
// 2026; the passes' times are read as well, the whole frame's no longer)
const FPS = Number(process.env.EV_FPS ?? 0);
// (EV_COST=1,5,15: after the levers, each of these cost views — renderer.costView: the rays' work by kind — captured, a kernel each, and
// its counts read where it has some — 14, 15)
const COST = (process.env.EV_COST ?? "").split(",").filter(Boolean).map(Number);
// (EV_HOLD=35, with EV_FPS=30: each lever then held so many seconds, its span kept in the row (`held`) — for the chip's own counters over it,
// scripts/thermal.ts's history: busy × clock ÷ the images a second, the GPU's cycles an image. Capped, the chip slows its clock to the work
// left: with the ground cut, the other passes last twice as long, and milliseconds compare nothing; 24 Dec 2026)
const HOLD = Number(process.env.EV_HOLD ?? 0);
// (EV_COOL=40: so many seconds at one image a second before each lever — the chip rested, its clock at the top again: an M1 Max drawing
// without a pause slows down within one to four minutes, and the levers after that read the heat; 24 Dec 2026)
const COOL = Number(process.env.EV_COOL ?? 0);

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
    app = await App.boot({
      hash: FLY ? "scene=game:artemis" : `scene=${encodeURIComponent("Earth: the Blue Marble")}`,
      width: FLY ? 1600 : 1440,
      height: FLY ? 1000 : 900,
      tiles: true,
    });
    if (FLY) {
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, showFps: false, autosave: false, f35AutoProtect: true, f35Invulnerable: true }); return 1; })()`,
      );
      // (a cold profile on Windows: the scene's kernels still compiling hold the change of craft for minutes)
      await app.waitFor(`__bh.fleet.active === "f35"`, 300_000);
    }
    await app.js(
      `(() => { window.__t = true; const tick = () => { if (!window.__t) return; __bh.touch(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`,
    );
    for (const pose of only ? only.map((n) => POSES.find((p) => p.name === n)!) : POSES) {
      await app.js(`(() => { __bh.game.setDate(${JSON.stringify(pose.date)});
        __bh.presets["EV"] = {...__bh.presets["Earth: the Blue Marble"], animate:false, ship:false, time:__bh.sim.time, earthClouds:0.25,
          dynamicResolution:false, realtimeSubsampling:4, pixelRatio:${RATIO}, fpsCap:${FPS}, targetSpp:0, traffic:false, earthPipeline:"raster", earthSurface:"satellite",
          pose:{body:"earth", at:${JSON.stringify(pose.at)}, altKm:${pose.altKm}, look:"earth", off:${JSON.stringify(pose.off)}}};
        if (!${FLY}) { __bh.preset("EV"); __bh.resize(); return true; }
        __bh.freeze(false); __bh.game.quality("realtime"); __bh.game.set("weather", "fair"); __bh.game.set("earthClouds", 0.25);
        Object.assign(__bh.settings, { dynamicResolution: false, animate: true, targetSpp: 0, fpsCap: ${FPS}, earthPipeline: "raster",
          earthSurface: "satellite", shipMount: "cockpit" });
        __bh.game.flyAt(${pose.at[0]}, ${pose.at[1]}, ${pose.altKm * 1000}, ${pose.off[0]}, 200);
        if (${GAME}) { __bh.game.quality("game"); Object.assign(__bh.settings, { fpsCap: ${FPS}, dynamicResolution: true, realtimeSubsampling: "auto" }); }
        else __bh.forceScale(${SCALE});
        __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return true; })()`);
      await app.waitFor("__bh.renderer.variantReady && __bh.renderer.compilesPending === 0", 600_000);
      const settled = await app.js<boolean>(`(async () => { const r = __bh.renderer, t0 = performance.now(); let calm = 0;
        while (performance.now() - t0 < 60000) { const ok = r.earthTiles.pending === 0 && r.compilesPending === 0; calm = ok ? calm || performance.now() : 0;
          if (calm && performance.now() - calm > 4000) return true; await new Promise((q) => requestAnimationFrame(q)); } return false; })()`);
      const w = await app.js<number>("__bh.renderer.completedFrames");
      await app.waitFor(`__bh.renderer.completedFrames >= ${w + 60}`, 60_000);
      await app.shot(`${OUT}/${pose.name}.png`);
      type Timed = { passes: Record<string, number>; n: number; pipe: string; key: number };
      const time = (frames: number) =>
        app.js<Timed>(`(async () => {
        const r = __bh.renderer, p = r.prof, frame = () => new Promise((q) => requestAnimationFrame(q));
        p.enabled = true; p.every = 1; p.reset(); const got = {}; let seen = p.frames, n = 0; const t0 = performance.now();
        while (n < ${frames} && performance.now() - t0 < 15000) { await frame(); if (p.frames === seen) continue; seen = p.frames; n++;
          for (const x of p.table()) (got[x.label] ??= []).push(x.last); }
        p.enabled = false; p.every = 8;
        const med = (a) => { const b = [...a].sort((x, y) => x - y); return +(b[b.length >> 1] ?? 0).toFixed(3); };
        return { passes: Object.fromEntries(Object.entries(got).map(([k, v]) => [k, med(v)])), n, pipe: r.earthPipelineNow(__bh.settings), key: r.featureKey }; })()`);
      // (the whole frame's GPU time, the profiler off: the sum of the passes counts twice what overlaps — a render pass beside a compute
      // one — on an Apple GPU)
      const frameGpu = () =>
        app.js<number>(`(async () => { const r = __bh.renderer, g = []; let done = r.completedFrames; const t0 = performance.now();
        while (g.length < 120 && performance.now() - t0 < 15000) { await new Promise((q) => requestAnimationFrame(q));
          if (r.completedFrames !== done) { done = r.completedFrames; g.push(r.completedDurations[r.completedDurations.length - 1]); } }
        g.sort((a, b) => a - b); return +(g[g.length >> 1] ?? 0).toFixed(2); })()`);
      const gpu = await frameGpu();
      const m = await time(90);
      const frames: Record<string, number[]> = {};
      const levers: Record<string, Record<string, number>[]> = {};
      const tiles: Record<string, unknown> = {};
      const held: Record<string, { from: string; to: string; frames: number }[]> = {};
      // (what each lever really drew — the ground's shading rate, the image's height —: with EV_GAME the governors choose them)
      const drawn: Record<string, string[]> = {};
      for (let round = 0; LEVERS.length && round < ROUNDS; round++)
        for (const [name, js] of round % 2 ? [...LEVERS].reverse() : LEVERS) {
          if (COOL) {
            await app.js("__bh.settings.fpsCap = 1");
            await Bun.sleep(COOL * 1000);
            await app.js(`__bh.settings.fpsCap = ${FPS}`);
          }
          await app.js(`(() => { ${js}; return true; })()`);
          await app.waitFor("__bh.renderer.variantReady && __bh.renderer.compilesPending === 0", 600_000);
          const at = await app.js<number>("__bh.renderer.completedFrames");
          await app.waitFor(`__bh.renderer.completedFrames >= ${at + 40}`, 60_000);
          if (GAME) await Bun.sleep(5000);
          (frames[name] ??= []).push(await frameGpu());
          (levers[name] ??= []).push((await time(60)).passes);
          (drawn[name] ??= []).push(await app.js<string>(`"1/" + __bh.renderer.rasterRateNow + " " + __bh.renderer.liveHeight + "p"`));
          if (HOLD) {
            const from = new Date().toISOString();
            const f0 = await app.js<number>("__bh.renderer.completedFrames");
            await Bun.sleep(HOLD * 1000);
            const frames = (await app.js<number>("__bh.renderer.completedFrames")) - f0;
            (held[name] ??= []).push({ from, to: new Date().toISOString(), frames });
          }
          if (round === 0) await app.shot(`${OUT}/${pose.name}-${name}.png`);
          // (the ground's tiles by kernel — system/lite-tiles.ts —: the lever seen to act)
          // (and the sky's rays, one a block of so many pixels a side)
          if (round === 0)
            tiles[name] = await app.js(
              "({ block: __bh.renderer.realtimeBlockNow, size: [__bh.renderer.live.width, __bh.renderer.live.height], lite: __bh.renderer.liteTileCounts ? __bh.renderer.liteTileCounts() : null })",
            );
        }
      const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
      for (const [name, runs] of Object.entries(levers)) {
        const labels = [...new Set(runs.flatMap((r) => Object.keys(r)))].filter((l) => l !== "display");
        const by = labels.map((l) => [l, mid(runs.map((r) => r[l] ?? 0))] as const).sort((x, y) => y[1] - x[1]);
        console.log(
          `    ${name}: frame ${mid(frames[name]!).toFixed(2)} (${frames[name]!.join(" ")}) · ${by
            .slice(0, 9)
            .map(([l, v]) => `${l} ${v.toFixed(2)}`)
            .join(" · ")}`,
        );
      }
      // (the display's pass left out: its time is the wait for the screen's image, 16–23 ms on an M1 Max, not work)
      const total = Object.entries(m.passes).reduce((a, [k, v]) => a + (k === "display" ? 0 : v), 0);
      console.log(
        `  ${pose.name}: frame ${gpu} ms on the GPU, ${total.toFixed(2)} ms of passes (${m.n} frames), trace ${m.passes.trace ?? 0}, ${m.pipe}${settled ? "" : " (tiles still arriving)"}`,
      );
      // (the craft's key light and the sky's light at the camera, read back: the light probe's two outputs, compared number by number)
      const light = await app.js(
        `(async () => { const r = __bh.renderer; return { key: await r.readShipKey(), sky: await r.readShipSky() }; })()`,
      );
      if (LEVERS.length) console.log(`    tiles ${JSON.stringify(tiles)}`);
      // (what the sky's rays depend on: the discs over it, its refraction, the interleaving, the target's size)
      console.log(
        `    state ${await app.js(`(() => { const r = __bh.renderer, t = r.live; return JSON.stringify({ discs: r.discsDrawn, skyDiscs: r.skyDiscs,
        still: r.discsStill, prefr: r.prefrNow, mirage: r.mirageNow, stars: r.starsRasterNow, clouds: r.cloudPassDrawn, sub: __bh.settings.realtimeSubsampling,
        size: [t.width, t.height], phase: r.lastPhase }); })()`)}`,
      );
      for (const v of COST) {
        await app.js(`(() => { __bh.renderer.costView = ${v}; __bh.touch(); return 1; })()`);
        await Bun.sleep(500);
        await app.waitFor("__bh.renderer.variantReady && __bh.renderer.compilesPending === 0", 600_000);
        const at = await app.js<number>("__bh.renderer.completedFrames");
        await app.waitFor(`__bh.renderer.completedFrames >= ${at + 90}`, 60_000);
        await app.shot(`${OUT}/${pose.name}-cost${v}.png`);
        console.log(`    cost ${v}: ${JSON.stringify(await app.js("__bh.renderer.costStats()"))}`);
      }
      if (COST.length) await app.js("(() => { __bh.renderer.costView = 0; return 1; })()");
      rows.push({ pose: pose.name, settled, gpu, total: +total.toFixed(3), ...m, light, levers, frames, tiles, held, drawn });
      expect(m.pipe).toBe("raster");
      expect(m.n).toBeGreaterThanOrEqual(30);
    }
    // (an hour: seven levers over three poses took more than 25 min)
  }, 3_600_000);
});

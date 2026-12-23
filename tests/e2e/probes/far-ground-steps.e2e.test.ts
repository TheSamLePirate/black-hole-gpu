import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./../lib/app";
import { fromPixels, flip } from "./../lib/image-quality";
import { readPng } from "./../lib/png";

// (a measure) Does the far ground swim? The ground past the terrain cache's rings is a grid about the camera (terrain-raster.ts farVs,
// 23 Dec 2026): its nodes move with it, so its relief could crawl along the horizon as a craft flies. The camera stepped FS_STEP m at a
// time, FS_N times, each pose settled; ꟻLIP between neighbouring steps in the band about the horizon — the grid against main's own rays
// (renderer.farGround off, as before), which march the relief itself: the witness of what the parallax alone changes.
// FS_KM the height (11), FS_STEP (40), FS_N (10), FS_OUT the folder. Duration: ~3 min.
// Done when: both ways are drawn at every step; the grid's steps differ no more than the rays' by over a tenth.
const KM = Number(process.env.FS_KM ?? 11);
const STEP = Number(process.env.FS_STEP ?? 40);
const N = Number(process.env.FS_N ?? 10);
const OUT = process.env.FS_OUT ?? "remote-results/far-steps";
const WAYS = [
  ["grid", "__bh.renderer.farGround = true; __bh.renderer.discsInMain = true; __bh.renderer.tune = {}"],
  ["rays", "__bh.renderer.farGround = false; __bh.renderer.discsInMain = false; __bh.renderer.tune = {TUNE_LITE_HALF_TILES: 0}"],
] as const;

describe.skipIf(!E2E)("the far ground stepped", () => {
  let app: App;
  afterAll(() => {
    app?.close();
    stopServer();
  });
  test("the steps' differences about the horizon", async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, width: 1440, height: 900, tiles: true });
    await app.js(
      `(() => { window.__t = true; const tick = () => { if (!window.__t) return; __bh.touch(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`,
    );
    const mean: Record<string, number> = {};
    const shots: Record<string, string[]> = { grid: [], rays: [] };
    for (let i = 0; i < N; i++) {
      await app.js(`(() => { __bh.game.setDate("2026-06-21T11:00:00Z");
          __bh.presets["FS"] = {...__bh.presets["Earth: the Blue Marble"], animate:false, ship:false, time:__bh.sim.time, earthClouds:0,
            dynamicResolution:false, realtimeSubsampling:4, pixelRatio:1, fpsCap:0, targetSpp:0, traffic:false, earthPipeline:"raster", earthSurface:"satellite",
            pose:{body:"earth", at:[${45.9 + (i * STEP) / 111_200}, 6.95], altKm:${KM}, look:"earth", off:[0, 84]}};
          __bh.preset("FS"); __bh.resize(); document.body.classList.add("hide-ui"); return true; })()`);
      // (the tiles: 15 s at most, what is left said — both ways are then drawn over the same ones)
      await app.waitFor("__bh.renderer.earthTiles.pending === 0", 15_000).catch(() => null);
      const why = await app.js<string[]>("__bh.renderer.earthTiles.pendingWhy(3)");
      if (why.length) console.log(`  step ${i}: tiles still pending — ${why.join(" · ")}`);
      for (const [way, js] of i % 2 ? [...WAYS].reverse() : WAYS) {
        await app.js(`(() => { ${js}; return true; })()`);
        await app.waitFor("__bh.renderer.variantReady && __bh.renderer.compilesPending === 0", 180_000);
        const at = await app.js<number>("__bh.renderer.completedFrames");
        await app.waitFor(`__bh.renderer.completedFrames >= ${at + 60}`, 30_000);
        const file = `${OUT}/${way}-${i}.png`;
        await app.shot(file);
        shots[way]!.push(file);
      }
    }
    for (const [way] of WAYS) {
      const im = await Promise.all(shots[way]!.map(async (f) => readPng(new Uint8Array(await Bun.file(f).arrayBuffer()))));
      const band = im.map((p) => fromPixels(p, [0, 80, p.width, p.height - 120]));
      const d = band.slice(1).map((b, i) => flip(band[i]!, b).mean);
      mean[way] = d.reduce((a, b) => a + b, 0) / d.length;
      console.log(`  ${way}: ꟻLIP between steps ${d.map((x) => x.toFixed(4)).join(" ")} · mean ${mean[way]!.toFixed(4)}`);
    }
    await Bun.write(`${OUT}/steps.json`, JSON.stringify({ km: KM, step: STEP, mean }, null, 1));
    expect(mean.grid!).toBeLessThan(mean.rays! * 1.1);
  }, 900_000);
});

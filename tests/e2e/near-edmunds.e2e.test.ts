// contract — Edmunds's sea at its five shores (docs/PLAN-MER-EDMUNDS-AAA.md; the shores: docs/ETUDE-MER-EDMUNDS.md §2), the Almanarre's views:
// the edge, the breakers, 40 m up. Each seen as the player sees it, its frame's GPU time read.
// What a pass teaches: the views are Edmunds's, drawn, no GPU error. For now a record of the sea as it was before the near sea came there (ME0).
// Duration: ~2 min. EDM_SHORES=a,b: these alone; EDM_OUT: where the images go.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { passesJs } from "./lib/bridge-views";

afterAll(stopServer);
const OUT = process.env.EDM_OUT ?? "remote-results/near-edmunds";
const R = 6371e3,
  D = Math.PI / 180;
/** lat, lon of the water's edge, the way to the water [°] */
const SHORES: Record<string, readonly [number, number, number]> = {
  a: [2.5, 136.98103, 225],
  b: [0, 195.703053, 90],
  c: [20, 211.337921, 112.5],
  d: [10, 210.27922, 225],
  e: [20, 207.252704, 112.5],
  // (a true sea's beach, the swell come full on it, proposed to Sam on 30 Dec 2026; asked by its name)
  f: [35.34287, 158.99147, 317.5],
};
/** metres out to the water, height over the sea or the ground, turned from the water's way, pitch [°] */
const VIEWS: Record<string, readonly [number, number, number, number]> = {
  edge: [-3, 2.8, 22, -9],
  breakers: [34, 1.6, 60, -1],
  up: [-25, 40, 15, -26],
};
/** EDM_PASSES=1: each view's cost by pass too */
const PASSES = process.env.EDM_PASSES === "1";
/** EDM_AB=1024: the frame with these parts cut or put back, and without, twice each */
const AB = Number(process.env.EDM_AB ?? 0);

const wanted = (process.env.EDM_SHORES ?? "a,b,c,d,e").split(",");

test.skipIf(!E2E)(
  "Edmunds's shores, seen",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1440, height: 810, hash: `scene=${encodeURIComponent("Edmunds: the turquoise coast")}` });
    try {
      await app.js(
        `(Object.assign(__bh.settings, { ship: false, traffic: false, autosave: false, sound: false, animate: true, dynamicResolution: false }), __bh.renderer.debugSkipShip = true, document.body.classList.add("hide-ui"), __bh.refresh(), 1)`,
      );
      const cost = () =>
        app.js<{
          ms: number;
          near: string;
          errors: number;
        }>(`(async () => { const r = __bh.renderer, g = [], t0 = performance.now(); let seen = r.completedFrames;
            while (performance.now() - t0 < 2500) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); if (r.completedFrames !== seen) { seen = r.completedFrames; g.push(r.lastGpuMs ?? 0); } }
            g.sort((a, b) => a - b); return { ms: +(g[g.length >> 1] ?? 0).toFixed(1), near: r.nearSea?.state ?? "none", errors: r.gpuErrors }; })()`);
      for (const name of wanted) {
        const [lat, lon, to] = SHORES[name]!;
        for (const [view, [out, up, turn, pitch]] of Object.entries(VIEWS)) {
          const la = lat + (out * Math.cos(to * D)) / R / D,
            lo = lon + (out * Math.sin(to * D)) / (R * Math.cos(lat * D)) / D;
          const ground = Math.max(0, await app.js<number>(`__bh.relief("edmunds", ${la}, ${lo})`));
          await app.js(`(__bh.film.eye(${la}, ${lo}, ${ground + up}, ${(to + turn) % 360}, ${pitch}, 55, 0, "edmunds"), __bh.touch(), 1)`);
          await app.waitFor(
            `(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending && !__bh.renderer.edmundsForest?.preparing && !__bh.renderer.edmundsClouds?.preparing)`,
            90_000,
          );
          // (the near sea still answers for the shore left: the frames that take it to this one)
          await Bun.sleep(1500);
          await app
            .waitFor(`(__bh.touch(), __bh.renderer.nearSea?.state === "drawn" && __bh.renderer.nearSea.settled)`, 45_000)
            .catch(async (e) =>
              console.log(String(e).slice(0, 120), await app.js("JSON.stringify(__bh.renderer.nearSea?.stats?.() ?? null)")),
            );
          await Bun.sleep(4000);
          const got = await cost();
          await app.shot(`${OUT}/${name}-${view}.png`);
          console.log(name, view, JSON.stringify({ ground: +ground.toFixed(2), ...got }));
          expect(got.errors).toBe(0);
          // (the sky it mirrors is the one that is seen: 6 to 136 times darker while the light probe had none of this world's air, 30 Dec 2026)
          const [seen, own, share] = await app.js<[number, number, number]>("__bh.renderer.nearSea.skies");
          if (share > 0.1) {
            expect(own / seen).toBeGreaterThan(0.6);
            expect(own / seen).toBeLessThan(1.7);
          }
          // (EDM_AB: a cut's word — renderer.liteSkip — put on, off, on again: its cost twice, the noise beside it)
          if (AB) {
            const ms: number[] = [];
            for (const bits of [AB, 0, AB, 0]) {
              await app.js(`(__bh.renderer.liteSkip = ${bits}, 1)`);
              await Bun.sleep(700);
              ms.push((await cost()).ms);
            }
            console.log("  ab", name, view, `with ${ms[0]} ${ms[2]} · without ${ms[1]} ${ms[3]}`);
          }
          if (PASSES) console.log("  passes", name, view, JSON.stringify(await app.js(passesJs(24))));
        }
      }
    } finally {
      app.close();
    }
  },
  400_000,
);

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// A launch seen over the sea, 1.7 km off (PLAN-NAVETTE N23) — class: contract. The flames mirrored in the very waves drawn (trace.wgsl
// seaFacet, launch-fx.wgsl flamesOnWater): a path of light under the vehicle, broken by them — a smooth beam laid on the water before 26 Dec
// 2026: its roughness 0.001 to 0.027, now over 0.05 —; and the horizon clean: no blocks of sky lit as ground over the trees (the occlusion
// depth, post.wgsl ofRaster: steps of 5.7 and 12.3 of 255 at dusk before, under 1 now). By day, at dusk, by night; T+2 s, the flames
// still in their trench, and T+9. LS_OUT (remote-results/launch-sea).
// Duration: ~40 s on the M1 Max.
const OUT = process.env.LS_OUT ?? "remote-results/launch-sea";
const AT = [
  ["jour", "2026-06-21T14:30:00Z"],
  ["crépuscule", "2026-06-22T00:45:00Z"],
  ["nuit", "2026-06-22T04:00:00Z"],
] as const;

describe.skipIf(!E2E)("a launch over the sea", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      ...{ lang: "fr", width: 1440, height: 810, tiles: true },
    });
    app.steps(AT.map(([n]) => n));
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      90_000,
    );
    await app.settled(60_000).catch(() => {});
    await app.waitFor(`__bh.renderer.launchFxRenderer?.ready`, 30_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  const mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / v.length;
  const read = async (file: string) => {
    const P = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
    const at = (x: number, y: number) => {
      const i = P.channels * (Math.floor(y) * P.width + Math.floor(x));
      return 0.299 * P.data[i]! + 0.587 * P.data[i + 1]! + 0.114 * P.data[i + 2]!;
    };
    const box = (x0: number, x1: number, y0: number, y1: number) => {
      const v: number[] = [];
      for (let y = y0 * P.height; y < y1 * P.height; y += 2) for (let x = x0 * P.width; x < x1 * P.width; x += 3) v.push(at(x, y));
      return mean(v);
    };
    // (the sky just over the trees, column by column)
    const sky = Array.from({ length: 55 }, (_, k) => box(0.006 + 0.007 * k, 0.013 + 0.007 * k, 0.507, 0.52));
    const steps = Math.max(...sky.slice(1).map((x, k) => Math.abs(x - sky[k]!)));
    // (the path, row by row, against its own running mean)
    const rows: number[] = [];
    for (let y = Math.ceil(0.62 * P.height); y < 0.8 * P.height; y++) rows.push(box(0.495, 0.505, y / P.height, (y + 1) / P.height));
    const rough = mean(rows.map((x, k) => Math.abs(x - mean(rows.slice(Math.max(0, k - 12), k + 13))))) / Math.max(mean(rows), 1);
    return { steps, path: mean(rows), aside: box(0.3, 0.36, 0.62, 0.8), rough };
  };

  for (const [name, date] of AT)
    test(`${name}: the path of light broken by the waves, a clean horizon`, async () => {
      await app.step(name);
      await app.js(`(() => { const c = __bh.camera; __bh.freeze(true); __bh.game.setDate("${date}"); c.padPlace("lc39a");
        Object.assign(__bh.settings, { dynamicResolution: false, shipMount: "free", weather: "clear" });
        c.pads.eye = { from: [1250, 1150, 6], at: [0, 0, 70] }; __bh.step(1 / 30); __bh.game.pad("start", { from: 31 }); __bh.refresh();
        document.body.classList.add("hide-ui"); return 1; })()`);
      for (const t of [2, 9]) {
        await app.js(`(async () => { const c = __bh.camera, T = () => c.ascent ? c.ascent.t : (c.pads.count?.t ?? -99);
          for (let k = 0; T() < ${t} && k < 3000; k++) { __bh.step(1 / 30); if (T() > -8 && k % 2 === 0) await new Promise(requestAnimationFrame); } return 1; })()`);
        await app.settled(30_000).catch(() => {});
        await Bun.sleep(1200);
        await app.shot(`${OUT}/${name}-${t}.png`);
        const n = await read(`${OUT}/${name}-${t}.png`);
        console.log(
          `    ${name}, T+${t} : ciel au ras des arbres ${n.steps.toFixed(1)} · reflet ${n.path.toFixed(0)} contre ${n.aside.toFixed(0)} à côté · brisé ${n.rough.toFixed(3)}`,
        );
        expect(n.steps).toBeLessThan(3);
        if (t === 9 || name !== "jour") {
          expect(n.path).toBeGreaterThan(n.aside + 10);
          expect(n.rough).toBeGreaterThan(0.04);
        }
      }
      expect(app.cdp.errors).toEqual([]);
    }, 90_000);
});

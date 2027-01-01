// probe-perf — what the land behind a shore's triangle costs (trace.wgsl shoreBehind): the whole image's time with the ground's kernels as they are and
// with the same kernels without the rule, exchanged in one page (lib/kernel-swap.ts) over frozen views, turn about in short blocks; the kernels as
// they are compiled a second time are the A/A. Views: a shore, the near sea off and on; the open sea and a mountain, no shore.
// The witness: the ground's shadows left out (liteSkip 4) must be seen, and the two kernels' images must differ at the shore.
// What a pass teaches: the method sees (witness), the exchange acts; the figures are read — the difference, the A/A, their standard errors.
// Duration: ~5 min.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { SWAP } from "../lib/kernel-swap";
import { readPng } from "../lib/png";

afterAll(stopServer);
const OUT = process.env.COST_OUT ?? "remote-results/shore-slope-cost";
const VIEWS: Record<string, readonly [number, number, number, number, number, number, string]> = {
  "rivage, mer proche éteinte": [37.8235, -122.468, 24, 290, -1, 24, "off"],
  "rivage, mer proche allumée": [37.8235, -122.468, 24, 290, -1, 24, "medium"],
  "large, sans rivage": [37.77, -122.62, 24, 290, -8, 40, "off"],
  "montagne, sans mer": [45.9, 6.82, 2600, 120, -12, 50, "off"],
};
const WAYS = ["new", "old", "same", "shadows"] as const;
const ROUNDS = Number(process.env.COST_ROUNDS ?? 14);
/** page code: the image's time over some 0.55 s of a way, its first images left out */
const BLOCK = (way: string) => `(async () => { const r = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q));
  __swap("${way === "shadows" ? "new" : way}"); r.liteSkip = ${way === "shadows" ? 4 : 0};
  for (const t = performance.now(); performance.now() - t < 170; ) { __bh.touch(); await f(); }
  const n0 = r.completedFrames, t0 = r.lastDoneAt; let n = n0, t1 = t0;
  for (const t = performance.now(); performance.now() - t < 550; ) { __bh.touch(); await f(); if (r.completedFrames !== n) { n = r.completedFrames; t1 = r.lastDoneAt; } }
  return (t1 - t0) / Math.max(n - n0, 1); })()`;
const thermal = async () =>
  (await new Response(Bun.spawn(["bun", "scripts/thermal.ts"], { stdout: "pipe" }).stdout).text()).split("\n")[0]!;
/** the mean of the differences of a round, and its standard error */
const paired = (a: number[], b: number[]) => {
  const d = a.map((v, i) => v - b[i]!),
    m = d.reduce((s, v) => s + v, 0) / d.length;
  return [m, Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / (d.length * (d.length - 1)))].map((v) => +v.toFixed(3));
};

test.skipIf(!E2E)(
  "the cost of a shore's slopes, two kernels in one page",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true, initScript: SWAP });
    try {
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, earthPipeline: "raster", fpsCap: 120 });
        __bh.renderer.debugSkipShip = true; document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3.5, to: 0.5 }, swell: { hs: 0.8, tp: 8, to: 0.5 }, source: "marine" }; return 1; })()`);
      const wrong: string[] = [];
      for (const [name, [lat, lon, h, heading, pitch, fov, near]] of Object.entries(VIEWS)) {
        await app.js(`(async () => { __swap("new"); __bh.game.setDate(new Date(Date.UTC(2026, 6, 10, 10) - ${(lon / 15) * 3_600_000}).toISOString()); __bh.settings.nearSea = "${near}"; __bh.settings.animate = true;
          __bh.viewAt(${lat}, ${lon}, { altM: ${h} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} });
          for (const t = performance.now(); performance.now() - t < 2000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
        await app.dataSettled(name, { maxMs: 40_000 }).catch((e) => console.log(`  ${String(e).slice(0, 140)}`));
        if (near !== "off")
          await app
            .waitFor("(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.settled)", 30_000)
            .catch(() => console.log("  the near sea still reading"));
        await app.js("(__bh.settings.animate = false, __bh.refresh(), 1)");
        const kernels = await app.js<string[]>("__swapReady()");
        if (!kernels.length) throw new Error(`${name}: no kernel of the ground ran`);
        const shots: Record<string, Uint8Array> = {};
        for (const way of ["new", "old", "same"]) {
          await app.js(`(__swap("${way}"), __bh.refresh(), 1)`);
          await Bun.sleep(900);
          await app.shot(`${OUT}/${way}.png`);
          shots[way] = readPng(new Uint8Array(await Bun.file(`${OUT}/${way}.png`).arrayBuffer())).data;
        }
        const apart = (a: Uint8Array, b: Uint8Array) => a.reduce((s, v, i) => s + (Math.abs(v - b[i]!) > 40 ? 1 : 0), 0);
        const heat = await thermal();
        const ms: Record<string, number[]> = Object.fromEntries(WAYS.map((w) => [w, []]));
        // (each round its own order: what a way leaves to the next falls on each in turn)
        for (let k = 0; k < ROUNDS; k++)
          for (let i = 0; i < WAYS.length; i++) {
            const way = WAYS[((k & 4 ? WAYS.length - 1 - i : i) + k) % WAYS.length]!;
            ms[way]!.push(await app.js<number>(BLOCK(way)));
          }
        await app.js(`(__swap("new"), (__bh.renderer.liteSkip = 0), 1)`);
        const mean = ms.new!.reduce((s, v) => s + v, 0) / ROUNDS;
        console.log(
          `  COUT ${name} : ${mean.toFixed(2)} ms ; nouveau − ancien ${paired(ms.new!, ms.old!).join(" ± ")} ; A/A ${paired(ms.new!, ms.same!).join(" ± ")} ; témoin sans ombres ${paired(ms.shadows!, ms.new!).join(" ± ")} ; images ${apart(shots.new!, shots.old!)} contre ${apart(shots.new!, shots.same!)} (A/A) ; ${kernels.join(", ")} ; ${heat.replace(/\s+/g, " ").slice(0, 70)}`,
        );
        if (name.startsWith("rivage") && !(apart(shots.new!, shots.old!) > 3 * apart(shots.new!, shots.same!) + 300))
          wrong.push(`${name}: the exchange changes nothing`);
        if (name.startsWith("montagne") && !(paired(ms.shadows!, ms.new!)[0]! < -0.3)) wrong.push("the witness is not seen");
      }
      expect(wrong).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  540_000,
);

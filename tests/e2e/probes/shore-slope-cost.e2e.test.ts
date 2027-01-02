// probe-perf — what the land behind a shore's triangle costs (trace.wgsl shoreBehind): the whole image's time with the ground's kernels as they are and
// with the same kernels without the rule, exchanged in one page (lib/kernel-swap.ts) over frozen views, turn about in short blocks; the kernels as
// they are compiled a second time are the A/A. Views: a mountain and the open sea, no shore; a shore, the near sea on, then off.
// The witness: the rule's walk done four times by every pixel must be seen on each view, and the two kernels' images must differ at the shore.
// The image is the player's: the whole screen at their default ratio, 1.25 (the harness' page has 1), its size in each line.
// A view is measured only with its data in, and from a GPU under COST_COOL °C (no image drawn meanwhile); refused if the machine leaves « Nominal ».
// COST_REST=1: the pause alone, on the first view, no figure of cost: after 40 s the GPU is idle and cooler, then the witness is seen.
// What a pass teaches: the method sees (witness), the exchange acts; the figures are read — the difference, the A/A, their standard errors.
// Duration: ~5 min.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { PRESSURES, thermalNow, thermalWindow } from "../../../scripts/lib/thermal";
import { App, E2E, stopServer } from "../lib/app";
import { REST, SWAP } from "../lib/kernel-swap";
import { readPng } from "../lib/png";

afterAll(stopServer);
const OUT = process.env.COST_OUT ?? "remote-results/shore-slope-cost";
const VIEWS: Record<string, readonly [number, number, number, number, number, number, string]> = {
  "montagne, sans mer": [45.9, 6.82, 2600, 120, -12, 50, "off"],
  "large, sans rivage": [42.8, 6.3, 300, 180, -20, 40, "off"],
  "rivage, mer proche allumée": [37.8235, -122.468, 24, 290, -1, 24, "medium"],
  "rivage, mer proche éteinte": [37.8235, -122.468, 24, 290, -1, 24, "off"],
};
/** the views asked for, by the start of their names, semicolons between: COST_VIEWS="montagne;large" */
const ASKED = (process.env.COST_VIEWS ?? "").split(";").filter(Boolean);
const WAYS = ["new", "old", "same", "more"] as const;
const ROUNDS = Number(process.env.COST_ROUNDS ?? 20);
const COOL = Number(process.env.COST_COOL ?? 60);
const WAIT = Number(process.env.COST_WAIT ?? 150);
/** page code: the image's time over some 0.55 s of a way, its first images left out */
const BLOCK = (way: string) => `(async () => { const r = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q));
  __swap("${way}");
  for (const t = performance.now(); performance.now() - t < 170; ) { __bh.touch(); await f(); }
  const n0 = r.completedFrames, t0 = r.lastDoneAt; let n = n0, t1 = t0;
  for (const t = performance.now(); performance.now() - t < 550; ) { __bh.touch(); await f(); if (r.completedFrames !== n) { n = r.completedFrames; t1 = r.lastDoneAt; } }
  return (t1 - t0) / Math.max(n - n0, 1); })()`;
/** the GPU under `c` degrees and the machine « Nominal », or what it was after `s` seconds; no thermal service: not waited */
const cooled = async (c: number, s: number) => {
  const t0 = Date.now();
  for (;;) {
    const b = thermalNow();
    const ok = !b || ((b.gpuTempC ?? 0) < c && (b.pressure ?? "Nominal") === "Nominal");
    if (ok || Date.now() - t0 > s * 1000) {
      console.log(`  … ${Math.round((Date.now() - t0) / 1000)} s to cool: GPU ${b?.gpuTempC} °C, CPU ${b?.cpuTempC} °C, ${b?.pressure}`);
      return ok;
    }
    await Bun.sleep(2000);
  }
};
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
    const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true, initScript: `${REST};${SWAP}` });
    try {
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, pixelRatio: 1.25, animate: true, earthPipeline: "raster", fpsCap: 120 });
        __bh.renderer.debugSkipShip = true; document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3.5, to: 0.5 }, swell: { hs: 0.8, tp: 8, to: 0.5 }, source: "marine" }; return 1; })()`);
      const wrong: string[] = [];
      for (const [name, [lat, lon, h, heading, pitch, fov, near]] of Object.entries(VIEWS)) {
        if (ASKED.length && !ASKED.some((a) => name.startsWith(a))) continue;
        // (few images a second while the place loads: the machine kept cool)
        await app.js(`(async () => { __rest(false); __bh.settings.fpsCap = 30; __swap("new"); __bh.game.setDate(new Date(Date.UTC(2026, 6, 10, 10) - ${(lon / 15) * 3_600_000}).toISOString()); __bh.settings.nearSea = "${near}"; __bh.settings.animate = true;
          __bh.viewAt(${lat}, ${lon}, { altM: ${h} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} });
          for (const t = performance.now(); performance.now() - t < 2000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
        const late = await app.dataSettled(name, { maxMs: 90_000 }).then(
          () => "",
          (e) => String(e).slice(0, 140),
        );
        if (late) {
          wrong.push(`${name}: not measured, ${late}`);
          continue;
        }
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
        const size = await app.js<string>("((c) => c.width + '×' + c.height)(__bh.renderer.canvas ?? document.querySelector('canvas'))");
        await app.js("__rest(true)");
        if (process.env.COST_REST) {
          const hot = thermalNow();
          await Bun.sleep(40_000);
          const b = thermalNow();
          console.log(
            `  PAUSE ${name} : GPU ${hot?.gpuBusyPct} → ${b?.gpuBusyPct} %, ${hot?.gpuTempC} → ${b?.gpuTempC} °C, ${b?.pressure}`,
          );
          expect(b?.gpuBusyPct ?? 100).toBeLessThan(25);
          expect(b?.gpuTempC ?? 100).toBeLessThan((hot?.gpuTempC ?? 0) - 5);
          await app.js("(__bh.settings.fpsCap = 120, __rest(false))");
          const a: number[] = [],
            w: number[] = [];
          for (let k = 0; k < 6; k++)
            for (const way of k % 2 ? (["more", "new"] as const) : (["new", "more"] as const))
              (way === "new" ? a : w).push(await app.js<number>(BLOCK(way)));
          const [seen, err] = paired(w, a) as [number, number];
          console.log(`  TÉMOIN ${name}, ${size} : ${seen} ± ${err} ms`);
          expect(seen).toBeGreaterThan(3 * err);
          return;
        }
        if (!(await cooled(COOL, WAIT))) {
          wrong.push(`${name}: not measured, the machine too hot`);
          continue;
        }
        await app.js("(__bh.settings.fpsCap = 120, __rest(false))");
        const t0 = Date.now();
        const ms: Record<string, number[]> = Object.fromEntries(WAYS.map((w) => [w, []]));
        // (each round its own order: what a way leaves to the next falls on each in turn)
        for (let k = 0; k < ROUNDS; k++) {
          // (a breath every four rounds, between two whole rounds: the clock kept)
          if (k && k % 4 === 0) {
            await app.js("__rest(true)");
            await Bun.sleep(12_000);
            await app.js("__rest(false)");
          }
          for (let i = 0; i < WAYS.length; i++) {
            const way = WAYS[((k & 4 ? WAYS.length - 1 - i : i) + k) % WAYS.length]!;
            ms[way]!.push(await app.js<number>(BLOCK(way)));
          }
        }
        await app.js(`(__swap("new"), 1)`);
        const heat = thermalWindow(t0);
        await Bun.write(`${OUT}/${name.replace(/\W+/g, "-")}.json`, JSON.stringify({ name, ms, heat }));
        const mean = ms.new!.reduce((s, v) => s + v, 0) / ROUNDS;
        console.log(
          `  COUT ${name}, ${size} : ${mean.toFixed(2)} ms ; nouveau − ancien ${paired(ms.new!, ms.old!).join(" ± ")} ; A/A ${paired(ms.new!, ms.same!).join(" ± ")} ; témoin ${paired(ms.more!, ms.new!).join(" ± ")} ; images ${apart(shots.new!, shots.old!)} contre ${apart(shots.new!, shots.same!)} (A/A) ; ${kernels.join(", ")} ; pire état ${heat?.worstPressure}, GPU ${heat?.gpuTempMaxC} °C au plus, horloge ${heat?.gpuOfMaxPct?.min} % au moins`,
        );
        if (name.startsWith("rivage") && !(apart(shots.new!, shots.old!) > 3 * apart(shots.new!, shots.same!) + 300))
          wrong.push(`${name}: the exchange changes nothing`);
        const [seen, err] = paired(ms.more!, ms.new!) as [number, number];
        if (!(seen > 3 * err)) wrong.push(`${name}: the witness is not seen`);
        if (PRESSURES.indexOf(heat?.worstPressure ?? "Nominal") > 0)
          wrong.push(`${name}: refused, the machine in « ${heat?.worstPressure} »`);
      }
      expect(wrong).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  2_400_000,
);

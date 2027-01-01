// probe-perf — what the land behind a shore's triangle costs (trace.wgsl shoreBehind): the whole image's time in a shore's view and in one without a
// shore, the near sea off then on, the eye held, the game running. Made to be run on two builds turn about (scripts/ab-commit.ts with
// AB_CMD=scripts/ab-e2e.ts, AB_SIDE told by it); on the new one the rule is also switched off and on in the same page (shoreSwellAblate 32): what it
// costs run, beside what the kernel costs for holding it. Each run begins with the machine cool (scripts/thermal.ts says Nominal, 4 min at most).
// What a pass teaches: nothing is asked of the figures, they are read; a run on a machine that never cools says so. Duration: ~2 min 30 s and the cooling.
import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

afterAll(stopServer);
const VIEWS = {
  rivage: [37.8235, -122.468, 24, 290, -1, 24],
  large: [37.77, -122.62, 24, 290, -8, 40],
} as const;
const SIDE = process.env.AB_SIDE ?? "B";
const TIME = `(async () => { const r = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q));
  for (const t = performance.now(); performance.now() - t < 500; ) { __bh.touch(); await f(); }
  const n0 = r.completedFrames, t0 = r.lastDoneAt; let n = n0, t1 = t0;
  for (const t = performance.now(); performance.now() - t < 2500; ) { __bh.touch(); await f(); if (r.completedFrames !== n) { n = r.completedFrames; t1 = r.lastDoneAt; } }
  return +((t1 - t0) / Math.max(n - n0, 1)).toFixed(2); })()`;
const thermal = async () =>
  (await new Response(Bun.spawn(["bun", "scripts/thermal.ts"], { stdout: "pipe" }).stdout).text()).split("\n")[0]!;

test.skipIf(!E2E)(
  "the cost of a shore's slopes",
  async () => {
    const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true });
    try {
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, earthPipeline: "raster", fpsCap: 120 });
        __bh.game.setDate("2026-07-10T18:10"); __bh.renderer.debugSkipShip = true; document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3.5, to: 0.5 }, swell: { hs: 0.8, tp: 8, to: 0.5 }, source: "marine" }; return 1; })()`);
      for (const [name, [lat, lon, h, heading, pitch, fov]] of Object.entries(VIEWS))
        for (const near of ["off", "medium"]) {
          await app.js(`(async () => { __bh.settings.nearSea = "${near}"; __bh.settings.animate = true;
            __bh.viewAt(${lat}, ${lon}, { altM: ${h} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} });
            for (const t = performance.now(); performance.now() - t < 2000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
          await app.dataSettled(`${name} ${near}`, { maxMs: 45_000 }).catch((e) => console.log(`  ${String(e).slice(0, 140)}`));
          if (near !== "off")
            await app
              .waitFor("(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.settled)", 30_000)
              .catch(() => console.log("  the near sea still reading"));
          // (the loading's heat let go, nothing drawn)
          await app.js("(__bh.settings.animate = false, 1)");
          let heat = await thermal();
          for (const t = Date.now(); !heat.includes("Nominal") && Date.now() - t < 60_000; heat = await thermal()) await Bun.sleep(5000);
          await app.js("(__bh.settings.animate = true, 1)");
          const ms: Record<string, number[]> = {};
          for (let k = 0; k < 4; k++)
            for (const bits of SIDE === "B" ? (k % 2 ? [32, 0] : [0, 32]) : [0]) {
              await app.js(`(__bh.renderer.shoreSwellAblate = ${bits}, 1)`);
              ms[bits ? "sans" : "tel quel"] = [...(ms[bits ? "sans" : "tel quel"] ?? []), await app.js<number>(TIME)];
            }
          await app.js("(__bh.renderer.shoreSwellAblate = 0, 1)");
          console.log(
            `  COUT ${SIDE}${process.env.AB_RUN ?? ""} ${name} mer proche ${near} ${JSON.stringify(ms)} ; ${heat.replace(/\s+/g, " ").slice(0, 90)}`,
          );
        }
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  600_000,
);

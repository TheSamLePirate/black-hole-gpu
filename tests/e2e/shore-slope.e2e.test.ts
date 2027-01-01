// contract — at the foot of a slope, the ground is not drawn as water (trace.wgsl shoreBehind; Sam, 31 Dec 2026: « dès qu'il y a une pente, quelques
// triangles sont pris pour de l'eau […] ça touche les 2 mers »). Cliffs seen from low over the water, the near sea off then on; the world held, the same
// image with the shores judged as before (renderer.shoreSwellAblate 32) and as now, each also in the water's own colours (liteSkip 512: red, the sea).
// What a pass teaches: in each view the old rule calls water some of the slope (the witness: the fault is in the picture), the new one leaves less of it,
// never more water than before, and the open water stays water. A failure: the band is back, or the sea has holes.
// From straight above, the shore's line stays where the data have it: the view `dessus`.
// Duration: ~20 s a view. SLOPE=marin,porto: these views; SLOPE_OUT: the images (<view>-<off|on>-<avant|apres>.png, and -eau for the colours).
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

afterAll(stopServer);
const OUT = process.env.SLOPE_OUT ?? "remote-results/shore-slope";
/** lat, lon, metres over the sea, heading, pitch, field [°] */
const VIEWS: Record<string, readonly [number, number, number, number, number, number]> = {
  // (the cliff under the bridge's north tower, from the strait: Sam's own picture)
  marin: [37.8235, -122.468, 24, 290, -1, 24],
  // (the same from near enough for the near sea to reach its foot)
  pied: [37.8262, -122.4775, 12, 295, -2, 50],
  porto: [42.262, 8.683, 20, 60, -1, 40],
  canaille: [43.1915, 5.552, 20, 10, -1, 40],
  dessus: [37.8266, -122.4806, 700, 0, -80, 50],
};
const wanted = (process.env.SLOPE ?? Object.keys(VIEWS).join(",")).split(",");
/** the pixels that are the sea's in the water's own colours */
const seaOf = (file: Uint8Array) => {
  const p = readPng(file),
    n = p.width * p.height,
    sea = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = p.data[i * p.channels]!,
      g = p.data[i * p.channels + 1]!,
      b = p.data[i * p.channels + 2]!;
    if (r > 60 && r > 2.5 * g && r > 2.5 * b) sea[i] = 1;
  }
  return sea;
};

test.skipIf(!E2E)(
  "the foot of the slopes is ground, near sea off and on",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true });
    try {
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, earthPipeline: "raster" });
        __bh.renderer.debugSkipShip = true; document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3.5, to: 0.5 }, swell: { hs: 0.8, tp: 8, to: 0.5 }, source: "marine" }; return 1; })()`);
      const wrong: string[] = [];
      for (const name of wanted) {
        const [lat, lon, h, heading, pitch, fov] = VIEWS[name]!;
        for (const near of ["off", "on"] as const) {
          await app.js(`(__bh.renderer.shoreSwellAblate = 0, __bh.renderer.liteSkip = 0, __bh.settings.animate = true, __bh.settings.nearSea = ${near === "on" ? '"medium"' : '"off"'},
            __bh.viewAt(${lat}, ${lon}, { altM: ${h} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} }), 1)`);
          await app.dataSettled(`${name} ${near}`, { maxMs: 60_000 });
          if (near === "on")
            await app
              .waitFor("(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.settled)", 40_000)
              .catch(async () => console.log(`  ${name}: near sea ${await app.js("__bh.renderer.nearSea?.state")}`));
          await app.js("(__bh.settings.animate = false, __bh.refresh(), 1)");
          const sea: Record<string, Uint8Array> = {};
          for (const [way, bits] of [
            ["avant", 32],
            ["apres", 0],
          ] as const) {
            await app.js(`(__bh.renderer.shoreSwellAblate = ${bits}, __bh.renderer.liteSkip = 0, __bh.refresh(), 1)`);
            await Bun.sleep(1500);
            await app.shot(`${OUT}/${name}-${near}-${way}.png`);
            // (the near sea's image would cover them)
            await app.js("(__bh.renderer.liteSkip = 512, __bh.renderer.nearSea && (__bh.renderer.nearSea.on = false), __bh.refresh(), 1)");
            await Bun.sleep(900);
            await app.shot(`${OUT}/${name}-${near}-${way}-eau.png`);
            sea[way] = seaOf(new Uint8Array(await Bun.file(`${OUT}/${name}-${near}-${way}-eau.png`).arrayBuffer()));
            await app.js("(__bh.renderer.liteSkip = 0, __bh.renderer.nearSea && (__bh.renderer.nearSea.on = true), __bh.refresh(), 1)");
          }
          let before = 0,
            after = 0,
            gone = 0,
            come = 0;
          for (let i = 0; i < sea.avant!.length; i++) {
            before += sea.avant![i]!;
            after += sea.apres![i]!;
            if (sea.avant![i] && !sea.apres![i]) gone++;
            if (!sea.avant![i] && sea.apres![i]) come++;
          }
          console.log(`  ${name}, near sea ${near}: water ${before} → ${after} px; given to the ground ${gone}, new water ${come}`);
          if (!(before > 20_000)) wrong.push(`${name} ${near}: no water told (${before} px)`);
          // (straight above, nothing is behind a slope: the line must hardly move)
          if (name === "dessus" ? gone > 0.01 * before : gone < 150) wrong.push(`${name} ${near}: ${gone} px given to the ground`);
          // (the temporal jitter's own grains)
          if (come > 200 + 0.05 * gone) wrong.push(`${name} ${near}: ${come} px of new water`);
          if (gone > 0.15 * before) wrong.push(`${name} ${near}: holes in the sea (${gone} of ${before} px)`);
        }
      }
      expect(wrong).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  420_000,
);

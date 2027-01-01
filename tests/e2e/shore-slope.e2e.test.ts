// contract — at the foot of a slope, the ground is not drawn as water (trace.wgsl shoreBehind; Sam, 31 Dec 2026: « dès qu'il y a une pente, quelques
// triangles sont pris pour de l'eau […] ça touche les 2 mers »). Cliffs seen from low over the water, the near sea off then on; the world held, the same
// image with the shores judged as before (renderer.shoreSwellAblate 32) and as now, each also in the water's own colours (liteSkip 512: red, the sea).
// What a pass teaches: in each view the old rule calls water some of the slope (the witness: the fault is in the picture), the new one leaves less of it,
// never more water than before, and the open water stays water. A failure: the band is back, or the sea has holes.
// From straight above, the shore's line stays where the data have it: the view `dessus`.
// Duration: ~20 s a view. SLOPE=marin,porto: these views; SLOPE_OUT: the images (<view>-<off|on>-<avant|apres>.png, <view>-eau-… the colours).
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

afterAll(stopServer);
const OUT = process.env.SLOPE_OUT ?? "remote-results/shore-slope";
/** lat, lon, metres over the sea, heading, pitch, field [°]; by day, the Sun's hour its own: mid-morning there */
const VIEWS: Record<string, readonly [number, number, number, number, number, number]> = {
  // (the cliff under the bridge's north tower, from the strait: Sam's own picture)
  marin: [37.8235, -122.468, 24, 290, -1, 24],
  // (the same from near enough for the near sea to reach its foot)
  pied: [37.8262, -122.4775, 12, 295, -2, 50],
  porto: [42.2665, 8.672, 20, 150, -1, 40],
  // (where the LiDAR makes up a hill of 50 m over the sea — earth-tiles.ts clearLidarEdge —: open water now, hardly a slope to give back)
  butte: [42.2655, 8.664, 20, 110, -1, 40],
  // (islets RGE ALTI does not know, the LiDAR alone: they stand)
  if: [43.2785, 5.3215, 15, 62, 0, 40],
  planier: [43.1975, 5.2265, 12, 62, 0, 40],
  giens: [43.0385, 6.0905, 20, 80, -1, 40],
  canaille: [43.188, 5.535, 20, 60, -1, 40],
  etretat: [49.712, 0.188, 15, 125, -1, 40],
  // (a lagoon's shore, its relief a radar's: seen, nothing asked of it — whether its turquoise slopes are of the same family is not known)
  bora: [-16.5465, -151.7425, 45, 15, -10, 50],
  dessus: [37.8266, -122.4806, 700, 0, -80, 50],
};
const ISLETS = ["if", "planier", "giens"];
/** seen also in flight: so many steps of a metre to the side, one picture each, the water still */
const FLOWN = ["marin", "porto"],
  STEPS = 8;
const wanted = (process.env.SLOPE ?? "marin,etretat,porto,butte,dessus").split(",");
/** the pixels that are the sea's in the water's own colours: its red, as bright as the Sun's, is white on the screen, its glow about it red */
const seaOf = (file: Uint8Array) => {
  const p = readPng(file),
    n = p.width * p.height,
    sea = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (p.data[i * p.channels]! > 240) sea[i] = 1;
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
        // (mid-morning there: seen by day)
        await app.js(
          `(__bh.game.setDate(new Date(Date.UTC(2026, 6, 10, 10) - ${(lon / 15) * 3_600_000}).toISOString()), __bh.renderer.liteSkip = 0, 1)`,
        );
        const turn = async (way: "avant" | "apres") =>
          app.js(`(__bh.renderer.shoreSwellAblate = ${way === "avant" ? 32 : 0}, __bh.refresh(), 1)`);
        for (const near of ["off", "on"] as const) {
          await app.js(`(async () => { __bh.settings.animate = true; __bh.settings.nearSea = ${near === "on" ? '"medium"' : '"off"'};
            __bh.viewAt(${lat}, ${lon}, { altM: ${h} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} });
            for (const t = performance.now(); performance.now() - t < 2500; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
          // (asked again: what a finer level brings in asks for more)
          for (let k = 0; k < 2; k++) {
            await app
              .dataSettled(`${name} ${near}`, { maxMs: 45_000 })
              .catch((e) => console.log(`  ${name} ${near}: ${String(e).slice(0, 160)}`));
            await Bun.sleep(1200);
          }
          if (near === "on" && name !== "dessus")
            await app
              .waitFor("(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.settled)", 30_000)
              .catch(async () => console.log(`  ${name}: near sea ${await app.js("__bh.renderer.nearSea?.state")}, still reading`));
          await app.js("(__bh.settings.animate = false, __bh.refresh(), 1)");
          for (const way of ["avant", "apres"] as const) {
            await turn(way);
            await Bun.sleep(1500);
            await app.shot(`${OUT}/${name}-${near}-${way}.png`);
          }
        }
        await app.js(`(__bh.settings.nearSea = "off", __bh.refresh(), 1)`);
        if (FLOWN.includes(name))
          for (const way of ["avant", "apres"] as const) {
            await turn(way);
            const a = ((heading + 90) * Math.PI) / 180;
            for (let k = 0; k < STEPS; k++) {
              const la = lat + (Math.cos(a) * k) / 111_200,
                lo = lon + (Math.sin(a) * k) / (111_320 * Math.cos((lat * Math.PI) / 180));
              await app.js(`(async () => { __bh.viewAt(${la}, ${lo}, { altM: ${h} + __bh.sys.geoid(${la}, ${lo}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} });
                for (let i = 0; i < 3; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
              await app.shot(`${OUT}/${name}-vol-${way}-${k}.png`);
            }
          }
        // (the water's own colours last: they blind the eye's exposure, and the near sea mirrored them. The old rule twice, before and after the new
        // one: what differs between the two is the world still coming in, not the rule)
        // (and without clouds: as white as it, they were counted as water)
        await app.js("(__bh.settings.volumetricClouds = false, 1)");
        const sea: Uint8Array[] = [];
        await app.js(
          `(__bh.viewAt(${lat}, ${lon}, { altM: ${h} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: ${fov} }), 1)`,
        );
        for (const [k, way] of (["avant", "apres", "avant"] as const).entries()) {
          await app.js("(__bh.renderer.liteSkip = 512, 1)");
          await turn(way);
          await Bun.sleep(1500);
          const file = `${OUT}/${name}-eau-${k}-${way}.png`;
          await app.shot(file);
          sea.push(seaOf(new Uint8Array(await Bun.file(file).arrayBuffer())));
        }
        await app.js("(__bh.settings.volumetricClouds = true, 1)");
        const count = (is: (i: number) => boolean) => sea[0]!.reduce((s, _, i) => s + (is(i) ? 1 : 0), 0);
        const before = count((i) => !!sea[0]![i]),
          // (not counted where the two old ones differ)
          same = (i: number) => sea[0]![i] === sea[2]![i],
          gone = count((i) => same(i) && !!sea[0]![i] && !sea[1]![i]),
          come = count((i) => same(i) && !sea[0]![i] && !!sea[1]![i]),
          moved = count((i) => !same(i));
        console.log(`  ${name}: water ${before} px; given to the ground ${gone}, new water ${come}; the old rule twice, ${moved} differ`);
        if (name === "bora" || ISLETS.includes(name)) continue;
        if (!(before > 50_000)) wrong.push(`${name}: no water told (${before} px)`);
        if (moved > 0.005 * before) wrong.push(`${name}: the world still coming in (${moved} px)`);
        // (straight above, nothing is behind a slope: the line must hardly move)
        if (name === "dessus" || name === "butte" ? gone > 0.005 * before : gone < 50)
          wrong.push(`${name}: ${gone} px given to the ground`);
        if (come > 200) wrong.push(`${name}: ${come} px of new water`);
        if (gone > 0.05 * before) wrong.push(`${name}: holes in the sea (${gone} of ${before} px)`);
      }
      expect(wrong).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  470_000,
);

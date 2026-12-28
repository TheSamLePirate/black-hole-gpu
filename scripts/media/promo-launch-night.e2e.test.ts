import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
import { STUDIO_RASTER_MAX_PIXELS } from "../../src/studio/tiers";

// « Atlantis, la nuit » (Sam, 27 Dec 2026: « Fais une vidéo promo du lancement d'Atlantis de nuit avec vue à distance avec les reflets sur
// la mer avec un peu de nuages (comme sur le e2e) ») — class: tool-media. The view of tests/e2e/launch-sea.e2e.test.ts, filmed frame by
// frame: one launch from pad 39A, its clock never cut, seen from the sea alone, further and further off — the lit pad, the ignition and
// the lift-off, the column, the arc —, its flames mirrored in the waves and lighting a few clouds. The eye is the pad's own (`pads.eye`,
// the outside view « free »): the sound reaches it late, as in the game. Cut by this-is-earth-montage.ts --film atlantis-nuit.
//   PROMO_NIGHT_STILLS="-12,2,9,20": no film — a still at each time of the count, to compose. PROMO_NIGHT_WX='{"wx1Cover":40}',
//   PROMO_NIGHT_DATE: another sky, for the stills. PROMO_NIGHT=nuit-2: some of the shots alone.
// Output: remote-results/promo-atlantis-nuit[-stills]. Done when: each shot on its moment of the count, no setting drifted, no page error.
// Duration: at most 20 min — a budget, never timed.

const R = promoRender();
const STILLS = (process.env.PROMO_NIGHT_STILLS ?? "").split(",").filter(Boolean).map(Number);
const DIR = promoDir(STILLS.length ? "atlantis-nuit-stills" : "atlantis-nuit");
const PAD = "Kennedy: the Space Shuttle on launch pad 39A";
/** the evening of 8 July 2011 at Kennedy: the Moon, at its first quarter, over the pad seen from the sea */
const DATE = process.env.PROMO_NIGHT_DATE ?? "2011-07-09T01:04:00Z";
/** a few broken cumulus over the sea, a thin veil far above */
const WX = {
  ...{ wxSpeed: 4, wxFrom: 120, wxGust: 0, wxShear: 0, wxTurbulence: 0, wxVisibility: 40000, wxFogTop: 0, wxRain: 0, wxLightning: 0 },
  ...{ wx1Base: 1400, wx1Depth: 900, wx1Cover: 35, wx1Density: 100, wx2Cover: 0, wx3Base: 9000, wx3Depth: 500, wx3Cover: 15 },
  ...(JSON.parse(process.env.PROMO_NIGHT_WX ?? "{}") as Record<string, number>),
};

type V3 = readonly [number, number, number];
/** a shot of the count: from when to when [s], its eye (east, north, up from the pad [m]) and its field [°] from → to, the horizon's
 *  height in the picture (0 the bottom, 1 the top), how far up the picture the vehicle may climb before the lens follows it */
interface NightShot {
  name: string;
  label: string;
  t: [number, number];
  eye: [V3, V3];
  fov: [number, number];
  horizon: [number, number];
  top: number;
}
const SHOTS: NightShot[] = [
  {
    ...{ name: "nuit-1", label: "the lit pad, from the sea", t: [-17, -7], top: 0.9 },
    ...{
      eye: [
        [2050, 1500, 9],
        [1900, 1560, 6],
      ],
      fov: [15, 13],
      horizon: [0.42, 0.42],
    },
  },
  {
    ...{ name: "nuit-2", label: "the ignition, the lift-off, the path of light", t: [-7, 13], top: 0.82 },
    ...{
      eye: [
        [1300, 1190, 7],
        [1210, 1110, 4.5],
      ],
      fov: [30, 42],
      horizon: [0.45, 0.4],
    },
  },
  {
    ...{ name: "nuit-3", label: "the column, the clouds lit", t: [13, 25], top: 0.86 },
    ...{
      eye: [
        [3900, -500, 5],
        [3950, -650, 9],
      ],
      fov: [40, 60],
      horizon: [0.32, 0.26],
    },
  },
  {
    ...{ name: "nuit-4", label: "the arc over the sea", t: [25, 45], top: 0.86 },
    ...{
      eye: [
        [6800, -2300, 8],
        [7100, -2600, 30],
      ],
      fov: [46, 66],
      horizon: [0.3, 0.24],
    },
  },
];
/** the exposure by hand [the count's time, EV]: the night, the three engines, then the boosters — thirty-six times the light at once, the
 *  lens closed on them within a second —; the shots further off, the launch small in them, opened again. (The game's meter, reading each
 *  image, went from the dusk to the night over the film's first seconds.) */
const EV: [number, number][] = [
  ...([
    [-17, 25.3],
    [-7.01, 25.2],
    [-7, 24.8],
    [-6.4, 24.4],
    [-4.8, 23],
    [-0.1, 22.6],
    [1.3, 19.6],
    [4, 19.1],
    [12.99, 18.9],
  ] as [number, number][]),
  ...([
    [13, 19.5],
    [24.99, 20.3],
    [25, 21.2],
    [45, 22.8],
  ] as [number, number][]),
];
const chosen = process.env.PROMO_NIGHT?.split(",");

const CLOCK = `(__bh.camera.ascent ? __bh.camera.ascent.t : (__bh.camera.pads.count?.t ?? -99))`;
/** run in the page: the shot's eye, its look and its field for `u` of the shot, the vehicle where its flames are now */
const AIM = `window.__night = (s, u) => {
  const c = __bh.camera, D = Math.PI / 180, e = u * u * (3 - 2 * u), mix = (a, b) => a + (b - a) * e;
  const eye = s.eye[0].map((x, i) => mix(x, s.eye[1][i]));
  const F = c.pads.fx?.fx.input?.flames ?? [], P = c.ascent && F[3] ? F[3].at : [0, 0, 20];
  const flat = Math.hypot(P[0] - eye[0], P[1] - eye[1]), el = Math.atan2(P[2] + 40 - eye[2], flat);
  // (the picture's plane: a height y in it, -1 … 1, is an angle atan(y tan(fov / 2)) off its middle)
  const fov = mix(s.fov[0], s.fov[1]) * D, k = Math.tan(fov / 2), off = (y) => Math.atan((2 * y - 1) * k);
  const still = -off(mix(s.horizon[0], s.horizon[1])), follow = el - off(s.top);
  // (the horizon kept where it is until the vehicle nears the top: the two eased into each other over 1.5°)
  const w = 1.5 * D, x = (follow - still) / w, tilt = still + w * (x > 30 ? x : Math.log1p(Math.exp(x)));
  // (across: the pad at first, then a third of the way to the vehicle)
  const az = Math.atan2(P[0] * 0.5 - eye[0], P[1] * 0.5 - eye[1]), r = 1000;
  c.pads.eye = { from: eye, at: [eye[0] + r * Math.sin(az), eye[1] + r * Math.cos(az), eye[2] + r * Math.tan(tilt)] };
  __bh.settings.shipMount = "free"; __bh.settings.fov = fov / D; // (on the shot's own time: the climb's clock steps every third of a second, the lens closed on the boosters in three jumps — 27 Dec 2026)
  const T = s.t[0] + u * (s.t[1] - s.t[0]), E = ${JSON.stringify(EV)}.filter((k) => k[0] >= s.t[0] && k[0] < s.t[1]), i = Math.max(0, E.findLastIndex((k) => k[0] <= T + 1e-3)), a = E[i], b = E[i + 1] ?? a;
  __bh.settings.autoExposure = false; __bh.settings.exposure = a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (T - a[0]) / (b[0] - a[0] || 1)));
  return { P: P.map(Math.round), el: +(el / D).toFixed(1), tilt: +(tilt / D).toFixed(1) };
}`;
const clock = CLOCK;

describe.skipIf(!E2E)("Atlantis by night, from the sea", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(DIR, { recursive: true });
    app = await App.boot({ width: R.width, height: R.height, hash: `scene=${encodeURIComponent(PAD)}`, lang: "fr", tiles: true });
    app.steps(["le pas, la nuit, les nuages", STILLS.length ? "les images fixes" : "le film image par image"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      90_000,
    );
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** the count played unfilmed to `t` */
  const to = (t: number) =>
    app.js(`(async () => { for (let k = 0; ${clock} < ${t} - 1e-3 && k < 4000; k++) { __bh.step(1 / 30);
      if (k % 30 === 29) await new Promise(requestAnimationFrame); } return ${clock}; })()`);

  test(
    "the launch",
    async () => {
      await app.step("le pas, la nuit, les nuages");
      const all = SHOTS.filter((s) => !chosen || chosen.includes(s.name));
      // (at ratio 2 the canvas passes the game's raster budget, 4.19 Mpx: the near Earth traced alone, without the flames in the sea nor on the
      // clouds — 27 Dec 2026 —; a Studio film's budget instead)
      await app.js(`(() => { ${AIM}; __bh.renderer.rasterMaxPixels = ${STUDIO_RASTER_MAX_PIXELS}; __bh.freeze(true); __bh.game.setDate(${JSON.stringify(DATE)}); __bh.camera.padPlace("lc39a");
        Object.assign(__bh.settings, { dynamicResolution: false, subtitles: false, voice: false, damage: false, traffic: false, dof: false,
          lighthouses: false, seaLife: false, pixelRatio: ${R.pixelRatio},
          volumetricClouds: true, cloudDetail: "ultra", cloudForm: "cumulus", weather: "custom", shipMount: "free" }, ${JSON.stringify(WX)});
        document.body.classList.add("hide-ui"); __night(${JSON.stringify(all[0])}, 0); __bh.step(1 / 30);
        __bh.game.pad("start", { from: 31 }); __bh.refresh(); return 1; })()`);
      await app.dataSettled("le pas et la mer", { maxMs: 180_000 }).catch((e) => console.log(`  ⚠ ${String(e)}`));
      await app.waitFor(`__bh.renderer.launchFxRenderer?.ready`, 60_000);
      await app.stepDone(DATE);

      if (STILLS.length) {
        await app.step("les images fixes");
        for (const t of STILLS) {
          await to(t);
          const s = SHOTS.findLast((x) => t >= x.t[0]) ?? SHOTS[0]!;
          const now =
            await app.js(`(() => { const r = __night(${JSON.stringify(s)}, ${(t - s.t[0]) / (s.t[1] - s.t[0])}); __bh.step(1 / 30);
            __bh.refresh(); return r; })()`);
          await app.settled(30_000).catch(() => {});
          await app.dataSettled(`T${t}`, { maxMs: 40_000 }).catch((e) => console.log(`  ⚠ ${String(e)}`));
          const ev = await app.js<number>("__bh.settings.exposure");
          await Bun.sleep(1500);
          await app.shot(`${DIR}/T${t}.png`);
          console.log(`  T${t} · ${s.name} · ${JSON.stringify(now)} · ${ev.toFixed(1)} EV`);
        }
        expect(app.cdp.errors).toEqual([]);
        return;
      }

      await app.step("le film image par image");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      const marks: { name: string; frames: [number, number, number]; label: string; at: number }[] = [];
      let frame = 0;
      for (const s of all) {
        const hold = s.t[1] - s.t[0];
        // (each shot's first eye set, its moment reached unfilmed when the shot before it is not filmed)
        await app.js(`(__night(${JSON.stringify(s)}, 0), 1)`);
        await to(s.t[0]);
        if (!marks.length) await D.recordPromo({ ...R });
        const at = await app.js<number>(clock);
        expect(Math.abs(at - s.t[0])).toBeLessThan(0.5);
        const n = Math.round(hold * D.fps);
        marks.push({ name: s.name, frames: [frame + 1, frame + 1 + (n >> 1), frame + n], label: s.label, at });
        frame += n;
        await D.play({ kind: "free", every: `__night(${JSON.stringify(s)}, u)`, hold, label: s.label, preroll: 0 });
        let first = true;
        await D.roll(hold, async () => {
          if (first) {
            await app.js(`(__night(${JSON.stringify(s)}, 0), __bh.camera.mountAnim = null, __bh.camera.camFollow?.reset?.(), 1)`);
          }
          first = false;
        });
      }
      const out = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: marks, fps: D.fps }, null, 1)}\n`);
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      expect(cuts.render.drift).toEqual([]);
      expect(kernels.failed).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
      expect(out).toBeTruthy();
      await app.stepDone(`${(cuts.frames / cuts.fps).toFixed(0)} s, ${promoLabel(R)}`);
    },
    promoTimeout(7_200_000),
  );
});

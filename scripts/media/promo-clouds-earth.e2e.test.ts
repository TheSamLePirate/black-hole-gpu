import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// Promo film: Earth Cloud Lab AAA — three epic cinematic moving-camera shots showcasing volumetric cloud formations:
//   1. Golden-hour Supercell wall & rotating anvil over Nice / Côte d'Azur
//   2. Towering Cumulus congestus sea sweeping past Mont Blanc
//   3. Dramatic Mammatus & storm canopy over Toulon / Mediterranean
// Classification: tool-media. Default 18 s (6 s per shot); PROMO_S scales proportionally.
// Duration: ~4 min on M1 Max at 720p24 (PROMO_S=12).
// Done when: all 3 shots encoded at requested frame count, 0 render drift, 0 failed kernels, MP4 written.

interface CloudShot {
  id: string;
  name: string;
  date: string;
  weather: string;
  cloudForm: string;
  cloudDetail: string;
  seconds: number;
  keys: PathKey[];
}

const SHOTS: CloudShot[] = [
  {
    id: "01-supercell-nice",
    name: "Supercellule dorée · Côte d'Azur",
    date: "2026-06-21T16:15:00Z",
    weather: "storm",
    cloudForm: "supercell",
    cloudDetail: "ultra",
    seconds: 6,
    // Slow majestic aerial glide (~800 m in 6 s ≈ 130 m/s) looking across the sunlit supercell wall
    keys: [
      { u: 0, at: { lat: 43.62, lon: 7.26, h: 3600 }, look: { lat: 43.73, lon: 7.36, h: 4600 }, fov: 56 },
      { u: 0.5, at: { lat: 43.624, lon: 7.265, h: 3750 }, look: { lat: 43.732, lon: 7.358, h: 4700 }, fov: 58 },
      { u: 1, at: { lat: 43.628, lon: 7.27, h: 3900 }, look: { lat: 43.735, lon: 7.354, h: 4800 }, fov: 60 },
    ],
  },
  {
    id: "02-cumulus-montblanc",
    name: "Tours de Cumulus · Mont Blanc",
    date: "2026-07-14T15:20:00Z",
    weather: "cloudy",
    cloudForm: "cumulus",
    cloudDetail: "ultra",
    seconds: 6,
    // Slow sweeping reveal (~750 m in 6 s) above the cumulus towers facing Mont Blanc
    keys: [
      { u: 0, at: { lat: 45.78, lon: 6.8, h: 5200 }, look: { lat: 45.833, lon: 6.865, h: 4800 }, fov: 54 },
      { u: 0.5, at: { lat: 45.783, lon: 6.805, h: 5350 }, look: { lat: 45.833, lon: 6.865, h: 4850 }, fov: 56 },
      { u: 1, at: { lat: 45.786, lon: 6.81, h: 5500 }, look: { lat: 45.833, lon: 6.865, h: 4900 }, fov: 58 },
    ],
  },
  {
    id: "03-mammatus-toulon",
    name: "Mammatus & rayons · Méditerranée",
    date: "2026-06-21T16:10:00Z",
    weather: "storm",
    cloudForm: "mammatus",
    cloudDetail: "ultra",
    seconds: 6,
    // Slow low-altitude glide (~650 m in 6 s) BELOW the cloud base, looking UP into the pendant mammatus canopy
    keys: [
      { u: 0, at: { lat: 43.02, lon: 5.93, h: 550 }, look: { lat: 43.095, lon: 6.02, h: 2800 }, fov: 64 },
      { u: 0.5, at: { lat: 43.023, lon: 5.934, h: 620 }, look: { lat: 43.098, lon: 6.024, h: 2900 }, fov: 65 },
      { u: 1, at: { lat: 43.026, lon: 5.938, h: 700 }, look: { lat: 43.1, lon: 6.028, h: 3000 }, fov: 66 },
    ],
  },
];

const NATURAL_S = SHOTS.reduce((s, p) => s + p.seconds, 0);
const SECONDS = Number(process.env.PROMO_S ?? NATURAL_S);
const R = promoRender();
const DIR = promoDir("clouds-earth");
const LIMIT = promoTimeout(3_600_000);

describe.skipIf(!E2E)("promo clouds earth — Cloud Lab AAA cinématique", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(DIR, { recursive: true });
    app = await App.boot({ width: R.width, height: R.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test(
    `${SECONDS} s · nuages volumétriques Terre (Cloud Lab AAA)`,
    async () => {
      await app.scenario(`Vidéo promo · Nuages Terre Cloud Lab AAA · ${SECONDS} s · ${promoLabel(R)}`);
      app.steps(["préparation", ...SHOTS.map((p) => p.name), "encodage MP4"]);
      await app.step("préparation");
      await app.js(`(() => {
        Object.assign(__bh.settings, {
          traffic: false, ship: false, detailReach: "veryFar", earthScenery: "high",
          earthOrtho: true, earthOverture: true, volumetricClouds: true, wind: 1,
          autoExposure: true, exposure: 0, bloom: 0.08,
        });
        __bh.renderer.debugSkipShip = true;
        __bh.camera.weatherReal = __bh.renderer.weatherReal = null;
        __bh.freeze(true);
        __bh.refresh();
        return 1;
      })()`);
      await app.settled(60_000);
      await app.stepDone("caméra libre & nuages volumétriques prêts");

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, shutter: 0, prerollS: 0 });
      const totalFrames = Math.round(SECONDS * D.fps);
      let doneFrames = 0;
      let weight = 0;

      for (const [i, p] of SHOTS.entries()) {
        const fromFrame = doneFrames;
        weight += p.seconds;
        const toFrame = Math.round((weight / NATURAL_S) * totalFrames);
        const hold = (toFrame - fromFrame) / D.fps;
        if (!(hold > 0)) continue;
        await app.scenario(`promo-clouds-earth · ${i + 1}/${SHOTS.length} · ${p.name}`);
        await app.step(p.name);
        await D.scene(`
          __bh.game.setDate(${JSON.stringify(p.date)});
          __bh.game.set("weather", ${JSON.stringify(p.weather)});
          __bh.game.set("cloudForm", ${JSON.stringify(p.cloudForm)});
          __bh.game.set("cloudDetail", ${JSON.stringify(p.cloudDetail)});
          __bh.game.warp(1);
          __bh.freeze(true);
        `);
        await D.compiled();
        await D.play({ kind: "path", body: "earth", label: p.name, hold, keys: p.keys });
        await D.roll(hold);
        doneFrames = toFrame;
        await app.stepDone(`${p.id} (${toFrame - fromFrame} images)`);
      }

      const n = D.filmed;
      for (const f of [0.15, 0.5, 0.85]) {
        const k = Math.max(1, Math.min(n, Math.round(f * n)));
        writeFileSync(join(DIR, `still-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      }

      await app.step("encodage MP4");
      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as {
        frames: number;
        render: { drift: unknown[] };
      };
      expect(cuts.frames).toBe(n);
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts as unknown as Parameters<typeof promoKernels>[0]);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      await app.stepDone(film);
    },
    LIMIT,
  );
});

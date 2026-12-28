import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// Terrestrial landscapes only: twelve slow cinematic glides in France and the USA, using promo-earth's render settings,
// free camera and hidden Artemis. No orbital establishing shot, planetary descent or pullback to space.
// France: Étretat, the Calanques, Lake Annecy, Mont Blanc, Paris and Nice; USA: Yosemite, Grand Canyon,
// Monument Valley, the Golden Gate, Manhattan and Chicago. Each cut sets its own summer light and cloud cover.
// Positions are WGS84 geodetic degrees; all path heights are metres above the sea (Director's path/film.eye contract).
// Classification: tool-media (offline promotional film, not a regression gate).
// Duration: render-dependent, allow up to 2 h at ratio 1; twelve locations' data waits can dominate (not measured yet).
// Done when: PROMO_S (default 96 s) × fps frames encoded, twelve shots captured, raster throughout, no craft lost,
// no render setting drift, no failed kernel and no page JS error; one midpoint still per landscape kept with cuts.json.

const LIMIT = promoTimeout(7_200_000);
const SECONDS = Number(process.env.PROMO_S ?? 96);
if (!Number.isFinite(SECONDS) || SECONDS < 1 || SECONDS > 120) throw new Error("PROMO_S: expected 1–120 seconds");
const R = promoRender();
const DIR = promoDir("landscape");

interface Landscape {
  name: string;
  utc: string;
  clouds: number;
  keys: PathKey[];
}

const PARTS: Landscape[] = [
  {
    name: "etretat — falaises et arche dans la lumière du soir",
    utc: "2026-07-10T18:40:00Z",
    clouds: 0.2,
    keys: [
      { u: 0, at: { lat: 49.712, lon: 0.188, h: 150 }, look: { lat: 49.7034, lon: 0.2002, h: 45 }, fov: 46 },
      { u: 1, at: { lat: 49.709, lon: 0.184, h: 125 }, look: { lat: 49.7034, lon: 0.2002, h: 45 }, fov: 44 },
    ],
  },
  {
    name: "calanques — la Méditerranée et les falaises d’En-Vau",
    utc: "2026-07-10T07:15:00Z",
    clouds: 0.12,
    keys: [
      { u: 0, at: { lat: 43.194, lon: 5.499, h: 240 }, look: { lat: 43.203, lon: 5.498, h: 80 }, fov: 48 },
      { u: 1, at: { lat: 43.196, lon: 5.495, h: 220 }, look: { lat: 43.203, lon: 5.498, h: 80 }, fov: 46 },
    ],
  },
  {
    name: "annecy — glissé au-dessus du lac face aux Alpes",
    utc: "2026-07-10T17:30:00Z",
    clouds: 0.22,
    keys: [
      { u: 0, at: { lat: 45.858, lon: 6.173, h: 680 }, look: { lat: 45.837, lon: 6.218, h: 950 }, fov: 48 },
      { u: 1, at: { lat: 45.855, lon: 6.177, h: 630 }, look: { lat: 45.837, lon: 6.218, h: 950 }, fov: 46 },
    ],
  },
  {
    name: "mont-blanc — les glaciers au-dessus de Chamonix",
    utc: "2026-07-10T18:10:00Z",
    clouds: 0.12,
    keys: [
      { u: 0, at: { lat: 45.938, lon: 6.862, h: 3400 }, look: { lat: 45.8326, lon: 6.8652, h: 4806 }, fov: 36 },
      { u: 1, at: { lat: 45.935, lon: 6.871, h: 3450 }, look: { lat: 45.8326, lon: 6.8652, h: 4806 }, fov: 35 },
    ],
  },
  {
    name: "paris — la Seine et la tour Eiffel à l’heure dorée",
    utc: "2026-07-10T18:30:00Z",
    clouds: 0.2,
    keys: [
      { u: 0, at: { lat: 48.855, lon: 2.273, h: 380 }, look: { lat: 48.8584, lon: 2.2945, h: 180 }, fov: 48 },
      { u: 1, at: { lat: 48.859, lon: 2.275, h: 350 }, look: { lat: 48.8584, lon: 2.2945, h: 180 }, fov: 46 },
    ],
  },
  {
    name: "nice — la baie des Anges depuis la mer",
    utc: "2026-07-10T17:40:00Z",
    clouds: 0.15,
    keys: [
      { u: 0, at: { lat: 43.684, lon: 7.271, h: 230 }, look: { lat: 43.696, lon: 7.275, h: 65 }, fov: 52 },
      { u: 1, at: { lat: 43.686, lon: 7.277, h: 210 }, look: { lat: 43.696, lon: 7.275, h: 65 }, fov: 50 },
    ],
  },
  {
    name: "yosemite — El Capitan et Half Dome dans la vallée",
    utc: "2026-07-10T01:10:00Z",
    clouds: 0.18,
    keys: [
      { u: 0, at: { lat: 37.72, lon: -119.66, h: 2300 }, look: { lat: 37.746, lon: -119.565, h: 2300 }, fov: 48 },
      { u: 1, at: { lat: 37.723, lon: -119.655, h: 2250 }, look: { lat: 37.746, lon: -119.565, h: 2300 }, fov: 46 },
    ],
  },
  {
    name: "grand-canyon — travelling le long de la rive sud",
    utc: "2026-07-10T01:00:00Z",
    clouds: 0.2,
    keys: [
      { u: 0, at: { lat: 36.065, lon: -112.118, h: 2400 }, look: { lat: 36.12, lon: -112.12, h: 1500 }, fov: 52 },
      { u: 1, at: { lat: 36.067, lon: -112.111, h: 2350 }, look: { lat: 36.12, lon: -112.12, h: 1500 }, fov: 50 },
    ],
  },
  {
    name: "monument-valley — les Mittens au soleil levant",
    utc: "2026-07-10T12:15:00Z",
    clouds: 0.15,
    keys: [
      { u: 0, at: { lat: 36.974, lon: -110.113, h: 1900 }, look: { lat: 36.991, lon: -110.091, h: 1750 }, fov: 44 },
      { u: 1, at: { lat: 36.976, lon: -110.11, h: 1860 }, look: { lat: 36.991, lon: -110.091, h: 1750 }, fov: 42 },
    ],
  },
  {
    name: "golden-gate — arc lent sur le Pacifique au couchant",
    utc: "2026-07-10T03:08:00Z",
    clouds: 0.3,
    keys: [
      { u: 0, at: { lat: 37.808, lon: -122.501, h: 240 }, look: { lat: 37.81972, lon: -122.47861, h: 110 }, fov: 42 },
      { u: 0.5, at: { lat: 37.805, lon: -122.497, h: 220 }, look: { lat: 37.81972, lon: -122.47861, h: 110 }, fov: 42 },
      { u: 1, at: { lat: 37.803, lon: -122.492, h: 210 }, look: { lat: 37.81972, lon: -122.47861, h: 110 }, fov: 42 },
    ],
  },
  {
    name: "manhattan — la skyline depuis Upper Bay au couchant",
    utc: "2026-07-10T00:10:00Z",
    clouds: 0.25,
    keys: [
      { u: 0, at: { lat: 40.689, lon: -74.035, h: 180 }, look: { lat: 40.7127, lon: -74.0134, h: 300 }, fov: 46 },
      { u: 1, at: { lat: 40.692, lon: -74.031, h: 160 }, look: { lat: 40.7127, lon: -74.0134, h: 300 }, fov: 44 },
    ],
  },
  {
    name: "chicago — le lac Michigan et les tours à l’heure bleue",
    utc: "2026-07-10T01:25:00Z",
    clouds: 0.2,
    keys: [
      { u: 0, at: { lat: 41.887, lon: -87.594, h: 400 }, look: { lat: 41.889, lon: -87.624, h: 340 }, fov: 50 },
      { u: 1, at: { lat: 41.891, lon: -87.596, h: 380 }, look: { lat: 41.889, lon: -87.624, h: 340 }, fov: 48 },
    ],
  },
];

describe.skipIf(!E2E)("promo landscape — France et USA, uniquement sur Terre", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(DIR, { recursive: true });
    app = await App.boot({ width: R.width, height: R.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `${SECONDS} s de paysages terrestres — douze plans cinématiques`,
    async () => {
      await app.scenario(`Vidéo promo · paysages de France et des USA · ${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["la caméra seule", ...PARTS.map((p) => p.name), "le film encodé"]);
      await app.step("la caméra seule");
      // Exactly promo-earth's scene settings. The hidden craft stays in vacuum so it cannot crash into a landscape.
      await app.js(`(() => {
        Object.assign(__bh.settings, { traffic: false, weather: "fair", wind: 1, ship: false,
          detailReach: "veryFar", earthScenery: "high", earthOrtho: true, earthOverture: true });
        __bh.renderer.debugSkipShip = true; __bh.freeze(true); __bh.refresh(); return 1;
      })()`);
      await app.settled(60_000);
      await app.stepDone("caméra libre, appareil caché");

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      let frames = Math.round(SECONDS * D.fps);
      if (frames < PARTS.length) throw new Error(`PROMO_S too short at ${D.fps} fps: need at least ${PARTS.length} frames`);
      let doneFrames = 0;
      const stills: { name: string; frame: number }[] = [];
      const checks: { pipeline: string; lost: string | null }[] = [];
      for (const [i, p] of PARTS.entries()) {
        // Allocate integral frames by cumulative boundaries: even a short preview includes all twelve shots,
        // and rounding never leaves a negative final duration (including PROMO_FPS=game).
        const from = doneFrames;
        const to = Math.round(((i + 1) * frames) / PARTS.length);
        const seconds = (to - from) / D.fps;
        await app.step(p.name);
        await app.js(`(() => {
          __bh.game.setDate(${JSON.stringify(p.utc)});
          __bh.game.orbit("earth", { altKm: 400, inc: 51.6 });
          __bh.settings.earthClouds = ${p.clouds}; __bh.game.warp(1);
          __bh.freeze(true); __bh.refresh(); return 1;
        })()`);
        // Only these terrestrial keys are filmed; each teleport/date change is outside the captured frames.
        await D.play({ kind: "path", keys: p.keys, hold: seconds, label: p.name });
        await D.exposed();
        console.log(`  ▶ ${i + 1}/${PARTS.length} · ${p.name} · ${seconds.toFixed(2)} s · ${p.utc}`);
        await D.roll(seconds, async (t) => {
          if (Math.abs(t - Math.round(t)) > 1e-6) return;
          const check = await app.js<{ pipeline: string; lost: string | null }>(`(() => ({
            pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)),
            lost: document.querySelector(".craft-lost")?.textContent ?? null
          }))()`);
          checks.push(check);
          await app.progress(`${i + 1}/${PARTS.length} · ${p.name} · ${t.toFixed(0)}/${SECONDS} s`, JSON.stringify(check));
        });
        // PROMO_FPS=game is measured by the first roll, after the first landscape is set.
        // Rebase the remaining boundaries on that rate and the frames actually captured.
        frames = Math.round(SECONDS * D.fps);
        if (frames < PARTS.length) throw new Error(`PROMO_S too short at ${D.fps} fps: need at least ${PARTS.length} frames`);
        doneFrames += Math.round(seconds * D.fps);
        stills.push({ name: p.name, frame: from + Math.ceil((doneFrames - from) / 2) });
        await app.stepDone(`${doneFrames - from} images`);
      }

      await app.step("le film encodé");
      for (const [i, s] of stills.entries()) {
        writeFileSync(
          join(DIR, `landscape-${String(i + 1).padStart(2, "0")}.png`),
          readFileSync(join(DIR, "frames", `${String(s.frame).padStart(5, "0")}.png`)),
        );
      }
      writeFileSync(join(DIR, "landscapes.json"), JSON.stringify(stills, null, 2));
      const film = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      console.log(`  film: ${film}`);
      expect(cuts.frames).toBe(frames);
      expect(cuts.render.drift).toEqual([]);
      expect(kernels.failed).toEqual([]);
      expect(checks.length).toBeGreaterThan(0);
      expect(checks.every((k) => !k.lost && k.pipeline === "raster")).toBe(true);
      expect(app.cdp.errors).toEqual([]);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images · ${kernels.gaveUp} attentes de données abandonnées · ${film}`);
    },
    LIMIT,
  );
});

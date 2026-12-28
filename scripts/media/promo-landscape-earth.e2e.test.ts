import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { azAltAt } from "../../src/eclipse/earth-moon";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// World landscapes, entirely terrestrial: twelve cinematic shots on six continents, based on promo-landscape/promo-earth.
// Lofoten, Dolomites, Santorini, Wadi Rum, Namib dunes, Rio, Torres del Paine, Moraine Lake, Ha Long, Fuji, Everest, Milford Sound.
// Ten seconds per place by default: three-key arcs, gentle cranes and slow approaches, a stable subject, restrained focal changes.
// The free eye only; the Artemis hidden in orbit between cuts. No space shot and no filmed transit between countries.
// Positions: WGS84 geodetic degrees; heights: metres MSL, converted by the existing Director path/film.eye contract.
// Classification: tool-media (offline promotional film, not a regression gate).
// Duration: render/data dependent, not measured; budget up to 2 h at pixel ratio 1, scaled by promoTimeout.
// Done when: PROMO_S (default 120 s) × fps frames encoded, twelve shots kept, raster throughout, no lost craft,
// no setting drift, failed kernel or page JS error; three stills per place and their labelled index saved.

const LIMIT = promoTimeout(7_200_000);
const SECONDS = Number(process.env.PROMO_S ?? 120);
if (!Number.isFinite(SECONDS) || SECONDS < 1 || SECONDS > 120) throw new Error("PROMO_S: expected 1–120 seconds");
const R = promoRender();
const DIR = promoDir("landscape-earth");

interface Landscape {
  name: string;
  utc: string;
  clouds: number;
  keys: PathKey[];
}

const PARTS: Landscape[] = [
  {
    name: "lofoten — révélation d’Olstind au-dessus du Reinefjord",
    utc: "2026-07-10T19:00:00Z",
    clouds: 0.5,
    keys: [
      { u: 0, at: { lat: 67.94, lon: 13.105, h: 150 }, look: { lat: 67.95643, lon: 13.0768, h: 450 }, fov: 48 },
      { u: 0.5, at: { lat: 67.942, lon: 13.108, h: 190 }, look: { lat: 67.95643, lon: 13.0768, h: 450 }, fov: 47 },
      { u: 1, at: { lat: 67.944, lon: 13.112, h: 240 }, look: { lat: 67.95643, lon: 13.0768, h: 450 }, fov: 46 },
    ],
  },
  {
    name: "dolomites — arc sur les aiguilles des Tre Cime",
    utc: "2026-07-10T17:20:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: 46.642, lon: 12.297, h: 2900 }, look: { lat: 46.619, lon: 12.302, h: 2850 }, fov: 44 },
      { u: 0.5, at: { lat: 46.642, lon: 12.301, h: 2940 }, look: { lat: 46.619, lon: 12.302, h: 2850 }, fov: 43 },
      { u: 1, at: { lat: 46.641, lon: 12.305, h: 2980 }, look: { lat: 46.619, lon: 12.302, h: 2850 }, fov: 42 },
    ],
  },
  {
    name: "santorin — la falaise d’Oia depuis la caldeira",
    utc: "2026-07-10T16:50:00Z",
    clouds: 0.6,
    keys: [
      { u: 0, at: { lat: 36.452, lon: 25.365, h: 150 }, look: { lat: 36.4618, lon: 25.3753, h: 160 }, fov: 50 },
      { u: 0.5, at: { lat: 36.453, lon: 25.367, h: 170 }, look: { lat: 36.4618, lon: 25.3753, h: 160 }, fov: 49 },
      { u: 1, at: { lat: 36.455, lon: 25.368, h: 210 }, look: { lat: 36.4618, lon: 25.3753, h: 160 }, fov: 48 },
    ],
  },
  {
    name: "wadi-rum — les remparts de grès au soleil levant",
    utc: "2026-10-10T04:10:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: 29.563, lon: 35.421, h: 1250 }, look: { lat: 29.56, lon: 35.4, h: 1500 }, fov: 46 },
      { u: 0.5, at: { lat: 29.565, lon: 35.42, h: 1270 }, look: { lat: 29.56, lon: 35.4, h: 1500 }, fov: 45 },
      { u: 1, at: { lat: 29.567, lon: 35.418, h: 1320 }, look: { lat: 29.56, lon: 35.4, h: 1500 }, fov: 44 },
    ],
  },
  {
    name: "namib — les ombres et les crêtes de Sossusvlei",
    utc: "2026-07-10T06:15:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: -24.76, lon: 15.305, h: 1150 }, look: { lat: -24.756, lon: 15.292, h: 850 }, fov: 52 },
      { u: 0.5, at: { lat: -24.758, lon: 15.305, h: 1120 }, look: { lat: -24.756, lon: 15.292, h: 850 }, fov: 51 },
      { u: 1, at: { lat: -24.756, lon: 15.303, h: 1100 }, look: { lat: -24.756, lon: 15.292, h: 850 }, fov: 50 },
    ],
  },
  {
    name: "rio — arc de baie autour du Pain de Sucre",
    utc: "2026-07-10T19:50:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: -22.96, lon: -43.151, h: 500 }, look: { lat: -22.9492, lon: -43.1546, h: 330 }, fov: 52 },
      { u: 0.5, at: { lat: -22.959, lon: -43.147, h: 530 }, look: { lat: -22.9492, lon: -43.1546, h: 330 }, fov: 51 },
      { u: 1, at: { lat: -22.956, lon: -43.144, h: 570 }, look: { lat: -22.9492, lon: -43.1546, h: 330 }, fov: 50 },
    ],
  },
  {
    name: "patagonie — les Cuernos au-delà du lac Pehoé",
    utc: "2026-12-10T00:10:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: -51.11, lon: -73.064, h: 320 }, look: { lat: -51.00243, lon: -73.0119, h: 2200 }, fov: 40 },
      { u: 0.5, at: { lat: -51.108, lon: -73.063, h: 360 }, look: { lat: -51.00243, lon: -73.0119, h: 2200 }, fov: 39 },
      { u: 1, at: { lat: -51.106, lon: -73.061, h: 420 }, look: { lat: -51.00243, lon: -73.0119, h: 2200 }, fov: 38 },
    ],
  },
  {
    name: "rocheuses — le lac Moraine et la vallée des Dix Pics",
    utc: "2026-07-10T01:15:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: 51.325, lon: -116.181, h: 2150 }, look: { lat: 51.306, lon: -116.19, h: 2800 }, fov: 48 },
      { u: 0.5, at: { lat: 51.324, lon: -116.184, h: 2190 }, look: { lat: 51.306, lon: -116.19, h: 2800 }, fov: 47 },
      { u: 1, at: { lat: 51.322, lon: -116.186, h: 2250 }, look: { lat: 51.306, lon: -116.19, h: 2800 }, fov: 46 },
    ],
  },
  {
    name: "ha-long — les îles de la baie dans la lumière du matin",
    utc: "2026-10-10T23:15:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: 20.856, lon: 107.081, h: 340 }, look: { lat: 20.8626, lon: 107.0672, h: 80 }, fov: 52 },
      { u: 0.5, at: { lat: 20.858, lon: 107.082, h: 370 }, look: { lat: 20.8626, lon: 107.0672, h: 80 }, fov: 51 },
      { u: 1, at: { lat: 20.86, lon: 107.082, h: 420 }, look: { lat: 20.8626, lon: 107.0672, h: 80 }, fov: 50 },
    ],
  },
  {
    name: "fuji — approche lente depuis le lac Kawaguchi",
    utc: "2026-11-07T22:00:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: 35.507, lon: 138.763, h: 960 }, look: { lat: 35.3606, lon: 138.7274, h: 3600 }, fov: 33 },
      { u: 0.5, at: { lat: 35.505, lon: 138.762, h: 990 }, look: { lat: 35.3606, lon: 138.7274, h: 3600 }, fov: 32 },
      { u: 1, at: { lat: 35.503, lon: 138.76, h: 1040 }, look: { lat: 35.3606, lon: 138.7274, h: 3600 }, fov: 31 },
    ],
  },
  {
    name: "everest — montée douce face au toit du monde",
    utc: "2026-10-15T10:30:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: 27.996, lon: 86.832, h: 6000 }, look: { lat: 27.9881, lon: 86.925, h: 8849 }, fov: 42 },
      { u: 0.5, at: { lat: 27.998, lon: 86.833, h: 6060 }, look: { lat: 27.9881, lon: 86.925, h: 8849 }, fov: 41 },
      { u: 1, at: { lat: 28, lon: 86.835, h: 6150 }, look: { lat: 27.9881, lon: 86.925, h: 8849 }, fov: 40 },
    ],
  },
  {
    name: "milford-sound — ouverture du fjord sous Mitre Peak",
    utc: "2026-12-10T07:00:00Z",
    clouds: 0.9,
    keys: [
      { u: 0, at: { lat: -44.658, lon: 167.903, h: 190 }, look: { lat: -44.6325, lon: 167.85611, h: 1450 }, fov: 50 },
      { u: 0.5, at: { lat: -44.656, lon: 167.905, h: 230 }, look: { lat: -44.6325, lon: 167.85611, h: 1450 }, fov: 49 },
      { u: 1, at: { lat: -44.654, lon: 167.906, h: 300 }, look: { lat: -44.6325, lon: 167.85611, h: 1450 }, fov: 48 },
    ],
  },
];

describe.skipIf(!E2E)("promo landscape earth — les paysages du monde, sans plan spatial", () => {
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
    `${SECONDS} s autour du monde — douze paysages cinématiques`,
    async () => {
      await app.scenario(`Vidéo promo · paysages du monde · ${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["la caméra seule", ...PARTS.map((p) => p.name), "le film encodé"]);
      await app.step("la caméra seule");
      // The exact scene settings of promo-earth and promo-landscape; common PROMO_* render settings stay authoritative.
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
      const stills: { name: string; frames: number[] }[] = [];
      const checks: { pipeline: string; lost: string | null }[] = [];
      for (const [i, p] of PARTS.entries()) {
        const eye = p.keys[0]!.at;
        const sun = azAltAt("sun", (eye.lat * Math.PI) / 180, (eye.lon * Math.PI) / 180, eye.h, Date.parse(p.utc));
        // Geometric light check using the game's ephemerides; local relief/cloud shadows still need visual review.
        expect(sun.alt, `${p.name}: the Sun above the horizon`).toBeGreaterThan(3);
        expect(sun.alt, `${p.name}: low cinematic light`).toBeLessThan(30);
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
        // Date jumps and the hidden craft's repositioning are never captured. Only the low terrestrial path is filmed.
        await D.play({ kind: "path", keys: p.keys, hold: seconds, label: p.name });
        await D.exposed();
        console.log(`  ▶ ${i + 1}/${PARTS.length} · ${p.name} · ${seconds.toFixed(2)} s · ${p.utc} · soleil ${sun.alt.toFixed(1)}°`);
        await D.roll(seconds, async (t) => {
          if (Math.abs(t - Math.round(t)) > 1e-6) return;
          const check = await app.js<{ pipeline: string; lost: string | null }>(`(() => ({
            pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)),
            lost: document.querySelector(".craft-lost")?.textContent ?? null
          }))()`);
          checks.push(check);
          await app.progress(`${i + 1}/${PARTS.length} · ${p.name} · ${t.toFixed(0)}/${SECONDS} s`, JSON.stringify(check));
        });
        // PROMO_FPS=game is measured at the first roll; use that rate for actual frames and all remaining boundaries.
        frames = Math.round(SECONDS * D.fps);
        if (frames < PARTS.length) throw new Error(`PROMO_S too short at ${D.fps} fps: need at least ${PARTS.length} frames`);
        doneFrames += Math.round(seconds * D.fps);
        stills.push({
          name: p.name,
          frames: [0.1, 0.5, 0.9].map((u) => from + Math.max(1, Math.ceil((doneFrames - from) * u))),
        });
        await app.stepDone(`${doneFrames - from} images`);
      }

      await app.step("le film encodé");
      for (const [i, s] of stills.entries()) {
        for (const [j, frame] of s.frames.entries()) {
          writeFileSync(
            join(DIR, `landscape-${String(i + 1).padStart(2, "0")}-${j + 1}.png`),
            readFileSync(join(DIR, "frames", `${String(frame).padStart(5, "0")}.png`)),
          );
        }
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

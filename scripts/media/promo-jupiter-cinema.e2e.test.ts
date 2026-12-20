import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// tool-media. 36 s AAA cinematic showcase of Jupiter's colossal clouds and 155 km chaotic breaking roller,
// putting the storm wall in scale perspective against Jupiter's planet-wide bands, 30 km supercell towers,
// vast golden cloud ocean, towering summit plumes and north polar twilight eyewall.
// PROMO_JUP_PREVIEW=1 captures 3 key frames per act (18 PNGs in ~30 s) to verify framing before full render.
const PREVIEW = process.env.PROMO_JUP_PREVIEW === "1";
const T0 = 109.6;
const SPM = 492.5490947;
const TURN = (9.925 * 3600) / SPM;
const T_PM = T0 + 49.7 + 0.16 * TURN;

interface Act {
  id: string;
  label: string;
  hold: number;
  time: number;
  warp: number;
  exposure: number;
  bloom: number;
  keys: PathKey[];
}

const ACTS: Act[] = [
  {
    id: "01-orbite",
    label: "Orbite — L'échelle planétaire de Jupiter",
    hold: 5,
    time: T_PM,
    warp: 1,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: -13.0, lon: 96.0, h: 34_000_000 }, look: { lat: -18.5, lon: 124.0, h: 0 }, fov: 44, roll: -6 },
      { u: 0.5, at: { lat: -16.2, lon: 108.0, h: 15_000_000 }, look: { lat: -19.2, lon: 126.0, h: 0 }, fov: 40, roll: -1 },
      { u: 1, at: { lat: -18.4, lon: 118.0, h: 5_200_000 }, look: { lat: -19.8, lon: 127.0, h: 0 }, fov: 36, roll: 3 },
    ],
  },
  {
    id: "02-supercellules",
    label: "Supercellules — La mer de nuages (30 km)",
    hold: 5,
    time: T_PM,
    warp: 2,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: -4.25, lon: 113.5, h: 58_000 }, heading: 124, pitch: -12, fov: 62, roll: 5 },
      { u: 0.5, at: { lat: -4.48, lon: 114.05, h: 51_000 }, heading: 119, pitch: -9, fov: 56, roll: 1 },
      { u: 1, at: { lat: -4.72, lon: 114.6, h: 46_000 }, heading: 114, pitch: -6, fov: 50, roll: -3 },
    ],
  },
  {
    id: "03-echelle",
    label: "L'Échelle — Montée depuis la mer de nuages vers le mur (155 km)",
    hold: 7,
    time: T0,
    warp: 2,
    exposure: -0.12,
    bloom: 0.038,
    keys: [
      // Starts cleanly above the open golden valley sea (lat 0.24 deg, 58 km), looking down at the 25 km cloud ocean,
      // then sweeps forward & cranes upward to 92 km while tilting up and compressing with telephoto to reveal the 155 km wall!
      { u: 0, at: { lat: 0.24, lon: 77.84, h: 58_000 }, heading: 124, pitch: -8, fov: 60, roll: -4 },
      { u: 0.48, at: { lat: 0.165, lon: 77.875, h: 78_000 }, heading: 117, pitch: 4, fov: 49, roll: 1 },
      { u: 1, at: { lat: 0.126, lon: 77.905, h: 92_000 }, heading: 112, pitch: 11, fov: 41, roll: 0 },
    ],
  },
  {
    id: "04-deferlante",
    label: "La Déferlante — Survol incliné au ras de la vague",
    hold: 7,
    time: T0,
    warp: 2,
    exposure: -0.12,
    bloom: 0.038,
    keys: [
      { u: 0, at: { lat: 0.136, lon: 77.882, h: 82_000 }, heading: 120, pitch: 8, fov: 46, roll: 6 },
      { u: 0.5, at: { lat: 0.13, lon: 77.91, h: 88_000 }, heading: 111, pitch: 10, fov: 43, roll: 2 },
      { u: 1, at: { lat: 0.122, lon: 77.94, h: 80_000 }, heading: 102, pitch: 7, fov: 46, roll: -4 },
    ],
  },
  {
    id: "05-crete",
    label: "La Crête — Survol des sommets vers l'abîme",
    hold: 7,
    time: T0,
    warp: 2,
    exposure: -0.12,
    bloom: 0.038,
    keys: [
      { u: 0, at: { lat: 0.114, lon: 33.88, h: 84_000 }, heading: 95, pitch: 10, fov: 52, roll: -5 },
      { u: 0.5, at: { lat: 0.106, lon: 33.905, h: 112_000 }, heading: 103, pitch: 1, fov: 48, roll: 1 },
      { u: 1, at: { lat: 0.098, lon: 33.932, h: 140_000 }, heading: 114, pitch: -9, fov: 56, roll: 5 },
    ],
  },
  {
    id: "06-pole",
    label: "L'Œil Polaire — Crépuscule sur le cyclone nord",
    hold: 5,
    time: T_PM,
    warp: 2,
    exposure: -0.75,
    bloom: 0.045,
    keys: [
      { u: 0, at: { lat: 88.62, lon: 22.0, h: 62_000 }, look: { lat: 89.4, lon: 120.0, h: 0 }, fov: 64, roll: 4 },
      { u: 0.5, at: { lat: 88.58, lon: 32.0, h: 57_000 }, look: { lat: 89.4, lon: 120.0, h: 0 }, fov: 59, roll: 0 },
      { u: 1, at: { lat: 88.54, lon: 42.0, h: 52_000 }, look: { lat: 89.4, lon: 120.0, h: 0 }, fov: 54, roll: -3 },
    ],
  },
];

afterAll(stopServer);

test.skipIf(!E2E)(
  "Jupiter Cinema AAA: scale perspective, colossal clouds & chaotic rolling storm wall",
  async () => {
    const R = promoRender();
    const filmDir = promoDir(PREVIEW ? "jupiter-cinema-preview" : "jupiter-cinema-aaa");
    mkdirSync(filmDir, { recursive: true });
    const app = await App.boot({ width: R.width, height: R.height, hash: "scene=Jupiter%3A%20from%20orbit" });
    try {
      await app.js(`(() => {
        __bh.presets.zzJupCine = { ...__bh.presets["Jupiter: from orbit"], ship: false };
        __bh.game.preset("zzJupCine");
        Object.assign(__bh.settings, {
          traffic: false,
          ship: false,
          dof: false,
          motionBlur: 0,
          autoExposure: true,
          showFps: false,
        });
        document.body.classList.add("hide-ui", "film-clean");
        __bh.freeze(true);
        __bh.refresh();
        return true;
      })()`);
      await app.settled();

      if (PREVIEW) {
        const D = new Director(app, { filmDir, log: console.log });
        for (const act of ACTS) {
          await app.js(`(() => {
            __bh.setTime(${act.time});
            __bh.game.warp(${act.warp});
            Object.assign(__bh.settings, { exposure: ${act.exposure}, bloom: ${act.bloom}, camBlend: "cut" });
            __bh.refresh();
            return true;
          })()`);
          for (const k of act.keys) {
            await D.play({ kind: "path", body: "jupiter", label: act.label, hold: 1, ease: false, keys: [k, { ...k, u: 1 }] });
            await D.tick();
            await app.settled();
            const n = await app.js<number>("__bh.renderer.completedFrames");
            await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${n + 14})`, 30_000);
            const tag = Math.round(k.u * 100)
              .toString()
              .padStart(3, "0");
            await app.shot(`${filmDir}/${act.id}-u${tag}.png`);
          }
        }
        expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
        return;
      }

      const D = new Director(app, { filmDir, log: console.log });
      await D.recordPromo({ ...R, shutter: 0, prerollS: 0 });
      const actCuts: { id: string; label: string; startFrame: number; frames: number }[] = [];
      for (const act of ACTS) {
        const startFrame = D.filmed;
        await app.js(`(() => {
          __bh.setTime(${act.time});
          __bh.game.warp(${act.warp});
          Object.assign(__bh.settings, { exposure: ${act.exposure}, bloom: ${act.bloom}, camBlend: "cut" });
          __bh.refresh();
          return true;
        })()`);
        await D.compiled();
        await D.play({ kind: "path", body: "jupiter", label: act.label, hold: act.hold, ease: true, keys: act.keys });
        await D.roll(act.hold);
        actCuts.push({ id: act.id, label: act.label, startFrame, frames: D.filmed - startFrame });
      }
      const frames = D.filmed;
      console.log(await D.stop());
      await Bun.write(`${filmDir}/acts.json`, JSON.stringify({ fps: R.fps, totalFrames: frames, acts: actCuts }, null, 2));
      const cuts = await Bun.file(`${filmDir}/cuts.json`).json();
      expect(cuts.frames).toBe(frames);
      expect(frames).toBeGreaterThan(0);
      expect(cuts.render.drift).toEqual([]);
      expect(promoKernels(cuts).failed).toEqual([]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  promoTimeout(3_600_000),
);

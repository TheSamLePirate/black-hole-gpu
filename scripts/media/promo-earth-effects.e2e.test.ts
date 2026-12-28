import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { earthEffectAirReady, earthEffectShots, type EarthEffectAirState } from "../../tests/e2e/lib/promo-earth-effects";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// Earth optical effects: two rainbows over Tarifa, crepuscular rays, a refracted setting Sun, an inferior and a superior mirage.
// Based on sky-showcase, sunset-sun-rays, mirage-sun and mirage-tables, and their weather/rainbowPhase/airBend code.
// No aircraft or space view: the free eye over the sea, the hidden craft kept in vacuum. No all-sun/all-rain debug shader trick.
// The warmSea/inversion profiles are illustrative simulations, not a forecast or an observation of actual atmospheric conditions.
// Classification: tool-media. WGS84 path heights are MSL; Director adds the geoid before film.eye.
// Duration: render/data dependent, not measured; budget 2 h × pixel ratio². Default film 76 s; PROMO_S scales all six shots.
// Done when: all six shots encoded at the requested frame count, raster/render settings held, the refraction and mirage tables
// published at the eye's height, authored weather held, no page/GPU error; three stills per shot and effects.json saved.
// These checks prove the setup and capture, not the optical visibility of a rainbow or the beauty of a mirage: review the stills.

const SHOTS = earthEffectShots();
const NATURAL_SECONDS = SHOTS.reduce((s, p) => s + p.seconds, 0);
const SECONDS = Number(process.env.PROMO_S ?? NATURAL_SECONDS);
if (!Number.isFinite(SECONDS) || SECONDS < 1 || SECONDS > 120) throw new Error("PROMO_S: expected 1–120 seconds");
// Like promo-sky: each sky ray its pixel. Lens ghosts and motion blur can hide the thin, distorted solar rim.
const R = { ...promoRender(), subsampling: 1 as const, flare: 0 };
const DIR = promoDir("earth-effects");
const LIMIT = promoTimeout(7_200_000);

interface Sample {
  t: number;
  date: string;
  pipeline: string;
  mirage: string;
  refraction: boolean;
  refrPublished: string;
  rain: number;
  weatherKind: string;
  sun: { altDeg: number; apparentAltDeg: number; azDeg: number };
  lost: string | null;
}

describe.skipIf(!E2E)("promo earth effects — pluie, réfraction et mirages", () => {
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
    `${SECONDS} s d’effets atmosphériques terrestres`,
    async () => {
      await app.scenario(`Vidéo promo · arc-en-ciel, coucher réfracté, mirages · ${SECONDS} s · ${promoLabel(R)}`);
      app.steps(["la caméra et les effets", ...SHOTS.map((p) => p.name), "le film encodé"]);
      await app.step("la caméra et les effets");
      await app.js(`(() => {
        Object.assign(__bh.settings, { traffic: false, ship: false, detailReach: "veryFar", earthScenery: "high",
          earthOrtho: true, earthOverture: true, volumetricClouds: true, refraction: true, mirage: "off", wind: 1 });
        __bh.renderer.debugSkipShip = true; __bh.renderer.mirageProfile = "off";
        __bh.renderer.mirageOneColour = false; __bh.freeze(true); __bh.refresh(); return 1;
      })()`);
      await app.settled(60_000);
      await app.stepDone("caméra libre, réfraction et nuages volumétriques");

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, shutter: 0, prerollS: 0 });
      let totalFrames = Math.round(SECONDS * D.fps);
      let doneFrames = 0;
      let weight = 0;
      const out: {
        id: string;
        name: string;
        from: string;
        to: string;
        warp: number;
        mirage: string;
        frames: number[];
        samples: Sample[];
      }[] = [];
      for (const [i, p] of SHOTS.entries()) {
        if (totalFrames < SHOTS.length) throw new Error(`PROMO_S too short at ${D.fps} fps: need at least ${SHOTS.length} frames`);
        const fromFrame = doneFrames;
        weight += p.seconds;
        const toFrame = Math.round((weight / NATURAL_SECONDS) * totalFrames);
        const hold = (toFrame - fromFrame) / D.fps;
        if (!(hold > 0)) throw new Error(`${p.id}: no frames allocated`);
        await app.scenario(`promo-earth-effects · ${i + 1}/${SHOTS.length} · ${p.name}`);
        await app.step(p.name);
        // Reset at the cut, using the same baseline as promo-earth. The date/placement are outside the captured frames.
        await D.scene(`
          __bh.game.setDate(${JSON.stringify(new Date(p.from).toISOString())});
          __bh.game.orbit("earth", { altKm: 400, inc: 51.6 });
          Object.assign(__bh.settings, { weather: "fair", earthClouds: 0, refraction: true, mirage: ${JSON.stringify(p.mirage)},
            autoExposure: true, exposure: 0, bloom: ${p.discEV === undefined ? 0.05 : 0} });
          __bh.renderer.mirageProfile = "off"; __bh.renderer.mirageOneColour = false;
          __bh.camera.weatherReal = __bh.renderer.weatherReal = null;
          __bh.game.warp(1); __bh.freeze(true);
        `);
        await D.play({ kind: "path", keys: p.keys, hold, label: p.name, preroll: 0 });
        // Draw the fair cut once before real: weatherHere sees a setting change and installs the authored weather without a 20 s fade.
        const before = await app.js<number>("__bh.film.converge(2)");
        await app.waitFor(`__bh.renderer.completedFrames >= ${before + 2}`, 30_000);
        await app.js(`(() => {
          const w = ${JSON.stringify(p.weather)};
          __bh.camera.weatherReal = __bh.renderer.weatherReal = w;
          __bh.settings.weather = "real"; __bh.film.converge(2); __bh.refresh(); return 1;
        })()`);
        await D.compiled();
        // A worker finishing a table does not mean it belonged to this eye: match the profile AND its MSL height.
        // These CPU builders advance in slices on rendered frames. Keep frames flowing during preparation,
        // and record each condition separately: a bare false gives no clue which table failed to publish.
        let airReady = false;
        const airStart = Date.now();
        let airLog = Number.NEGATIVE_INFINITY;
        let airState: EarthEffectAirState | null = null;
        while (Date.now() - airStart < 60_000) {
          const state = await app.js<EarthEffectAirState>(`(() => {
            const r = __bh.renderer; __bh.touch(); __bh.film.converge(8);
            return {
              refrOn: r.refrTablesOn, refr: r.refrPublished, refrRow: r.refrBuilder?.row, refrLimb: r.refrBuilder?.limb,
              tlutOn: r.tlutOn, tlut: r.tlutPublished, tlutRow: r.tlutBuilder?.row, msRow: r.tlutBuilder?.msRow,
              mirage: r.mirageNow, completed: r.completedFrames, film: __bh.film.state() };
          })()`);
          airState = state;
          if (earthEffectAirReady(state, p.mirage, p.keys[0]!.at.h)) {
            airReady = true;
            console.log(`  air ready: ${JSON.stringify(state)}`);
            break;
          }
          if (Date.now() - airLog >= 10_000) {
            airLog = Date.now();
            console.log(`  air waiting: ${JSON.stringify(state)}`);
            writeFileSync(join(DIR, `${p.id}-air-wait.json`), JSON.stringify(state, null, 2));
          }
          await app.progress(`${p.id} · préparation de l’air · ${Math.round((Date.now() - airStart) / 1000)}/60 s`, JSON.stringify(state));
          await Bun.sleep(200);
        }
        writeFileSync(join(DIR, `${p.id}-air-wait.json`), JSON.stringify(airState, null, 2));
        if (!airReady) throw new Error(`${p.id}: atmospheric tables not ready: ${JSON.stringify(airState)}`);
        await D.exposed();
        if (p.discEV !== undefined) {
          await app.js(`(() => {
            __bh.settings.autoExposure = false; __bh.settings.exposure = __bh.renderer.autoEV + ${p.discEV};
            __bh.film.converge(2); return 1;
          })()`);
        }
        // The entire intended solar interval survives a shorter preview; no pre-roll advances it before capture.
        const warp = (p.to - p.from) / (1000 * hold);
        await app.js(`(() => { __bh.game.warp(${warp}); __bh.freeze(true); return 1; })()`);
        const row = {
          id: p.id,
          name: p.name,
          from: new Date(p.from).toISOString(),
          to: new Date(p.to).toISOString(),
          warp,
          mirage: p.mirage,
          frames: [] as number[],
          samples: [] as Sample[],
        };
        out.push(row);
        console.log(`  ▶ ${i + 1}/${SHOTS.length} · ${p.name} · ${hold.toFixed(2)} s · ×${warp.toFixed(2)} · ${row.from}`);
        await D.roll(hold, async (t) => {
          if (row.samples.length && Math.abs(t - Math.round(t)) > 1e-6) return;
          const sample = await app.js<Sample>(`(() => {
            const r = __bh.renderer, sky = __bh.camera.skyInfo({ layered: false });
            return { t: ${t}, date: __bh.game.date(), pipeline: String(r.earthPipelineNow(__bh.settings)),
              mirage: r.mirageNow, refraction: __bh.settings.refraction, refrPublished: r.refrPublished,
              rain: r.weatherReal?.rain ?? -1, weatherKind: r.weatherReal?.kind ?? "", sun: sky?.sun ?? null,
              lost: document.querySelector(".craft-lost")?.textContent ?? null };
          })()`);
          row.samples.push(sample);
          expect(sample.pipeline).toBe("raster");
          expect(sample.refraction).toBe(true);
          expect(sample.refrPublished).toBeTruthy();
          expect(sample.rain).toBe(p.weather.rain);
          expect(sample.weatherKind).toBe(p.weather.kind);
          expect(sample.lost).toBeNull();
          expect(sample.sun).toBeTruthy();
          if (p.mirage === "off") expect(sample.mirage).toBe("");
          else expect(sample.mirage.startsWith(`${p.mirage}@`)).toBe(true);
          await app.progress(
            `${i + 1}/${SHOTS.length} · ${p.id} · ${t.toFixed(0)}/${SECONDS} s`,
            `Soleil ${sample.sun.altDeg.toFixed(2)}° · ${sample.mirage || "air ordinaire"}`,
          );
        });
        // The first roll can measure PROMO_FPS=game. Subsequent boundaries use the actual rate.
        totalFrames = Math.round(SECONDS * D.fps);
        doneFrames += Math.round(hold * D.fps);
        row.frames = [0.1, 0.5, 0.9].map((u) => fromFrame + Math.max(1, Math.ceil((doneFrames - fromFrame) * u)));
        await app.stepDone(`${doneFrames - fromFrame} images · ${p.mirage === "off" ? "réfraction atmosphérique" : `${p.mirage} simulé`}`);
      }

      await app.step("le film encodé");
      for (const row of out) {
        for (const [j, frame] of row.frames.entries()) {
          writeFileSync(join(DIR, `${row.id}-${j + 1}.png`), readFileSync(join(DIR, "frames", `${String(frame).padStart(5, "0")}.png`)));
        }
      }
      writeFileSync(join(DIR, "effects.json"), JSON.stringify(out, null, 2));
      await app.js(`(() => { __bh.game.warp(1); __bh.settings.mirage = "off"; return 1; })()`);
      const film = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      console.log(`  film: ${film}`);
      expect(out).toHaveLength(SHOTS.length);
      expect(cuts.frames).toBe(totalFrames);
      expect(cuts.render.drift).toEqual([]);
      expect(kernels.failed).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images · ${kernels.gaveUp} attentes de données abandonnées · ${film}`);
    },
    LIMIT,
  );
});

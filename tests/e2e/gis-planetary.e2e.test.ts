import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// Planetary GIS viewer on the Moon and Mars (docs/PLAN-GIS-LUNE-MARS-AAA.md LM0–LM6):
// 1 boot · 2 Moon geology (NASA Moon Trek EQ WMTS) draped on LOLA relief + pixel diff ·
// 3 Moon missions (20 sites) + Apollo 11 LM Eagle 3D sample (NASA Public Domain, LM5) + ground picking + sketch/measure ·
// 4 Moon South Pole Shackleton (-89.67°) polar azimuthal equidistant draping (LOLA PSR, LM6) ·
// 5 Mars geology (USGS SIM 3292 EQ WMTS) over Valles Marineris + pixel diff ·
// 6 Mars Jezero: Perseverance live traverse & waypoints (NASA MMGIS via proxy) + HiRISE 25 cm + Perseverance & Ingenuity 3D ·
// 7 2D Atlas on Mars with GIS layers · 8 console errors.
// Shots in remote-results/gis-planetary/.
afterAll(stopServer);

const OUT = "remote-results/gis-planetary";
const HASH = "scene=game:artemis";

test.skipIf(!E2E)(
  "Planetary GIS (Moon & Mars, LM0–LM6): EQ WMTS drape, polar South Pole PSR, live NASA MMGIS rovers, NASA 3D samples, 2D Atlas",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · Lune : géologie 1:5M drapée",
      "3 · Lune : Apollo 11 LM 3D + missions + clic/mesure",
      "4 · Lune : Pôle Sud Shackleton PSR (polaire LM6)",
      "5 · Mars : géologie SIM 3292 drapée",
      "6 · Mars : Jezero Perseverance live + HiRISE + 3D",
      "7 · Mars : carte 2D Atlas",
      "8 · erreurs",
    ]);

    const drapeSettled = async (maxTicks = 60) => {
      let last = "";
      let still = 0;
      for (let k = 0; k < maxTicks && still < 3; k++) {
        await Bun.sleep(500);
        const d = await app.js<Record<string, unknown> | null>("(__bh.touch(), __bh.gis.state().drape)");
        const key = JSON.stringify([d?.made, d?.uploads, (d?.tiles as { loaded?: number })?.loaded]);
        still = d?.shown && key === last && !d?.partial ? still + 1 : 0;
        last = key;
      }
      return app.js<{ shown?: boolean; levels?: number[]; tiles?: { loaded?: number; failed?: number } } | null>("__bh.gis.state().drape");
    };

    const shot = async (file: string) => {
      await app.js("(__bh.freeze(true), __bh.touch(), true)");
      await Bun.sleep(1000);
      await app.shot(file);
      await app.js("(__bh.freeze(false), true)");
    };

    const changed = async (a: string, b: string) => {
      const A = readPng(new Uint8Array(await Bun.file(a).arrayBuffer()));
      const B = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
      const y0 = Math.floor(A.height * 0.1);
      let n = 0,
        all = 0;
      for (let y = y0; y < A.height; y++)
        for (let x = 0; x < A.width; x++) {
          const i = (y * A.width + x) * A.channels;
          all++;
          if (
            Math.abs(A.data[i]! - B.data[i]!) > 20 ||
            Math.abs(A.data[i + 1]! - B.data[i + 1]!) > 20 ||
            Math.abs(A.data[i + 2]! - B.data[i + 2]!) > 20
          )
            n++;
        }
      return n / all;
    };

    try {
      // 1. Boot into free camera without craft
      await app.step("1 · caméra libre");
      await app.js(`(Object.assign(__bh.settings, { ship: false, dof: false, motionBlur: 0 }), __bh.touch(), true)`);
      await Bun.sleep(600);
      const cats = await app.js<{ moon: number; mars: number }>(
        `({ moon: __bh.gis.catalogue("moon").length, mars: __bh.gis.catalogue("mars").length })`,
      );
      check(cats.moon >= 10 && cats.mars >= 12, `catalogue populated (moon=${cats.moon}, mars=${cats.mars})`);
      await app.stepDone(`moon=${cats.moon}, mars=${cats.mars}`);

      // 2. Moon: Unified Geologic Map (EQ WMTS) draped over Copernicus
      await app.step("2 · Lune : géologie 1:5M drapée");
      const mGeol = await app.js<{ sourceId: string | null; why: string | null }>(`__bh.gis.fromCatalogue("moon-geol-unified")`);
      check(!!mGeol.sourceId && !mGeol.why, `moon-geol-unified added (${mGeol.sourceId}, why=${mGeol.why})`);
      const dMoon = await drapeSettled(45);
      check(!!dMoon?.shown && (dMoon.tiles?.loaded ?? 0) > 0, `Moon geology draped (shown=${dMoon?.shown}, tiles=${dMoon?.tiles?.loaded})`);
      await shot(`${OUT}/01-moon-geology.png`);
      // Bare Moon witness (hide layer, compare pixels)
      await app.js(`__bh.gis.globalOpacity(0)`);
      await Bun.sleep(800);
      await shot(`${OUT}/01b-moon-bare.png`);
      await app.js(`__bh.gis.globalOpacity(1)`);
      const diffMoon = await changed(`${OUT}/01-moon-geology.png`, `${OUT}/01b-moon-bare.png`);
      check(diffMoon > 0.04, `Moon geology changes ${(diffMoon * 100).toFixed(1)} % of view (> 4 %)`);
      await app.stepDone(`${(diffMoon * 100).toFixed(1)} % pixels`);

      // 3. Moon: missions + Apollo 11 LM Eagle 3D sample + measure/sketch
      await app.step("3 · Lune : Apollo 11 LM 3D + missions");
      await app.js(`__bh.gis.remove(${JSON.stringify(mGeol.sourceId)})`);
      const mMiss = await app.js<{ sourceId: string | null; why: string | null }>(`__bh.gis.fromCatalogue("moon-missions")`);
      check(!!mMiss.sourceId && !mMiss.why, `moon-missions added (${mMiss.sourceId})`);
      const lmSid = await app.js<string | null>(`__bh.gis.example("apollo11-lm")`);
      check(!!lmSid, `Apollo 11 LM 3D sample added (${lmSid})`);
      // Wait up to 25 s for worker to mesh & place Apollo 11 LM
      let lmDrawn = 0;
      for (let k = 0; k < 50; k++) {
        await Bun.sleep(500);
        const st = await app.js<{ drawn: number; made: number; failed: number }>("(__bh.touch(), __bh.gis.state().models)");
        if (st && st.drawn > 0) {
          lmDrawn = st.drawn;
          break;
        }
      }
      check(lmDrawn >= 1, `Apollo 11 LM drawn in 3D view (drawn=${lmDrawn})`);
      await shot(`${OUT}/02-moon-apollo11-lm.png`);
      // Measure 1° on Moon = 30 323 m
      const mRes = await app.js<{ length: number }>(
        `(__bh.gis.measure("distance"), __bh.gis.measureAdd(0, 0), __bh.gis.measureAdd(1, 0), __bh.gis.measure())`,
      );
      check(Math.abs(mRes.length - 30323.35) < 50, `Moon 1° geodesic measure = ${Math.round(mRes.length)} m (expected ~30 323 m)`);
      await app.js(`__bh.gis.measure(null)`);
      await app.stepDone(`LM drawn=${lmDrawn}`);

      // 4. Moon South Pole: Shackleton (-89.67°) polar draping (LM6)
      await app.step("4 · Lune : Pôle Sud Shackleton PSR (polaire)");
      const psr = await app.js<{ sourceId: string | null; why: string | null }>(`__bh.gis.fromCatalogue("moon-psr-south")`);
      check(!!psr.sourceId && !psr.why, `moon-psr-south added (${psr.sourceId})`);
      await app.js(`__bh.gis.look({ lat: -89.4, lon: 129.78, agl: 18000 }, { lat: -89.67, lon: 129.78, agl: 0 })`);
      const dPole = await drapeSettled(40);
      check(!!dPole?.shown, `South Pole Shackleton draped in polar mode (shown=${dPole?.shown}, tiles=${dPole?.tiles?.loaded})`);
      await shot(`${OUT}/03-moon-south-pole-psr.png`);
      await app.js(`__bh.gis.remove(${JSON.stringify(psr.sourceId)})`);
      await app.stepDone(`polar shown=${dPole?.shown}`);

      // 5. Mars: USGS SIM 3292 Global Geology draped over Valles Marineris
      await app.step("5 · Mars : géologie SIM 3292 drapée");
      const rGeol = await app.js<{ sourceId: string | null; why: string | null }>(`__bh.gis.fromCatalogue("mars-sim3292-geology")`);
      check(!!rGeol.sourceId && !rGeol.why, `mars-sim3292-geology added (${rGeol.sourceId}, why=${rGeol.why})`);
      const dMars = await drapeSettled(45);
      check(!!dMars?.shown && (dMars.tiles?.loaded ?? 0) > 0, `Mars geology draped (shown=${dMars?.shown}, tiles=${dMars?.tiles?.loaded})`);
      await shot(`${OUT}/04-mars-geology.png`);
      await app.js(`__bh.gis.globalOpacity(0)`);
      await Bun.sleep(800);
      await shot(`${OUT}/04b-mars-bare.png`);
      await app.js(`__bh.gis.globalOpacity(1)`);
      const diffMars = await changed(`${OUT}/04-mars-geology.png`, `${OUT}/04b-mars-bare.png`);
      check(diffMars > 0.04, `Mars geology changes ${(diffMars * 100).toFixed(1)} % of view (> 4 %)`);
      await app.js(`__bh.gis.remove(${JSON.stringify(rGeol.sourceId)})`);
      await app.stepDone(`${(diffMars * 100).toFixed(1)} % pixels`);

      // 6. Mars Jezero: Perseverance live NASA MMGIS traverse + HiRISE 25 cm + Perseverance & Ingenuity 3D
      await app.step("6 · Mars : Jezero Perseverance live + HiRISE + 3D");
      const trav = await app.js<{ sourceId: string | null; why: string | null }>(`__bh.gis.fromCatalogue("mars-m20-traverse")`);
      check(!!trav.sourceId && !trav.why, `Perseverance live traverse loaded via proxy (${trav.sourceId}, why=${trav.why})`);
      const hirise = await app.js<{ sourceId: string | null; why: string | null }>(`__bh.gis.fromCatalogue("mars-jezero-hirise")`);
      check(!!hirise.sourceId && !hirise.why, `Jezero HiRISE 25cm added (${hirise.sourceId})`);
      const rovSid = await app.js<string | null>(`__bh.gis.example("perseverance-ingenuity")`);
      check(!!rovSid, `Perseverance & Ingenuity 3D sample added (${rovSid})`);
      let rovDrawn = 0;
      for (let k = 0; k < 60; k++) {
        await Bun.sleep(500);
        const st = await app.js<{ drawn: number; made: number; failed: number }>("(__bh.touch(), __bh.gis.state().models)");
        if (st && st.drawn >= 2) {
          rovDrawn = st.drawn;
          break;
        }
      }
      await drapeSettled(25);
      check(rovDrawn >= 1, `Perseverance & Ingenuity drawn in 3D (drawn=${rovDrawn})`);
      await shot(`${OUT}/05-mars-jezero-perseverance.png`);
      await app.stepDone(`rovers drawn=${rovDrawn}`);

      // 7. 2D Atlas on Mars
      await app.step("7 · Mars : carte 2D Atlas");
      await app.js(`(__bh.gis.open(), true)`);
      await Bun.sleep(400);
      await app.click("[data-testid=gis-map]");
      await Bun.sleep(2500);
      await app.shot(`${OUT}/06-mars-atlas-2d.png`);
      const atlasBody = await app.js<string>(
        `document.querySelector("[data-testid=atlas-body-mars]")?.getAttribute("aria-selected") ?? ""`,
      );
      check(atlasBody === "true", `2D Atlas opened directly on Mars (aria-selected=${atlasBody})`);
      await app.stepDone("Atlas 2D Mars");

      // 8. Console / page errors
      await app.step("8 · erreurs console");
      const errs = app.cdp.errors.filter((e) => !/favicon|404|Failed to load resource/i.test(e));
      check(errs.length === 0, `0 JS/WebGPU errors (${errs.length}${errs.length ? `: ${errs[0]}` : ""})`);
      await app.stepDone(`${Math.round((Date.now() - t0) / 1000)} s`);
    } finally {
      await app.close();
    }
    expect(problems).toEqual([]);
  },
  600_000,
);

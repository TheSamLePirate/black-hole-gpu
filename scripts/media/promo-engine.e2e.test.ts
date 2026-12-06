import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The promo films' engine (docs/PLAN-VIDEOS-PROMO.md PV0 — Sam, 2 Dec 2026: « raster 100 %, chaque pixel, rendu en ×1, ratio de pixel 1 ;
// voir le jeu en 24 fps et donc la vidéo en 24 fps, en 1080 ou en 720 » — « que des plans exceptionnels, avec toutes les données
// chargées »): the e2e director's promo mode films PROMO_S seconds (else 9) of an F-35 low over the Chamonix valley at the golden hour,
// a program of three shots (the director's chase; an orbit eased round it, the valley revealed; a tripod on the valley's floor the jet
// passes — PV1), frame by frame at 24 i/s — the page at 1280×720 and the raster at half scale (PROMO_FULL=1: 1920×1080 at scale 1, the
// promo films' own), pixel ratio 1, the raster at
// its full scale shading every pixel —, each frame checked while it rolls (the canvas's size, the live target's, the pipeline, the shading),
// the scene's data waited for (flightReady). Its film, cuts.json (the cuts, the data waited for, the frames' render times) and four frames
// kept.
//
// Done when: PROMO_S × 24 frames captured at the film's size, every one drawn by the raster at its scale with every pixel shaded, the film
// encoded at 24 i/s. Duration: ~5–10 min (kerr-mini: a few seconds a frame).

const SECONDS = Number(process.env.PROMO_S ?? 9);
/** the film's size and render scale: the e2e's 720p at 0.5 (Sam, 2 Dec 2026: « on fera les tests en 720@24, raster échelle 0.5, pour aller
 *  plus vite »); PROMO_FULL=1 the promo films' own, 1080p at 1 */
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("engine");
mkdirSync(DIR, { recursive: true });
/** the Chamonix valley, heading up it to the north-east, Mont Blanc on the right */
const AT = { lat: 45.89, lon: 6.83, agl: 260, hdg: 50, spd: 170 };

describe.skipIf(!E2E)("the promo films' engine — frame by frame, at the render settings asked (PROMO_*)", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s of an F-35 over Chamonix, filmed frame by frame`, async () => {
    await app.scenario(`Vidéo promo · moteur PV0/PV1 · F-35 à Chamonix, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35 en vol", "le film image par image", "le film encodé"]);

    await app.step("le F-35 en vol");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0 }); __bh.game.setDate("2026-07-10T18:40:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(
      `(() => { __bh.game.flyAt(${AT.lat}, ${AT.lon}, ${AT.agl}, ${AT.hdg}, ${AT.spd}); for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.camera.apSet({ ap: true, athr: true, alt: ${AT.agl + 1100}, hdg: (${AT.hdg} * Math.PI) / 180, spd: ${AT.spd} }); __bh.freeze(true); return 1; })()`,
    );
    await app.settled(60_000);
    await app.stepDone(`${AT.lat}, ${AT.lon} · ${AT.agl} m sol`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    // (the program — PV1's shots —: the director's chase, an orbit revealing the valley round the jet — from behind to its side, drawn
    // out, the lens opened —, then a tripod on the valley's floor 1.55 km ahead and 200 m aside — the jet there at the shot's middle: 7.5 s of film and three 0.5 s pre-rolls at 170 m/s —, passing it)
    const D2R = Math.PI / 180,
      Re = 6_371_000;
    const ahead = 1550,
      aside = 200;
    const e = ahead * Math.sin(AT.hdg * D2R) + aside * Math.cos(AT.hdg * D2R),
      n = ahead * Math.cos(AT.hdg * D2R) - aside * Math.sin(AT.hdg * D2R);
    const tri = { lat: AT.lat + n / (D2R * Re), lon: AT.lon + e / (D2R * Re * Math.cos(AT.lat * D2R)) };
    const third = SECONDS / 3;
    await D.program([
      { kind: "own", mount: "director", cine: "chase", hold: third, label: "the director's chase" },
      // (from behind to its right flank — 0° behind, 90° its right —, closing in from 40 m to 25 m, on its local horizon: the free camera
      // placed each frame by the director)
      {
        kind: "orbit",
        yaw: [10, 100],
        pitch: [10, 4],
        dist: [40, 25],
        fov: [55, 48],
        hold: third,
        label: "the reveal: round it, the valley opening",
      },
      { kind: "tripod", lat: tri.lat, lon: tri.lon, h: 3, hold: third, label: "from the valley's floor, the jet passing" },
    ]);
    const checks: { t: number; canvas: number[]; live: number[] | null; pipeline: string; shading: string; shot: string }[] = [];
    await D.roll(SECONDS, async (t) => {
      // (each second: what draws the frame — the sky clear: the Earth's cloud map off, earthClouds 0, a scene's choice)
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      checks.push(
        await app.js(`(() => { const c = document.querySelector("#view"); const L = __bh.renderer.live;
          return { t: ${t}, canvas: [c.width, c.height], live: L ? [L.width, L.height] : null,
            pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)), shading: String(__bh.settings.earthRasterShading),
            shot: __bh.camera.spectating ? "spectator:" + __bh.camera.viewController().s.subjectView : String(__bh.settings.shipMount) }; })()`),
      );
    });
    for (const [i, k] of [0, 0.2, 0.4, 0.5, 0.6, 0.75, 0.9, 0.99].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
    const film = await D.stop();
    console.log(`  checks: ${JSON.stringify(checks)}`);
    await app.stepDone(`${SECONDS * D.fps} images`);

    await app.step("le film encodé");
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(
      `  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, data waits ${JSON.stringify(cuts.dataWaits)}`,
    );
    expect(cuts.frames).toBe(SECONDS * D.fps);
    // (the three shots drawn: the chase's mount, the orbit's, the free camera's tower)
    const shots = checks.map((c) => c.shot);
    expect(shots[0]).toBe("director");
    expect(shots.at(-1)).toBe("spectator:tower");
    for (const c of checks) {
      expect(c.canvas).toEqual([Math.round(SIZE.width * R.pixelRatio), Math.round(SIZE.height * R.pixelRatio)]);
      if (c.live)
        expect(c.live).toEqual([Math.round(SIZE.width * R.pixelRatio * SIZE.scale), Math.round(SIZE.height * R.pixelRatio * SIZE.scale)]);
      expect(c.pipeline).toBe("raster");
      expect(c.shading).toBe(R.shading);
    }
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});

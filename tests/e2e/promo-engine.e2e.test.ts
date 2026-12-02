import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";

// The promo films' engine (docs/PLAN-VIDEOS-PROMO.md PV0 — Sam, 2 Dec 2026: « raster 100 %, chaque pixel, rendu en ×1, ratio de pixel 1 ;
// voir le jeu en 24 fps et donc la vidéo en 24 fps, en 1080 ou en 720 » — « que des plans exceptionnels, avec toutes les données
// chargées »): the e2e director's promo mode films PROMO_S seconds (else 5) of an F-35 low over the Chamonix valley at the golden hour,
// two shots (the director's chase, then an orbit about it), frame by frame at 24 i/s — the page at 1920×1080, pixel ratio 1, the raster at
// its full scale shading every pixel —, each frame checked while it rolls (the canvas's size, the live target's, the pipeline, the shading),
// the scene's data waited for (flightReady). Its film, cuts.json (the cuts, the data waited for, the frames' render times) and four frames
// kept.
//
// Done when: PROMO_S × 24 frames captured at 1920×1080, every one drawn by the raster at scale 1 with every pixel shaded, the film
// encoded at 24 i/s. Duration: ~5–10 min (kerr-mini: a few seconds a frame).

const SECONDS = Number(process.env.PROMO_S ?? 5);
const DIR = process.env.E2E_SHOTS ?? "remote-results/promo-engine";
mkdirSync(DIR, { recursive: true });
/** the Chamonix valley, heading up it to the north-east, Mont Blanc on the right */
const AT = { lat: 45.89, lon: 6.83, agl: 260, hdg: 50, spd: 170 };

describe.skipIf(!E2E)("the promo films' engine — frame by frame, raster ×1, every pixel, 24 i/s", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1920, height: 1080, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s of an F-35 over Chamonix, filmed frame by frame`, async () => {
    await app.scenario(`Vidéo promo · moteur PV0 · F-35 à Chamonix, ${SECONDS} s en 1080p24, raster ×1, chaque pixel`);
    app.steps(["le F-35 en vol", "le film image par image", "le film encodé"]);

    await app.step("le F-35 en vol");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0 }); __bh.game.setDate("2026-07-10T18:40:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(
      `(() => { __bh.game.flyAt(${AT.lat}, ${AT.lon}, ${AT.agl}, ${AT.hdg}, ${AT.spd}); for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.camera.apSet({ ap: true, athr: true, alt: ${AT.agl + 1100}, hdg: (${AT.hdg} * Math.PI) / 180, spd: ${AT.spd} }); return 1; })()`,
    );
    await app.settled(60_000);
    await app.stepDone(`${AT.lat}, ${AT.lon} · ${AT.agl} m sol`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ fps: 24, width: 1920, height: 1080 });
    await D.play({ kind: "own", mount: "director", cine: "chase", hold: SECONDS, label: "the director's chase" });
    const checks: { t: number; canvas: number[]; live: number[] | null; pipeline: string; shading: string }[] = [];
    await D.roll(SECONDS, async (t) => {
      // (each second, and the shot's change: what draws the frame — the sky clear: the Earth's cloud map off, earthClouds 0, a scene's choice)
      if (Math.abs(t - Math.round(t)) > 1e-6 && Math.abs(t - SECONDS / 2) > 1 / 48) return;
      if (Math.abs(t - SECONDS / 2) < 1 / 48)
        await D.play({ kind: "own", mount: "around", yaw: 150, pitch: 12, dist: 55, hold: SECONDS, label: "around it, the valley behind" });
      checks.push(
        await app.js(`(() => { const c = document.querySelector("#view"); const L = __bh.renderer.live;
          return { t: ${t}, canvas: [c.width, c.height], live: L ? [L.width, L.height] : null,
            pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)), shading: String(__bh.settings.earthRasterShading) }; })()`),
      );
    });
    for (const [i, k] of [0, 0.3, 0.6, 0.95].map((x) => [x, Math.max(1, Math.round(x * SECONDS * 24))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
    const film = await D.stop();
    console.log(`  checks: ${JSON.stringify(checks)}`);
    await app.stepDone(`${SECONDS * 24} images`);

    await app.step("le film encodé");
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    console.log(
      `  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, data waits ${JSON.stringify(cuts.dataWaits)}`,
    );
    expect(cuts.frames).toBe(SECONDS * 24);
    for (const c of checks) {
      expect(c.canvas).toEqual([1920, 1080]);
      if (c.live) expect(c.live).toEqual([1920, 1080]);
      expect(c.pipeline).toBe("raster");
      expect(c.shading).toBe("every");
    }
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});

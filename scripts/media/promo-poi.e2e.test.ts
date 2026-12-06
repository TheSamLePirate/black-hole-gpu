import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The craft and a place framed together (docs/PLAN-VIDEOS-PROMO.md PV2 — Sam, 2 Dec 2026: « vue de l'avion + un point d'intérêt
// (paysage, pont…) »): an F-35 from the Pacific to the Golden Gate at the summer's golden hour, 150 m over the sea — over the deck,
// under the towers' tops —, filmed frame by frame by the e2e director's promo mode: from behind it, the bridge beyond (a « poi » shot:
// the eye on the line from the bridge to the jet, the look shared, the field opened to hold both); three quarters behind it and below,
// the jet against the sky (level with it, the jet blended into the hills on the horizon — Sam, 2 Dec 2026), the bridge beyond; a tripod
// on the water off Fort Point framing the jet and the bridge as it passes. 720p at render scale 0.5 (the tool's e2e — Sam's; PROMO_FULL=1 the films' 1080p at 1).
// Each second the frame's size, pipeline and shading checked, and the jet's place, the game neither paused nor the craft lost; four
// frames kept.
//
// The tripod's shot held until the jet is well past the bridge (Sam, 2 Dec 2026): it passes over the deck's middle some 11 s in,
// turning right as it does (a cue on the film's clock: the heading hold to 140°, banked to 60°), the film ends at 15.
//
// Done when: PROMO_S × 24 frames captured (else 15 s), the data waited for none given up, the jet flying throughout, the film encoded.
// Duration: ~4–6 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 15);
/** the dark slab floating under the deck from the tripod (docs/PROBLEMES-A-REGLER.md, 2 Dec 2026): after the film, the last view
 *  drawn again with each layer switched off in turn — `slab-<n>-<layer>.png` —, and the layers' state said */
const PROBE_LAYERS = process.env.PROMO_PROBE_LAYERS === "1";
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("poi");
mkdirSync(DIR, { recursive: true });
/** 2.2 km west of the bridge, on the strait's axis, heading in with the setting sun behind */
const AT = { lat: 37.8165, lon: -122.503, msl: 150, hdg: 80, spd: 170 };
/** the bridge's middle — between its towers —, 100 m over the sea (the deck at 77, the towers' tops at 227) */
const BRIDGE = { lat: 37.81972, lon: -122.47861, h: 100 };
/** on the strait off Fort Point, 750 m south of the jet's track, west of the bridge: the tripod over open water (at Fort Point itself,
 *  4 m up, it stood against the fort's walls — its first frames dark, 2 Dec 2026) */
const FORT_POINT = { lat: 37.8128, lon: -122.481 };

describe.skipIf(!E2E)("the craft and a place framed together — the Golden Gate", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s of an F-35 to the Golden Gate, framed with it`, async () => {
    await app.scenario(`Vidéo promo · PV2 · F-35 vers le Golden Gate, avion + pont, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35 sur le détroit", "le film image par image", "le film encodé"]);

    await app.step("le F-35 sur le détroit");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0 }); __bh.game.setDate("2026-07-10T03:05:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(
      `(() => { __bh.game.flyAt(${AT.lat}, ${AT.lon}, ${AT.msl}, ${AT.hdg}, ${AT.spd}); for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.camera.apSet({ ap: true, athr: true, alt: ${AT.msl}, hdg: (${AT.hdg} * Math.PI) / 180, spd: ${AT.spd} }); __bh.freeze(true); return 1; })()`,
    );
    // (frozen where it was placed while the scene loads: flying on meanwhile, it was over the bridge when the film began, 2 Dec 2026)
    await app.settled(60_000);
    await app.stepDone(`${AT.lat}, ${AT.lon} · ${AT.msl} m`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const part = SECONDS / 15;
    await D.program([
      {
        kind: "poi",
        at: BRIDGE,
        yaw: [0, 14],
        pitch: 7,
        dist: [70, 50],
        aim: 0.55,
        hold: 4 * part,
        label: "behind the jet, the Golden Gate beyond",
      },
      {
        kind: "poi",
        at: BRIDGE,
        yaw: [28, 42],
        pitch: -8,
        dist: 90,
        aim: 0.45,
        hold: 3 * part,
        label: "three quarters behind, from below: the jet against the sky, the bridge beyond",
      },
      // (the tripod framing the bridge too: on the tower's telephoto alone the jet crossed an empty sky — 2 Dec 2026)
      {
        kind: "tripod",
        lat: FORT_POINT.lat,
        lon: FORT_POINT.lon,
        h: 6,
        with: BRIDGE,
        aim: 0.5,
        hold: 8 * part,
        label: "off Fort Point: the jet and the bridge from the water, until it is well past",
      },
    ]);
    // (a manoeuvre for the tripod's shot — Sam, 2 Dec 2026: « un virage à droite au-dessus du pont » —: just before the deck — the jet
    // over its middle some 11.2 s in —, the heading hold turned to 140°, the bank let to 60° — the hold's 30° too tame for a film)
    D.when(
      10.6 * part,
      `__bh.camera.jetModes.bankMax = (60 * Math.PI) / 180; __bh.camera.apSet({ hdg: (140 * Math.PI) / 180 });`,
      "the right turn over the bridge",
    );
    const checks: {
      t: number;
      canvas: number[];
      pipeline: string;
      shading: string;
      geo: { lat: number; lon: number; alt: number; gs: number } | null;
      animate: boolean;
      lost: string | null;
    }[] = [];
    await D.roll(SECONDS, async (t) => {
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      checks.push(
        await app.js(`(() => { const c = document.querySelector("#view");
          return { t: ${t}, canvas: [c.width, c.height], pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)), shading: String(__bh.settings.earthRasterShading),
            geo: __bh.camera.geoNow(), animate: !!__bh.settings.animate, lost: document.querySelector(".craft-lost")?.textContent ?? null }; })()`),
      );
      const k = checks.at(-1)!;
      console.log(
        `  t ${t} s · ${k.geo ? `${k.geo.lat.toFixed(5)}, ${k.geo.lon.toFixed(5)} · ${k.geo.alt.toFixed(0)} m · ${k.geo.gs.toFixed(0)} m/s` : "off the Earth"} · animate ${k.animate}${k.lost ? ` · LOST: ${k.lost}` : ""}`,
      );
    });
    if (PROBE_LAYERS) {
      // (the film holds the loop: each look drawn by three frames over the scene as it stands, then captured)
      const look = async (name: string) => {
        const c0 = await app.js<number>(`__bh.film.converge(3)`);
        await app.waitFor(`__bh.renderer.completedFrames >= ${c0 + 3}`, 20_000);
        await app.shot(join(DIR, `slab-${name}.png`));
      };
      const layers = await app.js(`(() => { const r = __bh.renderer, s = r.earthScenery?.stats?.();
        return { farLampsOn: r.farLampsOn, farBuildingsOn: r.farBuildingsOn, nearCellsOn: r.nearCellsOn, parkedCarsOn: r.parkedCarsOn,
          far: r.farLamps?.(), scene: s && { bridges: s.bridges, notableBridges: s.notableBridges, measuredBridges: s.measuredBridges, quick: s.quick } }; })()`);
      console.log(`  layers: ${JSON.stringify(layers)}`);
      await look("0-base");
      await app.js(`__bh.renderer.farLampsOn = false`);
      await look("1-far-lamps-cars-decks-off");
      await app.js(`__bh.renderer.farLampsOn = true; __bh.renderer.farBuildingsOn = false`);
      await look("2-far-buildings-off");
      await app.js(`__bh.renderer.farBuildingsOn = true; __bh.settings.earthScenery = "off"; __bh.refresh()`);
      await look("3-scenery-off");
      await app.js(`__bh.settings.earthScenery = "high"; __bh.refresh()`);
    }
    for (const [i, k] of [0.15, 0.35, 0.55, 0.85].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
    // (3 Dec 2026 — PROBLEMES « Golden Gate : flotteurs noirs ») the catalogue's bridge built, the data's pieces along it left out
    const sc = await app.js<{ notableBridges: number; notableDoubles: number; bridges: number }>(
      `(() => { const s = __bh.renderer.earthScenery.stats(); return { notableBridges: s.notableBridges, notableDoubles: s.notableDoubles, bridges: s.bridges }; })()`,
    );
    console.log(`  scene: ${JSON.stringify(sc)}`);
    const film = await D.stop();
    await app.stepDone(`${SECONDS * D.fps} images · pont célèbre ${sc.notableBridges}, doublons écartés ${sc.notableDoubles}`);
    expect(sc.notableBridges).toBeGreaterThan(0);

    await app.step("le film encodé");
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(
      `  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, black retries ${JSON.stringify(cuts.blackRetries)}`,
    );
    expect(cuts.frames).toBe(SECONDS * D.fps);
    for (const c of checks) {
      expect(c.canvas).toEqual([Math.round(SIZE.width * R.pixelRatio), Math.round(SIZE.height * R.pixelRatio)]);
      expect(c.pipeline).toBe("raster");
      expect(c.shading).toBe(R.shading);
      // (the jet flies the whole film: neither lost nor paused)
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
    }
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});

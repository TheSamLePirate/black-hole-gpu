import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";
import { promoDir, promoKernels, promoLabel, promoRender } from "./lib/promo-settings";

// The Ranger's flight (docs/PLAN-VIDEOS-PROMO.md PV5, film 6 — Sam, 3 Dec 2026: « le vol spatial en navette (Ranger) : décollage,
// orbite, aller sur la Lune, atterrissage sur une piste »): the Ranger itself, filmed frame by frame in four acts cut in time —
//   1. the Cape's pad at a July evening's golden hour: its orbital take-off by the real key U — a tripod 700 m off, the chase from under
//      it, the cockpit, a long lens from 3 km as it climbs;
//   2. in orbit, 400 km up, over the Pacific in the late afternoon: an orbit about it with the Earth's curve behind, the cockpit;
//   3. to the Moon: the craft's own relativistic voyage (settings.voyageWho « ship »: its crew's clock running τ), seen from its chase;
//      then 25 km over the Moon's terminator, the chase and the cockpit;
//   4. back on the Earth, Edwards at its golden hour: the entry autopilot's glide (`game.glideTo`) played unfilmed down to 700 m over
//      the field, then the chase and a camera beside the runway: the touch, the rollout.
// Each second the canvas, the pipeline, the craft's height and state. Done when it left the pad (over 1 km up by the end of act 1),
// its voyage arrived, it is down at Edwards on film (sink under 3 m/s), nothing lost, the settings held (`render.drift` empty), the
// sound as long as the film. Duration: ~15 min (kerr-mini, a test's film); the final render with the data waited for ~1 h.

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("ranger");
mkdirSync(DIR, { recursive: true });
/** the Cape's pad (parcours-orbite's) */
const PAD = { lat: 28.573, lon: -80.649 };

describe.skipIf(!E2E)("the Ranger — from the Cape's pad to orbit, the Moon, Edwards", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the take-off, the orbit, the Moon, the landing at Edwards", async () => {
    await app.scenario(`Vidéo promo · PV5-6 · le Ranger : décollage, orbite, Lune, Edwards, ${promoLabel(R)}`);
    app.steps(["le Ranger sur le pas de tir", "1 · le décollage", "2 · l'orbite", "3 · la Lune", "4 · Edwards", "le son et le bilan"]);

    await app.step("le Ranger sur le pas de tir");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "ranger", damage: false, traffic: false, weather: "fair", wind: 0, earthClouds: 0.3, sound: true, voyageWho: "ship", voyageBy: "auto" }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    await app.js(
      `(() => { __bh.game.setDate("2026-07-10T23:45:00Z"); __bh.game.land("earth", ${PAD.lat}, ${PAD.lon}); __bh.settings.shipMount = "cockpit";
        __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
    );
    await app.settled(90_000);
    await app.stepDone("posé au cap Canaveral, 23:45Z");

    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const checks: { t: number; lost: string | null; altKm: number; status: string }[] = [];
    const check = async (t: number, act: string) => {
      if (Math.round(t * D.fps) % D.fps !== 0) return;
      const c = await app.js<{ lost: string | null; altKm: number; status: string }>(
        `(() => { const s = __bh.game.status(); return { lost: document.querySelector(".craft-lost")?.textContent ?? null, altKm: s.altKm, status: String(s.label ?? "") }; })()`,
      );
      checks.push({ t, ...c });
      console.log(`  t ${t.toFixed(0)} s · ${act} · ${c.altKm.toFixed(2)} km · ${c.status}${c.lost ? ` · LOST: ${c.lost}` : ""}`);
    };

    await app.step("1 · le décollage");
    // (U pressed one second into the tripod's shot: the orbital take-off's autopilot)
    await D.program([
      { kind: "tripod", lat: PAD.lat - 0.0045, lon: PAD.lon - 0.0045, h: 2, hold: 6, label: "the pad from 700 m: the lift-off" },
      { kind: "chase", back: 34, up: -9, ahead: 400, fov: 55, lag: 0.3, shake: 0.35, hold: 5, label: "chased from under it" },
      { kind: "cockpit", yaw: 0, pitch: [4, 10], fov: [64, 58], hold: 4, label: "the cockpit: the sky darkening" },
      { kind: "tripod", lat: PAD.lat - 0.02, lon: PAD.lon - 0.018, h: 3, hold: 5, label: "a long lens from 3 km: the climb" },
    ]);
    let pressed = false;
    await D.roll(20, async (t) => {
      if (!pressed && t >= 1) {
        pressed = true;
        await app.press("KeyU", "u");
        console.log(`  ● ${t.toFixed(2)} s · U: the orbital take-off`);
      }
      await check(t, "take-off");
    });
    const up = await app.js<number>(`__bh.game.status().altKm`);
    expect(up).toBeGreaterThan(1);
    await app.stepDone(`${up.toFixed(1)} km au bout de 20 s`);

    await app.step("2 · l'orbite");
    // (a cut in time: in orbit over the Pacific, the Sun some 15° up — the curve of the Earth, the cloud shadows long)
    await app.js(
      `(() => { __bh.camera.pilot && (__bh.camera.pilot.throttle = 0); __bh.game.orbitOver("earth", 15, -105, { altKm: 400, inc: 51.6 });
        __bh.settings.shipMount = "cockpit"; __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
    );
    await D.program([
      { kind: "orbit", yaw: [150, 225], pitch: [12, -4], dist: [48, 30], fov: 50, hold: 7, label: "about it, the Earth's curve behind" },
      { kind: "cockpit", yaw: [0, -25], pitch: [-15, -25], fov: 62, hold: 5, label: "the cockpit: the Earth below" },
    ]);
    await D.roll(12, (t) => check(t, "orbit"));
    await app.stepDone("12 s en orbite");

    await app.step("3 · la Lune");
    // (the craft's own voyage: no pre-roll — none of it played unseen —, its end awaited frame by frame, capped at three times its
    // playback)
    const wall = 9;
    await app.js(`(__bh.settings.voyageWall = ${wall}, 1)`);
    await D.play({
      kind: "free",
      label: "the voyage to the Moon",
      hold: wall,
      preroll: 0,
      js: `if (__bh.camera.spectating) __bh.spectate(false); __bh.settings.shipMount = "chase"; __bh.refresh(); window.__goTo = __bh.goTo("moon")`,
    });
    console.log(`  goTo("moon"): ${await app.js<string | null>(`window.__goTo ?? null`)}`);
    let n = 0;
    let beta = 0;
    for (; n < wall * 3 * D.fps; n++) {
      const v = await app.js<{ beta: number } | null>(`(() => { const v = __bh.voyage(); return v ? { beta: v.beta } : null; })()`);
      if (!v && n > 2) break;
      if (v) beta = Math.max(beta, v.beta);
      await D.roll(1 / D.fps, (t) => check(t, "voyage"));
    }
    const arrived = !(await app.js<boolean>(`!!__bh.voyage()`));
    console.log(`  voyage: ${(n / D.fps).toFixed(1)} s on the film, β peak ${beta.toFixed(3)}${arrived ? "" : " — NOT ARRIVED (cap)"}`);
    expect(arrived).toBe(true);
    // (25 km over its terminator, the Sun low across the craters)
    const sun = await app.js<[number, number]>(`__bh.sys.subsolar("moon")`);
    await app.js(
      `(() => { __bh.game.orbitOver("moon", ${sun[0]}, ${((sun[1] - 78 + 540) % 360) - 180}, { altKm: 25 }); __bh.settings.shipMount = "chase";
        __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
    );
    await D.program([
      { kind: "own", mount: "chase", hold: 6, label: "25 km over the Moon's terminator" },
      { kind: "cockpit", yaw: [10, -10], pitch: [-20, -12], fov: 60, hold: 5, label: "the cockpit: the craters below" },
    ]);
    await D.roll(11, (t) => check(t, "Moon"));
    await app.stepDone(`voyage ${(n / D.fps).toFixed(1)} s, β ${beta.toFixed(2)}`);

    await app.step("4 · Edwards");
    // (a cut in time: Edwards at its golden hour, the entry autopilot's glide from 80 km out played unfilmed down to 1.4 km over the sea
    // — some 700 m over the field)
    await app.js(`(() => { __bh.game.setDate("2026-07-11T02:25:00Z"); __bh.freeze(true); return 1; })()`);
    await app.waitProgress(`__bh.relief("earth", 34.905, -117.884) > 100`, "Edwards's relief");
    const glide = await app.js<{ altKm: number; landed: boolean; fail: string | null }>(`(() => {
      __bh.freeze(true); __bh.settings.wind = 0; __bh.game.glideTo("Edwards"); __bh.settings.shipMount = "cockpit";
      const c = __bh.camera;
      for (let i = 0; i < 30 * 240 && !c.ourLanded && !c.airFlight.failure && __bh.game.status().altKm > 1.4; i++) __bh.step(1 / 30);
      return { altKm: __bh.game.status().altKm, landed: !!c.ourLanded, fail: c.airFlight.failure ?? null }; })()`);
    console.log(`  glide: ${JSON.stringify(glide)}`);
    expect(glide.fail).toBeNull();
    expect(glide.landed).toBe(false);
    await app.settled(60_000);
    await D.program([
      { kind: "chase", back: 42, up: 7, ahead: 300, fov: 52, lag: 0.3, shake: 0.15, hold: 6, label: "the final, chased" },
      { kind: "cockpit", yaw: 0, pitch: [-8, -4], fov: 62, hold: 5, label: "the cockpit: the lakebed's runway" },
      {
        kind: "flyby",
        lead: 4,
        side: -110,
        up: 2,
        ground: true,
        frame: 0.4,
        shake: 0.05,
        hold: 99,
        label: "beside the runway: the touch, the rollout",
      },
    ]);
    let touchAt = -1;
    let film = 0;
    for (let k = 0; k < 70 * D.fps; k++) {
      await D.roll(1 / D.fps, async (t) => {
        film = t;
        if (touchAt < 0 && (await app.js<boolean>(`!!__bh.camera.ourLanded || !!__bh.camera.lastTouch`))) {
          touchAt = t;
          console.log(`  ● ${t.toFixed(2)} s · the touch`);
        }
        await check(t, "Edwards");
      });
      if (touchAt >= 0 && film - touchAt > 6) break;
    }
    const down = await app.js<{ landed: boolean; sink: number | null }>(
      `(() => ({ landed: !!__bh.camera.ourLanded, sink: __bh.camera.lastTouch?.sink ?? null }))()`,
    );
    console.log(`  landed: ${JSON.stringify(down)}`);
    await app.stepDone(`posé à ${touchAt.toFixed(1)} s, ${Math.abs(down.sink ?? 0).toFixed(2)} m/s`);

    await app.step("le son et le bilan");
    const P = { frames: D.filmed };
    for (const f of [0.04, 0.12, 0.22, 0.35, 0.48, 0.6, 0.75, 0.9, 0.99]) {
      const k = Math.max(1, Math.min(P.frames, Math.round(f * P.frames)));
      writeFileSync(join(DIR, `frame-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
    }
    const out = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
    expect(cuts.render.drift).toEqual([]);
    const kernels = promoKernels(cuts); // every kernel compiled, the frames held for them, the data given up on (Sam, 3 Dec 2026)
    console.log(kernels.line);
    expect(kernels.failed).toEqual([]);
    expect(cuts.audio?.frames).toBe(cuts.frames);
    expect(checks.every((c) => !c.lost)).toBe(true);
    expect(touchAt).toBeGreaterThan(0);
    expect(down.landed).toBe(true);
    expect(Math.abs(down.sink ?? 99)).toBeLessThan(3);
    expect(out).toBeTruthy();
    await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s`);
  }, 7_200_000);
});

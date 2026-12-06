import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The speed clip (docs/PLAN-VIDEOS-PROMO.md PV4-4 — Sam, 2 Dec 2026: « des super mouvements caméra cinématiques, qui mettent en scène la
// vitesse »): an F-35 at 30 m over the sea at 270 m/s along the Calanques' cliffs, west from off Cassis, at a July evening's golden hour.
// Its line chosen by the relief: the northernmost latitude whose path (8 km west, ±150 m) stays over the sea — the cliffs as near as the
// sea lets (run 1, 2 Dec 2026: 43.19° from La Ciotat ran into Cap Canaille's 394 m cliffs; the Auto-GCAS pulled it up to 640 m).
// Filmed frame by frame, its sound taped:
//   1. a camera on the water off its path: the jet comes, screams past, goes — the cliffs behind;
//   2. a low chase, shaken, wide;
//   3. the cockpit: the sea rushing under the nose, the head turning to the cliffs;
//   4. a camera a few metres over the water beside it, the jet overtaking it;
//   5. at 22 s the pull-up — the holds to 2 500 m, the afterburner —, chased close, the camera banking with it; a victory roll in
//      the climb (the game's aileron roll).
//
// Each second: its height over the sea, its speed, the shot filmed. Done when: PROMO_S × 24 frames captured (else 28 s), the jet between
// 20 and 60 m over the sea until the pull-up (its first 2 s left to the holds) and climbing after it, nothing lost or paused, no data
// given up, the sound as long as the film.
// Duration: ~8 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 28);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("lowlevel");
mkdirSync(DIR, { recursive: true });
/** off Cassis, heading west along the Calanques, 30 m over the sea — its latitude chosen by the relief (`LINE`) */
const AT = { lat: 43.2, lon: 5.53, msl: 30, hdg: 270, spd: 270 };
/** the line's search: from this latitude south by this step, the path this long west [°] */
const LINE = { north: 43.215, south: 43.17, step: 0.0015, west: 0.1 };
const PULL_S = 22;

describe.skipIf(!E2E)("the speed clip — an F-35 at 30 m along the Calanques", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s at 30 m over the sea, the pull-up`, async () => {
    await app.scenario(`Vidéo promo · PV4-4 · vitesse au ras de l'eau, les Calanques, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35 au ras de l'eau", "le film image par image", "le son", "le bilan"]);

    await app.step("le F-35 au ras de l'eau");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "A", flightMode: "plane", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0, sound: true, f35Vapour: true, f35AutoProtect: false }); __bh.game.setDate("2026-07-10T18:25:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (the Auto-GCAS off — `f35AutoProtect` —: at 30 m and 270 m/s its margin alone is a threat, flat sea or not; run 2 (2 Dec 2026)
    // pulled up to 330 m in 5 s over open water. The line clear of the relief makes the fly-up needless)
    // (the relief there in first, then the line: the northernmost latitude whose path stays over the sea — the ground over the
    // ellipsoid within 3 m of the sea's out at 43.10° —, the highest ground within 1.5 km north of it said)
    await app.js(
      `(() => { __bh.game.flyAt(${AT.lat}, ${AT.lon}, 300, ${AT.hdg}, 150); __bh.step(1 / 30); __bh.freeze(true); return 1; })()`,
    );
    await app.settled(60_000);
    const line = await app.js<{ lat: number | null; cliff: number; sea: number }>(`(() => { const g = (la, lo) => __bh.sys.groundAt(la, lo);
      const sea = g(43.1, ${AT.lon});
      for (let la = ${LINE.north}; la >= ${LINE.south}; la -= ${LINE.step}) {
        let clear = true;
        for (let lo = ${AT.lon}; lo >= ${AT.lon - LINE.west} && clear; lo -= 0.002)
          for (const d of [-0.0014, 0, 0.0014]) if (g(la + d, lo) - sea > 3) { clear = false; break; }
        if (!clear) continue;
        let cliff = 0;
        for (let lo = ${AT.lon}; lo >= ${AT.lon - LINE.west}; lo -= 0.004) for (let k = 1; k <= 10; k++) cliff = Math.max(cliff, g(la + k * 0.00135, lo) - sea);
        return { lat: la, cliff, sea };
      }
      return { lat: null, cliff: 0, sea }; })()`);
    console.log(`  the line: ${JSON.stringify(line)}`);
    expect(line.lat).not.toBeNull();
    AT.lat = Math.round(line.lat! * 1e5) / 1e5;
    // (placed, its holds — 30 m over the sea, its heading, 270 m/s —, frozen while the scene loads)
    const said = await app.js<string>(
      `(() => { __bh.game.flyAt(${AT.lat}, ${AT.lon}, ${AT.msl}, ${AT.hdg}, ${AT.spd}); const c = __bh.camera; c.airFlight.cfg.flaps = 0; c.gearDown = false; c.gearExt = 0;
        for (let i = 0; i < 6; i++) __bh.step(1 / 30); __bh.freeze(true);
        return c.apSet({ ap: true, athr: true, alt: ${AT.msl}, hdg: ${(AT.hdg * Math.PI) / 180}, spd: ${AT.spd} }); })()`,
    );
    await app.settled(60_000);
    await app.stepDone(`${AT.lat}, ${AT.lon} · falaises à ${line.cliff.toFixed(0)} m au nord · ${AT.msl} m · ${AT.spd} m/s · ${said}`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    await D.program([
      // (heading west, its left the open sea to the south: the eye there on the water, the cliffs beyond the jet)
      // (a long lens on the water, the jet 40 % of the frame — the game's director's fly-by, cine/brain.ts: run 3 held it a speck)
      {
        kind: "flyby",
        lead: 2.6,
        side: -55,
        up: 3,
        ground: true,
        fov: 30,
        frame: 0.4,
        shake: 0.12,
        hold: 5,
        label: "the pass, from the water",
      },
      { kind: "chase", back: 24, up: 2.5, bank: 0.2, lag: 0.25, ahead: 120, fov: 64, shake: 0.7, hold: 6, label: "the low chase" },
      { kind: "cockpit", yaw: [0, 38], pitch: [-6, -2], fov: [72, 64], hold: 5, label: "the cockpit: the sea rushing, the cliffs" },
      {
        kind: "track",
        side: -16,
        up: -2,
        along: [30, -30],
        fov: 50,
        shake: 0.4,
        lag: 0,
        hold: PULL_S - 16 + 0.2,
        label: "overtaken over the water",
      },
      // (the pull-up chased close, the camera rolling and pitching with it, the afterburner — run 3's eye on the water lost it in the sky)
      { kind: "chase", back: 22, up: 2, bank: 0.9, lag: 0.3, ahead: 60, fov: 62, shake: 0.6, hold: 20, label: "the pull-up, chased" },
    ]);
    D.when(
      PULL_S,
      `(() => { const c = __bh.camera; c.apSet({ alt: 2500 }); if (!c.jetModes.ab) c.jetToggle("ab"); })()`,
      "the pull-up, the afterburner",
    );
    // (in the climb a victory roll — the game's aileron roll, game/aerobatics.ts, flown by its « demo » — chased: run 4 on the mini,
    // the pull-up alone held the horizon nearly still)
    D.when(
      PULL_S + 1.5,
      `(() => { const c = __bh.camera; c.aeroStop(); c.aeroPending = { id: "aileronRoll", mode: "demo" }; })()`,
      "the victory roll",
    );
    const checks: { t: number; alt: number | null; gs: number | null; lost: string | null; animate: boolean }[] = [];
    await D.roll(SECONDS, async (t) => {
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const c = await app.js<{ alt: number | null; gs: number | null; lost: string | null; animate: boolean }>(
        `(() => { const g = __bh.camera.geoNow(); return { alt: g?.alt ?? null, gs: g?.gs ?? null, lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate }; })()`,
      );
      checks.push({ t, ...c });
      console.log(`  t ${t} s · ${c.alt?.toFixed(1)} m · ${c.gs?.toFixed(0)} m/s${c.lost ? ` · LOST: ${c.lost}` : ""}`);
    });
    for (const [i, f] of [0.08, 0.2, 0.33, 0.5, 0.65, 0.85, 0.95].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
    await app.stepDone(`${SECONDS * D.fps} images`);

    await app.step("le son");
    const film = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
    expect(cuts.audio?.frames).toBe(SECONDS * D.fps);
    expect(cuts.audio.rmsDb).toBeGreaterThan(-45);
    expect(cuts.audio.peakDb).toBeLessThan(0.1);
    await app.stepDone(`RMS ${cuts.audio.rmsDb.toFixed(1)} dBFS · crête ${cuts.audio.peakDb.toFixed(1)} dBFS`);

    await app.step("le bilan");
    expect(cuts.frames).toBe(SECONDS * D.fps);
    for (const c of checks) {
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
      // (low over the sea until the pull-up — its height over the sea, not the ellipsoid: geoNow's —, climbing after it)
      if (c.t < PULL_S) expect(c.alt!).toBeGreaterThan(20);
      if (c.t >= 2 && c.t < PULL_S) expect(c.alt!).toBeLessThan(60);
    }
    expect(checks.at(-1)!.alt!).toBeGreaterThan(checks.find((c) => c.t === PULL_S)?.alt ?? 0);
    expect(cuts.dataWaits.filter((x: { gaveUp: boolean }) => x.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});

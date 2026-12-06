import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// A film with its sound (docs/PLAN-VIDEOS-PROMO.md PV3 — Sam, 2 Dec 2026: « GO PV3 AAA, tu feras une vidéo avec des manœuvres
// stylées », « je veux les effets atmosphériques du F-35 »): an F-35 off Toulon at a July evening's golden hour, 1 200 m over the sea —
// the warm dense air where its wings condense pulling hard —, flying the game's own aerobatic programs (game/aerobatics.ts, its
// « demo »: stick, throttle, afterburner): an aileron roll, a 7 g reversal (the vapour over its wings, the threads from its tips), a
// barrel roll into the sun. Filmed frame by frame by the director's promo mode, orbits about the jet; its sound — the engines, the
// wind, nothing of the beeps, voices, alarms or music — taped frame by frame, rendered offline, muxed AAC. 720p at render scale 0.5
// (the tool's e2e — Sam's; PROMO_FULL=1 the films' 1080p at 1).
//
// Each second: the jet's place, its load, its figure, its afterburner, the trails drawn; the game neither paused nor the craft lost.
//
// Done when: PROMO_S × 24 frames captured (else 26 s), each figure flown, the data waited for none given up, the sound as long as
// the film — taped frame for frame, neither silent nor clipped —, the film encoded with it. Duration: ~6.5 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 26);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("voltige");
mkdirSync(DIR, { recursive: true });
/** south-west of Cap Sicié over the sea, heading east-north-east along the coast, the evening sun behind on the left */
const AT = { lat: 43.03, lon: 5.78, msl: 1200, hdg: 70, spd: 225 };
/** the figures and the film's time each begins [s] (their programs' own pace: the aileron roll ~4 s, the reversal ~10, the barrel
 *  roll ~10) */
const FIGURES = [
  { id: "aileronRoll", at: 0.6 },
  { id: "reversal", at: 6.5 },
  { id: "barrelRoll", at: 16 },
] as const;

describe.skipIf(!E2E)("a film with its sound — an F-35's aerobatics off Toulon", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s of F-35 aerobatics, its vapour and its sound`, async () => {
    await app.scenario(`Vidéo promo · PV3 · voltige F-35 au large de Toulon, vapeur et son, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35 au-dessus de la mer", "le film image par image", "le son rendu", "le film encodé avec son son"]);

    await app.step("le F-35 au-dessus de la mer");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0, sound: true, f35Vapour: true }); __bh.game.setDate("2026-07-10T18:35:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (no holds: the figures' programs fly the stick; the engine at the challenges' entry, 85 %; frozen while the scene loads)
    await app.js(
      `(() => { __bh.game.flyAt(${AT.lat}, ${AT.lon}, ${AT.msl}, ${AT.hdg}, ${AT.spd}); const c = __bh.camera; c.airFlight.cfg.flaps = 0; c.gearDown = false; c.gearExt = 0;
        c.pilot.throttle = c.pilot.engineNow = 0.85; for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(true); return 1; })()`,
    );
    await app.settled(60_000);
    await app.stepDone(`${AT.lat}, ${AT.lon} · ${AT.msl} m · ${AT.spd} m/s`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const k = SECONDS / 26;
    await D.program([
      { kind: "orbit", yaw: [-28, -8], pitch: [5, 3], dist: [34, 26], fov: 42, hold: 6 * k, label: "the aileron roll, from behind" },
      {
        kind: "orbit",
        yaw: [70, 105],
        pitch: [16, 10],
        dist: [40, 34],
        fov: 44,
        hold: 9.5 * k,
        label: "the 7 g reversal from above its wing: the vapour",
      },
      { kind: "orbit", yaw: [150, 205], pitch: [7, 4], dist: [48, 40], fov: 40, hold: 10.5 * k, label: "the barrel roll into the sun" },
    ]);
    for (const f of FIGURES)
      D.when(
        f.at * k,
        `(() => { const c = __bh.camera; c.aeroStop(); c.aeroPending = { id: "${f.id}", mode: "demo" }; })()`,
        `the ${f.id}`,
      );
    const checks: {
      t: number;
      canvas: number[];
      pipeline: string;
      shading: string;
      geo: { lat: number; lon: number; alt: number; gs: number } | null;
      g: number | null;
      fig: string | null;
      ab: number;
      trails: number;
      animate: boolean;
      lost: string | null;
    }[] = [];
    await D.roll(SECONDS, async (t) => {
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      checks.push(
        await app.js(`(() => { const c = document.querySelector("#view"), C = __bh.camera, fi = C.flightInfo?.();
          return { t: ${t}, canvas: [c.width, c.height], pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)), shading: String(__bh.settings.earthRasterShading),
            geo: C.geoNow(), g: fi?.air?.g ?? null, fig: C.aero ? C.aero.id + ":" + C.aero.status : null, ab: C.abLevel ?? 0,
            trails: __bh.renderer.shipContrails?.n ?? 0, animate: !!__bh.settings.animate, lost: document.querySelector(".craft-lost")?.textContent ?? null }; })()`),
      );
      const c = checks.at(-1)!;
      console.log(
        `  t ${t} s · ${c.geo ? `${c.geo.alt.toFixed(0)} m · ${c.geo.gs.toFixed(0)} m/s` : "off the Earth"} · ${c.g !== null ? `${c.g.toFixed(1)} g` : "—"} · ${c.fig ?? "no figure"} · AB ${c.ab.toFixed(2)} · trails ${c.trails}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
      );
    });
    for (const [i, f] of [0.12, 0.35, 0.5, 0.8].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
    await app.stepDone(`${SECONDS * D.fps} images`);

    await app.step("le son rendu");
    const film = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(
      `  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, black retries ${JSON.stringify(cuts.blackRetries)}, sound ${JSON.stringify(cuts.audio)}`,
    );
    expect(cuts.audio).toBeTruthy();
    // (the sound one timeline with the frames: every captured frame taped, as long as the film)
    expect(cuts.audio.frames).toBe(SECONDS * D.fps);
    expect(Math.abs(cuts.audio.seconds - SECONDS)).toBeLessThan(0.05);
    // (heard — the engines, the wind —, not clipped past the limiter's ceiling)
    expect(cuts.audio.rmsDb).toBeGreaterThan(-45);
    expect(cuts.audio.peakDb).toBeLessThan(0.1);
    await app.stepDone(
      `${cuts.audio.seconds.toFixed(1)} s · RMS ${cuts.audio.rmsDb.toFixed(1)} dBFS · crête ${cuts.audio.peakDb.toFixed(1)} dBFS`,
    );

    await app.step("le film encodé avec son son");
    expect(cuts.frames).toBe(SECONDS * D.fps);
    for (const c of checks) {
      expect(c.canvas).toEqual([Math.round(SIZE.width * R.pixelRatio), Math.round(SIZE.height * R.pixelRatio)]);
      expect(c.pipeline).toBe("raster");
      expect(c.shading).toBe(R.shading);
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
    }
    // (each figure flown: seen under way at one of the seconds)
    for (const f of FIGURES) expect(checks.some((c) => c.fig?.startsWith(`${f.id}:`))).toBe(true);
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    // (the film's own streams: its picture and its sound)
    const probe = Bun.spawnSync([
      Bun.which("ffprobe") ?? "/opt/homebrew/bin/ffprobe",
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type",
      "-of",
      "csv=p=0",
      film!,
    ]);
    const streams = probe.stdout.toString().trim().split("\n");
    console.log(`  streams: ${streams.join(", ")}`);
    expect(streams).toContain("audio");
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});

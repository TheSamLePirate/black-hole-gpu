import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// The whole Earth (docs/PLAN-VIDEOS-PROMO.md PV5, film 1 — Sam, 3 Dec 2026: « la Terre en entier : caméra depuis la vue totale de la
// planète vers des points d'intérêt (New York City skyline, SF bridge, Mont Fuji…), mouvements de caméra, temps accéléré pour certaines
// vues »): the free camera alone, no craft in the picture (the Artemis left in its low orbit, hidden — in vacuum, so the time may run
// fast: thick air caps the warp at ×4 for a craft flying in it), filmed frame by frame on `path` shots (the director's free camera on
// keys):
//   1. the full planet from 22 000 km over the Atlantic, the terminator on the ocean, down without a cut into New York's Upper Bay, 120 m
//      over the water facing Lower Manhattan at sunset (×60: the Sun going down as the eye comes in);
//   2. the Golden Gate at sunset, the eye sweeping round from the Pacific to its south side, the bridge held (×90);
//   3. Mount Fuji from Lake Kawaguchi at dawn (×300: the night lifting off its snow cone, the first light on it);
//   4. Tokyo by night from 1 500 m, then the eye drawn back to space — Japan's lights, the night side of the Earth (×1).
// Each part its date and warp set between them (outside the film); its data waited for at its first frame (PROMO_WAIT=1 / PROMO_FULL=1
// — the films for the trailer: also at each frame, capped).
// Each second the canvas, the pipeline, the eye's height logged. Done when the film holds its PROMO_S × fps frames (else 40 s), nothing
// paused or lost, the settings held (cuts.render.drift empty), the film encoded.
// Duration: ~5–8 min (kerr-mini, a test's film); the trailer's at ratio 2 with the data waited for: ~40 min.

const SECONDS = Number(process.env.PROMO_S ?? 40);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("earth");
mkdirSync(DIR, { recursive: true });

/** One World Trade Center's crown, over the sea [m] */
const WTC = { lat: 40.7127, lon: -74.0134, h: 300 };
/** the Golden Gate between its towers, over the deck */
const GG = { lat: 37.81972, lon: -122.47861, h: 110 };
/** Fuji's summit */
const FUJI = { lat: 35.3606, lon: 138.7274, h: 3600 };
/** Tokyo Station */
const TOKYO = { lat: 35.6812, lon: 139.7671, h: 0 };

interface Part {
  name: string;
  /** the scene's date at its first frame (UTC) */
  utc: string;
  /** the time's pace while it rolls */
  warp: number;
  /** its share of the film */
  share: number;
  keys: PathKey[];
  ease?: boolean;
  clouds: number;
}
const PARTS: Part[] = [
  {
    name: "the planet, down into New York at sunset",
    utc: "2026-11-06T21:16:00Z",
    warp: 60,
    share: 0.36,
    clouds: 0.35,
    // (from over the day side — the Sun then over the Pacific (−139°): the Americas lit, the terminator on the Atlantic; run 1 began over
    // the Atlantic, a thin crescent — then in from the south-west, the low Sun behind the eye on Manhattan)
    keys: [
      { u: 0, at: { lat: 15, lon: -105, h: 2.2e7 }, look: { lat: 30, lon: -88, h: 0 }, fov: 42 },
      { u: 0.35, at: { lat: 33, lon: -90, h: 2.5e6 }, look: { lat: 40.4, lon: -74.5, h: 0 }, fov: 46 },
      { u: 0.7, at: { lat: 40.45, lon: -74.25, h: 3.5e4 }, look: { lat: 40.7, lon: -74.02, h: 0 }, fov: 50 },
      { u: 1, at: { lat: 40.6905, lon: -74.0335, h: 120 }, look: WTC, fov: 42 },
    ],
  },
  {
    name: "the Golden Gate at sunset, swept round",
    utc: "2026-07-10T03:08:00Z",
    warp: 90,
    share: 0.2,
    clouds: 0.3,
    ease: false,
    keys: [
      { u: 0, at: { lat: 37.8135, lon: -122.515, h: 240 }, look: GG, fov: 40 },
      { u: 0.5, at: { lat: 37.803, lon: -122.497, h: 170 }, look: GG, fov: 40 },
      { u: 1, at: { lat: 37.8015, lon: -122.474, h: 210 }, look: GG, fov: 42 },
    ],
  },
  {
    name: "Mount Fuji at dawn from Lake Kawaguchi",
    utc: "2026-11-07T20:30:00Z",
    warp: 300,
    share: 0.2,
    clouds: 0.25,
    keys: [
      { u: 0, at: { lat: 35.507, lon: 138.763, h: 870 }, look: FUJI, fov: 30 },
      { u: 1, at: { lat: 35.497, lon: 138.757, h: 1050 }, look: FUJI, fov: 27 },
    ],
  },
  {
    name: "Tokyo by night, drawn back to space",
    utc: "2026-11-07T12:30:00Z",
    warp: 1,
    share: 0.24,
    clouds: 0.25,
    keys: [
      { u: 0, at: { lat: 35.6, lon: 139.72, h: 1500 }, look: TOKYO, fov: 55 },
      { u: 0.4, at: { lat: 35.2, lon: 139.6, h: 6e4 }, look: TOKYO, fov: 55 },
      { u: 1, at: { lat: 25, lon: 136, h: 1.6e7 }, look: { lat: 34, lon: 137, h: 0 }, fov: 45 },
    ],
  },
];

describe.skipIf(!E2E)("the whole Earth — the free camera down to its places", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `${SECONDS} s of the Earth, from space to New York, San Francisco, Fuji and Tokyo`,
    async () => {
      await app.scenario(`Vidéo promo · PV5-1 · la Terre entière, New York, Golden Gate, Fuji, Tokyo, ${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["la caméra seule", "le film image par image", "le film encodé"]);

      await app.step("la caméra seule");
      // (the Artemis left in its orbit and hidden, no craft flown — the main camera the free one, `film.eye` setting it —; the Earth's
      // detail at its farthest)
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: false, weather: "fair", wind: 1, ship: false, detailReach: "veryFar", earthScenery: "high", earthOrtho: true, earthOverture: true }); __bh.renderer.debugSkipShip = true; __bh.freeze(true); __bh.refresh(); return 1; })()`,
      );
      await app.settled(60_000);
      await app.stepDone("l'Artemis en orbite, caché");

      await app.step("le film image par image");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const checks: { t: number; canvas: number[]; pipeline: string; date: string; lost: string | null }[] = [];
      let done = 0;
      for (const [i, p] of PARTS.entries()) {
        const s = i === PARTS.length - 1 ? SECONDS - done : Math.round(SECONDS * p.share * D.fps) / D.fps;
        // (the part's instant and its clouds, between two frames — not filmed —; the warp after its first frame's data)
        await app.js(
          `(() => { __bh.game.setDate(${JSON.stringify(p.utc)}); __bh.game.orbit("earth", { altKm: 400, inc: 51.6 }); __bh.settings.earthClouds = ${p.clouds};
          __bh.freeze(true); __bh.refresh(); return 1; })()`,
        );
        // (the scene's date moved: the Earth with it, the hidden craft put back in its low orbit — the near scene follows the craft; left where
        // it was, 16.8 AU away by then, the eye filmed nothing but stars)
        console.log(`  ▶ part ${i + 1}: ${p.name} · ${s.toFixed(2)} s · ×${p.warp} from ${p.utc}`);
        await D.play({ kind: "path", keys: p.keys, ease: p.ease, hold: s, label: p.name });
        await app.js(`(() => { __bh.game.warp(${p.warp}); __bh.freeze(true); return 1; })()`);
        const t0 = done;
        await D.roll(s, async (t) => {
          if (Math.abs(t - Math.round(t)) > 1e-6) return;
          checks.push(
            await app.js(`(() => { const c = document.querySelector("#view");
            return { t: ${t}, canvas: [c.width, c.height], pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)),
              date: __bh.game.date(), lost: document.querySelector(".craft-lost")?.textContent ?? null }; })()`),
          );
          const k = checks.at(-1)!;
          console.log(
            `  t ${t} s (part ${i + 1}, +${(t - t0).toFixed(0)} s) · ${k.date} UTC · ${k.pipeline}${k.lost ? ` · LOST: ${k.lost}` : ""}`,
          );
        });
        done += s;
      }
      await app.js(`(() => { __bh.game.warp(1); return 1; })()`);
      // (eight frames kept: the planet, the descent, the bay, the bridge, Fuji, Tokyo, the night side)
      const n = Math.round(SECONDS * D.fps);
      for (const f of [0.02, 0.15, 0.3, 0.36, 0.48, 0.66, 0.8, 0.99]) {
        const k = Math.max(1, Math.min(n, Math.round(f * n)));
        writeFileSync(join(DIR, `frame-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      }

      await app.step("le film encodé");
      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as {
        frames: number;
        render: { drift: unknown[] };
        dataWaits: { gaveUp: boolean }[];
      };
      expect(cuts.frames).toBe(Math.round(SECONDS * D.fps));
      expect(cuts.render.drift).toEqual([]);
      expect(checks.every((k) => !k.lost)).toBe(true);
      expect(checks.every((k) => k.pipeline === "raster")).toBe(true);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images, ${cuts.dataWaits.filter((w) => w.gaveUp).length} données abandonnées`);
    },
    LIMIT,
  );
});

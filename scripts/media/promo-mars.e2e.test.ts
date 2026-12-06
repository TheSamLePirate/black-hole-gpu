import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// Mars's canyons (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 3 Dec 2026: « tu feras aussi une vidéo des canyons sur Mars, cinématique »):
// Valles Marineris at the end of the afternoon, the free camera alone (no craft flown: `film.eye` sets the main camera), filmed frame by
// frame on its path shots about Mars —
//   1. the canyons across Mars's face, from 9 000 km down to 1 500 km, the eye on the Sun's side;
//   2. the rim of Coprates Chasma: the eye over the plateau, the canyon opening under it;
//   3. between its walls: 2 km over its floor along its axis, westwards, into the low Sun's haze;
//   4. the wall rising: up from its foot to over the rim, the look turned west into the Sun;
//   5. Melas Chasma in the evening, high, the Sun ahead in the haze.
// The canyon read from the relief (`__bh.relief`, MOLA's global map — the heights over Mars's figure): along each longitude its floor
// (the lowest across ±2.5° of latitude) and its north rim (where the plateau's height is first met north of the floor); the path's
// heights from there (a giant leap from the keys' own figures: the floor 6–8 km under the plateau). The clock set so the Sun is ~66°
// west of the canyon's meridian (its hour angle: ~16 h 30 local, ~20° high). The low shots without the temporal blend
// (VIDEOS-PROMO §8.1: a ground scrolling fast). Mars's own tiles — HRSC/MOLA heights, CTX imagery — waited for each frame
// (`flightReady`: « mars tiles n pending »). Each second: the eye's height over the ground, never under 300 m in the canyon.
// Done when: the canyon found, every shot filmed, the eye never in the ground, the film encoded.
// Duration: ~6 min (kerr-mini, PROMO_S=20, PROMO_WAIT=1); the film's at ratio 2, ~40 min.

/** the film's length the shots are scaled to [s] */
const SECONDS = Number(process.env.PROMO_S ?? 42);
const K = SECONDS / 42;
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("mars");
mkdirSync(DIR, { recursive: true });

const W = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
/** Coprates Chasma's stretch flown [° east] (Valles Marineris's middle: 13.9° S, 59.2° W) and Melas Chasma's place */
const COPRATES: [number, number] = [-64.5, -57.5];
const MELAS: [number, number] = [-10.5, -72.9];
/** the Sun's hour angle at the canyon's meridian [°]: ~16 h 30 local */
const HOUR = 66;
/** a Martian sol [s], the scenes' second in M (10⁸ M☉) */
const SOL = 88_775.244;
const S_PER_M = 4.925490947e-6 * 1e8;

interface Canyon {
  /** per longitude (every 0.25°): the floor's latitude and height, the north rim's latitude and the plateau's height [m] */
  at: { lon: number; floorLat: number; floor: number; rimLat: number; plateau: number }[];
}

describe.skipIf(!E2E)("Mars's canyons — Valles Marineris at the end of the afternoon", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: `scene=${encodeURIComponent("Mars: from orbit")}`, tiles: true });
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `~${SECONDS} s: the canyons from space, the rim, between the walls, the wall rising, Melas in the evening`,
    async () => {
      await app.scenario(`Vidéo promo · PV5 · les canyons de Mars, ~${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["l'heure du soir", "le canyon lu", "les plans", "le film encodé"]);

      await app.step("l'heure du soir");
      // (the Sun's place now, then the clock moved on until it stands HOUR° west of the canyon's meridian — the subsolar point goes
      // westwards, a turn a sol)
      const sun0 = await app.js<[number, number]>(`__bh.sys.subsolar("mars")`);
      const t0 = await app.js<number>(`__bh.presets["Mars: from orbit"].time`);
      const mid = (COPRATES[0] + COPRATES[1]) / 2;
      const d = ((((sun0[1] - (mid - HOUR)) % 360) + 360) % 360) / 360;
      const T = t0 + (d * SOL) / S_PER_M;
      await app.js(
        `(() => { __bh.presets.zzm = { ...__bh.presets["Mars: from orbit"], time: ${T}, target: "mars", ship: false, fov: 50,
          pose: { body: "mars", at: [-12, ${mid}], altKm: 9000, look: "mars" } };
        __bh.game.preset("zzm"); Object.assign(__bh.settings, { traffic: false, ship: false, detailReach: "veryFar" });
        __bh.renderer.debugSkipShip = true; __bh.freeze(true); __bh.refresh(); return 1; })()`,
      );
      await app.settled(60_000);
      const sun = await app.js<[number, number]>(`__bh.sys.subsolar("mars")`);
      const ha = W(mid - sun[1]);
      console.log(`  ☀ subsolar ${sun[0].toFixed(1)}°, ${sun[1].toFixed(1)}° — ${ha.toFixed(1)}° west of the canyon's meridian`);
      expect(Math.abs(ha - HOUR)).toBeLessThan(3);
      await app.stepDone(`le Soleil à ${ha.toFixed(0)}° à l'ouest du canyon`);

      await app.step("le canyon lu");
      // (the relief known — MOLA's global map, loaded with Mars —: its heights there not all 0)
      for (let i = 0; i < 60; i++) {
        const r = await app.js<number>(`__bh.relief("mars", -13.5, ${mid})`);
        if (r !== 0) break;
        if (i === 59) throw new Error("Mars's relief unknown after 30 s: __bh.relief 0 over Coprates");
        await Bun.sleep(500);
      }
      const canyon = await app.js<Canyon>(`(() => {
      const at = [];
      for (let lon = ${COPRATES[0] - 1}; lon <= ${COPRATES[1] + 0.001}; lon += 0.25) {
        let floor = Infinity, floorLat = 0;
        for (let lat = -16.5; lat <= -10.5; lat += 0.04) {
          const h = __bh.relief("mars", lat, lon);
          if (h < floor) [floor, floorLat] = [h, lat];
        }
        // (the plateau north: the highest within 2.5° north of the floor; its rim where the ground first comes within 400 m of it)
        let plateau = -Infinity;
        for (let lat = floorLat; lat <= floorLat + 2.5; lat += 0.04) plateau = Math.max(plateau, __bh.relief("mars", lat, lon));
        let rimLat = floorLat + 2.5;
        for (let lat = floorLat; lat <= floorLat + 2.5; lat += 0.02)
          if (__bh.relief("mars", lat, lon) > plateau - 400) { rimLat = lat; break; }
        at.push({ lon, floorLat, floor, rimLat, plateau });
      }
      return { at };
    })()`);
      // (the floor's line smoothed — a running mean over 5 — so the flight does not jink from one low spot to the next)
      const sm = canyon.at.map((_, i, a) => {
        const w = a.slice(Math.max(0, i - 2), i + 3);
        return w.reduce((s, x) => s + x.floorLat, 0) / w.length;
      });
      canyon.at.forEach((x, i) => (x.floorLat = sm[i]!));
      for (const x of canyon.at.filter((_, i) => i % 4 === 0))
        console.log(
          `  ⛰ ${x.lon.toFixed(2)}°: floor ${(x.floor / 1e3).toFixed(1)} km at ${x.floorLat.toFixed(2)}°, rim ${x.rimLat.toFixed(2)}°, plateau ${(x.plateau / 1e3).toFixed(1)} km — ${((x.plateau - x.floor) / 1e3).toFixed(1)} km deep`,
        );
      const deep = canyon.at.map((x) => x.plateau - x.floor);
      expect(Math.min(...deep)).toBeGreaterThan(3000);
      writeFileSync(join(DIR, "canyon.json"), `${JSON.stringify(canyon, null, 1)}\n`);
      const near = (lon: number) => canyon.at.reduce((b, x) => (Math.abs(x.lon - lon) < Math.abs(b.lon - lon) ? x : b));
      // (the ground's height under a path: the highest within ±0.1° of each point — the walls beside it)
      const groundUnder = (lat: number, lon: number) =>
        app.js<number>(`(() => { let m = -Infinity; for (const dl of [-0.1, -0.05, 0, 0.05, 0.1]) for (const dn of [-0.1, 0, 0.1])
        m = Math.max(m, __bh.relief("mars", ${lat} + dl, ${lon} + dn)); return m; })()`);
      await app.stepDone(
        `Coprates lu sur ${canyon.at.length} méridiens, ${(Math.min(...deep) / 1e3).toFixed(1)} à ${(Math.max(...deep) / 1e3).toFixed(1)} km de profondeur`,
      );

      await app.step("les plans");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const low: number[] = [];
      const check = async (t: number, what: string) => {
        if (Math.abs(t - Math.round(t)) > 1e-6) return;
        const g = await app.js<{ body: string; lat: number; lon: number; altM: number } | null>(`__bh.sys.geodetic()`);
        const r = g?.body === "mars" ? await app.js<number>(`__bh.relief("mars", ${g.lat}, ${g.lon})`) : 0;
        const agl = g ? g.altM - r : Number.NaN;
        if (g?.body === "mars" && agl < 60_000) low.push(agl);
        console.log(
          `  t ${t} s · ${what} · ${g ? `${g.body} ${g.lat.toFixed(2)}°, ${g.lon.toFixed(2)}°, ${(agl / 1e3).toFixed(2)} km over the ground` : "—"}`,
        );
      };
      const shot = async (name: string, hold: number, keys: PathKey[], o: { taa?: boolean } = {}) => {
        const s = Math.round(hold * K * D.fps) / D.fps;
        await D.play({ kind: "path", body: "mars", label: name, hold: s, keys });
        // (low over the ground, the temporal blend off: each frame its own — VIDEOS-PROMO §8.1)
        await app.js(
          o.taa === false
            ? `(() => { Object.assign(__bh.settings, { temporalBlend: 1, temporalReprojection: false }); return 1; })()`
            : `(() => { Object.assign(__bh.settings, { temporalBlend: 0.5, temporalReprojection: true }); return 1; })()`,
        );
        await D.roll(s, (t) => check(t, name));
      };

      // 1. (the canyons across Mars's face: from 9 000 km south-west of them down to 1 500 km, the look on the canyon's middle, a slow
      // drift east — the eye on the Sun's side: the disc lit, the canyon in its low light, ~18° high, the terminator on its right. From
      // the east — the eye 6° east of the canyon, the look westwards —, the disc was seen against the Sun: its night side, a grainy
      // crescent, Sam 5 Dec 2026 « au début de la vidéo de Mars, Mars était en très mauvaise qualité »)
      await shot("Valles Marineris across Mars's face", 7, [
        { u: 0, at: { lat: -22, lon: W(mid - 24), h: 9e6 }, look: { lat: -12, lon: W(mid - 2), h: 0 }, fov: 40 },
        { u: 1, at: { lat: -17, lon: W(mid - 9), h: 1.5e6 }, look: { lat: -11, lon: W(mid + 3), h: 0 }, fov: 45 },
      ]);

      // 2. (the rim: the eye 1.2 km over the plateau, from 7 km behind the rim's edge to 5 km past it — the canyon opening under it —,
      // the look across to the far wall's upper half, lit — south-west —: the near wall under the eye is in its shadow, black in the game
      // (PROBLEMES MARS-RAS-DU-SOL, run 1))
      const r2 = near(mid + 1.5);
      const over = r2.plateau + 1200;
      await shot(
        "the rim of Coprates Chasma, the canyon opening",
        8,
        [
          {
            u: 0,
            at: { lat: r2.rimLat + 0.12, lon: r2.lon, h: over },
            look: { lat: r2.floorLat - 0.8, lon: r2.lon - 0.5, h: r2.plateau - 3000 },
            fov: 60,
          },
          {
            u: 1,
            at: { lat: r2.rimLat - 0.08, lon: r2.lon - 0.02, h: over },
            look: { lat: r2.floorLat - 0.7, lon: r2.lon - 0.6, h: r2.plateau - 4000 },
            fov: 62,
          },
        ],
        { taa: false },
      );

      // 3. (between its walls: 2 km over the floor along its axis, westwards — into the low Sun, its haze ahead —, ~3 km/s on the film's
      // 12 s; each key raised over the walls within ±0.1° should the axis pass near one. Eastwards, run 1: an orange band without haze
      // on the horizon at the canyon's end, PROBLEMES MARS-RAS-DU-SOL)
      const L0 = mid - 0.6;
      const keys3: PathKey[] = [];
      for (let k = 0; k <= 4; k++) {
        const lon = L0 - (k * 0.6) / 4;
        const x = near(lon);
        const ahead = near(lon - 0.45);
        const g = await groundUnder(x.floorLat, lon);
        keys3.push({
          u: k / 4,
          at: { lat: x.floorLat, lon, h: Math.max(x.floor + 2000, g + 900) },
          look: { lat: ahead.floorLat, lon: lon - 0.45, h: ahead.floor + 1200 },
          fov: 62,
        });
      }
      console.log(`  ⛰ between the walls: ${keys3.map((k) => `${(k.at.h / 1e3).toFixed(1)} km`).join(" → ")} over the figure`);
      await shot("between the walls of Coprates", 12, keys3, { taa: false });

      // 4. (the wall rising: from 1 km over the floor by the north wall's foot up to 4 km over the rim, the look turned from the south
      // wall across to the west along the canyon — into the Sun's haze)
      const r4 = near(mid + 0.6);
      const foot = (r4.floorLat + r4.rimLat) / 2;
      await shot(
        "the wall rising, the Sun ahead",
        8,
        [
          {
            u: 0,
            at: { lat: foot, lon: r4.lon, h: r4.floor + 1000 },
            look: { lat: r4.floorLat - 0.5, lon: r4.lon - 0.3, h: r4.floor + 3000 },
            fov: 58,
          },
          {
            u: 1,
            at: { lat: foot + 0.05, lon: r4.lon + 0.05, h: r4.plateau + 4000 },
            look: { lat: r4.floorLat, lon: r4.lon - 2.5, h: r4.plateau },
            fov: 62,
          },
        ],
        { taa: false },
      );

      // 5. (Melas Chasma in the evening: high — 40 then 25 km over it —, westwards, the Sun ahead in the haze, Ius Chasma beyond)
      const melas = await app.js<number>(`__bh.relief("mars", ${MELAS[0]}, ${MELAS[1]})`);
      await shot("Melas Chasma in the evening", 7, [
        {
          u: 0,
          at: { lat: MELAS[0] + 0.3, lon: MELAS[1] + 1.4, h: melas + 4e4 },
          look: { lat: MELAS[0] - 0.5, lon: MELAS[1] - 3, h: melas },
          fov: 55,
        },
        {
          u: 1,
          at: { lat: MELAS[0] + 0.2, lon: MELAS[1] + 0.9, h: melas + 2.5e4 },
          look: { lat: MELAS[0] - 0.6, lon: MELAS[1] - 4, h: melas + 3000 },
          fov: 58,
        },
      ]);
      const lowest = low.length ? Math.min(...low) : Number.NaN;
      await app.stepDone(`5 plans · l'œil au plus bas à ${(lowest / 1e3).toFixed(2)} km du sol`);

      // (a frame of each part kept)
      const n = D.filmed;
      for (const f of [0.05, 0.2, 0.3, 0.45, 0.6, 0.75, 0.85, 0.97]) {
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
      expect(cuts.frames).toBe(n);
      expect(cuts.render.drift).toEqual([]);
      // (every kernel the film asked compiled — none failed, its frames held while one compiled (Director.frame, compileWaits) —, and
      // what data a frame still lacked when its wait gave up said: Sam, 3 Dec 2026, « s'assurer que tout compile, toutes les données »)
      const kernels = promoKernels(cuts as unknown as Parameters<typeof promoKernels>[0]);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(lowest).toBeGreaterThan(300);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images, ${cuts.dataWaits.filter((w) => w.gaveUp).length} données abandonnées`);
    },
    LIMIT,
  );
});

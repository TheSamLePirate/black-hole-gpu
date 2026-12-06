import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// The Moon's terminator (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 3 Dec 2026: « idem pour la Lune, s'assurer de faire les images les plus
// belles possible du terminateur (avec le temps qui passe en accéléré pour voir les ombres changer) », « s'assurer que les données de la
// Lune soient chargées au max »): sunrise along the terminator, the free camera alone (no craft flown: `film.eye` sets the main
// camera), filmed frame by frame on path shots about the Moon, the time running thousands of times fast (`__bh.game.warp`) — the eye
// fixed to the ground, the shadows withdrawing —:
//   1. the terminator from orbit, sweeping over the near side's plains (×6 000);
//   2. Copernicus at sunrise: the crater from the south, the Sun rising on the right from 0.5° to ~6° (×3 900);
//   3. over its west rim, facing the Sun: its floor's shadow withdrawing, the central peaks lit first (×3 000);
//   4. the Apennines at sunset, along them from their south-western end, 10 km up, the Sun low on the left: the scarp over Imbrium lit
//      from the side, the peaks' shadows growing east (×3 500);
//   5. rising over Copernicus, the shadows short now, the terminator below (×5 000).
// Each shot's own hour: the clock set between them (`__bh.game.jumpTo`) so its place sees the Sun at its first elevation — the subsolar
// longitude going west a turn a synodic month (`__bh.sys.subsolar`, checked). The eye's heights over the relief (`__bh.relief`, LOLA): each
// key raised so the eye clears the highest ground under its way by its margin. The Moon's data at its fullest: its tiles — LOLA's
// heights, imagery — waited for each frame (`flightReady`: « moon tiles n pending »), detail reach `veryFar`, every pixel shaded.
// Done when: every shot filmed, the Sun's elevation where asked at each start (±1.5°), the eye never in the ground, the film encoded.
// Duration: ~6 min (kerr-mini, PROMO_S=20, PROMO_WAIT=1); the film's at ratio 2, ~40 min. `MOON_ONLY=4` (or `2,4`) some shots only.

const ONLY = (process.env.MOON_ONLY ?? "")
  .split(",")
  .map(Number)
  .filter((n) => n > 0);
/** the film's length the shots are scaled to [s] */
const SECONDS = Number(process.env.PROMO_S ?? 44);
const K = SECONDS / 44;
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("moon");
mkdirSync(DIR, { recursive: true });

/** a synodic month [s], the scenes' second in M (10⁸ M☉) */
const SYN = 29.530589 * 86_400;
const S_PER_M = 4.925490947e-6 * 1e8;
const COPERNICUS: [number, number] = [9.62, -20.08];
const APENNINES: [number, number] = [19.9, -2.9];

interface Shot {
  name: string;
  /** its length [s at K = 1] */
  hold: number;
  /** the time's pace (× real time) — the film's warp at K = 1: a shorter test the same light, faster */
  warp: number;
  /** where the Sun is wanted at the start: the place, its elevation there [°] (east of it: a morning, the Sun rising; `evening`: west
   *  of it, the Sun setting) */
  sun: { at: [number, number]; el: number; evening?: boolean };
  /** its keys' heights [m] over the highest ground under their way, `clear` at least */
  clear: number;
  keys: PathKey[];
}

const SHOTS: Shot[] = [
  {
    name: "the terminator from orbit",
    hold: 8,
    warp: 6000,
    sun: { at: [0, -10], el: 2 },
    clear: 0,
    keys: [
      { u: 0, at: { lat: -18, lon: -2, h: 1.2e6 }, look: { lat: 2, lon: -12, h: 0 }, fov: 45 },
      { u: 1, at: { lat: -10, lon: -6, h: 4e5 }, look: { lat: 6, lon: -14, h: 0 }, fov: 50 },
    ],
  },
  {
    name: "Copernicus at sunrise",
    hold: 10,
    warp: 3900,
    sun: { at: COPERNICUS, el: 0.5 },
    clear: 3000,
    keys: [
      {
        u: 0,
        at: { lat: COPERNICUS[0] - 2.2, lon: COPERNICUS[1] - 0.9, h: 3.5e4 },
        look: { lat: COPERNICUS[0], lon: COPERNICUS[1], h: -2000 },
        fov: 50,
      },
      {
        u: 1,
        at: { lat: COPERNICUS[0] - 1.9, lon: COPERNICUS[1] + 0.3, h: 2.8e4 },
        look: { lat: COPERNICUS[0], lon: COPERNICUS[1], h: -2000 },
        fov: 50,
      },
    ],
  },
  {
    name: "over its west rim, facing the Sun",
    hold: 9,
    warp: 3000,
    sun: { at: COPERNICUS, el: 2 },
    clear: 1500,
    keys: [
      {
        u: 0,
        at: { lat: COPERNICUS[0] + 0.1, lon: COPERNICUS[1] - 1.75, h: 2500 },
        look: { lat: COPERNICUS[0], lon: COPERNICUS[1] + 0.6, h: -2500 },
        fov: 60,
      },
      {
        u: 1,
        at: { lat: COPERNICUS[0] + 0.05, lon: COPERNICUS[1] - 1.45, h: 2500 },
        look: { lat: COPERNICUS[0], lon: COPERNICUS[1] + 0.8, h: -2500 },
        fov: 60,
      },
    ],
  },
  {
    name: "the Apennines at sunset",
    hold: 9,
    warp: 3500,
    // (the range runs from Mons Wolff, 17° N 7° W, to Mons Hadley, 26° N 4° E, its scarp facing Imbrium to the north-west. At dawn
    // that scarp is in shadow: from the west, the Sun ahead at 1.5°, run 1 saw only shadowed faces, dark; from the east, the Sun behind,
    // run « full » saw them lit flat; along them, the Sun at 3°, from 26 → 19 km, « full2 » saw them dark and modest, 3 Dec 2026. At
    // sunset the Sun is in the west: seen along the range from its south-western end, 10 km up, it lights the scarp from the left, and
    // the peaks' shadows stretch east, growing as the Sun goes down 9° → ~4.5° in the shot. From 10–11 km and 120 km off, sunset-t1
    // saw the lit range low on the horizon: 6 km up and ~50 km from Mons Wolff, the range above it)
    sun: { at: APENNINES, el: 9, evening: true },
    clear: 3000,
    keys: [
      {
        u: 0,
        at: { lat: 16.3, lon: -8.4, h: 6000 },
        look: { lat: 20.5, lon: -2.5, h: 2000 },
        fov: 40,
      },
      {
        u: 1,
        at: { lat: 17.0, lon: -7.6, h: 6000 },
        look: { lat: 21.3, lon: -1.5, h: 2000 },
        fov: 40,
      },
    ],
  },
  {
    name: "rising over Copernicus",
    hold: 8,
    warp: 5000,
    sun: { at: COPERNICUS, el: 6 },
    clear: 3000,
    keys: [
      {
        u: 0,
        at: { lat: COPERNICUS[0] - 0.9, lon: COPERNICUS[1] - 0.2, h: 1.2e4 },
        look: { lat: COPERNICUS[0], lon: COPERNICUS[1], h: -2000 },
        fov: 55,
      },
      {
        u: 1,
        at: { lat: COPERNICUS[0] - 4, lon: COPERNICUS[1] - 2, h: 3e5 },
        look: { lat: COPERNICUS[0] + 1, lon: COPERNICUS[1] + 3, h: 0 },
        fov: 50,
      },
    ],
  },
];

describe.skipIf(!E2E)("the Moon's terminator — sunrise, the time running fast", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({
      width: SIZE.width,
      height: SIZE.height,
      hash: `scene=${encodeURIComponent("Moon: the terminator from orbit")}`,
      tiles: true,
    });
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `~${SECONDS} s: the terminator from orbit, Copernicus at sunrise, its rim, the Apennines, rising`,
    async () => {
      await app.scenario(`Vidéo promo · PV5 · le terminateur de la Lune en accéléré, ~${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["la Lune seule", "les plans", "le film encodé"]);

      await app.step("la Lune seule");
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: false, ship: false, detailReach: "veryFar" }); __bh.renderer.debugSkipShip = true;
        __bh.renderer.moonTiles.enabled = true; __bh.freeze(true); __bh.refresh(); return 1; })()`,
      );
      await app.settled(60_000);
      // (the relief known — LOLA's global map —: its heights not all 0)
      for (let i = 0; i < 60; i++) {
        if ((await app.js<number>(`__bh.relief("moon", ${COPERNICUS[0]}, ${COPERNICUS[1]})`)) !== 0) break;
        if (i === 59) throw new Error("the Moon's relief unknown after 30 s: __bh.relief 0 at Copernicus");
        await Bun.sleep(500);
      }
      await app.stepDone("sans appareil, le relief lu");

      await app.step("les plans");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const lows: number[] = [];
      const starts: { name: string; el: number; want: number }[] = [];
      const check = async (t: number, what: string) => {
        if (Math.abs(t - Math.round(t)) > 1e-6) return;
        const g = await app.js<{ body: string; lat: number; lon: number; altM: number } | null>(`__bh.sys.geodetic()`);
        const r = g?.body === "moon" ? await app.js<number>(`__bh.relief("moon", ${g.lat}, ${g.lon})`) : 0;
        const agl = g ? g.altM - r : Number.NaN;
        if (g?.body === "moon") lows.push(agl);
        const sun = await app.js<[number, number]>(`__bh.sys.subsolar("moon")`);
        console.log(
          `  t ${t} s · ${what} · ${g ? `${g.lat.toFixed(2)}°, ${g.lon.toFixed(2)}°, ${(agl / 1e3).toFixed(2)} km over the ground` : "—"} · subsolar ${sun[1].toFixed(2)}°`,
        );
      };
      // (the Sun's elevation at a place, from the subsolar point: 90° less their angle apart)
      const elevation = (sun: [number, number], at: [number, number]) => {
        const r = Math.PI / 180;
        const c = Math.sin(sun[0] * r) * Math.sin(at[0] * r) + Math.cos(sun[0] * r) * Math.cos(at[0] * r) * Math.cos((sun[1] - at[1]) * r);
        return 90 - Math.acos(Math.min(1, Math.max(-1, c))) / r;
      };
      // (each key raised over the highest ground on its way from the key before — 12 points, and ±0.05° about each)
      const overGround = async (sh: Shot) => {
        if (sh.clear <= 0) return sh.keys;
        const out: PathKey[] = [];
        for (const [i, k] of sh.keys.entries()) {
          const prev = sh.keys[Math.max(0, i - 1)]!.at;
          const top = await app.js<number>(`(() => { let m = -Infinity;
          for (let j = 0; j <= 12; j++) { const la = ${prev.lat} + (${k.at.lat - prev.lat}) * j / 12, lo = ${prev.lon} + (${k.at.lon - prev.lon}) * j / 12;
            for (const d of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]]) m = Math.max(m, __bh.relief("moon", la + d[0], lo + d[1])); }
          return m; })()`);
          const h = Math.max(k.at.h, top + sh.clear);
          if (h > k.at.h)
            console.log(
              `  ⛰ ${sh.name} key ${i}: ${(k.at.h / 1e3).toFixed(1)} → ${(h / 1e3).toFixed(1)} km (the ground ${(top / 1e3).toFixed(2)} km)`,
            );
          out.push({ ...k, at: { ...k.at, h } });
        }
        return out;
      };

      for (const [i, sh] of SHOTS.entries()) {
        if (ONLY.length && !ONLY.includes(i + 1)) continue;
        // (the hour: the subsolar point moved west until the place sees the Sun at its elevation — rising, east of it; setting, west
        // of it —, between two frames, not filmed)
        const s0 = await app.js<[number, number]>(`__bh.sys.subsolar("moon")`);
        const want = sh.sun.at[1] + (sh.sun.evening ? -1 : 1) * (90 - sh.sun.el);
        const dLon = (((s0[1] - want) % 360) + 360) % 360;
        const t = await app.js<number>(`__bh.game.now()`);
        await app.js(`(() => { __bh.game.jumpTo(${t + (dLon / 360) * (SYN / S_PER_M)}); __bh.freeze(true); __bh.refresh(); return 1; })()`);
        const s1 = await app.js<[number, number]>(`__bh.sys.subsolar("moon")`);
        const el = elevation(s1, sh.sun.at);
        starts.push({ name: sh.name, el, want: sh.sun.el });
        const keys = await overGround(sh);
        const s = Math.round(sh.hold * K * D.fps) / D.fps;
        const warp = sh.warp / K;
        console.log(`  ▶ ${sh.name} · ${s.toFixed(2)} s · the Sun ${el.toFixed(2)}° (asked ${sh.sun.el}°) · ×${Math.round(warp)}`);
        await D.play({ kind: "path", body: "moon", label: sh.name, hold: s, keys });
        // (low over the ground, the temporal blend off: each frame its own — VIDEOS-PROMO §8.1; the warp after the shot's first data)
        await app.js(
          `(() => { Object.assign(__bh.settings, ${sh.clear > 0 && sh.keys[0]!.at.h < 5e4 ? "{ temporalBlend: 1, temporalReprojection: false }" : "{ temporalBlend: 0.5, temporalReprojection: true }"});
          __bh.game.warp(${warp}); __bh.freeze(true); return 1; })()`,
        );
        await D.roll(s, (tt) => check(tt, sh.name));
      }
      const lowest = Math.min(...lows.filter(Number.isFinite));
      await app.stepDone(`${SHOTS.length} plans · l'œil au plus bas à ${(lowest / 1e3).toFixed(2)} km du sol`);

      // (a frame of each part kept)
      const n = D.filmed;
      for (const f of [0.05, 0.2, 0.3, 0.45, 0.55, 0.7, 0.85, 0.97]) {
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
      writeFileSync(join(DIR, "suns.json"), `${JSON.stringify(starts, null, 1)}\n`);
      for (const st of starts) expect(Math.abs(st.el - st.want)).toBeLessThan(1.5);
      expect(cuts.frames).toBe(n);
      expect(cuts.render.drift).toEqual([]);
      // (every kernel the film asked compiled — none failed, its frames held while one compiled (Director.frame, compileWaits) —, and
      // what data a frame still lacked when its wait gave up said: Sam, 3 Dec 2026, « s'assurer que tout compile, toutes les données »)
      const kernels = promoKernels(cuts as unknown as Parameters<typeof promoKernels>[0]);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(lowest).toBeGreaterThan(500);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images, ${cuts.dataWaits.filter((w) => w.gaveUp).length} données abandonnées`);
    },
    LIMIT,
  );
});

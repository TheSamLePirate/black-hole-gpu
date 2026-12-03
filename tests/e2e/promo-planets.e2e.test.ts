import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { Director, type PathKey } from "./lib/director";
import { promoDir, promoLabel, promoRender } from "./lib/promo-settings";

// The solar system (docs/PLAN-VIDEOS-PROMO.md PV5, film 5 — Sam, 3 Dec 2026: « les planètes du système solaire : un film où on voyage
// dans le système solaire (vitesse relativiste activée) pour voir chaque planète de près (Lune, Jupiter, Saturne, Mars en vue super
// qualité) »): the free camera alone (the Artemis left in its low orbit, hidden), filmed frame by frame —
//   the Earth's day side drawn back from its low orbit; then for each of the Moon, Mars, Jupiter, Saturn: the game's relativistic voyage
//   (`__bh.goTo`, the observer, `free` shot: the director's hands off — the sky ahead crowding and turning blue, the look ahead all the
//   way), then the world close on a `path` shot about it (`body`): from where the voyage left the eye
//   down over its terminator (the Moon's craters in long shadows, Mars's afternoon), across Jupiter's belts at its Great Red Spot's
//   latitude, round Saturn over its rings.
// The keys about each world are set at its arrival from its subsolar point then (`__bh.sys.subsolar`): the light wanted whatever the
// voyage's length. Each second the canvas, the pipeline, the voyage's β. Done when every voyage arrived (none stopped by the cap), the
// film holds the frames it counted, nothing lost, `render.drift` empty, the film encoded.
// Duration: ~20 min (kerr-mini, PROMO_S=40: the Earth and the voyages shortened, the worlds at the film's pace); the trailer's at
// ratio 2, data waited for: ~1 h.

/** the film's length [s]: the Earth's shot and the voyages' playback scaled to it; the worlds' close shots never — at the film's own
 *  pace in a test as in the film (Sam, 3 Dec 2026: « les films vont trop vite, surtout proche des planètes et en vue de surface »: a
 *  test at PROMO_S=20 played them 3.75 times faster) */
const SECONDS = Number(process.env.PROMO_S ?? 120);
const K = SECONDS / 120;
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("planets");
mkdirSync(DIR, { recursive: true });

/** a world's close shot: its keys from the eye's place at the arrival (`from`) and the subsolar point (`sun`) */
interface World {
  id: string;
  name: string;
  /** the voyage's playback there [s at K = 1] */
  voyage: number;
  /** the close shot's length [s] (at the film's pace whatever K) */
  hold: number;
  keys: (from: { lat: number; lon: number; h: number }, sun: [number, number]) => PathKey[];
}

const W = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
/** Valles Marineris's middle (Coprates Chasma) [° east], the Sun's hour angle wanted there [° west of its meridian: ~16 h 30 local,
 *  promo-mars's], a Martian sol [s], the scenes' second in M (10⁸ M☉) */
const MARS_MERIDIAN = -61;
const MARS_HOUR = 66;
const MARS_SOL = 88_775.244;
const S_PER_M = 4.925490947e-6 * 1e8;

/** the low keys (under 60 km) raised over the ground: their heights are over the body's figure, its relief — the Moon's ±10 km, Mars's
 *  volcanoes — would put a 1.5 km glide inside a ridge; each raised by the highest ground (`__bh.relief`: over the figure already —
 *  the figure's fall to the poles added once more, Jupiter's keys rose by 200 km) on 12 samples along its segment from the key before
 *  (said); a giant: none (0), its heights over its 1 bar level */
let pageJs: (<T>(js: string) => Promise<T>) | null = null;
async function overGround(body: string, keys: PathKey[]): Promise<PathKey[]> {
  const out: PathKey[] = [];
  for (const [i, k] of keys.entries()) {
    const at = k.at;
    const prev = i > 0 ? keys[i - 1]!.at : null;
    if (!prev || at.h > 6e4) {
      out.push(k);
      continue;
    }
    let top = Number.NEGATIVE_INFINITY;
    for (let j = 0; j <= 12; j++) {
      const lat = prev.lat + ((at.lat - prev.lat) * j) / 12;
      const lon = prev.lon + (W(at.lon - prev.lon) * j) / 12;
      top = Math.max(top, await pageJs!<number>(`__bh.relief(${JSON.stringify(body)}, ${lat}, ${W(lon)})`));
    }
    const lift = Math.max(0, top);
    console.log(
      `  ⛰ ${body} key ${i}: ${(at.h / 1000).toFixed(1)} km over the ground, its highest ${(top / 1000).toFixed(2)} km over the figure`,
    );
    out.push({ ...k, at: { ...at, h: at.h + lift } });
  }
  return out;
}

/** a key's place in the shot from the moment it is wanted at (0…1 of the hold): the path shot eased as a whole (a smoothstep), the key
 *  set where the eased shot reaches it then */
const atT = (t: number) => t * t * (3 - 2 * t);
/** the close shots' moments: the fall from where the voyage left the eye in the first 42 % of the hold, the last ~58 % near the ground,
 *  slow (Sam, 3 Dec 2026, run 7 watched live: « on va beaucoup trop vite à la surface des planètes, c'est inutile, on peut descendre
 *  aussi bas, mais pas aussi vite, descendre bas, c'est pour voir les détails »): 40 s, the fall from the voyage over the first 17 s —
 *  its sideways sweep done high, the keys below it straight over the descent —, then ~23 s near the ground: from ~20 km (Jupiter: 200)
 *  down, the height falls by at most a sixth a second and the ground slides by at most 0.07 rad/s (Jupiter 0.1), eased to rest at the
 *  end (computed from the keys with `pathAt`, 3 Dec 2026) */
const T = [0, 0.2, 0.42, 0.7, 1].map(atT);

const WORLDS: World[] = [
  {
    id: "moon",
    name: "the Moon: down over its terminator, its craters in long shadows",
    voyage: 8,
    hold: 40,
    // (the eye brought down onto the morning terminator — the Sun 10° over the ground on its right —, its look held on one point near
    // the terminator all the way down: Sam, 3 Dec 2026, « approche-toi de bien plus près », then « trop vite, surtout proche des
    // planètes et en vue de surface; certains mouvements inutiles et trop brusques », then « pas aussi vite »: 40 s at the film's pace,
    // the last 23 s from 20 km to 1.5 km, the ground sliding 5 km in all)
    keys: (f, [sl, so]) => {
      // (the Sun ~18° over the ground — 72° from the subsolar point —: at 10°, run « full2 », the end at 2 km sank into a crater rim's
      // shadow, the whole frame black)
      const look = { lat: sl - 1.3, lon: W(so - 72), h: 0 };
      return [
        { u: T[0]!, at: f, look, fov: 45 },
        { u: T[1]!, at: { lat: sl - 3, lon: W(so - 72.05), h: 2e5 }, look, fov: 50 },
        { u: T[2]!, at: { lat: sl - 3, lon: W(so - 72.05), h: 2e4 }, look, fov: 55 },
        { u: T[3]!, at: { lat: sl - 2.86, lon: W(so - 72), h: 5e3 }, look, fov: 58 },
        { u: T[4]!, at: { lat: sl - 2.82, lon: W(so - 72), h: 1.5e3 }, look, fov: 60 },
      ];
    },
  },
  {
    id: "mars",
    name: "Mars: down over Valles Marineris at the end of the afternoon",
    voyage: 9,
    hold: 40,
    // (down onto the plateau north of Coprates Chasma — Valles Marineris's middle —, the look held across the canyon on its floor by
    // the far wall, the Sun low in the west (the film's clock set at its start for it: MARS_HOUR); the last 23 s from 40 km to 3 km over
    // the plateau — ~8 km over the floor —, the ground sliding ~16 km. Sam, 3 Dec 2026: « ok, pour Valles Marineris » — the plain
    // before was even and bare, docs/progress/promo/pv5-planets-lent.jpg —; then « trop vite … trop brusques », « pas aussi vite »)
    // (Coprates there, read by promo-mars from MOLA: the north rim at 12.46° S, the plateau +4.0 km, the floor at 13.2° S, −5.1 km. The
    // eye ends over the rim — from 1° north of it, run « full2 », the rim hid the floor: only the plateau and the haze —, the look down
    // across the floor to the south wall's foot)
    keys: (f) => {
      // (the look on the floor itself, the end 5 km over the rim: at 3 km, the far wall's foot looked at, run « full3 », the rim's lip
      // hid the floor again over the last 7 s, the near ground filling the frame)
      const look = { lat: -13.2, lon: -61.15, h: -5000 };
      return [
        { u: T[0]!, at: f, look, fov: 45 },
        { u: T[1]!, at: { lat: -12.15, lon: -60.98, h: 6e5 }, look, fov: 48 },
        { u: T[2]!, at: { lat: -12.15, lon: -60.98, h: 4e4 }, look, fov: 52 },
        { u: T[3]!, at: { lat: -12.33, lon: -61, h: 1.5e4 }, look, fov: 56 },
        { u: T[4]!, at: { lat: -12.4, lon: -61.02, h: 5e3 }, look, fov: 60 },
      ];
    },
  },
  {
    id: "jupiter",
    name: "Jupiter: down into its clouds in the afternoon, the Sun low ahead",
    voyage: 9,
    hold: 40,
    // (down into its clouds — Sam, 3 Dec 2026: « pour Jupiter, on peut même aller dans les nuages », after the P11 view « inside »
    // (tests/e2e/lib/planet-views.ts, docs/progress/planetes-aaa/P11.md): 14° S, in the afternoon — the Sun 17° over the west —, from
    // 3 000 km over the belts to the sea of clouds at 60 km — its holes down to the yellow deck —, then over its tops at 32 km, the
    // look raised to the horizon in the west, the Sun in the haze ahead. Under ~35 km the eye went into the deck: brown and even (run 4,
    // 3 Dec 2026). « Trop vite … trop brusques », « pas aussi vite »: the look on one point all the way down, raised only over the last
    // part; the last 23 s from 200 km to 32 km, ~70 km along. The heights over the 1 bar level — the figure —; none under it: the
    // path's heights go on a log scale)
    keys: (f, [_sl, so]) => {
      const down = { lat: -14, lon: W(so + 72), h: 0 };
      return [
        { u: T[0]!, at: f, look: down, fov: 40 },
        { u: T[1]!, at: { lat: -14.05, lon: W(so + 72.52), h: 3e6 }, look: down, fov: 45 },
        { u: T[2]!, at: { lat: -14.05, lon: W(so + 72.52), h: 2e5 }, look: down, fov: 55 },
        { u: T[3]!, at: { lat: -14.005, lon: W(so + 72.485), h: 6e4 }, look: { lat: -14, lon: W(so + 71.6), h: 1.5e4 }, fov: 65 },
        { u: T[4]!, at: { lat: -14, lon: W(so + 72.46), h: 4.2e4 }, look: { lat: -14, lon: W(so + 71.2), h: 3.5e4 }, fov: 70 },
      ];
    },
  },
  {
    id: "saturn",
    name: "Saturn, round over its rings",
    voyage: 9,
    hold: 20,
    // (a slow quarter turn over its rings, the look held on its centre: 27° of longitude in 20 s — on the rings' lit face, the eye on
    // the Sun's side of their plane: north of it, the Sun south, run « full3 » saw them go dark from the 9th second)
    keys: (f, [sl, so]) => {
      const look = { lat: 0, lon: W(so), h: 0 };
      const side = sl < 0 ? -1 : 1;
      return [
        { u: 0, at: f, look, fov: 45 },
        { u: 0.45, at: { lat: 20 * side, lon: W(so + 15), h: 3e8 }, look, fov: 47 },
        { u: 1, at: { lat: 14 * side, lon: W(so - 12), h: 2e8 }, look, fov: 50 },
      ];
    },
  },
];

describe.skipIf(!E2E)("the solar system — relativistic voyages to the worlds, each seen close", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    pageJs = <T>(js: string) => app.js<T>(js);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`~${SECONDS} s: the Earth, the Moon, Mars, Jupiter, Saturn`, async () => {
    await app.scenario(`Vidéo promo · PV5-5 · le système solaire, voyages relativistes, ~${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["la caméra seule", "la Terre quittée", "les mondes", "le film encodé"]);

    await app.step("la caméra seule");
    // (the Artemis left in its orbit and hidden, no craft flown — the main camera the free one, `film.eye` setting it; with the
    // craft flown, the spectator's voyage to Mars saw it twice, 3 Dec 2026 —; the observer travels, the voyage's own pace: 10⁵ g
    // capped at 0.999 c, ~0.93 c to Mars, ~0.99 c to Saturn)
    await app.js(
      `(() => { Object.assign(__bh.settings, { traffic: false, ship: false, voyageWho: "observer", voyageBy: "auto", detailReach: "veryFar" });
        __bh.renderer.debugSkipShip = true; __bh.freeze(true); __bh.refresh(); return 1; })()`,
    );
    // (the film's clock set so that at Mars the Sun stands MARS_HOUR° west of Valles Marineris's meridian — the end of its afternoon, as
    // promo-mars —: the subsolar point goes westwards, a turn a sol; within that sol the Earth's, the Moon's, the giants' shots follow
    // their own subsolar points whatever the hour)
    const sunM = await app.js<[number, number]>(`__bh.sys.subsolar("mars")`);
    const now0 = await app.js<number>(`__bh.game.now()`);
    const dM = ((((sunM[1] - (MARS_MERIDIAN - MARS_HOUR)) % 360) + 360) % 360) / 360;
    await app.js(`(() => { __bh.game.jumpTo(${now0 + (dM * MARS_SOL) / S_PER_M}); __bh.freeze(true); __bh.refresh(); return 1; })()`);
    await app.settled(60_000);
    await app.stepDone("l'Artemis en orbite basse, caché ; l'heure du soir sur Valles Marineris");

    await app.step("la Terre quittée");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const checks: { t: number; canvas: number[]; pipeline: string; beta: number | null; at: string | null; lost: string | null }[] = [];
    const check = async (t: number, what: string) => {
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const k = await app.js<
        (typeof checks)[number]
      >(`(() => { const c = document.querySelector("#view"), g = __bh.sys.geodetic(), v = __bh.voyage();
        return { t: ${t}, canvas: [c.width, c.height], pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)), beta: v ? v.beta : null,
          at: g ? g.body + " " + (g.altM / 1e3).toFixed(0) + " km" : null, lost: document.querySelector(".craft-lost")?.textContent ?? null }; })()`);
      checks.push(k);
      console.log(
        `  t ${t} s · ${what} · ${k.at ?? "—"}${k.beta !== null ? ` · β ${k.beta.toFixed(3)}` : ""}${k.lost ? ` · LOST: ${k.lost}` : ""}`,
      );
    };
    // (the Earth's day side from the craft's low orbit, the eye drawn back to the whole disc — the keys from the subsolar point)
    const sunE = await app.js<[number, number]>(`__bh.sys.subsolar("earth")`);
    const earthS = Math.round(6 * K * D.fps) / D.fps;
    await D.play({
      kind: "path",
      label: "the Earth's day side, drawn back",
      hold: earthS,
      keys: [
        {
          u: 0,
          at: { lat: sunE[0] + 18, lon: W(sunE[1] - 30), h: 4.2e5 },
          look: { lat: sunE[0] + 8, lon: W(sunE[1] - 10), h: 0 },
          fov: 60,
        },
        { u: 1, at: { lat: sunE[0] + 10, lon: W(sunE[1] - 25), h: 2.4e7 }, look: { lat: sunE[0], lon: W(sunE[1]), h: 0 }, fov: 40 },
      ],
    });
    await D.roll(earthS, (t) => check(t, "the Earth"));
    await app.stepDone(`${earthS.toFixed(1)} s`);

    await app.step("les mondes");
    const arrived: { id: string; voyageS: number; peakBeta: number }[] = [];
    let left: { id: string; lat: number; lon: number; h: number } | null = null;
    for (const w of WORLDS) {
      // (the voyage: its playback set, begun at the cut — the director's hands off —, frame by frame to its end, capped at twice its
      // playback; no pre-roll: none of the voyage played unseen. The head no longer turned round halfway — 6° a frame, 144°/s —: Sam,
      // 3 Dec 2026, « certains mouvements sont inutiles et trop brusques »)
      const wall = Math.max(4, w.voyage * K);
      await app.js(`(__bh.settings.voyageWall = ${wall}, 1)`);
      // (left from inside a giant's clouds the voyage does not move — Saturn's stayed 8 s at 13 km over Jupiter's, β 0, 3 Dec 2026,
      // docs/PROBLEMES-A-REGLER.md VOYAGE-NUAGES-GEANTE —: the voyage's cut begun from 200 000 km over the place)
      const lift =
        left && left.h < 1e6 && (left.id === "jupiter" || left.id === "saturn")
          ? `__bh.film.eye(${left.lat}, ${left.lon}, 2e8, 0, -70, 45, 0, ${JSON.stringify(left.id)}); `
          : "";
      // (a program of one shot: held until the next is asked — a voyage longer than its playback went on under the director's own
      // playlist once its hold ran out, the cockpit or « its own choice » cut in before the arrival, 3 Dec 2026)
      await D.program([
        {
          kind: "free",
          label: `the voyage to ${w.id}`,
          hold: wall,
          preroll: 0,
          js: `${lift}__bh.goTo(${JSON.stringify(w.id)})`,
        },
      ]);
      let n = 0,
        peak = 0;
      for (; n < Math.round(wall * 2 * D.fps); n++) {
        const v = await app.js<{ u: number; beta: number } | null>(
          `(() => { const v = __bh.voyage(); return v ? { u: v.u, beta: v.beta } : null; })()`,
        );
        if (!v && n > 2) break;
        if (v) peak = Math.max(peak, v.beta);
        // (the world's kernels — asked at the departure, `prewarmNear` — still compiling as it nears: the film's clock held until they
        // are, none of the waiting sky filmed)
        if ((await app.js<string[]>(`__bh.renderer.compilingNow`)).length) await D.compiled();
        await D.roll(1 / D.fps, (t) => check(t, `voyage → ${w.id}`));
      }
      await D.compiled();
      const stillOn = await app.js<boolean>(`!!__bh.voyage()`);
      console.log(
        `  ▶ ${w.id}: voyage ${(n / D.fps).toFixed(1)} s on the film, β peak ${peak.toFixed(3)}${stillOn ? " — NOT ARRIVED (cap)" : ""}`,
      );
      if (stillOn) break;
      arrived.push({ id: w.id, voyageS: n / D.fps, peakBeta: peak });
      // (the world close: its keys from where the voyage left the eye and its subsolar point now)
      const g = await app.js<{ body: string; lat: number; lon: number; altM: number } | null>(`__bh.sys.geodetic()`);
      const sun = await app.js<[number, number]>(`__bh.sys.subsolar(${JSON.stringify(w.id)})`);
      if (w.id === "mars") {
        const ha = W(MARS_MERIDIAN - sun[1]);
        console.log(`  ☀ Mars: the Sun ${ha.toFixed(1)}° west of Valles Marineris's meridian (asked ${MARS_HOUR}°)`);
        expect(Math.abs(ha - MARS_HOUR)).toBeLessThan(10);
      }
      const from = g && g.body === w.id ? { lat: g.lat, lon: g.lon, h: g.altM } : null;
      if (!from)
        console.log(`  ⚠ ${w.id}: the eye not about it after the voyage (${g?.body ?? "—"}) — its shot from its first key's place`);
      const keys = await overGround(w.id, w.keys(from ?? { lat: sun[0], lon: W(sun[1] - 30), h: 2e7 }, sun));
      const s = Math.round(w.hold * D.fps) / D.fps;
      await D.play({ kind: "path", body: w.id, label: w.name, hold: s, keys });
      // (a world with a ground — the Moon, Mars —: near it, the temporal blend off, each frame its own (VIDEOS-PROMO §8.1): with it the
      // Moon's ground at 2 km went to streaks toward the horizon, the history smeared by the descent, run « full », 3 Dec 2026. The
      // fall over the first 17 s with it, the last ~23 s without)
      const ground = w.id === "moon" || w.id === "mars";
      const high = ground ? Math.round(w.hold * 0.42 * D.fps) / D.fps : s;
      await D.roll(high, (t) => check(t, w.id));
      if (ground) {
        await app.js(`(() => { Object.assign(__bh.settings, { temporalBlend: 1, temporalReprojection: false }); return 1; })()`);
        await D.roll(s - high, (t) => check(t, w.id));
        await app.js(`(() => { Object.assign(__bh.settings, { temporalBlend: 0.5, temporalReprojection: true }); return 1; })()`);
      }
      const end = keys[keys.length - 1]!.at;
      left = { id: w.id, lat: end.lat, lon: end.lon, h: end.h };
    }
    await app.stepDone(`${arrived.length}/${WORLDS.length} mondes atteints`);

    // (a frame of each part kept)
    const n = D.filmed;
    for (const f of [0.03, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 0.99]) {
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
    writeFileSync(join(DIR, "voyages.json"), `${JSON.stringify(arrived, null, 1)}\n`);
    expect(arrived.map((a) => a.id)).toEqual(WORLDS.map((w) => w.id));
    expect(arrived.filter((a) => a.id !== "moon").every((a) => a.peakBeta > 0.5)).toBe(true);
    expect(cuts.frames).toBe(n);
    expect(cuts.render.drift).toEqual([]);
    // (every kernel the film asked compiled — none failed, its frames held while one compiled (Director.frame, compileWaits) —, and
    // what data a frame still lacked when its wait gave up said: Sam, 3 Dec 2026, « s'assurer que tout compile, toutes les données »)
    const k = cuts as unknown as {
      compiles?: { count: number; compiles: { pipeline: string; ok: boolean }[] } | null;
      compileWaits?: { frame: number; s: number; what: string[] }[];
      dataWaits: { frame: number; gaveUp: boolean; why: string[] }[];
    };
    const short = k.dataWaits.filter((w) => w.gaveUp);
    console.log(
      `  kernels: ${k.compiles?.count ?? "?"} compiled, ${(k.compileWaits ?? []).length} frames held for them (${(k.compileWaits ?? []).reduce((a, w) => a + w.s, 0).toFixed(1)} s); data given up on before ${short.length} frames${short.length ? ` — first: ${short[0]!.why.join("; ")}` : ""}`,
    );
    expect(k.compiles?.compiles.filter((c) => !c.ok).map((c) => c.pipeline) ?? []).toEqual([]);
    expect(checks.every((k) => !k.lost)).toBe(true);
    expect(film).toBeTruthy();
    await app.stepDone(`${cuts.frames} images, ${cuts.dataWaits.filter((w) => w.gaveUp).length} données abandonnées`);
  }, 7_200_000);
});

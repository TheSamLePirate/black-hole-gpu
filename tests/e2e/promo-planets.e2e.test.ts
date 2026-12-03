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
//   (`__bh.goTo`, the observer, `free` shot: the director's hands off — the sky ahead crowding and turning blue, the head turned back
//   once halfway, the world left reddened), then the world close on a `path` shot about it (`body`): from where the voyage left the eye
//   down over its terminator (the Moon's craters in long shadows, Mars's afternoon), across Jupiter's belts at its Great Red Spot's
//   latitude, round Saturn over its rings.
// The keys about each world are set at its arrival from its subsolar point then (`__bh.sys.subsolar`): the light wanted whatever the
// voyage's length. Each second the canvas, the pipeline, the voyage's β. Done when every voyage arrived (none stopped by the cap), the
// film holds the frames it counted, nothing lost, `render.drift` empty, the film encoded.
// Duration: ~10 min (kerr-mini, PROMO_S=20: the voyages and shots scaled); the trailer's at ratio 2, data waited for: ~1 h.

/** the film's length the shots are scaled to [s] (the voyages' playback too) */
const SECONDS = Number(process.env.PROMO_S ?? 75);
const K = SECONDS / 75;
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
  /** the close shot's length [s at K = 1] */
  hold: number;
  keys: (from: { lat: number; lon: number; h: number }, sun: [number, number]) => PathKey[];
}

const W = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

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

const WORLDS: World[] = [
  {
    id: "moon",
    name: "the Moon: down over its terminator, its craters in long shadows",
    voyage: 8,
    hold: 12,
    // (the eye brought down along the morning terminator — the Sun 10° over the ground on its right —, then gliding north at 1.5 km over
    // its craters, the horizon ahead: Sam, 3 Dec 2026, « pour les planètes où on a des super détails (Lune, Mars, Jupiter), approche-toi
    // de bien plus près »). Near the ground the eye mostly comes down — 4.5 km along it from 8 to 1.5 km, ~1 km/s on the film's
    // 12 s: 55 km there smeared the whole ground, 3 Dec 2026)
    keys: (f, [sl, so]) => [
      { u: 0, at: f, look: { lat: sl, lon: W(so - 80), h: 0 }, fov: 45 },
      { u: 0.35, at: { lat: sl - 6, lon: W(so - 81), h: 3.5e5 }, look: { lat: sl + 1, lon: W(so - 80), h: 0 }, fov: 50 },
      { u: 0.65, at: { lat: sl - 2.75, lon: W(so - 80), h: 8e3 }, look: { lat: sl - 1.6, lon: W(so - 80), h: 0 }, fov: 58 },
      { u: 1, at: { lat: sl - 2.6, lon: W(so - 80), h: 1.5e3 }, look: { lat: sl - 1.3, lon: W(so - 80), h: 0 }, fov: 60 },
    ],
  },
  {
    id: "mars",
    name: "Mars in the afternoon, its canyons and its dust",
    voyage: 9,
    hold: 12,
    // (down to its afternoon ground, then low over it at 3 km, the long shadows of its relief ahead — Sam: « bien plus près »; the
    // last stretch mostly down, ~15 km along it)
    keys: (f, [sl, so]) => [
      { u: 0, at: f, look: { lat: sl, lon: W(so - 45), h: 0 }, fov: 45 },
      { u: 0.35, at: { lat: sl - 18, lon: W(so - 40), h: 1.2e6 }, look: { lat: sl - 6, lon: W(so - 50), h: 0 }, fov: 48 },
      { u: 0.65, at: { lat: sl - 7.75, lon: W(so - 54.8), h: 2.5e4 }, look: { lat: sl - 6.6, lon: W(so - 56.5), h: 0 }, fov: 55 },
      { u: 1, at: { lat: sl - 7.6, lon: W(so - 55), h: 3e3 }, look: { lat: sl - 6.7, lon: W(so - 56.5), h: 0 }, fov: 60 },
    ],
  },
  {
    id: "jupiter",
    name: "Jupiter: down into its clouds in the afternoon, the Sun low ahead",
    voyage: 9,
    hold: 12,
    // (down into its clouds — Sam, 3 Dec 2026: « pour Jupiter, on peut même aller dans les nuages », after the P11 view « inside »
    // (tests/e2e/lib/planet-views.ts, docs/progress/planetes-aaa/P11.md): 14° S, in the afternoon — the Sun 17° over the west —, from
    // 4 000 km over the belts to the sea of clouds at 60 km — its holes down to the yellow deck —, then over its tops at 30 km, the
    // look level to the west, the Sun in the haze ahead. Under ~35 km the eye went into the deck: brown and even (run 4, 3 Dec 2026).
    // The heights over the 1 bar level — the figure —; none under it: the path's heights go on a log scale)
    keys: (f, [_sl, so]) => [
      { u: 0, at: f, look: { lat: -14, lon: W(so + 72), h: 0 }, fov: 40 },
      { u: 0.3, at: { lat: -16, lon: W(so + 88), h: 4e6 }, look: { lat: -14, lon: W(so + 74), h: 0 }, fov: 45 },
      { u: 0.5, at: { lat: -14.1, lon: W(so + 72.6), h: 2.5e5 }, look: { lat: -14, lon: W(so + 72), h: 0 }, fov: 55 },
      { u: 0.75, at: { lat: -14, lon: W(so + 72.42), h: 6e4 }, look: { lat: -14, lon: W(so + 71.3), h: 3e4 }, fov: 65 },
      { u: 1, at: { lat: -14, lon: W(so + 72.38), h: 3e4 }, look: { lat: -14, lon: W(so + 71.2), h: 3e4 }, fov: 70 },
    ],
  },
  {
    id: "saturn",
    name: "Saturn, round over its rings",
    voyage: 9,
    hold: 12,
    keys: (f, [_sl, so]) => [
      { u: 0, at: f, look: { lat: 0, lon: W(so), h: 0 }, fov: 45 },
      { u: 0.4, at: { lat: 22, lon: W(so + 35), h: 3.2e8 }, look: { lat: 0, lon: W(so + 10), h: 0 }, fov: 45 },
      { u: 1, at: { lat: 12, lon: W(so - 25), h: 1.8e8 }, look: { lat: 0, lon: W(so - 5), h: 0 }, fov: 50 },
    ],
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
    await app.settled(60_000);
    await app.stepDone("l'Artemis en orbite basse, caché");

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
      // playback; about halfway the head turned round 6° a frame — the world left, its sky reddened and thinned — then ahead again, as
      // scripts/camera-video.ts's voyage; no pre-roll: none of the voyage played unseen)
      const wall = Math.max(4, w.voyage * K);
      await app.js(`(__bh.settings.voyageWall = ${wall}, 1)`);
      // (left from inside a giant's clouds the voyage does not move — Saturn's stayed 8 s at 13 km over Jupiter's, β 0, 3 Dec 2026,
      // docs/PROBLEMES-A-REGLER.md VOYAGE-NUAGES-GEANTE —: the voyage's cut begun from 200 000 km over the place)
      const lift =
        left && left.h < 1e6 && (left.id === "jupiter" || left.id === "saturn")
          ? `__bh.film.eye(${left.lat}, ${left.lon}, 2e8, 0, -70, 45, 0, ${JSON.stringify(left.id)}); `
          : "";
      await D.play({
        kind: "free",
        label: `the voyage to ${w.id}`,
        hold: wall,
        preroll: 0,
        js: `${lift}__bh.goTo(${JSON.stringify(w.id)})`,
      });
      let n = 0,
        peak = 0;
      for (; n < Math.round(wall * 2 * D.fps); n++) {
        const v = await app.js<{ u: number; beta: number } | null>(
          `(() => { const v = __bh.voyage(); return v ? { u: v.u, beta: v.beta } : null; })()`,
        );
        if (!v && n > 2) break;
        if (v) {
          peak = Math.max(peak, v.beta);
          if (v.u > 0.42 && v.u < 0.62 && w.id !== "moon")
            await app.js(`(__bh.camera.viewController().voyageLook(${v.u < 0.52 ? 6 : -6}, 0), 1)`);
        }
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
      const from = g && g.body === w.id ? { lat: g.lat, lon: g.lon, h: g.altM } : null;
      if (!from)
        console.log(`  ⚠ ${w.id}: the eye not about it after the voyage (${g?.body ?? "—"}) — its shot from its first key's place`);
      const keys = await overGround(w.id, w.keys(from ?? { lat: sun[0], lon: W(sun[1] - 30), h: 2e7 }, sun));
      const s = Math.round(w.hold * K * D.fps) / D.fps;
      await D.play({ kind: "path", body: w.id, label: w.name, hold: s, keys });
      await D.roll(s, (t) => check(t, w.id));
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
    expect(checks.every((k) => !k.lost)).toBe(true);
    expect(film).toBeTruthy();
    await app.stepDone(`${cuts.frames} images, ${cuts.dataWaits.filter((w) => w.gaveUp).length} données abandonnées`);
  }, 7_200_000);
});

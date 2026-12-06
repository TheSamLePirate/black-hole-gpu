import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eclipseDetail } from "../../src/eclipse/details";
import { azAltAt, solarEclipses } from "../../src/eclipse/earth-moon";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(5_400_000);

// The sky's remarkable shots over remarkable places (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 5 Dec 2026, for the trailer: « les plans
// remarquables : l'éclipse totale de 2026, les aurores boréales, une vue magnifique de coucher de soleil en accéléré, analemme, filet
// d'étoiles circumpolaires avec paysage. Que des plans magnifiques de préférence avec des beaux paysages remarquables »), filmed frame by
// frame from a camera on its tripod (`path` shots, the eye fixed to the ground: `film.eye`), no craft flown, the time running at each
// shot's pace (`__bh.game.warp`):
//   1. the total eclipse of 12 August 2026 at Kirkjufell (Snæfellsnes, Iceland — totality 2 min 15 s from about 17:46:30 UTC there,
//      the Sun 25° up at 250°): from 3 km on the mountain's far side from the Sun, the mountain under it — the shadow falling (×10),
//      the last crescent and the corona in a telephoto (×2), the totality wide (×1, the exposure raised 2 EV); the contacts the game's
//      eclipse calculator's (src/eclipse) at the eye itself (C2 17:46:28 — the corona already round at C2 − 4 s in the telephoto:
//      the crescent then under a pixel, sky-t1);
//   2. the northern lights over the Lofoten (Hamnøy, Olstind across the water), 9 Dec 2026 21:00 UTC, the Moon 44° down, Kp 7 (×30),
//      the eye gliding 250 m along the shore as it pans (Sam, 5 Dec 2026: « un peu de mouvement caméra pour rendre la scène plus
//      spatiale » — each aurora shot its move, `end`, eased);
//      then from space (Sam, 5 Dec 2026: « une vue de l'espace des aurores, comme la scène » — Jupiter's from its shadow, and
//      aurora-oval's views): at the station's height over Manitoba at its midnight, the night of the new Moon, gliding east — the oval
//      over the Earth looking south, then the whole oval from 4 000 km in the Earth's shadow (sky-t2: from 400 km looking north, its far
//      side beyond the pole hardly showed);
//   3. the sunset over Everest from Kala Patthar (5 645 m), 15 Oct 2026: the last light on Everest and Nuptse, the blue hour (×350);
//   4. the analemma over Monument Valley's Mittens, a time-lapse: the view fixed, the same morning moment (15:30 UTC) one day a frame
//      for a year — each frame the valley's own image that day, its shadows turning with the seasons —, the Sun's trail of the days
//      before laid over it (`film.stack("over")`: the disc's saturated pixels kept, nothing rendered twice);
//   5. the circumpolar star trails over the Matterhorn, seen from Lago Blu over Breuil-Cervinia (2 215 m, its south face 4 km away,
//      28° up at 38°, the pole 46° up on its left), the evening of 16 Dec 2026: three hours of the turning sky stacked frame after frame
//      (×900), the mountain lit by the Moon behind the camera (32° up in the south-west at the start), the exposure raised 2 EV
//      (Mont-Saint-Michel first: its rock and abbey not drawn — a bump of a few pixels at 1.2 km, sky-t10 —; moonless, nothing showed);
// The times and aims from the game's own ephemerides (`azAltAt`: the Sun's, the Moon's at the place). `SKY_ONLY=1,4` some scenes; the
// shots scaled to `PROMO_S` (else their sum, 104 s). Each second the time and the Sun's height as the game has it. Done when every shot
// filmed, the Sun where asked at each start (±1.5°) and the game's subsolar point with the test's ephemeris (±1°), the Moon down for the
// night's shots, `render.drift` empty, no kernel failed.
// Duration: ~15 min (kerr-mini, a test's film); the final ~1.5 h.

const ONLY = (process.env.SKY_ONLY ?? "")
  .split(",")
  .map(Number)
  .filter((n) => n > 0);
/** (the traced sky — the Sun, the corona, the auroras, the stars — each ray its pixel: at the automatic subsampling the eclipse's Sun
 *  came out a stack of squares and the auroras in blocks, sky-t1; Sam, 5 Dec 2026: « pour l'éclipse, régler le sub sampling à ×1 pour
 *  la voir en détail ») the subsampling ×1 whatever PROMO_SUBSAMPLING says */
const R = { ...promoRender(), subsampling: 1 as const };
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("sky");
mkdirSync(DIR, { recursive: true });
const rad = Math.PI / 180;
const ms = (iso: string) => Date.parse(iso);
/** the Sun's or the Moon's azimuth (from the north, east positive) and height [°] at a place and time */
const sky = (id: "sun" | "moon", lat: number, lon: number, t: number) => azAltAt(id, lat * rad, lon * rad, 0, t);
/** a point `km` from (lat, lon) along the azimuth `az` [°] (a flat step: a few kilometres) */
const offset = (lat: number, lon: number, az: number, km: number): [number, number] => [
  lat + (km * Math.cos(az * rad)) / 111.2,
  lon + (km * Math.sin(az * rad)) / (111.32 * Math.cos(lat * rad)),
];

const KIRKJUFELL: [number, number] = [64.9416, -23.3069];
/** the 12 Aug 2026 eclipse's contacts at a place [ms UTC] (the game's calculator) */
const contacts = (lat: number, lon: number) => {
  const e = solarEclipses(Date.UTC(2026, 7, 11), Date.UTC(2026, 7, 13))[0]!;
  const d = eclipseDetail(e, { lat, lon }) as unknown as { here?: { contacts: { name: string; t: number }[] } };
  const c = (n: string) => d.here?.contacts.find((x) => x.name === n)?.t;
  const c2 = c("C2"),
    c3 = c("C3");
  if (c2 === undefined || c3 === undefined) throw new Error(`no totality at ${lat}, ${lon}`);
  return { c2, c3 };
};
const SUN_PEAK = sky("sun", KIRKJUFELL[0], KIRKJUFELL[1], contacts(KIRKJUFELL[0], KIRKJUFELL[1]).c2);
/** the eye, 3 km from the mountain away from the Sun: the mountain under it */
const FJORD = offset(KIRKJUFELL[0], KIRKJUFELL[1], SUN_PEAK.az + 180, 3);
const { c2: C2, c3: C3 } = contacts(FJORD[0], FJORD[1]);
const SUN_C2 = sky("sun", FJORD[0], FJORD[1], C2);

interface Scene {
  n: number;
  name: string;
  /** the place's own settings (clouds, auroras…) */
  settings: Record<string, unknown>;
  shots: {
    label: string;
    /** its start [ms UTC] */
    at: number;
    /** × real time */
    warp: number;
    /** its length [s at K = 1] */
    hold: number;
    /** the eye's place and its height over the ground [m] (the ground read at the place: `__bh.relief`, the geoid taken off) */
    eye: { lat: number; lon: number; h: number };
    /** where the eye ends, gliding (else still) */
    to?: { lat: number; lon: number };
    /** the camera's move over the shot (Sam, 5 Dec 2026, the auroras: « un peu de mouvement caméra pour rendre la scène plus
     *  spatiale »): its aim, its lens and its height over the ground [m] at the end, eased in and out (else as at the start) */
    end?: { heading?: number; pitch?: number; fov?: number; h?: number };
    /** the exposure's bias [EV] for the shot (the meter's kept) */
    ev?: number;
    heading?: number;
    pitch?: number;
    look?: { lat: number; lon: number; h: number };
    fov: number;
    /** the Sun's height wanted at its start [°] */
    sunEl?: number;
    /** the Moon down at its start */
    moonDown?: boolean;
    /** the Moon up at its start (its light on the landscape) */
    moonUp?: boolean;
  }[];
  /** a multiple exposure: the analemma's dates, the star trails' turning sky */
  stack?: "analemma" | "trails";
}

const SCENES: Scene[] = [
  {
    n: 1,
    name: "the total eclipse at Kirkjufell, 12 Aug 2026",
    settings: { earthClouds: 0, aurora: 0 },
    shots: [
      {
        label: "Kirkjufell: the Moon's shadow falling, the Sun over the mountain (×10)",
        at: C2 - 100_000,
        warp: 10,
        hold: 12,
        eye: { lat: FJORD[0], lon: FJORD[1], h: 4 },
        heading: SUN_C2.az,
        pitch: 12,
        fov: 36,
      },
      {
        label: "the last crescent, then the corona (telephoto, ×2)",
        at: C2 - 20_000,
        warp: 2,
        hold: 10,
        eye: { lat: FJORD[0], lon: FJORD[1], h: 4 },
        heading: SUN_C2.az,
        pitch: SUN_C2.alt,
        fov: 2.4,
      },
      {
        label: "the totality: the mountain dark, the glow all round the horizon (×1)",
        at: Math.min(C2 + 40_000, C3 - 15_000),
        warp: 1,
        hold: 8,
        eye: { lat: FJORD[0], lon: FJORD[1], h: 4 },
        heading: SUN_C2.az,
        pitch: 12,
        fov: 50,
        ev: 2,
      },
    ],
  },
  {
    n: 2,
    name: "the northern lights over the Lofoten",
    settings: { earthClouds: 0, aurora: 7, auroraLive: false },
    shots: [
      {
        label: "Hamnøy, Olstind across the water: the auroras' curtains, gliding along the shore (×30)",
        at: ms("2026-12-09T21:00:00Z"),
        warp: 30,
        hold: 12,
        eye: { lat: 67.9447, lon: 13.1322, h: 8 },
        to: { lat: 67.9441, lon: 13.1378 },
        heading: 218,
        pitch: 17,
        fov: 70,
        end: { heading: 240, pitch: 23 },
        moonDown: true,
      },
      {
        label: "from space: the oval over the Earth, 400 km over Manitoba at its midnight, looking south (×30)",
        at: ms("2026-12-10T07:00:00Z"),
        warp: 30,
        hold: 9,
        eye: { lat: 58, lon: -99, h: 400_000 },
        to: { lat: 58, lon: -91 },
        heading: 172,
        pitch: -22,
        fov: 90,
        end: { heading: 192, pitch: -17 },
        moonDown: true,
      },
      {
        label: "from space: the whole oval over Canada, from 4 000 km down to 2 600 km, in the Earth's shadow (×60)",
        at: ms("2026-12-10T07:05:00Z"),
        warp: 60,
        hold: 9,
        eye: { lat: 50, lon: -100, h: 4_000_000 },
        to: { lat: 52, lon: -97 },
        heading: 0,
        pitch: -88,
        fov: 70,
        end: { heading: 15, pitch: -76, h: 2_600_000 },
        // (the day's limb beyond the pole in the field: the meter adapts to it and the oval vanished — sky-t7, aurora-oval's lesson)
        ev: 2.5,
        moonDown: true,
      },
    ],
  },
  {
    n: 3,
    name: "the sunset over Everest from Kala Patthar",
    settings: { earthClouds: 0, aurora: 0 },
    shots: [
      {
        label: "Everest and Nuptse: the last light, the blue hour (×350)",
        at: ms("2026-10-15T11:05:00Z"),
        warp: 350,
        hold: 14,
        eye: { lat: 27.9957, lon: 86.8288, h: 3 },
        look: { lat: 27.9881, lon: 86.925, h: 8000 },
        fov: 40,
        sunEl: 7.5,
      },
    ],
  },
  {
    n: 4,
    name: "the analemma over Monument Valley",
    settings: { earthClouds: 0, aurora: 0 },
    stack: "analemma",
    shots: [
      {
        label: "the Mittens each morning at 15:30 UTC for a year, the Sun's trail over them",
        at: ms(`2026-06-21T${process.env.SKY_ANALEMMA_UTC ?? "15:30"}:00Z`),
        warp: 1,
        hold: 17,
        eye: { lat: 36.9822, lon: -110.1128, h: 3 },
        heading: 100,
        pitch: 22,
        fov: 60,
      },
    ],
  },
  {
    n: 5,
    name: "the circumpolar star trails over the Matterhorn",
    settings: { earthClouds: 0, aurora: 0 },
    stack: "trails",
    shots: [
      {
        label: "the Matterhorn from Lago Blu in the Moon's light, the sky turning about the pole (×900)",
        at: ms("2026-12-16T19:30:00Z"),
        warp: 900,
        hold: 16,
        eye: { lat: 45.9469, lon: 7.6253, h: 2 },
        // (turned towards the peak, the near rock on the left out: sky-t11)
        heading: 26,
        pitch: 23,
        fov: 64,
        // (the Moon's light on the landscape: at +1 EV the foreground black, at +3 the snow as by day, sky-t9–t11 — `SKY_TRAILS_EV`)
        ev: Number(process.env.SKY_TRAILS_EV ?? 2),
        moonUp: true,
      },
    ],
  },
];
/** the film's length the shots are scaled to [s] (else their own sum) */
const TOTAL = SCENES.reduce((a, s) => a + s.shots.reduce((b, sh) => b + sh.hold, 0), 0);
const SECONDS = Number(process.env.PROMO_S ?? TOTAL);
const K = SECONDS / TOTAL;

describe.skipIf(!E2E)("the sky's remarkable shots over remarkable places", () => {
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
    `~${SECONDS} s: the eclipse at Kirkjufell, the auroras over the Lofoten and from space, Everest's sunset, the analemma, the star trails over the Matterhorn`,
    async () => {
      const scenes = SCENES.filter((s) => !ONLY.length || ONLY.includes(s.n));
      await app.scenario(`Vidéo promo · PV5 · le ciel remarquable sur des paysages remarquables, ~${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["sans appareil", ...scenes.map((s) => `${s.n} · ${s.name}`), "le film encodé"]);

      await app.step("sans appareil");
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: false, ship: false, detailReach: "veryFar", sound: true }); __bh.renderer.debugSkipShip = true;
        __bh.freeze(true); __bh.refresh(); return 1; })()`,
      );
      await app.settled(90_000);
      await app.stepDone("la caméra seule");

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const starts: { shot: string; sun: number; game: number; moon: number; want?: number; moonDown?: boolean; moonUp?: boolean }[] = [];
      /** the Sun's height at a place [°] as the game has it (its subsolar point at the view's time) */
      const sunEl = (lat: number, lon: number) =>
        app.js<number>(`(() => { const [sl, so] = __bh.sys.subsolar("earth").map((d) => d * Math.PI / 180), la = ${lat * rad}, lo = ${lon * rad};
          return Math.asin(Math.sin(la) * Math.sin(sl) + Math.cos(la) * Math.cos(sl) * Math.cos(lo - so)) * 180 / Math.PI; })()`);
      const say = async (t: number, sh: Scene["shots"][number]) => {
        if (Math.abs(t - Math.round(t)) > 1e-6) return;
        const [date, el] = [await app.js<string>(`__bh.game.date()`), await sunEl(sh.eye.lat, sh.eye.lon)];
        console.log(`  t ${t} s · ${date} UTC · the Sun ${el.toFixed(1)}°`);
      };
      /** the game's clock at `at` — the calendar's « now » too —, the hidden craft put back in a low orbit over the place (the scene's
       *  date moved the Earth: the craft left where it was, the near scene with it, promo-earth's lesson) */
      const clock = (at: number, lat: number, lon: number) =>
        app.js(
          `(() => { __bh.setDate(${at}); __bh.game.setDate(${JSON.stringify(new Date(at).toISOString())}); __bh.game.orbitOver("earth", ${lat}, ${lon}, { altKm: 400, inc: 51.6 });
          __bh.game.warp(1); __bh.freeze(true); __bh.refresh(); return 1; })()`,
        );
      /** the eye over the sea [m]: the ground under it and round it (±60 m) read once the place's tiles came in, the geoid taken off */
      const eyeMsl = async (sh: Scene["shots"][number]) =>
        app.js<number>(`(() => { const la = ${sh.eye.lat}, lo = ${sh.eye.lon}; let g = -1e9;
          for (const [a, b] of [[0, 0], [5e-4, 0], [-5e-4, 0], [0, 7e-4], [0, -7e-4]]) g = Math.max(g, __bh.relief("earth", la + a, lo + b));
          return g - __bh.sys.geoid(la, lo) + ${sh.eye.h}; })()`);
      /** the stack's canvas as the page has it (sky-t2/t3: the trails filmed nowhere — what covers it, whether it is drawn) */
      const stackSeen = async (when: string) =>
        console.log(
          `  stack ${when}: ${JSON.stringify(
            await app.js(`(() => { const e = document.getElementById("film-stack"), cs = e && getComputedStyle(e), r = e?.getBoundingClientRect();
            const v = document.getElementById("view").getBoundingClientRect(), x = r ? r.left + r.width / 2 : innerWidth / 2, y = r ? r.top + r.height / 2 : innerHeight / 2;
            const top = document.elementFromPoint(x, y);
            let lit = -1; if (e) { const d = e.getContext("2d").getImageData(0, 0, e.width, e.height).data; lit = 0; for (let i = 0; i < d.length; i += 4) lit += d[i] > 200 ? 1 : 0; }
            return { exists: !!e, vis: cs?.visibility, disp: cs?.display, z: cs?.zIndex, size: e ? [e.width, e.height] : null,
              rect: r ? [r.left, r.top, r.width, r.height].map(Math.round) : null, view: [v.left, v.top, v.width, v.height].map(Math.round),
              top: top ? top.tagName + "#" + top.id + "." + top.className : null, body: document.body.className, lit }; })()`),
          )}`,
        );
      const keysOf = (sh: Scene["shots"][number], h: number): PathKey[] => {
        const k = { look: sh.look, heading: sh.heading, pitch: sh.pitch, fov: sh.fov };
        const e = sh.end ?? {};
        return [
          { u: 0, at: { ...sh.eye, h }, ...k },
          {
            u: 1,
            at: { ...sh.eye, ...sh.to, h: e.h !== undefined ? h - sh.eye.h + e.h : h },
            look: sh.look,
            heading: e.heading ?? sh.heading,
            pitch: e.pitch ?? sh.pitch,
            fov: e.fov ?? sh.fov,
          },
        ];
      };
      const place = async (sh: Scene["shots"][number], hold: number) => {
        await clock(sh.at, sh.eye.lat, sh.eye.lon);
        // (the eye first put high over the place, its tiles waited for, then lowered on the ground read)
        await D.play({ kind: "path", label: `${sh.label} (the place loading)`, hold: 1, keys: keysOf(sh, 4000) });
        await app.settled(90_000);
        const h = await eyeMsl(sh);
        await D.play({ kind: "path", label: sh.label, hold, keys: keysOf(sh, h), ease: !!sh.end });
        await app.settled(60_000);
        // (frames drawn unfilmed over the place as it stands, the clock held: its refinements in — Everest's first frames came out
        // smooth blobs, its data « complete » for the director all the same, sky-t7 —, the meter come to it)
        const c0 = await app.js<number>(`__bh.film.converge(36)`);
        for (let w = Date.now(); Date.now() - w < 30_000 && (await app.js<number>(`__bh.renderer.completedFrames`)) < c0 + 36; )
          await Bun.sleep(50);
        await D.exposed();
        const sun = sky("sun", sh.eye.lat, sh.eye.lon, sh.at);
        const moon = sky("moon", sh.eye.lat, sh.eye.lon, sh.at);
        const game = await sunEl(sh.eye.lat, sh.eye.lon);
        starts.push({ shot: sh.label, sun: sun.alt, game, moon: moon.alt, want: sh.sunEl, moonDown: sh.moonDown, moonUp: sh.moonUp });
        console.log(
          `  ▶ ${sh.label} · ${new Date(sh.at).toISOString().slice(0, 19)}Z · eye ${h.toFixed(0)} m · the Sun ${sun.alt.toFixed(1)}° (game ${game.toFixed(1)}°) at ${sun.az.toFixed(1)}°, the Moon ${moon.alt.toFixed(1)}° · ×${sh.warp}`,
        );
      };
      // (each frame its own — a tripod's turning sky, a time-lapse: the temporal blend off, VIDEOS-PROMO §8.1)
      await app.js(`(() => { Object.assign(__bh.settings, { temporalBlend: 1, temporalReprojection: false }); return 1; })()`);

      for (const sc of scenes) {
        await app.step(`${sc.n} · ${sc.name}`);
        await app.js(`(() => { Object.assign(__bh.settings, ${JSON.stringify(sc.settings)}); __bh.refresh(); return 1; })()`);
        if (!sc.stack) {
          for (const sh of sc.shots) {
            const s = Math.round(sh.hold * K * D.fps) / D.fps;
            await app.js(`(() => { __bh.settings.exposure = ${sh.ev ?? 0}; return 1; })()`);
            await place(sh, s);
            await app.js(`(() => { __bh.game.warp(${sh.warp}); __bh.freeze(true); return 1; })()`);
            await D.roll(s, (t) => say(t, sh));
          }
          await app.js(`(() => { __bh.settings.exposure = 0; return 1; })()`);
          await app.stepDone(`${sc.shots.length} plan(s)`);
          continue;
        }
        const sh = sc.shots[0]!;
        const s = Math.round(sh.hold * K * D.fps) / D.fps;
        await app.js(`(() => { __bh.settings.exposure = ${sh.ev ?? 0}; return 1; })()`);
        await place(sh, s + 10);
        if (sc.stack === "analemma") {
          // (Sam, 5 Dec 2026: « fixer la vue sur Monument Valley, et faire du 24 images par seconde, pour voir une traînée de l'analemme
          // qui bouge et à chaque fois l'image réelle de Monument Valley, avec l'ombre qui change »: the same moment each day — one day a
          // frame, a year in 15 s —, each frame the valley's own image that morning, the Sun's disc of every day before laid over it.
          // The exposure fixed at the solstice's meter (the winter mornings darker, the Sun lower) — then the disc the one place that
          // saturates: only the pixels at 97 % of white or above stacked, `film.stack("over")`, one render a day)
          // (the meter brought to this morning first — read as it stood, it still held Everest's blue hour: 29.6 EV against 14.6, the
          // whole valley white, sky-t7)
          await D.exposed();
          const ev = await app.js<number>(`__bh.renderer.autoExposureEV`);
          const bias = Number(process.env.SKY_ANALEMMA_EV ?? 0);
          await app.js(
            `(() => { Object.assign(__bh.settings, { autoExposure: false, exposure: ${ev + bias} }); __bh.refresh(); return 1; })()`,
          );
          console.log(`  exposure fixed at ${(ev + bias).toFixed(2)} EV (the solstice morning's meter${bias ? `, ${bias} EV` : ""})`);
          await D.roll(0.5);
          await D.stack("reset");
          await D.stack("over");
          const step = Math.max(1, Math.ceil(365 / ((s - 2) * D.fps)));
          for (let d = 0; d <= 365; d += step) {
            const t = sh.at + d * 86_400_000;
            await clock(t, sh.eye.lat, sh.eye.lon);
            if (d % 30 < step) {
              const sun = sky("sun", sh.eye.lat, sh.eye.lon, t);
              console.log(
                `  ☀ day ${d}: ${new Date(t).toISOString().slice(0, 10)} · the Sun ${sun.alt.toFixed(1)}° at ${sun.az.toFixed(1)}°`,
              );
            }
            await D.roll(1 / D.fps);
            if (d === 10 * step) await stackSeen("after 10 days");
          }
          // (the year closed: the figure eight held over the solstice's valley again)
          await D.roll(1.5);
          await D.stack("off");
          await D.stack("reset");
          await app.js(`(() => { Object.assign(__bh.settings, { autoExposure: true, exposure: 0 }); __bh.refresh(); return 1; })()`);
        } else {
          // (the sky alone turning a second and a half, then every frame laid on the ones before: the trails growing)
          await app.js(`(() => { __bh.game.warp(${sh.warp}); __bh.freeze(true); return 1; })()`);
          await D.roll(1.5, (t) => say(t, sh));
          await D.stack("reset");
          await D.stack("on");
          await D.roll(0.5);
          await stackSeen("after 12 frames");
          await D.roll(s - 3.5, (t) => say(t, sh));
          // (the trails held, the sky stopped)
          await app.js(`(() => { __bh.game.warp(1); __bh.freeze(true); return 1; })()`);
          await D.roll(1.5);
          await D.stack("off");
          await D.stack("reset");
          await app.js(`(() => { __bh.settings.exposure = 0; return 1; })()`);
        }
        await app.stepDone(sc.stack === "analemma" ? "une année, un jour par image" : "le ciel empilé");
      }

      // (a frame of each part kept)
      const n = D.filmed;
      for (const f of [0.05, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.98]) {
        const k = Math.max(1, Math.min(n, Math.round(f * n)));
        writeFileSync(join(DIR, `frame-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      }

      await app.step("le film encodé");
      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      writeFileSync(join(DIR, "starts.json"), `${JSON.stringify(starts, null, 1)}\n`);
      for (const st of starts) {
        if (st.want !== undefined) expect(Math.abs(st.sun - st.want)).toBeLessThan(1.5);
        expect(Math.abs(st.game - st.sun)).toBeLessThan(1);
        if (st.moonDown) expect(st.moon).toBeLessThan(-5);
        if (st.moonUp) expect(st.moon).toBeGreaterThan(20);
      }
      expect(cuts.frames).toBe(n);
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts);
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images`);
    },
    LIMIT,
  );
});

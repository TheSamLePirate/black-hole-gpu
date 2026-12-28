import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { geodeticToCart } from "../../src/system/ellipsoid";
import { relief, SURF } from "../../src/terrain";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, lookFrom, type PathKey, pathAt } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// tool-media · « This is Edmunds » (Sam, 20 Dec 2026: « Sur le modèle de This is Earth details, fais une super vidéo sur la planète
// Edmund avec tous les détails, les biomes, les POI, les arbres, les oiseaux… AAA, fais-le sur ce Mac »). The documentary of the
// Gargantua system's desert world, from its globe to its details, on the free camera alone (`__bh.film.eye` about one of Gargantua's
// worlds — `game/place.ts theirEyePose` —, no craft flown), each shot a path whose keys are given as east, north offsets [m] from a
// place and heights over the local ground [m] — the ground read here from terrain.ts's relief, the flight's own (`groundR`) —:
//   I   the world — the globe from 24 000 km, the descent over the red continent;
//   II  the deserts — the Golden Erg's dunes, through a sandstone arch, Wolf Edmunds' lander, Brand's camp;
//   III life — the canyon oasis's K2 forest and lagoon, through its hero arch, the Sky-Mantas wheeling (jwst.wgsl glide, 20 Dec),
//       the Striders by the water, the turquoise coast;
//   IV  fire and ice — the obsidian caldera's steam, the alpine cordillera's snowfields, the south polar cap;
//   V   the endless dusk — the terminator's long shadows, a storm over the oasis, and away into the night above the dusk line.
// Edmunds is tidally locked to its K2 star (its sub-stellar point at 0°, 180° — the light of each place fixed): the hour is the place's,
// the weather moves (its clouds drift with the film's clock). Captions, transitions, « Do you KERR ? »: this-is-earth-montage.ts
// --film edmunds. PROMO_EDMUNDS=a,b… a selection (its own folder); PROMO_EDMUNDS_STILLS=1 three stills a shot (u 0, ½, 1), no film —
// to compose (~15 s a shot).
// The documentary (21 Dec 2026, Sam: « de l'orbite aux biomes, les différentes météo, golden hour, midi… AAA »): 32 shots in eight
// chapters, `FILM` below — the world; noon under K2; life; the deserts; fire and ice; the sky changes; the golden hour; the endless
// dusk and the night —, montage --film edmunds-doc (docs/VIDEOS-PROMO.md: its two parts, this Mac and kerr-mini).
// Duration (the 17 shots of 20 Dec): ~1 h 20 at 1080p24 HDR10 on the M1 Max (2 500 frames, ~1.5 s each — not measured before the first final).
// Duration: ~40 min (median of 10 runs that passed, Oct.–Dec. 2026).

const MR = 6371e3;
const D2R = Math.PI / 180;
/** the ground's height over Edmunds' sphere [m] at a place (terrain.ts relief at the flight's footprint: `groundR`'s) */
const ground = (lat: number, lon: number) =>
  relief(
    SURF.rock,
    [Math.cos(lat * D2R) * Math.cos(lon * D2R), Math.cos(lat * D2R) * Math.sin(lon * D2R), Math.sin(lat * D2R)],
    MR,
    0.05,
    0,
  );

/** a key: the eye `east`, `north` of the shot's place [m], `agl` over the ground there; the look at `lookE`, `lookN`, `lookAgl` over its
 *  ground; the field [°]. `abs`: heights over the sphere, not the ground (the globe, the descent) */
type Key = [east: number, north: number, agl: number, lookE: number, lookN: number, lookAgl: number, fov: number];
interface Shot {
  name: string;
  lat: number;
  lon: number;
  keys: Key[];
  /** heights over the sphere [m] rather than the ground's */
  abs?: boolean;
  /** its weather (`__bh.game.set("weather", …)`), "fair" unless said; `wx`: custom dials from → to over the shot */
  weather?: string;
  wx?: [Record<string, number>, Record<string, number>];
  /** its share of the film (1: 6 s) */
  w?: number;
  /** the live frames' history off (a ground scrolling fast under a low eye — VIDEOS-PROMO §8.1) */
  fast?: boolean;
  /** the least clearance over the ground along the path [m] (trees, arches: higher) */
  clear?: number;
}
const SHOTS: Shot[] = [
  // I — the world
  {
    name: "monde",
    lat: 0,
    lon: 0,
    abs: true,
    w: 1.4,
    keys: [
      [0, 0, 2.4e7, 0, 0, 0, 34],
      [0, 0, 1.3e7, 0, 0, 0, 44],
    ],
  },
  {
    name: "descente",
    lat: 0,
    lon: 0,
    abs: true,
    w: 1.2,
    keys: [
      [0, 0, 1.2e6, 0, 0, 0, 50],
      [0, 0, 2e5, 0, 0, 0, 52],
      [0, 0, 2.5e4, 0, 0, 200, 55],
    ],
  },
  // II — the deserts: the Golden Erg's first arch (edmunds-props.ts's world-locked grid: 63 m span, 42 m high, yaw 81.4°, through it
  // 261.4°; the second, 67 m, 563 m on along that line) — the dunes looking at it from the south, then the way through it. (Its place
  // the grid's since 20 Dec 2026: before, the grid slid with the camera's latitude — the film's arch was not its stills')
  {
    name: "erg",
    lat: -17.994522,
    lon: 125.997364,
    fast: true,
    clear: 3,
    keys: [
      [250, -300, 4, 0, 0, 18, 40],
      [60, -300, 6, 0, 0, 18, 40],
    ],
  },
  {
    name: "arche",
    lat: -17.994522,
    lon: 125.997364,
    fast: true,
    clear: 8,
    keys: [
      [140, 6, 15, -260, -55, 14, 58],
      [0, -15, 15, -400, -76, 14, 60],
      [-160, -39, 17, -560, -100, 15, 60],
    ],
  },
  // Wolf Edmunds' lander, cairn, beacon (edmunds-props.ts addWolfCrashSite), circled from the Sun's side
  {
    name: "wolf",
    lat: -4.117,
    lon: 123.092,
    clear: 4,
    keys: [
      [22.5, -39, 9, 0, 0, 2, 50],
      [42.3, -15.4, 11, 0, 0, 2, 50],
      [42.3, 15.4, 13, 0, 0, 2, 50],
      [22.5, 39, 15, 0, 0, 2, 50],
    ],
  },
  // Brand's camp (camp.ts) on its 380 m terrace: a crane rising from behind its pad
  {
    name: "camp",
    lat: -4,
    lon: 123,
    clear: 3,
    keys: [
      [-95, -95, 5, 0, 0, 6, 52],
      [-75, -80, 22, 5, 5, 4, 52],
      [-55, -62, 48, 15, 15, 0, 52],
    ],
  },
  // III — life: the canyon oasis (POI −54°, 174°), its lagoon to the west
  {
    name: "oasis",
    lat: -54,
    lon: 174,
    clear: 30,
    keys: [
      [350, -60, 45, -300, 0, 40, 55],
      [150, 0, 70, -700, 60, 0, 55],
      [-20, 40, 110, -900, 80, -20, 55],
    ],
  },
  // its hero arch (84 m span, 46 m high, yaw −0.62: through it heading 324.5°, towards the lagoon), flown over above the canopy
  {
    name: "arche-oasis",
    lat: -54,
    lon: 174,
    clear: 40,
    keys: [
      [-104, -5, 55, -220, 158, 30, 58],
      [-200, 130, 75, -280, 240, 20, 58],
      [-307, 280, 80, -510, 565, 0, 58],
    ],
  },
  // the hero flock of Sky-Mantas (POI + (−140, +120), wheeling over a base 22 m over the POI's ground): from the east, over the
  // canopy, the lagoon behind them, K2 to the side (to the north)
  {
    name: "mantas",
    lat: -54,
    lon: 174,
    clear: 45,
    keys: [
      [40, 150, 80, -140, 120, 88, 40],
      [30, 90, 85, -140, 120, 88, 40],
    ],
  },
  // the hero herd of Striders (POI + (−96, +58)) in their clearing, the eye low, south of them
  {
    name: "striders",
    lat: -54,
    lon: 174,
    clear: 2,
    keys: [
      [-96, 38, 4.4, -96, 70, 2.5, 40],
      [-91, 41, 4.8, -97, 70, 2.5, 38],
    ],
  },
  // the turquoise coast (POI 0°, 195.7023°): in from the sea to the beach, its station and its sea-mantas
  {
    name: "cote",
    lat: 0,
    lon: 195.7023,
    fast: true,
    clear: 4,
    keys: [
      [400, 150, 12, 0, -20, 10, 50],
      [250, 80, 18, -40, -30, 8, 50],
    ],
  },
  // IV — fire and ice: the obsidian caldera's pools and steam (POI −34°, 216°), backlit
  {
    name: "caldera",
    lat: -34,
    lon: 216,
    clear: 25,
    keys: [
      [150, -20, 45, 25, 55, 15, 52],
      [95, -80, 45, 25, 55, 15, 52],
      [25, -100, 45, 25, 55, 15, 52],
    ],
  },
  {
    name: "cordillere",
    lat: -66,
    lon: 160,
    clear: 150,
    keys: [
      [-3000, -2000, 600, 4000, 3000, 0, 55],
      [-1000, -800, 450, 6000, 4000, -200, 55],
    ],
  },
  // the south polar snowfields, K2 6° up behind the eye (to the north)
  {
    name: "pole",
    lat: -83.97,
    lon: 180,
    clear: 80,
    keys: [
      [0, 0, 470, 0, -6000, 0, 55],
      [0, -1500, 420, 0, -7500, 0, 55],
    ],
  },
  // V — the endless dusk: on the morning terminator (−43°, 104°: K2 10° up, to the east), over the basin's rim
  {
    name: "crepuscule",
    lat: -43,
    lon: 104,
    clear: 80,
    keys: [
      [-500, 1500, 250, 3500, 3500, 0, 55],
      [-300, 2300, 230, 3800, 4000, 0, 55],
    ],
  },
  // a storm over the canyon oasis (the preset: its deck, its rain), the lagoon to the west-south-west
  {
    name: "orage",
    lat: -54,
    lon: 174,
    clear: 30,
    weather: "storm",
    keys: [
      [261, 445, 45, -679, 103, 0, 60],
      [160, 420, 55, -780, 80, 0, 60],
    ],
  },
  // and away: from the terminator up into the night, the world's day side and its dusk line below
  { name: "fin", lat: 0, lon: 0, abs: true, w: 1.3, keys: [] },

  // ── the documentary's own shots (Sam, 21 Dec 2026: « de l'orbite aux biomes, les différentes météo, golden hour, midi ») — each
  // place found by the flora's own rules (edmunds-forest.ts placeEdmundsTrees, 3 300–8 600 trees of its biome within 720 m) and
  // put by K2's height there (asin(cos lat · cos(lon − 180°))): noon under K2, the oases' afternoon, the golden hour, the dusk line.
  // II — noon under K2: a palm headland 230 km from the sub-stellar point (K2 84° up), the sea to its west and south
  {
    name: "plage-midi",
    lat: -5.1,
    lon: 177.0,
    fast: true,
    clear: 5,
    keys: [
      [-520, -300, 9, 120, 160, 14, 50],
      [-300, -150, 12, 220, 260, 10, 50],
    ],
  },
  // the savanna of noon (K2 72° up): flat-topped acacias, Joshua and quiver trees on a plain at 115 m
  {
    name: "savane-midi",
    lat: -18.4,
    lon: 178.0,
    fast: true,
    clear: 4,
    keys: [
      [-260, -200, 7, 260, 180, 5, 45],
      [-40, -30, 9, 480, 340, 5, 45],
    ],
  },
  // III — the oases' afternoon (K2 36° up, to the north): the canyon gallery's ghost gums and cedars, down towards its water (SW)
  {
    name: "galerie",
    lat: -54,
    lon: 173,
    clear: 25,
    keys: [
      [320, 320, 45, -320, -420, 0, 55],
      [60, 40, 38, -520, -640, -30, 55],
    ],
  },
  // a murmuration (edmunds-forest.wgsl: 3 flocks of 300 starlings wheeling 12–34 m over the eye, within ~90 m): the eye low in the
  // striders' clearing, looking up over the canopy
  {
    name: "nuee",
    lat: -54,
    lon: 174,
    clear: 10,
    keys: [
      [-60, -10, 22, -20, 90, 60, 62],
      [-70, 10, 24, -10, 110, 62, 62],
    ],
  },
  // the alpine taiga 2 150 m up, south-west of the oasis (spruces, silver firs, polylepis), down its slope to the south, K2 behind
  {
    name: "taiga",
    lat: -57.2,
    lon: 171.6,
    clear: 25,
    keys: [
      [-200, 300, 40, 800, -1500, -120, 55],
      [0, 0, 35, 1000, -1800, -160, 55],
    ],
  },
  // VI — the sky changes: clouds over the taiga (their shadows on the forest), fog in the canyon gallery, rain over the noon savanna
  {
    name: "nuages",
    lat: -57.2,
    lon: 171.6,
    clear: 150,
    weather: "cloudy",
    keys: [
      [1500, -2500, 420, -2500, 2500, 0, 55],
      [900, -1500, 380, -3500, 3000, 0, 55],
    ],
  },
  {
    name: "brouillard",
    lat: -54,
    lon: 173,
    clear: 20,
    weather: "fog",
    keys: [
      [260, 260, 30, -320, -420, 0, 55],
      [80, 60, 26, -520, -640, -10, 55],
    ],
  },
  // (out of the film, 21 Dec 2026: under the "rain" preset no rain shows from the ground or from 250 m — only the deck — over the
  // noon savanna; kept to try again once Edmunds' rain is seen)
  {
    name: "pluie",
    lat: -18.4,
    lon: 178.0,
    clear: 20,
    weather: "rain",
    keys: [
      [-2000, -1500, 250, 3000, 2500, 0, 55],
      [-1500, -1100, 230, 3500, 2900, 0, 55],
    ],
  },
  // VII — the golden hour (K2 10–21° up): the savanna backlit (K2 to the ENE), the oasis forest and the alpine canyon to the west,
  // the gallery canyon at 10°, the palm coast over its sea
  {
    name: "savane-doree",
    lat: -50.4,
    lon: 110.4,
    fast: true,
    clear: 4,
    keys: [
      [-420, -220, 14, 700, 230, 9, 45],
      [-170, -110, 14, 950, 330, 9, 45],
    ],
  },
  {
    name: "oasis-doree",
    lat: -47,
    lon: 243.2,
    clear: 25,
    keys: [
      [600, -300, 50, -1200, 420, 0, 55],
      [260, -150, 44, -1500, 520, 0, 55],
    ],
  },
  {
    name: "taiga-doree",
    lat: 35.4,
    lon: 248.4,
    clear: 25,
    keys: [
      [500, -220, 45, -1500, 320, 0, 55],
      [200, -100, 38, -1800, 420, 0, 55],
    ],
  },
  {
    name: "canyon-dore",
    lat: -20.6,
    lon: 258.8,
    clear: 25,
    keys: [
      [420, 120, 35, -1500, 0, 10, 55],
      [120, 20, 32, -1800, 0, 10, 55],
    ],
  },
  {
    name: "cote-doree",
    lat: 14,
    lon: 248.4,
    clear: 12,
    keys: [
      [300, 160, 26, -1200, -300, 0, 50],
      [-80, 20, 30, -1500, -300, 0, 50],
    ],
  },
  // VIII — the endless dusk: the gallery canyon with K2 4° up (to the west), the mangroves with K2 6° up (to the east), and the night
  // side beyond the terminator (K2 4° under the horizon: its glow, the stars)
  {
    name: "canyon-crep",
    lat: -44.2,
    lon: 264,
    clear: 25,
    keys: [
      [320, 40, 40, -1500, 0, 0, 55],
      [40, 0, 40, -1800, 0, 0, 55],
    ],
  },
  {
    name: "cote-crep",
    lat: 14.6,
    lon: 96.4,
    fast: true,
    clear: 6,
    keys: [
      [-420, -100, 10, 1500, 100, 6, 45],
      [-120, 0, 12, 1800, 100, 6, 45],
    ],
  },
  {
    name: "nuit",
    lat: -30,
    lon: 85,
    clear: 30,
    w: 1.2,
    keys: [
      [-300, 0, 200, 2500, 0, 300, 60],
      [-100, 0, 200, 2500, 200, 450, 60],
    ],
  },
];
/** the film's order (its chapters: the montage's dips to black) — every shot of SHOTS in it */
const FILM: string[] = [
  // I the world
  "monde",
  "descente",
  // II noon under K2
  "plage-midi",
  "cote",
  "savane-midi",
  // III life
  "oasis",
  "arche-oasis",
  "nuee",
  "mantas",
  "striders",
  "galerie",
  "taiga",
  // IV the deserts
  "erg",
  "arche",
  "wolf",
  "camp",
  // V fire and ice
  "caldera",
  "cordillere",
  "pole",
  // VI the sky changes
  "nuages",
  "brouillard",
  "orage",
  // VII the golden hour
  "savane-doree",
  "oasis-doree",
  "taiga-doree",
  "canyon-dore",
  "cote-doree",
  // VIII the endless dusk, the night
  "crepuscule",
  "canyon-crep",
  "cote-crep",
  "nuit",
  "fin",
];
// (the globe, the descent, the way out: absolute keys — the globe looked at from 24 000 then 13 000 km, its day side; the descent from
// 1 200 km over the red continent down to 25 km over the erg; the way out from the terminator's basin up to 6 000 km)
const ABS: Record<string, PathKey[]> = {
  monde: [
    { u: 0, at: { lat: -28, lon: 112, h: 2.4e7 }, look: { lat: -8, lon: 140, h: -MR + 1 }, fov: 34 },
    { u: 1, at: { lat: -18, lon: 128, h: 1.3e7 }, look: { lat: -10, lon: 140, h: -MR + 1 }, fov: 44 },
  ],
  descente: [
    // (down onto the palm headland of noon, under K2: 21 Dec 2026 — before, onto the erg)
    { u: 0, at: { lat: 2, lon: 184, h: 1.2e6 }, look: { lat: -4, lon: 178.2, h: 0 }, fov: 50 },
    { u: 0.55, at: { lat: -2, lon: 180, h: 2e5 }, look: { lat: -4.8, lon: 177.4, h: 0 }, fov: 52 },
    { u: 1, at: { lat: -4.6, lon: 177.6, h: 2.5e4 }, look: { lat: -5.1, lon: 177.0, h: 100 }, fov: 55 },
  ],
  fin: [
    { u: 0, at: { lat: -42.98, lon: 103.996, h: 1500 }, look: { lat: -42.5, lon: 105, h: 0 }, fov: 55 },
    { u: 0.5, at: { lat: -44, lon: 102.5, h: 6e4 }, look: { lat: -40, lon: 108, h: 0 }, fov: 52 },
    { u: 1, at: { lat: -48, lon: 96, h: 6e6 }, look: { lat: -36, lon: 112, h: 0 }, fov: 50 },
  ],
};

const at = (s: Shot, e: number, n: number) => ({ lat: s.lat + n / 111194.9, lon: s.lon + e / (111194.9 * Math.cos(s.lat * D2R)) });
/** a shot's keys on the Director's terms: places, heights over the sphere, its pace even (the keys' `u` by the distance flown) */
function keysOf(s: Shot): PathKey[] {
  if (ABS[s.name]) return ABS[s.name]!;
  const pts = s.keys.map((k) => {
    const a = at(s, k[0], k[1]);
    const l = at(s, k[3], k[4]);
    return { a, l, k };
  });
  const d = pts.map((p, i) => (i ? Math.hypot(p.k[0] - pts[i - 1]!.k[0], p.k[1] - pts[i - 1]!.k[1], p.k[2] - pts[i - 1]!.k[2]) : 0));
  const total = d.reduce((x, y) => x + y, 0) || 1;
  let acc = 0;
  return pts.map((p, i) => {
    acc += d[i]!;
    return {
      u: i === pts.length - 1 ? 1 : acc / total,
      at: { ...p.a, h: Math.max(0, ground(p.a.lat, p.a.lon)) + p.k[2] },
      look: { ...p.l, h: Math.max(0, ground(p.l.lat, p.l.lon)) + p.k[5] },
      fov: p.k[6],
    };
  });
}
/** the least clearance over the ground along a path [m] and where (u) */
function clearance(keys: PathKey[]) {
  let low = { h: Number.POSITIVE_INFINITY, u: 0 };
  for (let i = 0; i <= 200; i++) {
    const p = pathAt(keys, i / 200).at;
    const c = p.h - Math.max(0, ground(p.lat, p.lon));
    if (c < low.h) low = { h: c, u: i / 200 };
  }
  return low;
}

const names = process.env.PROMO_EDMUNDS?.split(",") ?? FILM;
const PARTS = names.map((n) => {
  const s = SHOTS.find((s) => s.name === n);
  if (!s) throw Error(`no shot « ${n} »: ${SHOTS.map((s) => s.name).join(", ")}`);
  return s;
});
const STILLS = process.env.PROMO_EDMUNDS_STILLS === "1";
const SHOT_S = 6;
const WEIGHTS = PARTS.map((p) => p.w ?? 1);
const TOTAL_W = WEIGHTS.reduce((a, b) => a + b, 0);
const SECONDS = Number(process.env.PROMO_S ?? TOTAL_W * SHOT_S);
const R = promoRender();
if (R.fps === "game") throw Error("This is Edmunds requires a fixed frame rate.");
const DIR = promoDir(`edmunds${process.env.PROMO_EDMUNDS ? `-${names.join("-")}` : ""}${STILLS ? "-stills" : ""}`);
mkdirSync(DIR, { recursive: true });

describe.skipIf(!E2E)("This is Edmunds · free camera", () => {
  let app: App;
  beforeAll(async () => {
    // (a scene without the craft: the Ranger of « the plains » burnt through in the air the camera was put in — its veil over the view)
    app = await App.boot({ width: R.width, height: R.height, hash: `scene=${encodeURIComponent("Edmunds: Brand's camp")}` });
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** frames drawn until Edmunds' layers are built and every kernel compiled, five in a row (film frames not taken: `take: false`) */
  const settle = async (name: string, fps: number, film: boolean) => {
    let stable = 0;
    const start = Date.now();
    for (let j = 0; stable < 5; j++) {
      if (Date.now() - start > 180_000) throw Error(`« ${name} »: the scene still incomplete after 180 s`);
      if (film) {
        const { before } = await app.js<{ before: number }>(`__bh.film.frame({ take: false, dt: 1 / ${fps} })`);
        await app.waitFor(`__bh.renderer.completedFrames > ${before}`, 30_000);
      } else await app.js(`(async () => { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); return 1; })()`);
      const st = await app.js<{ ok: boolean }>(
        `(() => { const r = __bh.renderer;
          const busy = { camp: !!r.camp?.preparing, clouds: !!r.edmundsClouds?.preparing, forest: !!r.edmundsForest?.preparing, props: !!r.edmundsProps?.preparing };
          const ok = !Object.values(busy).some(Boolean) && r.kernelsSettled && !r.compilesPending && !(r.compilingNow?.length);
          return { ok, busy, compiles: r.compilesPending, props: r.edmundsProps?.stats, trees: r.edmundsForest?.stats?.trees ?? 0, clouds: r.edmundsClouds?.stats?.draws ?? 0 }; })()`,
      );
      if (j % 30 === 0) console.log(`  scene « ${name} »`, JSON.stringify(st));
      stable = st.ok ? stable + 1 : 0;
    }
  };
  const weather = (s: Shot, u: number) => {
    if (!s.wx) return app.js(`(() => { __bh.game.set("weather", ${JSON.stringify(s.weather ?? "fair")}); return true; })()`);
    const e = u * u * (3 - 2 * u);
    const d: Record<string, number> = {};
    for (const k of Object.keys(s.wx[0])) d[k] = s.wx[0][k]! + ((s.wx[1][k] ?? s.wx[0][k]!) - s.wx[0][k]!) * e;
    return app.js(
      `(() => { __bh.game.set("weather", "custom"); const d = ${JSON.stringify(d)}; for (const k in d) __bh.game.set(k, d[k]); return true; })()`,
    );
  };

  test(
    STILLS ? `This is Edmunds · stills of ${PARTS.length} shots` : `${SECONDS} s of This is Edmunds`,
    async () => {
      await app.scenario(
        `Vidéo promo · This is Edmunds, ${STILLS ? "images fixes" : `${SECONDS} s`} en ${promoLabel(R)} · ${names.join(", ")}`,
      );
      app.steps(["la caméra seule", STILLS ? "les images fixes" : "le film image par image", "le film encodé"]);

      await app.step("la caméra seule");
      await app.js(
        `(() => { Object.assign(__bh.settings, { ship: false, damage: false, crashSpeed: 1e9, traffic: false, volumetricClouds: true,
          cloudDetail: "ultra", motionBlur: 0, dof: false, dynamicResolution: false }); __bh.renderer.debugSkipShip = true; __bh.refresh(); return 1; })()`,
      );
      await app.settled(90_000);
      const fig = await app.js<{ a: number; f: number } | null>(`__bh.sys.figure("edmunds")`);
      expect(fig?.f).toBe(0);
      expect(Math.abs(fig!.a - MR)).toBeLessThan(1);
      // (the page's ground the one read here: the flight's relief, the same function)
      const g0 = await app.js<number>(`__bh.relief("edmunds", -54, 174)`);
      expect(Math.abs(g0 - ground(-54, 174))).toBeLessThan(1);
      await app.stepDone(`Edmunds, sa sphère de ${(fig!.a / 1e3).toFixed(1)} km, son relief lu`);

      const paths = PARTS.map((p) => {
        const keys = keysOf(p);
        const c = clearance(keys);
        console.log(`  ⛰ ${p.name}: the eye ${c.h.toFixed(1)} m over the ground at its lowest (u ${c.u.toFixed(2)})`);
        if (!STILLS && !p.abs) expect(c.h).toBeGreaterThan(p.clear ?? 3);
        return keys;
      });

      if (STILLS) {
        await app.step("les images fixes");
        await app.js(`(() => { document.body.classList.add("hide-ui"); return 1; })()`);
        for (const [i, p] of PARTS.entries()) {
          await weather(p, 0.5);
          for (const u of [0, 0.5, 1]) {
            const k = pathAt(paths[i]!, u);
            const eye = geodeticToCart(MR, 0, k.at.lat * D2R, k.at.lon * D2R, k.at.h) as [number, number, number];
            const tgt = geodeticToCart(MR, 0, k.look!.lat * D2R, k.look!.lon * D2R, k.look!.h) as [number, number, number];
            const l = lookFrom(eye, tgt, { a: MR, f: 0 });
            await app.js(`__bh.film.eye(${k.at.lat}, ${k.at.lon}, ${k.at.h}, ${l.heading}, ${l.pitch}, ${k.fov}, 0, "edmunds")`);
            await settle(p.name, 24, false);
            await app.shot(join(DIR, `${p.name}-${u}.png`));
          }
        }
        await app.stepDone(`${PARTS.length * 3} images`);
        return;
      }

      await app.step("le film image par image");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, audio: false, shutter: 0.4 });
      const sheet: { name: string; frames: number[] }[] = [];
      const lows: { name: string; agl: number }[] = [];
      let done = 0;
      for (const [i, p] of PARTS.entries()) {
        const cum = WEIGHTS.slice(0, i + 1).reduce((a, b) => a + b, 0);
        const s = Math.round((cum * SECONDS * D.fps) / TOTAL_W) / D.fps - done;
        const keys = paths[i]!;
        console.log(`  ▶ ${i + 1}/${PARTS.length} ${p.name} · ${s.toFixed(2)} s`);
        await weather(p, 0);
        // (low and fast over the ground: each frame its own, none blended — VIDEOS-PROMO §8.1)
        await app.js(
          p.fast
            ? `(() => { Object.assign(__bh.settings, { temporalBlend: 1, temporalReprojection: false }); return 1; })()`
            : `(() => { Object.assign(__bh.settings, { temporalBlend: 0.5, temporalReprojection: true }); return 1; })()`,
        );
        await D.play({ kind: "path", body: "edmunds", keys, ease: false, hold: s, label: p.name });
        await D.tick();
        await settle(p.name, D.fps, true);
        const t0 = done;
        const first = Math.round(done * D.fps) + 1;
        await D.roll(s, async (t) => {
          const u = Math.min(1, Math.max(0, (t - t0) / s));
          if (p.wx) await weather(p, u);
          if (Math.abs(t - Math.round(t)) > 1e-6) return;
          const k = pathAt(keys, u).at;
          const agl = k.h - Math.max(0, ground(k.lat, k.lon));
          lows.push({ name: p.name, agl });
          console.log(
            `  t ${t.toFixed(0)} s · ${p.name} +${(t - t0).toFixed(1)} s · ${k.lat.toFixed(4)}°, ${k.lon.toFixed(4)}° · ${agl.toFixed(0)} m over the ground`,
          );
        });
        done += s;
        const last = Math.round(done * D.fps);
        sheet.push({ name: p.name, frames: [first, Math.round((first + last) / 2), last] });
      }
      writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: sheet, fps: D.fps }, null, 1)}\n`);
      for (const { name, frames } of sheet)
        for (const [j, f] of frames.entries())
          writeFileSync(join(DIR, `${name}-${j}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
      await app.stepDone(`${sheet.length} plans`);

      await app.step("le film encodé");
      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as {
        frames: number;
        render: { drift: unknown[] };
        dataWaits: { gaveUp: boolean }[];
      };
      const kernels = promoKernels(cuts as unknown as Parameters<typeof promoKernels>[0]);
      console.log(kernels.line);
      expect(cuts.frames).toBe(Math.round(SECONDS * D.fps));
      expect(cuts.render.drift).toEqual([]);
      expect(kernels.failed).toEqual([]);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images, ${cuts.dataWaits.filter((w) => w.gaveUp).length} données abandonnées`);
    },
    LIMIT,
  );
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// tool-media · « La Terre immense » (Sam, 20 Dec 2026: « plus immersif, plus beau, météo changeante et heure de la journée changeant
// pendant les plans […] La terre est énorme, faut qu'on le sente, et il faut qu'on sente les détails immergés dans cette immensité »).
// Each shot crosses scales — from kilometres up down to a detail, or from a detail up to the landscape — while its day runs (the warp)
// and its weather turns (the custom weather's dials eased from `wx[0]` to `wx[1]` over the shot). The free camera alone, no craft.
// PROMO_IMMENSE selects shots (comma-separated, in order); PROMO_S the selection's length (6 s a shot by default). The warp is given for a
// 6 s shot and scaled to the shot's real length, so a short rehearsal (PROMO_S small) samples the same light and weather as the final.
// Duration: ~8 min (median of 5 runs that passed, Oct.–Dec. 2026).
const LIMIT = promoTimeout(10_800_000);
const SHOT_S = 6;

/** [east, north, height, look height, field, look east, look north] — metres from the shot's origin; heights over the sea, or over the
 *  ground for a `terrain` shot (its relief read once loaded, the origin's under keys farther than 600 m). */
type Key = [east: number, north: number, h: number, aim: number, fov: number, dx?: number, dy?: number];
type Dials = Record<string, number>;
interface Spec {
  name: string;
  lat: number;
  lon: number;
  utc: string;
  /** game seconds per film second over a 6 s shot */
  warp: number;
  /** its length in shots (1: 6 s) — the opening and the finale longer */
  weight?: number;
  /** the map's clouds drawn far away (settings.earthClouds) */
  clouds: number;
  form: string;
  /** the custom weather at the shot's start and end */
  wx: [Dials, Dials];
  keys: Key[];
  terrain?: boolean;
  beacon?: boolean;
  model?: boolean;
}
const S = (s: Spec) => s;
/** An arc about a point (east, north [m] from the origin): `n` keys from angle a0 to a1 [° from east, counter-clockwise], the radius
 *  and the height eased between their ends, the look held on the point at `aim` — a travelling turning about its subject. */
function arc(
  cx: number,
  cy: number,
  r: [number, number],
  a: [number, number],
  h: [number, number],
  aim: number,
  fov: [number, number],
  n = 5,
): Key[] {
  return Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1);
    const rad = ((a[0] + (a[1] - a[0]) * u) * Math.PI) / 180;
    const rr = r[0] + (r[1] - r[0]) * u;
    return [cx + rr * Math.cos(rad), cy + rr * Math.sin(rad), h[0] + (h[1] - h[0]) * u, aim, fov[0] + (fov[1] - fov[0]) * u, cx, cy] as Key;
  });
}
const shots: Spec[] = [
  // Dawn over the Alps: from 14 km over the Genevois down to the Mont Blanc's ridges, the valley fog thinning as the sun climbs.
  S({
    name: "alpes",
    weight: 1.5,
    lat: 45.8326,
    lon: 6.8652,
    utc: "2026-07-10T03:48:00Z",
    warp: 260,
    clouds: 0.5,
    form: "stratocumulus",
    wx: [
      { wxFogTop: 1500, wxVisibility: 30000, wx1Base: 1300, wx1Depth: 500, wx1Cover: 70, wx2Cover: 0, wx3Base: 9000, wx3Cover: 35 },
      { wxFogTop: 1000, wxVisibility: 45000, wx1Base: 1300, wx1Depth: 400, wx1Cover: 45, wx2Cover: 0, wx3Base: 9000, wx3Cover: 25 },
    ],
    keys: [
      [-32000, 26000, 14000, 4300, 52, 0, 0],
      [-12000, 15000, 7500, 4400, 46, 0, 0],
      [-2500, 8500, 4900, 4600, 41, 0, 0],
      [1500, 8000, 4600, 4500, 40, -500, 0],
    ],
  }),
  // Fuji at sunrise: from 7 km over the sea of clouds to its crater, turning about the cone.
  S({
    name: "fuji",
    lat: 35.3606,
    lon: 138.7274,
    utc: "2026-11-07T21:05:00Z",
    warp: 240,
    clouds: 0.5,
    form: "stratocumulus",
    wx: [
      { wxFogTop: 0, wxVisibility: 40000, wx1Base: 1400, wx1Depth: 900, wx1Cover: 85, wx2Cover: 0, wx3Base: 9500, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 50000, wx1Base: 1400, wx1Depth: 800, wx1Cover: 70, wx2Cover: 0, wx3Base: 9500, wx3Cover: 25 },
    ],
    keys: [
      [-16000, 17000, 7200, 3500, 48, 0, 0],
      [-8000, 10000, 5600, 3500, 42, 0, 0],
      [-4200, 6200, 4700, 3400, 38, 0, 0],
      [-1200, 5600, 4300, 3300, 35, 0, 0],
      [1800, 5300, 4200, 3300, 36, 0, 0],
    ],
  }),
  // The Grand Canyon at sunset: along the South Rim, the far walls turning red, a storm far off over the North Rim.
  S({
    name: "canyon",
    lat: 36.1,
    lon: -112.11,
    utc: "2026-07-10T02:15:00Z",
    warp: 300,
    clouds: 0.35,
    form: "cumulonimbus",
    wx: [
      { wxFogTop: 0, wxVisibility: 60000, wx1Base: 3600, wx1Depth: 6500, wx1Cover: 22, wx2Cover: 0, wx3Base: 10000, wx3Cover: 25 },
      { wxFogTop: 0, wxVisibility: 60000, wx1Base: 3600, wx1Depth: 7500, wx1Cover: 32, wx2Cover: 0, wx3Base: 10000, wx3Cover: 30 },
    ],
    keys: [
      [-4200, -3600, 2500, 1700, 50, -1500, 2000],
      [-2200, -3300, 2350, 1500, 52, 0, 2500],
      [0, -3500, 2300, 1400, 54, 1500, 2500],
      [2200, -3700, 2400, 1500, 56, 4500, 1500],
    ],
  }),
  // Marseille in the morning mistral: in from the sea to the Old Port, then up the hill to Notre-Dame de la Garde.
  S({
    name: "marseille",
    lat: 43.28393,
    lon: 5.37112,
    utc: "2026-07-10T16:40:00Z",
    warp: 300,
    clouds: 0.3,
    form: "lenticular",
    wx: [
      { wxFogTop: 0, wxVisibility: 50000, wxSpeed: 14, wx1Base: 2500, wx1Depth: 500, wx1Cover: 20, wx2Cover: 0, wx3Cover: 25 },
      { wxFogTop: 0, wxVisibility: 60000, wxSpeed: 14, wx1Base: 2500, wx1Depth: 500, wx1Cover: 12, wx2Cover: 0, wx3Cover: 20 },
    ],
    keys: [
      [-2000, 1500, 110, 30, 46, 300, 1250],
      [-900, 1300, 120, 30, 46, 450, 1250],
      [-300, 800, 210, 150, 48, 0, 0],
      [-330, 260, 250, 190, 50, 0, 0],
      [-120, -260, 260, 190, 52, 0, 0],
    ],
  }),
  // Paris at sunrise: from 2 km over the islands down the Seine to the tower, the morning mist burning off.
  S({
    name: "seine",
    lat: 48.858256,
    lon: 2.2945,
    utc: "2026-09-10T05:22:00Z",
    warp: 300,
    clouds: 0.4,
    form: "cumulus",
    model: true,
    wx: [
      { wxFogTop: 140, wxVisibility: 3500, wx1Base: 2800, wx1Depth: 800, wx1Cover: 40, wx2Cover: 10, wx3Cover: 20 },
      { wxFogTop: 0, wxVisibility: 28000, wx1Base: 2800, wx1Depth: 800, wx1Cover: 25, wx2Cover: 5, wx3Cover: 20 },
    ],
    keys: [
      [5200, 900, 2300, 250, 44, 0, 0],
      [2600, 500, 900, 220, 42, 0, 0],
      [600, 300, 260, 200, 40, 0, 0],
      [-380, 320, 115, 190, 40, 10, 10],
    ],
  }),
  // Pont Alexandre III in the evening: along the Seine over the water, then up over its gilded figures to the Grand Palais.
  S({
    name: "alexandre",
    lat: 48.86385,
    lon: 2.31364,
    utc: "2026-09-10T16:05:00Z",
    warp: 240,
    clouds: 0.35,
    form: "cumulus",
    wx: [
      { wxFogTop: 0, wxVisibility: 25000, wx1Base: 1800, wx1Depth: 1200, wx1Cover: 30, wx2Cover: 10, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 1800, wx1Depth: 1000, wx1Cover: 20, wx2Cover: 5, wx3Cover: 30 },
    ],
    keys: [
      [-700, -40, 55, 40, 44, 0, 0],
      [-380, -20, 54, 40, 44, 0, 0],
      [-130, -10, 58, 42, 48, 0, 0],
      [-20, -110, 85, 45, 54, 0, 30],
      [110, -170, 120, 50, 56, 40, 250],
    ],
  }),
  // The lattice in the golden hour: up through the second floor, then out over the Champ-de-Mars as the sun sets.
  S({
    name: "acier",
    lat: 48.858256,
    lon: 2.2945,
    utc: "2026-09-10T17:22:00Z",
    warp: 330,
    clouds: 0.3,
    form: "cumulus",
    model: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 1800, wx1Depth: 900, wx1Cover: 28, wx2Cover: 8, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 35000, wx1Base: 1800, wx1Depth: 800, wx1Cover: 18, wx2Cover: 5, wx3Cover: 30 },
    ],
    keys: [
      [-138, -48, 107, 117, 43, 12, -27],
      [-100, -95, 150, 150, 44, 5, -11],
      [-50, -130, 205, 180, 46, -20, 10],
      [60, -330, 300, 170, 50, 0, 0],
    ],
  }),
  // Luxembourg's Pont Adolphe at dusk: turning about its twin arches over the Pétrusse.
  S({
    name: "adolphe",
    lat: 49.6097,
    lon: 6.1262,
    utc: "2026-10-10T15:15:00Z",
    warp: 240,
    clouds: 0.4,
    form: "stratocumulus",
    terrain: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 20000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 45, wx2Cover: 10, wx3Cover: 30 },
      { wxFogTop: 60, wxVisibility: 15000, wx1Base: 1500, wx1Depth: 700, wx1Cover: 35, wx2Cover: 10, wx3Cover: 30 },
    ],
    keys: arc(0, 0, [260, 180], [235, 330], [58, 46], 25, [48, 52]),
  }),
  // Manhattan from sunset into the night: an arc about the Empire State Building, the windows lighting up.
  S({
    name: "manhattan",
    lat: 40.7484,
    lon: -73.9857,
    utc: "2026-07-10T00:15:00Z",
    warp: 300,
    clouds: 0.35,
    form: "cumulus",
    wx: [
      { wxFogTop: 0, wxVisibility: 25000, wx1Base: 1800, wx1Depth: 1500, wx1Cover: 35, wx2Cover: 10, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 25000, wx1Base: 1800, wx1Depth: 1500, wx1Cover: 25, wx2Cover: 10, wx3Cover: 30 },
    ],
    keys: arc(0, 0, [1150, 820], [215, 290], [520, 450], 330, [46, 50]),
  }),
  // The Cévennes in the afternoon: from 2.4 km over the hills down to Pomier's housing, cumulus building, their shadows on the slopes.
  S({
    name: "cevennes",
    lat: 44.235397,
    lon: 4.133254,
    utc: "2026-07-10T13:40:00Z",
    warp: 300,
    clouds: 0.4,
    form: "cumulus",
    terrain: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 45000, wx1Base: 1900, wx1Depth: 1300, wx1Cover: 18, wx2Cover: 0, wx3Cover: 25 },
      { wxFogTop: 0, wxVisibility: 40000, wx1Base: 1900, wx1Depth: 2000, wx1Cover: 52, wx2Cover: 0, wx3Cover: 25 },
    ],
    keys: [
      [-3600, -5200, 2400, 0, 52, 0, 0],
      [-900, -1500, 650, 0, 50, 20, 20],
      [140, -150, 110, 5, 46, 15, 10],
      [20, -31, 19, 6, 46, 3, -4],
    ],
  }),
  // At walking height: the hedge, the fence, the passage under the housing, the light turning gold.
  S({
    name: "jardins",
    lat: 44.2354,
    lon: 4.13325,
    utc: "2026-07-10T16:20:00Z",
    warp: 150,
    clouds: 0.3,
    form: "cumulus",
    terrain: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 2000, wx1Depth: 1800, wx1Cover: 50, wx2Cover: 0, wx3Cover: 20 },
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 2000, wx1Depth: 1500, wx1Cover: 35, wx2Cover: 0, wx3Cover: 20 },
    ],
    keys: [
      [33, -27, 7, 2.3, 49, 23, -15],
      [17, -21, 3.8, 2.4, 50, 7, -12],
      [9, -12, 2.8, 3, 54, 2, 0],
      [5.3, -4.6, 2, 2.4, 58, -1, 0],
      [1.6, -1.45, 1.7, 1.9, 59, -3, 2],
    ],
  }),
  // From a pool up to the valley at sunset: the detail shrinks into the hills, the village lights come on.
  S({
    name: "envol",
    lat: 44.234796,
    lon: 4.13732,
    utc: "2026-07-10T18:50:00Z",
    warp: 420,
    clouds: 0.35,
    form: "cumulus",
    terrain: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 2100, wx1Depth: 1500, wx1Cover: 40, wx2Cover: 0, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 2100, wx1Depth: 1000, wx1Cover: 18, wx2Cover: 0, wx3Cover: 35 },
    ],
    keys: [
      [12, -16, 11, 1, 42, 3, 0],
      [-6, -30, 29, 2, 42, -3, 5],
      [-80, -120, 180, 10, 46, -10, 30],
      [-500, -900, 1300, 50, 54, 0, 100],
    ],
  }),
  // Étretat: the squall leaves the Channel, the cliffs and the arch come out of the rain.
  S({
    name: "etretat",
    lat: 49.7062,
    lon: 0.187,
    utc: "2026-07-10T17:20:00Z",
    warp: 300,
    clouds: 0.6,
    form: "cumulonimbus",
    wx: [
      { wxFogTop: 0, wxVisibility: 4000, wxRain: 55, wxSpeed: 15, wx1Base: 700, wx1Depth: 4500, wx1Cover: 88, wx2Cover: 30, wx3Cover: 40 },
      { wxFogTop: 0, wxVisibility: 30000, wxRain: 0, wxSpeed: 8, wx1Base: 900, wx1Depth: 3000, wx1Cover: 35, wx2Cover: 10, wx3Cover: 30 },
    ],
    keys: [
      [-900, -250, 30, 40, 40, 0, 0],
      [-650, -50, 60, 50, 42, 0, 0],
      [-450, 200, 120, 55, 46, 100, 0],
      [-350, 600, 240, 50, 52, 400, -150],
    ],
  }),
  // Mont-Saint-Michel at sunset: an arc about the abbey over the bay, the clouds breaking.
  S({
    name: "michel",
    lat: 48.63606,
    lon: -1.51146,
    utc: "2026-06-18T19:30:00Z",
    warp: 360,
    clouds: 0.45,
    form: "cumulus",
    wx: [
      { wxFogTop: 0, wxVisibility: 25000, wx1Base: 1200, wx1Depth: 2500, wx1Cover: 60, wx2Cover: 20, wx3Cover: 35 },
      { wxFogTop: 0, wxVisibility: 35000, wx1Base: 1200, wx1Depth: 2000, wx1Cover: 30, wx2Cover: 10, wx3Cover: 35 },
    ],
    keys: arc(0, 0, [620, 330], [200, 300], [170, 115], 80, [38, 42]),
  }),
  // Hirtshals: the storm comes in over the cranes, then the harbour and the sea from above.
  S({
    name: "hirtshals",
    lat: 57.7167204,
    lon: 10.5882089,
    utc: "2026-06-18T15:40:00Z",
    warp: 240,
    clouds: 0.6,
    form: "cumulonimbus",
    model: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 25000, wxRain: 0, wxSpeed: 8, wx1Base: 900, wx1Depth: 3500, wx1Cover: 35, wx2Cover: 20, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 7000, wxRain: 55, wxSpeed: 19, wx1Base: 700, wx1Depth: 6500, wx1Cover: 92, wx2Cover: 50, wx3Cover: 40 },
    ],
    keys: [
      [41, -38, 37, 34, 41, 9, 7],
      [15, -70, 44, 28, 40, -5, 6],
      [-25, -120, 70, 22, 40, -27, 1],
      [-140, -300, 170, 15, 46, -60, 40],
    ],
  }),
  // The Golden Gate at sunset: an arc about the south tower on its Pacific side, the sea fog rolling in under the deck, then Marin.
  S({
    name: "golden",
    lat: 37.81399,
    lon: -122.47794,
    utc: "2026-07-10T02:40:00Z",
    warp: 300,
    clouds: 0.35,
    form: "stratocumulus",
    wx: [
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 1500, wx1Depth: 600, wx1Cover: 20, wx2Cover: 0, wx3Cover: 30 },
      { wxFogTop: 120, wxVisibility: 9000, wx1Base: 1500, wx1Depth: 600, wx1Cover: 30, wx2Cover: 0, wx3Cover: 30 },
    ],
    keys: [
      [-102, -315, 95, 140, 46, 15, 145],
      [-260, -170, 140, 145, 47, 15, 145],
      [-330, 60, 200, 140, 48, 15, 145],
      [-300, 330, 300, 120, 50, 0, 600],
      [-420, 600, 420, 80, 52, -80, 2200],
    ],
  }),
  // Lofoten under the midnight sun: from Olstind's foot up and back until the fjords and the open sea fill the frame.
  S({
    name: "fjord",
    lat: 67.94,
    lon: 13.105,
    utc: "2026-07-10T21:20:00Z",
    warp: 200,
    clouds: 0.5,
    form: "stratocumulus",
    wx: [
      { wxFogTop: 0, wxVisibility: 30000, wx1Base: 1500, wx1Depth: 300, wx1Cover: 35, wx2Cover: 0, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 40000, wx1Base: 1500, wx1Depth: 300, wx1Cover: 28, wx2Cover: 0, wx3Cover: 30 },
    ],
    keys: [
      [0, 0, 150, 450, 48, -1179, 1826],
      [250, 200, 300, 450, 48, -1179, 1826],
      [900, -700, 1100, 380, 52, -1179, 1826],
      [2000, -2600, 2700, 300, 58, -1179, 1826],
    ],
  }),
  // Cordouan from day into dusk: an arc about the king of lighthouses, the sun setting, the lantern lighting.
  S({
    name: "cordouan",
    lat: 45.58632,
    lon: -1.173325,
    utc: "2026-06-18T20:02:00Z",
    warp: 420,
    clouds: 0.45,
    form: "cumulus",
    beacon: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 30000, wxSpeed: 6, wx1Base: 1400, wx1Depth: 1500, wx1Cover: 40, wx2Cover: 10, wx3Cover: 30 },
      { wxFogTop: 0, wxVisibility: 25000, wxSpeed: 6, wx1Base: 1400, wx1Depth: 1200, wx1Cover: 30, wx2Cover: 10, wx3Cover: 35 },
    ],
    keys: arc(0, 0, [190, 120], [190, 280], [10, 60], 32, [32, 38]),
  }),
  // La Jument in a night storm: rain and wind, the beam through it.
  S({
    name: "jument",
    lat: 48.422226,
    lon: -5.133903,
    utc: "2026-07-10T20:44:00Z",
    warp: 60,
    clouds: 0.7,
    form: "cumulonimbus",
    beacon: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 14000, wxRain: 20, wxSpeed: 18, wx1Base: 700, wx1Depth: 6000, wx1Cover: 85, wx2Cover: 40, wx3Cover: 40 },
      { wxFogTop: 0, wxVisibility: 11000, wxRain: 35, wxSpeed: 22, wx1Base: 600, wx1Depth: 7000, wx1Cover: 90, wx2Cover: 50, wx3Cover: 40 },
    ],
    keys: [
      [81, -48, 33, 24, 33, 5, 12],
      [66, -83, 24, 22, 32, 3, 5],
      [41, -118, 15, 19, 31, -13, -2],
      [2, -153, 9, 16, 30, -35, -8],
    ],
  }),
  // The last: Le Créac'h at night, then up to 9 km — the beam a spark, Brittany's lights along the coast to Brest.
  S({
    name: "creach",
    weight: 1.5,
    lat: 48.459198,
    lon: -5.129007,
    utc: "2026-12-19T17:10:00Z",
    warp: 60,
    clouds: 0.35,
    form: "sea",
    beacon: true,
    wx: [
      { wxFogTop: 0, wxVisibility: 30000, wxSpeed: 8, wx1Base: 900, wx1Depth: 700, wx1Cover: 25, wx2Cover: 0, wx3Cover: 20 },
      { wxFogTop: 0, wxVisibility: 50000, wxSpeed: 8, wx1Base: 900, wx1Depth: 700, wx1Cover: 15, wx2Cover: 0, wx3Cover: 15 },
    ],
    keys: [
      [-236, -158, 29, 54, 23, 9, -46],
      [-229, 4, 64, 48, 25, -1, 20],
      [-1200, 900, 900, 30, 34, 0, 0],
      [-2600, 2000, 2600, 0, 46, 0, 0],
    ],
  }),
];
const names = process.env.PROMO_IMMENSE?.split(",") ?? shots.map((p) => p.name);
const PARTS = names.map((n) => {
  const p = shots.find((p) => p.name === n);
  if (!p) throw Error(`unknown shot ${n}`);
  return p;
});
const WEIGHTS = PARTS.map((p) => p.weight ?? 1);
const TOTAL_W = WEIGHTS.reduce((a, b) => a + b, 0);
const SECONDS = Number(process.env.PROMO_S ?? TOTAL_W * SHOT_S);
const R = promoRender();
if (R.fps === "game") throw Error("La Terre immense requires a fixed frame rate.");
if (!Number.isFinite(SECONDS) || SECONDS < PARTS.length / R.fps) throw Error("At least one frame per shot required.");

function pathOf(p: Spec): PathKey[] {
  const at = (x: number, y: number, h: number) => ({
    lat: p.lat + y / 111132,
    lon: p.lon + x / (111320 * Math.cos((p.lat * Math.PI) / 180)),
    h,
  });
  // (keys spaced by the eye's travel — a dive slows as it nears its detail on its own: the log height does the rest)
  const d = p.keys.map((k, i) => (i ? Math.hypot(k[0] - p.keys[i - 1][0], k[1] - p.keys[i - 1][1], k[2] - p.keys[i - 1][2]) ** 0.35 : 0));
  const total = d.reduce((a, b) => a + b, 0);
  let acc = 0;
  return p.keys.map(([x, y, h, a, fov, dx = 0, dy = 0], i) => {
    acc += d[i];
    return { u: i === p.keys.length - 1 ? 1 : acc / total, at: at(x, y, h), look: at(dx, dy, a), fov };
  });
}
const SIZE = { width: R.width, height: R.height };
const DIR = promoDir(`earth-immense${process.env.PROMO_IMMENSE ? `-${names.join("-")}` : ""}`);
mkdirSync(DIR, { recursive: true });

describe.skipIf(!E2E)("La Terre immense · free camera", () => {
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
    `${SECONDS} s of La Terre immense`,
    async () => {
      await app.scenario(`Vidéo promo · La Terre immense, ${SECONDS} s en ${promoLabel(R)} · ${names.join(", ")}`);
      app.steps(["la caméra seule", "le film image par image", "le film encodé"]);

      await app.step("la caméra seule");
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: false, volumetricClouds: true, cloudDetail: 'ultra', motionBlur: 0, dof: false, earthPipeline: 'raster', wind: 1, ship: false, detailReach: "veryFar", earthScenery: "high", earthOrtho: true, earthOverture: true }); __bh.gis.flight(true); __bh.freeze(true); __bh.refresh(); return 1; })()`,
      );
      await app.settled(60_000);
      await app.stepDone("l'Artemis en orbite, caché");

      await app.step("le film image par image");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, audio: false, shutter: 0.4 });
      const checks: { t: number; canvas: number[]; pipeline: string; date: string; lost: string | null }[] = [];
      const sheet: { name: string; frames: number[] }[] = [];
      let done = 0;
      for (const [i, p] of PARTS.entries()) {
        const cum = WEIGHTS.slice(0, i + 1).reduce((a, b) => a + b, 0);
        const s = Math.round((cum * SECONDS * D.fps) / TOTAL_W) / D.fps - done;
        const warp = (p.warp * SHOT_S * WEIGHTS[i]) / s;
        const dials = (u: number) => {
          const e = u * u * (3 - 2 * u);
          const out: Dials = {};
          for (const k of Object.keys(p.wx[0])) out[k] = p.wx[0][k] + ((p.wx[1][k] ?? p.wx[0][k]) - p.wx[0][k]) * e;
          return JSON.stringify(out);
        };
        const setWx = (u: number) => app.js(`(()=>{const d=${dials(u)};for(const k in d)__bh.game.set(k,d[k]);return true})()`);
        await app.js(
          `(() => { __bh.game.warp(1); __bh.game.setDate(${JSON.stringify(p.utc)}); __bh.game.orbit("earth", { altKm: 400, inc: 51.6 }); __bh.settings.earthClouds = ${p.clouds};
          __bh.game.set("weather","custom"); __bh.game.set("cloudForm",${JSON.stringify(p.form)}); __bh.game.set("wxRain",0); __bh.game.set("wxLightning",0);
          __bh.game.set("wxSpeed",6); __bh.freeze(true); __bh.refresh(); return 1; })()`,
        );
        await setWx(0);
        console.log(`  ▶ part ${i + 1}: ${p.name} · ${s.toFixed(2)} s · ×${warp.toFixed(0)} from ${p.utc}`);
        // (at the pool an inferred boundary cuts the water: the mapped barriers alone there)
        await app.js(`(__bh.renderer.barriersPlausibleOn = ${p.name !== "envol"}, __bh.touch(), true)`);
        if (p.beacon) {
          expect(await app.js<boolean>("!!__bh.lighthouses")).toBe(true);
          await app.js(`(()=>{__bh.game.set("lighthouseBeams",true); return true})()`);
        }
        const keys = pathOf(p);
        if (p.terrain)
          for (const key of keys) {
            key.at.h += 230;
            key.look!.h += 230;
          }
        await D.play({ kind: "path", keys, ease: false, hold: s, label: p.name });
        await D.tick();
        const settleView = async () => {
          let stable = 0;
          const start = Date.now();
          for (let j = 0; stable < 5; j++) {
            if (Date.now() - start > 180000) throw Error(`La scène reste incomplète ${p.name}`);
            const { before } = await app.js<{ before: number }>(`__bh.film.frame({take:false,dt:1/${D.fps}})`);
            await app.waitFor(`__bh.renderer.completedFrames > ${before}`, 30000);
            const state = await app.js<{ ok: boolean }>(
              `(() => {
                const r = __bh.renderer, s = r.earthScenery.stats(), t = r.earthTiles;
                const m = __bh.gis.state().models?.placed ?? [];
                const near = m.some(o => Math.abs(o.lat - ${p.lat}) < 0.00015 && Math.abs(o.lon - ${p.lon}) < 0.00015);
                const light = __bh.lighthouses?.state();
                const visible = (!${!!p.beacon} || light?.heritage > 0) && (!${!!p.model} || near);
                const ok = visible && (s.status === "ready" || s.status === "altitude") && !s.pending && !t.pending && !t.orthoPending
                  && !r.nearMeshes?.stats()?.missing && !r.compilesPending;
                return { ok, near, count: m.length, sc: s.status, tiles: t.pending, ortho: t.orthoPending, heritage: light?.heritage };
              })()`,
            );
            if (j % 20 === 0) console.log("Décor", JSON.stringify(state));
            stable = state.ok ? stable + 1 : 0;
          }
        };
        await settleView();
        await app.js(`(() => { __bh.game.warp(1); __bh.freeze(true); return 1; })()`);
        if (p.terrain) {
          const origin = await app.js<number>(`__bh.relief("earth",${p.lat},${p.lon})-__bh.sys.geoid(${p.lat},${p.lon})`);
          if (!Number.isFinite(origin) || origin < 100) throw Error("Relief manquant à l'origine");
          for (const [ki, k] of keys.entries())
            for (const [pi, pt] of [k.at, k.look!].entries()) {
              const raw = p.keys[ki];
              const far = Math.hypot(pi ? (raw[5] ?? 0) : raw[0], pi ? (raw[6] ?? 0) : raw[1]) > 600;
              const ground = far
                ? origin
                : await app.js<number>(`__bh.relief("earth",${pt.lat},${pt.lon})-__bh.sys.geoid(${pt.lat},${pt.lon})`);
              pt.h += (Number.isFinite(ground) && ground > 100 ? ground : origin) - 230;
            }
          await D.tick();
          await settleView();
          console.log("Trajet", JSON.stringify(keys));
        }
        await app.js(`(() => { __bh.game.warp(${warp}); __bh.freeze(true); return 1; })()`);
        const t0 = done;
        const first = Math.round(done * D.fps) + 1;
        // The rotating optics follow Date.now(): the film page's clock stepped with the film during the exposure.
        if (p.beacon) await app.js("(()=>{window.immenseClock=Date.now;window.immenseBase=Date.now();return true})()");
        try {
          await D.roll(s, async (t) => {
            const u = Math.min(1, Math.max(0, (t - t0) / s));
            await setWx(u);
            if (p.beacon) await app.js(`(()=>{Date.now=()=>window.immenseBase+${Math.round((t - t0) * 1000)}; return true})()`);
            if (p.name === "hirtshals")
              await app.js(
                `(()=>{for(const m of __bh.gis.state().models.placed)__bh.gis.animate(m.id,{playing:false,t:${4 + t - t0}});return true})()`,
              );
            if (Math.abs(t - Math.round(t)) > 1e-6) return;
            checks.push(
              await app.js(`(() => { const c = document.querySelector("#view");
            return { t: ${t}, canvas: [c.width, c.height], pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)),
              date: __bh.game.date(), lost: document.querySelector(".craft-lost")?.textContent ?? null }; })()`),
            );
            const k = checks.at(-1)!;
            console.log(
              `  t ${t.toFixed(2)} s (${p.name}, +${(t - t0).toFixed(1)} s) · ${k.date} UTC · ${k.pipeline}${k.lost ? ` · LOST: ${k.lost}` : ""}`,
            );
          });
        } finally {
          if (p.beacon)
            await app.js("(()=>{Date.now=window.immenseClock;delete window.immenseClock;delete window.immenseBase;return true})()");
        }
        done += s;
        const last = Math.round(done * D.fps);
        sheet.push({ name: p.name, frames: [first, Math.round((first + last) / 2), last] });
      }
      await app.js(`(() => { __bh.game.warp(1); return 1; })()`);
      writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: sheet, fps: D.fps }, null, 1)}\n`);
      for (const { name, frames } of sheet)
        for (const [j, f] of frames.entries())
          writeFileSync(join(DIR, `${name}-${j}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));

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

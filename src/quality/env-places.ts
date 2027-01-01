// PLAN-REGLAGES-MACHINES §4 — the environments' reference places: where each environment is measured, one definition for every
// reader. The e2e's matrix, cost bench and floor bench (tests/e2e/lib/environments.ts builds its placements from these), the profiles'
// script (scripts/profiles.ts: the environment each view stands for) and the Kerr Bench in the player's browser (src/bench/) measure
// the same views: a value changed here changes them all — a new sheet, never compared with the old one as if it were the same.
//
// Also the precision knobs each environment's cost is measured on (D2's cost bench, the bench's complete run): precision only — Sam's
// D6, content never gives way by itself.
//
// Pure data: no DOM, no GPU.

import type { Text } from "../i18n";
import { aboardScene, type Settings } from "../settings";
import { M_SECONDS } from "../units";
import type { WeatherPreset } from "../weather";
import type { EnvId } from "./environment";

/** a flight over the Earth: the F-35 placed there, its autopilot holding height and heading, its autothrottle the speed */
export interface EnvFlight {
  /** UTC */
  date: string;
  weather: WeatherPreset;
  earthClouds: number;
  /** [° WGS84] */
  lat: number;
  lon: number;
  /** over the ground [m] (flyAt's) */
  aglM: number;
  /** [° true] */
  headingDeg: number;
  /** [m/s] */
  speed: number;
}

export interface EnvPlace {
  /** the matrix's id */
  id: string;
  /** the environment it stands for (its profile's key) */
  env: EnvId;
  /** what the plan calls it (§4) — J0 is both a coast and a town */
  code: string;
  label: Text;
  /** a scene of the game (settings.ts PRESETS) … */
  scene?: string;
  /** … or a flight */
  flight?: EnvFlight;
}

/**
 * J0's reference flight's start (docs/J0-CONTRAT.md §3; tests/e2e/lib/j0-scene.ts holds the same values — tests/env-places.test.ts
 * checks it): the F-35 500 m over the Rade d'Hyères, heading west at 140 m/s, 10 July 2026 15:30 UTC, scattered clouds.
 */
export const J0_START: EnvFlight = {
  date: "2026-07-10T15:30:00Z",
  weather: "fair",
  earthClouds: 0.5,
  lat: 43.06,
  lon: 6.32,
  aglM: 500,
  headingDeg: 270,
  speed: 140,
};
/** J0's flight as measured (the contract's): its turn TURN_AT_S after the start, to this heading; the measured flight [s] */
export const J0_FLIGHT = { turnAtS: 25, turnTo: 340, flightS: 70 };

export const ENV_PLACES: EnvPlace[] = [
  {
    id: "orbit",
    env: "E-ORB",
    code: "E-ORB",
    label: { fr: "Orbite basse, l'Himalaya", en: "Low orbit, the Himalaya" },
    // (the Sun 11° up, as measured since the bench's first day; the view's own is higher)
    scene: aboardScene("Earth: the Himalaya from orbit", { time: 109.6 - (0.1931 * 86400) / M_SECONDS }),
  },
  {
    id: "high",
    env: "E-HAUT",
    code: "E-HAUT",
    label: { fr: "Vol haut, 9 km sur les Alpes", en: "High flight, 9 km over the Alps" },
    flight: {
      date: "2026-07-10T11:00:00Z",
      weather: "fair",
      earthClouds: 0.2,
      lat: 45.85,
      lon: 6.75,
      aglM: 9000,
      headingDeg: 200,
      speed: 230,
    },
  },
  {
    id: "relief",
    env: "E-RELIEF",
    code: "E-RELIEF",
    label: { fr: "Vol bas sur les Alpes", en: "Low flight over the Alps" },
    flight: {
      date: "2026-07-10T11:00:00Z",
      weather: "fair",
      earthClouds: 0,
      lat: 45.85,
      lon: 6.75,
      aglM: 2500,
      headingDeg: 200,
      speed: 110,
    },
  },
  {
    id: "j0",
    env: "E-VILLE",
    code: "E-VILLE/E-MER",
    label: { fr: "J0 Toulon-Hyères, la côte", en: "J0 Toulon-Hyères, the coast" },
    flight: J0_START,
  },
  {
    id: "sea",
    env: "E-MER",
    code: "E-MER",
    label: { fr: "La mer à Tarifa", en: "The sea at Tarifa" },
    flight: {
      date: "2026-07-10T10:00:00Z",
      weather: "cloudy",
      earthClouds: 0.3,
      lat: 36.1,
      lon: -5.55,
      aglM: 900,
      headingDeg: 210,
      speed: 200,
    },
  },
  {
    id: "night",
    env: "E-NUIT",
    code: "E-NUIT",
    label: { fr: "Paris la nuit, 600 m", en: "Paris by night, 600 m" },
    flight: {
      date: "2026-12-10T21:00:00Z",
      weather: "fair",
      earthClouds: 0,
      lat: 48.8584,
      lon: 2.2945,
      aglM: 600,
      headingDeg: 90,
      speed: 120,
    },
  },
  {
    id: "storm",
    env: "E-METEO",
    code: "E-METEO",
    label: { fr: "Un orage sur Tarifa", en: "A storm over Tarifa" },
    flight: {
      date: "2026-07-10T15:00:00Z",
      weather: "storm",
      earthClouds: 0.9,
      lat: 36.1,
      lon: -5.55,
      aglM: 1500,
      headingDeg: 210,
      speed: 180,
    },
  },
  {
    id: "moon",
    env: "E-ASTRE",
    code: "E-ASTRE",
    label: { fr: "Les plaines de la Lune", en: "The Moon's plains" },
    scene: aboardScene("Moon: an afternoon on the plains", { exposure: 2.3 }),
  },
  {
    id: "jupiter",
    env: "E-ASTRE",
    code: "E-ASTRE",
    label: { fr: "Jupiter depuis l'orbite", en: "Jupiter from orbit" },
    scene: aboardScene("Jupiter: from orbit"),
  },
  {
    id: "gargantua",
    env: "E-ESP",
    code: "E-ESP",
    label: { fr: "Gargantua, le passage du film", en: "Gargantua, the disk's close pass" },
    scene: "Interstellar: along the disk (the film's close pass)",
  },
];

/** a place by its id (throws on an unknown one: a typo in a list of environments must not measure nothing silently) */
export function envPlace(id: string): EnvPlace {
  const p = ENV_PLACES.find((e) => e.id === id);
  if (!p) throw new Error(`no environment "${id}" — ${ENV_PLACES.map((e) => e.id).join(", ")}`);
  return p;
}

// ------------------------------------------------------------------------------------------------ the knobs probed

type Value = number | boolean | string;
/** a precision knob: its lighter value and the game's own (the heavier, its default) */
export type KnobProbe = [key: keyof Settings & string, light: Value, heavy: Value];

/** every environment's */
export const PROBES_ALL: KnobProbe[] = [
  ["pixelRatio", 0.75, 1],
  ["denoise", false, true],
  ["motionDetail", "off", "low"],
];
/** the traced views' (realtimeSubsampling's values: the pinned blocks and one step coarser — set when measured) */
export const PROBES_TRACED: KnobProbe[] = [
  ["realtimeSubsampling", 0, 0],
  ["realtimeEps", 0.2, 0.12],
  ["realtimeSteps", 200, 300],
];
/** the raster Earth's */
export const PROBES_RASTER: KnobProbe[] = [
  ["earthRasterShading", "quarter", "half"],
  ["earthRasterScale", 0.6, 0.75],
  // (the ratio's second step — D's big e2e, 15 Dec 2026: kerr-mini at Tarifa held its floor only at 0.6; the optimiser's ladder)
  ["pixelRatio", 0.6, 1],
];

/** the knobs an environment's cost is measured on */
export function probesOf(p: EnvPlace): KnobProbe[] {
  return [
    ...PROBES_ALL,
    ...(p.flight ? PROBES_RASTER : PROBES_TRACED),
    // ("performance": the lighter detail — "low", probed until 15 Dec 2026, is no value of CLOUD_DETAILS: its « −11.7 ms » measured a
    // value the game does not have)
    ...(p.id === "storm" ? ([["cloudDetail", "performance", "balanced"]] as KnobProbe[]) : []),
    ...(p.id === "gargantua" ? ([["farFieldLut", true, false]] as KnobProbe[]) : []),
  ];
}

/** the realtime blocks, in order (the subsampling knob's lighter value: one step coarser than the pinned one) */
export const BLOCKS = [1, 2, 3, 4, 6, 8];
export const coarserBlock = (b: number) => BLOCKS.find((x) => x > b) ?? 8;

// PLAN-REGLAGES-MACHINES D1 (= RM1) — the environments: classes of scenes whose costs look alike, the unit of a machine's profile
// (§4's list, 15 Dec 2026 — Q2: Sam to validate it). The game tells which one it is in from signals it already has: the body near,
// the height over its ground, the craft on foot, the rain, the Sun's height, the sea drawn, the buildings resident round the eye,
// the gear down low.
//
// Pure: `classifyEnv` reads one frame's signals; `EnvTracker` keeps the answer steady — the thresholds crossed back only past a band
// (hysteresis), and a new environment taken only once it has held for `ENV_DWELL_MS` (a profile changed at every frame where a
// threshold is crossed would compile and reload for nothing). main.ts hands it the signals each frame; `__bh.env()` reads it, and so
// does the diagnostic HUD. The machine's profile is looked up by it (D4, quality/machine.ts).

import { azAltAt } from "../eclipse/earth-moon";

/**
 * The Sun's height over a place [°], its latitude and longitude in DEGREES (camera.geoNow's) — the ephemeris takes radians. Until
 * 15 Dec 2026 main.ts handed it the degrees: the Sun was looked at from nowhere, and the sea at Tarifa at 10:00 UTC in July was read as
 * E-NUIT (D's big e2e on kerr-mini).
 */
export function sunDegAt(latDeg: number, lonDeg: number, ms: number): number {
  return azAltAt("sun", (latDeg * Math.PI) / 180, (lonDeg * Math.PI) / 180, 0, ms).alt;
}

export type EnvId =
  | "E-ESP"
  | "E-ORB"
  | "E-HAUT"
  | "E-RELIEF"
  | "E-VILLE"
  | "E-MER"
  | "E-PISTE"
  | "E-METEO"
  | "E-NUIT"
  | "E-SOL"
  | "E-ASTRE";

/** each environment's name (the plan's §4) */
export const ENVIRONMENTS: Record<EnvId, { fr: string; en: string }> = {
  "E-ESP": { fr: "espace profond, trou noir, trou de ver", en: "deep space, black hole, wormhole" },
  "E-ORB": { fr: "orbite basse de la Terre", en: "low Earth orbit" },
  "E-HAUT": { fr: "vol haut", en: "high flight" },
  "E-RELIEF": { fr: "vol bas sur relief et campagne", en: "low flight over relief and countryside" },
  "E-VILLE": { fr: "vol bas sur ville dense", en: "low flight over a dense city" },
  "E-MER": { fr: "mer et littoral", en: "sea and coast" },
  "E-PISTE": { fr: "approche, piste, aéroport", en: "approach, runway, airport" },
  "E-METEO": { fr: "orage, pluie, nuages traversés", en: "storm, rain, clouds crossed" },
  "E-NUIT": { fr: "nuit urbaine", en: "city at night" },
  "E-SOL": { fr: "à pied", en: "on foot" },
  "E-ASTRE": { fr: "Lune, Mars, Titan, Jupiter proche", en: "the Moon, Mars, Titan, Jupiter near" },
};

export interface EnvSignals {
  /** our universe — the solar system — (false: Gargantua's, the wormhole's other side) */
  ours: boolean;
  /** the body the view is near (the renderer's `near`: "earth", "moon", "mars"…), null: none */
  near: string | null;
  /** the eye's height over that body's ground [km] (the Earth: over the sea, camera.geoNow) */
  altKm: number;
  /** the player on foot (the walker, an EVA) */
  onFoot: boolean;
  /** the rain at the eye, 0–1 (renderer.rain — no dust) */
  rain: number;
  /** the Sun's height at the eye [°] (the Earth's; null elsewhere) */
  sunDeg: number | null;
  /** the sea drawn this frame */
  sea: boolean;
  /** the buildings resident round the eye (the far layer's records) */
  buildings: number;
  /** a craft's gear down (an aircraft on its approach, on a runway) */
  gearDown: boolean;
}

/** the thresholds, and their bands: entered past the first, left only past the second */
export const ENV_ORBIT_KM: [number, number] = [100, 90];
export const ENV_HIGH_KM: [number, number] = [5, 4.5];
/** an astre's neighbourhood: under this height over its ground [km] (the Moon's, Mars's…: their own ground fills the view) */
export const ENV_ASTRE_KM: [number, number] = [2000, 2200];
/** the runway's: the gear down under this height [km] */
export const ENV_RUNWAY_KM: [number, number] = [1.5, 1.8];
/** the storm's: rain over this share, under this height [km] */
export const ENV_RAIN: [number, number] = [0.15, 0.08];
export const ENV_WEATHER_KM = 12;
/** the night's: the Sun under this height [°] (civil twilight's end) — a city's night when buildings are round */
export const ENV_NIGHT_DEG: [number, number] = [-6, -4];
/** a dense city: so many buildings resident round the eye (the far layer's records — a wide area). Provisional, set on D's big e2e of
 *  15 Dec 2026 on the M1 Max: the Alps at 4 km 83 000, Tarifa's sea 60 000, Toulon at 500 m 170 000, Paris at 650 m 1.3 million — the
 *  20 000 it was took the Alps and the sea for cities */
export const ENV_CITY_BUILDINGS: [number, number] = [120_000, 100_000];
/** a new environment held this long before it is taken [ms] */
export const ENV_DWELL_MS = 1500;

/** past a threshold with its band: `on` the state before (entered past t[0], left past t[1]); `above`: the side that enters */
const past = (v: number, t: [number, number], on: boolean, above = true): boolean =>
  above ? v > (on ? t[1] : t[0]) : v < (on ? t[1] : t[0]);

/**
 * One frame's environment. `prev` the one held (its thresholds' bands: a height crossed back by a little keeps it). In order: away
 * from our worlds, an astre other than the Earth, on foot, the orbit, the storm, the night over a city, the runway, high flight, the
 * city, the sea, the relief.
 */
export function classifyEnv(s: EnvSignals, prev: EnvId | null = null): EnvId {
  if (!s.ours || !s.near) return "E-ESP";
  if (s.near !== "earth") return past(s.altKm, ENV_ASTRE_KM, prev === "E-ASTRE", false) ? "E-ASTRE" : "E-ESP";
  if (s.onFoot) return "E-SOL";
  if (past(s.altKm, ENV_ORBIT_KM, prev === "E-ORB")) return "E-ORB";
  if (s.altKm < ENV_WEATHER_KM && past(s.rain, ENV_RAIN, prev === "E-METEO")) return "E-METEO";
  const city = past(s.buildings, ENV_CITY_BUILDINGS, prev === "E-VILLE" || prev === "E-NUIT");
  const high = past(s.altKm, ENV_HIGH_KM, prev === "E-HAUT");
  if (!high && city && s.sunDeg !== null && past(s.sunDeg, ENV_NIGHT_DEG, prev === "E-NUIT", false)) return "E-NUIT";
  if (s.gearDown && past(s.altKm, ENV_RUNWAY_KM, prev === "E-PISTE", false)) return "E-PISTE";
  if (high) return "E-HAUT";
  if (city) return "E-VILLE";
  if (s.sea) return "E-MER";
  return "E-RELIEF";
}

export interface EnvState {
  /** the environment held */
  id: EnvId | null;
  /** since when [ms] */
  since: number;
  /** this frame's own answer, and since when it has held (a change waiting its dwell) */
  next: EnvId | null;
  nextSince: number;
  /** the changes taken so far */
  changes: number;
}

/** The environment held: a frame's answer taken once it has held ENV_DWELL_MS (the first one at once). */
export class EnvTracker {
  state: EnvState = { id: null, since: 0, next: null, nextSince: 0, changes: 0 };
  signals: EnvSignals | null = null;

  update(now: number, s: EnvSignals): EnvId {
    this.signals = s;
    const st = this.state;
    const id = classifyEnv(s, st.id);
    if (st.id === null) {
      this.state = { id, since: now, next: id, nextSince: now, changes: 0 };
      return id;
    }
    if (id === st.id) {
      st.next = id;
      st.nextSince = now;
      return id;
    }
    if (id !== st.next) {
      st.next = id;
      st.nextSince = now;
    }
    if (now - st.nextSince >= ENV_DWELL_MS) {
      this.state = { id, since: now, next: id, nextSince: now, changes: st.changes + 1 };
      return id;
    }
    return st.id;
  }
}

export const envTracker = new EnvTracker();

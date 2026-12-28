// Earth-effects film recipes, grounded in sky-showcase, sunset-sun-rays, mirage-sun and mirage-tables.
// Scene preparation only: the existing weather/refraction/mirage code draws every effect, without diagnostic shader overrides.
import { azAltAt } from "../../../src/eclipse/earth-moon";
import type { WeatherState } from "../../../src/weather";
import type { PathKey } from "./director";

const RAD = Math.PI / 180;
export const TARIFA = { lat: 36.08, lon: -5.6, h: 400 };
export const BIARRITZ = { lat: 43.5, lon: -1.75, h: 30 };

export function effectSun(eye: PathKey["at"], ms: number) {
  return azAltAt("sun", eye.lat * RAD, eye.lon * RAD, eye.h, ms);
}

/** A descending solar elevation bracketed in UTC, solved to <1 second. A bad bracket fails instead of filming a night sky. */
export function sunsetMoment(eye: PathKey["at"], altitude: number, from: string, to: string): number {
  let lo = Date.parse(from);
  let hi = Date.parse(to);
  if (!(Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && Number.isFinite(altitude))) throw new Error("Invalid sunset bracket");
  if (!(effectSun(eye, lo).alt >= altitude && effectSun(eye, hi).alt <= altitude)) {
    throw new Error(`Sunset bracket does not cross ${altitude}° at ${eye.lat}, ${eye.lon}`);
  }
  for (let i = 0; i < 40 && hi - lo > 100; i++) {
    const mid = (lo + hi) / 2;
    if (effectSun(eye, mid).alt > altitude) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

export interface EarthEffectShot {
  id: string;
  name: string;
  seconds: number;
  from: number;
  to: number;
  keys: PathKey[];
  weather: WeatherState;
  mirage: "off" | "warmSea" | "inversion";
  /** Disc views: hold a metered exposure, reduced by this many EV, without bloom hiding the silhouette. */
  discEV?: number;
}

export interface EarthEffectAirState {
  refrOn: boolean;
  refr: string;
  tlutOn: boolean;
  tlut: boolean;
  mirage: string;
  [key: string]: unknown;
}

/** Publication alone is insufficient: both builders must be enabled and a mirage must belong to this profile and eye. */
export function earthEffectAirReady(state: EarthEffectAirState, mirage: EarthEffectShot["mirage"], heightM: number): boolean {
  if (!state.refrOn || !state.refr || !state.tlutOn || !state.tlut) return false;
  if (mirage === "off") return state.mirage === "";
  return state.mirage.startsWith(`${mirage}@`) && Math.abs(Number(state.mirage.split("@")[1]) - heightM) < 1;
}

/** An authored weather state, not a live forecast; source preset avoids requesting a model grid over the chosen cloud layer. */
const weather = (kind: "rain" | "cloudy" | "fair", rain: number, layers: WeatherState["layers"]): WeatherState => ({
  source: "preset",
  kind,
  rain,
  layers,
  visibility: 40000,
  fogTop: 0,
  dust: 0,
  wind: { u10: 5, from: 270, gust: 2, turb: 1, shear: 2 },
});

/** Two rain views, shafts of light, a refracted solar disc, then the two illustrative near-sea temperature profiles. */
export function earthEffectShots(): EarthEffectShot[] {
  // sky-showcase: high, broken shower deck; a low storm deck shadows its own rain and can hide the rainbow entirely.
  const rain = weather("rain", 0.7, [{ base: 2000, top: 4500, cover: 0.5 }]);
  const broken = weather("cloudy", 0, [{ base: 1500, top: 3200, cover: 0.55 }]);
  const clear = weather("fair", 0, []);
  const rainbow = (detail: boolean): EarthEffectShot => {
    const at = { ...TARIFA, lon: TARIFA.lon + (detail ? 0.12 : 0) };
    const from = Date.parse("2026-07-10T18:50:00Z");
    const seconds = detail ? 10 : 12;
    const anti = (effectSun(at, from).az + 180) % 360;
    const heading = anti + (detail ? 34 : 0);
    const pitch = detail ? 11 : 14;
    const fov = detail ? 36 : 64;
    return {
      id: detail ? "rainbow-detail" : "rainbow-wide",
      name: detail ? "arc-en-ciel — les couleurs au bord de l’averse" : "arc-en-ciel — l’averse au-dessus du détroit",
      seconds,
      from,
      to: from + seconds * 1000,
      weather: rain,
      mirage: "off",
      keys: [
        { u: 0, at, heading, pitch, fov },
        { u: 0.5, at: { ...at, lon: at.lon + 0.0003 }, heading: heading + 0.2, pitch, fov: fov - 0.5 },
        { u: 1, at: { ...at, lon: at.lon + 0.0006 }, heading: heading + 0.4, pitch, fov: fov - 1 },
      ],
    };
  };
  const seaSun = (id: string, name: string, mirage: EarthEffectShot["mirage"], startAlt: number, endAlt: number): EarthEffectShot => {
    const from = sunsetMoment(BIARRITZ, startAlt, "2026-06-21T18:30:00Z", "2026-06-21T21:00:00Z");
    const to = sunsetMoment(BIARRITZ, endAlt, "2026-06-21T18:30:00Z", "2026-06-21T21:00:00Z");
    const heading = effectSun(BIARRITZ, (from + to) / 2).az;
    // mirage-sun's 30 m MSL and 2° field: a stable horizon, no vertical move asking the worker for another table mid-shot.
    return {
      id,
      name,
      seconds: 14,
      from,
      to,
      weather: clear,
      mirage,
      discEV: -1.5,
      keys: [
        { u: 0, at: BIARRITZ, heading, pitch: 0.1, fov: 2 },
        { u: 1, at: BIARRITZ, heading, pitch: 0.1, fov: 2 },
      ],
    };
  };
  const at = { ...TARIFA, h: 700 };
  const from = sunsetMoment(at, 4, "2026-07-10T18:30:00Z", "2026-07-10T20:30:00Z");
  const to = sunsetMoment(at, 1.5, "2026-07-10T18:30:00Z", "2026-07-10T20:30:00Z");
  const heading = effectSun(at, (from + to) / 2).az;
  return [
    rainbow(false),
    rainbow(true),
    {
      id: "sunset-shafts",
      name: "coucher de soleil — les rayons entre les cumulus",
      seconds: 12,
      from,
      to,
      weather: broken,
      mirage: "off",
      keys: [
        { u: 0, at, heading: heading - 0.6, pitch: 6, fov: 50 },
        { u: 0.5, at: { ...at, lon: at.lon + 0.0004 }, heading, pitch: 5.5, fov: 49 },
        { u: 1, at: { ...at, lon: at.lon + 0.0008 }, heading: heading + 0.6, pitch: 5, fov: 48 },
      ],
    },
    seaSun("sunset-refraction", "réfraction — le disque solaire s’aplatit sur l’Atlantique", "off", 0.2, -0.65),
    seaSun("mirage-warm-sea", "mirage inférieur — le Soleil en oméga sur mer chaude", "warmSea", -0.39, -0.56),
    seaSun("mirage-inversion", "mirage supérieur — le Soleil étagé dans une inversion", "inversion", -0.29, -0.5),
  ];
}

// The weather (PLAN-METEO W1): one state for the place a craft flies over — the wind (its force at 10 m,
// where it blows from, its gusts, its turbulence, its shear near the ground), the visibility (mist, fog
// lying on the ground), up to three cloud layers (base, top, cover), the rain, Mars's dust. Chosen by the
// player (settings.weather): a preset, a draw (the same place and day, the same weather), or the real
// one (the airfields' METAR, W7). The flight's physics (wind.ts) and the image (trace.wgsl) read it.
//
// "fair" is the weather before: the wind of the player's own setting (settings.wind), its direction
// turning with the place and the day, the clouds of the Earth's real map — the flights flown before are
// flown the same.

import type { ModelFacts } from "./openmeteo";
import { WIND_10M, windFrom, type WindLevel } from "./wind";

export type WeatherPreset = "fair" | "cloudy" | "overcast" | "fog" | "rain" | "storm" | "windy" | "dust" | "random" | "real" | "custom";

/** The presets in the order the panel shows them. */
export const WEATHER_PRESETS: WeatherPreset[] = [
  "fair",
  "cloudy",
  "overcast",
  "fog",
  "rain",
  "storm",
  "windy",
  "dust",
  "random",
  "real",
  "custom",
];

export interface CloudLayer {
  /** its base and its top above the ground [m] */
  base: number;
  top: number;
  /** how much of the sky it covers (0…1: FEW ≈ 0.2, SCT 0.4, BKN 0.75, OVC 1) */
  cover: number;
  /** (Q5 C5) the model's class it comes from — 0 low, 1 middle, 2 high —: its cover read on the weather grid about the camera */
  cls?: number;
  density?: number; // optical thickness multiplier in the manual forecast
}

export interface WindSpec {
  /** The manual intensity also controls surface turbulence, independent of mean wind. */
  manual?: boolean;
  /** the mean wind at 10 m [m/s] */
  u10: number;
  /** where it blows from [° from north, clockwise], or null: turning slowly with the place and the day */
  from: number | null;
  /** the gusts' peak [m/s] (0: none) */
  gust: number;
  /** the turbulence aloft: none, light, moderate, severe (Dryden's intensities) */
  turb: WindLevel;
  /** the wind's growth over the lowest 300 m beyond the boundary layer's own [m/s] (the final's shear) */
  shear: number;
}

export interface WeatherState {
  /** where it comes from: a preset, a draw, an airfield's report */
  source: "preset" | "random" | "metar" | "model";
  /** the preset it is (or the one drawn) */
  kind: Exclude<WeatherPreset, "random" | "real" | "custom">;
  wind: WindSpec;
  /** how far one sees near the ground [m] */
  visibility: number;
  /** the fog's top [m above the ground] (0: no fog lying) */
  fogTop: number;
  /** up to three layers, the lowest first ([]: the Earth's real map of clouds alone, as before) */
  layers: CloudLayer[];
  /** the rain (0 none … 1 heavy) */
  rain: number;
  lightning?: number;
  /** a dust storm (0 … 1: Mars) */
  dust: number;
  /** the report it was read from (METAR), raw — or the model's hour, summed up */
  report?: string;
  /** the model's own facts (Open-Meteo: openmeteo.ts), when it came from there */
  model?: ModelFacts;
  /** an airfield report's air (METAR: its temperature and dew point [°C], its QNH [hPa]) — R1's layered refraction */
  air?: { T: number; Td: number; qnh: number };
}

/** The fair weather's wind: the player's own setting, as before. */
export function fairWind(level: WindLevel): WindSpec {
  return { u10: WIND_10M[level]!, from: null, gust: [0, 0, 5, 9][level]!, turb: level, shear: 0 };
}

type Fixed = Exclude<WeatherPreset, "random" | "real">;

/** One contract for the flight, weather instruments, Lab and TARS. Heights are metres above ground. */
export const WEATHER_DIALS = {
  wxSpeed: { label: "Wind at 10 m", min: 0, max: 35, step: 0.5, initial: 6, unit: "m/s" },
  wxFrom: { label: "Wind from", min: 0, max: 359, step: 1, initial: 270, unit: "°" },
  wxGust: { label: "Extra gust speed", min: 0, max: 25, step: 0.5, initial: 3, unit: "m/s" },
  wxShear: { label: "Low-level wind shear", min: 0, max: 20, step: 0.5, initial: 1, unit: "m/s" },
  wxTurbulence: { label: "Turbulence level", min: 0, max: 3, step: 1, initial: 1, unit: "" },
  wxVisibility: { label: "Surface visibility", min: 50, max: 50000, step: 50, initial: 18000, unit: "m" },
  wxFogTop: { label: "Fog depth", min: 0, max: 2500, step: 10, initial: 0, unit: "m" },
  wxRain: { label: "Precipitation intensity", min: 0, max: 100, step: 1, initial: 0, unit: "%" },
  wxLightning: { label: "Lightning activity", min: 0, max: 100, step: 5, initial: 0, unit: "%" },
  wxDust: { label: "Martian dust", min: 0, max: 100, step: 5, initial: 0, unit: "%" },
  wxTemperature: { label: "Surface temperature", min: -60, max: 50, step: 1, initial: 18, unit: "°C" },
  wxDew: { label: "Dew point", min: -70, max: 50, step: 1, initial: 10, unit: "°C" },
  wxPressure: { label: "Sea-level pressure", min: 900, max: 1080, step: 1, initial: 1013, unit: "hPa" },
  wx1Base: { label: "Layer 1 base", min: 0, max: 15000, step: 50, initial: 1100, unit: "m" },
  wx1Depth: { label: "Layer 1 thickness", min: 50, max: 12000, step: 50, initial: 2000, unit: "m" },
  wx1Cover: { label: "Layer 1 coverage", min: 0, max: 100, step: 1, initial: 60, unit: "%" },
  wx1Density: { label: "Layer 1 optical density", min: 5, max: 200, step: 5, initial: 100, unit: "%" },
  wx2Base: { label: "Layer 2 base", min: 0, max: 15000, step: 50, initial: 4200, unit: "m" },
  wx2Depth: { label: "Layer 2 thickness", min: 50, max: 12000, step: 50, initial: 1100, unit: "m" },
  wx2Cover: { label: "Layer 2 coverage", min: 0, max: 100, step: 1, initial: 20, unit: "%" },
  wx2Density: { label: "Layer 2 optical density", min: 5, max: 200, step: 5, initial: 100, unit: "%" },
  wx3Base: { label: "Layer 3 base", min: 0, max: 15000, step: 50, initial: 9000, unit: "m" },
  wx3Depth: { label: "Layer 3 thickness", min: 50, max: 12000, step: 50, initial: 700, unit: "m" },
  wx3Cover: { label: "Layer 3 coverage", min: 0, max: 100, step: 1, initial: 0, unit: "%" },
  wx3Density: { label: "Layer 3 optical density", min: 5, max: 200, step: 5, initial: 100, unit: "%" },
} as const;
export type WeatherDial = keyof typeof WEATHER_DIALS;
export const WEATHER_DIAL_KEYS = Object.keys(WEATHER_DIALS) as WeatherDial[];
type ManualWeather = Partial<Record<WeatherDial, number>>;

export function manualWeather(s: ManualWeather, mars = false): WeatherState {
  function value(key: WeatherDial): number {
    const d = WEATHER_DIALS[key];
    const v = s[key];
    return v === undefined || !Number.isFinite(v) ? d.initial : Math.max(d.min, Math.min(d.max, v));
  }
  const layers: CloudLayer[] = [];
  for (const i of [1, 2, 3] as const) {
    const cover = value(`wx${i}Cover`) / 100;
    if (cover === 0) continue;
    const base = value(`wx${i}Base`);
    layers.push({ base, top: Math.min(16000, base + value(`wx${i}Depth`)), cover, density: value(`wx${i}Density`) / 100 });
  }
  layers.sort((a, b) => a.base - b.base);
  // Trim overlaps at the upper base. When bases coincide keep the stronger cover.
  for (let i = layers.length - 2; i >= 0; i--) {
    const a = layers[i]!,
      b = layers[i + 1]!;
    if (b.base - a.base < 50) {
      b.base = a.base;
      b.top = Math.max(a.top, b.top);
      if (a.cover > b.cover) {
        b.cover = a.cover;
        b.density = a.density;
      }
      layers.splice(i, 1);
    }
  }
  // Clip after merging so a lower coincident pair cannot grow back into the next deck.
  for (let i = 1; i < layers.length; i++) {
    const lower = layers[i - 1]!;
    lower.top = Math.min(lower.top, layers[i]!.base);
  }
  const rain = mars ? 0 : value("wxRain") / 100;
  const dust = mars ? value("wxDust") / 100 : 0;
  const lightning = mars || !layers.length ? 0 : value("wxLightning") / 100;
  const fogTop = value("wxFogTop");
  const T = value("wxTemperature");
  return {
    source: "preset",
    kind: dust ? "dust" : lightning ? "storm" : rain ? "rain" : fogTop ? "fog" : layers.length ? "cloudy" : "fair",
    wind: {
      manual: true,
      u10: value("wxSpeed"),
      from: value("wxFrom"),
      gust: value("wxGust"),
      shear: value("wxShear"),
      turb: Math.round(value("wxTurbulence")) as WindLevel,
    },
    visibility: value("wxVisibility"),
    fogTop,
    layers,
    rain,
    dust,
    lightning,
    air: mars ? undefined : { T, Td: Math.min(T, value("wxDew")), qnh: value("wxPressure") },
  };
}

/** Each preset's weather (the fair one's wind: the player's setting). */
export function presetWeather(kind: Fixed, windLevel: WindLevel): WeatherState {
  if (kind === "custom") return manualWeather({});
  const base = { source: "preset" as const, kind, rain: 0, dust: 0, fogTop: 0 };
  switch (kind) {
    case "fair":
      return { ...base, wind: fairWind(windLevel), visibility: 40e3, layers: [] };
    case "cloudy":
      return {
        ...base,
        wind: { u10: 5, from: null, gust: 0, turb: 1, shear: 0 },
        visibility: 25e3,
        layers: [{ base: 1200, top: 2600, cover: 0.45 }],
      };
    case "overcast":
      return {
        ...base,
        wind: { u10: 7, from: null, gust: 4, turb: 1, shear: 1 },
        visibility: 12e3,
        layers: [
          { base: 600, top: 2000, cover: 0.95 },
          { base: 4000, top: 5500, cover: 0.5 },
        ],
      };
    case "fog":
      return {
        ...base,
        wind: { u10: 1, from: null, gust: 0, turb: 0, shear: 0 },
        visibility: 300,
        fogTop: 120,
        layers: [{ base: 150, top: 900, cover: 0.9 }],
      };
    case "rain":
      return {
        ...base,
        wind: { u10: 8, from: null, gust: 6, turb: 2, shear: 3 },
        visibility: 4000,
        rain: 0.6,
        layers: [{ base: 500, top: 3500, cover: 1 }],
      };
    case "storm":
      return {
        ...base,
        wind: { u10: 13, from: null, gust: 10, turb: 3, shear: 6 },
        visibility: 2500,
        rain: 1,
        layers: [
          { base: 400, top: 9000, cover: 1 },
          { base: 10000, top: 11500, cover: 0.6 },
        ],
      };
    case "windy":
      return {
        ...base,
        wind: { u10: 15, from: null, gust: 9, turb: 2, shear: 5 },
        visibility: 30e3,
        layers: [{ base: 1500, top: 2400, cover: 0.3 }],
      };
    case "dust":
      return { ...base, wind: { u10: 14, from: null, gust: 8, turb: 2, shear: 3 }, visibility: 2000, dust: 1, layers: [] };
  }
}

/** A small seeded PRNG (mulberry32). */
function rand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A value noise over the sphere's latitude and longitude [°], cells of `cell` degrees (the longitude
 *  wrapping), smoothed between their corners: 0…1, the same for the same seed. */
function field(lat: number, lon: number, cell: number, seed: number): number {
  const nx = Math.round(360 / cell);
  const u = ((((lon + 180) % 360) + 360) % 360) / cell,
    v = (lat + 90) / cell;
  const i0 = Math.floor(u),
    j0 = Math.floor(v);
  const fu = u - i0,
    fv = v - j0;
  const at = (i: number, j: number) => rand(seed + (((i % nx) + nx) % nx) * 7919 + j * 104729)();
  const s = (x: number) => x * x * (3 - 2 * x);
  const a = at(i0, j0) + (at(i0 + 1, j0) - at(i0, j0)) * s(fu);
  const b = at(i0, j0 + 1) + (at(i0 + 1, j0 + 1) - at(i0, j0 + 1)) * s(fu);
  return a + (b - a) * s(fv);
}

/**
 * A plausible weather drawn for a place and a day: weather systems, not a patchwork — a moisture field
 * and a wind field over the sphere, ~1 300 km across (a 12° noise and a 6° one under it), drawn anew
 * each day: dry, fair; moister, clouds, then overcast; the moistest rain, and storms where the air is
 * also unstable (the tropics most); fog where it is moist and calm; strong wind where the wind field
 * peaks. Its direction the large-scale one (windFrom) turned a little by the field. The same place and
 * day, the same weather. Mars: fair, its dust storms where its own field peaks.
 */
/** The draw's fields at a place and day (0…1): its moisture, its wind, its instability — randomWeather's,
 *  and the weather map's (its rain as a radar draws it, continuous). */
export function weatherFields(body: string, lat: number, lon: number, days: number): { moist: number; windy: number; unstable: number } {
  const day = Math.floor(days);
  const seed = day * 2654435761 + (body === "mars" ? 99991 : 17);
  const f = (cell: number, k: number) => 0.65 * field(lat, lon, cell, seed + k) + 0.35 * field(lat, lon, cell / 2, seed + k + 1);
  return { moist: f(12, 101), windy: f(12, 202), unstable: f(15, 303) };
}

/** How hard it rains at a place of a draw, as a radar shows it (0 none … 1 heavy, up to 1.3 a storm's core). */
export function rainIntensity(f: { moist: number; unstable: number }, lat: number): number {
  const s = (a: number, b: number, x: number) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
  const rain = s(0.6, 0.8, f.moist);
  const storm = s(0.62, 0.72, f.moist) * s(Math.abs(lat) < 23 ? 0.48 : 0.62, Math.abs(lat) < 23 ? 0.62 : 0.76, f.unstable);
  return rain + 0.35 * storm;
}

export function randomWeather(body: string, lat: number, lon: number, days: number, windLevel: WindLevel): WeatherState {
  const { moist, windy, unstable } = weatherFields(body, lat, lon, days);
  const tropics = Math.abs(lat) < 23;
  let kind: Fixed;
  if (body === "mars") kind = moist > 0.66 ? "dust" : "fair";
  else if (moist > 0.66 && unstable > (tropics ? 0.5 : 0.66)) kind = "storm";
  else if (moist > 0.64) kind = "rain";
  else if (moist > 0.56 && windy < 0.36) kind = "fog";
  else if (moist > 0.52) kind = "overcast";
  else if (windy > 0.68) kind = "windy";
  else if (moist > 0.42) kind = "cloudy";
  else kind = "fair";
  const w = presetWeather(kind, windLevel);
  // (the figures from the fields too: two places alike are not the same weather)
  const k = 0.7 + 0.6 * windy;
  const from = ((((windFrom(lat, lon, days) * 180) / Math.PI + (unstable - 0.5) * 80) % 360) + 360) % 360;
  return {
    ...w,
    source: "random",
    wind: { ...w.wind, u10: kind === "fair" ? w.wind.u10 : Math.round(w.wind.u10 * k * 10) / 10, from: Math.round(from) },
    visibility: Math.round(w.visibility * (1.3 - 0.6 * moist)),
    layers: w.layers.map((l) => {
      const g = 0.7 + 0.6 * unstable;
      return { base: Math.round(l.base * g), top: Math.round(l.top * g), cover: Math.min(1, l.cover * (0.7 + 0.5 * moist)) };
    }),
  };
}

/**
 * The weather now at a place: the setting's preset, a draw, or the airfields' report (W7: `real`, its
 * state when it came in — else fair).
 */
// ---- the weather's arrival in flight (PLAN-J6 J6-2, strategy §19.13 « a source arriving without an arbitrary break »): with the real
// weather chosen, its source arriving or changing — a METAR fetched after the choice, a new report, the model's next hour — faded in over
// WEATHER_FADE_S rather than switched in one image (before: the flight's wind 0 → 20 m/s and the image's weather all at once, e2e
// parcours-meteo). One clock and one transition for both readers — the flight (piloting) and the image (renderer weatherParams) —,
// each reading its own place: the previous source's weather there blended with the new one's. A setting chosen (a preset, the wind's
// level, real on or off) and a placement (camera.newFlight → weatherFadeCut) take effect at once, as before.
/** the fade's length [s] */
export const WEATHER_FADE_S = 20;
const fade = { real: null as WeatherState | null, prev: null as WeatherState | null, t0: Number.NEGATIVE_INFINITY, setting: "" };
/** a placement, a new flight: the weather as it is now, no fade under way */
export function weatherFadeCut() {
  fade.prev = null;
  fade.t0 = Number.NEGATIVE_INFINITY;
}
/** a's numbers blended towards b's (k 0 … 1): the visibility geometrically, the layers by rank (a missing one at no cover), the
 *  rest b's */
export function blendWeather(a: WeatherState, b: WeatherState, k: number): WeatherState {
  const l = (x: number, y: number) => x + (y - x) * k;
  const layers: CloudLayer[] = [];
  for (let i = 0; i < Math.max(a.layers.length, b.layers.length); i++) {
    const x = a.layers[i],
      y = b.layers[i];
    const from = x ?? { ...y!, cover: 0 },
      to = y ?? { ...x!, cover: 0 };
    layers.push({ ...to, base: l(from.base, to.base), top: l(from.top, to.top), cover: l(from.cover, to.cover) });
  }
  // (the wind's direction the short way round; a turning one — null — the new one's)
  let fromDeg = b.wind.from;
  if (a.wind.from !== null && b.wind.from !== null) {
    const turn = ((((b.wind.from - a.wind.from) % 360) + 540) % 360) - 180;
    fromDeg = (((a.wind.from + turn * k) % 360) + 360) % 360;
  }
  return {
    ...b,
    wind: {
      ...b.wind,
      u10: l(a.wind.u10, b.wind.u10),
      gust: l(a.wind.gust, b.wind.gust),
      shear: l(a.wind.shear, b.wind.shear),
      from: fromDeg,
    },
    visibility: Math.exp(l(Math.log(Math.max(a.visibility, 1)), Math.log(Math.max(b.visibility, 1)))),
    fogTop: l(a.fogTop, b.fogTop),
    layers,
    rain: l(a.rain, b.rain),
    dust: l(a.dust, b.dust),
  };
}
/** The weather here as the flight and the image read it: weatherAt, the real weather's arrival faded in (above). `nowS`: one clock
 *  for both readers [s] (the flight's: frameclock.ts frameNow() / 1000 — AR-08). */
export function weatherHere(
  s: { weather: WeatherPreset; wind: WindLevel } & ManualWeather,
  place: { body: string; lat: number; lon: number },
  days: number,
  real: WeatherState | null,
  nowS: number,
): WeatherState {
  const setting = `${s.weather}|${s.wind}`;
  if (setting !== fade.setting) {
    fade.setting = setting;
    fade.real = real;
    weatherFadeCut();
  } else if (s.weather === "real" && real !== fade.real) {
    // (the source arrived or changed: from what was flown — the previous source's, or the fair weather it stood in for)
    fade.prev = fade.real ?? presetWeather("fair", s.wind);
    fade.real = real;
    fade.t0 = nowS;
  }
  const w = weatherAt(s, place, days, real);
  const k = (nowS - fade.t0) / WEATHER_FADE_S;
  if (!fade.prev || !(k < 1)) return w;
  const was = weatherAt(s, place, days, fade.prev);
  return blendWeather(was, w, k * k * (3 - 2 * k));
}

export function weatherAt(
  s: { weather: WeatherPreset; wind: WindLevel } & ManualWeather,
  place: { body: string; lat: number; lon: number },
  days: number,
  real: WeatherState | null = null,
): WeatherState {
  if (s.weather === "custom") return manualWeather(s, place.body === "mars");
  let w: WeatherState;
  if (s.weather === "real") w = real ?? presetWeather("fair", s.wind);
  else if (s.weather === "random") w = randomWeather(place.body, place.lat, place.lon, days, s.wind);
  // (a preset this version does not know — an older save's, a setting written by hand — flown as the fair weather: undefined, the
  // flight's step threw at every frame and the view stood on its first image — studio-rv8's « clear », 4 Dec 2026)
  else w = (presetWeather(s.weather, s.wind) as WeatherState | undefined) ?? presetWeather("fair", s.wind);
  // (no rain on Mars — its air too thin and cold for liquid water: its clouds ice; dust only there)
  return place.body === "mars" && w.rain > 0 ? { ...w, rain: 0 } : w;
}

/** A layer's report word by its cover: FEW, SCT, BKN, OVC. */
export function coverWord(cover: number): "FEW" | "SCT" | "BKN" | "OVC" {
  return cover >= 0.95 ? "OVC" : cover >= 0.625 ? "BKN" : cover >= 0.3 ? "SCT" : "FEW";
}

/** The ceiling [m above the ground]: the lowest layer broken or overcast (BKN, OVC), the fog's sky when it
 *  hides it; null: none. */
export function ceilingOf(w: WeatherState): number | null {
  if (w.fogTop > 0 && w.visibility < 1000) return w.fogTop;
  const l = w.layers.find((x) => x.cover >= 0.625);
  return l ? l.base : null;
}

/** The flight category as the charts colour it (the FAA's): its ceiling and visibility against 3 000, 1 000
 *  and 500 ft, and 5, 3 and 1 statute miles. */
export function flightCategory(w: WeatherState): "VFR" | "MVFR" | "IFR" | "LIFR" {
  const c = ceilingOf(w);
  const ft = c === null ? Number.POSITIVE_INFINITY : c / 0.3048;
  const sm = w.visibility / 1609.344;
  if (ft < 500 || sm < 1) return "LIFR";
  if (ft < 1000 || sm < 3) return "IFR";
  if (ft <= 3000 || sm <= 5) return "MVFR";
  return "VFR";
}

/** Where the wind blows from at a place [° from north]: the weather's own, or the fair weather's turning one. */
export function windFromAt(w: WeatherState, place: { lat: number; lon: number }, days: number): number {
  if (w.wind.from !== null) return w.wind.from;
  return ((((windFrom(place.lat, place.lon, days) * 180) / Math.PI) % 360) + 360) % 360;
}

/** A layer's optical thickness as the tracer draws it: ~25 per 1.5 km of cloud (a storm's tower ~150). */
export function layerTau(l: CloudLayer): number {
  return Math.min(Math.max((25 * (l.top - l.base)) / 1500, 8), 150) * (l.density ?? 1);
}

/**
 * The weather as the tracer reads it (trace.wgsl: Params.wx[0…3]; PLAN-METEO W3), the camera `altKm` above
 * the sea over ground `ground` [m] high: its weight (1 under 15 km, none from 30 — and none in fair
 * weather: the image as before), the haze's extinction beyond the air's own (Koschmieder, 3.912 /
 * visibility, less the air's ~3.5e-5 /m; over a fog, a moist 8 km), the fog's and its top above the sea,
 * the layers (the lowest first, at most three: base, top above the sea, cover, optical thickness). And
 * `light`: the share of the daylight that comes down to the camera under the decks over it (the two-stream
 * transmission of each, 1 / (1 + 0.75 τ (1 − g)), g 0.85), in the fog half again — the light meter opens to
 * it; a storm's gloom ~4 stops, no darker than 1/20.
 */
export function weatherGpu(
  w: WeatherState,
  ground: number,
  altKm: number,
  fogGround = ground,
): { params: number[]; light: number; classes: number[] } {
  const params = new Array<number>(16).fill(0);
  const classes = [-1, -1, -1];
  if (!(altKm < 30) || (w.layers.length === 0 && w.fogTop <= 0 && w.visibility >= 30e3 && !w.rain)) return { params, light: 1, classes };
  const weight = Math.min(Math.max((30 - altKm) / 15, 0), 1);
  const ext = (v: number) => Math.max(3.912 / v - 3.5e-5, 0);
  const fog = w.fogTop > 0;
  // (the fog's top over the valleys' floor about the camera — fogGround, renderer: a valley fog filling them, the ridges
  // above it —, not over the ground under the camera: on a ridge, it drowned the valleys a ridge's height deep)
  params.splice(0, 4, weight, ext(fog ? 8000 : w.visibility), fog ? 3.912 / w.visibility : 0, fog ? fogGround + w.fogTop : 0);
  const layers = [...w.layers].sort((a, b) => a.base - b.base).slice(0, 3);
  layers.forEach((l, i) => params.splice(4 * (1 + i), 4, ground + l.base, ground + l.top, l.cover, layerTau(l)));
  // (Q5 C5: the layers' classes, in the order drawn — the grid's cover for each)
  classes.splice(0, 3, ...[0, 1, 2].map((i) => layers[i]?.cls ?? -1));
  const hCam = altKm * 1e3 - ground;
  let v = 1;
  for (const l of layers) {
    const c = l.cover * weight * (hCam <= l.base ? 1 : hCam >= l.top ? 0 : (l.top - hCam) / (l.top - l.base));
    v *= 1 - c * (1 - 1 / (1 + 0.1125 * layerTau(l)));
  }
  if (fog && hCam < w.fogTop) v *= 1 - 0.5 * weight;
  return { params, light: Math.max(v, 0.05), classes };
}

/** (Q8 C8) The air's temperature at 2 m at the sea's level [°C] a climatology gives when no report nor model does: ~28 °C at the
 *  equator, cooler poleward (Paris ~12 °C a year, Helsinki ~6), the season's swing growing with the latitude (±9 °C, ±11) (winter's coldest about 20 January in the north, July in the south) —
 *  a plausible air for the falling snow's choice, never shown as an observation */
export function climateT2m(lat: number, days: number): number {
  const a = Math.abs(lat);
  const annual = 28 - 0.4 * Math.max(a - 10, 0) - 0.008 * Math.max(a - 45, 0) ** 2;
  const swing = Math.min(0.18 * a, 14);
  const doy = (((days + 1.5) % 365.2422) + 365.2422) % 365.2422;
  const winter = Math.cos((2 * Math.PI * (doy - 20)) / 365.2422);
  return annual - swing * winter * (lat >= 0 ? 1 : -1);
}

// The title's pictures (PLAN-TITRE-AAA E3), every one made by the game itself (scripts/title-art.ts renders them,
// scripts/build-title-art.py crops them): each way to play's card and wide picture, and the hangar's turntables —
// a film once round each craft (scripts/title-turntables.ts) — turned by a drag, slowly on their own; On foot's
// planispheres (E6).

import airportCard from "../../../assets/title/mode-airport-card.webp";
import airportWide from "../../../assets/title/mode-airport-wide.webp";
import hourDawn from "../../../assets/title/hour-dawn.webp";
import hourDusk from "../../../assets/title/hour-dusk.webp";
import hourMorning from "../../../assets/title/hour-morning.webp";
import hourNight from "../../../assets/title/hour-night.webp";
import hourNoon from "../../../assets/title/hour-noon.webp";
import planeA320 from "../../../assets/title/plane-a320.webp";
import planeEC130 from "../../../assets/title/plane-ec130.webp";
import planeH145 from "../../../assets/title/plane-h145.webp";
import planeF35 from "../../../assets/title/plane-f35.webp";
import wxCloudy from "../../../assets/title/wx-cloudy.webp";
import wxFair from "../../../assets/title/wx-fair.webp";
import wxFog from "../../../assets/title/wx-fog.webp";
import wxOvercast from "../../../assets/title/wx-overcast.webp";
import wxRain from "../../../assets/title/wx-rain.webp";
import wxStorm from "../../../assets/title/wx-storm.webp";
import wxWindy from "../../../assets/title/wx-windy.webp";
import footCard from "../../../assets/title/mode-foot-card.webp";
import footWide from "../../../assets/title/mode-foot-wide.webp";
import mapEarth from "../../../assets/title/map-earth.webp";
import mapMars from "../../../assets/title/map-mars.webp";
import mapMoon from "../../../assets/title/map-moon.webp";
import freeCard from "../../../assets/title/mode-free-card.webp";
import freeWide from "../../../assets/title/mode-free-wide.webp";
import droneCard from "../../../assets/title/mode-drone-card.webp";
import droneWide from "../../../assets/title/mode-drone-wide.webp";
import planeCard from "../../../assets/title/mode-plane-card.webp";
import planeWide from "../../../assets/title/mode-plane-wide.webp";
import shipCard from "../../../assets/title/mode-ship-card.webp";
import shipWide from "../../../assets/title/mode-ship-wide.webp";
import turnEndurance from "../../../assets/far/far-turn-endurance.mp4";
import turnEndurance0 from "../../../assets/title/turn-endurance-0.webp";
import turnLander from "../../../assets/far/far-turn-lander.mp4";
import turnLander0 from "../../../assets/title/turn-lander-0.webp";
import turnRanger from "../../../assets/far/far-turn-ranger.mp4";
import turnRanger0 from "../../../assets/title/turn-ranger-0.webp";
import turnShuttle from "../../../assets/far/far-turn-shuttle.mp4";
import turnShuttle0 from "../../../assets/title/turn-shuttle-0.webp";
import { SCENE_THUMBS } from "../scene-thumbs";
import { sourcesOf } from "./far";
import type { StagePicture } from "./stage";
import { STAGE_ART } from "./stage-art";
import type { WeatherPreset } from "../../weather";
import type { ModeId, VesselChoice } from "./activities";
import type { Aircraft, Hour } from "./plane";

export const MODE_ART: Record<ModeId, { card: string; wide: string }> = {
  foot: { card: footCard, wide: footWide },
  plane: { card: planeCard, wide: planeWide },
  // (DS14: the 5″ out of the Champ-de-Mars's start gate, the Eiffel Tower behind — scripts/title-art.ts drone)
  drone: { card: droneCard, wide: droneWide },
  ship: { card: shipCard, wide: shipWide },
  free: { card: freeCard, wide: freeWide },
  airport: { card: airportCard, wide: airportWide },
};

/** A scene's picture behind a page: the large one where there is one, the gallery's small one at once (null: no picture). */
export function sceneArt(name: string): StagePicture | null {
  const small = SCENE_THUMBS[name];
  const url = STAGE_ART[name] ?? small;
  return url ? { url, small } : null;
}

/** On foot's planispheres (scripts/build-title-maps.py: the game's day textures, −180° at the left) */
export const WORLD_MAPS: Record<"earth" | "moon" | "mars", string> = { earth: mapEarth, moon: mapMoon, mars: mapMars };

/** the hangar's films (scripts/title-turntables.ts): a loop once round each craft, 24 images a second, and its first picture */
export const TURNTABLES: Record<VesselChoice, { film: string; first: string }> = {
  ranger: { film: turnRanger, first: turnRanger0 },
  lander: { film: turnLander, first: turnLander0 },
  endurance: { film: turnEndurance, first: turnEndurance0 },
  shuttle: { film: turnShuttle, first: turnShuttle0 },
};

// By plane's free flight (scripts/showcase-shots.ts, scripts/build-showcase.py): the setting focused shows its picture — the
// aircraft, the airfield, the hour of the day, the weather (null: as it is — the aircraft's; real: the clear sky's)
const AIRCRAFT_ART: Record<Aircraft, string> = { f35: planeF35, a320: planeA320, h145: planeH145, ec130: planeEC130 };
export const aircraftArt = (a: Aircraft) => AIRCRAFT_ART[a] ?? planeWide;
export const FIELD_ART: string = airportWide;
const HOUR_ART: Partial<Record<Hour, string>> = { dawn: hourDawn, morning: hourMorning, noon: hourNoon, dusk: hourDusk, night: hourNight };
export const hourArt = (h: Hour) => HOUR_ART[h] ?? hourMorning;
const WEATHER_ART: Partial<Record<WeatherPreset, string>> = {
  fair: wxFair,
  real: wxFair,
  cloudy: wxCloudy,
  overcast: wxOvercast,
  rain: wxRain,
  storm: wxStorm,
  windy: wxWindy,
  fog: wxFog,
};
export const weatherArt = (w: WeatherPreset | null) => (w ? WEATHER_ART[w] : undefined) ?? planeF35;

/** a turn dragged by hand: this share of the film for the page's width */
const DRAG_TURNS = 0.75;

export interface Turntable extends HTMLElement {
  /** turning (seen), or held (another picture over it) */
  play(on: boolean): void;
  /** its film let go: the decoder and its memory given back now, not at some later collection */
  release(): void;
  /** where it is in its turn, 0…1 (the tests) */
  readonly turn: number;
}

/**
 * A craft on its turntable: its film, looping; a drag (a finger, a mouse) turns it by hand, then it goes on. Reduced motion: still
 * until dragged. The film fetched when the page shows it, its first picture meanwhile; ended when it leaves the page.
 */
export function turntable(craft: VesselChoice): Turntable {
  const { film, first } = TURNTABLES[craft];
  const el = document.createElement("div") as unknown as HTMLDivElement & Turntable;
  el.className = "tt-turn";
  el.dataset.craft = craft;
  const v = document.createElement("video");
  Object.assign(v, { muted: true, loop: true, playsInline: true, preload: "auto", poster: first, disablePictureInPicture: true });
  v.setAttribute("muted", "");
  v.setAttribute("playsinline", "");
  const sources = sourcesOf(film);
  v.src = sources.shift()!;
  // (the site without the film: the game's server's — ui/title/far.ts —, else its first picture stays)
  v.addEventListener("error", () => {
    const next = v.hasAttribute("src") ? sources.shift() : undefined;
    if (!next) return;
    v.src = next;
    go();
  });
  el.append(v);
  const still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let on = false;
  let dragX: number | null = null;
  let want: number | null = null;
  const go = () => {
    if (on && !still && dragX === null) void v.play().catch(() => {});
    else v.pause();
  };
  el.play = (x: boolean) => {
    if (x === on) return;
    on = x;
    go();
  };
  el.release = () => {
    on = false;
    v.pause();
    v.removeAttribute("src");
    v.load();
  };
  Object.defineProperty(el, "turn", { get: () => (v.duration ? v.currentTime / v.duration : 0) });
  // (one seek at a time: the next one when the picture is there)
  const seek = () => {
    if (want === null || v.seeking || !v.duration) return;
    const t = want;
    want = null;
    v.currentTime = t;
  };
  v.addEventListener("seeked", seek);
  let at = 0;
  el.addEventListener("pointerdown", (e) => {
    dragX = e.clientX;
    at = v.currentTime;
    el.setPointerCapture(e.pointerId);
    go();
  });
  el.addEventListener("pointermove", (e) => {
    if (dragX === null || !v.duration) return;
    at -= ((e.clientX - dragX) / Math.max(innerWidth, 1)) * DRAG_TURNS * v.duration;
    at = ((at % v.duration) + v.duration) % v.duration;
    dragX = e.clientX;
    want = at;
    seek();
  });
  const up = () => {
    dragX = null;
    go();
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  return el;
}

// By drone, on the title (PLAN-DRONE-SIM-AAA DS14 — Sam, 11 Dec 2026: « le mode Drone, avec une image du drone à Paris, accès
// facile comme l'avion »): the six drones — each its sheet (what it is for, its mass, its pack, its props, how it is flown, ALT
// HOLD) —, the places to fly it (Paris's Champ-de-Mars before the Eiffel Tower first), its races and its lessons. Data only: the
// screen is ui/title/title.ts's, the launches the game's (TitleGame.drone: the same drone, set down where it says).

import { DRONE_COURSES } from "../../drone/courses";
import { hasBaro } from "../../drone/airframe";
import { DRONE_LESSONS } from "../../drone/lessons";
import { AIRFRAME_PRESETS } from "../../drone/presets";
import { DRONE_PRESET_IDS, type DronePresetId } from "../../drone/tuning";
import { lang, type Text, tr } from "../../i18n";
import type { TitleGame } from "./activities";

/** A drone's sheet on the title: its name, what it is for, its figures (from its airframe, drone/presets.ts). */
export interface DroneSheet {
  id: DronePresetId;
  name: Text;
  /** its tab's word */
  short: Text;
  role: Text;
  /** all-up [g] */
  massG: number;
  cells: number;
  /** [mAh] */
  packMah: number;
  /** [inch] */
  propIn: number;
  /** a photo drone: stabilised, the sticks ask speeds */
  photo: boolean;
  /** ALT HOLD on board (a barometer) */
  altHold: boolean;
}

const NAME: Record<DronePresetId, Text> = {
  "fpv5-freestyle": { fr: "FPV 5″ freestyle", en: "FPV 5″ freestyle" },
  "whoop-65": { fr: "Tiny whoop 65 mm", en: "Tiny whoop 65 mm" },
  "cinewhoop-3": { fr: "Cinewhoop 3″", en: "Cinewhoop 3″" },
  "longrange-7": { fr: "Longue portée 7″", en: "Long range 7″" },
  "photo-250": { fr: "Drone photo 250 g", en: "Photo drone 250 g" },
  "photo-720": { fr: "Drone photo 720 g", en: "Photo drone 720 g" },
};

const SHORT: Record<DronePresetId, Text> = {
  "fpv5-freestyle": { fr: "FPV 5″", en: "FPV 5″" },
  "whoop-65": { fr: "Whoop", en: "Whoop" },
  "cinewhoop-3": { fr: "Cinewhoop", en: "Cinewhoop" },
  "longrange-7": { fr: "7″", en: "7″" },
  "photo-250": { fr: "Photo 250 g", en: "Photo 250 g" },
  "photo-720": { fr: "Photo 720 g", en: "Photo 720 g" },
};

const ROLE: Record<DronePresetId, Text> = {
  "fpv5-freestyle": {
    fr: "Le drone de course et de voltige : le contrôleur de Betaflight, Acro, Angle, Horizon et ALT HOLD. Vif, il pardonne peu.",
    en: "The racing and freestyle drone: Betaflight's controller, Acro, Angle, Horizon and ALT HOLD. Quick, and little forgiving.",
  },
  "whoop-65": {
    fr: "25 g sous ses hélices carénées : entre les arbres, au ras des pelouses, sans rien risquer. Pas de baromètre.",
    en: "25 g under its ducted props: between the trees, over the lawns, risking nothing. No barometer.",
  },
  "cinewhoop-3": {
    fr: "Le drone des plans de cinéma au plus près des façades et des gens : lent, stable, ses hélices carénées.",
    en: "The drone of film shots close to façades and people: slow, steady, its props ducted.",
  },
  "longrange-7": {
    fr: "Une demi-heure en l'air, des kilomètres au loin : son OSD montre le chemin du retour.",
    en: "Half an hour in the air, kilometres out: its OSD points the way home.",
  },
  "photo-250": {
    fr: "Stabilisé : les manches demandent des vitesses, il tient sa place et sa hauteur ; une nacelle trois axes. Le plus simple pour commencer.",
    en: "Stabilised: the sticks ask speeds, it holds its place and height; a three-axis gimbal. The simplest to begin with.",
  },
  "photo-720": {
    fr: "Le drone photo plus lourd : plus rapide, plus stable dans le vent, la même nacelle et les mêmes modes.",
    en: "The heavier photo drone: faster, steadier in the wind, the same gimbal and modes.",
  },
};

const IN_M = 0.0254;

/** The six drones' sheets, in the settings' order. */
export const DRONES: DroneSheet[] = DRONE_PRESET_IDS.map((id) => {
  const af = AIRFRAME_PRESETS.find((a) => a.id === id)!;
  return {
    id,
    name: NAME[id],
    short: SHORT[id],
    role: ROLE[id],
    massG: Math.round(af.mass * 1000),
    cells: af.battery.cells,
    packMah: Math.round(af.battery.capacityAh * 1000),
    propIn: Math.round((af.prop.diameter / IN_M) * 10) / 10,
    photo: af.family === "photo",
    altHold: af.family !== "photo" && hasBaro(af),
  };
});

/** A sheet's lines: [what, its value] — in the interface's language. */
export function droneSheetLines(d: DroneSheet, l = lang): [string, string][] {
  const fr = l === "fr";
  const n = (x: number) => x.toLocaleString(fr ? "fr-FR" : "en-GB");
  return [
    [fr ? "Masse" : "Mass", `${n(d.massG)} g`],
    [fr ? "Batterie" : "Pack", `${d.cells}S · ${n(d.packMah)} mAh`],
    [fr ? "Hélices" : "Props", `${n(d.propIn)}″`],
    [fr ? "Pilotage" : "Flown", d.photo ? (fr ? "stabilisé" : "stabilised") : "FPV (Betaflight)"],
    [
      fr ? "ALT HOLD" : "ALT HOLD",
      d.photo ? (fr ? "toujours (tenue)" : "always (held)") : d.altHold ? (fr ? "oui" : "yes") : fr ? "non" : "no",
    ],
  ];
}

/** Where a drone is set down: a place on the Earth (geodetic WGS84 [°]) and the way it faces [° true]. */
export interface DroneAt {
  lat: number;
  lon: number;
  hdg: number;
}

/** A launch of By drone: a place flown freely, a race, a lesson. */
export interface DroneItem {
  id: string;
  title: Text;
  text: Text;
  at: DroneAt;
  race?: string;
  lesson?: string;
  /** a race's par lap or a lesson's graded mark (the list's line) */
  mark?: Text;
  /** why the drone chosen cannot fly it (shown, not launched) */
  locked?: Text;
}

/** The free places, Paris first (the Champ-de-Mars's lawn, the Eiffel Tower 430 m ahead). */
export const DRONE_PLACES: DroneItem[] = [
  {
    id: "drone:paris",
    title: { fr: "Paris — le Champ-de-Mars", en: "Paris — the Champ-de-Mars" },
    text: { fr: "Posé sur le Champ-de-Mars, la tour Eiffel devant soi", en: "Set down on the Champ-de-Mars, the Eiffel Tower ahead" },
    // (the race's start — paved, its gates aside —, facing the tower down the park's axis, 314°: the lawn 100 m south-east set
    // the drone in tall grass, its FPV camera among the blades — e2e title-drone, kerr-mini, 11 Dec 2026)
    at: { lat: 48.85601, lon: 2.29812, hdg: 314 },
  },
  {
    id: "drone:bourget",
    title: { fr: "Le Bourget — la piste 07/25", en: "Le Bourget — runway 07/25" },
    text: { fr: "Une piste de 3 km pour soi : la place de voler vite", en: "A 3 km runway to oneself: room to fly fast" },
    at: DRONE_COURSES.find((c) => c.id === "bourget")!.start,
  },
  {
    id: "drone:montblanc",
    title: { fr: "Le lac Blanc — face au Mont-Blanc", en: "The Lac Blanc — facing Mont Blanc" },
    text: { fr: "À 2 352 m, l'air plus léger, le massif en face", en: "2 352 m up, thinner air, the range across" },
    // (Mont Blanc's summit, 45.8326° N 6.8652° E, lies 187° from the lake)
    at: { lat: 45.9794, lon: 6.8908, hdg: 187 },
  },
];

/** The lessons' place: Le Bourget's strip, 60 m aside of its course (its own gates and pad round the drone). */
const LESSON_AT: DroneAt = (() => {
  const s = DRONE_COURSES.find((c) => c.id === "bourget")!.start;
  return { lat: s.lat - 0.0006, lon: s.lon + 0.0012, hdg: s.hdg };
})();

const DOTS = (n: number) => "●".repeat(n) + "○".repeat(3 - n);
/** Betaflight's names of the modes a lesson is flown in */
const MODE_NAME: Record<string, string> = { angle: "Angle", horizon: "Horizon", acro: "Acro" };
const LESSON_LEVEL: Record<string, number> = { hover: 1, square: 1, slalom: 2, flip: 3, land: 2 };

const FPV_ONLY: Text = {
  fr: "Les courses et les leçons se volent avec un drone FPV : un drone photo ne connaît ni Angle, ni Horizon, ni Acro",
  en: "Races and lessons are flown with an FPV drone: a photo drone knows neither Angle, Horizon nor Acro",
};

/** By drone's entries for the drone chosen: the places, the races, the lessons (locked for a photo drone). */
export function droneItems(preset: DronePresetId): { places: DroneItem[]; races: DroneItem[]; lessons: DroneItem[] } {
  const photo = DRONES.find((d) => d.id === preset)?.photo ?? false;
  const lock = (x: DroneItem): DroneItem => (photo ? { ...x, locked: FPV_ONLY } : x);
  return {
    places: DRONE_PLACES,
    races: DRONE_COURSES.map((c) => ({
      id: `race:${c.id}`,
      title: c.title,
      text: c.brief,
      at: c.start,
      race: c.id,
      mark: { fr: `${c.laps} tours · or en ${c.par} s`, en: `${c.laps} laps · gold in ${c.par} s` },
    })).map(lock),
    lessons: DRONE_LESSONS.map((l) => ({
      id: `lesson:${l.id}`,
      title: l.title,
      text: l.brief,
      at: LESSON_AT,
      lesson: l.id,
      mark: {
        fr: `${DOTS(LESSON_LEVEL[l.id] ?? 2)} · ${l.pad ? "noté" : MODE_NAME[l.mode]}`,
        en: `${DOTS(LESSON_LEVEL[l.id] ?? 2)} · ${l.pad ? "graded" : MODE_NAME[l.mode]}`,
      },
    })).map(lock),
  };
}

/** The Eiffel Tower's foot — its GIS example's place (gis/samples.ts) */
export const EIFFEL = { lat: 48.8584, lon: 2.2945 };

/** (Sam, 11 Dec 2026: « Oui, pour Paris ») a drone launched within `km` of the Eiffel Tower turns « GIS data » on in flight: the
 *  tower's own lattice drawn, not the BD TOPO's blocks. Flat distance on the ellipsoid's local plane (a few km). */
export function towerNear(at: { lat: number; lon: number }, km = 3): boolean {
  const n = (at.lat - EIFFEL.lat) * 111.2;
  const e = (at.lon - EIFFEL.lon) * 111.2 * Math.cos((EIFFEL.lat * Math.PI) / 180);
  return Math.hypot(n, e) <= km;
}

/** An entry launched with the drone chosen: set down at its place, then its race or its lesson begun. */
export function launchDrone(g: TitleGame, x: DroneItem, preset: DronePresetId) {
  if (x.locked) throw new Error(tr(x.locked));
  g.drone({ preset, ...x.at, race: x.race, lesson: x.lesson });
}

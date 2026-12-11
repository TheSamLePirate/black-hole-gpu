// The drone races' courses (PLAN-DRONE-SIM-AAA DS10): gates set out in public places of the real Earth, each course drawn in its own
// flat frame — metres along a heading and across it, to the right, from an origin (latitude, longitude) — and turned into geodetic
// places once (a few hundred metres: the flat frame's error a millimetre's, its heights always the ground's under each gate).
// Gate sizes: MultiGP's 5 × 5 ft air gate (1.5 m) for the racers' lines, 2 m for the open ones. The first gate is the start and
// finish line; the drone waits on the ground behind it, its nose to it.

import { R_EARTH } from "../game/challenges";
import type { RaceCourse, RaceGate } from "./race";

const D = Math.PI / 180;

/** A gate in a course's flat frame: along and across [m], the way it is flown [° from the course's heading, clockwise], its centre's
 *  height over the ground and its size [m]. */
interface LocalGate {
  along: number;
  across: number;
  turn: number;
  agl: number;
  w: number;
  h?: number;
}

/** A course's gates and start from its flat frame: an origin, a heading [° true]. Pure. */
export function placeCourse(
  origin: { lat: number; lon: number },
  hdg: number,
  gates: LocalGate[],
  start: { along: number; across: number },
): { gates: RaceGate[]; start: { lat: number; lon: number; hdg: number } } {
  const h = hdg * D;
  const at = (along: number, across: number) => {
    const e = along * Math.sin(h) + across * Math.cos(h);
    const n = along * Math.cos(h) - across * Math.sin(h);
    return { lat: origin.lat + n / (R_EARTH * D), lon: origin.lon + e / (R_EARTH * D * Math.cos(origin.lat * D)) };
  };
  const wrap = (x: number) => ((x % 360) + 360) % 360;
  return {
    gates: gates.map((g) => ({ ...at(g.along, g.across), agl: g.agl, hdg: wrap(hdg + g.turn), w: g.w, h: g.h ?? g.w })),
    start: { ...at(start.along, start.across), hdg: wrap(hdg) },
  };
}

/** Le Bourget's runway 07/25 (Paris – Le Bourget, LFPB): six gates on the strip, 300 m down it from the 25's threshold — a lap of the
 *  paved width's two halves, a high gate on the way back. */
const BOURGET = placeCourse(
  // (the 25's threshold — game/sites.ts — and its runway's axis, 247.81°: the course 260 to 410 m down it)
  { lat: 48.974, lon: 2.45825 },
  247.81,
  [
    { along: 300, across: -10, turn: 0, agl: 1.5, w: 2 },
    { along: 360, across: -10, turn: 0, agl: 2.5, w: 2 },
    { along: 410, across: 0, turn: 90, agl: 2, w: 2 },
    { along: 360, across: 10, turn: 180, agl: 4, w: 2 },
    { along: 300, across: 10, turn: 180, agl: 1.5, w: 2 },
    { along: 260, across: 0, turn: 270, agl: 2, w: 2 },
  ],
  { along: 292, across: -10 },
);

/** The Champ-de-Mars (Paris): the lawns between the Eiffel Tower and the Mur pour la Paix — five gates down the park's axis and back,
 *  the tower behind the start. */
const CHAMP_DE_MARS = placeCourse(
  { lat: 48.8559, lon: 2.2981 },
  134,
  [
    { along: 0, across: -10, turn: 0, agl: 1.5, w: 1.5 },
    { along: 45, across: -10, turn: 0, agl: 2.5, w: 1.5 },
    { along: 80, across: 0, turn: 90, agl: 2, w: 1.5 },
    { along: 40, across: 10, turn: 180, agl: 3.5, w: 1.5 },
    { along: -30, across: 0, turn: 270, agl: 2, w: 1.5 },
  ],
  { along: -8, across: -10 },
);

export const DRONE_COURSES: readonly RaceCourse[] = [
  {
    id: "bourget",
    title: { fr: "La piste du Bourget", en: "Le Bourget's strip" },
    place: { fr: "Aéroport de Paris – Le Bourget, piste 07/25", en: "Paris – Le Bourget airport, runway 07/25" },
    brief: {
      fr: "Six portes de 2 m sur la piste : la première ligne droite, le virage du bout, la porte haute du retour.",
      en: "Six 2 m gates on the runway: the first straight, the far turn, the high gate on the way back.",
    },
    gates: BOURGET.gates,
    laps: 3,
    // (a gold lap: some 300 m and six turns at a racer's 12 m/s — ESTIMATED, a game's choice; the demonstration's prudent line flies
    // it in 50 s)
    par: 26,
    start: BOURGET.start,
  },
  {
    id: "champ-de-mars",
    title: { fr: "Le Champ-de-Mars", en: "The Champ-de-Mars" },
    place: { fr: "Paris, les pelouses du Champ-de-Mars", en: "Paris, the Champ-de-Mars lawns" },
    brief: {
      fr: "Cinq portes de course (1,5 m) sur l'axe du parc, la tour Eiffel au départ.",
      en: "Five racing gates (1.5 m) down the park's axis, the Eiffel Tower at the start.",
    },
    gates: CHAMP_DE_MARS.gates,
    laps: 3,
    // (some 240 m and five turns — ESTIMATED as the Bourget's)
    par: 21,
    start: CHAMP_DE_MARS.start,
  },
];

/** Where a craft is parked beside a course — 40 m behind its start and 30 m to its left, out of its gates' way — when its race is
 *  begun from no craft flown (the drone is taken from a pilot's seat). Pure. */
export function courseAside(c: RaceCourse): { lat: number; lon: number; hdg: number } {
  const p = placeCourse(c.start, c.start.hdg, [], { along: -40, across: -30 }).start;
  return { lat: p.lat, lon: p.lon, hdg: c.start.hdg };
}

export function courseById(id: string): RaceCourse | null {
  return DRONE_COURSES.find((c) => c.id === id) ?? null;
}

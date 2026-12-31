// « KERR — Le bord de mer » (docs/VIDEOS-PROMO.md §16 — Sam, 29 Dec 2026: « un film promo AAA+ hélicoptère et bord de mer, plages et vagues, bateau, avec des
// vues supers, des cinématiques, mouvements de caméra, les plus belles plages, le vol doux des hélicoptères, les nuages, les rayons crépusculaires »):
// its shots, the only source of the film. A place is a point near a shore; the filming test finds the water's edge nearest to it and which way the sea
// lies (the coast the game reads itself): every other place of the shot is told from there — metres out to sea, metres along the shore (to the right of
// one who looks at the sea), metres over the sea.
import type { Shot } from "../../tests/e2e/lib/director";

/** out to sea [m], along the shore [m], over the sea [m] */
export type At = [number, number, number];
export interface Geo {
  lat: number;
  lon: number;
  h: number;
}
/** what a shot is told once its shore is found */
export interface Shore {
  /** a place told from the shore */
  at(p: At): Geo;
  /** the bearing of the open sea, of the Sun [°], the Sun's height [°] */
  sea: number;
  sun: number;
  sunEl: number;
}
export interface Take {
  name: string;
  /** what one sees, in a few words */
  label: string;
  hold: number;
  /** near which shore [°]; the bearing of the open sea when the coast's own reading is not the one wanted */
  place: [number, number];
  sea?: number;
  /** the day, the Sun's height wanted at its start [°], rising or setting */
  day: string;
  sun: number;
  rise?: boolean;
  sky: keyof typeof SKIES;
  /** the swell: its height [m], its period [s]; it runs to the shore, turned by so much [°] */
  swell: [number, number, number?];
  /** the helicopter: which, where, its heading from the open sea's bearing [°], its speed [m/s]; its autopilot's later headings [s, °] */
  /** (sunward: its place told along the way to the Sun, and its heading from that way) */
  heli?: {
    sunward?: boolean;
    kind: "ec130" | "h145";
    at: At;
    turn: number;
    speed: number;
    then?: [number, { turn?: number; alt?: number; ias?: number }][];
  };
  /** ships: AIS type, length, beam [m], place, heading from the sea's bearing [°], speed [m/s] */
  boats?: { type: number; len: number; beam: number; at: At; turn: number; speed: number }[];
  /** an aircraft carrier: which, where, its heading from the sea's bearing [°], its speed [m/s] */
  carrier?: { kind: "cdg" | "ford"; at: At; turn: number; speed: number };
  /** the exposure over the meter's [EV]; the crepuscular rays' strength [%] */
  ev?: number;
  shafts?: number;
  /** played unseen before it [s]: the foam laid, the craft settled */
  before?: number;
  /** nothing of the near sea in it: not waited for */
  high?: boolean;
  /** the game's own sea, the near one left out */
  far?: boolean;
  shot: (s: Shore) => Shot;
}

// (no third layer: high and thin, it is drawn as white hollow specks against the light — docs/PROBLEMES-A-REGLER.md, 30 Dec 2026)
const sky = (o: Record<string, number>) => ({
  ...{ wxFogTop: 0, wxVisibility: 45000, wxSpeed: 4, wxGust: 0, wxTurbulence: 0, wxShear: 0, wxRain: 0, wxLightning: 0 },
  ...{ wx1Cover: 0, wx2Cover: 0, wx3Cover: 0 },
  ...o,
});
export const SKIES = {
  /** fair-weather cumulus, small and white */
  beau: sky({ wx1Base: 1100, wx1Depth: 500, wx1Cover: 18 }),
  /** a broken deck the low Sun shines through */
  rayons: sky({ wxVisibility: 24000, wx1Base: 1300, wx1Depth: 1500, wx1Cover: 52 }),
  /** a dawn's or an evening's high veil, a few clouds at the horizon */
  aube: sky({ wxVisibility: 30000, wx1Base: 1500, wx1Depth: 800, wx1Cover: 26 }),
  /** cumulus to fly among */
  cumulus: sky({ wx1Base: 700, wx1Depth: 1300, wx1Cover: 45 }),
  /** the ocean's sky after the rain: torn, the light coming in shafts */
  ocean: sky({ wxVisibility: 28000, wxSpeed: 9, wx1Base: 1000, wx1Depth: 1700, wx1Cover: 44 }),
} as const;

const path = (s: Shore, hold: number, label: string, keys: { u: number; at: At; look: At; fov: number }[]): Shot => ({
  kind: "path",
  hold,
  label,
  keys: keys.map((k) => ({ u: k.u, at: s.at(k.at), look: s.at(k.look), fov: k.fov })),
});

const PAMPELONNE: [number, number] = [43.2365, 6.6635];
const PORQUEROLLES: [number, number] = [43.0085, 6.234];
const ESTEREL: [number, number] = [43.4447, 6.925];
const ENVAU: [number, number] = [43.2042, 5.4982];
const HOSSEGOR: [number, number] = [43.6665, -1.444];
const CASSIS: [number, number] = [43.2008, 5.5475];
const PALOMBAGGIA: [number, number] = [41.5575, 9.329];
const RAZ: [number, number] = [48.0395, -4.7385];
const BIARRITZ: [number, number] = [43.4835, -1.5625];
const NICE: [number, number] = [43.6945, 7.266];
const CAVALIERE: [number, number] = [43.1525, 6.4291];
const JUILLET = "2026-07-10";

export const TAKES: Take[] = [
  {
    name: "aube",
    label: "the dawn, the eye skimming the swell",
    ...{ hold: 8, place: PAMPELONNE, day: JUILLET, sun: 2.5, rise: true, sky: "aube", swell: [0.7, 8], shafts: 160, before: 5 },
    shot: (s) => {
      const a = ((s.sun - s.sea) * Math.PI) / 180;
      const on = (d: number, h: number, from: At): At => [from[0] + d * Math.cos(a), from[1] + d * Math.sin(a), h];
      return path(s, 8, "aube", [
        { u: 0, at: [70, 0, 1.5], look: on(900, 12, [70, 0, 0]), fov: 42 },
        { u: 1, at: on(42, 3.2, [70, 0, 0]), look: on(900, 40, [112, 0, 0]), fov: 36 },
      ]);
    },
  },
  {
    name: "contrejour",
    label: "the helicopter comes out of the Sun",
    ...{ hold: 8, place: PAMPELONNE, day: JUILLET, sun: 4, rise: true, sky: "aube", swell: [0.7, 8], shafts: 160, before: 4 },
    heli: { kind: "ec130", sunward: true, at: [330, 0, 22], turn: 180, speed: 42 },
    shot: () => ({ kind: "flyby", lead: 10.6, side: 9, up: -17, fov: [20, 46], hold: 8, label: "contrejour" }),
  },
  {
    name: "esterel",
    label: "along the red rocks of the Estérel",
    ...{ hold: 9, place: ESTEREL, day: JUILLET, sun: 24, rise: true, sky: "beau", swell: [0.8, 7], before: 4 },
    heli: { kind: "ec130", at: [150, -160, 42], turn: 90, speed: 34 },
    shot: () => ({ kind: "track", side: [-26, -34], up: [3, 9], along: [-16, 22], fov: [48, 40], lag: 0.5, hold: 9, label: "esterel" }),
  },
  {
    name: "envau",
    label: "the calanque of En-Vau",
    ...{ hold: 9, place: ENVAU, day: JUILLET, sun: 38, rise: true, sky: "beau", swell: [0.6, 7], before: 4 },
    // (looked down on, past the mouth: the relief's dark slivers there and the trees afloat on the rim, against the sky, stay out of it)
    heli: { kind: "ec130", at: [285, -5, 52], turn: 184, speed: 13 },
    shot: () => ({ kind: "orbit", yaw: [-14, 12], pitch: [22, 33], dist: [30, 46], fov: [46, 52], hold: 9, label: "envau" }),
  },
  {
    name: "rouleaux",
    label: "the breakers",
    ...{ hold: 7, place: HOSSEGOR, day: JUILLET, sun: 14, sky: "beau", swell: [2, 12], before: 9 },
    shot: (s) =>
      path(s, 7, "rouleaux", [
        { u: 0, at: [-2, -12, 1.5], look: [60, 34, 1.4], fov: 44 },
        { u: 1, at: [14, 4, 2.1], look: [70, 60, 1.6], fov: 38 },
      ]),
  },
  {
    name: "zenith",
    label: "the beach from straight above, the helicopter's shadow on the foam",
    // (a small swell: from straight above, the breakers of a stronger one end in straight cuts)
    ...{ hold: 7, place: PALOMBAGGIA, day: JUILLET, sun: 58, rise: true, sky: "beau", swell: [0.35, 6], before: 6 },
    heli: { kind: "ec130", at: [16, -110, 38], turn: 90, speed: 21 },
    shot: () => ({ kind: "track", side: [2, 4], up: [70, 58], along: [6, 0], fov: [46, 50], lag: 0.4, hold: 7, label: "zenith" }),
  },
  {
    name: "voiliers",
    label: "sails off Porquerolles",
    ...{ hold: 8, place: PORQUEROLLES, day: JUILLET, sun: 26, sky: "beau", swell: [0.4, 6], before: 5 },
    // (in the hover behind the eye: the ships are drawn about the craft flown)
    heli: { kind: "ec130", at: [40, -330, 60], turn: 90, speed: 0 },
    boats: [
      { type: 36, len: 14, beam: 4.4, at: [170, 0, 0], turn: 80, speed: 3 },
      { type: 36, len: 12, beam: 3.9, at: [250, -70, 0], turn: 95, speed: 2.6 },
      { type: 36, len: 11, beam: 3.7, at: [330, 90, 0], turn: 70, speed: 2.8 },
    ],
    shot: (s) =>
      path(s, 8, "voiliers", [
        // (from ahead of it: its stern, seen near, is a white box)
        { u: 0, at: [137, 34, 9], look: [178, 12, 8], fov: 42 },
        { u: 0.5, at: [160, 76, 20], look: [178, 20, 4], fov: 44 },
        { u: 1, at: [205, 86, 34], look: [176, 24, 0], fov: 46 },
      ]),
  },
  {
    name: "porquerolles",
    label: "over the sails, the beach of Notre-Dame",
    ...{ hold: 8, place: PORQUEROLLES, day: JUILLET, sun: 30, sky: "beau", swell: [0.4, 6], before: 4 },
    heli: { kind: "ec130", at: [230, -210, 48], turn: 95, speed: 26, then: [[2.5, { turn: 122 }]] },
    boats: [
      { type: 36, len: 14, beam: 4.4, at: [205, 40, 0], turn: 80, speed: 3 },
      { type: 36, len: 12, beam: 3.9, at: [165, 150, 0], turn: 100, speed: 2.6 },
    ],
    shot: () => ({ kind: "orbit", yaw: [-42, 18], pitch: [30, 16], dist: [34, 44], fov: [50, 44], hold: 8, label: "porquerolles" }),
  },
  {
    name: "dessous",
    label: "under the surface, the light in rays; then up through it, the helicopter over the sails (Sam, 29 Dec 2026)",
    // (off Pampelonne: a floor of sand, shallow a long way out; Porquerolles has its meadow and its depth there, nothing but blue)
    ...{ hold: 12, place: PAMPELONNE, day: JUILLET, sun: 48, sky: "beau", swell: [0.5, 6], before: 5 },
    heli: { kind: "ec130", at: [112, -150, 25], turn: 97, speed: 24 },
    boats: [
      { type: 36, len: 14, beam: 4.4, at: [104, 52, 0], turn: 268, speed: 0.8 },
      { type: 36, len: 12, beam: 3.9, at: [70, 158, 0], turn: 280, speed: 2 },
    ],
    shot: (s) =>
      path(s, 7, "dessous", [
        { u: 0, at: [166, -30, -3.2], look: [134, 8, 0.8], fov: 60 },
        { u: 0.4, at: [161, -18, -0.15], look: [118, 26, 4], fov: 56 },
        { u: 0.58, at: [158, -12, 1.8], look: [112, 38, 7], fov: 53 },
        { u: 1, at: [150, 2, 9], look: [92, 74, 10], fov: 47 },
      ]),
  },
  {
    name: "canaille",
    label: "the ochre cliffs of the cap Canaille",
    ...{ hold: 9, place: CASSIS, day: JUILLET, sun: 20, sky: "beau", swell: [0.7, 7], before: 3, high: true },
    heli: { kind: "h145", at: [210, -330, 135], turn: 92, speed: 32 },
    shot: () => ({ kind: "track", side: [-58, -40], up: [-6, 16], along: [34, -30], fov: [54, 48], lag: 0.6, hold: 9, label: "canaille" }),
  },
  {
    name: "cockpit",
    label: "from the pilot's seat, the Estérel in the bubble",
    ...{ hold: 5, place: ESTEREL, day: JUILLET, sun: 27, rise: true, sky: "beau", swell: [0.6, 7], before: 3, high: true },
    heli: { kind: "ec130", at: [230, -340, 80], turn: 72, speed: 30, then: [[0.5, { turn: 90 }]] },
    shot: () => ({ kind: "cockpit", yaw: [20, 4], pitch: [-6, -9], fov: [68, 64], hold: 5, label: "cockpit" }),
  },
  {
    name: "biarritz",
    label: "the Grande Plage of Biarritz",
    ...{ hold: 8, place: BIARRITZ, day: JUILLET, sun: 30, sky: "beau", swell: [1.7, 11], before: 7 },
    heli: { kind: "ec130", at: [185, 40, 48], turn: -90, speed: 25 },
    shot: () => ({ kind: "orbit", yaw: [70, 16], pitch: [13, 18], dist: [36, 50], fov: [52, 48], hold: 8, label: "biarritz" }),
  },
  {
    name: "navire",
    label: "the Charles de Gaulle at dusk, the H145 beside it (the traffic's ferry, seen near, is a toy)",
    ...{ hold: 9, place: CAVALIERE, sea: 180, day: JUILLET, sun: 8, sky: "aube", swell: [1.2, 9], shafts: 150, before: 6 },
    heli: { kind: "h145", at: [872, -36, 45], turn: 90, speed: 13 },
    carrier: { kind: "cdg", at: [820, -100, 0], turn: 90, speed: 10 },
    shot: (s) =>
      path(s, 9, "navire", [
        { u: 0, at: [958, 118, 5], look: [812, -20, 26], fov: 50 },
        { u: 0.5, at: [946, 40, 13], look: [806, 10, 28], fov: 52 },
        { u: 1, at: [930, -70, 34], look: [760, 90, 26], fov: 54 },
      ]),
  },
  {
    name: "raz",
    label: "the pointe du Raz, the ocean and the shafts of light",
    ...{ hold: 9, place: RAZ, sea: 195, day: JUILLET, sun: 11, sky: "ocean", swell: [3, 13], shafts: 220, before: 8 },
    heli: { kind: "h145", at: [190, -300, 52], turn: 95, speed: 27 },
    shot: () => ({ kind: "orbit", yaw: [-34, 20], pitch: [5, 11], dist: [30, 44], fov: [54, 48], hold: 9, label: "raz" }),
  },
  {
    name: "nuages",
    label: "among the clouds, over the sea",
    ...{ hold: 9, place: PALOMBAGGIA, day: JUILLET, sun: 8, sky: "cumulus", swell: [0.6, 7], shafts: 200, before: 2, high: true },
    heli: { kind: "ec130", at: [2600, 0, 1750], turn: 60, speed: 48, then: [[2, { turn: 78 }]] },
    shot: () => ({ kind: "orbit", yaw: [-120, -40], pitch: [6, 13], dist: [30, 62], fov: [52, 46], hold: 9, label: "nuages" }),
  },
  {
    name: "souffle",
    label: "in the hover, its breath on the water",
    ...{ hold: 9, place: PAMPELONNE, day: JUILLET, sun: 6, rise: true, sky: "aube", swell: [0.4, 7], shafts: 140, before: 8 },
    heli: { kind: "ec130", at: [70, 0, 7], turn: 70, speed: 0 },
    shot: () => ({ kind: "orbit", yaw: [-150, -92], pitch: [3, 8], dist: [17, 22], fov: [54, 48], hold: 9, label: "souffle" }),
  },
  {
    name: "rayons",
    label: "the evening's rays over the sea",
    ...{ hold: 9, place: HOSSEGOR, day: JUILLET, sun: 9, sky: "rayons", swell: [1.4, 11], shafts: 240, before: 5 },
    heli: { kind: "ec130", at: [420, -190, 60], turn: 70, speed: 26 },
    shot: (s) =>
      path(s, 9, "rayons", [
        { u: 0, at: [-14, -40, 6], look: [900, -40, 150], fov: 58 },
        { u: 1, at: [22, -10, 16], look: [900, 60, 190], fov: 50 },
      ]),
  },
  {
    name: "fin",
    label: "it flies off into the Sun",
    ...{ hold: 11, place: HOSSEGOR, day: JUILLET, sun: 3.2, sky: "aube", swell: [1.1, 11], shafts: 200, before: 5 },
    heli: { kind: "ec130", sunward: true, at: [26, -3, 13], turn: 0, speed: 16, then: [[1, { ias: 38, alt: 60 }]] },
    shot: (s) => {
      const a = ((s.sun - s.sea) * Math.PI) / 180;
      return path(s, 11, "fin", [
        { u: 0, at: [-6, 0, 2.2], look: [120 * Math.cos(a), 120 * Math.sin(a), 16], fov: 50 },
        { u: 1, at: [-34, -4, 15], look: [500 * Math.cos(a), 500 * Math.sin(a), 46], fov: 38 },
      ]);
    },
  },
  {
    name: "nuit",
    label: "the blue hour, Nice and its lights in the water",
    ...{ hold: 9, place: NICE, day: JUILLET, ev: 0.6, sun: -8, sky: "aube", swell: [0.35, 6], before: 4 },
    heli: { kind: "h145", at: [150, 110, 34], turn: 92, speed: 20 },
    shot: (s) =>
      path(s, 9, "nuit", [
        { u: 0, at: [255, 190, 4.5], look: [0, 225, 20], fov: 50 },
        { u: 1, at: [225, 255, 13], look: [0, 310, 18], fov: 44 },
      ]),
  },
];

/** The near sea's own image at two sizes, side by side (Sam's choice for small machines, 31 Dec 2026 — docs/PLAN-MER-OPTIM.md): the same shot filmed once
 *  a size, no craft in it. `crest`: where a crest lies in the picture, its middle [0–1], shown larger. Not in the film. */
export const SIZE_TAKES: (Take & { crest: [number, number] })[] = [
  {
    name: "calme",
    label: "a calm sea, the Sun low",
    ...{ hold: 12, place: PAMPELONNE, day: JUILLET, sun: 7, rise: true, sky: "beau", swell: [0.6, 7], before: 8, crest: [0.5, 0.7] },
    shot: (s) => {
      const a = ((s.sun - s.sea) * Math.PI) / 180;
      const on = (d: number, h: number): At => [70 + d * Math.cos(a), d * Math.sin(a), h];
      return path(s, 12, "calme", [
        { u: 0, at: [70, 0, 2.6], look: on(60, 0), fov: 46 },
        { u: 1, at: on(24, 4), look: on(100, 0), fov: 46 },
      ]);
    },
  },
  {
    name: "grosse",
    label: "a heavy sea, its foam",
    ...{ hold: 12, place: HOSSEGOR, day: JUILLET, sun: 32, sky: "beau", swell: [2.6, 12], before: 9, crest: [0.5, 0.6] },
    shot: (s) =>
      path(s, 12, "grosse", [
        { u: 0, at: [4, -30, 5], look: [70, 40, 0.5], fov: 46 },
        { u: 1, at: [16, 0, 6], look: [80, 80, 0.5], fov: 46 },
      ]),
  },
  {
    name: "survol",
    label: "flying on along the beach",
    ...{ hold: 12, place: PAMPELONNE, day: JUILLET, sun: 38, rise: true, sky: "beau", swell: [0.8, 7], before: 8, crest: [0.6, 0.6] },
    shot: (s) =>
      path(s, 12, "survol", [
        { u: 0, at: [48, -110, 14], look: [26, -50, 0], fov: 52 },
        { u: 1, at: [48, 90, 14], look: [26, 150, 0], fov: 52 },
      ]),
  },
];

/** the two themes of the game's score it is cut on: their bar [s] (« New Worlds », 76 a minute; « Final Approach », 88) */
export const BAR = { jour: (4 * 60) / 76, soir: (4 * 60) / 88 } as const;
/** The film: its shots in order, how many bars each; the passage to the next (none: a cut on the bar). A theme's change goes through black.
 *  `surf`: how near the breaking water is heard, 0 to 1. `cap`: the place, said small. */
export const EDIT: {
  name: string;
  part: keyof typeof BAR;
  bars: number;
  fade?: boolean;
  /** the shot before going on, under another theme */
  on?: boolean;
  surf: number;
  cap?: [string, string];
  lift?: number;
}[] = [
  { name: "aube", part: "jour", bars: 3, fade: true, surf: 0.35 },
  { name: "contrejour", part: "jour", bars: 2, fade: true, surf: 0.3 },
  { name: "souffle", part: "jour", bars: 3, surf: 0.4, cap: ["Pampelonne", "Var, au lever du jour"] },
  { name: "esterel", part: "jour", bars: 3, surf: 0.35, cap: ["L'Estérel", "Côte d'Azur"] },
  { name: "envau", part: "jour", bars: 3, surf: 0.2, cap: ["Calanque d'En-Vau", "Marseille"] },
  { name: "zenith", part: "jour", bars: 2, surf: 0.45, cap: ["Palombaggia", "Corse"] },
  { name: "canaille", part: "jour", bars: 3, surf: 0.15, cap: ["Cap Canaille", "Cassis"] },
  { name: "cockpit", part: "jour", bars: 1.5, surf: 0 },
  { name: "biarritz", part: "jour", bars: 3, surf: 0.5, cap: ["Biarritz", "La Grande Plage"] },
  { name: "voiliers", part: "jour", bars: 2.5, surf: 0.3, cap: ["Porquerolles", "Îles d'Hyères"] },
  { name: "porquerolles", part: "jour", bars: 2, surf: 0.25 },
  { name: "rouleaux", part: "jour", bars: 2, surf: 1, cap: ["Hossegor", "Landes"] },
  { name: "dessous", part: "jour", bars: 1.5, surf: 0 },
  // (the evening's theme begins as the eye comes out of the water)
  { name: "dessous", part: "soir", bars: 2, on: true, fade: true, surf: 0.35 },
  { name: "navire", part: "soir", bars: 3, surf: 0.35, cap: ["Le Charles-de-Gaulle", "Au large de Cavalière, Var"] },
  { name: "raz", part: "soir", bars: 3, surf: 0.8, cap: ["Pointe du Raz", "Finistère"] },
  { name: "nuages", part: "soir", bars: 3, fade: true, surf: 0 },
  { name: "rayons", part: "soir", bars: 3, fade: true, surf: 0.6 },
  { name: "fin", part: "soir", bars: 4, fade: true, surf: 0.5 },
  { name: "nuit", part: "soir", bars: 3, surf: 0.25, lift: 1.5, cap: ["Nice", "La baie des Anges"] },
];
/** a passage's length, and what is left out of each shot's start: its light settling after the jump (soho-film-cut.ts) [frames] */
export const FADE_F = 18;
export const HEAD_F = 11;
/** how long a shot is on the cut, and filmed: its bars, its passages, its start left out, a little over [s] */
export const barsOf = (name: string) => EDIT.filter((x) => x.name === name).reduce((s, e) => s + e.bars * BAR[e.part], 0);
export const holdOf = (name: string) => Math.ceil((barsOf(name) + (FADE_F + HEAD_F + 4) / 24) * 24) / 24;

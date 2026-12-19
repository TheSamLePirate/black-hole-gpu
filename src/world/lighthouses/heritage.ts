// The heritage lighthouses (docs/PLAN-PHARES-AAA.md PH6; Sam, 19 Dec 2026: all ten proposed): each one's tower described from its
// sources, part by part (heritage-mesh.ts), in place of the generic tower made from the base's few words (tower.ts). Found by its
// Wikidata item — the base's `w`, stable across OSM's edits. Each part's figures say where they come from; a figure read on a
// photograph or proportioned is said estimated. Pure.

import type { Lighthouse } from "./tiles";
import type { RGB, TowerProfile } from "./tower";
import { type HeritageLantern, type HeritagePart, heritageMeshOf } from "./heritage-mesh";

/** A heritage lighthouse. */
export interface HeritageTower {
  /** its Wikidata item */
  qid: string;
  name: string;
  /** the year its tower was lit (the one drawn) */
  year: number;
  /** its foot's height over the sea [m] — a rock's, a reef's (null: the relief read under it) */
  footMsl: number | null;
  /** its whole height over the foot [m] (to the top of the lantern's roof, or the helideck's) */
  height: number;
  parts: HeritagePart[];
  lantern: HeritageLantern;
  /** where the figures come from */
  sources: string[];
}

export const HERITAGE_TOWERS: HeritageTower[] = [];

const byQid = new Map<string, HeritageTower>();
export function heritageIndex() {
  byQid.clear();
  for (const h of HERITAGE_TOWERS) byQid.set(h.qid, h);
}
heritageIndex();

/** The heritage tower of a lighthouse, if it is one. */
export function heritageOf(l: Lighthouse): HeritageTower | undefined {
  return l.rec.w ? byQid.get(l.rec.w) : undefined;
}

/** Its profile, as the generic towers' (the controller places it, its lamp at its lantern): `groundMsl` the relief read under it
 *  (used when the heritage tower does not say its foot). */
export function heritageProfile(H: HeritageTower, groundMsl: number | null): TowerProfile {
  const g = H.footMsl ?? Math.max(groundMsl ?? 0, 0);
  const L = H.lantern;
  return {
    kind: "tower",
    lanternAt: L.at,
    focal: g + L.at,
    r0: L.lr,
    r1: L.lr,
    sides: 24,
    shaftTop: L.floor,
    lr: L.lr,
    lh: L.lh,
    colours: [L.watch],
    pattern: "plain",
    bands: 1,
    roof: L.roof,
    height: H.height,
    heritage: H.qid,
    footprint: heritageFootprint(H),
  };
}

/** The radius its foot covers [m]: its widest part standing at the foot on its own axis (a crown, a plinth, a platform — not its reef,
 *  not a stump beside it). */
export function heritageFootprint(H: HeritageTower): number {
  let r = H.lantern.lr;
  for (const p of H.parts) {
    if (p.c) continue;
    if (p.k === "shaft" && Math.min(p.y0, p.y1) <= 1) r = Math.max(r, p.r0, p.r1);
    if (p.k === "disc" && p.y <= 1.5) r = Math.max(r, p.r);
  }
  return r;
}

/** Its mesh. */
export function heritageMesh(H: HeritageTower) {
  return heritageMeshOf(H.parts, H.lantern);
}

// —— the towers' data ——————————————————————————————————————————————————————————————————————————————————————————————————————
// (heights over the foot [m]; the radii a section's: round ½·Ø, octagonal its corner's (oct(width across flats)), square its
// corner's (sq(side)). « S » a figure from the sources listed with the tower, « est. » estimated: measured on the main photograph
// of its Wikipedia/Commons article against a known figure (±15 %) — docs/PLAN-PHARES-AAA.md §4, the research of 19 Dec 2026.)

/** an octagon's corner radius from its width across flats [m] */
const oct = (w: number) => w / 2 / Math.cos(Math.PI / 8);
/** a square's corner radius from its side [m] */
const sq = (side: number) => side / Math.SQRT2;

const C = {
  white: [0.92, 0.92, 0.9] as RGB,
  black: [0.09, 0.09, 0.09] as RGB,
  red: [0.72, 0.13, 0.1] as RGB,
  dark: [0.1, 0.1, 0.11] as RGB,
  /** Saintonge's white stone (Cordouan) */
  saintonge: [0.86, 0.82, 0.72] as RGB,
  /** a grey granite, a dark one (Kersanton), a light one (Cornwall's, aber Ildut's) */
  granite: [0.6, 0.6, 0.58] as RGB,
  kersanton: [0.4, 0.41, 0.42] as RGB,
  lightGranite: [0.76, 0.76, 0.74] as RGB,
  /** La Coruña's granite, honey-ochre */
  ochre: [0.72, 0.61, 0.44] as RGB,
  /** the rocks: a reef's, wet and weeded at its foot */
  rock: [0.3, 0.28, 0.25] as RGB,
  weed: [0.2, 0.21, 0.16] as RGB,
  rust: [0.45, 0.26, 0.16] as RGB,
  zinc: [0.32, 0.34, 0.35] as RGB,
  green: [0.14, 0.26, 0.18] as RGB,
};

/** windows up a shaft, one a row, turning by `step` each row: [y, r] pairs */
function column(rows: [number, number][], w: number, h: number, turn: number, step: number, col?: RGB): HeritagePart[] {
  return rows.map(([y, r], i) => ({ k: "windows", y, r, n: 1, w, h, turn: turn + i * step, ...(col ? { col } : {}) }) as HeritagePart);
}

/** a shaft's radius at y, linear between two of its sections */
const lerpR = (y: number, y0: number, r0: number, y1: number, r1: number) => r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);

HERITAGE_TOWERS.push(
  // —— Cordouan, Gironde estuary: Louis de Foix's Renaissance tower (1611) in its 41 m crown, raised by Teulère (1786–1789) ——
  {
    qid: "Q199234",
    name: "Phare de Cordouan",
    year: 1611,
    // (the reef plateau, uncovered at low water: the foot at the sea's mean level, est.)
    footMsl: 0,
    height: 67.5,
    parts: [
      { k: "rock", r: 27, top: 0, col: [0.42, 0.38, 0.3], seed: 1 },
      // (the crown: 41 m across S, its battered wall ~9 m high est., its court inside ~5 m up — 7 + 18 steps S)
      { k: "shaft", y0: 0, y1: 2.5, r0: 20.8, r1: 20.6, sides: 40, col: C.weed },
      { k: "shaft", y0: 2.5, y1: 9, r0: 20.6, r1: 19.6, sides: 40, col: [0.7, 0.66, 0.56] },
      { k: "disc", y: 9, r: 19.6, r0: 16.5, t: 0.4, sides: 40, col: [0.62, 0.58, 0.5] },
      { k: "shaft", y0: 9, y1: 5, r0: 16.5, r1: 16.5, sides: 40, col: [0.7, 0.66, 0.56] },
      { k: "disc", y: 5, r: 16.5, t: 0.2, sides: 40, col: [0.55, 0.52, 0.46] },
      // (the terrace at the tower's foot, its balustrade, est.)
      { k: "shaft", y0: 5, y1: 10.5, r0: 9, r1: 9, sides: 32, col: C.saintonge },
      { k: "disc", y: 10.5, r: 9.2, t: 0.4, sides: 32, col: C.saintonge },
      { k: "rail", y: 10.5, r: 9.1, posts: 32, col: C.saintonge },
      // (the Renaissance tower, 16 m across S: its ground floor's portal, the King's apartment and the chapel with their orders S)
      { k: "shaft", y0: 10.5, y1: 15, r0: 8, r1: 8, sides: 32, col: C.saintonge },
      { k: "windows", y: 12.6, r: 8, n: 1, w: 2.4, h: 3.6, turn: Math.PI / 2, col: [0.25, 0.22, 0.2] },
      { k: "disc", y: 15.4, r: 8.3, t: 0.4, sides: 32, col: C.saintonge },
      { k: "shaft", y0: 15.4, y1: 26, r0: 7.5, r1: 7, sides: 32, col: C.saintonge },
      { k: "columns", y0: 15.4, y1: 26, r: 7.45, n: 16, w: 0.45, col: [0.9, 0.87, 0.78], turn: Math.PI / 16 },
      { k: "windows", y: 18.5, r: 7.35, n: 8, w: 1.1, h: 2.4, col: [0.22, 0.24, 0.26] },
      { k: "windows", y: 23.5, r: 7.1, n: 8, w: 1.1, h: 2.4, turn: Math.PI / 8, col: [0.22, 0.24, 0.26] },
      // (the 2nd level's balcony, where Teulère razed it S: the first gallery)
      { k: "corbel", y: 26.6, rIn: 7, rOut: 8, h: 0.6, sides: 32, col: C.saintonge },
      { k: "disc", y: 27, r: 8, t: 0.4, sides: 32, col: C.saintonge },
      { k: "rail", y: 27, r: 7.9, posts: 32, col: C.saintonge },
      // (the Girondins' drum, est., its cornice and second gallery)
      { k: "shaft", y0: 27, y1: 32, r0: 6, r1: 5.8, sides: 32, col: C.saintonge },
      { k: "windows", y: 29.5, r: 5.95, n: 6, w: 0.9, h: 1.8, col: [0.22, 0.24, 0.26] },
      { k: "corbel", y: 32.5, rIn: 5.8, rOut: 6.6, h: 0.5, sides: 32, col: C.saintonge },
      { k: "rail", y: 32.5, r: 6.5, posts: 28 },
      // (Teulère's truncated cone S, to the third gallery, est. 11.5 → 6.5 m; its two staggered columns of windows, est.)
      { k: "shaft", y0: 32.5, y1: 58.5, r0: 5.8, r1: 3.25, sides: 32, col: C.saintonge },
      ...column(
        [37, 42, 47, 52, 56].map((y) => [y, lerpR(y, 32.5, 5.8, 58.5, 3.25)] as [number, number]),
        0.7,
        1.5,
        Math.PI / 2,
        Math.PI,
      ),
      ...column(
        [39.5, 44.5, 49.5, 54.5].map((y) => [y, lerpR(y, 32.5, 5.8, 58.5, 3.25)] as [number, number]),
        0.7,
        1.5,
        -Math.PI / 2 + 0.6,
        Math.PI,
      ),
      { k: "corbel", y: 59.5, rIn: 3.25, rOut: 4.1, h: 1, sides: 32, col: C.saintonge },
      { k: "disc", y: 59.5, r: 4.1, t: 0.2, sides: 32, col: C.saintonge },
      { k: "rail", y: 59.5, r: 4, posts: 24 },
    ],
    // (the lantern ~4–5 m across, dark grey S/est.; the focal 60 m over the highest tides S)
    lantern: { at: 61.8, lr: 2.2, lh: 3.2, roof: C.zinc, watch: C.saintonge, floor: 59.5, frame: C.zinc },
    sources: [
      "https://fr.wikipedia.org/wiki/Phare_de_Cordouan",
      "https://en.wikipedia.org/wiki/Cordouan_Lighthouse",
      "https://www.phare-de-cordouan.fr/uploads/Livret-visite_gros-caracteres.pdf",
      "https://www.afgc.asso.fr/app/uploads/2023/01/LePhareDeCordouan_AFGC.pdf",
    ],
  },
  // —— Ar-Men, Chaussée de Sein (1881): a cone of sandstone and granite on its rock, black below, white above ——
  {
    qid: "Q623540",
    name: "Phare d'Ar-Men",
    year: 1881,
    // (the rock 4.2 m over the lowest tides S: ~0.5 m over the sea's mean level, est.)
    footMsl: 0.5,
    height: 37,
    parts: [
      { k: "rock", r: 8, top: 0, col: C.rock, seed: 2 },
      // (the base, widened 1897–1902 S, its platform and rail (1921) S; ~12 × 10 m, est.)
      { k: "shaft", y0: 0, y1: 7.8, r0: 6, r1: 5.6, sides: 9, col: [0.36, 0.33, 0.3] },
      { k: "disc", y: 7.8, r: 5.8, t: 0.4, sides: 9, col: [0.5, 0.5, 0.48] },
      { k: "rail", y: 7.8, r: 5.6, posts: 18 },
      // (the two shelters at its foot, north-east and east S)
      { k: "house", at: [-3.3, 9, 3.3], h: [1.3, 1.2, 1.1], yaw: (3 * Math.PI) / 4, col: [0.85, 0.85, 0.82] },
      { k: "house", at: [-4.2, 9, 0], h: [1.1, 1.2, 1.3], yaw: Math.PI, col: [0.85, 0.85, 0.82] },
      // (the shaft: 6.80 m S tapering to ~4.90 m under the cornice (from the walls' thickness S); dark below ~39 % est., white above)
      { k: "shaft", y0: 7.8, y1: 17.6, r0: 3.3, r1: 2.95, sides: 28, col: [0.17, 0.16, 0.15] },
      { k: "shaft", y0: 17.6, y1: 20.3, r0: 2.95, r1: 2.86, sides: 28, col: C.white },
      { k: "shaft", y0: 20.3, y1: 20.6, r0: 2.86, r1: 2.85, sides: 28, col: C.black },
      { k: "shaft", y0: 20.6, y1: 22.6, r0: 2.85, r1: 2.78, sides: 28, col: C.white },
      { k: "shaft", y0: 22.6, y1: 22.9, r0: 2.78, r1: 2.77, sides: 28, col: C.black },
      { k: "shaft", y0: 22.9, y1: 31.9, r0: 2.77, r1: 2.45, sides: 28, col: C.white },
      ...column(
        [10, 14, 19, 25, 29].map((y) => [y, lerpR(y, 7.8, 3.3, 31.9, 2.45)] as [number, number]),
        0.6,
        1.1,
        Math.PI / 2,
        0,
      ),
      { k: "corbel", y: 32.3, rIn: 2.45, rOut: 3, h: 0.5, sides: 28, col: C.white },
      { k: "rail", y: 32.3, r: 2.95, posts: 18 },
      { k: "shaft", y0: 32.3, y1: 33.5, r0: 1.9, r1: 1.9, sides: 16, col: [0.55, 0.53, 0.5] },
    ],
    // (the lantern 3 m across, its zinc dome S, black S)
    lantern: { at: 34.6, lr: 1.5, lh: 2, roof: C.zinc, watch: [0.55, 0.53, 0.5], floor: 33.5 },
    sources: [
      "https://www.pop.culture.gouv.fr/notice/merimee/IA29000462",
      "https://fr.wikipedia.org/wiki/Phare_d%27Ar-Men",
      "https://ibiblio.org/lighthouse/frfnsw.htm",
      "https://www.planete-tp-plus.com/fr/IMG/pdf/Les_caracteristiques_d_Ar_Men_cle09a6a2.pdf",
    ],
  },
  // —— La Jument, Ouessant (1911): an octagon of granite on its ovoid base, its seventh storey corbelled, its lantern red ——
  {
    qid: "Q1809044",
    name: "Phare de la Jument",
    year: 1911,
    footMsl: 0,
    height: 47,
    parts: [
      { k: "rock", r: 9, top: 0, col: C.rock, seed: 3 },
      // (the ovoid base S, ~14 m est. — drawn round —, weeded at its foot; its platform and rail)
      { k: "shaft", y0: 0, y1: 3, r0: 7.2, r1: 7, sides: 14, col: C.weed },
      { k: "shaft", y0: 3, y1: 12, r0: 7, r1: 6.8, sides: 14, col: [0.42, 0.4, 0.36] },
      { k: "disc", y: 12, r: 7, t: 0.4, sides: 14, col: [0.5, 0.5, 0.48] },
      { k: "rail", y: 12, r: 6.9, posts: 24 },
      // (the octagon 8.50 m at its foot S, tapering to the sixth level (~7.2 m est.), then the corbelled seventh (~9.2 m est.))
      { k: "shaft", y0: 12, y1: 15.5, r0: oct(8.5), r1: oct(8.5), sides: 8, col: C.lightGranite },
      { k: "shaft", y0: 15.5, y1: 33, r0: oct(8.5), r1: oct(7.2), sides: 8, col: C.lightGranite },
      ...column(
        [17, 20.5, 24, 27.5, 31].map((y) => [y, lerpR(y, 15.5, 4.25, 33, 3.6)] as [number, number]),
        0.7,
        1.3,
        Math.PI / 2,
        0,
      ),
      { k: "corbel", y: 34, rIn: oct(7.2), rOut: oct(9.2), h: 1, sides: 8, col: C.granite },
      { k: "shaft", y0: 34, y1: 38, r0: oct(9.2), r1: oct(9.2), sides: 8, col: C.granite },
      { k: "windows", y: 36, r: 4.6, n: 4, w: 0.8, h: 1.4, turn: Math.PI / 4 },
      { k: "disc", y: 38.3, r: oct(9.6), t: 0.3, sides: 8, col: C.granite },
      { k: "rail", y: 38.3, r: 4.8, posts: 16 },
    ],
    // (the lantern 3.5 m across S, red with its dome S; its focal 42.65 m over the highest tides S (Mérimée))
    lantern: { at: 40.9, lr: 1.75, lh: 2.6, roof: C.red, watch: C.granite, floor: 38.3, frame: C.red },
    sources: [
      "https://www.culture.gouv.fr/Media/Regions/Drac-Bretagne/Files/Politique-et-actions-culturelles/CRMH/Protection-et-restauration-MH/Phares/Phare-de-la-Jument-29-Nord-Iroise",
      "https://fr.wikipedia.org/wiki/Phare_de_la_Jument",
      "https://pop.culture.gouv.fr/notice/merimee/IA29000453",
      "https://ibiblio.org/lighthouse/frfnsw.htm",
    ],
  },
  // —— Le Créac'h, Ouessant (1863): a smooth tapering tower in black and white bands, its 1938 lantern of two storeys ——
  {
    qid: "Q1272235",
    name: "Phare du Créac'h",
    year: 1863,
    // (on the island's ground: the relief read; its lights 50 m over it S, 70 m over the sea S)
    footMsl: null,
    height: 54.85,
    parts: [
      { k: "shaft", y0: -1.5, y1: 2, r0: 5.6, r1: 5.5, sides: 32, col: [0.45, 0.45, 0.46] },
      // (white, black, white, black, white, a moulding, black — from the foot, counted on the photograph est.; diameters est.)
      { k: "shaft", y0: 2, y1: 13, r0: 5, r1: 4.8, sides: 32, col: C.white },
      { k: "shaft", y0: 13, y1: 19.5, r0: 4.8, r1: 4.6, sides: 32, col: C.black },
      { k: "shaft", y0: 19.5, y1: 26, r0: 4.6, r1: 4.35, sides: 32, col: C.white },
      { k: "shaft", y0: 26, y1: 32.5, r0: 4.35, r1: 4.15, sides: 32, col: C.black },
      { k: "shaft", y0: 32.5, y1: 39, r0: 4.15, r1: 3.9, sides: 32, col: C.white },
      { k: "disc", y: 39.3, r: 4.05, t: 0.3, sides: 32, col: C.white },
      { k: "shaft", y0: 39.3, y1: 43, r0: 3.9, r1: 3.8, sides: 32, col: C.black },
      ...column(
        [8, 16, 23, 29, 36, 41].map((y) => [y, lerpR(y, 2, 5, 43, 3.8)] as [number, number]),
        0.7,
        1.4,
        Math.PI,
        0,
        [0.35, 0.35, 0.36],
      ),
      // (the console of corbels and plates S, the crown 9.32 m across S, its balustrade)
      { k: "corbel", y: 46.5, rIn: 3.8, rOut: 4.66, h: 3.5, sides: 32, col: [0.4, 0.4, 0.42] },
      { k: "disc", y: 46.5, r: 4.66, t: 0.4, sides: 32, col: [0.4, 0.4, 0.42] },
      { k: "rail", y: 46.5, r: 4.6, posts: 36 },
    ],
    // (the 1938 lantern, 5.50 m across inside, its optics on two levels S)
    lantern: { at: 50, lr: 3.05, lh: 5.4, roof: [0.3, 0.42, 0.36], watch: [0.4, 0.4, 0.42], floor: 46.5 },
    sources: [
      "https://fr.wikipedia.org/wiki/Phare_du_Cr%C3%A9ac%27h",
      "https://monumentum.fr/monument-historique/pa29000048/ouessant-phare-du-creach",
      "https://www.dirm.nord-atlantique-manche-ouest.developpement-durable.gouv.fr/IMG/pdf/historical_appendix_2__cle7551bd.pdf",
      "https://ibiblio.org/lighthouse/frfnsw.htm",
    ],
  },
  // —— Eckmühl, Penmarc'h (1897): a Kersanton octagon on its square base, its square corbelled crown with corner turrets ——
  // (Wikipedia's sections S sum to 66.33 m against Mérimée's 64.80 m: all ×0.977)
  {
    qid: "Q135225",
    name: "Phare d'Eckmühl",
    year: 1897,
    footMsl: null,
    height: 64.8,
    parts: (() => {
      const k = 0.977;
      const y = (v: number) => v * k;
      const corners: [number, number][] = [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ];
      return [
        { k: "shaft", y0: -1, y1: y(1), r0: sq(13), r1: sq(13), sides: 4, col: C.kersanton },
        { k: "shaft", y0: y(1), y1: y(10.43), r0: sq(12), r1: sq(11.5), sides: 4, col: C.kersanton },
        // (the door to the east S, three windows on the other faces S)
        { k: "windows", y: y(3), r: 5.75, n: 1, w: 1.3, h: 2.6, turn: Math.PI, col: [0.25, 0.2, 0.16] },
        { k: "windows", y: y(6), r: 5.75, n: 4, w: 0.9, h: 1.8 },
        { k: "shaft", y0: y(10.43), y1: y(13.39), r0: oct(11), r1: oct(10.2), sides: 8, col: C.kersanton },
        { k: "shaft", y0: y(13.39), y1: y(46.02), r0: oct(10.2), r1: oct(6.7), sides: 8, col: C.kersanton },
        // (six windows up the east face, five up the west S)
        ...column(
          [17, 22.5, 28, 33.5, 39, 44].map((v) => [y(v), lerpR(v, 13.39, 5.1, 46.02, 3.35)] as [number, number]),
          0.8,
          1.6,
          Math.PI,
          0,
        ),
        ...column(
          [19.5, 25, 30.5, 36, 41.5].map((v) => [y(v), lerpR(v, 13.39, 5.1, 46.02, 3.35)] as [number, number]),
          0.8,
          1.6,
          0,
          0,
        ),
        // (the square cornice corbelled on arches, its corner turrets, its first platform and balustrade S)
        { k: "corbel", y: y(48), rIn: sq(6.7), rOut: sq(9.3), h: y(1.98), sides: 4, col: C.kersanton },
        { k: "shaft", y0: y(48), y1: y(52.83), r0: sq(9.3), r1: sq(9.3), sides: 4, col: C.kersanton },
        ...corners.map(
          ([a, b]) =>
            ({
              k: "shaft",
              y0: y(47.5),
              y1: y(53.6),
              r0: 0.75,
              r1: 0.75,
              sides: 8,
              col: C.kersanton,
              c: [a * 4.65, b * 4.65],
            }) as HeritagePart,
        ),
        ...corners.map(
          ([a, b]) => ({ k: "dome", y: y(53.6), r: 0.75, h: 0.9, sides: 8, col: C.kersanton, c: [a * 4.65, b * 4.65] }) as HeritagePart,
        ),
        { k: "disc", y: y(53.1), r: sq(9.3), t: 0.3, sides: 4, col: C.kersanton },
        { k: "rail", y: y(53.1), r: 4.4, posts: 24, col: C.kersanton },
        // (the octagonal campanile, its second platform and balustrade of granite S)
        { k: "shaft", y0: y(53.1), y1: y(56.83), r0: oct(4.6), r1: oct(4.6), sides: 8, col: C.kersanton },
        { k: "disc", y: y(56.83), r: oct(5.6), t: 0.3, sides: 8, col: C.kersanton },
        { k: "rail", y: y(56.83), r: 2.7, posts: 16, col: C.kersanton },
      ] as HeritagePart[];
    })(),
    // (the lantern 4 m across, painted white S; 60 m over the sea S)
    lantern: { at: 57.7, lr: 2, lh: 4.2, roof: C.white, watch: C.kersanton, floor: 55.52, frame: C.white },
    sources: ["https://fr.wikipedia.org/wiki/Phare_d%27Eckm%C3%BChl", "https://pop.culture.gouv.fr/notice/merimee/IA29000465"],
  },
  // —— The Tower of Hercules, La Coruña: a Roman tower clad by Giannini (1788–1791), its ramp drawn on its faces ——
  {
    qid: "Q245151",
    name: "Torre de Hércules",
    year: 1791,
    // (its platform's top 57 m over the sea S)
    footMsl: 57,
    height: 55,
    parts: [
      // (the 19th-century platform, 32.40 m across S, its retaining wall ~4 m est.)
      { k: "shaft", y0: -5, y1: 0, r0: oct(32.4), r1: oct(32.4), sides: 8, col: [0.74, 0.68, 0.56] },
      { k: "disc", y: 0, r: oct(32.4), t: 0.2, sides: 8, col: [0.62, 0.6, 0.55] },
      { k: "rail", y: 0, r: 16.9, posts: 48 },
      // (the square body, 11.75 m a side and 34.4 m high S, its main face north-east S: corners north, west, south, east)
      { k: "shaft", y0: 0, y1: 34.4, r0: sq(11.75), r1: sq(11.75), sides: 4, col: C.ochre, turn: 0 },
      // (the projecting helical band, ~4.5 turns est., the sense not known)
      { k: "ramp", y0: 1, y1: 33, rc: sq(11.75), turn: 0, turns: 4.5, w: 0.9, col: [0.8, 0.7, 0.52] },
      ...[6.5, 13.5, 20.5, 27.5].map(
        (yy) => ({ k: "windows", y: yy, r: 5.9, n: 4, w: 1, h: 2, turn: Math.PI / 4, col: [0.2, 0.18, 0.15] }) as HeritagePart,
      ),
      { k: "disc", y: 35.2, r: sq(12.6), t: 0.8, sides: 4, col: C.ochre, turn: 0 },
      // (the first octagonal body (the Giannini room) est., its cornice; the second (the old lantern walled up) est.)
      { k: "shaft", y0: 35.2, y1: 44.8, r0: oct(10), r1: oct(8.5), sides: 8, col: C.ochre },
      { k: "disc", y: 45.1, r: oct(9.2), t: 0.4, sides: 8, col: C.ochre },
      { k: "shaft", y0: 45.1, y1: 50.2, r0: oct(6.5), r1: oct(6.5), sides: 8, col: C.ochre },
      { k: "windows", y: 47.6, r: 3.25, n: 8, w: 0.7, h: 1.3, col: [0.2, 0.18, 0.15] },
      { k: "disc", y: 50.4, r: oct(7.3), t: 0.3, sides: 8, col: C.ochre },
      { k: "rail", y: 50.4, r: 3.8, posts: 20 },
      // (the stair turret and its spire, on the second body's side, observed)
      { k: "shaft", y0: 45.1, y1: 52, r0: 0.75, r1: 0.75, sides: 12, col: C.ochre, c: [-3.4, -1.4] },
      { k: "shaft", y0: 52, y1: 55, r0: 0.85, r1: 0.04, sides: 12, col: C.ochre, c: [-3.4, -1.4] },
    ],
    // (the modern lantern, est.; its light 106 m over the sea S)
    lantern: { at: 52, lr: 1.75, lh: 2.4, roof: [0.36, 0.46, 0.42], watch: C.ochre, floor: 50.4 },
    sources: [
      "https://www.coruna.gal/the-tower/en/discover-the-tower/curiosities-of-the-tower",
      "https://en.wikipedia.org/wiki/Tower_of_Hercules",
      "https://www.mdpi.com/2075-5309/13/5/1219/htm",
      "https://ciav.torredeherculesacoruna.com/en/construction-methods",
    ],
  },
  // —— Bell Rock, off Arbroath (1810): Robert Stevenson's concave tower, from his own figures (Account, 1824) ——
  {
    qid: "Q2305375",
    name: "Bell Rock Lighthouse",
    year: 1810,
    // (the rock 9–10 ft under the high spring tides S: about the low water, ~1 m under the mean level, est.)
    footMsl: -1,
    height: 35.3,
    parts: [
      { k: "rock", r: 13, top: 0, col: C.rock, seed: 7 },
      // (diameters over the walls at the floors S: 42 ft at the foot, 19 ft 8 in at the door (32 ft 8 in), … 13 ft 6 in at the
      // lantern's floor (97 ft 9 in); granite-faced to the door, brown, then white)
      { k: "shaft", y0: 0, y1: 9.96, r0: 6.4, r1: 2.995, sides: 32, col: [0.46, 0.33, 0.22], curve: 2 },
      { k: "shaft", y0: 9.96, y1: 14, r0: 2.995, r1: 2.745, sides: 32, col: C.white },
      { k: "shaft", y0: 14, y1: 17.02, r0: 2.745, r1: 2.565, sides: 32, col: C.white },
      { k: "shaft", y0: 17.02, y1: 20.02, r0: 2.565, r1: 2.44, sides: 32, col: C.white },
      { k: "shaft", y0: 20.02, y1: 23.06, r0: 2.44, r1: 2.36, sides: 32, col: C.white },
      { k: "shaft", y0: 23.06, y1: 26.19, r0: 2.36, r1: 2.285, sides: 32, col: C.white },
      { k: "shaft", y0: 26.19, y1: 29, r0: 2.285, r1: 2.1, sides: 32, col: C.white },
      { k: "windows", y: 10.9, r: 2.97, n: 1, w: 0.8, h: 1.8, turn: Math.PI / 2, col: [0.3, 0.22, 0.14] },
      ...column(
        [
          [15.5, 2.67],
          [18.5, 2.5],
          [21.5, 2.4],
          [24.6, 2.32],
          [27.6, 2.2],
        ],
        0.55,
        1.1,
        Math.PI / 2 + 0.5,
        -1,
      ),
      // (the cornice, the balcony and its rail at the lantern room's floor S; its parapet, octagonal outside, 6 ft S)
      { k: "corbel", y: 29.79, rIn: 2.1, rOut: 2.9, h: 0.8, sides: 32, col: C.white },
      { k: "disc", y: 29.79, r: 2.9, t: 0.2, sides: 32, col: C.white },
      { k: "rail", y: 29.79, r: 2.85, posts: 20 },
      { k: "shaft", y0: 29.79, y1: 31.62, r0: oct(4.11), r1: oct(4.11), sides: 8, col: C.white },
    ],
    // (the cast-iron lantern, black S, ~3.6 m across est.; its focal 28 m over high water S)
    lantern: { at: 32.95, lr: 1.8, lh: 2.6, roof: C.dark, watch: C.white, floor: 31.62 },
    sources: [
      "https://www.gutenberg.org/cache/epub/48414/pg48414.txt",
      "https://en.wikipedia.org/wiki/Bell_Rock_Lighthouse",
      "https://ibiblio.org/lighthouse/scte.htm",
    ],
  },
  // —— Fastnet, off Cork (1904): 89 courses of Cornish granite dovetailed on the rock's west ledge; the 1854 tower's stump above ——
  {
    qid: "Q3067133",
    name: "Fastnet Lighthouse",
    year: 1904,
    // (its first course 150 mm under high water S: ~1.7 m over the mean level, est.)
    footMsl: 1.7,
    height: 54,
    parts: [
      { k: "rock", r: 11, top: 0, col: C.rock, seed: 8 },
      // (the rock's crest to the east, ~30 m over low water S, the 1854 tower's cast-iron stump on it est.)
      { k: "rock", r: 17, top: 24, col: C.rock, seed: 9, c: [-20, 3] },
      { k: "shaft", y0: 23.5, y1: 28, r0: 3.3, r1: 3.2, sides: 16, col: C.rust, c: [-20, 3] },
      { k: "disc", y: 28.2, r: 3.4, t: 0.3, sides: 16, col: C.rust, c: [-20, 3] },
      // (the base 16 m across S in steps observed, its concave sweep to the entrance 18 m over high water S, est. 9 m across)
      { k: "shaft", y0: 0, y1: 1, r0: 8.3, r1: 8.3, sides: 40, col: [0.3, 0.3, 0.29] },
      { k: "disc", y: 1, r: 8.3, r0: 8.15, t: 0, sides: 40, col: [0.3, 0.3, 0.29] },
      { k: "shaft", y0: 1, y1: 2, r0: 8.15, r1: 8.15, sides: 40, col: [0.36, 0.36, 0.35] },
      { k: "disc", y: 2, r: 8.15, r0: 8, t: 0, sides: 40, col: [0.36, 0.36, 0.35] },
      { k: "shaft", y0: 2, y1: 3, r0: 8, r1: 8, sides: 40, col: [0.45, 0.45, 0.44] },
      { k: "shaft", y0: 3, y1: 18, r0: 8, r1: 4.5, sides: 40, col: C.granite, curve: 2.2 },
      { k: "shaft", y0: 18, y1: 44, r0: 4.5, r1: 3.5, sides: 40, col: [0.84, 0.84, 0.82] },
      { k: "windows", y: 19.4, r: 4.47, n: 1, w: 0.9, h: 2, turn: 0, col: C.green },
      ...column(
        [
          [23, 4.37],
          [27.5, 4.2],
          [32, 4.02],
          [36.5, 3.85],
          [41, 3.66],
        ],
        0.75,
        1.1,
        0.4,
        -0.8,
        C.green,
      ),
      // (the double gallery under the lantern S: the cornice's, then the service room's)
      { k: "corbel", y: 45, rIn: 3.5, rOut: 4.25, h: 1, sides: 40, col: C.white },
      { k: "disc", y: 45, r: 4.25, t: 0.2, sides: 40, col: C.white },
      { k: "rail", y: 45, r: 4.2, posts: 28, col: C.white },
      { k: "shaft", y0: 45, y1: 48.2, r0: 3.25, r1: 3.25, sides: 32, col: C.white },
      { k: "disc", y: 48.5, r: 3.6, t: 0.3, sides: 32, col: C.white },
      { k: "rail", y: 48.5, r: 3.55, posts: 24, col: C.white },
    ],
    // (Chance's lantern, its helical astragals, est. 5 m across; its focal 49 m over high water S)
    lantern: { at: 50.6, lr: 2.5, lh: 3.6, roof: C.white, watch: C.white, floor: 48.5 },
    sources: [
      "https://en.wikipedia.org/wiki/Fastnet_Rock",
      "https://www.irishlights.ie/tourism/our-lighthouses/fastnet.aspx",
      "https://ibiblio.org/lighthouse/irlsw.htm",
      "https://www.buildingsofireland.ie/buildings-search/building/20915315/fastnet-lighthouse-lissamona-clear-island-cork",
    ],
  },
  // —— Eddystone, off Plymouth: Douglass's tower (1882) on its cylindrical plinth, its helideck (1980) over the lantern;
  //    Smeaton's stump 40 yards to the north-north-west ——
  {
    qid: "Q546122",
    name: "Eddystone Lighthouse",
    year: 1882,
    // (its focal 41 m over mean high water S, the lantern's floor 138 ft over the rock S: the rock ~1.4 m under the mean level, est.)
    footMsl: -1.4,
    height: 50.5,
    parts: [
      { k: "rock", r: 12, top: 0, col: C.rock, seed: 10 },
      // (the plinth 44 ft across, 22 ft high S, the 4 ft 3 in platform about the tower S)
      { k: "shaft", y0: 0, y1: 6.71, r0: 6.705, r1: 6.705, sides: 40, col: [0.34, 0.35, 0.36] },
      { k: "disc", y: 6.71, r: 6.705, r0: 5.41, t: 0.1, sides: 40, col: [0.4, 0.41, 0.42] },
      // (the concave elliptic frustum S: 35 ft 6 in at its start, 18 ft 6 in under the cornice S; the granite unpainted S)
      { k: "shaft", y0: 6.71, y1: 41.3, r0: 5.41, r1: 2.82, sides: 40, col: C.granite, curve: 1.6 },
      ...column(
        [10.5, 14.5, 18.5, 22.5, 26.5, 30.5, 34.5, 38.5].map((y) => {
          const u = (y - 6.71) / (41.3 - 6.71);
          return [y, 2.82 + (5.41 - 2.82) * (1 - u) ** 1.6] as [number, number];
        }),
        0.6,
        1,
        Math.PI / 2,
        0.9,
      ),
      { k: "corbel", y: 42.06, rIn: 2.82, rOut: 3.5, h: 0.76, sides: 40, col: C.granite },
      { k: "disc", y: 42.06, r: 3.5, t: 0.2, sides: 40, col: C.granite },
      { k: "rail", y: 42.06, r: 3.45, posts: 24, col: C.red },
      // (the helideck over the lantern, red S, ~8 m across est.)
      { k: "deck", y: 48.6, y0: 46.1, r: 4, legs: 6, col: C.red },
      // (Smeaton's stump: 26 ft across at its foot S, ~5.5 m left est., on a higher rock)
      { k: "rock", r: 7, top: 2, col: C.rock, seed: 11, c: [14.2, 34.2] },
      { k: "shaft", y0: 2, y1: 7.5, r0: 3.95, r1: 3.6, sides: 28, col: C.granite, c: [14.2, 34.2] },
      { k: "disc", y: 7.5, r: 3.6, t: 0.2, sides: 28, col: [0.5, 0.5, 0.49], c: [14.2, 34.2] },
    ],
    // (the lantern 16 ft 6 in high, 14 ft across S, red S)
    lantern: { at: 44.6, lr: 2.13, lh: 3.6, roof: C.red, watch: C.granite, floor: 42.06, frame: C.red },
    sources: [
      "https://en.wikipedia.org/wiki/Eddystone_Lighthouse",
      "https://trinityhouse.co.uk/lighthouses-and-lightvessels/eddystone-lighthouse",
      "https://lifeboatmagazinearchive.rnli.org/volume/11/125/the-new-eddystone-lighthouse",
      "https://en.wikisource.org/wiki/1911_Encyclop%C3%A6dia_Britannica/Lighthouse",
      "https://en.wikipedia.org/wiki/Smeaton%27s_Tower",
    ],
  },
  // —— Hook Head, Wexford: the medieval tower (13 m across, three vaulted storeys) and Reading's turret, white with two black
  //    bands since 1933 ——
  {
    qid: "Q5897891",
    name: "Hook Head Lighthouse",
    // (the base's year (OpenStreetMap / Wikidata))
    year: 1300,
    footMsl: null,
    height: 35,
    parts: [
      // (its battered base S, the lower stage 13 m across S, its two black bands est. — the upper one crowning it, observed)
      { k: "shaft", y0: -1.5, y1: 1.5, r0: 6.9, r1: 6.5, sides: 36, col: C.white },
      { k: "shaft", y0: 1.5, y1: 7, r0: 6.5, r1: 6.5, sides: 36, col: C.white },
      { k: "shaft", y0: 7, y1: 12.6, r0: 6.5, r1: 6.48, sides: 36, col: C.black },
      { k: "shaft", y0: 12.6, y1: 18, r0: 6.48, r1: 6.45, sides: 36, col: C.white },
      { k: "shaft", y0: 18, y1: 23.5, r0: 6.45, r1: 6.4, sides: 36, col: C.black },
      { k: "disc", y: 24, r: 6.45, r0: 3, t: 0.5, sides: 36, col: [0.3, 0.3, 0.3] },
      { k: "rail", y: 24, r: 6.35, posts: 40 },
      { k: "windows", y: 4, r: 6.5, n: 3, w: 0.35, h: 1.2, turn: 0.4, col: [0.15, 0.15, 0.15] },
      { k: "windows", y: 9.5, r: 6.49, n: 2, w: 0.9, h: 1.6, turn: 1.2, col: [0.3, 0.3, 0.3] },
      { k: "windows", y: 15, r: 6.47, n: 3, w: 0.35, h: 1.2, turn: 2, col: [0.15, 0.15, 0.15] },
      // (Reading's turret, 6 m across S, white; its gallery with a red rail S)
      { k: "shaft", y0: 24, y1: 29, r0: 3, r1: 3, sides: 28, col: C.white },
      { k: "corbel", y: 29.5, rIn: 3, rOut: 3.5, h: 0.5, sides: 28, col: C.white },
      { k: "disc", y: 29.5, r: 3.5, t: 0.15, sides: 28, col: C.white },
      { k: "rail", y: 29.5, r: 3.45, posts: 22, col: C.red },
    ],
    // (the 1864 lantern, white S, ~3.7 m across est.; its focal 46 m over high water S)
    lantern: { at: 31.6, lr: 1.85, lh: 2.6, roof: C.white, watch: C.white, floor: 29.5, frame: C.white },
    sources: [
      "https://www.irishlights.ie/tourism/our-lighthouses/hook-head.aspx",
      "https://en.wikipedia.org/wiki/Hook_Lighthouse",
      "https://www.ibiblio.org/lighthouse/irle.htm",
      "https://www.buildingsofireland.ie/buildings-search/building/15705414/hook-head-lighthouse-churchtown-shel-by-wexford",
    ],
  },
);
heritageIndex();

// « SOHO — trente et un ans face au Soleil » (Sam, 29 Dec 2026: « le film documentaire parfait sur SOHO […] toute l'histoire […] qui nous
// immerge dans le jeu et dans la vie de SOHO »), written once: its shots — when, from where, what is said, what is named — read by the voice
// (soho-film-voice.ts), the filming (promo-soho.e2e.test.ts) and the cut (soho-film-cut.ts). Its cameras are the visit's own grammar
// (src/soho/chapters.ts Cam, Frame): the probe where JPL Horizons has it, at the date said. Sources of every figure: docs/PLAN-SOHO-AAA.md §2, and
// for what the visit does not say: the proposal of November 1982, Toulouse, 1 August 1995 (ESA Bulletin 84, Domingo et al.); fourteen European
// countries (ESA, SOHO overview); the hundred and sixty of the recovery team, +100 °C to −120 °C, the twelve switched on again (ESA Bulletin 97).
import type { Cam, Frame, Shot as VisitShot } from "../../src/soho/chapters";
import type { SohoPart } from "../../src/soho/parts";

/** a sequence of SOHO's own pictures over the Sun (soho-film-images.ts): from a share of it to another over the shot */
export interface Pics {
  set: string;
  /** the shot's shares it plays over (0 … 1), the pictures' shares it goes through (0 … 1) */
  over?: [number, number];
  through?: [number, number];
  /** "cut": each held then replaced; "blend": one melted into the next */
  join?: "cut" | "blend";
  /** its share of the shot to come in and go out [s] */
  fade?: [number, number];
  /** drawn within this radius alone, feathered [share of its half side] (C2 in C3, the disc in C2) */
  within?: number;
  /** the hole left in its middle [share of its half side] */
  name: string;
  heat?: string;
}
export interface FilmShot {
  id: string;
  /** its least length [s]: longer when its words are */
  d: number;
  at: string;
  to?: string;
  frame: Frame | "earth" | "ranger";
  from?: Cam;
  end?: Cam;
  /** how the eye goes: a glide at an even pace with soft ends (the default), "ease" (the visit's own), "still" */
  move?: "glide" | "ease" | "still";
  /** the exposure over the frame's own [EV] */
  ev?: number;
  /** the exposure held [EV], or from one to another — none said: the Sun's on the probe (14.2) about it, the light meter's elsewhere */
  lock?: number | [from: number, to: number, begins?: number, ends?: number];
  /** the shadows opened at the cut: how many times brighter (a dark cabin) */
  lift?: number;
  /** the lens's own reflections (the Sun in the frame, or by it) */
  flare?: boolean;
  fill?: number;
  /** how many times brighter the stars behind the probe (3000; before the Earth, before the night: 1) */
  stars?: number;
  /** the Earth's clouds, a share of its map's (1): under the parking orbit, by night, they came out as hard spots */
  clouds?: number;
  shown?: SohoPart[];
  explode?: [number, number];
  path?: VisitShot["path"];
  data?: VisitShot["data"];
  pics?: Pics[];
  /** what of the visit's page is kept: the instruments' names, its way, its figures, the pictures' name */
  labels?: boolean;
  /** ("earth") the free camera's keys, the scene's settings */
  keys?: { u: number; at: [number, number, number]; look?: [number, number, number]; heading?: number; pitch?: number; fov: number }[];
  scene?: Record<string, unknown>;
  /** the words: when from the shot's start [s], what */
  say?: [number, string][];
  /** after the last word [s] */
  rest?: number;
  /** the caption: its title, its line; when [s] */
  cap?: [string, string];
  capIn?: number;
  /** the passage to the next: a cross-fade, a dip to black, a cut */
  next?: "fade" | "fadeblack" | "cut";
}
export interface FilmChapter {
  id: string;
  /** its card, in the picture's lower left as it opens */
  title?: string;
  shots: FilmShot[];
}

const P0: [number, number, number] = [0.35, 0, 0];
const cam = (look: Cam["look"], az: number, el: number, dist: number, fov = 40): Cam => ({ look, az, el, dist, fov });
/** a turn about a part: from (az, el, dist) by (daz, del), drawn in by k */
const about = (look: Cam["look"], az: number, el: number, dist: number, daz: number, del: number, k: number, fov = 38) => ({
  from: cam(look, az, el, dist, fov),
  end: cam(look, az + daz, el + del, dist * k, fov),
});
const EYE = (a: number, b = a) => ({ from: cam([0, 0, 0], 0, 0, 0, a), end: cam([0, 0, 0], 0, 0, 0, b) });
/** an ordinary day of its best years, upright */
const OBS = "2002-03-15T12:00:00Z";
const T0 = "1995-12-02T08:08:";

export const FILM: FilmChapter[] = [
  {
    id: "prologue",
    shots: [
      {
        id: "eclipse",
        d: 15,
        at: "2026-12-28T12:00:00Z",
        frame: "still",
        from: cam([0, 0, 0], 40, -89.7, 118, 8.5),
        end: cam([0, 0, 0], 47, -87.9, 104, 8.5),
        ev: 0,
        say: [[4, "En ce moment même, à un million et demi de kilomètres d'ici, une machine regarde le Soleil."]],
      },
      {
        id: "visage",
        d: 12,
        at: "2026-12-28T12:10:00Z",
        frame: "probe",
        ...about(P0, 62, -8, 7.4, 34, 30, 0.9, 40),
        say: [[1.2, "Elle ne connaît ni la nuit, ni le vent, ni le repos. Elle a été perdue, gelée, puis retrouvée."]],
      },
      {
        id: "deux-ans",
        d: 13,
        at: "2026-12-28T12:20:00Z",
        frame: "still",
        from: cam([0, 0, 0], 118, 12, 16, 40),
        end: cam([0, 0, 0], 164, -66, 40, 42),
        say: [[1, "On l'avait construite pour deux ans. C'était il y a trente et un ans."]],
        rest: 6.5,
        next: "fadeblack",
      },
    ],
  },
  {
    id: "naissance",
    title: "I — LA NAISSANCE",
    shots: [
      {
        id: "toulouse",
        d: 12.8,
        at: "2026-06-19T18:35:00Z",
        ev: 0.7,
        frame: "earth",
        keys: [
          { u: 0, at: [43.578, 1.392, 900], look: [43.6005, 1.4405, 160], fov: 44 },
          { u: 0.5, at: [43.5865, 1.4205, 560], look: [43.603, 1.446, 160], fov: 42 },
          { u: 1, at: [43.5935, 1.4375, 330], look: [43.6045, 1.4445, 150], fov: 42 },
        ],
        say: [
          [
            0.8,
            "Son histoire commence sur Terre. En novembre 1982, des scientifiques proposent à l'Europe un nouvel observatoire du Soleil. Treize ans vont passer.",
          ],
        ],
        cap: ["TOULOUSE", "C'est ici que la sonde a été assemblée"],
        capIn: 3,
      },
      {
        id: "assemblage",
        d: 20,
        at: OBS,
        frame: "probe",
        from: cam([1.7, 0, 0], 214, 14, 15.5, 44),
        end: cam([0.7, 0, 0], 330, 26, 10.5, 42),
        explode: [1, 0.55],
        labels: true,
        say: [
          [
            0.6,
            "Quatorze pays d'Europe fabriquent ses pièces, et tout se rejoint ici, à Toulouse. En bas, l'énergie, les ordinateurs, le carburant, la radio. Au-dessus, douze instruments, venus de trente-neuf instituts et de quinze pays.",
          ],
        ],
      },
      {
        id: "entiere",
        d: 13,
        at: OBS,
        frame: "probe",
        from: cam([0.7, 0, 0], 330, 26, 10.5, 42),
        end: cam([0.4, 0, 0], 398, 34, 8.6, 42),
        explode: [0.55, 0],
        say: [
          [
            1,
            "Quatre mètres trente de haut. Mille huit cent cinquante kilogrammes. Un côté regardera toujours le Soleil. L'autre ne le verra jamais.",
          ],
        ],
      },
      {
        id: "questions",
        d: 14,
        at: OBS,
        frame: "probe",
        from: cam([0.9, 0, 0], 20, 62, 6.4, 40),
        end: cam([1.2, 0, 0], 66, 48, 5.2, 40),
        say: [
          [
            0.6,
            "Trois questions les réunissent. Qu'y a-t-il à l'intérieur du Soleil ? Pourquoi son atmosphère est-elle plus chaude que sa surface ? Et d'où vient le vent qu'il souffle sur nous ?",
          ],
        ],
        next: "fadeblack",
      },
    ],
  },
  {
    id: "lancement",
    title: "II — LE DÉPART",
    shots: [
      {
        id: "pas",
        d: 17,
        at: "1995-12-02T08:05:40Z",
        frame: "pad",
        from: cam([2, -3, 17], 214, 7, 150, 44),
        end: cam([1, -3, 19], 188, 2, 92, 44),
        say: [
          [
            1.6,
            "Le premier août 1995, elle quitte Toulouse pour la Floride. Quatre mois plus tard, à trois heures du matin, elle attend au sommet d'une fusée Atlas.",
          ],
        ],
        cap: ["CAP CANAVERAL, PAS DE TIR 36B", "Floride — 2 décembre 1995, 3 h 08 du matin"],
        capIn: 4.6,
      },
      {
        id: "coiffe",
        d: 11,
        at: "1995-12-02T08:06:30Z",
        frame: "pad",
        from: cam([0, -1, 33], 200, -8, 40, 42),
        end: cam([0, 0, 41], 183, -4, 22, 42),
        say: [[0.8, "Sous cette coiffe, treize ans de travail. En dessous, plus de deux cents tonnes de carburant."]],
      },
      {
        id: "allumage",
        d: 12.36,
        at: "1995-12-02T08:07:49.500Z",
        frame: "pad",
        from: cam([0, 0, 7], 201, 1, 46, 42),
        end: cam([0, 1, 9], 196, 1, 50, 44),
        next: "cut",
      },
      {
        id: "envol",
        d: 11,
        at: `${T0}01.860Z`,
        frame: "pad",
        from: { ...cam([0, 0, 30], 180, 0, 100, 52), eye: [-118, -16, -3], track: -12 },
        end: { ...cam([0, 0, 30], 180, 0, 100, 30), eye: [-118, -16, -3], track: -20 },
        next: "cut",
      },
      {
        id: "large",
        d: 15,
        at: `${T0}12.860Z`,
        frame: "pad",
        from: { ...cam([0, 0, 30], 0, 0, 100, 40), eye: [1450, 420, -3], track: -150 },
        end: { ...cam([0, 0, 30], 0, 0, 100, 26), eye: [1450, 420, -3], track: -40 },
        say: [[6.4, "Vu du large, le grondement arrive quatre secondes après la lumière."]],
        cap: ["DÉCOLLAGE", "Atlas IIAS, vol AC-121"],
        capIn: 1,
      },
      {
        id: "castor",
        d: 12,
        at: "1995-12-02T08:09:11Z",
        lock: 18.6,
        stars: 1,
        frame: "probe",
        from: cam([-28, 0, 0], 52, 4, 84, 46),
        end: cam([-34, 0, 0], 34, -12, 104, 46),
        say: [[1, "Soixante-quinze secondes, douze kilomètres. Deux propulseurs sont vides. La fusée s'en débarrasse."]],
        next: "cut",
      },
      {
        id: "bloc",
        d: 12,
        at: "1995-12-02T08:10:44Z",
        lock: [21, 30.2, 0.6, 0.7],
        stars: 1,
        frame: "probe",
        from: cam([-24, 0, 0], 72, 14, 84, 46),
        end: cam([-36, 0, 0], 100, 4, 104, 46),
        say: [[0.8, "Soixante et onze kilomètres. Presque vide, elle encaisse cinq fois son poids. Le bloc des moteurs latéraux s'en va."]],
        next: "cut",
      },
      {
        id: "ouverture",
        d: 14,
        at: "1995-12-02T08:11:37Z",
        lock: 29.5,
        stars: 1,
        frame: "probe",
        from: cam([-3, 0, 0], 8, 14, 26, 46),
        end: cam([0, 0, 0], 34, 22, 30, 46),
        say: [
          [
            0.8,
            "À cent dix kilomètres, il n'y a plus d'air contre lequel se protéger. La coiffe s'ouvre. Pour la première fois, SOHO est dans l'espace.",
          ],
        ],
        next: "fadeblack",
      },
      {
        id: "attente",
        d: 12.5,
        clouds: 0,
        at: "1995-12-02T09:26:00Z",
        frame: "flight",
        from: cam([-5.5, 0, 0], 118, 14, 30, 46),
        end: cam([-3, 0, 0], 62, 9, 18, 46),
        say: [[1, "Neuf minutes et demie plus tard, elle tourne autour de la Terre. Elle attend le bon moment pour la quitter."]],
        cap: ["ORBITE D'ATTENTE", "175 km au-dessus du Pacifique"],
        capIn: 1.4,
      },
      {
        id: "injection",
        d: 14,
        clouds: 0,
        at: "1995-12-02T09:33:14Z",
        to: "1995-12-02T09:35:30Z",
        frame: "flight",
        from: cam([-9, 0, 0], 206, 6, 15, 48),
        end: cam([-5.5, 0, 0], 158, 15, 30, 48),
        say: [[0.8, "Neuf heures trente-trois. Cent dix-huit secondes de poussée. À onze kilomètres par seconde, elle ne reviendra plus."]],
      },
      {
        id: "separation",
        d: 17,
        at: "1995-12-02T10:10:20Z",
        to: "1995-12-02T10:22:30Z",
        stars: 300,
        frame: "still",
        from: cam([0, 0, 0], 60, 26, 27, 45),
        end: cam([0, 0, 0], 118, 34, 15, 42),
        say: [
          [1.4, "Trente-cinq minutes plus tard, le dernier étage la lâche. Seule, elle cherche le Soleil, le trouve, et ouvre ses ailes."],
        ],
      },
      {
        id: "adieu",
        d: 11,
        at: "1995-12-02T13:00:00Z",
        to: "1995-12-02T18:00:00Z",
        frame: "still",
        from: cam([0, 0, 0], 8, 40, 15, 45),
        end: cam([0, 0, 0], 34, 58, 12, 45),
        say: [[1, "Derrière elle, la Terre rapetisse. Elle ne la reverra plus jamais de près."]],
        next: "fadeblack",
      },
    ],
  },
  {
    id: "voyage",
    title: "III — UNE ORBITE AUTOUR DE RIEN",
    shots: [
      {
        id: "trajet",
        d: 19,
        at: "1995-12-02T14:00:00Z",
        to: "1996-02-14T16:00:00Z",
        lift: 2.4,
        frame: "space",
        from: cam([150, 60, 0], 100, 62, 1300, 45),
        end: cam([800, 0, 0], 78, 52, 3400, 45),
        path: "transfer",
        say: [
          [
            1.5,
            "Dix semaines de route. Dès le troisième jour, une alerte : elle se croit perdue, et se retourne d'elle-même vers le Soleil. Ce ne sera pas la dernière fois.",
          ],
        ],
      },
      {
        id: "halo",
        d: 24,
        at: "1996-02-14T16:00:00Z",
        to: "1996-08-14T00:00:00Z",
        lift: 2.4,
        frame: "space",
        from: cam([800, 0, 0], 78, 52, 3400, 45),
        end: cam([1480, 0, 0], 20, 24, 2300, 45),
        path: "halo",
        say: [
          [
            0.8,
            "Le quatorze février 1996, une poussée minuscule, et elle entre sur son orbite. Une orbite autour de rien : le point de Lagrange L1. Ici, le Soleil et la Terre tirent chacun de leur côté, et la gardent entre eux. Jamais de nuit. Jamais d'ombre.",
          ],
        ],
        next: "fadeblack",
      },
      {
        id: "premiere",
        d: 13,
        at: "1996-01-15T20:51:00Z",
        frame: "eye",
        ...EYE(0.96, 0.78),
        pics: [{ set: "premiere", name: "EIT 195 Å", heat: "1 500 000 K", fade: [1.6, 0] }],
        say: [[2.6, "Elle ouvre les yeux. Voici l'une de ses toutes premières images."]],
        rest: 3.5,
        next: "fadeblack",
      },
    ],
  },
  {
    id: "regards",
    title: "IV — DOUZE REGARDS",
    shots: [
      {
        id: "mdi",
        d: 13,
        at: OBS,
        frame: "probe",
        ...about("mdi", -72, 22, 3.6, 20, 5, 0.8),
        shown: ["mdi"],
        say: [
          [
            0.8,
            "Première question : l'intérieur. Le Soleil vibre comme une cloche. MDI mesure cette vibration en un million de points, et voit sous la surface, comme une échographie.",
          ],
        ],
        cap: ["MDI", "Écouter le Soleil vibrer"],
        capIn: 1.4,
      },
      {
        id: "aimants",
        d: 10,
        at: "2001-03-28T12:00:00Z",
        frame: "eye",
        ...EYE(0.7, 0.58),
        pics: [{ set: "tourMag", join: "blend", name: "MDI", heat: "Champ magnétique" }],
        say: [[1, "En noir et en blanc, son champ magnétique. Les taches sont des aimants, souvent plus grands que la Terre."]],
      },
      {
        id: "golf-virgo",
        d: 12,
        at: OBS,
        frame: "probe",
        from: cam("golf", -100, 30, 3.4, 38),
        end: cam("virgo", -58, 52, 2.7, 38),
        shown: ["golf", "virgo"],
        say: [
          [0.6, "GOLF écoute jusqu'au cœur. VIRGO, lui, pèse la lumière. On parlait de la constante solaire. Il montre qu'elle varie."],
        ],
        cap: ["GOLF · VIRGO", "Le cœur, et l'éclat"],
        capIn: 1.2,
      },
      {
        id: "eit",
        d: 12,
        at: OBS,
        frame: "probe",
        ...about("eit", 48, 30, 3, 22, 6, 0.8),
        shown: ["eit"],
        say: [
          [
            0.6,
            "Deuxième question : la chaleur. La surface est à six mille degrés. Au-dessus, l'atmosphère dépasse le million. EIT la photographie, dans une lumière que nos yeux ne voient pas.",
          ],
        ],
        cap: ["EIT", "Télescope en ultraviolet extrême"],
        capIn: 1.4,
      },
      {
        id: "temperatures",
        d: 16,
        at: "2001-03-29T07:00:00Z",
        frame: "eye",
        ...EYE(0.82, 0.68),
        pics: [
          { set: "jourInt", over: [0, 0.2], name: "MDI", heat: "La surface · 5 800 K" },
          { set: "jour304", over: [0.2, 0.4], name: "EIT 304 Å", heat: "80 000 K", fade: [0.7, 0.7] },
          { set: "jour171", over: [0.4, 0.6], name: "EIT 171 Å", heat: "1 000 000 K", fade: [0.7, 0.7] },
          { set: "jour195", over: [0.6, 0.8], name: "EIT 195 Å", heat: "1 500 000 K", fade: [0.7, 0.7] },
          { set: "jour284", over: [0.8, 1], name: "EIT 284 Å", heat: "2 000 000 K", fade: [0.7, 0] },
        ],
        say: [
          [0.6, "La même étoile, le même jour."],
          [3.6, "Quatre-vingt mille degrés."],
          [6.8, "Un million."],
          [10, "Un million et demi."],
          [13.2, "Deux millions."],
        ],
      },
      {
        id: "rotation",
        d: 15,
        at: "2001-03-14T01:19:00Z",
        to: "2001-04-10T13:19:00Z",
        frame: "eye",
        ...EYE(0.76, 0.72),
        pics: [{ set: "tour304", join: "blend", name: "EIT 304 Å", heat: "Une rotation du Soleil" }],
        say: [[2.4, "Et le Soleil se met à tourner. Un mois, en quelques secondes."]],
      },
      {
        id: "raies",
        d: 9,
        at: OBS,
        frame: "probe",
        ...about("cds", -22, 26, 4.4, 18, 5, 0.82),
        shown: ["cds", "sumer"],
        say: [[0.6, "CDS et SUMER décomposent cette lumière, raie par raie, pour y lire des températures et des vitesses."]],
        cap: ["CDS · SUMER", "Deux spectromètres"],
        capIn: 1.2,
      },
      {
        id: "lasco",
        d: 16,
        at: OBS,
        frame: "probe",
        from: cam("uvcs", 74, 18, 5, 38),
        end: cam("lasco", 172, 42, 3, 38),
        shown: ["uvcs", "lasco"],
        say: [
          [
            0.6,
            "Troisième question : le vent. UVCS, le grand cylindre, regarde l'endroit où il naît. Et LASCO fabrique une éclipse permanente : un disque cache le Soleil, et l'invisible apparaît.",
          ],
        ],
        cap: ["UVCS · LASCO", "Une éclipse, tous les jours"],
        capIn: 1.2,
      },
      {
        id: "couronne",
        d: 17,
        at: "2001-03-29T07:20:00Z",
        frame: "eye",
        ...EYE(1.5, 15.9),
        pics: [
          { set: "jourC3", name: "LASCO C3" },
          { set: "jourC2", name: "LASCO C2", within: 0.98 },
          { set: "jour304", name: "EIT 304 Å", within: 0.9 },
        ],
        say: [[2.6, "La couronne. Des millions de kilomètres d'une lumière si pâle qu'il faut cacher le Soleil pour la voir."]],
      },
      {
        id: "ampoule",
        d: 11,
        at: "2000-02-27T00:00:00Z",
        frame: "eye",
        ...EYE(3.5, 3.34),
        pics: [{ set: "ampoule", join: "blend", through: [0.3, 1], name: "LASCO C2", heat: "27 février 2000" }],
        say: [[1.4, "Et parfois, des milliards de tonnes de matière s'en arrachent d'un seul coup."]],
      },
      {
        id: "gouteurs",
        d: 15,
        at: OBS,
        frame: "probe",
        from: cam("celias", 6, 36, 4, 38),
        end: cam("swanP", 44, 14, 2.9, 38),
        shown: ["celias", "costep", "erne", "swanP", "swanM"],
        say: [
          [
            0.6,
            "Trois autres ne regardent rien : ils goûtent. CELIAS, COSTEP et ERNE comptent les particules qui passent, une à une. Et SWAN tourne le dos au Soleil, pour cartographier le ciel entier.",
          ],
        ],
        cap: ["CELIAS · COSTEP · ERNE · SWAN", "Le goût du vent solaire"],
        capIn: 1.2,
        next: "fadeblack",
      },
    ],
  },
  {
    id: "perdue",
    title: "V — PERDUE",
    shots: [
      {
        id: "routine",
        d: 16,
        at: "1998-06-24T23:10:00Z",
        frame: "probe",
        from: cam([0.3, 0, 0], 40, 30, 11, 42),
        end: cam([0.3, 0, 0], 14, 12, 8.4, 42),
        say: [
          [
            0.8,
            "Vingt-quatre juin 1998. Un réglage de routine. Un seuil est resté sur la mauvaise valeur : la sonde croit tourner vingt fois trop vite, et passe en mode de secours.",
          ],
        ],
        cap: ["24 JUIN 1998, 23 h 10", "Deux ans après le début des observations"],
        capIn: 1.2,
      },
      {
        id: "erreur",
        d: 12,
        at: "1998-06-25T04:20:00Z",
        frame: "probe",
        ...about("startrackers", -40, 22, 4.8, -26, -6, 0.75, 40),
        say: [[0.8, "Au sol, on veut réparer. On écarte un gyroscope que l'on croit en panne. C'était le seul à dire la vérité."]],
      },
      {
        id: "vrille",
        d: 21,
        at: "1998-06-25T04:37:30Z",
        to: "1998-06-25T04:43:04Z",
        frame: "still",
        from: cam([0, 0, 0], 30, 20, 13, 44),
        end: cam([0, 0, 0], 74, 10, 19, 44),
        move: "glide",
        say: [
          [1, "Quatre heures trente-huit. SOHO se met à tourner. De plus en plus vite. Sept degrés par seconde."],
          [15.2, "Quatre heures quarante-trois. Plus rien."],
        ],
        rest: 3,
        next: "fadeblack",
      },
      {
        id: "noir",
        d: 17,
        at: "1998-07-10T00:00:00Z",
        frame: "still",
        from: cam([0, 0, 0], 200, -8, 24, 40),
        end: cam([0, 0, 0], 226, 6, 12, 40),
        say: [
          [
            3,
            "Ses panneaux ne présentent plus au Soleil que leur tranche. Plus de courant. Plus de chaleur. Le carburant gèle dans les tuyaux.",
          ],
        ],
        cap: ["SILENCE", "Un tour toutes les 53 secondes"],
        capIn: 1.4,
      },
      {
        id: "seule",
        d: 15,
        at: "1998-07-16T00:00:00Z",
        frame: "still",
        from: cam([0, 0, 0], 250, 10, 20, 34),
        end: cam([0, 0, 0], 262, 14, 150, 34),
        say: [
          [1, "À un million et demi de kilomètres de quiconque. Pendant des semaines, on l'appelle, jour et nuit."],
          [12.6, "Elle ne répond pas."],
        ],
        rest: 3,
        next: "fadeblack",
      },
      {
        id: "arecibo",
        d: 16,
        at: "1998-07-23T10:02:00Z",
        frame: "earth",
        keys: [
          { u: 0, at: [18.3, -66.93, 2600], heading: 84, pitch: -13, fov: 48 },
          { u: 1, at: [18.332, -66.79, 1700], heading: 68, pitch: 6, fov: 48 },
        ],
        say: [
          [
            1,
            "Vingt-trois juillet. Depuis Porto Rico, le plus grand radiotélescope du monde envoie cinq cent quatre-vingts kilowatts vers le vide. En Californie, une antenne de soixante-dix mètres écoute.",
          ],
        ],
        cap: ["ARECIBO, PORTO RICO", "23 juillet 1998, à l'aube"],
        capIn: 1.6,
      },
      {
        id: "echo",
        d: 13,
        at: "1998-07-23T10:20:00Z",
        frame: "still",
        from: cam([0, 0, 0], 150, 40, 34, 36),
        end: cam([0, 0, 0], 172, 30, 11, 36),
        say: [
          [3.6, "Un écho."],
          [6.4, "Elle est là. Exactement où on l'attendait."],
        ],
        rest: 2,
      },
      {
        id: "battement",
        d: 12,
        at: "1998-08-03T22:51:00Z",
        frame: "still",
        from: cam([0, 0, 0], 172, 28, 13, 40),
        end: cam([0, 0, 0], 150, 20, 9.5, 40),
        say: [
          [
            1,
            "Le trois août, un battement de radio : quelques secondes à chaque tour, quand ses panneaux attrapent la lumière. Elle est vivante.",
          ],
        ],
      },
      {
        id: "degel",
        d: 15,
        at: "1998-08-12T23:39:00Z",
        to: "1998-08-12T23:43:00Z",
        frame: "still",
        from: cam([0, 0, 0], 120, 24, 7, 40),
        end: cam([0, 0, 0], 96, 34, 9, 40),
        say: [
          [
            0.6,
            "Alors on la réveille, sans la brusquer. On recharge une batterie. On dégèle le réservoir : seize jours. Puis les tuyaux : deux semaines et demie de plus.",
          ],
        ],
      },
      {
        id: "retour",
        d: 19,
        at: "1998-09-16T15:20:00Z",
        to: "1998-09-16T18:36:00Z",
        frame: "still",
        from: cam([0, 0, 0], 100, 18, 14, 42),
        end: cam([0.2, 0, 0], 52, 32, 9.5, 42),
        say: [
          [1, "Seize septembre. Les propulseurs répondent. La rotation ralentit. Et trois mois après s'être perdue…"],
          [12.6, "SOHO retrouve le Soleil."],
        ],
        cap: ["16 SEPTEMBRE 1998, 18 h 33", "Plus de 160 personnes ont travaillé à son retour"],
        capIn: 6,
        rest: 3,
      },
      {
        id: "apres",
        d: 13,
        at: "1998-10-15T12:00:00Z",
        frame: "eye",
        ...EYE(0.86, 0.72),
        pics: [{ set: "apres", join: "blend", name: "EIT 195 Å", heat: "Octobre 1998", fade: [1.4, 0] }],
        say: [[1.6, "Ses instruments avaient subi cent degrés, puis moins cent vingt. Les douze se rallument."]],
        rest: 3,
        next: "fadeblack",
      },
    ],
  },
  {
    id: "sans",
    title: "VI — APPRENDRE À TENIR",
    shots: [
      {
        id: "gyro",
        d: 15,
        at: "1998-12-21T12:00:00Z",
        frame: "probe",
        from: cam([0.3, 0, 0], -20, 26, 8.6, 40),
        end: cam("startrackers", -58, 18, 3.6, 40),
        shown: ["startrackers"],
        say: [
          [
            0.8,
            "Trois mois plus tard, son dernier gyroscope meurt. Alors on lui apprend à s'en passer. En février 1999, elle est la première sonde européenne à voler ainsi, guidée par les étoiles.",
          ],
        ],
        cap: ["SANS GYROSCOPE", "Un nouveau logiciel, envoyé depuis la Terre"],
        capIn: 1.4,
      },
      {
        id: "antenne",
        d: 11,
        at: "2003-06-20T12:00:00Z",
        frame: "probe",
        from: cam("hga", 30, -34, 5.4, 42),
        end: cam("hga", 78, -46, 3.3, 42),
        shown: ["hga", "hgaBase"],
        say: [[0.8, "Mai 2003. Le moteur de sa grande antenne se bloque. Elle ne peut plus suivre la Terre."]],
        cap: ["L'ANTENNE BLOQUÉE", "Mai 2003"],
        capIn: 1.2,
      },
      {
        id: "roulis",
        d: 18,
        at: "2003-07-08T12:55:00Z",
        to: "2003-07-08T14:05:00Z",
        frame: "still",
        from: cam([0, 0, 0], 30, 40, 15, 42),
        end: cam([0, 0, 0], 48, 54, 11.5, 42),
        say: [
          [
            0.8,
            "Si l'antenne ne tourne plus, c'est la sonde qui tournera. Depuis, tous les trois mois, elle se met la tête en bas, puis se redresse. Elle l'a déjà fait près de cent fois.",
          ],
        ],
        next: "fadeblack",
      },
    ],
  },
  {
    id: "tempete",
    title: "VII — LA TEMPÊTE",
    shots: [
      {
        id: "eclair",
        d: 14,
        at: "2003-10-28T10:20:00Z",
        to: "2003-10-28T12:00:00Z",
        frame: "eye",
        ...EYE(0.8, 0.66),
        pics: [{ set: "eruptionEit", join: "blend", through: [0.2, 0.75], name: "EIT 195 Å", heat: "28 octobre 2003" }],
        say: [[0.8, "Vingt-huit octobre 2003. Une tache plus large que dix Terres nous fait face. À onze heures dix, elle explose."]],
      },
      {
        id: "halo-cme",
        d: 16,
        at: "2003-10-28T10:54:00Z",
        to: "2003-10-28T12:54:00Z",
        frame: "eye",
        ...EYE(3.5, 3.36),
        pics: [{ set: "eruptionC2", join: "blend", through: [0.15, 0.6], name: "LASCO C2", heat: "2 459 km/s" }],
        say: [
          [
            0.8,
            "Deux mille quatre cent cinquante-neuf kilomètres par seconde. La matière sort de partout à la fois. Quand une éruption fait le tour du Soleil, c'est qu'elle vient vers vous.",
          ],
        ],
      },
      {
        id: "neige",
        d: 16,
        at: "2003-10-28T10:42:00Z",
        to: "2003-10-29T06:00:00Z",
        frame: "eye",
        ...EYE(16.3, 15.6),
        pics: [{ set: "eruptionC3", join: "cut", through: [0, 0.6], name: "LASCO C3", heat: "Une pluie de protons" }],
        say: [
          [
            1,
            "Cette neige n'est pas dans le ciel. Ce sont des protons, qui frappent la caméra elle-même. SOHO est dans la tempête. Et elle continue de photographier.",
          ],
        ],
      },
      {
        id: "vigie",
        d: 9.5,
        at: "2003-10-28T18:00:00Z",
        frame: "still",
        from: cam([0, 0, 0], 28, -34, 13, 42),
        end: cam([0, 0, 0], 52, -62, 17, 42),
        say: [[0.8, "Dix-neuf heures plus tard, le choc atteint la Terre."]],
        rest: 3,
      },
      {
        id: "aurore-orbite",
        d: 14,
        at: "2003-10-30T05:30:00Z",
        frame: "earth",
        keys: [
          { u: 0, at: [50.2, -97, 420000], heading: 66, pitch: -19, fov: 70 },
          { u: 1, at: [50.6, -90, 420000], heading: 92, pitch: -17, fov: 70 },
        ],
        scene: { aurora: 9, auroraLive: false, earthClouds: 0.5 },
        ev: 0.6,
        say: [[0.8, "En Suède, une ville perd le courant. Des avions changent de route. Et le ciel s'allume, jusqu'en Floride."]],
        cap: ["30 OCTOBRE 2003", "Les aurores, vues à 420 km d'altitude"],
        capIn: 1.2,
      },
      {
        id: "aurore-sol",
        d: 15,
        at: "2003-10-30T21:30:00Z",
        frame: "earth",
        keys: [
          { u: 0, at: [67.9441, 13.1378, 13], heading: 161, pitch: 9, fov: 42 },
          { u: 1, at: [67.9441, 13.1378, 15], heading: 171, pitch: 11, fov: 42 },
        ],
        scene: { aurora: 8, auroraLive: false, earthClouds: 0 },
        say: [[1, "Mais cette fois, on savait. Grâce à elle, prévoir la météo de l'espace est devenu un métier."]],
        rest: 4,
        next: "fadeblack",
      },
    ],
  },
  {
    id: "cometes",
    title: "VIII — CINQ MILLE COMÈTES",
    shots: [
      {
        id: "mcnaught",
        d: 16.5,
        at: "2007-01-12T06:00:00Z",
        to: "2007-01-15T18:00:00Z",
        frame: "eye",
        ...EYE(16.3, 15.8),
        pics: [{ set: "mcnaught", join: "cut", name: "LASCO C3", heat: "McNaught, janvier 2007" }],
        say: [
          [
            1,
            "Personne ne l'avait prévu : la machine qui regarde le Soleil est aussi la plus grande chasseuse de comètes de l'histoire. McNaught est si brillante que le détecteur déborde.",
          ],
        ],
      },
      {
        id: "lovejoy",
        d: 16,
        at: "2011-12-14T18:00:00Z",
        to: "2011-12-17T06:00:00Z",
        frame: "eye",
        ...EYE(15.9, 14.6),
        pics: [{ set: "lovejoy", join: "cut", name: "LASCO C3", heat: "Lovejoy, décembre 2011" }],
        say: [
          [1, "Lovejoy plonge dans l'atmosphère du Soleil. On la croit perdue."],
          [9.4, "Elle ressort de l'autre côté."],
        ],
      },
      {
        id: "ison",
        d: 18,
        at: "2013-11-28T00:00:00Z",
        to: "2013-11-30T06:00:00Z",
        frame: "eye",
        ...EYE(15.9, 14.6),
        pics: [{ set: "isonC3", join: "cut", name: "LASCO C3", heat: "ISON, novembre 2013" }],
        say: [
          [1, "ISON, elle, vient du bord du système solaire. Le monde entier la regarde passer derrière le disque."],
          [10.6, "Il n'en revient qu'un nuage de poussière."],
        ],
      },
      {
        id: "amateurs",
        d: 13,
        at: "2024-03-25T12:00:00Z",
        frame: "probe",
        from: cam("lasco", 160, 52, 4, 40),
        end: cam("lasco", 190, 66, 2.1, 40),
        shown: ["lasco"],
        say: [
          [
            0.8,
            "Plus de cinq mille comètes, à travers ces trois ouvertures. La plupart trouvées par des amateurs, chez eux, dans ces images offertes à tous.",
          ],
        ],
        next: "fadeblack",
      },
    ],
  },
  {
    id: "trente",
    title: "IX — TRENTE ET UN ANS",
    shots: [
      {
        id: "cycle",
        d: 34,
        at: "1996-02-08T12:00:00Z",
        to: "2026-12-28T12:00:00Z",
        frame: "eye",
        ...EYE(0.84, 0.8),
        pics: [{ set: "cycle", join: "blend", name: "EIT 195 Å", heat: "Une image par rotation" }],
        data: "cme",
        say: [
          [2, "Une image à chaque rotation, de 1996 à aujourd'hui."],
          [8, "Il est calme. Il s'emporte."],
          [14.5, "Il s'éteint, presque."],
          [19, "Et il recommence."],
          [24.6, "La même étoile, le même œil, pendant presque trois cycles. Personne ne l'avait jamais fait."],
        ],
      },
      {
        id: "tout",
        d: 17,
        at: "1996-03-01T00:00:00Z",
        to: "2026-12-20T00:00:00Z",
        lift: 2.4,
        frame: "space",
        from: cam([1480, 0, 0], 24, 30, 2300, 44),
        end: cam([1300, 0, 0], 74, 16, 2900, 44),
        path: "all",
        data: "rolls",
        say: [[1.4, "Plus de soixante tours autour d'un point vide. Voici tout son chemin, jour après jour, tel qu'il a été mesuré."]],
        next: "fadeblack",
      },
    ],
  },
  {
    id: "epilogue",
    title: "X — AUJOURD'HUI",
    shots: [
      {
        id: "visite",
        d: 16,
        at: "2026-12-28T13:00:00Z",
        frame: "ranger",
        lock: 17.9,
        lift: 2.6,
        say: [
          [
            1.4,
            "D'autres ont pris le relais, avec de meilleurs yeux. Mais elle est toujours là. Ici, on peut même faire le voyage, et la trouver exactement où elle est.",
          ],
        ],
      },
      {
        id: "hier",
        d: 12,
        at: "2026-12-28T13:14:00Z",
        frame: "eye",
        ...EYE(0.86, 0.72),
        pics: [{ set: "hier", name: "EIT 195 Å", heat: "Hier, vue par SOHO", fade: [1.2, 0] }],
        say: [[1.2, "Cette image date du vingt-huit décembre 2026. Elle vient de l'envoyer."]],
        rest: 3,
      },
      {
        id: "fin",
        d: 13,
        at: "2026-12-28T13:30:00Z",
        frame: "still",
        // (filmed over 30 s to a point 130 m off: its first 13 kept, 29 Dec 2026)
        from: cam([0, 0, 0], 40, 22, 8.6, 40),
        end: cam([0, 0, 0], 60, -22, 28, 40),
        say: [[1.4, "Elle a perdu ses gyroscopes, son antenne, un tiers de ses instruments."]],
      },
      {
        // (the opening again, the other way: the Sun goes behind her, and its light out)
        id: "regarde",
        d: 21,
        at: "2026-12-28T14:00:00Z",
        frame: "still",
        from: cam([0, 0, 0], 52, -87.7, 92, 8.5),
        end: cam([0, 0, 0], 42, -89.95, 112, 8.5),
        ev: 0,
        say: [
          [1.6, "On l'avait construite pour deux ans."],
          [8.4, "Elle regarde le Soleil."],
        ],
        rest: 8,
      },
    ],
  },
];

/** every shot, its chapter, its full name (« perdue-echo ») */
export const FILM_SHOTS = FILM.flatMap((c) => c.shots.map((s, i) => ({ chapter: c, name: `${c.id}-${s.id}`, first: i === 0, shot: s })));

/** the words' takes: one a line, its file's name */
export const lineName = (shot: string, i: number) => `${shot}-${i + 1}`;

/** a shot's length [s], its words' lengths known (`secs`: by take): its own, or its last word's end and its rest, a whole frame */
export function shotSeconds(name: string, s: FilmShot, secs: Record<string, number>, fps = 24): number {
  const end = (s.say ?? []).reduce((a, [t], i) => Math.max(a, t + (secs[lineName(name, i)] ?? 0)), 0);
  return Math.ceil(Math.max(s.d, end ? end + (s.rest ?? 1.4) : 0) * fps) / fps;
}

// SOHO's visit, written: its chapters and their shots — when, from where, what is shown, what is said. Data only: soho/visit.ts plays
// it, ui/soho-visit.ts shows it. Every figure said here has its source in docs/PLAN-SOHO-AAA.md §2.

import type { Text } from "../i18n";
import type { SohoImageSet } from "./images";
import type { SohoPart } from "./parts";

/** Where the eye stands and looks. In every frame `up` is the third axis; the eye is at `look` + `dist` in the direction (az, el). */
export interface Cam {
  /** what it looks at: a part of the probe, or a point of the frame [its unit] */
  look: SohoPart | [number, number, number];
  /** turned about the frame's up from its first axis [°], raised towards it [°] */
  az: number;
  el: number;
  /** [the frame's unit: m, or thousands of km in "space"] */
  dist: number;
  fov?: number;
  /** ("pad") the eye's own place, whatever it looks at; the station of the rocket it follows (the probe's x [m]): `look`, the angles unused */
  eye?: [number, number, number];
  track?: number;
}
/**
 * - "probe": the probe's own axes, its Sun side up; first axis its z (metres)
 * - "still": the same place, axes that do not turn with it — the Sun up, the ecliptic's north first (metres)
 * - "flight": along its way about the Earth, the zenith up (metres)
 * - "space": from the Earth, the ecliptic's north up, the first axis to the Sun (thousands of km)
 * - "eye": the probe's own look at the Sun: `dist` and the angles unused, only the field
 * - "pad": standing at its launch pad (soho/pad36.ts): the first axis away from the emblem's side, the second where the flames leave, up from
 *   the launch building's deck, the origin the rocket's axis (metres)
 */
export type Frame = "probe" | "still" | "flight" | "space" | "eye" | "pad";

export interface Shot {
  id: string;
  /** its length [s] — longer when its line is */
  d: number;
  /** the date it starts at (UTC), the date it ends at (none: as time goes) */
  at: string;
  to?: string;
  frame: Frame;
  from: Cam;
  /** the eye's end (none: it stays) */
  end?: Cam;
  /** what is shown of the model */
  shown?: SohoPart[];
  explode?: [number, number];
  /** its way drawn: where it goes, all of it */
  path?: "transfer" | "halo" | "all";
  /** the pictures over the Sun, by their own dates (and the four small ones at the side) */
  img?: SohoImageSet;
  /** the figures beside: the wind, the particles and the eruptions about the date; the rolls; the loss's clock */
  data?: "wind" | "particles" | "cme" | "rolls" | "loss";
  /** an instrument's card */
  card?: string;
  say: Text;
}
export interface Chapter {
  id: string;
  title: Text;
  when: Text;
  shots: Shot[];
}

const OBS = "2003-03-15T12:00:00Z";
const tour = (
  id: string,
  look: SohoPart,
  az: number,
  el: number,
  dist: number,
  card: string,
  say: Text,
  more: Partial<Shot> = {},
): Shot => ({
  id,
  d: 11,
  at: OBS,
  frame: "probe",
  from: { look, az, el, dist, fov: 38 },
  end: { look, az: az + 16, el: el + 4, dist: dist * 0.86, fov: 38 },
  card,
  say,
  ...more,
});

export const CHAPTERS: Chapter[] = [
  {
    id: "launch",
    title: { fr: "Le lancement", en: "The launch" },
    when: { fr: "Cap Canaveral, 3 h 08 du matin", en: "Cape Canaveral, 3:08 in the morning" },
    shots: [
      {
        id: "pad",
        d: 17,
        at: "1995-12-02T08:06:20Z",
        frame: "pad",
        from: { look: [2, -3, 17], az: 214, el: 7, dist: 150, fov: 44 },
        end: { look: [1, -3, 19], az: 188, el: 2, dist: 92, fov: 44 },
        say: {
          fr: "Deux décembre 1995, trois heures huit du matin, Cap Canaveral. Sur le pas de tir 36B, une fusée Atlas de quarante-sept mètres. La tour de service s'est retirée, le compte s'est arrêté puis a repris. La fenêtre se referme bientôt.",
          en: "The second of December 1995, eight minutes past three in the morning, Cape Canaveral. On launch pad 36B, an Atlas rocket forty-seven metres tall. The service tower has rolled back, the count has been held, then resumed. The window is about to close.",
        },
      },
      {
        id: "fairing",
        d: 12,
        at: "1995-12-02T08:07:05Z",
        frame: "pad",
        from: { look: [0, -1, 33], az: 200, el: -8, dist: 40, fov: 42 },
        end: { look: [0, 0, 41], az: 183, el: -4, dist: 22, fov: 42 },
        say: {
          fr: "Sous la coiffe, un observatoire construit en Europe : SOHO. Il est posé sur deux cent trente-six tonnes, dont plus de deux cents de kérosène, d'oxygène, d'hydrogène et de poudre.",
          en: "Under the fairing, an observatory built in Europe: SOHO. It sits on top of two hundred and thirty-six tonnes, more than two hundred of them kerosene, oxygen, hydrogen and powder.",
        },
      },
      {
        id: "ignition",
        d: 13.4,
        at: "1995-12-02T08:07:48.500Z",
        frame: "pad",
        from: { look: [0, 0, 7], az: 201, el: 1, dist: 46, fov: 42 },
        end: { look: [0, 1, 9], az: 196, el: 1, dist: 50, fov: 44 },
        say: {
          fr: "Dix secondes. Les trois moteurs à kérosène d'abord, puis deux des quatre propulseurs à poudre.",
          en: "Ten seconds. The three kerosene engines first, then two of the four solid boosters.",
        },
      },
      {
        id: "liftoff",
        d: 11,
        at: "1995-12-02T08:08:01.900Z",
        frame: "pad",
        from: { look: [0, 0, 30], az: 180, el: 0, dist: 100, fov: 52, eye: [-118, -16, -3], track: -12 },
        end: { look: [0, 0, 30], az: 180, el: 0, dist: 100, fov: 30, eye: [-118, -16, -3], track: -20 },
        say: {
          fr: "« Décollage de SOHO et de sa fusée Atlas, pour une mission internationale de physique solaire. »",
          en: "“Liftoff of SOHO and the Atlas vehicle, on an international mission of solar physics.”",
        },
      },
      {
        id: "sea",
        d: 16,
        at: "1995-12-02T08:08:12.900Z",
        frame: "pad",
        from: { look: [0, 0, 30], az: 0, el: 0, dist: 100, fov: 40, eye: [1450, 420, -3], track: -150 },
        end: { look: [0, 0, 30], az: 0, el: 0, dist: 100, fov: 26, eye: [1450, 420, -3], track: -40 },
        say: {
          fr: "Vu du large, à un kilomètre et demi, le grondement arrive plus de quatre secondes après la lumière.",
          en: "Seen from the sea, a kilometre and a half away, the roar comes more than four seconds after the light.",
        },
      },
      {
        id: "solids",
        d: 14,
        at: "1995-12-02T08:09:09Z",
        frame: "probe",
        from: { look: [-28, 0, 0], az: 52, el: 4, dist: 84, fov: 46 },
        end: { look: [-34, 0, 0], az: 34, el: -12, dist: 104, fov: 46 },
        say: {
          fr: "Soixante-quinze secondes, douze kilomètres d'altitude. Les deux premiers propulseurs, vides, sont largués. Les deux autres brûlent déjà.",
          en: "Seventy-five seconds, twelve kilometres up. The first two boosters are empty and let go. The other two are already burning.",
        },
      },
      {
        id: "boosters",
        d: 15,
        at: "1995-12-02T08:10:42Z",
        frame: "probe",
        from: { look: [-24, 0, 0], az: 72, el: 14, dist: 84, fov: 46 },
        end: { look: [-36, 0, 0], az: 100, el: 4, dist: 104, fov: 46 },
        say: {
          fr: "Soixante et onze kilomètres. Presque vide, la fusée subit cinq fois son poids. Les deux moteurs latéraux se coupent, et leur bloc s'en va.",
          en: "Seventy-one kilometres. Almost empty, the rocket is pulling five g. The two side engines shut down, and their whole section falls away.",
        },
      },
      {
        id: "open",
        d: 14,
        at: "1995-12-02T08:11:37Z",
        frame: "probe",
        from: { look: [-3, 0, 0], az: 8, el: 14, dist: 26, fov: 46 },
        end: { look: [0, 0, 0], az: 34, el: 22, dist: 30, fov: 46 },
        say: {
          fr: "À cent dix kilomètres, il n'y a plus d'air contre lequel se protéger. La coiffe s'ouvre en deux. Pour la première fois, SOHO est dans l'espace.",
          en: "At a hundred and ten kilometres there is no more air to hide from. The fairing splits in two. For the first time, SOHO is in space.",
        },
      },
      {
        id: "centaur",
        d: 19,
        at: "1995-12-02T08:12:38Z",
        frame: "probe",
        from: { look: [-14, 0, 0], az: 64, el: 16, dist: 42, fov: 46 },
        end: { look: [-8, 0, 0], az: 40, el: 24, dist: 27, fov: 46 },
        say: {
          fr: "L'Atlas a fait son travail. L'étage Centaur s'en détache et allume ses deux moteurs à hydrogène. Neuf minutes et demie après le décollage, SOHO tourne autour de la Terre.",
          en: "The Atlas has done its work. The Centaur stage parts from it and lights its two hydrogen engines. Nine and a half minutes after liftoff, SOHO is going round the Earth.",
        },
      },
    ],
  },
  {
    id: "departure",
    title: { fr: "Quitter la Terre", en: "Leaving the Earth" },
    when: { fr: "2 décembre 1995", en: "2 December 1995" },
    shots: [
      {
        id: "parking",
        d: 17,
        at: "1995-12-02T09:26:00Z",
        frame: "flight",
        from: { look: [-5.5, 0, 0], az: 118, el: 14, dist: 30, fov: 46 },
        end: { look: [-3, 0, 0], az: 62, el: 9, dist: 18, fov: 46 },
        say: {
          fr: "Une heure et dix-huit minutes après le décollage. À cent soixante-quinze kilomètres au-dessus du Pacifique, une sonde attend le bon moment pour partir.",
          en: "An hour and eighteen minutes after liftoff. A hundred and seventy-five kilometres above the Pacific, a probe is waiting for the right moment to leave.",
        },
      },
      {
        id: "injection",
        d: 16,
        at: "1995-12-02T09:33:14Z",
        to: "1995-12-02T09:35:30Z",
        frame: "flight",
        from: { look: [-9, 0, 0], az: 206, el: 6, dist: 15, fov: 48 },
        end: { look: [-5.5, 0, 0], az: 158, el: 15, dist: 30, fov: 48 },
        say: {
          fr: "Neuf heures trente-trois. L'étage Centaur se rallume : cent dix-huit secondes de poussée, trois kilomètres par seconde de plus. À onze kilomètres par seconde, elle ne reviendra pas.",
          en: "Nine thirty-three. The Centaur stage lights again: a hundred and eighteen seconds of thrust, three more kilometres a second. At eleven kilometres a second, it will not come back.",
        },
      },
      {
        id: "separation",
        d: 17,
        at: "1995-12-02T10:10:20Z",
        to: "1995-12-02T10:22:30Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 60, el: 26, dist: 27, fov: 45 },
        end: { look: [0, 0, 0], az: 118, el: 34, dist: 15, fov: 42 },
        say: {
          fr: "Trente-cinq minutes plus tard, le Centaur la lâche. Seule, elle cherche le Soleil, le trouve, et ouvre ses ailes : neuf mètres et demi.",
          en: "Thirty-five minutes later, the Centaur lets it go. Alone, it looks for the Sun, finds it, and opens its wings: nine and a half metres.",
        },
      },
      {
        id: "farewell",
        d: 14,
        at: "1995-12-02T11:00:00Z",
        to: "1995-12-02T16:00:00Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 8, el: 40, dist: 15, fov: 45 },
        end: { look: [0, 0, 0], az: 34, el: 52, dist: 13, fov: 45 },
        say: {
          fr: "Elle s'appelle SOHO : l'observatoire du Soleil et de l'héliosphère. L'Europe l'a construite, l'Amérique l'a lancée. Elle est prévue pour deux ans.",
          en: "Its name is SOHO: the Solar and Heliospheric Observatory. Europe built it, America launched it. It is meant to last two years.",
        },
      },
    ],
  },
  {
    id: "probe",
    title: { fr: "La sonde", en: "The probe" },
    when: { fr: "4,3 mètres, 1 850 kilogrammes", en: "4.3 metres, 1,850 kilograms" },
    shots: [
      {
        id: "around",
        d: 18,
        at: OBS,
        frame: "probe",
        from: { look: [0.35, 0, 0], az: 20, el: 24, dist: 13, fov: 40 },
        end: { look: [0.45, 0, 0], az: 205, el: 30, dist: 9.5, fov: 40 },
        say: {
          fr: "Quatre mètres trente de haut, mille huit cent cinquante kilogrammes. Un côté regarde toujours le Soleil. L'autre ne le verra jamais. Du Kapton noir, du cuivre, des miroirs : tout ici sert à garder la même température, pour toujours.",
          en: "Four metres thirty tall, one thousand eight hundred and fifty kilograms. One side always faces the Sun. The other will never see it. Black Kapton, copper, mirrors: everything here is made to keep the same temperature, for ever.",
        },
      },
      {
        id: "apart",
        d: 19,
        at: OBS,
        frame: "probe",
        from: { look: [0.6, 0, 0], az: 205, el: 26, dist: 10, fov: 42 },
        end: { look: [1.6, 0, 0], az: 330, el: 20, dist: 15, fov: 44 },
        explode: [0, 1],
        say: {
          fr: "En bas, le module de service : l'énergie, les ordinateurs, le carburant, la radio. Au-dessus, la charge utile. Douze instruments, trente-neuf instituts, quinze pays, montés sur le même banc et pointés sur la même étoile.",
          en: "Below, the service module: power, computers, fuel, radio. Above it, the payload. Twelve instruments, thirty-nine institutes, fifteen countries, mounted on one bench and pointed at one star.",
        },
      },
      {
        id: "together",
        d: 8,
        at: OBS,
        frame: "probe",
        from: { look: [1.6, 0, 0], az: 330, el: 20, dist: 15, fov: 44 },
        end: { look: [0.8, 0, 0], az: 380, el: 34, dist: 9, fov: 42 },
        explode: [1, 0],
        say: { fr: "Trois questions les réunissent.", en: "Three questions bring them together." },
      },
    ],
  },
  {
    id: "instruments",
    title: { fr: "Les douze instruments", en: "The twelve instruments" },
    when: { fr: "Trois questions au Soleil", en: "Three questions for the Sun" },
    shots: [
      tour(
        "inside",
        "mdi",
        -72,
        22,
        3.4,
        "mdi",
        {
          fr: "Première question : qu'y a-t-il dedans ? Le Soleil vibre comme une cloche. MDI mesure cette vibration en un million de points, et voit sous la surface, comme une échographie.",
          en: "First question: what is inside? The Sun rings like a bell. MDI measures that ringing at a million points, and sees beneath the surface, as an ultrasound does.",
        },
        { shown: ["mdi"] },
      ),
      tour(
        "golf",
        "golf",
        -100,
        24,
        3,
        "golf",
        {
          fr: "GOLF écoute le Soleil entier, d'un seul bloc, pour descendre jusqu'au cœur.",
          en: "GOLF listens to the whole Sun at once, to go down to the core.",
        },
        { shown: ["golf"], d: 8 },
      ),
      tour(
        "virgo",
        "virgo",
        30,
        58,
        2.4,
        "virgo",
        {
          fr: "VIRGO, au centre des miroirs, pèse toute la lumière reçue. Mille trois cent soixante et un watts par mètre carré. On l'appelait la constante solaire. Elle varie.",
          en: "VIRGO, in the middle of the mirrors, weighs all the light that arrives. One thousand three hundred and sixty-one watts per square metre. It was called the solar constant. It varies.",
        },
        { shown: ["virgo"] },
      ),
      tour(
        "eit",
        "eit",
        48,
        30,
        2.8,
        "eit",
        {
          fr: "Deuxième question : pourquoi l'atmosphère du Soleil est-elle trois cents fois plus chaude que sa surface ? EIT la photographie en ultraviolet, à quatre températures.",
          en: "Second question: why is the Sun's atmosphere three hundred times hotter than its surface? EIT photographs it in the ultraviolet, at four temperatures.",
        },
        { shown: ["eit"] },
      ),
      tour(
        "spectro",
        "cds",
        -22,
        24,
        4.2,
        "cds",
        {
          fr: "CDS, sous son toit de cuivre, et SUMER, de l'autre côté, décomposent cette lumière. Chaque raie donne une température et une vitesse.",
          en: "CDS, under its copper roof, and SUMER, on the other side, take that light apart. Each line gives a temperature and a speed.",
        },
        { shown: ["cds", "sumer"] },
      ),
      tour(
        "uvcs",
        "uvcs",
        70,
        16,
        4.6,
        "uvcs",
        {
          fr: "Troisième question : d'où vient le vent solaire ? UVCS, le grand cylindre, regarde l'endroit exact où il naît.",
          en: "Third question: where does the solar wind come from? UVCS, the great cylinder, watches the very place where it is born.",
        },
        { shown: ["uvcs"] },
      ),
      tour(
        "lasco",
        "lasco",
        158,
        36,
        3.8,
        "lasco",
        {
          fr: "LASCO fabrique une éclipse, en permanence. Trois trous dans une plaque, trois disques devant, et l'invisible apparaît. C'est lui qui a rendu SOHO célèbre.",
          en: "LASCO makes an eclipse, permanently. Three holes in a plate, three discs before them, and the invisible appears. It is the one that made SOHO famous.",
        },
        { shown: ["lasco"], d: 13 },
      ),
      tour(
        "wind",
        "celias",
        10,
        34,
        3.6,
        "celias",
        {
          fr: "Trois autres ne regardent rien : ils goûtent. CELIAS, COSTEP et ERNE comptent les particules qui passent, une à une.",
          en: "Three others look at nothing: they taste. CELIAS, COSTEP and ERNE count the particles going by, one by one.",
        },
        { shown: ["celias", "costep", "erne"] },
      ),
      tour(
        "swan",
        "swanP",
        30,
        18,
        2.6,
        "swan",
        {
          fr: "Et SWAN tourne le dos au Soleil. Il cartographie tout le ciel, et voit le vent solaire creuser l'hydrogène entre les étoiles.",
          en: "And SWAN turns its back to the Sun. It maps the whole sky, and sees the solar wind carve the hydrogen between the stars.",
        },
        { shown: ["swanP", "swanM"] },
      ),
    ],
  },
  {
    id: "voyage",
    title: { fr: "Un million et demi de kilomètres", en: "A million and a half kilometres" },
    when: { fr: "Décembre 1995 – mars 1996", en: "December 1995 – March 1996" },
    shots: [
      {
        id: "transfer",
        d: 26,
        at: "1995-12-02T14:00:00Z",
        to: "1996-02-14T16:00:00Z",
        frame: "space",
        from: { look: [150, 60, 0], az: 100, el: 62, dist: 1300, fov: 45 },
        end: { look: [800, 0, 0], az: 78, el: 52, dist: 3400, fov: 45 },
        path: "transfer",
        say: {
          fr: "Quatre mois de route. Les trois et quatre décembre, une première correction, retardée par un coup de chaud puis par une alerte : la sonde se croit perdue et se retourne vers le Soleil. Le cinq janvier, la grande manœuvre : vingt-six mètres par seconde.",
          en: "Four months on the way. On the third and fourth of December, a first correction, delayed by overheating and then by an alarm: the probe thinks itself lost and turns back to the Sun. On the fifth of January, the great manoeuvre: twenty-six metres a second.",
        },
      },
      {
        id: "insertion",
        d: 22,
        at: "1996-02-14T16:00:00Z",
        to: "1996-08-14T00:00:00Z",
        frame: "space",
        from: { look: [800, 0, 0], az: 78, el: 52, dist: 3400, fov: 45 },
        end: { look: [1480, 0, 0], az: 20, el: 24, dist: 2300, fov: 45 },
        path: "halo",
        say: {
          fr: "Quatorze février 1996 : deux mètres quatre-vingt-quatre par seconde suffisent, et elle entre sur son orbite. Une orbite autour de rien. Ici, au point de Lagrange L1, la Terre et le Soleil tirent chacun de leur côté, et tout reste en équilibre.",
          en: "The fourteenth of February, 1996: two metres eighty-four a second are enough, and it enters its orbit. An orbit around nothing. Here, at the Lagrange point L1, the Earth and the Sun each pull their own way, and everything stays in balance.",
        },
      },
      {
        id: "place",
        d: 15,
        at: "1996-05-02T12:00:00Z",
        frame: "probe",
        from: { look: [0, 0, 0], az: 172, el: 62, dist: 12, fov: 46 },
        end: { look: [0.3, 0, 0], az: 200, el: 40, dist: 10, fov: 46 },
        say: {
          fr: "Pas de nuit, pas d'air, pas d'ombre de la Terre. Le deux mai 1996, SOHO se met au travail. Elle ne quittera plus le Soleil des yeux.",
          en: "No night, no air, no shadow of the Earth. On the second of May 1996, SOHO goes to work. It will not take its eyes off the Sun again.",
        },
      },
    ],
  },
  {
    id: "sun",
    title: { fr: "Le Soleil vu par SOHO", en: "The Sun as SOHO sees it" },
    when: { fr: "29 mars 2001, le maximum", en: "29 March 2001, the maximum" },
    shots: [
      {
        id: "disc",
        d: 20,
        at: "2001-03-29T07:00:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 0.95 },
        end: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 0.72 },
        img: "day",
        say: {
          fr: "Voici ce qu'elle voit, exactement où elle le voit. La même étoile, le même jour. D'abord sa surface, à six mille degrés, et ses taches. Puis l'hélium à quatre-vingt mille degrés. Un million. Un million et demi. Deux millions.",
          en: "This is what it sees, exactly where it sees it. The same star, the same day. First its surface, at six thousand degrees, and its spots. Then helium at eighty thousand degrees. A million. A million and a half. Two million.",
        },
      },
      {
        id: "corona",
        d: 17,
        at: "2001-03-29T07:20:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 2 },
        end: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 16 },
        img: "day",
        say: {
          fr: "Cachez le disque, et reculez. La couronne s'étend à des millions de kilomètres. Au bord de l'image, on est à trente rayons du Soleil. Les étoiles derrière sont les vraies : le ciel de ce jour-là.",
          en: "Hide the disc, and draw back. The corona reaches out for millions of kilometres. At the edge of the picture we are thirty radii from the Sun. The stars behind are the real ones: that day's sky.",
        },
      },
      {
        id: "cycle",
        d: 34,
        at: "1996-04-01T00:00:00Z",
        to: "2026-10-20T00:00:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 0.86 },
        img: "cycle",
        data: "cme",
        say: {
          fr: "Trente ans, deux images par an. Le Soleil respire : calme en 1996, furieux en 2001, presque éteint en 2008, puis il recommence. Le même instrument, la même étoile, presque trois cycles entiers. Personne ne l'avait jamais fait.",
          en: "Thirty years, two pictures a year. The Sun breathes: calm in 1996, furious in 2001, almost out in 2008, and then it begins again. The same instrument, the same star, almost three whole cycles. Nobody had ever done it.",
        },
      },
    ],
  },
  {
    id: "loss",
    title: { fr: "Perdue", en: "Lost" },
    when: { fr: "24 juin – 25 septembre 1998", en: "24 June – 25 September 1998" },
    shots: [
      {
        id: "gyros",
        d: 21,
        at: "1998-06-24T23:10:00Z",
        frame: "probe",
        from: { look: [0.3, 0, 0], az: 40, el: 30, dist: 11, fov: 42 },
        end: { look: [0.3, 0, 0], az: 12, el: 14, dist: 9, fov: 42 },
        data: "loss",
        say: {
          fr: "Vingt-quatre juin 1998, vingt-trois heures dix. Un réglage de routine des gyroscopes. Un seuil est resté sur la mauvaise position : la sonde croit tourner vingt fois trop vite, et passe en mode de secours. Personne ne sait encore que le gyroscope de ce mode est éteint.",
          en: "The twenty-fourth of June 1998, ten past eleven at night. A routine calibration of the gyroscopes. A threshold has been left at the wrong setting: the probe believes it is turning twenty times too fast, and drops into its emergency mode. Nobody knows yet that the gyroscope this mode relies on is switched off.",
        },
      },
      {
        id: "spin",
        d: 20,
        at: "1998-06-25T04:37:30Z",
        to: "1998-06-25T04:43:10Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 30, el: 20, dist: 14, fov: 44 },
        end: { look: [0, 0, 0], az: 70, el: 12, dist: 20, fov: 44 },
        data: "loss",
        say: {
          fr: "Quatre heures trente-huit. En voulant réparer, on coupe le seul gyroscope qui disait vrai. SOHO se met à tourner, de plus en plus vite : sept degrés par seconde. À quatre heures quarante-trois, elle se tait.",
          en: "Four thirty-eight. In trying to repair it, the only gyroscope telling the truth is switched off. SOHO begins to spin, faster and faster: seven degrees a second. At four forty-three, it falls silent.",
        },
      },
      {
        id: "dark",
        d: 20,
        at: "1998-07-10T00:00:00Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 200, el: -8, dist: 26, fov: 40 },
        end: { look: [0, 0, 0], az: 230, el: 6, dist: 15, fov: 40 },
        data: "loss",
        say: {
          fr: "Ses panneaux présentent la tranche au Soleil : plus de courant. À l'ombre, il fait moins soixante. Le carburant gèle dans les tuyaux. Elle tourne sur elle-même, un tour toutes les cinquante-trois secondes, à un million et demi de kilomètres de quiconque.",
          en: "Its arrays are edge-on to the Sun: no more power. In the shade it is sixty below. The fuel freezes in the pipes. It turns on itself, once every fifty-three seconds, a million and a half kilometres from anyone.",
        },
      },
      {
        id: "echo",
        d: 18,
        at: "1998-07-23T10:00:00Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 150, el: 40, dist: 30, fov: 36 },
        end: { look: [0, 0, 0], az: 172, el: 30, dist: 13, fov: 36 },
        data: "loss",
        say: {
          fr: "Vingt-trois juillet. Le radiotélescope d'Arecibo envoie cinq cent quatre-vingts kilowatts vers le vide. Une antenne de soixante-dix mètres, en Californie, écoute l'écho. Il y a un écho. Elle est là où on l'attendait.",
          en: "The twenty-third of July. The Arecibo radio telescope sends five hundred and eighty kilowatts into the void. A seventy-metre dish in California listens for the echo. There is an echo. It is where it was expected to be.",
        },
      },
      {
        id: "thaw",
        d: 21,
        at: "1998-08-03T22:51:00Z",
        to: "1998-09-16T05:40:00Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 172, el: 30, dist: 13, fov: 40 },
        end: { look: [0, 0, 0], az: 120, el: 24, dist: 10, fov: 40 },
        data: "loss",
        say: {
          fr: "Trois août : un battement de radio, quelques secondes à chaque tour. On recharge une batterie en répétant le même ordre dix heures de suite. Puis on dégèle : seize jours pour le réservoir, deux semaines et demie pour les tuyaux.",
          en: "The third of August: a heartbeat of radio, a few seconds at each turn. A battery is charged by repeating the same command for ten hours. Then comes the thaw: sixteen days for the tank, two and a half weeks for the pipes.",
        },
      },
      {
        id: "back",
        d: 20,
        at: "1998-09-16T15:20:00Z",
        to: "1998-09-16T18:36:00Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 100, el: 18, dist: 14, fov: 42 },
        end: { look: [0.2, 0, 0], az: 52, el: 32, dist: 10, fov: 42 },
        data: "loss",
        say: {
          fr: "Seize septembre, dix-huit heures trente-trois. Les propulseurs freinent la rotation, la sonde se retourne, et retrouve le Soleil. Les douze instruments avaient gelé, puis bouilli. Presque tous fonctionnent.",
          en: "The sixteenth of September, six thirty-three in the evening. The thrusters brake the spin, the probe turns round, and finds the Sun again. The twelve instruments had frozen, then baked. Almost all of them work.",
        },
      },
    ],
  },
  {
    id: "gyroless",
    title: { fr: "Sans gyroscope, sans antenne", en: "No gyroscope, no antenna" },
    when: { fr: "1998 – 2003", en: "1998 – 2003" },
    shots: [
      {
        id: "lastgyro",
        d: 20,
        at: "1998-12-21T12:00:00Z",
        frame: "probe",
        from: { look: "startrackers", az: -40, el: 22, dist: 4.5, fov: 40 },
        end: { look: "startrackers", az: -62, el: 16, dist: 3.2, fov: 40 },
        shown: ["startrackers"],
        card: "trackers",
        say: {
          fr: "Trois mois plus tard, le dernier gyroscope meurt. La sonde tient debout à coups de propulseurs, sept kilogrammes de carburant par semaine. À Toulouse et à Noordwijk, on écrit un nouveau logiciel. En février 1999, SOHO devient la première à voler sans gyroscope.",
          en: "Three months later, the last gyroscope dies. The probe is held up by its thrusters, at seven kilograms of fuel a week. In Toulouse and Noordwijk a new program is written. In February 1999, SOHO becomes the first to fly with no gyroscope at all.",
        },
      },
      {
        id: "antenna",
        d: 19,
        at: "2003-06-20T12:00:00Z",
        frame: "probe",
        from: { look: "hga", az: 30, el: -34, dist: 5, fov: 42 },
        end: { look: "hga", az: 74, el: -44, dist: 3.4, fov: 42 },
        shown: ["hga", "hgaBase"],
        card: "antenna",
        say: {
          fr: "Mai 2003. Le moteur de la grande antenne se bloque. Elle ne suivra plus la Terre. Pendant la moitié de chaque orbite, les images n'arriveraient plus.",
          en: "May 2003. The motor of the great antenna jams. It will no longer follow the Earth. For half of every orbit, the pictures would stop coming.",
        },
      },
      {
        id: "roll",
        d: 21,
        at: "2003-07-08T12:50:00Z",
        to: "2003-07-08T14:10:00Z",
        frame: "still",
        from: { look: [0, 0, 0], az: 30, el: 46, dist: 15, fov: 42 },
        end: { look: [0, 0, 0], az: 44, el: 52, dist: 13, fov: 42 },
        data: "rolls",
        say: {
          fr: "La solution tient en une phrase : si l'antenne ne peut plus tourner, tournons la sonde. Le huit juillet 2003, elle se met sur la tête. Trois mois plus tard, elle se remet à l'endroit. Elle n'a jamais arrêté depuis.",
          en: "The answer fits in one sentence: if the antenna can no longer turn, turn the probe. On the eighth of July 2003 it stands on its head. Three months later it stands up again. It has never stopped since.",
        },
      },
    ],
  },
  {
    id: "storm",
    title: { fr: "La tempête d'Halloween", en: "The Halloween storm" },
    when: { fr: "28 octobre 2003", en: "28 October 2003" },
    shots: [
      {
        id: "flare",
        d: 17,
        at: "2003-10-28T10:20:00Z",
        to: "2003-10-28T11:50:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 0.92 },
        end: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 0.78 },
        img: "halloweenEit",
        say: {
          fr: "Vingt-huit octobre 2003, onze heures dix. Une tache plus large que dix Terres explose, face à nous. L'éclair sature la caméra.",
          en: "The twenty-eighth of October 2003, ten past eleven. A spot wider than ten Earths explodes, facing us. The flash saturates the camera.",
        },
      },
      {
        id: "eruption",
        d: 16,
        at: "2003-10-28T10:30:00Z",
        to: "2003-10-28T12:54:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 3.7 },
        img: "halloweenC2",
        data: "cme",
        say: {
          fr: "Vingt minutes plus tard, la matière sort de derrière le disque, dans toutes les directions à la fois. Deux mille quatre cent cinquante-neuf kilomètres par seconde. Quand une éruption fait le tour du Soleil, c'est qu'elle vient vers vous.",
          en: "Twenty minutes later the matter comes out from behind the disc, in every direction at once. Two thousand four hundred and fifty-nine kilometres a second. When an eruption circles the whole Sun, it is coming at you.",
        },
      },
      {
        id: "snow",
        d: 18,
        at: "2003-10-28T10:42:00Z",
        to: "2003-10-28T16:42:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 16.5 },
        img: "halloweenC3",
        data: "particles",
        say: {
          fr: "Cette neige n'est pas dans le ciel. Ce sont des protons, lancés au tiers de la vitesse de la lumière, qui frappent la caméra elle-même. SOHO est dans la tempête. Elle continue de photographier.",
          en: "That snow is not in the sky. It is protons, thrown at a third of the speed of light, striking the camera itself. SOHO is inside the storm. It goes on taking pictures.",
        },
      },
      {
        id: "warning",
        d: 18,
        at: "2003-10-28T18:00:00Z",
        to: "2003-10-30T12:00:00Z",
        frame: "space",
        from: { look: [700, 0, 0], az: 150, el: 22, dist: 2600, fov: 46 },
        end: { look: [500, 0, 0], az: 172, el: 16, dist: 2200, fov: 46 },
        path: "halo",
        data: "wind",
        say: {
          fr: "Dix-neuf heures après, le choc atteint la Terre. Une panne en Suède, des aurores jusqu'en Floride, des avions détournés. Mais cette fois, on savait. Prévoir la météo de l'espace, c'est devenu possible ici.",
          en: "Nineteen hours later, the shock reaches the Earth. A blackout in Sweden, auroras down to Florida, airliners rerouted. But this time, people knew. Forecasting the weather of space became possible here.",
        },
      },
    ],
  },
  {
    id: "comets",
    title: { fr: "Cinq mille comètes", en: "Five thousand comets" },
    when: { fr: "1996 – aujourd'hui", en: "1996 – today" },
    shots: [
      {
        id: "mcnaught",
        d: 20,
        at: "2007-01-12T06:00:00Z",
        to: "2007-01-15T18:00:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 16.5 },
        img: "mcnaught",
        say: {
          fr: "Personne ne l'avait prévu : la machine à regarder le Soleil est la plus grande chasseuse de comètes de l'histoire. Janvier 2007, McNaught traverse le champ. Elle est si brillante que le détecteur déborde.",
          en: "Nobody had planned it: the machine that watches the Sun is the greatest comet hunter in history. January 2007, McNaught crosses the field. It is so bright that the detector overflows.",
        },
      },
      {
        id: "ison",
        d: 22,
        at: "2013-11-28T06:00:00Z",
        to: "2013-11-30T06:00:00Z",
        frame: "eye",
        from: { look: [0, 0, 0], az: 0, el: 0, dist: 0, fov: 16.5 },
        img: "ison",
        say: {
          fr: "Novembre 2013. ISON arrive du bord du système solaire et plonge vers le Soleil. Elle passe derrière le disque. Le monde entier attend de l'autre côté. Quelque chose ressort. Ce n'est plus une comète : un nuage de poussière, qui s'efface.",
          en: "November 2013. ISON comes from the edge of the solar system and dives at the Sun. It passes behind the disc. The whole world waits on the other side. Something comes out. It is no longer a comet: a cloud of dust, fading.",
        },
      },
      {
        id: "count",
        d: 17,
        at: "2024-03-25T12:00:00Z",
        frame: "probe",
        from: { look: "lasco", az: 160, el: 58, dist: 3.4, fov: 40 },
        end: { look: "lasco", az: 186, el: 66, dist: 2.2, fov: 40 },
        shown: ["lasco"],
        card: "lasco",
        say: {
          fr: "Le vingt-cinq mars 2024, un astronome amateur trouve la cinq millième. La plupart ont été découvertes ainsi, par des gens chez eux, dans ces images publiées pour tous, à travers ces trois trous.",
          en: "On the twenty-fifth of March 2024, an amateur astronomer finds the five thousandth. Most were found that way, by people at home, in these pictures published for everyone, through these three holes.",
        },
      },
    ],
  },
  {
    id: "today",
    title: { fr: "Trente et un ans", en: "Thirty-one years" },
    when: { fr: "Aujourd'hui", en: "Today" },
    shots: [
      {
        id: "all",
        d: 24,
        at: "1996-03-01T00:00:00Z",
        to: "2026-12-20T00:00:00Z",
        frame: "space",
        from: { look: [1480, 0, 0], az: 24, el: 30, dist: 2300, fov: 44 },
        end: { look: [1300, 0, 0], az: 74, el: 16, dist: 2900, fov: 44 },
        path: "all",
        data: "rolls",
        say: {
          fr: "Plus de soixante tours autour de L1. Près de cent retournements. Un trajet que voici en entier, jour après jour, tel que la NASA l'a mesuré.",
          en: "More than sixty loops around L1. Nearly a hundred rolls. A path shown here whole, day after day, as NASA measured it.",
        },
      },
      {
        id: "now",
        d: 22,
        at: "now",
        frame: "probe",
        from: { look: [0.4, 0, 0], az: 200, el: 30, dist: 8, fov: 42 },
        end: { look: [0, 0, 0], az: 330, el: 20, dist: 40, fov: 42 },
        say: {
          fr: "D'autres ont pris le relais, avec de meilleurs yeux. Elle, prévue pour deux ans, est toujours là, à cette minute, à cet endroit. Elle regarde le Soleil. Vous pouvez rester : la caméra est à vous.",
          en: "Others have taken over, with better eyes. Built for two years, it is still there, this very minute, in this very place. It is watching the Sun. You may stay: the camera is yours.",
        },
      },
    ],
  },
];
export const SHOTS = CHAPTERS.flatMap((c, k) => c.shots.map((s, i) => ({ chapter: k, index: i, shot: s })));

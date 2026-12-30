// The short version of SOHO's film (Sam, 29 Dec 2026: « une version 15 min et une version courte 3-4 min »): the same pictures, a part of some shots, its
// own words. Cut by soho-film-cut.ts --short; its words said by soho-film-voice.ts with the long one's.
import { FILM, type FilmShot } from "./soho-film";
import type { Cue } from "./soho-film-sound";

interface Part {
  id: string;
  /** the shot it is taken from (« perdue-echo »), where in it [s] — under 0: from its end */
  of: string;
  from: number;
  d: number;
  say?: [number, string][];
  cap?: [string, string];
  next?: FilmShot["next"];
}
const PARTS: Part[] = [
  {
    id: "eclipse",
    of: "prologue-eclipse",
    from: 0,
    d: 10,
    say: [[3, "En ce moment même, à un million et demi de kilomètres d'ici, une machine regarde le Soleil."]],
  },
  {
    id: "titre",
    of: "prologue-deux-ans",
    from: 0,
    d: 13,
    say: [[0.8, "On l'avait construite pour deux ans. C'était il y a trente et un ans."]],
    next: "fadeblack",
  },
  {
    id: "assemblage",
    of: "naissance-assemblage",
    from: 6,
    d: 9,
    say: [[0.6, "SOHO. Douze instruments, quatorze pays d'Europe, et une seule question : comment marche notre étoile ?"]],
    next: "fadeblack",
  },
  { id: "allumage", of: "lancement-allumage", from: 5.5, d: 6.5, next: "cut" },
  { id: "envol", of: "lancement-envol", from: 0, d: 6, cap: ["CAP CANAVERAL", "2 décembre 1995, 3 h 08 du matin"], next: "cut" },
  { id: "large", of: "lancement-large", from: 0, d: 5.5 },
  {
    id: "separation",
    of: "lancement-separation",
    from: -11,
    d: 10.5,
    say: [[1, "Seule dans le noir, elle cherche le Soleil, le trouve, et ouvre ses ailes."]],
  },
  {
    id: "halo",
    of: "voyage-halo",
    from: -13,
    d: 11,
    say: [
      [0.8, "Elle tourne autour d'un point vide, là où le Soleil et la Terre la retiennent entre eux. Jamais de nuit. Jamais d'ombre."],
    ],
    next: "fadeblack",
  },
  { id: "rotation", of: "regards-rotation", from: 1.5, d: 7, say: [[1, "Elle montre une étoile que nos yeux ne voient pas."]] },
  {
    id: "couronne",
    of: "regards-couronne",
    from: 3,
    d: 9.5,
    say: [[1, "En cachant le Soleil, elle fait apparaître sa couronne : des millions de kilomètres de lumière pâle."]],
  },
  { id: "ampoule", of: "regards-ampoule", from: 2, d: 5.5, next: "fadeblack" },
  {
    id: "vrille",
    of: "perdue-vrille",
    from: -15.5,
    d: 15,
    say: [
      [0.8, "Juin 1998. Une erreur, au sol. SOHO se met à tourner, de plus en plus vite."],
      [11, "Et puis, plus rien."],
    ],
    next: "fadeblack",
  },
  {
    id: "seule",
    of: "perdue-seule",
    from: 0,
    d: 10.5,
    say: [
      [0.8, "Pendant des semaines, on l'appelle, jour et nuit."],
      [6.6, "Elle ne répond pas."],
    ],
    next: "fadeblack",
  },
  {
    id: "echo",
    of: "perdue-echo",
    from: 0,
    d: 11,
    say: [
      [3.2, "Un écho."],
      [6, "Elle est là. Exactement où on l'attendait."],
    ],
  },
  {
    id: "retour",
    of: "perdue-retour",
    from: -16.5,
    d: 16,
    say: [
      [0.8, "On la réchauffe. On la dégèle. On freine sa rotation. Et trois mois après s'être perdue…"],
      [11.2, "SOHO retrouve le Soleil."],
    ],
    next: "fadeblack",
  },
  { id: "eruption", of: "tempete-halo-cme", from: 2, d: 7, say: [[0.8, "Octobre 2003. L'une des plus grandes tempêtes de sa vie."]] },
  { id: "neige", of: "tempete-neige", from: -9, d: 8, say: [[1, "Les protons aveuglent sa caméra. Elle continue de photographier."]] },
  {
    id: "aurore",
    of: "tempete-aurore-sol",
    from: 1,
    d: 8.5,
    say: [[1, "Grâce à elle, prévoir la météo de l'espace est devenu un métier."]],
    next: "fadeblack",
  },
  {
    id: "comete",
    of: "cometes-lovejoy",
    from: 2,
    d: 8,
    say: [[0.8, "Et sans que personne l'ait prévu, elle a trouvé plus de cinq mille comètes."]],
  },
  {
    id: "cycle",
    of: "trente-cycle",
    from: 10,
    d: 10.5,
    say: [[1.2, "La même étoile, le même œil, pendant presque trois cycles. Personne ne l'avait jamais fait."]],
    next: "fadeblack",
  },
  {
    id: "visite",
    of: "epilogue-visite",
    from: -10,
    d: 9.5,
    say: [[1, "Elle est toujours là. Et ici, on peut aller la voir, exactement où elle est."]],
  },
  {
    id: "fin",
    of: "epilogue-regarde",
    from: -18.5,
    d: 17,
    say: [
      [1.4, "On l'avait construite pour deux ans."],
      [6.5, "Elle regarde le Soleil."],
    ],
  },
];

export const SHORT = PARTS.map((p) => {
  const chapter = FILM.find((c) => p.of.startsWith(`${c.id}-`))!;
  const source = chapter.shots.find((s) => `${chapter.id}-${s.id}` === p.of);
  if (!source) throw Error(`short: no shot « ${p.of} »`);
  const shot: FilmShot = { ...source, d: p.d, say: p.say, cap: p.cap, capIn: 0.8, rest: 1, next: p.next };
  return { chapter: { ...chapter, title: undefined }, name: `court-${p.id}`, first: false, shot, of: p.of, from: p.from };
});

export const SHORT_SCORE: Cue[] = [
  { theme: "deep-space", from: "court-eclipse", to: "court-titre", db: -9, in: 1, fadeIn: 4, fadeOut: 3 },
  { theme: "new-worlds", from: "court-assemblage", to: "court-assemblage", db: -12, fadeIn: 2, fadeOut: 2 },
  { theme: "ascent", from: "court-envol", to: "court-separation", db: -10, at: 24, fadeIn: 5, fadeOut: 3 },
  { theme: "orbit-drift", from: "court-halo", to: "court-halo", db: -10, fadeIn: 2, fadeOut: 3 },
  { theme: "event-horizon", from: "court-rotation", to: "court-ampoule", db: -10, at: 36, fadeIn: 2, fadeOut: 3 },
  { theme: "docking", from: "court-vrille", to: "court-vrille", db: -12, out: 5, fadeIn: 2, fadeOut: 0.4 },
  { theme: "endurance", from: "court-echo", to: "court-retour", db: -10, in: 5, fadeIn: 5, fadeOut: 4 },
  { theme: "reentry", from: "court-eruption", to: "court-aurore", db: -10, at: 8, fadeIn: 1.5, fadeOut: 4 },
  { theme: "event-horizon", from: "court-comete", to: "court-cycle", db: -9, at: 60, fadeIn: 3, fadeOut: 3 },
  { theme: "orbit-drift", from: "court-visite", to: "court-fin", db: -8, at: 14, out: -21, fadeIn: 3, fadeOut: 20 },
];

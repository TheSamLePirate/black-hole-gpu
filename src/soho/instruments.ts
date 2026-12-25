// SOHO's twelve instruments and its own organs, as the visit tells them: what each is, what it does, what it found, its state today.
// Sources: Fleck & St. Cyr, « Solar and Heliospheric Observatory (SOHO) (1995) » (NTRS 20140017480: the instruments' table, the ends of
// operation), Domingo, Fleck & Poland 1995, the ESA and NASA pages of the mission, Short & Behuncik 1996 (thrusters, sensors).

import type { Text } from "../i18n";
import type { SohoPart } from "./parts";

export interface SohoCard {
  id: string;
  name: string;
  full: Text;
  /** the parts it is made of (the first: its label's place) */
  parts: SohoPart[];
  kind: "sun" | "corona" | "inside" | "wind" | "craft";
  /** what it is, what it gave */
  what: Text;
  found: Text;
  /** who made it */
  by: Text;
  /** its working life: from … to (null: still) */
  end: string | null;
  /** a few figures */
  facts: Text[];
}

export const SOHO_CARDS: SohoCard[] = [
  {
    id: "eit",
    name: "EIT",
    full: { fr: "Télescope imageur en ultraviolet extrême", en: "Extreme ultraviolet Imaging Telescope" },
    parts: ["eit"],
    kind: "sun",
    what: {
      fr: "Un télescope à quatre quartiers de miroir, chacun accordé à une couleur invisible : la même couronne vue à 80 000, 1 million, 1,5 million et 2 millions de degrés.",
      en: "A telescope whose mirror has four quadrants, each tuned to one invisible colour: the same corona seen at 80,000, 1 million, 1.5 million and 2 million degrees.",
    },
    found: {
      fr: "Les ondes qui balaient le Soleil entier après une éruption, qu'on appelle depuis « ondes EIT ».",
      en: "The waves that sweep across the whole Sun after an eruption, called “EIT waves” ever since.",
    },
    by: { fr: "IAS, Orsay (France)", en: "IAS, Orsay (France)" },
    end: null,
    facts: [
      { fr: "17,1 · 19,5 · 28,4 · 30,4 nm", en: "17.1 · 19.5 · 28.4 · 30.4 nm" },
      { fr: "1024 × 1024 pixels, le disque entier", en: "1024 × 1024 pixels, the full disc" },
      { fr: "Deux séries d'images par jour depuis 2010", en: "Two sets of images a day since 2010" },
    ],
  },
  {
    id: "lasco",
    name: "LASCO",
    full: { fr: "Coronographe à grand angle", en: "Large Angle and Spectrometric Coronagraph" },
    parts: ["lasco"],
    kind: "corona",
    what: {
      fr: "Trois coronographes, C1, C2 et C3 : un disque cache le Soleil, comme la Lune pendant une éclipse, et l'atmosphère du Soleil apparaît jusqu'à trente rayons solaires.",
      en: "Three coronagraphs, C1, C2 and C3: a disc hides the Sun, as the Moon does in an eclipse, and the Sun's atmosphere shows out to thirty solar radii.",
    },
    found: {
      fr: "Plus de quarante mille éjections de matière, et plus de cinq mille comètes : aucun autre instrument n'en a découvert autant.",
      en: "More than forty thousand eruptions of matter, and over five thousand comets: no other instrument has discovered as many.",
    },
    by: { fr: "Naval Research Laboratory (États-Unis)", en: "Naval Research Laboratory (USA)" },
    end: null,
    facts: [
      { fr: "C2 : 1,5 à 6 rayons solaires", en: "C2: 1.5 to 6 solar radii" },
      { fr: "C3 : 3,7 à 30 rayons solaires", en: "C3: 3.7 to 30 solar radii" },
      { fr: "C1 perdu dans le froid de l'été 1998", en: "C1 lost to the cold of the summer of 1998" },
    ],
  },
  {
    id: "mdi",
    name: "MDI",
    full: { fr: "Imageur Doppler de Michelson", en: "Michelson Doppler Imager" },
    parts: ["mdi"],
    kind: "inside",
    what: {
      fr: "Il mesure la vitesse de la surface du Soleil en un million de points : le Soleil sonne comme une cloche, et ses vibrations disent ce qu'il y a dessous.",
      en: "It measured the speed of the Sun's surface at a million points: the Sun rings like a bell, and its vibrations tell what lies beneath.",
    },
    found: {
      fr: "Les premières images sous une tache solaire, et la carte des taches de la face cachée.",
      en: "The first images beneath a sunspot, and a map of the spots on the far side.",
    },
    by: { fr: "Stanford / Lockheed Martin (États-Unis)", en: "Stanford / Lockheed Martin (USA)" },
    end: "2011-04-12",
    facts: [
      { fr: "Raie du nickel, 676,8 nm", en: "Nickel line, 676.8 nm" },
      { fr: "Plus de 1 700 articles", en: "More than 1,700 papers" },
      { fr: "Relayé par HMI, sur SDO", en: "Succeeded by HMI, on SDO" },
    ],
  },
  {
    id: "golf",
    name: "GOLF",
    full: { fr: "Oscillations globales à basse fréquence", en: "Global Oscillations at Low Frequencies" },
    parts: ["golf"],
    kind: "inside",
    what: {
      fr: "Une cellule de vapeur de sodium écoute le Soleil entier respirer, à quelques millimètres par seconde près, pour atteindre son cœur.",
      en: "A cell of sodium vapour listens to the whole Sun breathing, to a few millimetres a second, to reach its core.",
    },
    found: {
      fr: "La vitesse du son jusqu'au cœur : le Soleil était bien compris, c'étaient les neutrinos qui ne l'étaient pas.",
      en: "The speed of sound down to the core: the Sun was well understood, it was the neutrinos that were not.",
    },
    by: { fr: "IAS, Orsay (France)", en: "IAS, Orsay (France)" },
    end: null,
    facts: [{ fr: "Raies D du sodium, 589 nm", en: "Sodium D lines, 589 nm" }],
  },
  {
    id: "virgo",
    name: "VIRGO",
    full: { fr: "Variabilité de l'irradiance et oscillations de gravité", en: "Variability of solar Irradiance and Gravity Oscillations" },
    parts: ["virgo"],
    kind: "inside",
    what: {
      fr: "Des cavités noires pèsent toute la lumière du Soleil : la « constante solaire », 1 361 watts par mètre carré, qui n'en est pas une.",
      en: "Black cavities weigh all of the Sun's light: the “solar constant”, 1,361 watts per square metre, which is not one.",
    },
    found: {
      fr: "Un pour mille de variation entre le creux et le sommet du cycle : trop peu pour expliquer le réchauffement de la Terre.",
      en: "One part in a thousand between a cycle's low and its peak: too little to explain the Earth's warming.",
    },
    by: { fr: "PMOD/WRC, Davos (Suisse)", en: "PMOD/WRC, Davos (Switzerland)" },
    end: null,
    facts: [{ fr: "Deux radiomètres absolus, trois photomètres", en: "Two absolute radiometers, three photometers" }],
  },
  {
    id: "cds",
    name: "CDS",
    full: { fr: "Spectromètre de diagnostic coronal", en: "Coronal Diagnostic Spectrometer" },
    parts: ["cds"],
    kind: "sun",
    what: {
      fr: "Il sépare la lumière de la couronne en raies, de 15 à 80 nanomètres : chacune donne une température, une densité, une vitesse.",
      en: "It split the corona's light into lines, from 15 to 80 nanometres: each gives a temperature, a density, a speed.",
    },
    found: {
      fr: "Des tornades de plasma larges comme la Terre, près des pôles.",
      en: "Tornadoes of plasma as wide as the Earth, near the poles.",
    },
    by: { fr: "Rutherford Appleton Laboratory (Royaume-Uni)", en: "Rutherford Appleton Laboratory (UK)" },
    end: "2014-09-05",
    facts: [{ fr: "15 – 80 nm, 10 000 à plus d'un million de degrés", en: "15 – 80 nm, 10,000 to over a million degrees" }],
  },
  {
    id: "sumer",
    name: "SUMER",
    full: { fr: "Mesures du rayonnement ultraviolet du Soleil", en: "Solar Ultraviolet Measurements of Emitted Radiation" },
    parts: ["sumer"],
    kind: "sun",
    what: {
      fr: "Un spectromètre ultraviolet si fin qu'il voit le gaz monter ou descendre à un kilomètre par seconde.",
      en: "An ultraviolet spectrometer so fine that it saw gas rise or fall at a kilometre a second.",
    },
    found: {
      fr: "Le vent solaire rapide naît aux mailles du réseau magnétique, dans les trous de la couronne.",
      en: "The fast solar wind is born along the lanes of the magnetic network, in the corona's holes.",
    },
    by: { fr: "Max-Planck-Institut (Allemagne)", en: "Max Planck Institute (Germany)" },
    end: "2014-08-08",
    facts: [{ fr: "50 – 160 nm, 1 seconde d'arc", en: "50 – 160 nm, 1 arcsecond" }],
  },
  {
    id: "uvcs",
    name: "UVCS",
    full: { fr: "Spectromètre coronographe ultraviolet", en: "Ultraviolet Coronagraph Spectrometer" },
    parts: ["uvcs"],
    kind: "corona",
    what: {
      fr: "Le grand cylindre cuivré. Il regardait la couronne là où elle devient vent, entre un et dix rayons solaires.",
      en: "The great copper cylinder. It watched the corona where it becomes the wind, between one and ten solar radii.",
    },
    found: {
      fr: "L'oxygène y est chauffé à plus de cent millions de degrés, bien plus que les protons : personne ne s'y attendait.",
      en: "Oxygen is heated there to over a hundred million degrees, far more than the protons: nobody expected it.",
    },
    by: { fr: "Smithsonian Astrophysical Observatory (États-Unis)", en: "Smithsonian Astrophysical Observatory (USA)" },
    end: "2013-01-23",
    facts: [{ fr: "Hydrogène Lyman α, oxygène VI", en: "Hydrogen Lyman α, oxygen VI" }],
  },
  {
    id: "swan",
    name: "SWAN",
    full: { fr: "Anisotropies du vent solaire", en: "Solar Wind Anisotropies" },
    parts: ["swanP", "swanM"],
    kind: "wind",
    what: {
      fr: "Le seul qui tourne le dos au Soleil. Deux périscopes balaient tout le ciel et voient l'hydrogène interstellaire où le vent solaire le creuse.",
      en: "The only one with its back to the Sun. Two periscopes sweep the whole sky and see interstellar hydrogen where the solar wind carves it.",
    },
    found: {
      fr: "L'atmosphère d'hydrogène de la Terre s'étend au-delà de la Lune.",
      en: "The Earth's hydrogen atmosphere reaches beyond the Moon.",
    },
    by: { fr: "LATMOS (France) / FMI (Finlande)", en: "LATMOS (France) / FMI (Finland)" },
    end: null,
    facts: [{ fr: "Lyman α, 121,6 nm ; le ciel entier en un jour", en: "Lyman α, 121.6 nm; the whole sky in a day" }],
  },
  {
    id: "celias",
    name: "CELIAS",
    full: { fr: "Analyse des charges, éléments et isotopes", en: "Charge, Element and Isotope Analysis System" },
    parts: ["celias"],
    kind: "wind",
    what: {
      fr: "Il goûte le vent solaire qui passe : sa vitesse, sa densité, ses atomes. L'alerte arrive une heure avant la tempête.",
      en: "It tastes the solar wind as it goes by: its speed, its density, its atoms. The warning comes an hour before the storm.",
    },
    found: {
      fr: "Des isotopes rares jamais mesurés dans le vent solaire.",
      en: "Rare isotopes never measured before in the solar wind.",
    },
    by: { fr: "Université de Kiel / MPE (Allemagne)", en: "University of Kiel / MPE (Germany)" },
    end: null,
    facts: [{ fr: "Un moniteur de protons, une mesure toutes les 30 secondes", en: "A proton monitor, a reading every 30 seconds" }],
  },
  {
    id: "costep",
    name: "COSTEP",
    full: { fr: "Particules suprathermiques et énergétiques", en: "Comprehensive Suprathermal and Energetic Particle Analyzer" },
    parts: ["costep"],
    kind: "wind",
    what: {
      fr: "Il compte les électrons, les protons et l'hélium que le Soleil lance à grande vitesse.",
      en: "It counts the electrons, protons and helium the Sun throws at high speed.",
    },
    found: {
      fr: "Les électrons arrivent les premiers : ils annoncent la pluie de protons jusqu'à une heure à l'avance.",
      en: "The electrons come first: they announce the shower of protons up to an hour ahead.",
    },
    by: { fr: "Université de Kiel (Allemagne)", en: "University of Kiel (Germany)" },
    end: null,
    facts: [{ fr: "Protons 4 – 53 MeV, électrons 0,25 – 10 MeV", en: "Protons 4 – 53 MeV, electrons 0.25 – 10 MeV" }],
  },
  {
    id: "erne",
    name: "ERNE",
    full: { fr: "Noyaux et électrons relativistes", en: "Energetic and Relativistic Nuclei and Electron experiment" },
    parts: ["erne"],
    kind: "wind",
    what: {
      fr: "Il prend le relais aux plus hautes énergies, du proton au nickel.",
      en: "It takes over at the highest energies, from protons to nickel.",
    },
    found: {
      fr: "Comment les ondes de choc devant les éjections lancent les particules.",
      en: "How the shock waves ahead of eruptions launch the particles.",
    },
    by: { fr: "Université de Turku (Finlande)", en: "University of Turku (Finland)" },
    end: null,
    facts: [{ fr: "1,4 – 540 MeV par nucléon", en: "1.4 – 540 MeV per nucleon" }],
  },
  {
    id: "antenna",
    name: "HGA",
    full: { fr: "L'antenne à grand gain", en: "The high-gain antenna" },
    parts: ["hga", "hgaBase"],
    kind: "craft",
    what: {
      fr: "La parabole qui envoie les images : 200 kilobits par seconde sur 1,5 million de kilomètres.",
      en: "The dish that sends the images: 200 kilobits a second over 1.5 million kilometres.",
    },
    found: {
      fr: "Bloquée depuis mai 2003. Depuis, c'est la sonde entière qui se retourne pour elle.",
      en: "Stuck since May 2003. Since then the whole spacecraft turns over for it.",
    },
    by: { fr: "Matra Marconi Space", en: "Matra Marconi Space" },
    end: null,
    facts: [{ fr: "Réseau DSN de la NASA : Goldstone, Madrid, Canberra", en: "NASA's Deep Space Network: Goldstone, Madrid, Canberra" }],
  },
  {
    id: "thrusters",
    name: "AOCS",
    full: { fr: "Propulseurs et roues", en: "Thrusters and wheels" },
    parts: ["thrusters"],
    kind: "craft",
    what: {
      fr: "Huit paires de propulseurs de 4 newtons, et des roues à l'intérieur : elle vise le Soleil à une seconde d'arc près.",
      en: "Eight pairs of 4-newton thrusters, and wheels inside: it points at the Sun to an arcsecond.",
    },
    found: {
      fr: "251 kilogrammes d'hydrazine au départ. Trente ans après, il en reste.",
      en: "251 kilograms of hydrazine at launch. Thirty years on, there is some left.",
    },
    by: { fr: "Matra Marconi Space", en: "Matra Marconi Space" },
    end: null,
    facts: [
      { fr: "Un petit coup toutes les huit semaines pour rester sur l'orbite", en: "A nudge every eight weeks to stay on the orbit" },
    ],
  },
  {
    id: "trackers",
    name: "SSU",
    full: { fr: "Les viseurs d'étoiles", en: "The star trackers" },
    parts: ["startrackers"],
    kind: "craft",
    what: {
      fr: "Deux caméras dans de longs tubes noirs suivent une étoile : elles disent de combien la sonde a tourné sur elle-même.",
      en: "Two cameras in long black tubes follow a star: they tell how far the probe has rolled.",
    },
    found: {
      fr: "Sans gyroscope, ce sont elles qui tiennent le roulis.",
      en: "With no gyroscope left, they are what holds the roll.",
    },
    by: { fr: "Matra Marconi Space", en: "Matra Marconi Space" },
    end: null,
    facts: [{ fr: "Étoiles jusqu'à la magnitude 8", en: "Stars down to magnitude 8" }],
  },
  {
    id: "arrays",
    name: "SVM",
    full: { fr: "Module de service et panneaux", en: "Service module and arrays" },
    parts: ["svm", "innerP", "outerP", "yokeP", "innerM", "outerM", "yokeM"],
    kind: "craft",
    what: {
      fr: "Le socle : l'énergie, les ordinateurs, les réservoirs, la radio. Ses deux ailes font 9,5 mètres d'un bout à l'autre.",
      en: "The base: power, computers, tanks, radio. Its two wings span 9.5 metres tip to tip.",
    },
    found: {
      fr: "Prévue pour deux ans. Elle en a passé trente et un.",
      en: "Built for two years. It has lasted thirty-one.",
    },
    by: { fr: "Matra Marconi Space, Toulouse", en: "Matra Marconi Space, Toulouse" },
    end: null,
    facts: [{ fr: "1 850 kg au départ, 1 150 watts", en: "1,850 kg at launch, 1,150 watts" }],
  },
];
export const sohoCard = (id: string) => SOHO_CARDS.find((c) => c.id === id) ?? null;
/** the card a part belongs to */
export const cardOfPart = (p: SohoPart) => SOHO_CARDS.find((c) => c.parts.includes(p)) ?? null;

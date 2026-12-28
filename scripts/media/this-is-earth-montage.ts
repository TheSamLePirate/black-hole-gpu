// « This is Earth » (Sam, 20 Dec 2026: « Fais en un Full Documentary movie : This is Earth. AAA wow effect !! Légende qui dit ce qu'on
// regarde, AAA transitions » — « et à la fin "Do you KERR ?" »): the documentary cut of `promo-earth-immense`'s shots, filmed on two Macs.
// Its order, its captions (place, then what we are looking at), its transitions (cross-fades, a dip to black between the chapters), the
// title over the first shot and the closing cards. Two masters from the same cut: HDR10 (HEVC Main 10, PQ, BT.2020 — the films' own) and
// its SDR preview (H.264, BT.709). ffmpeg without drawtext here: the captions and cards drawn by ImageMagick, laid over as images —
// white in SDR, at SDR white's PQ level (≈ 203 cd/m², grey 150) in the HDR master.
//
//   bun scripts/media/this-is-earth-montage.ts [--film this-is-earth|observatoire|atlantis…] [--sdr] [--music <dir>] --out <dir> <shot dir>…    (each dir: shots.json, film-hdr.mp4, film-sdr-apercu.mp4)
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { $ } from "bun";
import { x265Hdr10Params } from "../../src/hdr10";
import { mendFilter, oddFramesOf } from "./film-mend";
import { type FilmSound, filmSound } from "./montage-sound";

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
if (outAt < 0) throw Error("--out <dir> required");
const OUT = resolve(args[outAt + 1]);
const filmAt = args.indexOf("--film");
const FILM_ID = filmAt < 0 ? "this-is-earth" : args[filmAt + 1];
const musicAt = args.indexOf("--music");
const MUSIC = musicAt < 0 ? "remote-results/music" : resolve(args[musicAt + 1]);
/** a test's films (SDR alone: film.mp4) cut before the real ones are filmed */
const SDR_ONLY = args.includes("--sdr");
const flagged = new Set([
  outAt,
  outAt + 1,
  ...(filmAt < 0 ? [] : [filmAt, filmAt + 1]),
  ...(musicAt < 0 ? [] : [musicAt, musicAt + 1]),
  args.indexOf("--sdr"),
]);
const SOURCES = args.filter((_, i) => !flagged.has(i)).map((d) => resolve(d));
mkdirSync(join(OUT, "cards"), { recursive: true });

/** the cut: each shot, its caption (title, line — an empty title: none), the transition into the next one ("fade" a cross-fade,
 *  "fadeblack" a dip, "cut" none: the parts of one shot filmed on two machines, joined end to end),
 *  the seconds cut from its start (`head`: Hubble's DSS2 magnified flat before its mosaic) and its end (`tail`: the Cévennes' blurred façade, the garden's wall, La Jument's whitened sea — 20 Dec 2026) */
type Cut = {
  name: string;
  title: string;
  line: string;
  next?: "fade" | "fadeblack" | "cut";
  tail?: number;
  head?: number;
  capIn?: number;
  hold?: number;
  /** its film's frames (from 1) shown as the one before: what film-mend.ts does not see — a sky in fine stripes, the Sun gone */
  odd?: number[];
}[];
const EARTH_CUT: Cut = [
  { name: "alpes", title: "MASSIF DU MONT-BLANC", line: "France · Italie — l’aube sur la mer de nuages" },
  { name: "fuji", title: "FUJI-SAN", line: "Japon — 3 776 m, au lever du soleil" },
  { name: "marseille", title: "MARSEILLE", line: "France — Notre-Dame de la Garde, sous le mistral" },
  { name: "seine", title: "PARIS", line: "La Seine sous la brume du matin", next: "fadeblack" },
  { name: "alexandre", title: "PONT ALEXANDRE-III", line: "Paris — 1900, ses Renommées dorées" },
  { name: "acier", title: "TOUR EIFFEL", line: "Paris — 330 m de fer puddlé, à l’heure dorée" },
  { name: "adolphe", title: "PONT ADOLPHE", line: "Luxembourg — deux arches au-dessus de la Pétrusse" },
  { name: "manhattan", title: "MANHATTAN", line: "New York — la ville s’allume", next: "fadeblack" },
  { name: "cevennes", title: "CÉVENNES", line: "Gard — les cumulus se forment", tail: 1.0 },
  { name: "jardins", title: "POMIER", line: "Saint-Jean-de-Valériscle — haies, clôtures, passages", tail: 1.8 },
  { name: "envol", title: "SAINT-JEAN-DE-VALÉRISCLE", line: "Gard — le village s’allume", next: "fadeblack" },
  { name: "canyon", title: "GRAND CANYON", line: "Arizona — 1 800 m de profondeur, au couchant" },
  { name: "etretat", title: "ÉTRETAT", line: "Normandie — la falaise sort du grain" },
  { name: "michel", title: "MONT-SAINT-MICHEL", line: "Normandie — l’abbaye au couchant" },
  { name: "hirtshals", title: "HIRTSHALS", line: "Danemark — l’orage gagne le port" },
  { name: "golden", title: "GOLDEN GATE", line: "San Francisco — le brouillard du Pacifique", next: "fadeblack" },
  { name: "fjord", title: "LOFOTEN", line: "Norvège — le soleil de minuit" },
  { name: "cordouan", title: "PHARE DE CORDOUAN", line: "Gironde — le roi des phares s’allume" },
  { name: "jument", title: "LA JUMENT", line: "Ouessant — dans la tempête", tail: 1.2 },
  { name: "creach", title: "LE CRÉAC’H", line: "Ouessant — puis toute la Bretagne, la nuit" },
];
/** « L'Observatoire » (Sam, 20 Dec 2026: « une vidéo promo observatoire ciel profond (tu laisses l'interface) … qui montre ce qu'on peut
 *  faire avec le télescope, le ciel profond et l'import Astro-TIFF et FITS, pour donner envie aux astrophotographes ») — `promo-observatoire`'s
 *  two acts: the survey sky, then the player's own files. Its interface kept: the captions above the survey strip, clear of the dock. */
const OBS_CUT: Cut = [
  { name: "orion", title: "PARANAL", line: "Chili — 2 635 m, l’un des ciels les plus noirs du monde" },
  { name: "m42", title: "M42 · NÉBULEUSE D’ORION", line: "Le relevé DSS2, chargé à la volée" },
  { name: "spectre", title: "TOUT LE SPECTRE", line: "Visible · 2MASS infrarouge proche · AllWISE · XMM rayons X" },
  { name: "hubble", title: "LE TRAPÈZE", line: "Jusqu’aux images de Hubble, au cœur d’Orion", head: 3.4 },
  { name: "cheval", title: "LA TÊTE DE CHEVAL", line: "Barnard 33, dans la ceinture d’Orion" },
  { name: "jupiter", title: "JUPITER", line: "Les planètes à leur vraie place, cette nuit-là", next: "fadeblack", capIn: 7.4, hold: 3.8 },
  { name: "fits", title: "VOTRE FITS", line: "NGC 1365 — glissé dans le jeu, étiré en asinh" },
  { name: "bandes", title: "BANDE PAR BANDE", line: "g · r · i · z séparées, teintées, additionnées" },
  { name: "tiff", title: "VOTRE ASTRO-TIFF", line: "16 bits, posé et calé sur le ciel par ses WCS" },
  { name: "crabe", title: "M1 · NÉBULEUSE DU CRABE", line: "Du visible à l’infrarouge d’AllWISE" },
  { name: "carene", title: "LA CARÈNE", line: "DSS2, puis les filaments de DECaPS", capIn: 5.8 },
  { name: "magellan", title: "LE GRAND NUAGE DE MAGELLAN", line: "Jusqu’à la Tarentule, à 160 000 années-lumière" },
  { name: "ciel", title: "TOUT LE CIEL", line: "Et la Voie lactée au-dessus de Paranal" },
];
// « Boats, Phares et Airliners » (Sam, 20 Dec 2026 — promo-boats.e2e.test.ts): one shot in two parts (0–48 s and 48–96 s, one a machine),
// joined end to end; its captions where the ship, the tower and the airliner come.
const BOATS_CUT: Cut = [
  { name: "navire-0", title: "GOLFE DE GASCOGNE", line: "Un porte-conteneurs de 300 m entre dans la Gironde", next: "cut" },
  { name: "phare-0", title: "PHARE DE CORDOUAN", line: "1611 — le roi des phares, à l’heure dorée", next: "cut", capIn: 4.5 },
  { name: "phare-47", title: "", line: "", next: "cut" },
  { name: "avion-47", title: "A320 · AU DÉPART DE BORDEAUX", line: "En montée vers 2 300 m, cap sur le couchant", capIn: 13 },
];
// « This is Edmunds » (Sam, 20 Dec 2026: « sur le modèle de This is Earth details, fais une super vidéo sur la planète Edmund avec tous
// les détails, les biomes, les POI, les arbres, les oiseaux… ») — promo-edmunds.e2e.test.ts's five chapters, a dip to black between them.
const EDMUNDS_CUT: Cut = [
  // (its first frame: a blue ring round the globe — the scene's first image after the cut from Brand's camp —, cut: 20 Dec 2026)
  { name: "monde", title: "EDMUNDS", line: "Système de Gargantua — un monde tourné pour toujours vers son étoile", head: 0.125 },
  { name: "descente", title: "LE CONTINENT ROUGE", line: "De 1 200 km d’altitude jusqu’à l’erg" },
  { name: "erg", title: "L’ERG DORÉ", line: "Des dunes ridées par le vent, à perte de vue" },
  { name: "arche", title: "LES ARCHES DE GRÈS", line: "Sculptées par le sable, sous un soleil qui ne se couche pas" },
  { name: "wolf", title: "LE SITE DE WOLF EDMUNDS", line: "Son module et sa balise, tels qu’il les a laissés" },
  { name: "camp", title: "LE CAMP DE BRAND", line: "La première base humaine, sur sa terrasse de 380 m", next: "fadeblack" },
  { name: "oasis", title: "L’OASIS DU CANYON", line: "Une forêt de K2 autour de son lagon" },
  { name: "arche-oasis", title: "L’ARCHE DU LAGON", line: "84 m de portée au-dessus des arbres" },
  { name: "mantas", title: "LES RAIES DU CIEL", line: "Elles tournent sur les ascendances, au-dessus du lagon" },
  { name: "striders", title: "LES ARPENTEURS", line: "Une harde qui paît à l’ombre des arbres" },
  { name: "cote", title: "LA CÔTE TURQUOISE", line: "Une station Lazarus face à la mer", next: "fadeblack" },
  { name: "caldera", title: "LA CALDEIRA D’OBSIDIENNE", line: "Sources chaudes, vapeurs et orgues de basalte" },
  { name: "cordillere", title: "LA CORDILLÈRE", line: "Des neiges à 5 000 m, sous le disque de K2" },
  { name: "pole", title: "LE PÔLE SUD", line: "K2 à 6° au-dessus de l’horizon, pour toujours", next: "fadeblack" },
  { name: "crepuscule", title: "LE TERMINATEUR", line: "Là où le jour finit : un crépuscule sans fin" },
  { name: "orage", title: "L’ORAGE", line: "Un front de nuages sur l’oasis" },
  { name: "fin", title: "", line: "" },
];
// (the documentary, 21 Dec 2026 — Sam: « de l'orbite aux biomes, les différentes météo, golden hour, midi… »: eight chapters, the
// light of each place K2's height there; promo-edmunds.e2e.test.ts FILM)
const EDMUNDS_DOC_CUT: Cut = [
  { name: "monde", title: "EDMUNDS", line: "Système de Gargantua — un monde tourné pour toujours vers son étoile", head: 0.125 },
  { name: "descente", title: "LA FACE DU JOUR", line: "De 1 200 km d’altitude, vers le point sous l’étoile" },
  { name: "plage-midi", title: "MIDI ÉTERNEL", line: "K2 à 84° — cocotiers et palmiers du voyageur face à la mer" },
  { name: "cote", title: "LA CÔTE TURQUOISE", line: "Une station Lazarus face à la mer" },
  {
    name: "savane-midi",
    title: "LA SAVANE DE MIDI",
    line: "Acacias, arbres de Josué et kokerbooms sous un soleil vertical",
    next: "fadeblack",
  },
  { name: "oasis", title: "L’OASIS DU CANYON", line: "Une forêt de K2 autour de son lagon" },
  { name: "arche-oasis", title: "L’ARCHE DU LAGON", line: "84 m de portée au-dessus des arbres" },
  { name: "nuee", title: "LES NUÉES", line: "Des vols d’étourneaux au-dessus de la canopée" },
  { name: "mantas", title: "LES RAIES DU CIEL", line: "Elles tournent sur les ascendances, au-dessus du lagon" },
  { name: "striders", title: "LES ARPENTEURS", line: "Une harde qui paît à l’ombre des arbres" },
  { name: "galerie", title: "LA GALERIE DU CANYON", line: "Eucalyptus fantômes, cèdres et cyprès le long de l’eau" },
  { name: "taiga", title: "LA TAÏGA ALPINE", line: "Épicéas et sapins argentés à 2 150 m", next: "fadeblack" },
  { name: "erg", title: "L’ERG DORÉ", line: "Des dunes ridées par le vent, à perte de vue" },
  { name: "arche", title: "LES ARCHES DE GRÈS", line: "Sculptées par le sable, sous un soleil qui ne se couche pas" },
  { name: "wolf", title: "LE SITE DE WOLF EDMUNDS", line: "Son module et sa balise, tels qu’il les a laissés" },
  { name: "camp", title: "LE CAMP DE BRAND", line: "La première base humaine, sur sa terrasse de 380 m", next: "fadeblack" },
  { name: "caldera", title: "LA CALDEIRA D’OBSIDIENNE", line: "Sources chaudes, vapeurs et orgues de basalte" },
  { name: "cordillere", title: "LA CORDILLÈRE", line: "Des neiges à 5 000 m, sous le disque de K2" },
  { name: "pole", title: "LE PÔLE SUD", line: "K2 à 6° au-dessus de l’horizon, pour toujours", next: "fadeblack" },
  { name: "nuages", title: "LE CIEL CHANGE", line: "Des nuages passent sur la taïga" },
  { name: "brouillard", title: "LE BROUILLARD", line: "La brume remplit la galerie du canyon" },

  { name: "orage", title: "L’ORAGE", line: "Un front de nuages sur l’oasis", next: "fadeblack" },
  { name: "savane-doree", title: "L’HEURE DORÉE", line: "Là où K2 reste à 13° — la savane à contre-jour" },
  { name: "oasis-doree", title: "LA FORÊT DES BAOBABS", line: "Baobabs, dragonniers et banians dans la lumière rasante" },
  { name: "taiga-doree", title: "LES CANYONS D’ALTITUDE", line: "1 450 m, K2 à 17° au-dessus des crêtes" },
  { name: "canyon-dore", title: "LE CANYON D’OR", line: "K2 à 10° sur les falaises" },
  { name: "cote-doree", title: "LA CÔTE DU COUCHANT", line: "Les palmiers face à la mer, K2 à 21°", next: "fadeblack" },
  { name: "crepuscule", title: "LE TERMINATEUR", line: "Là où le jour finit : un crépuscule sans fin" },
  { name: "canyon-crep", title: "LE DERNIER CANYON", line: "K2 à 4° : des ombres de plusieurs kilomètres" },
  { name: "cote-crep", title: "L’AUBE ÉTERNELLE", line: "Les mangroves, K2 à 6° à l’est, pour toujours" },
  { name: "nuit", title: "LA FACE DE LA NUIT", line: "Au-delà du terminateur, K2 ne se lève jamais" },
  { name: "fin", title: "", line: "" },
];
// « ATLANTIS » (Sam, 27 Dec 2026: « un film promo parfait, documentaire, sur la navette spatiale, les lancements, les missions ») —
// promo-shuttle.e2e.test.ts's six chapters: a launch at dawn, one by day, Hubble (STS-125), the station and the landing (STS-135).
const ATLANTIS_CUT: Cut = [
  { name: "pas-1", title: "KENNEDY, PAS DE TIR 39A", line: "Floride — un peu avant l’aube" },
  { name: "pas-2", title: "ATLANTIS", line: "L’une des cinq navettes qui ont volé dans l’espace, de 1981 à 2011" },
  { name: "pas-3", title: "LE BRAS DE L’ÉQUIPAGE", line: "La dernière passerelle avant l’espace", head: 1 / 24 },
  { name: "pas-4", title: "À BORD", line: "Cinq calculateurs, plus de deux mille commandes et affichages", next: "fade", head: 10 / 24 },
  {
    name: "pas-5",
    title: "T – 6 SECONDES",
    line: "Les trois moteurs s’allument l’un après l’autre",
    next: "cut",
    capIn: 5.3,
    head: 22 / 24,
    odd: [142],
  },
  { name: "pas-6", title: "DÉCOLLAGE", line: "Deux mille tonnes quittent le sol", next: "cut", capIn: 2.2 },
  { name: "pas-7", title: "", line: "", next: "cut", head: 13 / 24 },
  { name: "pas-8", title: "MACH 1", line: "L’air se condense autour du réservoir", next: "fadeblack", capIn: 1.4 },
  { name: "montee-1", title: "DEUX MINUTES", line: "45 km d’altitude — les boosters ont brûlé mille tonnes de poudre", next: "cut" },
  { name: "montee-2", title: "", line: "" },
  { name: "montee-3", title: "HUIT MINUTES ET DEMIE", line: "Près de 28 000 km/h — les moteurs s’éteignent", next: "cut" },
  { name: "montee-4", title: "LE RÉSERVOIR", line: "La seule grande pièce qui ne revient jamais", next: "fadeblack" },
  { name: "hubble-1", title: "HUBBLE", line: "Mission STS-125, mai 2009 — la cinquième et dernière visite" },
  { name: "hubble-2", title: "LE BRAS ROBOTIQUE", line: "Quinze mètres, six articulations", next: "cut" },
  { name: "hubble-3", title: "", line: "", next: "cut", head: 1 / 24 },
  { name: "hubble-4", title: "ONZE TONNES", line: "Déposées dans la soute, au centimètre près" },
  { name: "hubble-5", title: "", line: "", next: "cut" },
  { name: "hubble-6", title: "CINQ SORTIES DANS L’ESPACE", line: "Pour le réparer, une dernière fois", next: "fadeblack" },
  { name: "iss-1", title: "LA STATION SPATIALE", line: "Mission STS-135, juillet 2011 — le dernier vol d’une navette" },
  { name: "iss-2", title: "LE RETOURNEMENT", line: "Elle montre son bouclier : l’équipage de la station le photographie" },
  { name: "iss-3", title: "", line: "", next: "cut" },
  // (the Sun left out of 18 frames of 144 over the bay)
  {
    name: "iss-4",
    title: "",
    line: "",
    next: "cut",
    odd: [611, 619, 627, 628, 644, 647, 679, 699, 700, 703, 704, 708, 727, 728, 731, 732, 733, 741],
  },
  { name: "iss-5", title: "LE CONTACT", line: "Trois centimètres par seconde" },
  { name: "iss-6", title: "AMARRÉE", line: "Deux vaisseaux, une seule orbite", next: "fadeblack" },
  { name: "rentree-1", title: "LA RENTRÉE", line: "Jusqu’à 1 650 °C sur le nez et les bords d’attaque" },
  { name: "rentree-2", title: "", line: "", next: "fade" },
  { name: "rentree-3", title: "UN PLANEUR", line: "Sans moteur : une seule approche", next: "fade", head: 1 / 24 },
  { name: "piste-1", title: "KENNEDY", line: "21 juillet 2011, avant l’aube", next: "cut" },
  { name: "piste-2", title: "", line: "", next: "cut", head: 1 / 24 },
  { name: "piste-3", title: "", line: "", next: "fade" },
  { name: "piste-4", title: "ROUES ARRÊTÉES", line: "Après 135 vols, trente ans de navettes s’achèvent" },
  { name: "piste-5", title: "", line: "" },
];
type Film = {
  /** its sound: the game's under each shot, the music, the radio (none: a silent master, as the first films) */
  sound?: FilmSound;
  cut: Cut;
  /** its shots' odd frames — one or two badly drawn, alone (film-mend.ts) — shown as the frame before them */
  mend?: boolean;
  title: string;
  out: string;
  credits: string[];
  /** how long its credits stay [s] (4.5) */
  credS?: number;
  capY: number;
  /** a card after the last shot, before « Do you KERR ? » (big line, small line) */
  end?: [string, string];
  /** the title card's size (a long title smaller: « BOATS, PHARES ET AIRLINERS » ran off the image at 132) */
  titleSize?: number;
};
const FILMS: Record<string, Film> = {
  "this-is-earth": {
    cut: EARTH_CUT,
    title: "THIS IS EARTH",
    out: "this-is-earth",
    capY: 0,
    credits: [
      "Toutes les images sont rendues par le moteur du jeu, en WebGPU, image par image",
      "",
      "Relief et images : IGN · ETOPO 2022 (NOAA) · Copernicus Sentinel-2 (ESA WorldCover, EOX) · Mapzen Terrarium",
      "Bâtiments, routes, clôtures : © OpenStreetMap contributors (ODbL) · IGN BD TOPO · Overture Maps",
      "Ponts de Luxembourg : © ACT Luxembourg (CC0) · Phares : OpenStreetMap, Wikidata",
      "Tour Eiffel : shatlykxfree, Sketchfab (CC BY 4.0)",
    ],
  },
  observatoire: {
    cut: OBS_CUT,
    title: "L’OBSERVATOIRE",
    out: "observatoire",
    capY: 110,
    credits: [
      "Toutes les images sont rendues par le moteur du jeu, en WebGPU, image par image — l’interface telle que le joueur la voit",
      "",
      "Relevés du ciel : CDS Strasbourg, HiPS et hips2fits (Aladin) · DSS2 (STScI/Caltech) · 2MASS (UMass/IPAC)",
      "AllWISE (NASA/JPL-Caltech) · XMM-Newton (ESA) · Hubble (NASA/ESA, HLA) · DECaPS (NOIRLab)",
      "DESI Legacy Imaging Surveys DR10 (NOIRLab)",
      "Fichiers FITS et Astro-TIFF de NGC 1365 : découpe DESI DR10, servie par le CDS",
    ],
  },
  boats: {
    cut: BOATS_CUT,
    title: "BOATS, PHARES ET AIRLINERS",
    out: "boats-phares-airliners",
    capY: 0,
    end: ["THIS IS EARTH", "and it is full of life"],
    titleSize: 84,
    credits: [
      "Toutes les images sont rendues par le moteur du jeu, en WebGPU, image par image — un seul plan, caméra libre",
      "",
      "Navires et avion inventés pour le film, décrits comme l’AIS et l’ADS-B les décriraient",
      "Relief et images : IGN · ETOPO 2022 (NOAA) · Copernicus Sentinel-2 (ESA WorldCover, EOX) · Mapzen Terrarium",
      "Phares : © OpenStreetMap contributors (ODbL), Wikidata · Cordouan modélisé d’après ses sources",
    ],
  },
  edmunds: {
    cut: EDMUNDS_CUT,
    title: "THIS IS EDMUNDS",
    out: "this-is-edmunds",
    capY: 0,
    end: ["THIS IS EDMUNDS", "un monde de l’autre côté du trou de ver"],
    credits: [
      "Toutes les images sont rendues par le moteur du jeu, en WebGPU, image par image — caméra libre",
      "",
      "Edmunds : un monde du jeu — relief, biomes, forêts, faune, nuages et météo générés par le moteur",
      "Éclairé par K2, une étoile en rotation synchrone — la lumière de chaque lieu est fixe",
      "Système de Gargantua : la métrique de Kerr, tracée par le moteur",
    ],
  },
  "edmunds-doc": {
    cut: EDMUNDS_DOC_CUT,
    title: "THIS IS EDMUNDS",
    out: "this-is-edmunds-documentaire",
    capY: 0,
    end: ["THIS IS EDMUNDS", "un monde de l’autre côté du trou de ver"],
    credits: [
      "Toutes les images sont rendues par le moteur du jeu, en WebGPU, image par image — caméra libre",
      "",
      "Edmunds : un monde du jeu — relief, biomes, forêts, faune, nuages et météo générés par le moteur",
      "Vingt-quatre espèces d’arbres dans cinq biomes · nuées, raies du ciel et arpenteurs",
      "Éclairé par K2, une étoile en rotation synchrone — la lumière de chaque lieu est fixe : midi, heure dorée, crépuscule sont des lieux",
      "Système de Gargantua : la métrique de Kerr, tracée par le moteur",
    ],
  },
};
FILMS.atlantis = {
  cut: ATLANTIS_CUT,
  mend: true,
  title: "ATLANTIS",
  out: "atlantis",
  credS: 7.5,
  capY: 0,
  end: ["135 VOLS · 355 PERSONNES", "À la mémoire des équipages de Challenger et de Columbia"],
  titleSize: 120,
  sound: {
    music: [
      { theme: "orbit-drift", from: "pas-1", to: "pas-4", db: -7, fadeIn: 3, fadeOut: 4 },
      { theme: "endurance", from: "montee-1", to: "montee-4", db: -9, fadeIn: 3, fadeOut: 3 },
      { theme: "event-horizon", from: "hubble-1", to: "hubble-6", db: -7, fadeIn: 2, fadeOut: 3 },
      { theme: "docking", from: "iss-1", to: "iss-6", db: -8, fadeIn: 2, fadeOut: 3 },
      { theme: "endurance", from: "rentree-1", to: "piste-1", db: -10, at: 20, fadeIn: 3, fadeOut: 4 },
      { theme: "orbit-drift", from: "piste-3", to: "piste-5", db: -6, fadeIn: 3, fadeOut: 18 },
    ],
    radio: [
      { shot: "pas-4", at: 1.2, id: "capcom", text: "Atlantis, close and lock your visors. Have a great flight." },
      { shot: "pas-5", at: 1.0, id: "flight", text: "Ten. Nine. Eight. Seven. We have a go for main engine start." },
      { shot: "pas-6", at: 1.0, id: "flight", text: "Booster ignition, and lift-off of space shuttle Atlantis." },
      { shot: "pas-6", at: 10.5, id: "cdr", text: "Houston, Atlantis. Roll program." },
      { shot: "pas-6", at: 13.4, id: "capcom", text: "Roger roll, Atlantis." },
      { shot: "pas-8", at: 2.2, id: "capcom", text: "Atlantis, go at throttle up." },
      { shot: "montee-3", at: 1.0, id: "cdr", text: "Houston, Atlantis. MECO." },
      { shot: "hubble-3", at: 3.4, id: "cdr", text: "Houston, Atlantis. Hubble has arrived on board." },
      { shot: "iss-5", at: 4.6, id: "cdr", text: "Houston, Station. Capture confirmed." },
      { shot: "piste-4", at: 1.0, id: "cdr", text: "Houston, Atlantis. Wheels stop." },
    ],
  },
  credits: [
    "Toutes les images sont rendues par le moteur du jeu, en WebGPU, image par image ; les vols sont pilotés par ses autopilotes",
    "Les voix de la radio sont synthétiques, et leurs phrases reconstituées",
    "",
    "La navette : FlightGear, SpaceShuttle (GPL v2) · son poste de pilotage : Chris Kuhn (CC BY 3.0)",
    "Chiffres et déroulé : NASA · orbite de la station : CelesTrak",
    "Relief et images : USGS · ETOPO 2022 (NOAA) · Copernicus Sentinel-2 (ESA WorldCover, EOX) · © OpenStreetMap contributors (ODbL)",
  ],
};
const FILM = FILMS[FILM_ID];
if (!FILM) throw Error(`--film ${FILM_ID}: one of ${Object.keys(FILMS).join(", ")}`);
const CUT = FILM.cut;
const FPS = 24;
const XF = 0.8; // a cross-fade [s]
const DIP = 1.3; // a dip to black [s]
const HEAD = 1.0; // black before the first shot [s]
const TAIL = 0.8; // black after the last shot, before the cards [s]
const CAP_IN = 0.9; // a caption's appearance after its shot's start [s] (a shot's own `capIn`: once what it names is on screen)
const CAP_S = 3.6; // its length [s]

// (the shots: which source film holds each, its frames — shots.json's first…last, 1-based)
type Src = { dir: string; shots: { name: string; frames: number[] }[]; peak: number; mend: string };
const srcs: Src[] = [];
/** a source's SDR film: an HDR film's preview, or the film itself */
const sdrFile = (dir: string) => (existsSync(join(dir, "film-sdr-apercu.mp4")) ? "film-sdr-apercu.mp4" : "film.mp4");
for (const dir of SOURCES) {
  const shots = (await Bun.file(join(dir, "shots.json")).json()).shots as Src["shots"];
  const cuts = await Bun.file(join(dir, "cuts.json")).json();
  for (const f of SDR_ONLY ? [sdrFile(dir)] : ["film-hdr.mp4", "film-sdr-apercu.mp4"])
    if (!existsSync(join(dir, f))) throw Error(`${dir}: ${f} missing`);
  srcs.push({ dir, shots, peak: cuts.render?.hdr?.peakNits ?? 1000, mend: "" });
}
const where = CUT.map((c) => {
  const s = srcs.findIndex((s) => s.shots.some((x) => x.name === c.name));
  if (s < 0) throw Error(`shot ${c.name} in no source`);
  const sh = srcs[s].shots.find((x) => x.name === c.name)!;
  return { src: s, a: sh.frames[0] - 1 + Math.round((c.head ?? 0) * FPS), b: sh.frames[2] - 1 - Math.round((c.tail ?? 0) * FPS), ...c };
});
if (FILM.mend)
  await Promise.all(
    srcs.map(async (s, i) => {
      const said = where.filter((w) => w.src === i).flatMap((w) => w.odd ?? []);
      const odd = [...new Set([...(await oddFramesOf(join(s.dir, sdrFile(s.dir)))), ...said.map((n) => n - 1)])].sort((a, b) => a - b);
      s.mend = mendFilter(odd, FPS);
      if (odd.length) console.log(`${s.dir.split("/").slice(-3)[0]}: frames mended ${odd.map((n) => n + 1).join(", ")}`);
    }),
  );

// (the cards: a caption a shot; the title; the closing two. ImageMagick called with an argument array, not Bun's shell: its
// escaping repeated part of a string holding an accented capital — « CCÉVENNES », « SAINT-JEAN-DE-VALSAINT-JEAN-DE-VALÉRISCL »)
async function magick(...args: string[]) {
  const p = Bun.spawn(["magick", ...args], { stderr: "inherit" });
  if ((await p.exited) !== 0) throw Error(`magick ${args.at(-1)}: exit ${p.exitCode}`);
}
async function caption(file: string, title: string, line: string, grey: number) {
  const fill = `rgb(${grey},${grey},${grey})`;
  await magick(
    "-size",
    "1920x1080",
    "xc:none",
    "-gravity",
    "SouthWest",
    "-fill",
    fill,
    "-font",
    "Avenir-Next-Demi-Bold",
    "-pointsize",
    "50",
    "-kerning",
    "6",
    "-annotate",
    `+118+${150 + FILM.capY}`,
    title,
    "-font",
    "Avenir-Next-Regular",
    "-pointsize",
    "29",
    "-kerning",
    "1.5",
    "-annotate",
    `+121+${104 + FILM.capY}`,
    line,
    `${file}.txt.png`,
  );
  await magick(
    `${file}.txt.png`,
    "(",
    "+clone",
    "-background",
    "black",
    "-shadow",
    "75x7+0+2",
    ")",
    "+swap",
    "-background",
    "none",
    "-layers",
    "merge",
    "+repage",
    "-crop",
    "1920x1080+0+0",
    "+repage",
    file,
  );
}
async function card(file: string, big: string, small: string, grey: number, wanted = 128) {
  const size = Math.round(Math.min(wanted, (wanted * 15) / big.length)); // (a long line keeps inside the picture)
  const fill = `rgb(${grey},${grey},${grey})`;
  const dim = `rgb(${Math.round(grey * 0.72)},${Math.round(grey * 0.72)},${Math.round(grey * 0.72)})`;
  await magick(
    "-size",
    "1920x1080",
    "xc:none",
    "-gravity",
    "Center",
    "-fill",
    fill,
    "-font",
    "Avenir-Light",
    "-pointsize",
    String(size),
    "-kerning",
    "24",
    "-annotate",
    "+0-20",
    big,
    "-fill",
    dim,
    "-font",
    "Avenir-Next-Regular",
    "-pointsize",
    "30",
    "-kerning",
    "8",
    "-annotate",
    "+0+110",
    small,
    file,
  );
}
async function credits(file: string, grey: number) {
  const fill = `rgb(${Math.round(grey * 0.8)},${Math.round(grey * 0.8)},${Math.round(grey * 0.8)})`;
  const text = FILM.credits.join("\n");
  await magick(
    "-size",
    "1920x1080",
    "xc:none",
    "-gravity",
    "Center",
    "-fill",
    fill,
    "-font",
    "Avenir-Next-Regular",
    "-pointsize",
    "26",
    "-interline-spacing",
    "14",
    "-annotate",
    "+0+0",
    text,
    file,
  );
}
for (const [kind, grey] of [
  ["sdr", 255],
  ["hdr", 150],
] as const) {
  for (const [i, c] of CUT.entries()) if (c.title) await caption(join(OUT, "cards", `${kind}-cap-${i}.png`), c.title, c.line, grey);
  await card(join(OUT, "cards", `${kind}-title.png`), FILM.title, "", grey, FILM.titleSize ?? 132);
  await card(join(OUT, "cards", `${kind}-kerr.png`), "Do you KERR ?", "KERR · par SamLePirate", grey, 120);
  if (FILM.end) await card(join(OUT, "cards", `${kind}-end.png`), FILM.end[0], FILM.end[1], grey, 132);
  await credits(join(OUT, "cards", `${kind}-credits.png`), grey);
}

// (the timeline: each shot's start on the cut, the transitions overlapping)
const len = where.map((w) => (w.b - w.a + 1) / FPS + (w.hold ?? 0));
const starts: number[] = [HEAD];
const overlap = (n: Cut[number]["next"]) => (n === "fadeblack" ? DIP : n === "cut" ? 0 : XF);
for (let i = 1; i < where.length; i++) starts.push(starts[i - 1] + len[i - 1] - overlap(where[i - 1].next));
const showEnd = starts.at(-1)! + len.at(-1)!;
// (the film's own end card on black after its last shot — laid over the airliner it hid it, its small line unreadable on the bright sky)
const END_S = 5.2;
const END_AT = showEnd + TAIL;
const KERR_AT = FILM.end ? END_AT + END_S + 0.6 : showEnd + TAIL;
const KERR_S = 4.2;
const CRED_AT = KERR_AT + KERR_S + 0.3;
const CRED_S = FILM.credS ?? 4.5;
const TOTAL = CRED_AT + CRED_S + 0.5;
const TITLE_AT = HEAD + 0.6;
const TITLE_S = 4.2;

// (the sound, once for both masters: each shot's own, crossfaded with the picture; the music; the radio)
const SOUND = FILM.sound
  ? await filmSound({
      sound: FILM.sound,
      shots: where.map((w, i) => ({
        name: w.name,
        wav: join(srcs[w.src].dir, "film.wav"),
        from: w.a / FPS,
        at: starts[i],
        s: (w.b - w.a + 1) / FPS,
        fadeIn: i === 0 ? 1.6 : Math.max(overlap(where[i - 1].next), 0.03),
        fadeOut: i === where.length - 1 ? 1.4 : Math.max(overlap(w.next), 0.03),
      })),
      total: TOTAL,
      fps: FPS,
      out: join(OUT, "sound"),
      music: MUSIC,
    })
  : null;

async function master(kind: "hdr" | "sdr") {
  const pix = kind === "hdr" ? "yuv420p10le" : "yuv420p";
  const inputs: string[] = [];
  for (const s of srcs) inputs.push("-i", join(s.dir, kind === "hdr" ? "film-hdr.mp4" : sdrFile(s.dir)));
  const cards: { png: string; at: number; s: number }[] = [
    { png: `${kind}-title.png`, at: TITLE_AT, s: TITLE_S },
    ...CUT.flatMap((c, i) =>
      c.title
        ? [
            {
              png: `${kind}-cap-${i}.png`,
              at: i === 0 ? TITLE_AT + TITLE_S + 0.3 : starts[i] + (c.capIn ?? CAP_IN),
              s: i === 0 ? 3.2 : CAP_S,
            },
          ]
        : [],
    ),
    ...(FILM.end ? [{ png: `${kind}-end.png`, at: END_AT, s: END_S }] : []),
    { png: `${kind}-kerr.png`, at: KERR_AT, s: KERR_S },
    { png: `${kind}-credits.png`, at: CRED_AT, s: CRED_S },
  ];
  for (const c of cards) inputs.push("-loop", "1", "-framerate", String(FPS), "-t", String(c.s), "-i", join(OUT, "cards", c.png));
  const g: string[] = [];
  // (each source split into its shots)
  for (const [si, s] of srcs.entries()) {
    const mine = where.map((w, i) => ({ w, i })).filter((x) => x.w.src === si);
    if (!mine.length) continue;
    g.push(
      `[${si}:v]${s.mend ? `${s.mend},` : ""}format=${pix}${SDR_ONLY ? ",scale=1920:1080:flags=lanczos,setsar=1" : ""},split=${mine.length}${mine.map((x) => `[r${x.i}]`).join("")}`,
    );
    for (const { w, i } of mine)
      g.push(
        `[r${i}]trim=start_frame=${w.a}:end_frame=${w.b + 1},setpts=PTS-STARTPTS,settb=AVTB${w.hold ? `,tpad=stop_mode=clone:stop_duration=${w.hold}` : ""}[s${i}]`,
      );
  }
  // (the head: black, then the first shot fading in from it)
  g.push(`[s0]tpad=start_duration=${HEAD}:color=black,fade=t=in:st=${HEAD}:d=1.6[x0]`);
  for (let i = 1; i < where.length; i++) {
    const t = where[i - 1].next ?? "fade";
    const off = starts[i];
    // (a cut: the next part straight after — one shot filmed in two parts)
    if (t === "cut") g.push(`[x${i - 1}][s${i}]concat=n=2:v=1:a=0[x${i}]`);
    else g.push(`[x${i - 1}][s${i}]xfade=transition=${t}:duration=${t === "fadeblack" ? DIP : XF}:offset=${off.toFixed(4)}[x${i}]`);
  }
  // (the tail: the last shot to black, black under the closing cards)
  const last = where.length - 1;
  g.push(`[x${last}]fade=t=out:st=${(showEnd - 1.4).toFixed(4)}:d=1.4,tpad=stop_duration=${(TOTAL - showEnd).toFixed(4)}:color=black[v0]`);
  // (the cards laid over, each faded in and out, at its time)
  for (const [k, c] of cards.entries()) {
    const idx = srcs.length + k;
    const fin = Math.min(1.0, c.s / 4);
    g.push(
      `[${idx}:v]format=rgba,fade=t=in:st=0:d=${fin}:alpha=1,fade=t=out:st=${(c.s - fin).toFixed(3)}:d=${fin}:alpha=1,setpts=PTS-STARTPTS+${c.at.toFixed(4)}/TB[c${k}]`,
    );
    g.push(`[v${k}][c${k}]overlay=eof_action=pass:format=auto[v${k + 1}]`);
  }
  g.push(
    `[v${cards.length}]format=${pix}${kind === "sdr" ? ",setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709" : ""},trim=duration=${TOTAL.toFixed(4)}[out]`,
  );
  const graph = join(OUT, `${kind}.filter`);
  await Bun.write(graph, g.join(";\n"));
  const out = join(OUT, kind === "hdr" ? `${FILM.out}-hdr10.mp4` : `${FILM.out}-sdr.mp4`);
  const enc =
    kind === "hdr"
      ? [
          "-c:v",
          "libx265",
          "-preset",
          process.env.TIE_PRESET ?? "medium",
          "-crf",
          "15",
          "-pix_fmt",
          "yuv420p10le",
          "-tag:v",
          "hvc1",
          "-x265-params",
          x265Hdr10Params(Math.max(...srcs.map((s) => s.peak))),
          "-color_primaries",
          "bt2020",
          "-color_trc",
          "smpte2084",
          "-colorspace",
          "bt2020nc",
        ]
      : [
          "-c:v",
          "libx264",
          "-preset",
          "slow",
          "-crf",
          "15",
          "-pix_fmt",
          "yuv420p",
          "-color_primaries",
          "bt709",
          "-color_trc",
          "bt709",
          "-colorspace",
          "bt709",
        ];
  const sound = SOUND ? ["-i", SOUND] : [];
  const mapped = SOUND ? ["-map", `${srcs.length + cards.length}:a`, "-c:a", "aac", "-b:a", "256k"] : [];
  await $`ffmpeg -v error -y ${inputs} ${sound} -/filter_complex ${graph} -map [out] ${mapped} -r ${FPS} ${enc} -movflags +faststart ${out}`;
  const p =
    await $`ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames,width,height,pix_fmt,color_transfer -of json ${out}`.json();
  console.log(kind, JSON.stringify(p.streams[0]), `${TOTAL.toFixed(2)} s expected`);
  return out;
}
const which = SDR_ONLY ? "sdr" : process.env.TIE_ONLY;
// (both at once: each spends most of its time laying the cards over, on one core — TIE_ONLY=none: the cards and the sound alone)
await Promise.all((["sdr", "hdr"] as const).filter((k) => !which || which === k).map(master));
await Bun.write(
  join(OUT, "chapitres.txt"),
  `${CUT.map((c, i) => (c.title ? `${new Date(starts[i] * 1000).toISOString().slice(14, 19)}  ${c.title} — ${c.line}\n` : "")).join("")}${FILM.end ? `${new Date(END_AT * 1000).toISOString().slice(14, 19)}  ${FILM.end.join(" — ")}\n` : ""}${new Date(KERR_AT * 1000).toISOString().slice(14, 19)}  Do you KERR ?\n`,
);

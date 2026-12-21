// « This is Earth » (Sam, 20 Dec 2026: « Fais en un Full Documentary movie : This is Earth. AAA wow effect !! Légende qui dit ce qu'on
// regarde, AAA transitions » — « et à la fin "Do you KERR ?" »): the documentary cut of `promo-earth-immense`'s shots, filmed on two Macs.
// Its order, its captions (place, then what we are looking at), its transitions (cross-fades, a dip to black between the chapters), the
// title over the first shot and the closing cards. Two masters from the same cut: HDR10 (HEVC Main 10, PQ, BT.2020 — the films' own) and
// its SDR preview (H.264, BT.709). ffmpeg without drawtext here: the captions and cards drawn by ImageMagick, laid over as images —
// white in SDR, at SDR white's PQ level (≈ 203 cd/m², grey 150) in the HDR master.
//
//   bun scripts/media/this-is-earth-montage.ts [--film this-is-earth|observatoire] --out <dir> <shot dir>…    (each dir: shots.json, film-hdr.mp4, film-sdr-apercu.mp4)
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { $ } from "bun";
import { x265Hdr10Params } from "../../src/hdr10";

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
if (outAt < 0) throw Error("--out <dir> required");
const OUT = resolve(args[outAt + 1]);
const filmAt = args.indexOf("--film");
const FILM_ID = filmAt < 0 ? "this-is-earth" : args[filmAt + 1];
const flagged = new Set([outAt, outAt + 1, ...(filmAt < 0 ? [] : [filmAt, filmAt + 1])]);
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
type Film = {
  cut: Cut;
  title: string;
  out: string;
  credits: string[];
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
type Src = { dir: string; shots: { name: string; frames: number[] }[]; peak: number };
const srcs: Src[] = [];
for (const dir of SOURCES) {
  const shots = (await Bun.file(join(dir, "shots.json")).json()).shots as Src["shots"];
  const cuts = await Bun.file(join(dir, "cuts.json")).json();
  for (const f of ["film-hdr.mp4", "film-sdr-apercu.mp4"]) if (!existsSync(join(dir, f))) throw Error(`${dir}: ${f} missing`);
  srcs.push({ dir, shots, peak: cuts.render?.hdr?.peakNits ?? 1000 });
}
const where = CUT.map((c) => {
  const s = srcs.findIndex((s) => s.shots.some((x) => x.name === c.name));
  if (s < 0) throw Error(`shot ${c.name} in no source`);
  const sh = srcs[s].shots.find((x) => x.name === c.name)!;
  return { src: s, a: sh.frames[0] - 1 + Math.round((c.head ?? 0) * FPS), b: sh.frames[2] - 1 - Math.round((c.tail ?? 0) * FPS), ...c };
});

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
async function card(file: string, big: string, small: string, grey: number, size = 128) {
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
const CRED_S = 4.5;
const TOTAL = CRED_AT + CRED_S + 0.5;
const TITLE_AT = HEAD + 0.6;
const TITLE_S = 4.2;

async function master(kind: "hdr" | "sdr") {
  const file = kind === "hdr" ? "film-hdr.mp4" : "film-sdr-apercu.mp4";
  const pix = kind === "hdr" ? "yuv420p10le" : "yuv420p";
  const inputs: string[] = [];
  for (const s of srcs) inputs.push("-i", join(s.dir, file));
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
  for (const [si] of srcs.entries()) {
    const mine = where.map((w, i) => ({ w, i })).filter((x) => x.w.src === si);
    g.push(`[${si}:v]format=${pix},split=${mine.length}${mine.map((x) => `[r${x.i}]`).join("")}`);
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
  g.push(`[v${cards.length}]format=${pix},trim=duration=${TOTAL.toFixed(4)}[out]`);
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
  await $`ffmpeg -v error -y ${inputs} -/filter_complex ${graph} -map [out] -r ${FPS} ${enc} -movflags +faststart ${out}`;
  const p =
    await $`ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames,width,height,pix_fmt,color_transfer -of json ${out}`.json();
  console.log(kind, JSON.stringify(p.streams[0]), `${TOTAL.toFixed(2)} s expected`);
  return out;
}
const which = process.env.TIE_ONLY;
if (!which || which === "sdr") await master("sdr");
if (!which || which === "hdr") await master("hdr");
await Bun.write(
  join(OUT, "chapitres.txt"),
  `${CUT.map((c, i) => (c.title ? `${new Date(starts[i] * 1000).toISOString().slice(14, 19)}  ${c.title} — ${c.line}\n` : "")).join("")}${FILM.end ? `${new Date(END_AT * 1000).toISOString().slice(14, 19)}  ${FILM.end.join(" — ")}\n` : ""}${new Date(KERR_AT * 1000).toISOString().slice(14, 19)}  Do you KERR ?\n`,
);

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

/** the cut: each shot, its caption (title, line), the transition into the next one ("fade" a cross-fade, "fadeblack" a dip),
 *  the seconds cut from its start (`head`: Hubble's DSS2 magnified flat before its mosaic) and its end (`tail`: the Cévennes' blurred façade, the garden's wall, La Jument's whitened sea — 20 Dec 2026) */
type Cut = {
  name: string;
  title: string;
  line: string;
  next?: "fade" | "fadeblack";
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
/** « This is Jupiter » (Sam, 20 Dec 2026: « Fais en une super vidéo documentaire cinématographique, comme "this is earth" mais
 *  "this is Jupiter" AAA ») — `promo-jupiter-docu`'s 12 shots across 4 chapters: Galilean moons & orbit, giant storms & deep ammonia
 *  layers, the colossal 155 km chaotic breaking roller, and the north polar cyclone & magnetospheric auroras. */
const JUPITER_CUT: Cut = [
  { name: "io", title: "IO · LUNE VOLCANIQUE", line: "421 700 km — Jupiter domine le ciel sulfureux" },
  { name: "europa", title: "EUROPE · LUNE DE GLACE", line: "Sous la banquise fracturée, un océan global" },
  { name: "orbite", title: "JUPITER", line: "142 984 km de diamètre — onze fois la Terre", next: "fadeblack" },
  { name: "tache", title: "GRANDE TACHE ROUGE", line: "Anticyclone de 16 000 km — vents à 430 km/h" },
  { name: "supercellules", title: "ZONE ÉQUATORIALE", line: "Supercellules de glace d’ammoniac — 30 km de hauteur" },
  { name: "cisaillement", title: "CEINTURE ÉQUATORIALE SUD", line: "Courants-jets contraires à 540 km/h" },
  { name: "abime", title: "SOUS LES NUAGES D’AMMONIAC", line: "Couches profondes d’hydrosulfure d’ammonium", next: "fadeblack" },
  { name: "echelle", title: "LA VALLÉE D’AMMONIAC", line: "Un front orageux de 155 km se dresse devant l’espace" },
  { name: "deferlante", title: "LA DÉFERLANTE", line: "Convection turbulente et contreforts sur la mer inférieure" },
  { name: "crete", title: "LA CRÊTE DES SOMMETS", line: "155 km d’altitude — panaches au-dessus du gouffre", next: "fadeblack" },
  { name: "pole", title: "CYCLONE POLAIRE NORD", line: "85° N — tourbillons bleu-gris au crépuscule" },
  { name: "aurores", title: "AURORES POLAIRES", line: "La magnétosphère la plus puissante du système solaire" },
];
type Film = { cut: Cut; title: string; out: string; credits: string[]; capY: number };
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
  "this-is-jupiter": {
    cut: JUPITER_CUT,
    title: "THIS IS JUPITER",
    out: "this-is-jupiter",
    capY: 0,
    credits: [
      "Toutes les images sont rendues par le moteur du jeu, en WebGPU, image par image",
      "",
      "Atmosphère et nuages volumétriques : simulation Navier-Stokes GPU, tourbillons de Lamb-Oseen et diffusion multiple",
      "Profils thermiques et couches NH₃ / NH₄SH / H₂O : sondes Galileo et Juno (NASA/JPL-Caltech)",
      "Magnétosphère et ovales auroraux H-α / H₂ : modèles JRM33 et CON2020 · empreinte d’Io",
      "Éphémérides et lunes galiléennes : JUP365 (NASA/JPL) · IAU 2015",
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
const which = process.env.TIE_ONLY;
for (const dir of SOURCES) {
  const shots = (await Bun.file(join(dir, "shots.json")).json()).shots as Src["shots"];
  const cuts = await Bun.file(join(dir, "cuts.json")).json();
  if (which !== "sdr" && !existsSync(join(dir, "film-hdr.mp4"))) throw Error(`${dir}: film-hdr.mp4 missing`);
  if (which !== "hdr" && !existsSync(join(dir, "film-sdr-apercu.mp4")) && !existsSync(join(dir, "film.mp4")))
    throw Error(`${dir}: film-sdr-apercu.mp4 or film.mp4 missing`);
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
  for (const [i, c] of CUT.entries()) await caption(join(OUT, "cards", `${kind}-cap-${i}.png`), c.title, c.line, grey);
  await card(join(OUT, "cards", `${kind}-title.png`), FILM.title, "", grey, 132);
  await card(join(OUT, "cards", `${kind}-kerr.png`), "Do you KERR ?", "KERR · par SamLePirate", grey, 120);
  await credits(join(OUT, "cards", `${kind}-credits.png`), grey);
}

// (the timeline: each shot's start on the cut, the transitions overlapping)
const len = where.map((w) => (w.b - w.a + 1) / FPS + (w.hold ?? 0));
const starts: number[] = [HEAD];
for (let i = 1; i < where.length; i++) starts.push(starts[i - 1] + len[i - 1] - (where[i - 1].next === "fadeblack" ? DIP : XF));
const showEnd = starts.at(-1)! + len.at(-1)!;
const KERR_AT = showEnd + TAIL;
const KERR_S = 4.2;
const CRED_AT = KERR_AT + KERR_S + 0.3;
const CRED_S = 4.5;
const TOTAL = CRED_AT + CRED_S + 0.5;
const TITLE_AT = HEAD + 0.6;
const TITLE_S = 4.2;

async function master(kind: "hdr" | "sdr") {
  const pix = kind === "hdr" ? "yuv420p10le" : "yuv420p";
  const inputs: string[] = [];
  for (const s of srcs) {
    const file = kind === "hdr" ? "film-hdr.mp4" : existsSync(join(s.dir, "film-sdr-apercu.mp4")) ? "film-sdr-apercu.mp4" : "film.mp4";
    inputs.push("-i", join(s.dir, file));
  }
  const cards: { png: string; at: number; s: number }[] = [
    { png: `${kind}-title.png`, at: TITLE_AT, s: TITLE_S },
    ...CUT.map((_, i) => ({
      png: `${kind}-cap-${i}.png`,
      at: i === 0 ? TITLE_AT + TITLE_S + 0.3 : starts[i] + (CUT[i]!.capIn ?? CAP_IN),
      s: i === 0 ? 3.2 : CAP_S,
    })),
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
    g.push(`[x${i - 1}][s${i}]xfade=transition=${t}:duration=${t === "fadeblack" ? DIP : XF}:offset=${off.toFixed(4)}[x${i}]`);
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
if (!which || which === "sdr") await master("sdr");
if (!which || which === "hdr") await master("hdr");
await Bun.write(
  join(OUT, "chapitres.txt"),
  `${CUT.map((c, i) => `${new Date(starts[i] * 1000).toISOString().slice(14, 19)}  ${c.title} — ${c.line}`).join("\n")}\n${new Date(KERR_AT * 1000).toISOString().slice(14, 19)}  Do you KERR ?\n`,
);

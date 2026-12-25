// The loadings' graph as the code stands (VC3, 15 Dec 2026, `main` at 151678114) — docs/lore/CARTE-CHARGEMENTS.md written as
// data. Every class is DECLARED from reading the code, none observed: the walks (VC6, VC7) will settle them, and a class
// observed worse than declared is a defect. When the code changes a loading, this file changes in the same lot
// (bun scripts/load-graph.ts --check says what no longer holds).
import type { LoadGraph, LoadWork } from "./schema";

const R = "src/renderer.ts";
const M = "src/main.ts";
const sys = (...f: string[]) => f.map((x) => `src/system/${x}.ts`);
const src = (...f: string[]) => f.map((x) => `src/${x}.ts`);

const key = (id: string, label: string, bits: string[], more: Partial<LoadWork> = {}): LoadWork => ({
  id,
  family: "key",
  label,
  files: [R],
  bits,
  ...more,
});

const WORKS: LoadWork[] = [
  // ---- the tracer's kernels' key (CARTE §3)
  key("K0", "le jeu de noyaux de la scène (cascade realtimeCascade ; « scene-tracer » quand rien ne le couvre)", [], {
    keySites: ["featureKey = feats"],
    stages: ["scene-tracer"],
  }),
  key("K1", "bande d'observation", ["1"]),
  key("K2", "polarisation", ["2"]),
  key("K3", "jet", ["4"]),
  key("K4", "point chaud", ["8"]),
  key("K5", "flot chaud", ["16"]),
  key("K6", "trou de ver", ["32"]),
  key("K7", "disque épais", ["64"]),
  key("K8", "des corps dans la scène", ["128"]),
  key("K9", "genre du corps proche (NEAR_KIND, 4 bits depuis EW2 3ᵉ lot : la Lune, 8, à part des mondes de Gargantua, 3)", [
    "NEAR_KIND_SHIFT",
  ]),
  key("K10", "pistes proches, sol non raster", ["256"]),
  key("K11", "métrique de Kerr", ["512"]),
  key("K12", "météo, orage, poussière près de la caméra", ["1024"]),
  key("K13", "ombre d'un corps sur un autre", ["2048"]),
  key("K14", "surface régionale", ["4096"]),
  key("K15", "décor", ["8192"]),
  key("K16", "aurore", ["16384"]),
  // (D35, Q31 — Sam, 16 Dec 2026: kept. B1's explorer reaches no key with it — the game's Earth is always in the hole's world, with its
  // metric —; it stays for a world without the hole, should one come back)
  key("K17", "cache de terrain", ["FEATURE_TERRAIN_CACHE"]),
  key("K18", "raster du terrain", ["FEATURE_TERRAIN_RASTER"]),
  key("K19", "raster primaire (profil Terre-raster)", ["FEATURE_RASTER_PRIMARY"]),
  key("K20", "vue de coût (Labo)", [], { keySites: ["costViewMode ="] }),
  key("K21", "réglage fin (Labo)", [], { keySites: ["tuneKey ="] }),
  key("K22", "noyau de qualité q, lutq (vue fixe, photo, hors ligne)", []),
  // ---- pipelines off the tracer (CARTE §4)
  {
    id: "P1",
    family: "pipeline",
    label: "démarrage : vaisseau, personnage, FFT de la mer, station, Endurance, ciel, cartes, bruit, mips",
    files: src("ship", "character-renderer", "sea/fft-gpu", "station", "endurance", "sky", "chartoverlay", "noise3d", "mipgen"),
    stages: ["gpu", "shaders", "pipelines"],
  },
  {
    id: "P2",
    family: "pipeline",
    label: "démarrage : post, display, masque du cockpit, warp, GTAO, étage 0 (B2)",
    files: [R, ...sys("gtao", "warp-grid", "stage0")],
  },
  {
    id: "P4",
    family: "pipeline",
    label: "première tuile de la Terre : cache et raster du terrain, horizons, rivage, mips d'imagerie",
    files: sys("terrain-cache", "terrain-raster", "earth-horizons", "earth-shore", "earth-tiles"),
  },
  {
    id: "P5",
    family: "pipeline",
    label: "arrivée du décor : raster du décor, arbres",
    files: [...sys("scenery-raster"), ...src("vegetation/tree-near", "vegetation/tree-impostors")],
  },
  { id: "P6", family: "pipeline", label: "approche d'un corps : raster et horizons des corps", files: sys("body-raster", "horizon-maps") },
  { id: "P7", family: "pipeline", label: "tuile des géantes (asynchrone, une fois par device — B5)", files: sys("giant-tile") },
  {
    id: "P8",
    family: "pipeline",
    label: "packers des cartes, nuages du jour, BC7/BC5 (une fois par device — B5)",
    files: sys("earth-maps", "hd-maps", "day-clouds", "bc-encode"),
  },
  { id: "P9", family: "pipeline", label: "carte 3D (asynchrone, une fois par device et format — B5)", files: src("ui/map3d/gpu") },
  { id: "P10", family: "pipeline", label: "JWST, SOHO (à l'approche, ou à l'entrée de sa visite)", files: src("jwst", "soho/renderer") },
  { id: "P11", family: "pipeline", label: "découpe des objets SIG", files: src("ship") },
  { id: "P12", family: "pipeline", label: "drapé et traits SIG", files: src("gis/drape-pass", "gis/lines-pass") },
  { id: "P13", family: "pipeline", label: "carryHistory au premier redimensionnement", files: [R] },
  { id: "P14", family: "pipeline", label: "vue thermique de l'EOTS", files: sys("thermal-view") },
  { id: "P15", family: "pipeline", label: "télescope, un pipeline par mode de fondu", files: src("telescope/deep-sky-pass") },
  {
    id: "P16",
    family: "pipeline",
    label: "Edmunds : forêt, nuages, objets",
    files: src("edmunds-forest", "edmunds-clouds", "edmunds-props"),
  },
  { id: "P17", family: "pipeline", label: "console Crew (page à part)", files: src("crew/sys3d/gpu", "crew/draw/earth") },
  { id: "P18", family: "pipeline", label: "Studio, sonde de netteté", files: src("studio/accumulate", "frame-probes") },
  { id: "P19", family: "pipeline", label: "feux du trafic", files: src("traffic/light-renderer") },
  { id: "P20", family: "pipeline", label: "camp d'Edmunds", files: src("camp") },
  // ---- data and workers (CARTE §5)
  { id: "D1", family: "data", label: "éphémérides DE440, JUP365", files: [...sys("de440"), M, "src/loading.ts"], stages: ["ephemeris"] },
  { id: "D2", family: "data", label: "ciel et étoiles", files: [R], stages: ["sky", "stars"] },
  { id: "D3", family: "data", label: "cartes des planètes", files: sys("planet-maps"), stages: ["maps"] },
  { id: "D4", family: "data", label: "cartes de la Terre med puis high", files: sys("earth-maps"), stages: ["earth"] },
  { id: "D5", family: "data", label: "tuiles de la Terre", files: sys("earth-tiles", "national", "cog", "pmtiles", "heights-file") },
  {
    id: "D6",
    family: "data",
    label: "décor, cellules, rues, forêt, maillages",
    files: sys("scenery", "scenery-worker", "cell-worker", "cell-workers", "bdtopo", "cell-overture", "lux-manifest"),
  },
  { id: "D7", family: "data", label: "cartes HD, tuiles Lune et Mars", files: sys("hd-maps", "moon-tiles") },
  { id: "D8", family: "data", label: "géantes, anneaux", files: sys("giant-tile", "ring-profile") },
  {
    id: "D9",
    family: "data",
    label: "météo, aérosols, mer, METAR",
    files: [...src("openmeteo", "metar", "sea/marine"), ...sys("weather-grid", "aerosols", "water-kd")],
  },
  { id: "D10", family: "data", label: "météo spatiale, vent solaire, ISS", files: sys("space-weather", "solar-wind", "iss") },
  {
    id: "D11",
    family: "data",
    label: "trafic réel, porte-avions, vie en mer",
    files: src("traffic/feed", "controller/carriers", "game/seasim"),
  },
  {
    id: "D12",
    family: "data",
    label: "aérodromes, approches, navigation, SID/STAR, réseau au sol",
    files: src("world/runways", "world/approaches", "world/navdb", "world/terminals", "game/airportfetch"),
  },
  {
    id: "D13",
    family: "data",
    label: "maillages des appareils et textures KTX2",
    files: [...src("ship"), ...sys("ktx2"), R],
    stages: ["ranger", "endurance", "iss", "jwst", "soho"],
  },
  { id: "D14", family: "data", label: "personnage", files: src("character-model") },
  { id: "D15", family: "data", label: "arbres proches", files: src("vegetation/tree-asset-load") },
  {
    id: "D16",
    family: "data",
    label: "objets et couches SIG",
    files: src("gis/model-work", "gis/images", "gis/net", "gis/samples", "gis/service"),
  },
  {
    id: "D17",
    family: "data",
    label: "télescope : images et services",
    files: src("telescope/deep-sky-loader", "telescope/astro-services", "telescope/controller"),
  },
  { id: "D18", family: "data", label: "Linux embarqué", files: src("obc/runtime") },
  { id: "D19", family: "data", label: "sons et voix", files: src("audio/samples") },
  { id: "D20", family: "data", label: "zone d'arrivée d'une rentrée", files: sys("arrival-prefetch") },
  { id: "D22", family: "data", label: "adresses", files: src("game/geocode") },
  { id: "D23", family: "data", label: "réseau des salons", files: src("net/load") },
  { id: "D24", family: "data", label: "services de TARS", files: src("ai/openrouter", "ai/deepgram") },
  { id: "D25", family: "data", label: "écrans de l'A320", files: src("a320/du/display", "a320/du/dcdu", "a320/du/ecam-common") },
  {
    id: "D26",
    family: "data",
    label: "terminal du Linux embarqué",
    files: src("ui/obc-console", "obc/scripts-catalog", "obc/host-commands"),
  },
  { id: "D27", family: "data", label: "workers de calcul", files: [R, ...sys("plan-client", "cpu-client")] },
  { id: "D28", family: "data", label: "surface régionale", files: sys("earth-surface", "earth-surface-worker") },
  {
    id: "D29",
    family: "data",
    label: "hauteurs, transcodage KTX2, arbres (workers)",
    files: [...sys("heights-file", "ktx-worker", "fetch-stalled"), "src/vegetation/tree-asset-worker.ts"],
  },
  {
    id: "D30",
    family: "data",
    label: "intro, noms des aéroports du titre, cache hors ligne",
    files: src("intro/intro", "ui/title/plane", "pwa"),
  },
  // (D32, 16 Dec 2026: stage 0's Earth outlines — Natural Earth's coasts and borders, 504 KiB — fetched at the device's start, off the
  // frame; the stage draws without them until they come)
  { id: "D32", family: "data", label: "contours de la Terre de l'étage 0 (côtes, frontières)", files: sys("stage0-geo") },
];

export const CURRENT_LOAD_GRAPH: LoadGraph = {
  version: "VC3",
  capturedAt: "2026-12-15",
  works: WORKS,
  anticipations: [
    {
      id: "AH1",
      label: "le vol terrestre pré-compilé, titre ouvert depuis 8 s",
      at: { file: M, anchor: "renderer.prewarmEarthFlight(" },
      covers: ["K0", "K17", "K18", "K19"],
      sites: ["prewarmEarthFlight()", "prewarmStop()"],
    },
    {
      id: "AH2",
      label: "le noyau du corps visé, dès le départ d'un voyage de la caméra",
      at: { file: M, anchor: "renderer.prewarmNear(" },
      covers: ["K9"],
      sites: ["prewarmNear()"],
    },
    {
      id: "AH3",
      label: "le sol du départ (cartes, tuiles), choisi au titre ou but d'un voyage sous 60 km",
      at: { file: M, anchor: "renderer.departure = departure" },
      covers: ["D4", "D5"],
      sites: ["renderer.departure = …"],
    },
    {
      id: "AH4",
      label: "la clé « en avance » quand la surface ou le décor vont arriver",
      at: { file: R, anchor: "this.aheadKey = this.firstFrameDoneAt" },
      covers: ["K14", "K15"],
      sites: ["this.aheadKey = …"],
    },
    {
      id: "AH5",
      label: "le profil Terre-raster : météo, ombre, aurore fixées pour tout le vol bas (sous ce profil seulement)",
      at: { file: R, anchor: "FEATURE_RASTER_PRIMARY" },
      covers: ["K12", "K13", "K16"],
    },
    {
      id: "AH6",
      label: "la zone d'arrivée d'une rentrée vers une piste",
      at: { file: R, anchor: "./system/arrival-prefetch" },
      covers: ["D5", "D20"],
    },
    {
      // (PLAN-REGLAGES-MACHINES B4, 16 Dec 2026: the first launch's keys are B1's explorer's — src/load/reachable-keys.ts —, the most
      // likely this device reaches, one per kernel: the game's world — wormhole, thick disk, bodies, the hole's metrics — and its near
      // bodies' kinds — the Earth, the Moon, Mars, Venus —, tests/reachable-keys.test.ts)
      id: "AH8",
      label:
        "la calibration, titre ouvert depuis 8 s : au premier lancement les clés atteignables les plus probables de l'appareil (B1), après un changement des shaders les clés gardées du joueur",
      at: { file: M, anchor: "calibrator.start(renderer" },
      covers: ["K6", "K7", "K8", "K9", "K11"],
    },
    {
      // (PLAN-REGLAGES-MACHINES B3, Sam's D36 — 16 Dec 2026: the gallery's scenes are B1's direct paths « scene:<name> », among them the
      // hole's own — the observation band, polarisation, jet, hot spot, hot flow —; the weather panel's, the near weather's bit; the load
      // screen's, the key each save kept)
      id: "AH9",
      label:
        "un menu ouvert : les clés de ses choix compilées d'avance, deux à la fois, abandonnées à sa fermeture — galerie des scènes, météo, écran Charger",
      at: { file: R, anchor: "menuAhead(keys: readonly number[])" },
      covers: ["K1", "K2", "K3", "K4", "K5", "K9", "K12"],
      sites: ["menuAhead()", "menuAheadStop()"],
    },
    {
      id: "AH7",
      label: "les arbres proches demandés dès le voile d'entrée",
      at: { file: "src/vegetation/tree-asset-load.ts", anchor: "export function preloadTreeAssets" },
      covers: ["D15"],
    },
  ],
  transitions: [
    {
      id: "T1",
      label: "ouverture de la page → titre utilisable",
      at: { file: M, anchor: "const titleScreen = new TitleScreen" },
      works: ["D30"],
      ahead: [],
      holds: "le chargement de la page",
      cold: "B",
      warm: "B",
    },
    {
      id: "T2",
      label: "titre → première image",
      at: { file: R, anchor: "createGraphics" },
      works: ["P1", "P2", "D1", "D2", "D3", "K0"],
      ahead: [],
      cold: "V",
      warm: "V",
      note: "l'intro tourne, le titre est déjà utilisable",
    },
    {
      id: "T3",
      label: "titre ouvert ≥ 8 s",
      at: { file: M, anchor: "titleHold = (on)" },
      works: ["K0", "K19"],
      ahead: ["AH1"],
      cold: "I",
      warm: "I",
    },
    {
      id: "T4",
      label: "titre ou pause → lancement direct (voile d'entrée)",
      at: { file: M, anchor: "const titleGame" },
      works: ["K0", "D4", "D5"],
      ahead: ["AH3"],
      veil: true,
      holds: "le voile d'entrée (src/ui/entry.ts), ≤ 90 s pour le noyau, ≤ 15 s pour le sol",
      cold: "B",
      warm: "B",
    },
    {
      id: "T4b",
      label: "titre → activité qui ouvre un panneau, puis lancement depuis ce panneau",
      at: { file: "src/ui/title/title.ts", anchor: "a.opens" },
      works: ["K0", "D4", "D5", "D6"],
      ahead: [],
      cold: "A",
      warm: "V",
    },
    {
      id: "T5",
      label: "scène choisie en jeu (panneau, #scene=, TARS, éclipse)",
      at: { file: M, anchor: "function applyPreset(name: string)" },
      works: ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8", "K9", "K11", "D4", "D5", "D7", "D8"],
      // (the gallery's scenes asked ahead while it is open — B3, D36)
      ahead: ["AH9"],
      // (V since B2 — stage 0 draws while the scene's kernel compiles —: observed at true cold on kerr-mini, the walk's Earth and
      // Gargantua, 15 Dec 2026, run 20261215-194608-b-end-walk; before, A 20.3 s)
      cold: "V",
      warm: "V",
    },
    {
      id: "T6",
      label: "placement par les outils (placeAt, flyAt, lineUp, glideTo, orbit, land, walk…)",
      at: { file: "src/game/tools.ts", anchor: "flyAt" },
      works: ["K9", "K17", "K18", "K19", "D4", "D5", "D6", "D7"],
      ahead: [],
      // (V since B2 and C5 — stage 0 while the kernels compile, the flight held —: observed at true cold on kerr-mini, the walk's
      // hover over Edwards, 15 Dec 2026, run 20261215-203510-c-end-walk — PLAN-REGLAGES-MACHINES C6)
      cold: "V",
      warm: "V",
    },
    {
      id: "T7",
      label: "mission, leçon d'école, défi, regard sur la guerre",
      at: { file: M, anchor: "const lessonPlace" },
      works: ["K9", "K17", "K18", "K19", "D4", "D5", "D6"],
      ahead: [],
      // (V: T6's road — flyAt — observed V at true cold, C6; not walked itself)
      cold: "V",
      warm: "V",
    },
    {
      id: "T8",
      label: "salon : entrée, réapparition",
      at: { file: "src/ui/netmatch.ts", anchor: "T.flyAt" },
      works: ["K9", "K17", "K18", "K19", "D4", "D5", "D6", "D23"],
      ahead: [],
      // (V: T6's road — flyAt — observed V at true cold, C6; not walked itself)
      cold: "V",
      warm: "V",
    },
    {
      id: "T9",
      label: "sauvegarde chargée, import, #save=, #resume=1, point de reprise",
      at: { file: "src/game/tools.ts", anchor: "importSave" },
      works: ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K9", "K19", "D4", "D5"],
      // (the saves' kept keys asked ahead while the load screen is shown — B3, D36)
      ahead: ["AH9"],
      // (observed at true cold on kerr-mini — the walk's save loaded, back by the Moon —, C6, run 20261215-203510-c-end-walk)
      cold: "V",
      warm: "V",
    },
    {
      id: "T10",
      label: "« aller à » un corps en caméra libre ou spectateur",
      at: { file: M, anchor: "function travelTo(" },
      works: ["K9", "D7", "D8", "P6", "P7"],
      ahead: ["AH2", "AH3"],
      cold: "A",
      warm: "V",
      note: "aveugle si le voyage est plus court que la compilation",
    },
    {
      id: "T11",
      label: "voyage du vaisseau piloté",
      at: { file: M, anchor: "function shipVoyage(" },
      works: ["K9", "K11", "D7", "D8", "P6", "P7"],
      ahead: [],
      // (observed at true cold on kerr-mini — the Ranger's voyage to the Moon, 60 s, stage 0 and the flight held 39 s, none blind —,
      // C6, run 20261215-203510-c-end-walk)
      cold: "V",
      warm: "V",
    },
    {
      id: "T12",
      label: "SIG « Aller à », vue nommée ; Atlas",
      at: { file: M, anchor: "function cameraFramed(" },
      works: ["K9", "K17", "K18", "K19", "D4", "D5", "D6", "D7"],
      ahead: [],
      cold: "A",
      warm: "V",
    },
    {
      id: "T13",
      label: "traversée du trou de ver (le côté est le signe de ell)",
      at: { file: "src/wormhole.ts", anchor: "export function tunnelState" },
      works: ["K9", "K11", "K8"],
      // (B3, 16 Dec 2026 — probe probes/wormhole-key on the M1 Max: the key the same at our mouth, in the throat and on Gargantua's side,
      // 134218464 — wormhole, thick disk, bodies, hole metrics, near: none —: the crossing itself compiles nothing, nothing to ask
      // ahead; its cold class stays A until a cold crossing is watched — its data, not its kernels)
      ahead: [],
      cold: "A",
      warm: "V",
      unsure: true,
    },
    {
      id: "T14",
      label: "passage raster ↔ tracé (≈ 100 km, marche, pôles, polarisation)",
      at: { file: R, anchor: "private featuresOf(" },
      works: ["K17", "K18", "K19"],
      ahead: ["AH1"],
      cold: "A",
      warm: "I",
      note: "AH1 seulement si le titre est resté ouvert 8 s",
    },
    {
      id: "T15",
      label: "réglage du trou noir changé en jeu",
      at: { file: R, anchor: "private featuresOf(" },
      works: ["K1", "K2", "K3", "K4", "K5", "K6", "K7"],
      ahead: [],
      cold: "A",
      warm: "I",
    },
    {
      id: "T16",
      label: "changement de météo",
      at: { file: M, anchor: "weatherChanged: () =>" },
      works: ["K12"],
      ahead: ["AH5", "AH9"],
      cold: "V",
      warm: "I",
    },
    {
      id: "T17",
      label: "changement d'appareil, prise d'un ailier",
      at: { file: "src/controller/fleet.ts", anchor: "switchVessel" },
      works: ["D13"],
      ahead: [],
      cold: "V",
      warm: "I",
      note: "appareil invisible mais pilotable avant son maillage",
    },
    {
      id: "T18",
      label: "passage au drone",
      at: { file: "src/controller/fleet.ts", anchor: "The drone waits for the ground to load" },
      works: ["D5"],
      ahead: [],
      holds: "le passage est refusé tant que le relief de la Terre n'est pas connu",
      cold: "B",
      warm: "I",
    },
    {
      id: "T19",
      label: "sortie à pied, EVA",
      at: { file: "src/controller/character.ts", anchor: "disembark" },
      works: ["D14", "K17", "K18", "K19"],
      ahead: [],
      cold: "A",
      warm: "I",
      unsure: true,
    },
    { id: "T20", label: "photo, vue fixe", at: { file: M, anchor: "rasterHold" }, works: ["K22"], ahead: [], cold: "V", warm: "V" },
    {
      id: "T21",
      label: "carte 3D ouverte",
      at: { file: "src/ui/map3d/gpu.ts", anchor: "class MapGpu" },
      works: ["P9"],
      ahead: [],
      cold: "V",
      warm: "V",
    },
    {
      id: "T22",
      label: "télescope",
      at: { file: M, anchor: "function toggleTelescope(" },
      works: ["P15", "D17"],
      ahead: [],
      cold: "V",
      warm: "V",
    },
    {
      id: "T23",
      label: "vue thermique de l'EOTS",
      at: { file: R, anchor: "this.thermal ??= new ThermalView" },
      works: ["P14"],
      ahead: [],
      cold: "V",
      warm: "I",
      unsure: true,
    },
    {
      id: "T24",
      label: "terminal Linux",
      at: { file: "src/obc/runtime.ts", anchor: "async boot(" },
      works: ["D18", "D26"],
      ahead: [],
      cold: "V",
      warm: "V",
    },
    {
      id: "T25",
      label: "premier geste du joueur",
      at: { file: "src/audio/engine.ts", anchor: "audioWorklet.addModule" },
      works: ["D19"],
      ahead: [],
      cold: "I",
      warm: "I",
    },
    {
      id: "T26",
      label: "rendu hors ligne, Studio",
      at: { file: R, anchor: "studioAcc ??=" },
      works: ["K22", "P18"],
      ahead: [],
      holds: "la session « render » : vol tenu, manette ignorée",
      cold: "B",
      warm: "B",
    },
    { id: "T27", label: "redimensionnement", at: { file: R, anchor: "carryHistory" }, works: ["P13"], ahead: [], cold: "V", warm: "V" },
    {
      id: "T28",
      label: "perte du device",
      at: { file: M, anchor: "const recoverGpu" },
      works: ["K0", "P1", "P2"],
      ahead: [],
      holds: "la reprise du GPU",
      cold: "B",
      warm: "B",
    },
    {
      id: "T29",
      label: "banc",
      at: { file: M, anchor: 'location.hash = "bench"' },
      works: ["P1", "P2", "K0"],
      ahead: [],
      holds: "la page rechargée",
      cold: "B",
      warm: "B",
    },
  ],
  settings: {
    recompile: ["band", "polarization", "jet", "hotSpot", "hotFlow", "wormhole", "diskThickness"],
    reload: [
      "earthTerrain",
      "earthOrtho",
      "earthIgnRelief",
      "earthIgnSilhouettes",
      "earthOverture",
      "earthSurface",
      "earthScenery",
      "earthDetail",
      "detailReach",
      "earthStreetLamps",
      "earthClouds",
      "weather",
      "traffic",
    ],
  },
  outOfJourney: [{ file: "src/automation.ts", why: "les captures et vidéos de l'automatisation (tests, outils), jamais le joueur" }],
};

/** The ratchet (VC3, 15 Dec 2026): the gaps the graph holds today. One may leave (proved better), none may come in. */
export const LOAD_BASELINE: readonly string[] = [
  // LOAD-1 — the transitions that hold the inputs
  "load1:holds:T1",
  "load1:holds:T4",
  "load1:holds:T18",
  "load1:holds:T26",
  "load1:holds:T28",
  "load1:holds:T29",
  // LOAD-2 — the transitions declared blind
  "load2:blind:T4b:cold",
  "load2:blind:T10:cold",
  "load2:blind:T12:cold",
  "load2:blind:T13:cold",
  "load2:blind:T14:cold",
  "load2:blind:T15:cold",
  "load2:blind:T19:cold",
  // LOAD-3 — the key bits nothing asks ahead
  // (K1–K5 out, 16 Dec 2026: the scenes' gallery asks the hole's scenes' keys ahead — AH9, Sam's D36)
  // (K6, K7, K8, K11 out, 16 Dec 2026: the calibration's first launch asks the game's world's keys ahead — AH8, B1's explorer's list)
  "load3:unanticipated:K10",
  "load3:unanticipated:K20",
  "load3:unanticipated:K21",
  "load3:unanticipated:K22",
  // LOAD-4 — the synchronous pipelines outside a constructor (file#function)
  // (16 Dec 2026, B5: the character's grassPipe and compute, the sea's pipe, the ship's cp and plume out — constructors' helpers only
  // called there, read as late by the inventory until it followed them: scripts/load-inventory.ts calledOnlyInConstructor; the
  // ship's glassPipe out: its variants compiled asynchronously, asked ahead — ShipRenderer.glassOf; 4th lot: the canvases' mips
  // (MipGen: owed, made whole once in), the block encoder (blockPipeline, awaited), the BC7 study's own, the renderer's water tiles
  // and history resample (askSmallPipes, at its creation); 5th lot, the last: the sky chart's (lateOf), the noise bake (bakeInto),
  // the day's clouds (dayCloudsReady), the Earth's packer and the HD maps' (awaited by their loads), the imagery's mips
  // (askOrthoMip), the horizons' bake (pipelines) — LOAD-4 empty: no synchronous pipeline outside a constructor)
];

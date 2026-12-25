// PLAN-REGLAGES-MACHINES A5 (RM0) — the knobs: every setting that touches the image or its cost, classified by what giving it up
// would cost the player. Sam's decision D6 (15 Dec 2026): only PRECISION gives way automatically to hold the floor (30 images/s on the
// M1 Max, 24 on kerr-mini); CONTENT never does — if precision is not enough, the game proposes to the player.
//
//   precision  the same things drawn, less finely: resolution, samples, steps, rates, cache sizes, how fast data stream in;
//   content    something seen or not, or seen less far: a layer, an object, an effect, a reach;
//   look       the image's taste, no cost worth a class (exposure, tone, the craft's paint);
//   world      the game's state, not a quality: the weather, the physics shown, the view's aim;
//   tool       an instrument for the player or a developer (counters, a pilot, a cap).
//
// Read with the loadings' graph (src/load/graph/current.ts settings: « recompile » / « reload » — LOAD-6) and the UI's schema
// (src/ui/schema.ts: section, effect): `bun scripts/knobs.ts` writes the table into PLAN-REGLAGES-MACHINES (annex), tests/knobs.test.ts
// holds every setting of the schema's render section, or whose effect is the scene, the display or the size, classified here.
// A class is a reading of the code and of the setting's text, not a measure: the cost column comes from the matrix (A2) when a
// setting's pass is measured.

import type { Settings } from "../settings";

export type KnobClass = "precision" | "content" | "look" | "world" | "tool";

export interface Knob {
  cls: KnobClass;
  /** why this class, in a few words (in French: the table goes into the plan, written in French) — what giving it up removes */
  why: string;
  /** the game already turns it by itself (a governor, the machine's tier) */
  auto?: string;
}

const P = (why: string, auto?: string): Knob => ({ cls: "precision", why, ...(auto ? { auto } : {}) });
const C = (why: string, auto?: string): Knob => ({ cls: "content", why, ...(auto ? { auto } : {}) });
const L = (why: string): Knob => ({ cls: "look", why });
const W = (why: string): Knob => ({ cls: "world", why });
const T = (why: string): Knob => ({ cls: "tool", why });

export const KNOBS: Partial<Record<keyof Settings, Knob>> = {
  // ---- camera effects
  dof: C("un effet d'objectif dessiné ou non"),
  dofAperture: L("la force de la profondeur de champ"),
  dofFocus: L("la distance de mise au point"),
  lensFlare: C("un effet d'objectif dessiné ou non"),
  // ---- the physics shown (the black hole's instruments)
  radioPeak: W("le niveau de blanc de l'image radio, une vue de physique"),
  beamUas: W("la taille du lobe radio, une vue de physique"),
  uasPerM: W("l'échelle angulaire, une vue de physique"),
  polView: W("la polarisation montrée, une vue de physique"),
  polTickSize: W("l'espacement des traits de polarisation"),
  // ---- the image's taste
  exposure: L("l'exposition"),
  autoExposure: L("l'exposition suivie par la cellule"),
  tonemap: L("la courbe de tons"),
  lookProfile: L("le profil d'image"),
  cameraLens: L("la projection de l'objectif extérieur"),
  goproHud: T("l'incrustation GoPro"),
  hdr: L("la sortie HDR de l'écran"),
  hdrPeak: L("le pic HDR"),
  bloom: L("le halo des lumières"),
  sharpen: L("l'accentuation finale"),
  purkinje: L("le glissement des couleurs la nuit"),
  // ---- resolution, samples, the image's reconstruction
  pixelRatio: P("des pixels calculés par pixel d'écran", "dynamicResolution, lightPixelCap"),
  denoise: P("le débruiteur : du bruit nettoyé, rien d'ôté"),
  denoiseStrength: P("la force du débruiteur"),
  realtimeSubsampling: P("des rayons par bloc de pixels en mouvement", "auto : renderer.adaptBlock sur le budget d'image"),
  dynamicResolution: P("le rapport de rendu gouverné par le temps d'image", "allumé par défaut"),
  temporalReprojection: P("l'historique réutilisé d'une image à l'autre"),
  motionDetail: P("la netteté gardée en mouvement"),
  motionBlur: C("un effet de mouvement dessiné ou non"),
  realtimeBudget: P("le temps d'image visé par les gouverneurs"),
  temporalBlend: P("la part d'historique gardée à chaque image"),
  realtimeEps: P("le pas du traceur en mouvement"),
  realtimeSteps: P("le plafond de pas du traceur en mouvement"),
  targetSpp: P("les échantillons vers lesquels une image fixe converge"),
  adaptiveIntegrator: P("le contrôle d'erreur de l'intégrateur"),
  integratorTolerance: P("la tolérance de l'intégrateur"),
  noiseThreshold: P("où l'échantillonnage adaptatif s'arrête"),
  qualityEps: P("le pas du traceur sur une image fixe"),
  qualitySteps: P("le plafond de pas du traceur sur une image fixe"),
  farFieldLut: P("le champ lointain lu dans une table au lieu d'être tracé"),
  // ---- the small machines' lightenings (Sam's decision of 9 Dec 2026; auto: tier ≤ 1)
  lightPixelCap: P("le budget de pixels plafonne le rapport de rendu", "palier ≤ 1"),
  lightCraftMaps: P("les textures des avions un niveau plus grossières", "palier ≤ 1"),
  lightKernels: P("moins de noyaux compilés gardés en mémoire", "palier ≤ 1"),
  lightStillTrace: P("une vue fixe près de la Terre non affinée par le traceur", "palier ≤ 1"),
  lightSceneryStream: P("le décor préparé un peu à la fois", "palier ≤ 1"),
  // (D23, Sam 16 Dec 2026 — Q25: content, so never by itself: proposed to the player, quality-policy.ts lighterSettings)
  lightScenery: C(
    "la ville lointaine dessinée jusqu'à 8 km au lieu de 20 ; lampes et voitures jusqu'à 4 km au lieu de 12 — proposé au joueur (D23)",
  ),
  lightSceneryBuild: P("la scène construite à son propre tour", "palier ≤ 1"),
  lightCellsFlow: P("les cellules de la ville préparées une à une", "palier ≤ 1"),
  lightSceneryOnce: P("le décor complet construit une fois, le rapide en attendant", "palier ≤ 1"),
  lightSky: P("la carte de la Voie lactée sans son niveau le plus fin", "palier ≤ 1"),
  lightCraftShadow: P("les cartes d'ombre de l'appareil à moitié de taille", "palier ≤ 1"),
  lightCockpitScreens: P("les écrans de l'A320 dessinés à 1024², montrés à 512²", "palier ≤ 1"),
  lightEarthMaps: P("les cartes des lumières de nuit et du relief de la Terre à moitié de taille", "palier ≤ 1"),
  lightSceneryWorker: P("le worker du décor arrêté entre deux scènes", "palier ≤ 1"),
  // ---- the Earth: its data, its ground, its scenery
  earthClouds: W("la couverture nuageuse, un état du ciel"),
  auroraLive: W("les aurores tirées de la vraie météo spatiale"),
  aurora: C("les aurores dessinées ou non"),
  iss: C("la station spatiale dessinée ou non"),
  jwst: C("le télescope James Webb dessiné ou non"),
  soho: C("la sonde SOHO dessinée ou non"),
  earthTerrain: C("le vrai relief ou une Terre lisse"),
  earthOrtho: C("les photographies aériennes (France, Suisse)"),
  orthoDelight: P("les ombres cuites des photographies levées"),
  earthIgnRelief: C("le relief plus fin des relevés nationaux"),
  earthIgnSilhouettes: C("les silhouettes lointaines (France)"),
  earthOverture: C("les bâtiments hors de France"),
  earthTerrainCache: P("le cache du sol (expérimental)"),
  earthTerrainRasterView: T("la vue pilote du raster du terrain"),
  earthTerrainRasterUse: P("les indices du raster donnés au traceur (expérimental)"),
  earthPipeline: P("la Terre proche dessinée par le raster ou le traceur (raster seul à la surface depuis le 15 déc. 2026)"),
  earthRasterShading: P("la cadence d'ombrage du sol", "auto : renderer.adaptRasterRate"),
  earthRasterScale: P("l'échelle du raster en mouvement"),
  earthTerrainRasterLevel: T("le niveau du pilote du raster"),
  earthSurface: C("l'imagerie satellite du sol"),
  earthScenery: C("le décor du monde : bâtiments, arbres, routes"),
  earthGrass: C("l'herbe à pied"),
  earthDetail: C("la portée du détail du sol"),
  earthStreetLamps: C("les lampadaires"),
  earthLowCover: C("la végétation basse vue d'avion (prototype)"),
  earthGrassDensity: C("le nombre de brins d'herbe"),
  earthGrassReach: C("la portée de l'herbe"),
  earthGrassWind: C("le balancement de l'herbe"),
  earthSceneryShadows: C("les ombres du décor"),
  // (Edmunds' forest — PLAN-EDMUNDS-AAA: classified 22 Dec 2026, the CI's A5 red since they came)
  edmundsTreeDist: C("la portée des arbres 3D d'Edmunds (au-delà, leurs imposteurs)"),
  edmundsTreeLod: P("la portée du détail le plus fin des arbres d'Edmunds (au-delà, le même arbre moins fin)"),
  edmundsFarTreeDist: C("la portée de la forêt lointaine d'Edmunds"),
  edmundsTreeDensity: C("le nombre d'arbres d'Edmunds"),
  refraction: C("la réfraction de l'air sur le Soleil et l'horizon"),
  horizonMaps: C("les ombres longues du relief"),
  sunShafts: C("les rayons crépusculaires"),
  // ---- the weather: the world's state
  weather: W("la météo locale"),
  wxSpeed: W("le vent"),
  wxFrom: W("la direction du vent"),
  wxGust: W("les rafales"),
  wxShear: W("le cisaillement du vent"),
  wxTurbulence: W("la turbulence"),
  wxVisibility: W("la visibilité"),
  wxFogTop: W("l'épaisseur du brouillard"),
  wxRain: W("les précipitations"),
  wxLightning: W("les éclairs"),
  wxDust: W("la poussière martienne"),
  wxTemperature: W("la température"),
  wxDew: W("le point de rosée"),
  wxPressure: W("la pression"),
  wx1Base: W("la base d'une couche nuageuse"),
  wx1Depth: W("l'épaisseur d'une couche nuageuse"),
  wx1Cover: W("la couverture d'une couche nuageuse"),
  wx1Density: W("la densité d'une couche nuageuse"),
  wx2Base: W("la base d'une couche nuageuse"),
  wx2Depth: W("l'épaisseur d'une couche nuageuse"),
  wx2Cover: W("la couverture d'une couche nuageuse"),
  wx2Density: W("la densité d'une couche nuageuse"),
  wx3Base: W("la base d'une couche nuageuse"),
  wx3Depth: W("l'épaisseur d'une couche nuageuse"),
  wx3Cover: W("la couverture d'une couche nuageuse"),
  wx3Density: W("la densité d'une couche nuageuse"),
  cloudForm: C("les formations nuageuses"),
  cloudDetail: P("le détail des nuages de la météo"),
  volumetricClouds: C("les nuages en volume, ou plats"),
  // ---- the interface
  glassBlur: C("le verre dépoli des panneaux"),
  fpsCap: T("le plafond de cadence"),
  showFps: T("la cadence affichée"),
  showLoading: T("le chargement affiché"),
  showNetwork: T("le réseau affiché"),
  // ---- the craft's look and the view
  shipLight: L("l'éclairage de l'appareil"),
  shipAlbedo: L("la clarté de la coque"),
  shipMetal: L("le métal de la coque"),
  shipCoat: L("le vernis de la coque"),
  shipRough: L("la rugosité de la coque"),
  shipLookYaw: W("la visée du regard libre"),
  shipLookPitch: W("la visée du regard libre"),
  pathInView: C("la trajectoire future dessinée dans la vue"),
};

/** the settings a knob table must hold: the schema's render section, or an effect on the scene, the display or the size */
export function knobWanted(d: { section?: string; effect?: string }): boolean {
  return d.section === "render" || d.effect === "scene" || d.effect === "display" || d.effect === "resize";
}

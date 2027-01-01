import { type DroneTuning, TUNING_DEFAULTS, TUNING_NUMBER_KEYS } from "./drone/tuning";
import type { IssCameraId } from "./system/iss-cameras";
import { LANDSCAPES, landscapeFov, photoUtc, viewHeading } from "./system/landscapes";
import type { BodyView } from "./system/our-side";
import { WEATHER_DIALS, type WeatherPreset } from "./weather";
import { M_SECONDS } from "./units";
import type { FormationId, Spacing } from "./game/formations";

// Shared order with the weather volume atlas. Zero delegates to the layer's meteorology.
export const CLOUD_FORMS = [
  "auto",
  "cumulus",
  "cumulonimbus",
  "cirrus",
  "lenticular",
  "mammatus",
  "stratocumulus",
  "supercell",
  "sea",
] as const;
export const CLOUD_DETAILS = ["performance", "balanced", "ultra", "cinematic"] as const;
export function cloudStyle(s: Pick<Settings, "cloudForm" | "cloudDetail">) {
  const form = CLOUD_FORMS.indexOf(s.cloudForm);
  const detail = CLOUD_DETAILS.indexOf(s.cloudDetail);
  return { form: Math.max(0, form), detail: detail < 0 ? 1 : detail };
}

export type Motion = "static" | "orbit" | "infall" | "forward" | "geodesic" | "comoving" | "barycentric";
/** The camera's placement (controls.ts): around the target, following it, free (carried by the nearest
 *  body; with gravity on, falling freely), on a tripod (fixed on the nearest body, turning with it).
 *  Where it looks is apart (Settings.lookAt): locked on the target, or free. */
export type Rotation = "orbit" | "follow" | "free" | "tripod";
/** A small machine's lightening (PLAN-REGLAGES-MACHINES M2): auto — on a modest device —, always, never (quality-policy.ts lightOn). */
export type LightToggle = "auto" | "on" | "off";
/** Bodies of the registered Gargantua system that can be targeted (src/system/bodies.ts). */
export type SystemBody = "miller" | "mann" | "k2" | "edmunds";
export const SYSTEM_BODIES: SystemBody[] = ["miller", "mann", "k2", "edmunds"];
/** our universe's bodies: the solar system (system/solar.ts) */
export type OurBody =
  | "sun"
  | "mercury"
  | "venus"
  | "earth"
  | "moon"
  | "mars"
  | "phobos"
  | "deimos"
  | "ceres"
  | "jupiter"
  | "io"
  | "europa"
  | "ganymede"
  | "callisto"
  | "saturn"
  | "mimas"
  | "enceladus"
  | "tethys"
  | "dione"
  | "rhea"
  | "titan"
  | "iapetus"
  | "uranus"
  | "neptune"
  | "triton"
  | "pluto"
  | "charon";
export const OUR_TARGETS: OurBody[] = [
  "sun",
  "mercury",
  "venus",
  "earth",
  "moon",
  "mars",
  "phobos",
  "deimos",
  "ceres",
  "jupiter",
  "io",
  "europa",
  "ganymede",
  "callisto",
  "saturn",
  "mimas",
  "enceladus",
  "tethys",
  "dione",
  "rhea",
  "titan",
  "iapetus",
  "uranus",
  "neptune",
  "triton",
  "pluto",
  "charon",
];
/** "iss": the International Space Station, on its real orbit around the Earth (system/iss.ts); "ranger",
 *  "lander", "endurance": the fleet's craft not flown (fleet.ts). (Another player's craft in a room, "net:<slot>",
 *  is one too at run time: targeting.ts netTargetId — docs/PLAN-RESEAU.md R6) */
export type Target =
  | "hole"
  | "star"
  | "wormhole"
  | "barycentre"
  | SystemBody
  | OurBody
  | "iss"
  | "jwst"
  | "soho"
  | "ranger"
  | "lander"
  | "endurance"
  | "shuttle"
  | "h145"
  | "ec130"
  | "f35"
  | "a320"
  | "drone";
export type RenderMode = "physical" | "redshift" | "temperature" | "order" | "steps";
export type ShiftMode = "full" | "gravitational" | "noBeaming" | "none";
export type Background = "real" | "stars" | "alien" | "checker" | "image";
export type Tonemap = "AgX" | "AgX punchy" | "ACES" | "clamp" | "Film";
export type Quality = "low" | "medium" | "high" | "ultra" | "realtime" | "game";

/** Integration / sampling budgets per quality level. */
type QualityKeys =
  | "realtimeEps"
  | "realtimeSteps"
  | "qualityEps"
  | "qualitySteps"
  | "targetSpp"
  | "adaptiveIntegrator"
  | "integratorTolerance"
  | "noiseThreshold";
export const QUALITY: Record<Quality, Pick<Settings, QualityKeys> & Partial<Settings>> = {
  low: {
    realtimeEps: 0.12,
    realtimeSteps: 300,
    qualityEps: 0.05,
    qualitySteps: 1500,
    targetSpp: 16,
    adaptiveIntegrator: false,
    integratorTolerance: 1e-4,
    noiseThreshold: 0.03,
    realtimeBudget: 30,
  },
  medium: {
    realtimeEps: 0.09,
    realtimeSteps: 450,
    qualityEps: 0.03,
    qualitySteps: 3000,
    targetSpp: 32,
    adaptiveIntegrator: true,
    integratorTolerance: 3e-5,
    noiseThreshold: 0.02,
    realtimeBudget: 30,
  },
  high: {
    realtimeEps: 0.07,
    realtimeSteps: 600,
    qualityEps: 0.02,
    qualitySteps: 4000,
    targetSpp: 64,
    adaptiveIntegrator: true,
    integratorTolerance: 1e-5,
    noiseThreshold: 0.01,
    realtimeBudget: 30,
  },
  ultra: {
    realtimeEps: 0.05,
    realtimeSteps: 1000,
    qualityEps: 0.02,
    qualitySteps: 8000,
    targetSpp: 256,
    adaptiveIntegrator: true,
    integratorTolerance: 2e-6,
    noiseThreshold: 0.005,
    realtimeBudget: 30,
  },
  // Best image that stays interactive (≈ 15 fps): a 60 ms GPU budget per frame spent on finer
  // blocks and finer realtime steps, a render scale a little under the display's, and reference
  // refinement (ultra) as soon as the view is still.
  realtime: {
    realtimeEps: 0.06,
    realtimeSteps: 700,
    qualityEps: 0.02,
    qualitySteps: 8000,
    targetSpp: 256,
    adaptiveIntegrator: true,
    integratorTolerance: 2e-6,
    noiseThreshold: 0.005,
    realtimeSubsampling: "auto",
    realtimeBudget: 60,
    temporalBlend: 0.5,
    pixelRatio: Math.min(globalThis.devicePixelRatio ?? 1, 1.25),
    denoise: true,
    dynamicResolution: false,
  },
  // The game's: a fluid frame rate first (≈ 60 fps: a 16 ms GPU budget, two frames in flight), the
  // render scale lowered for it when the subsampling alone is not enough (dynamic resolution), the
  // converged refinement lighter when the view holds still.
  game: {
    realtimeEps: 0.08,
    realtimeSteps: 500,
    qualityEps: 0.03,
    qualitySteps: 3000,
    targetSpp: 32,
    adaptiveIntegrator: true,
    integratorTolerance: 3e-5,
    noiseThreshold: 0.02,
    realtimeSubsampling: "auto",
    realtimeBudget: 16,
    temporalBlend: 0.5,
    pixelRatio: Math.min(globalThis.devicePixelRatio ?? 1, 1.25),
    denoise: true,
    dynamicResolution: true,
  },
};

/** (DS6) The drone's rates, controller, loop, airframe and camera (drone/tuning.ts: one table, Betaflight's names and ranges):
 *  `droneRatesType`, `droneLoopKhz` and the numbers of TUNING_NUMBER_KEYS. */
export interface Settings extends DroneTuning {
  spin: number;
  // camera (Boyer–Lindquist position of the observer)
  distance: number;
  inclination: number; // degrees from the spin axis
  azimuth: number; // degrees
  fov: number; // vertical, degrees
  telescope: boolean; // the telephoto / telescope: fields down to 0.02°, the view held on the target, a reticle
  telescopeSpot: boolean; // the telescope's spot meter: the exposure set by the target's disc alone (a faint galaxy, the wormhole's mouth, the Moon on a dark sky)
  yaw: number;
  pitch: number;
  roll: number;
  motion: Motion;
  beta: number; // only for "forward"
  // "geodesic": the camera is a massive body in free fall (gravity button); its 3-velocity relative
  // to the local static/ZAMO observer, components along the anchor's (r̂, θ̂, φ̂) at the camera
  velR: number;
  velT: number;
  velP: number;
  thrust: number; // proper acceleration of the flight keys when gravity is on [c²/M]; the Cinema engine
  /** the Ranger's engine: Cinema (thrust, quasi-impulsive) or Crew (crewG, long burns) */
  engine: "cinema" | "crew";
  crewG: number; // Crew engine's proper acceleration [g]
  fuel: boolean; // propellant gauge (relativistic rocket)
  exhaust: number; // effective exhaust speed [c]
  massRatio: number; // initial mass over dry mass
  showGeodesic: boolean; // draw the camera's predicted free-fall path
  rotation: Rotation; // the camera's placement: around the target, following it, free, on a tripod
  lookAt: boolean; // the view locked on the target (any placement, the ship's views too; around: always)
  target: Target; // the body orbited / aimed at
  // thin disk
  disk: boolean;
  diskTemp: number; // peak effective temperature, K
  diskOuter: number; // M
  turbulence: number;
  limbDarkening: boolean;
  diskBrightness: number;
  diskEmission: "visible" | "bolometric";
  diskTau: number; // vertical optical depth
  diskThickness: number; // scale height H/R (0 = infinitely thin slab)
  diskHaze: number; // the scattering mist over the volumetric disk (0: none)
  iss: boolean; // the International Space Station on its real orbit, near the Earth
  jwst: boolean; // the James Webb Space Telescope on its Sun–Earth L2 Halo orbit
  soho: boolean; // the SOHO solar observatory where it really flew, about the Sun–Earth L1
  endurance: boolean; // the Endurance on an orbit around the hole (cinematic scale)
  enduranceOrbit: number; // its orbit's radius [M]
  endurancePhase: number; // where on it at t = 0 [deg]
  enduranceIncl: number; // the orbit's tilt to the disk [deg]
  enduranceNode: number; // its ascending node's longitude [deg] (highest 90° after it)
  enduranceSize: number; // its diameter [M] (cinematic: at 64 m it would be far below a pixel)
  enduranceSpin: number; // its ring's turn [M of time]
  enduranceLight: number; // the disk's light on it (× the estimate)
  diskSmoke: number; // dark clouds of cool dense gas above the volumetric disk (0: none)
  flowPeriod: number; // M (no longer a setting: the GPU clock wraps after 1024 of them)
  // relativistic jet
  jet: boolean;
  jetLorentz: number; // bulk Lorentz factor Γ
  jetWidth: number;
  jetLength: number; // M
  jetIntensity: number;
  jetCutoff: number; // synchrotron cutoff frequency / green band
  jetKnots: number;
  // hot flow
  hotFlow: boolean;
  hotFlowHR: number;
  hotFlowAlpha: number;
  hotFlowIntensity: number;
  // sky
  background: Background;
  bgIntensity: number;
  starSize: number;
  starBrightness: number; // catalogue stars relative to the Milky Way map (1 = photometric calibration)
  skyL: number; // galactic longitude behind the hole (default view) [deg]
  skyB: number; // galactic latitude behind the hole [deg]
  skyRoll: number; // tilt of the galactic plane w.r.t. the black hole's equator [deg]
  // the sky chart over our sky (skychart.ts): the constellations' figures, their names, the named stars,
  // the equatorial grid of the date, the horizontal (alt-azimuth) grid, the ecliptic; its opacity (0 … 1)
  skyLines: boolean;
  skyNames: boolean;
  starNames: boolean;
  gridEquatorial: boolean;
  gridHorizontal: boolean;
  skyEcliptic: boolean;
  skyChartOpacity: number;
  // time
  animate: boolean;
  timeSpeed: number; // M per second
  // orbiting hot spot (flare)
  hotSpot: boolean;
  spotRadius: number; // orbital radius [M]
  spotSize: number; // Gaussian σ [M]
  spotTau: number; // optical depth through the centre
  spotTemp: number; // K
  spotBrightness: number;
  spotPhase: number; // azimuth at t = 0 [deg]
  spotHeight: number; // above the equatorial plane [M]
  // observation band
  band: "visible" | "230GHz" | "multi";
  radioTau: number; // vertical optical depth of the flow at 230 GHz, at r = 4 M
  radioTe: number; // electron temperature at r = 4 M [10¹⁰ K]
  radioNuS: number; // synchrotron frequency ν_s at r = 4 M, in units of 230 GHz
  radioJet: number; // jet brightness in the radio band
  beamUas: number; // instrument beam FWHM [µas] (0 = perfect resolution)
  radioPeak: number; // brightness temperature shown as white [10¹⁰ K] (230 GHz colour map)
  uasPerM: number; // angular size of GM/c² [µas] (3.8 for M87*, 5.0 for Sgr A*)
  returningRadiation: "off" | "offline" | "always"; // disk self-irradiation (quality passes)
  diskAlbedo: number;
  // polarization (Walker–Penrose transport of the electric vector)
  polarization: boolean;
  polView: "ticks" | "intensity";
  polField: "toroidal" | "radial" | "vertical" | "spiral";
  polFraction: number; // synchrotron polarization fraction (ordered field)
  polJetPitch: number; // jet field pitch angle from the flow direction [deg]
  polTickSize: number; // tick spacing, in pixels of a 1080p image
  // rendering
  renderMode: RenderMode;
  shiftMode: ShiftMode;
  realtimeSubsampling: "auto" | 1 | 2 | 3 | 4 | 6 | 8;
  realtimeBudget: number; // GPU time per realtime frame the automatic subsampling aims for [ms]
  fpsCap: 0 | 30 | 60 | 120; // images rendered per second at most (0: as the display refreshes)
  showFps: boolean; // the frame rate shown in a corner (frames per second, the frame's time)
  showNetwork: boolean; // the network's light in the top-left corner (ui/net-light.ts): downloading, stalled, failing, idle
  showLoading: boolean; // the data's loading shown under it while something loads: the relief's and the photographs' tiles, the scenery's step, a world's maps, the horizons' bake, what failed
  glassBlur: boolean; // the interface's panels blur the view behind them (the browser redoes it every frame)
  temporalReprojection: boolean; // realtime: the previous frames' image carried over by the camera's rotation
  sharpen: number; // the image's sharpening after the temporal pass (AMD's RCAS: 0 none … 1 strongest)
  motionDetail: "off" | "turns" | "low"; // realtime: denser rays while the camera turns fast ("turns"), and while low and fast over the ground ("low")
  purkinje: number; // the night's Purkinje shift (the eye's rods: dark scenes bluer, greyer; 0 none … 1)
  motionBlur: number; // the camera's motion blur in the realtime view (Q6 I6 A4): its exposure, as a share of a 30-image-a-second frame — 0.5: 1/60 s, a film camera's 180° shutter, at any frame rate; 0 none (the default: decision 38 (3)) … 1
  farFieldLut: boolean; // rays that stay far from the hole read a traced LUT between clean samples
  cloudForm: (typeof CLOUD_FORMS)[number];
  cloudDetail: (typeof CLOUD_DETAILS)[number];
  volumetricClouds: boolean; // the Earth's clouds near: a marched volume (else a textured shell)
  earthClouds: number; // the Earth's cloud cover drawn (0: a clear sky everywhere, 1: its map's)
  auroraLive: boolean; // the real space weather's Kp (NOAA SWPC) while the scene is within 3 h of now — the setting's otherwise (AM1)
  magnetosphere: boolean; // the near body's magnetosphere as a diagram (AM7): its field lines, magnetopause and bow shock
  aurora: number; // the auroras' activity (S2: a Kp index, 0 none … 9 a great storm): their oval's curtains in the night sky
  refraction: boolean; // the Earth's air bends the light from beyond it (PLAN-CIEL C3): the Sun, the Moon, the stars raised at the horizon
  /** R6a-ciel — the air near the sea forced into a mirage's profile (illustrative, never an observation): "warmSea" a sea warmer
   *  than the air (the setting Sun stretched, an inverted image), "inversion" a warm layer aloft (a duct: the horizon raised, the
   *  Sun lost in it); "off" the layered model's air alone; "weather" (R6b) the one the real weather makes plausible — the sea's
   *  temperature against the air's, an inversion aloft, the wind (system/refraction-weather.ts): plausible, never observed */
  mirage: "off" | "warmSea" | "inversion" | "weather";
  horizonMaps: boolean; // the near body's horizon maps (PLAN-REFRACTION-HORIZONS H1/H2): its relief's long shadows at the terminator, from afar
  autoWarp: boolean; // hub/manoeuvre sets warp; off: user's choice below its ceiling
  earthTerrain: boolean; // the Earth's real ground near the camera: elevation tiles streamed in (else the global map)
  earthTerrainCache: boolean; // experimental filtered surface cache, realtime Earth only; exact fallback otherwise
  orthoDelight: boolean; // L7b's prototype (decision 42): the IGN's orthophotos' cast shadows lifted from the LiDAR's canopy (z 17–18; system/ortho-delight.ts), off by default
  earthOrtho: boolean; // over France, the IGN's orthophotos (0.2–0.8 m) finer than the terrain tiles' imagery (I1)
  earthOverture: boolean; // outside France, the scenery's near buildings from Overture Maps (roof shapes, heights, colours, materials, parts) instead of OSM's (docs/PLAN-BATIMENTS-AAA.md B7)
  earthIgnSilhouettes: boolean; // with the IGN's survey, its far levels' overground (MNS − MNT, z 11–13: Paris's towers, the forests' tops on the horizon — I6)
  earthIgnRelief: boolean; // over France, the IGN's relief (RGE ALTI 1 m, LiDAR HD 0.5 m) on the terrain tiles, three levels finer (I2); the scenery's trees by its LiDAR canopy, their ground its (I4); its buildings the BD TOPO's (I5)
  earthTerrainRasterView: "off" | "depth" | "normals" | "difference"; // diagnostic raster patch; no replacement of physical rendering
  earthTerrainRasterLevel: number; // the raster's patch: cache level 0…7 (0: 1.2 m, the finest), the coarser ones rings round it
  earthTerrainRasterUse: boolean; // experimental: the tracer's ground rays start from the raster patch's distance (verified, else marched as before)
  earthRasterScale: number; // the raster pipeline's render scale in motion (0.75 by default — with a quarter shaded: 8 to 11 ms less than the full scale at an eighth, as sharp over the Alps, ~1.5 dB softer at Tarifa; 1: the canvas's; under it, upscaled by the display — renderer.taauOn: the temporal upsampling instead —; the camera held, the full scale to refine)
  earthRasterShading: "auto" | "every" | "half" | "quarter" | "eighth" | "sixteenth"; // the raster pipeline's shading: auto (the default: the renderer's choice by the device's tier and its measured frame time, one in two to one in sixteen — renderer adaptRasterRate), every pixel a frame, one in two (a checkerboard turned each frame), one in 2 × 2, in 4 × 2, in 4 × 4 — the others rebuilt from their fresh neighbours on the same surface, the history first
  earthPipeline: "trace" | "raster"; // the near Earth's primary visibility: the raster patch's pixels shaded (the default; where it cannot be — no real terrain, walking, offline, probes, relativistic views — traced), or traced (one ray a block) (docs/PLAN-RENDU-RASTER-AAA.md étape 1)
  earthSurface: "off" | "satellite" | "materials"; // regional Sentinel-2 / WorldCover pilot; independent of physical relief
  earthScenery: "off" | "balanced" | "high";
  earthSceneryShadows: boolean;
  groundRelight: "auto" | "photo" | "full"; // Q2 (decision 29): the aerial photographs' own light kept where our Sun stands near theirs (auto), always (photo: the photograph's shading alone), or never (full: the relief's n·L whole, as before)
  detailReach: "normal" | "far" | "veryFar"; // the ground's detail drawn farther — the scenery's box, the relief's windows — and led farther where the view looks
  sceneryHitboxes: boolean; // CPU collision wireframes, on foot only (diagnostic)
  // The small machines' lightenings (PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026: each one a toggle, to tune them for
  // the iPad and every machine): auto — on a modest device (tier ≤ 1: a tablet, a phone, an integrated GPU) —, on, off.
  // quality-policy.ts lightOn decides; each one's cost and gain in docs/progress/reglages-machines/.
  lightPixelCap: LightToggle; // the tier's pixel budget caps the render ratio even without dynamic resolution
  lightCraftMaps: LightToggle; // the aircraft's textures (real traffic's atlas, the F-35's maps) at half their size: a quarter of their memory
  lightKernels: LightToggle; // the tracer's compiled variants kept for two feature keys, not four (the browser's GPU process memory)
  lightStillTrace: LightToggle; // near the Earth, a still view keeps the flight's realtime frames: no traced refinement, no quality kernel compiled
  lightSceneryStream: LightToggle; // the scenery's cells prepared two at a time (near meshes first), idle cell workers ended, the scene's network cache 32 MiB
  lightScenery: LightToggle; // the far buildings within 8 km (20) in a 32 MiB pool (72), the far lamps and cars within 4 km (12): content left out — "auto" = proposed to the player, never on by itself (D23)
  lightSceneryBuild: LightToggle; // the scene's build and the scenery's cells never at once: the scene waits for the cells under way, they wait for it
  lightCellsFlow: LightToggle; // the scenery's cells prepared one at a time, 250 ms apart: the far city arrives more slowly, nothing left out
  lightSceneryOnce: LightToggle; // the full scene asked once its street cells are in (120 s at most): built once, not again when they come
  lightSky: LightToggle; // the Milky Way's map at 2048×1024 (4096×2048): 21 MiB of rgba16float instead of 85
  lightCraftShadow: LightToggle; // the craft's shadow maps at 2048×1024 for the two (4096×2048): 8 MiB of depth instead of 32
  lightCockpitScreens: LightToggle; // the A320's displays' atlas at 2048² (4096²), each display at 512²: 21 MiB instead of 85
  lightEarthMaps: LightToggle; // the Earth's night lights at 1024² a face (2048²), its relief map at half its width: ~27 MiB instead of ~107
  lightSceneryWorker: LightToggle; // the scene's worker ended once each scene is handed (its heap given back), made again for the next
  earthGrass: "off" | "balanced";
  earthStreetLamps: boolean; // Q8 L10: the streets' lamps along the town streets (plausible places, not the real ones) and their pools of light at night in place of the streets' even wash
  earthDetail: boolean; // Q7 L8 / VIPER B3: the ground's detail scans near (grass, soil, gravel, rock, asphalt; CC0 ambientCG) over the photographs, their hue kept
  earthLowCover: boolean; // VIPER B5's first step: tufts, bushes and reed clumps round a camera under 300 m over the Earth, out to 240 m (character-renderer.ts COVER) — off by default: measured +1–2 ms for little seen (Q8.md)
  earthGrassDensity: number; // the share of the grass blades drawn (0.25 … 1; 1 the authored density)
  earthGrassReach: number; // the vegetation drawn out to this distance from the astronaut [m] (8 … 30)
  earthGrassWind: number; // the grass's sway (0 still … 2; 1 as authored)
  edmundsTreeDist: number; // Edmunds 3D forest reach [m] (250 … 1400; smooth dithered crossfade into far impostors)
  edmundsTreeLod: number; // Edmunds high-detail Hero LOD 0 distance [m] (60 … 400; beyond it, Mid LOD 1)
  edmundsFarTreeDist: number; // Edmunds far forest impostors horizon reach [km] (4 … 28)
  edmundsTreeDensity: number; // Edmunds forest & understory density multiplier (0.4 … 1.6; 1 as authored)
  walkSpeed: number; // on foot: the walking speed [m/s] (the walk clip keeps its pace at 1.4)
  runSpeed: number; // on foot: the running speed [m/s] (held Shift)
  jumpSpeed: number; // on foot: the jump's launch speed [m/s] (its height follows the local gravity)
  characterDistance: number; // on foot: the camera's distance behind the character [m] (the wheel changes it; a wall shortens it)
  realtimeEps: number;
  realtimeSteps: number;
  qualityEps: number;
  qualitySteps: number;
  targetSpp: number;
  adaptiveIntegrator: boolean; // error-controlled RK4 in the converged pass
  integratorTolerance: number;
  noiseThreshold: number; // adaptive sampling: relative std. error at which a pixel stops (0 = off)
  temporalBlend: number; // weight of a new realtime sample in the temporal accumulation (1 = off)
  denoise: boolean; // variance-guided à-trous filter on accumulated images
  denoiseStrength: number;
  exposure: number; // EV
  autoExposure: boolean; // the light meter sets the exposure (the setting: a bias on top)
  bloom: number; // fraction of the energy spread by the optical PSF
  dof: boolean; // depth of field (a thin lens)
  dofAperture: number; // its largest circle of confusion, in units of 3 % of the image's height
  dofFocus: number; // focus distance [M]; 0: autofocus (the depth at the image's centre)
  lensFlare: number; // strength of the lens's ghosts and halo (0: none)
  tonemap: Tonemap;
  cameraLens: "standard" | "gopro"; // the outside views' lens (Q6 I8, decision 38): GoPro — an action camera's: rectilinear within 28°, compressed past it, 100° across, a 2.39:1 band, the HUD hidden (src/lens.ts)
  goproHud: "off" | "minimal"; // the GoPro lens's HUD (decision 32 (6)): none by default; minimal — speed, altitude, heading in the band's lower margin, as an action camera's data strip
  lookProfile: "auto" | "camera" | "neutral"; // the image's profile (Q6 I6, decision 32): Camera — a discreet footage grade, a light grain, a vignette — in the game's flight views, Neutral (physical) elsewhere — the Lab, science, photos (auto); or forced
  hdr: "auto" | "on" | "off"; // extended-range (EDR/HDR) canvas output
  hdrPeak: number; // brightest displayable value, in units of SDR white
  pixelRatio: number;
  quality: Quality;
  // overlays & physical units
  shadowGuide: boolean;
  massSolar: number; // only used for physical-unit readouts
  cinematicSpeed: number; // orbit: °/s, dive: proper time M/s
  // Interstellar's wormhole (Dneg metric): our universe (ℓ < 0) ↔ the black hole's universe (ℓ > 0)
  wormhole: boolean;
  anchor: "hole" | "wormhole"; // what the camera orbits (distance/inclination/azimuth refer to it)
  whL: number; // camera position ℓ when orbiting the wormhole [M] (< 0: our side)
  whRho: number; // throat radius ρ [M]
  whLength: number; // length of the cylindrical interior over the throat radius, 2a/ρ
  whLensing: number; // lensing width over the throat radius, W/ρ
  whDist: number; // distance of the far mouth from the black hole [M]
  whIncl: number; // polar angle of the far mouth from the spin axis [deg]
  whAzimuth: number; // azimuth of the far mouth [deg]
  whOrbit: boolean; // the far mouth on a circular equatorial Kerr orbit at whDist (else static)
  whPhase: number; // its orbital azimuth at t = 0 [deg]
  journeyDuration: number; // cinematic trip through the wormhole [s]
  // cinematic mode (artistic, not physical): a liquid surface across the wormhole's throat
  cinematic: boolean;
  waterRipples: number; // ripple strength (slopes), 0: a still mirror-flat surface
  waterMirror: number; // reflectance at normal incidence (water: 0.02)
  waterSpeed: number; // pace of the waves (their own clock, independent of the scene's time)
  waterGlow: number; // light scattered by the liquid (crests, sheen towards the rim)
  waterColor: string; // colour of the liquid (sRGB "#rrggbb"): what the light going through is filtered towards
  waterDensity: number; // how strongly it colours that light (0: clear)
  waterGlowColor: string; // colour of the scattered light
  // the spaceship carrying the camera (Interstellar's Ranger)
  ship: boolean;
  /** the craft flown (vessels.ts): the Ranger, the Lander, the Endurance */
  vessel: "ranger" | "lander" | "endurance" | "shuttle" | "f35" | "a320" | "h145" | "ec130" | "drone";
  shipMount: string; // attach point of the camera (ship.ts MOUNTS)
  camSoft: "off" | "chase" | "hull"; // the hull views softened (controller/camrig.ts): none, the chase and the dorsal, every outside attach point on the hull
  camBinding: "lockToTarget" | "lockNoRoll" | "worldUp" | "world"; // how the softened view's offset turns with the craft (Cinemachine's binding modes)
  camDampPitch: number; // its rotation's damping on the pitch [s]
  camDampYaw: number; // on the yaw [s]
  camDampRoll: number; // on the roll [s]
  camDampPos: number; // its position's damping [s]: left behind by the accelerations
  camLookahead: number; // the aim led along the motion [s]
  camScreenX: number; // the composer: the craft's place on the screen (−0.4 … 0.4 of the frame, right > 0)
  camScreenY: number; // (up > 0)
  camDutch: number; // the dutch angle [°]
  camNoise: "none" | "handheld" | "shake" | "rumble" | "vibration"; // the noise profile (the softened views and the director's shots)
  camNoiseAmp: number; // its amplitude gain
  camNoiseFreq: number; // its frequency gain
  camImpulse: number; // the impulses' gain: the touchdown, the boom, the latches, a wheel (0: none)
  camBlend: "easeInOut" | "easeIn" | "easeOut" | "hardIn" | "hardOut" | "linear" | "cut"; // the blends between views (Cinemachine's default blend)
  camBlendTime: number; // their time [s]
  // the voyage to a target (src/camera/voyage.ts, PLAN-CAMERA-AAA): by the trip's own pace, a peak speed, a duration
  // (the traveller's or the world's), an acceleration; played back in so many seconds (0: real time); who goes
  voyageBy: "auto" | "beta" | "tau" | "t" | "accel";
  voyageBeta: number; // the peak speed [c]
  voyageSeconds: number; // the duration chosen [s]
  voyageG: number; // the proper acceleration [g]
  voyageWall: number; // the playback's length [s] (0: real time)
  voyageWho: "observer" | "ship";
  voyageCine: "sequence" | "montage"; // the cinematic voyage (⇧G): one continuous shot, or cuts
  subjectView: "around" | "chase" | "aboard" | "tower" | "airport" | "group"; // the view about a craft targeted (camera/subjectcam.ts); the airport's movements filmed (controller/airportview.ts); several craft framed together (« group »: the target and camera.subject.group — PLAN-GUERRE-AAA, the films)
  issView: "off" | IssCameraId; // Q6-ISS ISS4: the view through a live stream's camera on the station (system/iss-cameras.ts), the ISS targeted and no craft flown — over subjectView; saved with the scene
  camSpeedFov: number; // the softened views' lens widened with the speed and the afterburner (its gain; 0: none)
  cineShot: "auto" | "chase" | "orbit" | "pass" | "tracking" | "planet" | "system"; // the director's view (cine/brain.ts): its shot, or the director choosing
  cineShake: number; // its noise: the air's buffeting, the engine's rumble, the hand (0 … 1)
  flightShake: number; // a plane's view shaken by its flight: the runway, the buffet, Mach 1, the afterburner, the touchdown (0 … 1)
  heatHaze: boolean; // the jet's heat haze: the background shimmering through its hot exhaust
  f35GEffects: boolean; // the F-35: the grey-out and the red-out under load
  f35Vapour: boolean; // the F-35: the vapour sheet and threads pulling hard
  f35Breathing: boolean; // the F-35: the pilot's breathing in his mask, heard from the cockpit
  f35GLimit: number; // the F-35: its flight control laws' load limit [g]
  f35Law: "normal" | "direct"; // the F-35: its flight control law — the real one, or the stick on the surfaces (no computer)
  f35AutoProtect: boolean;
  f35Instructor: "off" | "calls" | "full"; // the instructor (A4): off, the calls only, the calls and its live panel // the F-35's Auto-GCAS and Auto-ACAS (A2): the ground's and the others' collisions avoided by the jet itself (always in the assisted levels)
  f35AarMode: "level" | "auto" | "assisted" | "manual"; // the air refuelling (controller/aar.ts): as the assistance asks (the beginner's auto, else assisted) · the systems fly it all · they hold the probe on the basket's line, the throttle closes · the pilot flies it
  f35Assist: "manual" | "realistic" | "assisted" | "beginner"; // the F-35's assistance (A1): the direct law · the real one · auto-throttle, 20° of incidence, the ground's protection · aimed: the stick moves where it goes
  f35InfiniteFuel: boolean; // the F-35: the tanks never empty
  f35Variant: "B" | "C"; // the F-35: the B (short take-off, vertical landing) or the C (the carrier's: catapult, wires)
  f35InfiniteAmmo: boolean; // the F-35 in a fight: the stores never spent
  f35Invulnerable: boolean; // the F-35 in a fight: no damage taken
  f35AiSkill: "easy" | "normal" | "ace"; // the aggressors' skill
  formShape: FormationId; // the formation flown (game/formations.ts): its shape, its spacing, our place in it (2…4)
  formSpacing: Spacing;
  formPos: number;
  wingmen: number; // the AI wingmen flying with the F-35 (controller/wingmen.ts): 0 to 3
  traffic: boolean; // the real air and sea traffic about the craft, else the camera (traffic/focus.ts, feed.ts, the relay server/traffic.ts)
  lighthouses: boolean; // the world's lighthouses (PLAN-PHARES-AAA): their lights at their real character, sectors and range, their towers near
  lighthouseBeams: boolean; // the lighthouses' turning beams seen in the air at night (PLAN-PHARES-AAA PH5; Sam: on)
  gisFlight: boolean; // (PLAN-GIS-VIEWER-AAA V1) « GIS data »: the GIS project's layers drawn with a craft too (aircraft, spacecraft, space) — each layer's ✈ chooses
  seaLife: boolean; // the sea's own life where the AIS shows no ship near (game/seasim.ts): cargo ships, tankers, ferries, fishing and sailing boats, at anchor
  nearSea: "off" | "low" | "medium" | "high"; // the sea up close (sea/near-sea.ts): breakers, foam, the wash on the sand, the view under water
  nearSeaRes: 0.6 | 0.75 | 1; // the side of its image over the game's own (Sam, 30 Dec 2026: the player's choice, 75 % at first)
  seaState: "auto" | "calm" | "slight" | "moderate" | "rough" | "storm"; // the Earth's sea: as the weather raises it, or the player's own (sea/marine.ts pickedSea)
  tide: "auto" | "high" | "low" | "mean"; // the Earth's tide: the place's and the date's (sea/tide.ts), the fortnight's highest or lowest water, none
  seaFrom: number; // where a chosen swell comes from [° true]
  seaFft: boolean; // the sea's waves by FFT (sea/fft-gpu.ts: three cascades, their foam and relief) — off: the twelve trains
  tcas: boolean; // the TCAS for every craft in the air (PLAN-RADAR-AAA RD4): the transponders about graded, TA and RA shown and said
  trafficDelay: number; // the real aircraft drawn this far behind the real time [s] (0: live, carried on from their last report; two minutes: on their smoothed path)
  atcRadio: "auto" | "fr" | "en"; // the airport view's radio (traffic/atc.ts): auto — French to French crews at a French airfield, English otherwise, as on the real frequencies —; every exchange in French; in English
  f35EnemyMissiles: boolean; // the aggressors' and the SAM's missiles fired
  f35Radar: boolean; // the radar's scope on the helmet in a fight
  f35RadarRange: "auto" | "10" | "20" | "40" | "80" | "160"; // its range [km]
  f35RadarRelief: boolean; // the relief under the radar's scope: the ground above us red, near amber, below green, the sea
  radarTrails: "off" | "short" | "long"; // each track's history on the radars and maps (PLAN-RADAR-AAA RD7): none, 30 s, 3 min
  radarTrailLock: boolean; // the lock's and the selection's history kept even when the trails are off
  radarTrailMissiles: boolean; // a missile's last 5 s always drawn (its smoke on the screens)
  f35ThreatCalls: boolean; // TARS calls the threats in a fight: the missiles at us (break, flares, notch), the bandits by their BRAA, a hit, a kill
  f35RadioRoles: boolean; // the flight's radio in its roles' voices: the wingmen, the AWACS Darkstar (the picture), the carrier Mother and its LSO Paddles — shared with the room
  f35WeaponPanel: boolean; // the weapons' panel in a fight
  f35Avionics: boolean; // the avionics' status block on the helmet
  f35HmdColor: "green" | "amber" | "cyan" | "white"; // the helmet's symbology's colour
  f35HmdBrightness: number; // its brightness (0.3 … 1)
  f35HmdLook: "readable" | "realistic" | "cinematic"; // the helmet's symbology: outlined dark (the most readable), the light on a visor (a glow, a faint shade), or a wider glow
  f35PcdStyle: "realistic" | "cinematic"; // the panoramic display's look: a real PCD's, or with glow, rings and sweeps
  f35PcdBrightness: "auto" | "day" | "night" | "nvg"; // its brightness: the light's, or its knob's
  a320Livery: "kerr" | "white" | "SWR" | "AUA" | "DAL" | "AAL"; // the A320's livery: the house's, white, or a real airline's (docs/PLAN-A320.md)
  a320Effects: boolean; // the A320: the air and the ground it shows — the wing's vapour, its vortices, the inlets', the tyres' smoke, a wet runway's spray (A13)
  a320Assist: "realistic" | "assisted"; // the A320's assistance (PLAN-A320-VOL-AAA W2): realistic — nothing done for the crew; assisted — gear up at a positive climb, the flaps up with the speed, CL at the thrust reduction, AP1 once allowed, the spoilers armed, idle at 20 ft (controller/a320assist.ts)
  a320Start: "cold" | "apu" | "ready"; // the A320 placed on the ground: cold and dark, the APU running, or ready for take-off (A10)
  netMenu: boolean; // the network's menu and buttons (docs/PLAN-RESEAU.md): off, the game shows no trace of it
  netFreeFight: boolean; // in a room, in the F-35, no match: the free fight — every craft a target, friendly fire on
  netCrewActions: boolean; // the crew screens (crew/) may act aboard — everything but flying (docs/PLAN-CREW-ACTIONS.md); off: the pilot's lock
  netLightDelay: "real" | "tenth" | "off"; // the light's time to the crew's ground stations (PLAN-VAISSEAUX K5): real · a tenth · none
  cineDynamicFov: boolean; // its lens widened with the speed and the afterburner, the long lens on the still cameras
  characterShoulder: number; // on foot: the camera over the right shoulder [m] (0: behind the head)
  shipAlbedo: number; // hull albedo (light grey paint in the film)
  shipMetal: number; // metalness of the plating (0 painted … 1 bare metal)
  shipRough: number; // roughness scale (lower: glossier)
  shipLight: number; // gain on the light the hull receives (1: physical)
  shipCoat: number; // clear coat over the paint (0…1)
  shipLookYaw: number; // free look: the camera turned on its mount [deg]
  shipLookPitch: number;
  // companion star on a circular equatorial orbit around the hole
  sun: boolean;
  sunOrbit: number; // orbital radius [M]
  sunRadius: number; // [M]
  sunTemp: number; // photosphere temperature [K]
  sunBrightness: number;
  sunPhase: number; // orbital azimuth at t = 0 [deg]
  sunMass: number; // mass of the star [M]: its weak field bends light and pulls the camera
  // a planetary system from the body registry (src/system/bodies.ts)
  system: "none" | "gargantua";
  // the game: the Ranger's handling, the ground, the tools
  turnRate: number; // attitude control: top turning rate [°/s]
  turnAccel: number; // attitude control: angular acceleration (reaction wheels + RCS) [°/s²]
  rcsFraction: number; // RCS translation, as a fraction of the main engine's thrust
  crashSpeed: number; // touching the ground faster than this is a crash [m/s]
  gearForgiving: boolean; // the landing gear's limits three times a real one's (an easier landing)
  spaceAssist: "manual" | "realistic" | "assisted" | "beginner"; // a spacecraft's assistance (PLAN-VAISSEAUX X0): no SAS · the pilot's SAS · SAS always, the drift held near a target · the same, gentle rates
  spaceInfinitePropellant: boolean; // a spacecraft's tanks never empty (the crew engine's propellant)
  spaceAutoProtect: boolean; // a spacecraft's protections act in the realistic level too (the ground: the hover; the keep-out sphere: station keeping)
  spaceFailures: "off" | "rare" | "realistic" | "hard"; // a spacecraft's failures drawn: none · rare · realistic · hard (off for a beginner)
  spaceConsumables: boolean; // a spacecraft's electricity, oxygen and scrubbers counted
  heliAssist: "gtc" | "att" | "sas" | "off"; // a helicopter's help, kept from one flight to the next: the hover held hands off · its attitude held · its turns damped · bare (heli/afcs.ts)
  heliProtect: boolean; // a helicopter's protections: the ground ahead cleared by itself, its autorotation flown when no engine turns (controller/heliaids.ts)
  shuttleEngineer: boolean; // the Space Shuttle's systems' switches set phase by phase by a flight engineer (off: the crew's own)
  gyroscopes: boolean; // near the hole, the ship's axes carried as gyroscopes (Fermi–Walker: gyro.ts), else fixed on the distant stars
  wind: 0 | 1 | 2 | 3; // the wind and its turbulence: calm, light, moderate, strong (wind.ts) — the fair weather's
  sunShafts: number;
  wxSpeed: number;
  wxFrom: number;
  wxGust: number;
  wxShear: number;
  wxTurbulence: number;
  wxVisibility: number;
  wxFogTop: number;
  wxRain: number;
  wxLightning: number;
  wxDust: number;
  wxTemperature: number;
  wxDew: number;
  wxPressure: number;
  wx1Base: number;
  wx1Depth: number;
  wx1Cover: number;
  wx1Density: number;
  wx2Base: number;
  wx2Depth: number;
  wx2Cover: number;
  wx2Density: number;
  wx3Base: number;
  wx3Depth: number;
  wx3Cover: number;
  wx3Density: number;
  weather: WeatherPreset; // the weather flown through (weather.ts): a preset, a draw, the airfields' real one
  ballistic: number; // ballistic coefficient m/(C_D A): how hard the air brakes the ship [kg/m²]
  damage: boolean; // the air's heat and loads can destroy the craft (off: alarms only)
  flightMode: "rocket" | "plane" | "sf"; // how the flown craft is flown in the air (pilot.ts FlightMode)
  antigrav: boolean; // the flight computer's mode holds against gravity and the air for free
  autosave: boolean; // keep the flight in the browser and resume it at the next visit
  autosaveEvery: number; // [s]
  rangerStatus: boolean; // the Ranger's status (sphere of influence, orbit, target) in the telemetry
  soiRings: boolean; // the spheres of influence on the map
  lagrangePoints: boolean; // Lagrange points (L1–L5) and Halo orbits on the 3D maps
  pathInView: boolean; // the ship's future path drawn in the view (the cyan tube; the map keeps it)
  // the HUD's aids over the view (ui/hud/symbology.ts): each shown where it helps, each can be turned off
  hudHorizon: boolean; // the pitch ladder about the local vertical (no horizon line since 16 Nov 2026 — Sam)
  speedLines: number; // the speed felt (ui/speedfx.ts): the air's streaks past the eye, the edges darkened (0: none)
  gVignette: boolean; // a hard pull's grey-out (from 5 g, a tunnel at 9)
  hudKind: "auto" | "atmo" | "space" | "approach"; // the ship's HUD (game/hudkind.ts): chosen by the flight's phase, or forced
  hudViews: "chaseDorsal" | "outside" | "all"; // where the whole HUD shows: the chase and dorsal views, every outside view, everywhere
  hudJet: "on" | "off"; // plane mode in the air: a fighter's HUD (ui/hud/jethud.ts) in green — in the units chosen
  visualAssist: boolean; // interactive Visual Copilot Deck (ui/visual-assist.ts): live explained autopilots & FCU controls for A320, F-35, and spacecraft
  units: "metric" | "imperial"; // the units shown everywhere (ui/unitsys.ts): metres, m/s, km — or feet, knots, nautical miles
  hudHeading: boolean; // the heading tape (the world's north)
  hudBank: boolean; // the bank scale and its pointer
  hudMarkers: boolean; // radial and normal marked in the view
  hudEdge: boolean; // arrows at the screen's edge to the markers out of it
  hudAoA: boolean; // in the air: the angle of attack's bracket and stall marks, the sideslip ball
  hudEnergy: boolean; // in the air: the energy chevron (the speed's rate), the load
  hudDirector: boolean; // in the air: the flight director (the flight computer's commanded path)
  hudPath: boolean; // the predicted path drawn in perspective in the view (both universes)
  hudFuture: boolean; // the ship's places to come: +10, +30, +60 s, a quarter of the orbit
  hudImpact: boolean; // where the path meets the ground (or the air's top, the horizon), its countdown
  hudRunway: boolean; // the runway in reach: its outline, centreline, aim point, the offsets, FLARE
  a320GlideAid: boolean; // the A320's cockpit: the runway's aid (its outline, centreline, glide path's aim point) drawn over the view
  hudAllRunways: boolean; // the airport's other runways too, toned down, their numbers (PLAN-APPROCHES AP7: Sam, on by default)
  approachPathOnMap: boolean; // the approach chosen or flown drawn on the tactical map, the HUD's radar, the TSD (PLAN-APPROCHES AP8)
  approachProfile: boolean; // the approach's vertical profile under the tactical map (AP4's PROF; AP8: a setting)
  approachAutoTailwindKt: number; // the automatic choice leaves out an end with more tail wind than this [kt] (AP8; 10 by default)
  approachShowBuilt: boolean; // the built approaches listed too — the wheel, the airfield's card — beside the real ones (AP8)
  ilsIdentAudio: boolean; // the localizer's ident keyed in Morse in the headset once received (PLAN-APPROCHES AP9)
  markerAudio: boolean; // the marker beacons' tones over them (outer 400 Hz, middle 1 300 Hz, inner 3 000 Hz — AP9)
  hudHover: boolean; // the vertical landing: drift scope, vertical speed, the stop burn, the touchdown spot
  keyHints: boolean; // the keys that matter now, in a strip that fades (ui/keyhints.ts)
  scannerMode: "structure" | "load" | "topo" | "ident" | "space"; // the scanner's mode (PLAN-SCANNER-AAA — scanner/state.ts SCAN_MODES; ⇧@ held: the wheel)
  scannerIntensity: number; // the scanner's strength over the view (0.2 … 1)
  scannerLabels: boolean; // the scanner's labels on what it finds (a dozen at most) and its strip
  scannerSound: boolean; // the scanner's sound: its wave, the held scan's hum
  showLicenses: boolean; // show or hide data source / license attributions in the bottom-right corner
  verifyWatch: boolean; // __bh.verify's monitor: the game's invariants and guidance machine read every frame (docs/PLAN-VERIFICATION-REELLE.md V3)
  showNavball: boolean; // show or hide the 3D attitude ball (navball) in the flight HUD
  uiScale: number; // the interface's panels, menus and dock, scaled (0.8 … 1.5)
  hudPalette: "default" | "okabe"; // the markers' colours (Okabe–Ito: told apart by every eye)
  reduceMotion: boolean; // no blinking, no sliding, no animated panels
  hudBurn: boolean; // the next burn: countdown, Δv, its length, the aim ring
  hudDock: boolean; // the docking: gates along the port's axis, the scope down it, range, closing
  hudRelativity: boolean; // near Gargantua: the clock rate, γ, the sky's Doppler, bound or escaping, the radii, the tide
  cockpitAids: boolean; // the same aids on the cabin's screens (the PFD, NAV, DOCKING / LANDING, PLAN, CLOCKS)
  autoGear: boolean; // the landing gear lowered and raised by itself (below 600 m over the ground), not commanded
  cockpitPages: string; // each cockpit display's page chosen (8, comma-separated; empty: its own, automatic)
  cabinLight: number; // the cabin's ceiling lights, 0 (off) … 1 (the cockpit's dimmer)
  nightLighting: boolean; // the cabin lit red at night (the cockpit's NIGHT switch)
  navLights: boolean; // the Ranger's navigation lights (the cockpit's switches)
  strobeLights: boolean; // its strobes
  landingLights: boolean; // its landing lights
  sound: boolean; // the sound (flight computer, thrusters, cabin, interface)
  soundVolume: number; // master, 0…1
  soundAlerts: number; // the alarms (audio/alarms.ts): the warnings, the missile warning, the A320's aural alerts
  soundBeeps: number; // the flight computer's beeps
  soundEngines: number; // the flown craft: its engines, its RCS, its gun
  soundWorld: number; // the world: wind, rain, thunder, booms, explosions, the runway, the other craft
  soundAmbience: number; // the cabin (life support, reaction wheels, the hull, the breathing)
  soundUi: number; // the interface's clicks
  soundHeadphones: boolean; // headphones: the sources placed in 3D (HRTF); speakers: equal-power panning
  groundAlerts: "full" | "reduced" | "off"; // the ground's warnings low in the air (game/gpws.ts): an airliner's every callout, a fighter's few, the last-moment pull-up alone
  voice: boolean; // the voices spoken (the landing's callouts, mission control, TARS — PLAN-TARS); off: subtitles alone
  soundVoice: number; // their volume, 0…1
  subtitles: boolean; // the line being said shown, its speaker named
  music: boolean; // the score at the flight's great moments (PLAN-TARS T4); off by default (Sam, 23 Dec 2026)
  soundMusic: number; // its volume, 0…1
  tarsRemarks: boolean; // TARS speaks unasked at the flight's moments (PLAN-TARS T5b)
  tarsHonesty: number; // his honesty, 0…100 %
  tarsHumour: number; // his humour, 0…100 %
  tarsOnline: boolean; // TARS through OpenRouter when a key is there (T6); off: his written lines
  tarsModel: string; // the model TARS thinks with through OpenRouter (PLAN-TARS-AGENT; ai/openrouter.ts AGENT_MODELS)
  tarsWake: boolean; // his reflexes and rules wake him (B1); off: he speaks only when asked
  tarsEar: "auto" | "deepgram" | "browser"; // what hears the pilot's words: Deepgram when within reach (a key, the dev relay), or the browser's recognition
  tarsEarModel: "nova-3" | "nova-2"; // Deepgram's recognition model
  tarsEarLang: "game" | "fr" | "en" | "multi"; // the language heard (the game's, one, or both mixed: nova-3's multilingual)
  tarsTalkMode: "hold" | "toggle"; // his key: held while speaking, or pressed to start and again to end
  tarsVoiceEngine: "auto" | "deepgram" | "robot" | "system"; // his voice: Deepgram's (Aura-2), the game's robot (English), the system's
  tarsVoiceFr: string; // his Deepgram voice in French (aura-2-…-fr)
  tarsVoiceEn: string; // his Deepgram voice in English (aura-2-…-en)
  tarsVoiceEffect: "robot" | "clean" | "radio"; // what his Deepgram voice goes through: TARS's grit, nothing, a radio's band
  tarsSystemVoice: string; // the system voice he speaks with ("": the best for the language)
  tarsVoiceRate: number; // a system voice's pace (1: its own)
  tarsVoicePitch: number; // a system voice's pitch (1: its own)
  radioVoiceEngine: "auto" | "deepgram" | "system"; // mission control's and the tower's voices
  radioVoiceFr: string; // their Deepgram voice in French
  radioVoiceEn: string; // their Deepgram voice in English
  tarsBudget: number; // what his own initiatives may cost an hour [USD] (B1)
  haptics: number; // the controllers' vibrations, 0 (none) … 1
  // the Circuit Playground panel (src/pupitre, docs/PUPITRE-CPX.md): a board the player has allowed once taken up again by itself, its
  // lights' strength 1…100 %, following the light of the room or not
  pupitre: boolean;
  pupitreBright: number;
  pupitreAutoLight: boolean;
  // the board tilted flies the craft while a finger is on A7; its few sounds
  pupitreTilt: boolean;
  pupitreSound: boolean;
  dynamicResolution: boolean; // lower the render scale when the GPU cannot keep the frame budget
  /** the drone on a game pad (input/dronepad.ts — PLAN-DRONE-SIM-AAA DS3): its stick mode, as a radio's; its throttle on the
   *  right trigger, on its stick, or its stick centred as a 3D drone's (released no thrust, down reversed — 21 Dec 2026, the
   *  default) (a radio's channels are its own: its mode is set on the radio) */
  droneStickMode: "1" | "2" | "3" | "4";
  droneThrottle: "trigger" | "stick" | "centre";
  /** (22 Dec 2026, Sam) the FPV drone's props symmetric (3D props): reversed — 3D's lower range, the turtle — they push as hard
   *  as forwards; off, a cambered prop's half (prop.reverse). Swapped on the ground, disarmed */
  droneProps3d: boolean;
  /** (DS13) the drone's tactical map in a corner of its OSD (ui/drone-map.ts — the pad's L3), its range: the centre to the nearer
   *  edge [m], one of DRONE_MAP_RANGES (the pad's D-pad ← →) */
  droneMap: boolean;
  droneMapRange: number;
  /** the Parrot Flypad as a pad, read from Flypad Studio on the network (input/flypad.ts; its address kept in the browser) */
  flypad: boolean;
}

export function defaultSettings(): Settings {
  return {
    spin: 0.94,
    distance: 36,
    inclination: 82,
    azimuth: 0,
    fov: 45,
    telescope: false,
    telescopeSpot: true,
    yaw: 0,
    pitch: 0,
    roll: 0,
    motion: "static",
    beta: 0.3,
    velR: 0,
    velT: 0,
    velP: 0,
    thrust: 0.02,
    engine: "cinema",
    crewG: 1,
    fuel: true,
    exhaust: 0.1,
    massRatio: 20,
    showGeodesic: true,
    rotation: "orbit",
    lookAt: false,
    target: "hole",
    disk: true,
    diskTemp: 9000,
    diskOuter: 22,
    turbulence: 0.45,
    limbDarkening: true,
    diskBrightness: 1,
    diskEmission: "visible",
    diskTau: 0.5,
    diskThickness: 0,
    diskHaze: 0,
    iss: true,
    jwst: true,
    soho: true,
    endurance: false,
    enduranceOrbit: 24,
    endurancePhase: 0,
    enduranceIncl: 4,
    enduranceNode: 0,
    enduranceSize: 1.2,
    enduranceSpin: 60,
    enduranceLight: 1.5,
    diskSmoke: 0,
    flowPeriod: 90,
    jet: true,
    jetLorentz: 3,
    jetWidth: 1,
    jetLength: 160,
    jetIntensity: 0.25,
    jetCutoff: 8,
    jetKnots: 0.8,
    hotFlow: false,
    hotFlowHR: 0.4,
    hotFlowAlpha: 0.8,
    hotFlowIntensity: 0.6,
    background: "real",
    bgIntensity: 1,
    starSize: 1,
    starBrightness: 1,
    skyL: 0,
    skyB: 0,
    skyRoll: 35,
    skyLines: false,
    skyNames: false,
    starNames: false,
    gridEquatorial: false,
    gridHorizontal: false,
    skyEcliptic: false,
    skyChartOpacity: 0.85,
    animate: true,
    timeSpeed: 6,
    hotSpot: false,
    spotRadius: 7,
    spotSize: 0.7,
    spotTau: 2,
    spotTemp: 15000,
    spotBrightness: 0.25,
    spotPhase: 0,
    spotHeight: 0.6,
    band: "visible",
    radioTau: 0.6,
    radioTe: 5,
    radioNuS: 0.15,
    radioJet: 0.001,
    beamUas: 0,
    radioPeak: 5,
    uasPerM: 3.8,
    returningRadiation: "offline",
    diskAlbedo: 0.5,
    polarization: false,
    polView: "ticks",
    polField: "spiral",
    polFraction: 0.7,
    polJetPitch: 60,
    polTickSize: 24,
    renderMode: "physical",
    shiftMode: "full",

    fpsCap: 0,
    showFps: false,
    showLoading: true,
    showNetwork: true,
    glassBlur: false,
    temporalReprojection: true,
    sharpen: 0.3,
    motionDetail: "off",
    purkinje: 0.6,
    motionBlur: 0,
    farFieldLut: true,
    cloudForm: "auto",
    cloudDetail: "balanced",
    volumetricClouds: true,
    earthClouds: 1,
    aurora: 0,
    auroraLive: true,
    magnetosphere: false,
    refraction: true,
    mirage: "off",
    horizonMaps: true,
    autoWarp: true,
    earthTerrain: true,
    earthTerrainCache: false,
    earthOrtho: true,
    orthoDelight: false,
    earthIgnRelief: true,
    earthIgnSilhouettes: true,
    earthOverture: true,
    earthTerrainRasterView: "off",
    earthTerrainRasterLevel: 0,
    earthTerrainRasterUse: false,
    earthPipeline: "raster",
    earthRasterShading: "auto",
    earthRasterScale: 0.75,
    earthSurface: "satellite",
    earthScenery: "high",
    earthSceneryShadows: true,
    groundRelight: "auto",
    detailReach: "veryFar",
    sceneryHitboxes: false,
    lightPixelCap: "auto",
    lightCraftMaps: "auto",
    lightKernels: "auto",
    lightStillTrace: "auto",
    lightSceneryStream: "auto",
    lightScenery: "auto",
    lightSceneryBuild: "auto",
    lightCellsFlow: "auto",
    lightSceneryOnce: "auto",
    lightSky: "auto",
    lightCraftShadow: "auto",
    lightCockpitScreens: "auto",
    lightEarthMaps: "auto",
    lightSceneryWorker: "auto",
    earthGrass: "balanced",
    earthLowCover: false,
    earthDetail: true,
    earthStreetLamps: true,
    earthGrassDensity: 1,
    earthGrassReach: 28,
    earthGrassWind: 1,
    edmundsTreeDist: 720,
    edmundsTreeLod: 180,
    edmundsFarTreeDist: 18,
    edmundsTreeDensity: 1,
    walkSpeed: 1.4,
    runSpeed: 4,
    jumpSpeed: 3.6,
    characterDistance: 4.5,
    // (the Game quality: the frame rate held, the machine's measured profile applied — Sam, 26 Dec 2026; High before, where no profile
    // applies: Kennedy's pad at 15 images a second on kerr-mini, 59 in Game)
    ...QUALITY.game,
    quality: "game",
    realtimeSubsampling: "auto",
    realtimeBudget: 16,
    temporalBlend: 0.5,
    denoise: true,
    dynamicResolution: true,
    denoiseStrength: 1,
    exposure: 0,
    autoExposure: false,
    bloom: 0.1,
    dof: false,
    dofAperture: 0.5,
    dofFocus: 0,
    lensFlare: 0,
    tonemap: "AgX punchy",
    lookProfile: "auto",
    cameraLens: "standard",
    goproHud: "off",
    hdr: "auto",
    hdrPeak: 4,
    pixelRatio: Math.min(globalThis.devicePixelRatio ?? 1, 1.25),
    shadowGuide: false,
    massSolar: 6.5e9,
    cinematicSpeed: 8,
    wormhole: false,
    anchor: "hole",
    whL: -14,
    whRho: 1.5,
    whLength: 0.01,
    whLensing: 0.05,
    whDist: 22,
    whIncl: 70,
    whAzimuth: -160,
    whOrbit: false,
    whPhase: 0,
    journeyDuration: 24,
    cinematic: false,
    waterRipples: 1,
    waterMirror: 0,
    waterSpeed: 1,
    waterGlow: 0,
    waterColor: "#3aa6c8",
    waterDensity: 1,
    waterGlowColor: "#6fc4e1",
    ship: false,
    vessel: "ranger",
    shipMount: "quarter",
    camSoft: "chase",
    camBinding: "lockToTarget",
    camDampPitch: 0.25,
    camDampYaw: 0.25,
    camDampRoll: 0.35,
    camDampPos: 0.3,
    camLookahead: 0.1,
    camScreenX: 0,
    camScreenY: 0,
    camDutch: 0,
    camNoise: "none",
    camNoiseAmp: 1,
    camNoiseFreq: 1,
    camImpulse: 1,
    camBlend: "easeInOut",
    camBlendTime: 1.2,
    voyageBy: "auto",
    voyageBeta: 0.9,
    voyageSeconds: 600,
    voyageG: 1e5,
    voyageWall: 20,
    voyageWho: "observer",
    voyageCine: "sequence",
    subjectView: "around",
    issView: "off",
    camSpeedFov: 1,
    cineShot: "auto",
    cineShake: 0.5,
    flightShake: 0.7,
    heatHaze: true,
    f35GEffects: true,
    f35Vapour: true,
    f35Breathing: true,
    f35GLimit: 7,
    f35Law: "normal",
    f35Assist: "realistic",
    f35AarMode: "level",
    f35AutoProtect: true,
    f35Instructor: "full",
    f35InfiniteFuel: false,
    f35Variant: "B",
    f35InfiniteAmmo: false,
    f35Invulnerable: false,
    f35AiSkill: "normal",
    formShape: "echelonR",
    formSpacing: "normal",
    formPos: 2,
    wingmen: 0,
    traffic: true,
    lighthouses: true,
    lighthouseBeams: true,
    gisFlight: false,
    seaLife: true,
    trafficDelay: 120,
    atcRadio: "auto",
    tcas: true,
    nearSea: "medium",
    nearSeaRes: 0.75,
    seaState: "auto",
    tide: "auto",
    seaFrom: 270,
    seaFft: true,
    f35EnemyMissiles: true,
    f35Radar: true,
    f35RadarRange: "auto",
    f35RadarRelief: true,
    radarTrails: "off",
    radarTrailLock: true,
    radarTrailMissiles: true,
    f35ThreatCalls: true,
    f35RadioRoles: true,
    f35WeaponPanel: true,
    f35Avionics: true,
    f35HmdColor: "green",
    f35HmdBrightness: 1,
    f35HmdLook: "realistic",
    f35PcdStyle: "realistic",
    a320Livery: "kerr",
    a320Assist: "realistic",
    a320Start: "ready",
    a320Effects: true,
    f35PcdBrightness: "auto",
    netMenu: true,
    netFreeFight: true,
    netCrewActions: true,
    netLightDelay: "real",
    cineDynamicFov: true,
    characterShoulder: 0.45,
    shipAlbedo: 0.6,
    shipMetal: 0.15,
    shipRough: 1,
    shipLight: 1,
    shipCoat: 1,
    shipLookYaw: 0,
    shipLookPitch: 0,
    sun: false,
    sunOrbit: 70,
    sunRadius: 2.5,
    sunTemp: 4300,
    sunBrightness: 6,
    sunPhase: 0,
    sunMass: 0.1,
    system: "none",
    turnRate: 43,
    turnAccel: 92,
    rcsFraction: 0.08,
    // (a real gear: 3 m/s a landing, 4.5 a collapse — the certification's 10 ft/s and a margin)
    crashSpeed: 4.5,
    gearForgiving: false,
    spaceAssist: "realistic",
    spaceInfinitePropellant: false,
    spaceAutoProtect: true,
    spaceFailures: "off",
    spaceConsumables: true,
    heliAssist: "gtc",
    heliProtect: true,
    shuttleEngineer: true,
    gyroscopes: true,
    wind: 1,
    sunShafts: 100,
    wxSpeed: WEATHER_DIALS.wxSpeed.initial,
    wxFrom: WEATHER_DIALS.wxFrom.initial,
    wxGust: WEATHER_DIALS.wxGust.initial,
    wxShear: WEATHER_DIALS.wxShear.initial,
    wxTurbulence: WEATHER_DIALS.wxTurbulence.initial,
    wxVisibility: WEATHER_DIALS.wxVisibility.initial,
    wxFogTop: WEATHER_DIALS.wxFogTop.initial,
    wxRain: WEATHER_DIALS.wxRain.initial,
    wxLightning: WEATHER_DIALS.wxLightning.initial,
    wxDust: WEATHER_DIALS.wxDust.initial,
    wxTemperature: WEATHER_DIALS.wxTemperature.initial,
    wxDew: WEATHER_DIALS.wxDew.initial,
    wxPressure: WEATHER_DIALS.wxPressure.initial,
    wx1Base: WEATHER_DIALS.wx1Base.initial,
    wx1Depth: WEATHER_DIALS.wx1Depth.initial,
    wx1Cover: WEATHER_DIALS.wx1Cover.initial,
    wx1Density: WEATHER_DIALS.wx1Density.initial,
    wx2Base: WEATHER_DIALS.wx2Base.initial,
    wx2Depth: WEATHER_DIALS.wx2Depth.initial,
    wx2Cover: WEATHER_DIALS.wx2Cover.initial,
    wx2Density: WEATHER_DIALS.wx2Density.initial,
    wx3Base: WEATHER_DIALS.wx3Base.initial,
    wx3Depth: WEATHER_DIALS.wx3Depth.initial,
    wx3Cover: WEATHER_DIALS.wx3Cover.initial,
    wx3Density: WEATHER_DIALS.wx3Density.initial,
    weather: "fair",
    ballistic: 900,
    damage: true,
    flightMode: "plane",
    antigrav: false,
    autosave: true,
    autosaveEvery: 10,
    rangerStatus: true,
    soiRings: true,
    lagrangePoints: true,
    pathInView: true,
    hudHorizon: true,
    hudKind: "auto",
    hudViews: "chaseDorsal",
    hudJet: "on",
    visualAssist: false,
    units: "metric",
    speedLines: 0.7,
    gVignette: true,
    hudHeading: true,
    hudBank: true,
    hudMarkers: true,
    hudEdge: true,
    hudAoA: true,
    hudEnergy: true,
    hudDirector: true,
    hudPath: true,
    hudFuture: true,
    hudImpact: true,
    hudRunway: true,
    a320GlideAid: true,
    hudAllRunways: true,
    approachPathOnMap: true,
    approachProfile: false,
    approachAutoTailwindKt: 10,
    approachShowBuilt: true,
    ilsIdentAudio: true,
    markerAudio: true,
    hudHover: true,
    keyHints: true,
    scannerMode: "structure",
    scannerIntensity: 0.8,
    scannerLabels: true,
    scannerSound: true,
    showLicenses: true,
    verifyWatch: true,
    showNavball: true,
    uiScale: 1,
    hudPalette: "default",
    reduceMotion: false,
    hudBurn: true,
    hudDock: true,
    hudRelativity: true,
    cockpitAids: true,
    autoGear: false,
    cockpitPages: "",
    cabinLight: 1,
    nightLighting: false,
    navLights: false,
    strobeLights: false,
    landingLights: false,
    sound: true,
    soundVolume: 0.7,
    soundAlerts: 0.8,
    soundBeeps: 0.8,
    soundEngines: 0.9,
    soundWorld: 1,
    soundAmbience: 0.5,
    soundUi: 0.35,
    soundHeadphones: false,
    groundAlerts: "reduced",
    voice: true,
    soundVoice: 0.9,
    subtitles: true,
    music: false,
    soundMusic: 0.6,
    tarsRemarks: true,
    tarsHonesty: 90,
    tarsHumour: 75,
    tarsOnline: true,
    tarsModel: "z-ai/glm-5.3-flash",
    tarsWake: true,
    tarsEar: "auto",
    tarsEarModel: "nova-3",
    tarsEarLang: "game",
    tarsTalkMode: "hold",
    tarsVoiceEngine: "auto",
    tarsVoiceFr: "aura-2-hector-fr",
    tarsVoiceEn: "aura-2-zeus-en",
    tarsVoiceEffect: "robot",
    tarsSystemVoice: "",
    tarsVoiceRate: 1,
    tarsVoicePitch: 0.8,
    radioVoiceEngine: "auto",
    radioVoiceFr: "aura-2-agathe-fr",
    radioVoiceEn: "aura-2-orpheus-en",
    tarsBudget: 0.05,
    haptics: 0.6,
    pupitre: false,
    pupitreBright: 16,
    pupitreAutoLight: true,
    pupitreTilt: false,
    pupitreSound: false,
    droneStickMode: "2",
    droneThrottle: "centre",
    droneProps3d: true,
    droneMap: true,
    droneMapRange: 200,
    flypad: false,
    ...TUNING_DEFAULTS,
  };
}

/** A scene preset: settings, plus optionally the simulation time to start from [M]. */
/** pose: a camera placement computed when the preset is applied ("saturn": the mission's departure;
 *  "earth": in low Earth orbit; "earthGround": the game's start, on the pad at the Kennedy Space Center;
 *  an EarthView: a view of the Earth — its ground or above it, towards the Moon, the Sun or itself) */
export type Preset = Partial<Settings> & {
  time?: number;
  mission?: boolean;
  pose?:
    | "saturn"
    | "earth"
    | "earthGround"
    | "earthMoon"
    | "iss"
    // (the Shuttle 560 km up, its arm out, Hubble let go over its bay: controller/arm.ts)
    | "hubble"
    | "fleet"
    | "fleetSpin"
    | "enduranceHole"
    | "launchPad"
    | BodyView /** pose "iss": the ship's distance from the port [m], off its axis [m, station frame] */;
  issDistance?: number;
  issOffset?: [number, number, number];
  /** begun some minutes into the station's day, the next one: its night an hour away */
  issDay?: boolean;
  /** (no ship) the camera falls freely from the pose, on its velocity — an orbit (the camera panel's view « fall ») */
  fall?: boolean;
};

/**
 * What a scene is for (Sam, 31 Dec 2026), declared by each one — the mode, the craft, the HUD and the camera's hold follow from it (sceneOf):
 * - "look": it shows something — the camera alone: no craft, the free camera's screen, the view held where it is composed;
 * - "craft": its title, its text or its use names a craft — flown, on board or from outside;
 * - "visit": a mode of its own that takes the page (SOHO's visit).
 */
export type SceneKind = "look" | "craft" | "visit";
/** what only a craft's scene says */
type CraftSays = "ship" | "vessel" | "shipMount" | "mission";
type NoCraft = { [K in CraftSays]?: never };
export type SceneDef =
  | (Omit<Preset, CraftSays> & NoCraft & { kind: "look" | "visit" })
  | (Omit<Preset, "ship"> & { kind: "craft"; ship?: never; vessel: Settings["vessel"]; shipMount: string });

/**
 * A scene as it is applied, from what it declares. A view to look at: no craft — said, not left out: the craft is « carried », a scene that
 * says nothing keeps the one flown before it —, and its camera held: on the ground, or over the place it looks at, fixed there (the
 * tripod); elsewhere round a body, carried by it, not turning (free). A black hole's view keeps the placement the player had. What the
 * scene itself says of its hold wins.
 */
export function sceneOf({ kind, ...p }: SceneDef): Preset {
  if (kind === "craft") return { ...p, ship: true };
  const v = typeof p.pose === "object" ? p.pose : null;
  const body = v?.body ?? "earth";
  const over = !!v?.at && v.phase === undefined && (v.look === body || !!v.aim || v.heading !== undefined);
  const hold: Preset = v && kind === "look" ? { rotation: v.altKm === undefined || over ? "tripod" : "free", lookAt: false } : {};
  return { ...hold, ...p, ship: false };
}

type World = Omit<Preset, CraftSays>;
const GAME_QUALITY: World = QUALITY.game;
const GARGANTUA: World = {
  wormhole: true,
  spin: 0.9,
  diskTemp: 5200,
  diskOuter: 18,
  turbulence: 0.9,
  diskThickness: 0.02,
  diskTau: 6,
  jet: false,
  sun: true,
  sunOrbit: 70,
  sunRadius: 2.5,
  sunTemp: 4300,
  sunBrightness: 6,
  sunPhase: 0,
};

// The Earth's scenes: our side in the game's world (the wormhole near Saturn), the view on the ground or
// in orbit (an EarthView: placed, the look turned towards the Moon, the Sun or the Earth), in real time,
// auto exposure; dates from the game's start (2067-01-01 15:00 UTC: a full Moon). The engine: the craft's one takes there
const EARTH_VIEW: World = {
  system: "gargantua",
  massSolar: 1e8,
  spin: 0.998,
  diskOuter: 7.5,
  diskTemp: 4600,
  turbulence: 0.9,
  diskThickness: 0.02,
  diskTau: 6,
  jet: false,
  sun: false,
  wormhole: true,
  whOrbit: true,
  whDist: 300,
  whPhase: 327.7,
  whRho: 0.05,
  whLength: 0.01,
  whLensing: 0.05,
  anchor: "wormhole",
  target: "moon",
  fov: 60,
  exposure: 0,
  bgIntensity: 1,
  autoExposure: true,
  engine: "crew",
  crewG: 2,
  animate: true,
  timeSpeed: 1 / M_SECONDS,
  lensFlare: 0,
};
// (the solar system's worlds, Gargantua's: the same system)
const WORLD_VIEW: World = { ...EARTH_VIEW };
/** SOHO's visit (soho/api.ts): the scene the visit is played in — no ship, our side, the eye its own. Chosen, it begins the visit. */
export const SOHO_SCENE = "SOHO: thirty years before the Sun";
const GARGANTUA_WORLD: World = { ...EARTH_VIEW, anchor: "hole", fov: 40, time: 109.6 };
/** the game's start [M], a day [M] */
const T0 = 109.6,
  DAY = 86400 / M_SECONDS;
/** Saturn's views: 4 October 2026, its opposition [M] */
const SATURN_2026 = (Date.UTC(2026, 9, 4, 12) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS;

/** Every scene, as it declares itself. */
export const SCENES: Record<string, SceneDef> = {
  "Kerr a=0.94, near edge-on": { kind: "look", spin: 0.94, distance: 36, inclination: 82, fov: 45 },
  "Cinematic: volumetric disk + jet": {
    kind: "look",
    spin: 0.94,
    distance: 34,
    inclination: 83,
    fov: 46,
    diskThickness: 0.04,
    diskTau: 1.5,
    turbulence: 0.6,
    diskTemp: 9500,
    jet: true,
    jetIntensity: 0.2,
  },
  "Interstellar (no shifts)": {
    kind: "look",
    spin: 0.6,
    distance: 34,
    inclination: 84,
    fov: 40,
    yaw: 0,
    pitch: 0,
    shiftMode: "none",
    diskTemp: 4500,
    diskOuter: 26,
    turbulence: 0.9,
    diskEmission: "bolometric",
    diskThickness: 0.02,
    diskTau: 6,
    jet: false,
  },
  // the film's close pass along the disk (the reference view for its look): the lensed far side rising
  // as a wall of strands beside the shadow, the near side below — in the film's grade
  "Interstellar: along the disk (the film's close pass)": {
    kind: "look",
    spin: 0.6,
    distance: 17.353,
    inclination: 84.456,
    azimuth: 40.467,
    fov: 45,
    yaw: 31.427,
    pitch: 6.397,
    roll: -4.302,
    motion: "static",
    shiftMode: "none",
    diskTemp: 4500,
    diskOuter: 26,
    turbulence: 0.95,
    diskEmission: "bolometric",
    diskThickness: 0.009,
    diskTau: 59,
    jet: false,
    animate: false,
    time: 1692.84,
    tonemap: "Film",
    bloom: 0.5,
    dof: true,
    dofAperture: 0.3,
    dofFocus: 0,
    lensFlare: 0.6,
    diskHaze: 0.6,
    diskSmoke: 0.6,
  },
  // (a flight: the image never accumulates — the thin disk, crisp in motion, where the volume would be grainy)
  // the film's wide shot: the Endurance on its orbit just above Gargantua's disk (tilted 9°: ~2.8 M over
  // it at its highest, clear of the haze), coming towards the camera (its ring face-on; cinematic scale: 2.4 M)
  "Interstellar: the Endurance before Gargantua": {
    kind: "look",
    spin: 0.6,
    distance: 40.904,
    inclination: 86.995,
    azimuth: 10.299,
    fov: 45,
    yaw: -3.854,
    pitch: 4.015,
    roll: -15.416,
    motion: "static",
    shiftMode: "none",
    diskTemp: 4500,
    diskOuter: 26,
    turbulence: 0.95,
    diskEmission: "bolometric",
    diskThickness: 0.009,
    diskTau: 59,
    jet: false,
    animate: false,
    time: 1692.84,
    tonemap: "Film",
    bloom: 0.5,
    dof: false,
    lensFlare: 0.6,
    diskHaze: 0.6,
    diskSmoke: 0.6,
    exposure: 0,
    autoExposure: false,
    endurance: true,
    enduranceOrbit: 18,
    enduranceIncl: 9,
    enduranceNode: -144,
    endurancePhase: 125.82,
    enduranceSize: 2.4,
    enduranceLight: 1.5,
  },
  // (PLAN-VAISSEAUX X2c: the Endurance a mothership by Gargantua — the Ranger 150 m off its fore port, at its speed)
  "Gargantua: the Ranger by the Endurance": {
    kind: "craft",
    ...GARGANTUA_WORLD,
    fov: 70,
    shipMount: "chase",
    endurance: true,
    enduranceOrbit: 18,
    enduranceIncl: 0,
    enduranceNode: 0,
    endurancePhase: 125.82,
    enduranceSize: 2.4,
    enduranceLight: 1.5,
    vessel: "ranger",
    pose: "enduranceHole",
  },
  // (the film's docking: the Endurance tumbling by Mann's world — 3 rpm, the Ranger 150 m off its hub: match its turn)
  "Mann: the tumbling Endurance": {
    kind: "craft",
    ...GARGANTUA_WORLD,
    fov: 70,
    shipMount: "chase",
    endurance: true,
    enduranceOrbit: 40,
    enduranceIncl: 0,
    enduranceNode: 0,
    // (half a degree behind Mann on its orbit: clear of its world's pull, its world in sight)
    endurancePhase: (0.72 * 180) / Math.PI - 0.5,
    // (3 rpm: a turn in 20 s of the scene)
    enduranceSpin: 20 / M_SECONDS,
    enduranceSize: 2.4,
    enduranceLight: 1.5,
    vessel: "ranger",
    pose: "enduranceHole",
  },
  "Ranger: approaching Gargantua": {
    kind: "craft",
    vessel: "ranger",
    spin: 0.6,
    distance: 34,
    inclination: 84,
    fov: 55,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shiftMode: "none",
    diskTemp: 4500,
    diskOuter: 26,
    turbulence: 0.9,
    diskEmission: "bolometric",
    diskThickness: 0,
    diskTau: 100,
    jet: false,
    shipMount: "quarter",
  },
  "Interstellar: wormhole to Gargantua": {
    kind: "look",
    wormhole: true,
    anchor: "wormhole",
    target: "wormhole",
    whL: -4,
    inclination: 90,
    azimuth: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 45,
    spin: 0.9,
    diskTemp: 5200,
    diskOuter: 18,
    turbulence: 0.9,
    diskThickness: 0.02,
    diskTau: 6,
    jet: false,
    skyL: 0,
    skyB: 0,
    skyRoll: 35,
    sun: true,
    sunOrbit: 70,
    sunRadius: 2.5,
    sunTemp: 4300,
    sunBrightness: 6,
    sunPhase: 0,
  },
  "Gargantua system (10⁸ M☉, a* = 0.998)": {
    kind: "look",
    system: "gargantua",
    massSolar: 1e8,
    spin: 0.998,
    diskOuter: 7.5,
    diskTemp: 4600,
    turbulence: 0.9,
    diskThickness: 0.02,
    diskTau: 6,
    jet: false,
    sun: false,
    wormhole: true,
    whOrbit: true,
    whDist: 300,
    whPhase: 327.7,
    whRho: 0.05,
    whLength: 0.01,
    whLensing: 0.05,
    anchor: "hole",
    distance: 60,
    inclination: 78,
    azimuth: 146,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 50,
  },
  // ---- the Earth (group "earth"): its air, clouds, relief and night; the Sun, the Moon and the stars from it
  // the whole day side from 15 000 km: the Americas and the Atlantic, the clouds, the limb's blue
  "Earth: the Blue Marble": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    fov: 42,
    time: T0,
    pose: { at: [-10, -40], altKm: 15000, look: "earth" },
  },
  // (its launch by a clear night, as the photographs and NASA's film show it: no cloud of today's)
  [SOHO_SCENE]: {
    kind: "visit",
    ...EARTH_VIEW,
    target: "soho",
    fov: 45,
    time: T0,
    pose: { at: [-10, -40], altKm: 15000, look: "earth" },
    weather: "custom",
    wx1Cover: 0,
    wx2Cover: 0,
    wx3Cover: 0,
    wxRain: 0,
    wxFogTop: 0,
    wxLightning: 0,
    wxVisibility: 30000,
    wxTemperature: 14,
  },
  // 2 500 km over the Indian Ocean, the Sun just over the limb: the air's arc, the glint, the terminator
  "Earth: sunset from orbit": {
    kind: "look",
    ...EARTH_VIEW,
    target: "sun",
    fov: 45,
    time: T0,
    pose: { at: [0, 66], altKm: 400, look: "sun", off: [14, 3] },
  },
  // 400 km over the Amazon's mouth: its sediment, the cumulus, the haze towards the horizon
  "Earth: low orbit over the Amazon": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    time: T0,
    pose: { at: [-1, -52], altKm: 400, look: "earth", off: [0, 62] },
  },
  // 600 km over the sea south of Japan at midnight near the new Moon (15 January): the cities' lights, the Milky Way over the limb
  "Earth: the night side, Japan's lights": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    exposure: 1.5,
    time: T0 + 14 * DAY,
    pose: { at: [33.5, 136], altKm: 600, look: "earth", off: [0, 48] },
  },
  // the Himalaya from 400 km over the Ganges plain, looking north at the range, the afternoon Sun 25° up
  // there: the ridges in relief, their snow, their shadows (11° up until 31 Dec 2026: the image dark)
  // (no clouds: the map's, on its fixed deck 6 km up, covered the plateau now at its true ~4 800 m)
  "Earth: the Himalaya from orbit": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    fov: 50,
    earthClouds: 0,
    time: T0 - 0.25 * DAY,
    pose: { at: [24.5, 86.9], altKm: 400, look: "earth", off: [0, 45] },
  },
  // the total eclipse of 12 August 2026 from Burgos, half a minute before the Moon's shadow arrives —
  // totality 18:28:10 – 18:29:51 UTC here, the Sun 9° up in the west-northwest: the sky's darkening, the
  // diamond ring, the corona, the horizon's glow all round (DE440; the NASA path within a kilometre)
  // (the view 4° under the Sun: the Meseta's real horizon, flat, in the frame — the drawn hills that filled
  // its foot are gone)
  "Earth: total eclipse over Burgos, 12 Aug 2026": {
    kind: "look",
    ...EARTH_VIEW,
    target: "sun",
    lookAt: false,
    fov: 12,
    earthClouds: 0,
    time: (Date.UTC(2026, 7, 12, 18, 27, 40) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
    pose: { at: [42.34, -3.7], look: "sun", off: [0, -4] },
  },
  // the same eclipse from 3 000 km over the Labrador Sea, the Sun behind the camera: the Moon's shadow on the
  // clouds west of Iceland at greatest eclipse (17:45:56 UTC, γ 0.8977), the penumbra dimming the Arctic
  // around it (DE440)
  "Earth: the Moon's shadow from orbit, 12 Aug 2026": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    rotation: "free",
    lookAt: false,
    fov: 34,
    time: (Date.UTC(2026, 7, 12, 17, 45, 50) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
    pose: { at: [52, -40], altKm: 3000, aim: [65.2, -25.2], off: [0, 3] },
  },
  // above the Potrerillos reservoir (Mendoza, 1 500 m), the Sun going down behind the Cordón del Plata,
  // its crest 8° up 20 km away and its snowy 6 000 m peaks behind: the ridges in layers in the haze, the
  // glow (from Santiago the coast range west of the city, real, is next to flat on the horizon)
  "Earth: sunset over the Andes": {
    kind: "look",
    ...EARTH_VIEW,
    target: "sun",
    fov: 50,
    earthClouds: 0,
    time: T0 + 0.358 * DAY - (42 / 1440) * DAY,
    pose: { at: [-32.96, -69.2], look: "sun", off: [0, 5] },
  },
  // Santiago from the Cerro San Cristóbal, the dusk of 31 December: the full Moon 7° up, two degrees over the Andes' crest (a
  // telephoto, 40 m over the hill's trees; from the city's streets until 31 Dec 2026, dark façades)
  "Earth: full Moon rising over the Andes": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 12,
    exposure: 0.7,
    earthClouds: 0,
    time: T0 - 0.5925 * DAY,
    pose: { at: [-33.4253, -70.633], standM: 40, look: "moon", off: [0, -2.5] },
  },
  // the Grand Col Ferret at dusk, 17 January: the young Moon 17° up over the Mont Blanc massif's east end, the Sun 10° down
  // (500 m over the col: its own slope hid them; alone in a day's sky until 31 Dec 2026)
  "Earth: crescent Moon at dusk over the Alps": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 20,
    earthClouds: 0,
    time: T0 + 16.095 * DAY,
    pose: { at: [45.89, 7.078], standM: 500, look: "moon", off: [0, -6.5] },
  },
  // Aconcagua at dusk from the Horcones valley, 23 January: the first quarter 34° up over its south face (400 m over the valley)
  "Earth: first quarter over the Andes": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 44,
    earthClouds: 0,
    time: T0 + 22.396 * DAY,
    pose: { at: [-32.8, -69.95], standM: 400, look: "moon", off: [0, -15] },
  },
  // Uluru at midnight under the full Moon: moonlit clouds, the stars through the deep blue
  "Earth: moonlit night at Uluru": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    time: T0,
    pose: { at: [-25.34, 131.03], look: "moon", off: [0, -20] },
  },
  // the Atacama at Paranal, midnight near the new Moon (14 April): the Milky Way's centre rising in the south-east over the
  // desert (in January, the date until 31 Dec 2026, it is under the horizon at that hour)
  "Earth: the Milky Way over the Atacama": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 75,
    exposure: 2,
    earthClouds: 0,
    time: T0 + 102.55 * DAY,
    pose: { at: [-24.6, -70.4], heading: 125, off: [0, 27] },
  },
  // Brittany on a winter afternoon (15:25 UTC), the Pointe du Raz: the low Sun on the Raz de Sein, the cliffs lit from the side
  "Earth: a winter afternoon in Brittany": {
    kind: "look",
    ...EARTH_VIEW,
    target: "sun",
    fov: 50,
    time: T0 + (25 / 1440) * DAY,
    pose: { at: [48.0395, -4.736], heading: 250, off: [0, -3] },
  },
  // ---- the real ground (the terrain tiles: SRTM, EU-DEM, USGS 3DEP) — the camera on its tripod there
  // Yosemite Valley from Tunnel View, 17:30 on 12 August: El Capitan on the left, the valley's floor, Half
  // Dome's ridge far off, the light low from behind
  "Earth: Yosemite Valley from Tunnel View": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    fov: 50,
    earthClouds: 0,
    time: (Date.UTC(2026, 7, 13, 0, 30) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
    pose: { at: [37.7156, -119.6773], aim: [37.74, -119.57] },
  },
  // Everest from Kala Patthar (5 645 m) at sunset, 15 October: the last light on the summits — Everest,
  // Nuptse, Changtse — the Khumbu glacier below in the shade
  "Earth: Everest at sunset from Kala Patthar": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    fov: 40,
    earthClouds: 0,
    time: (Date.UTC(2026, 9, 15, 11, 45) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
    pose: { at: [27.9957, 86.8288], aim: [27.9881, 86.925] },
  },
  // Saint-Jean-de-Valériscle (Gard, 229 m) on a summer morning, 12 August: the Cévennes' foothills towards
  // Mont Lozère, 39 km to the north-west
  "Earth: Saint-Jean-de-Valériscle, the Cévennes": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    fov: 60,
    earthClouds: 0,
    time: (Date.UTC(2026, 7, 12, 7, 30) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
    // (over the village's roofs: at a person's height its street's houses — BD TOPO's — hid the hills)
    pose: { at: [44.233, 4.143], aim: [44.4262, 3.7391], standM: 15 },
  },
  // ---- the exceptional landscapes (system/landscapes.ts): real photographs rebuilt — the camera where the
  // photographer stood, the way they looked, at their moment, through their lens
  ...Object.fromEntries(
    LANDSCAPES.map((l): [string, SceneDef] => [
      l.scene,
      {
        kind: "look",
        ...EARTH_VIEW,
        target: "earth",
        fov: landscapeFov(l),
        earthClouds: l.clouds ?? 0,
        // (the grass round the tripod only where the photo has a meadow at its foot: landscapes.ts)
        ...(l.grass ? {} : { earthGrass: "off" as const }),
        time: (photoUtc(l.photo) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
        pose: { at: l.at, heading: viewHeading(l), off: [0, l.pitch] },
      },
    ]),
  ),
  // ---- the solar system's worlds (group "solar"): each from its orbit (placed by its phase: the angle from
  // the point under the Sun) or from its ground; their surfaces from a few tens of km (their maps' detail)
  "Moon: Earthrise": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    fov: 35,
    exposure: 1.5,
    time: T0 + 13.5 * DAY,
    pose: { body: "moon", at: [0, 0], lookEl: 4, look: "earth", off: [0, -4] },
  },
  // Apollo 11's Earthrise, 20 July 1969, as AS11-44 (magazine V, frames 6547–6564) has it: from the CSM/LM's orbit, 110 km over
  // the eastern limb, the Earth 68 % lit rising over Mare Smythii (3° N 85° E), the Sun high; the 250 mm lens on the Hasselblad's
  // 55 mm frame: 12.6°; exposed as the film was, 2 EV over the meter (its scan: Earth 146, ground 110 — tests/e2e/sky-photometry).
  // The orbit westward as Apollo's (from the far side, over the limb): the scene starts 30 s before the photograph — the Earth half
  // risen —, the frame the photograph's at 17:45:00 (the camera 1.52° further east then: 0.0505°/s at 110 km); the photograph is
  // published turned a quarter (its limb upright, the Moon on the right): here the horizon level, the Earth rising over it
  "Moon: Apollo 11's Earthrise, 20 July 1969": {
    kind: "look",
    ...EARTH_VIEW,
    target: "earth",
    rotation: "free",
    lookAt: false,
    fov: 12.6,
    exposure: 2,
    time: (Date.UTC(1969, 6, 20, 17, 44, 30) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
    pose: { body: "moon", at: [2, 103.12], altKm: 110, retrograde: true, look: "earth", off: [0, -1.93] },
    // (the camera on Apollo's orbit: falling freely, its attitude held on the stars — the limb goes down, the Earth rises)
    fall: true,
  },
  "Moon: an afternoon on the plains": {
    kind: "look",
    ...EARTH_VIEW,
    target: "sun",
    fov: 70,
    exposure: 4,
    time: T0,
    pose: { body: "moon", at: [20, 0], sunEl: 18, off: [90, -10] },
  },
  "Moon: the terminator from orbit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "moon",
    fov: 60,
    exposure: 2.5,
    time: T0,
    pose: { body: "moon", altKm: 300, phase: 80, look: "moon", off: [0, 50] },
  },
  "Moon: the half Moon from orbit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "moon",
    fov: 42,
    exposure: 2.5,
    time: T0,
    pose: { tilt: 60, body: "moon", altKm: 4000, phase: 80, look: "moon" },
  },
  "Mercury: from orbit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "mercury",
    fov: 50,
    exposure: 2,
    time: T0,
    pose: { tilt: 60, body: "mercury", altKm: 5000, phase: 55, look: "mercury" },
  },
  "Mercury: the cratered plains": {
    kind: "look",
    ...EARTH_VIEW,
    target: "sun",
    fov: 70,
    exposure: 1.5,
    time: T0,
    pose: { body: "mercury", at: [10, 0], sunEl: 15, off: [90, -8] },
  },
  "Venus: above the clouds": {
    kind: "look",
    ...WORLD_VIEW,
    target: "venus",
    fov: 50,
    time: T0,
    pose: { tilt: 60, body: "venus", altKm: 15000, phase: 60, look: "venus" },
  },
  "Mars: from orbit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "mars",
    fov: 50,
    exposure: 1,
    time: T0,
    pose: { tilt: 60, body: "mars", altKm: 6000, phase: 35, look: "mars" },
  },
  "Mars: the blue sunset": {
    kind: "look",
    ...EARTH_VIEW,
    target: "sun",
    fov: 50,
    time: T0,
    pose: { body: "mars", at: [-4.6, 0], sunEl: 2, look: "sun", off: [0, 4] },
  },
  "Jupiter: from orbit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "jupiter",
    fov: 50,
    time: T0,
    pose: { tilt: 60, body: "jupiter", altKm: 200000, phase: 30, look: "jupiter" },
  },
  "Io: Jupiter in the sky": {
    kind: "look",
    ...EARTH_VIEW,
    target: "jupiter",
    fov: 70,
    exposure: 1,
    time: T0 + 0.93 * DAY,
    pose: { body: "io", at: [10, 70], look: "jupiter", off: [0, -10] },
  },
  // (Europa always turns the same face to Jupiter: it stands still in its sky, 19° up from 70° W at 10° N, half lit, the Sun high; at
  // 136° W, this scene's place until 30 Dec 2026, it is 45° under the ice)
  "Europa: Jupiter over the ice": {
    kind: "look",
    ...EARTH_VIEW,
    target: "jupiter",
    fov: 70,
    exposure: 1,
    time: T0 + 0.54 * DAY,
    pose: { body: "europa", at: [10, -70], look: "jupiter", off: [0, -10] },
  },
  // Jupiter's auroras (PLAN-AURORES-MAGNETOSPHERES AM3), the e2e aurora-jupiter's first view: 7 149 km (0.1 R_J) over 45° N
  // at its midnight, in its shadow — the eye adapted to the dark —, looking north across the main oval (JRM33 + CON2020), the
  // polar glow inside it, Io's footprint on the left; activity 5. The date the test's: Jupiter turned until the oval's low side
  // (−165° E, down to 54° N) faces midnight — the subsolar point at 15° E then (10:01:52 UTC)
  "Jupiter: the auroras from its shadow": {
    kind: "look",
    ...WORLD_VIEW,
    target: "jupiter",
    rotation: "free",
    lookAt: false,
    fov: 70,
    aurora: 5,
    time: (Date.UTC(2026, 11, 21, 10, 1, 52) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
    pose: { body: "jupiter", at: [45, -165], altKm: 7149.2, heading: 0, off: [0, -22] },
  },
  // (Saturn's views in 2026 — a time of the game too —: its equinox in May 2025 past, the Sun ~7° under the rings' plane, their
  // south face lit; the camera on that side. In 2067, the game's start, the Sun grazes them — near the next equinox —, dark)
  "Saturn: the rings from above": {
    kind: "look",
    ...WORLD_VIEW,
    target: "saturn",
    fov: 32,
    exposure: 0.8,
    time: SATURN_2026,
    pose: { tilt: 60, body: "saturn", altKm: 420000, phase: 40, at: [-30, 0], look: "saturn" },
  },
  // (in Saturn's shadow, well over its rings' plane: the rings lit from behind — their dust bright, the C ring and the Cassini
  // division glowing, the B ring dark —, as Cassini saw them in 2006; at 12°, they were seen edge-on — P9)
  "Saturn: backlit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "saturn",
    fov: 34,
    exposure: 2.5,
    time: SATURN_2026,
    pose: { tilt: 60, body: "saturn", altKm: 420000, phase: 168, at: [-35, 0], look: "saturn" },
  },
  "Titan: the orange haze": {
    kind: "look",
    ...WORLD_VIEW,
    target: "titan",
    fov: 50,
    exposure: 0.7,
    time: T0,
    pose: { tilt: 60, body: "titan", altKm: 6000, phase: 45, look: "titan" },
  },
  "Uranus: from orbit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "uranus",
    fov: 50,
    time: T0,
    pose: { tilt: 60, body: "uranus", altKm: 70000, phase: 30, look: "uranus" },
  },
  "Neptune: from orbit": {
    kind: "look",
    ...WORLD_VIEW,
    target: "neptune",
    fov: 50,
    time: T0,
    pose: { tilt: 60, body: "neptune", altKm: 70000, phase: 30, look: "neptune" },
  },
  "Pluto: the heart": {
    kind: "look",
    ...WORLD_VIEW,
    target: "pluto",
    fov: 50,
    exposure: -0.8,
    time: T0 + 2.8 * DAY,
    pose: { body: "pluto", at: [15, 178], altKm: 3000, look: "pluto" },
  },
  // ---- Gargantua's worlds (group "gargantua"): on an orbit about each, looking down, then towards its horizon
  "Miller: the water world": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    pose: { tilt: 60, body: "miller", altKm: 25000, nu: 120 },
  },
  "ZZ alps cervin": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 8,
    earthClouds: 0,
    time: T0 + 16.0775 * DAY,
    pose: { at: [46.0106, 7.7206], standM: 10, look: "moon", off: [0, -2.4] },
  },
  "ZZ alps cervin large": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 13,
    earthClouds: 0,
    time: T0 + 16.0725 * DAY,
    pose: { at: [46.0104, 7.7167], standM: 10, look: "moon", off: [0, -4] },
  },
  "ZZ alps mont blanc": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 8,
    earthClouds: 0,
    time: T0 + 15.075 * DAY,
    pose: { at: [45.8892, 6.9968], standM: 10, look: "moon", off: [0, -2.4] },
  },
  "ZZ alps jorasses": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 8,
    earthClouds: 0,
    time: T0 + 15.075 * DAY,
    pose: { at: [45.9238, 7.1185], standM: 10, look: "moon", off: [0, -2.4] },
  },
  "ZZ miller cote": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 50,
    pose: { body: "miller", at: [32, 194.5], altKm: 0.3, heading: 264, off: [0, -3] },
  },
  "ZZ miller contre": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 60,
    pose: { body: "miller", at: [-18, 124.45], altKm: 0.3, heading: 70, off: [0, 4] },
  },
  "ZZ miller face": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 50,
    pose: { body: "miller", at: [40, 156.7], altKm: 0.3, heading: 246, off: [0, -3] },
  },
  "ZZ b cervin": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 11,
    earthClouds: 0,
    time: T0 + 16.092 * DAY,
    pose: { at: [46.0265, 7.7551], standM: 10, look: "moon", off: [0, -2.8] },
  },
  "ZZ b cervin serre": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 9,
    earthClouds: 0,
    time: T0 + 16.0885 * DAY,
    pose: { at: [46.0244, 7.7526], standM: 10, look: "moon", off: [0, -2.4] },
  },
  // (3,4 km du sommet : dans la grille du sol à 38 m — à 9 km, 153 m, des segments de 77 pixels)
  "ZZ c cervin pres": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 13,
    earthClouds: 0,
    time: T0 + 17.074 * DAY,
    pose: { at: [46.0002, 7.6851], standM: 10, look: "moon", off: [0, -3.4] },
  },
  "ZZ c cervin pres large": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 20,
    earthClouds: 0,
    time: T0 + 17.074 * DAY,
    pose: { at: [46.0002, 7.6851], standM: 10, look: "moon", off: [0, -5.5] },
  },
  "ZZ d cervin est": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 13,
    earthClouds: 0,
    time: T0 + 17.101 * DAY,
    pose: { at: [45.9996, 7.6952], standM: 10, look: "moon", off: [0, -3.2] },
  },
  "ZZ d cervin est large": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 17,
    earthClouds: 0,
    time: T0 + 17.098 * DAY,
    pose: { at: [46.0017, 7.6994], standM: 10, look: "moon", off: [0, -5] },
  },
  "ZZ b mont blanc": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 11,
    earthClouds: 0,
    time: T0 + 16.092 * DAY,
    pose: { at: [45.8674, 6.9301], standM: 10, look: "moon", off: [0, -2.8] },
  },
  "ZZ b jorasses": {
    kind: "look",
    ...EARTH_VIEW,
    target: "moon",
    fov: 8,
    earthClouds: 0,
    time: T0 + 15.0875 * DAY,
    pose: { at: [45.9196, 7.1264], standM: 200, look: "moon", off: [0, -2.2] },
  },
  "ZZ b miller biais": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 45,
    pose: { body: "miller", at: [-17.9933, 124.4675], altKm: 0.15, heading: 110, off: [0, 3] },
  },
  "ZZ b miller pres": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 60,
    pose: { body: "miller", at: [-17.9898, 124.4764], altKm: 0.15, heading: 70, off: [0, 7] },
  },
  "ZZ b miller pres biais": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 60,
    pose: { body: "miller", at: [-17.9898, 124.4764], altKm: 0.15, heading: 115, off: [0, 6] },
  },
  "ZZ b miller cote": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 55,
    pose: { body: "miller", at: [31.9976, 194.4734], altKm: 0.15, heading: 216, off: [0, 5] },
  },
  "Miller: the shallow sea": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "miller",
    fov: 60,
    pose: { body: "miller", altKm: 3, nu: 120, off: [0, 78] },
  },
  "Mann: the ice world": { kind: "look", ...GARGANTUA_WORLD, target: "mann", pose: { tilt: 60, body: "mann", altKm: 25000, nu: 210 } },
  "Mann: the glaciers": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "mann",
    fov: 60,
    pose: { body: "mann", altKm: 3, nu: 225, off: [0, 80] },
  },
  "Edmunds: the desert world": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    pose: { tilt: 60, body: "edmunds", altKm: 25000, nu: 225 },
  },
  "Edmunds: the plains": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    fov: 60,
    pose: { body: "edmunds", altKm: 2, nu: 240, off: [0, 80] },
  },
  "Edmunds: Brand's camp": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    weather: "fair",
    fov: 58,
    pose: { body: "edmunds", at: [-4.00085, 122.99925], altKm: 0.028, heading: 46, off: [0, -20] },
  },
  "Edmunds: Wolf's landing site": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    weather: "cloudy",
    fov: 58,
    pose: { body: "edmunds", at: [-4.11678, 123.09172], altKm: 0.014, heading: 130, off: [0, -18] },
  },
  "Edmunds: the canyon oasis": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    weather: "cloudy",
    fov: 65,
    pose: { body: "edmunds", at: [-54, 174], altKm: 0.055, heading: 305, off: [0, -8] },
  },
  "Edmunds: the obsidian caldera": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    weather: "overcast",
    fov: 64,
    pose: { body: "edmunds", at: [-34.00075, 215.99945], altKm: 0.036, heading: 38, off: [0, -11] },
  },
  "Edmunds: the turquoise coast": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    weather: "fair",
    fov: 65,
    pose: { body: "edmunds", at: [0, 195.7023], altKm: 0.036, heading: 90, off: [0, -13] },
  },
  // (a true sea's beach, where the swell comes in: 25 m behind the water's edge, along the breakers — PLAN-MER-EDMUNDS-AAA.md)
  "Edmunds: the surf beach": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "edmunds",
    weather: "fair",
    fov: 60,
    pose: { body: "edmunds", at: [35.342704, 158.991656], altKm: 0.02, heading: 345, off: [0, -14] },
  },
  // …and on their grounds, Gargantua in their sky: over Miller's sea (10 M from it: its shadow 60° across,
  // the disk's near side beamed by the planet's half light speed), over Mann's ice, low over Edmunds' desert
  "Miller: Gargantua over the sea": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "hole",
    fov: 90,
    pose: { body: "miller", holeEl: 25, holeAz: 0, off: [0, -18] },
  },
  "Mann: Gargantua over the ice": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "hole",
    fov: 60,
    pose: { body: "mann", holeEl: 15, holeAz: 0 },
  },
  "Edmunds: Gargantua at dusk": {
    kind: "look",
    ...GARGANTUA_WORLD,
    target: "hole",
    fov: 38,
    // (16° up: at 6°, until 31 Dec 2026, the dust near the horizon hid it)
    pose: { body: "edmunds", holeEl: 16, holeAz: 0, off: [0, -8] },
  },
  // the game: the film's journey from the Earth (on the pad at the Kennedy Space Center, 2067-01-01
  // 10:00 local), in real time, the Ranger on the Crew engine at 2 g (a lift-off needs more than 1 g);
  // first objective: orbit, then Saturn and the wormhole behind it
  "game:interstellar": {
    kind: "craft",
    vessel: "ranger",
    system: "gargantua",
    massSolar: 1e8,
    spin: 0.998,
    diskOuter: 7.5,
    diskTemp: 4600,
    turbulence: 0.9,
    diskThickness: 0.02,
    diskTau: 6,
    jet: false,
    sun: false,
    wormhole: true,
    whOrbit: true,
    whDist: 300,
    whPhase: 327.7,
    whRho: 0.05,
    whLength: 0.01,
    whLensing: 0.05,
    anchor: "wormhole",
    target: "saturn",
    fov: 60,
    exposure: 0,
    bgIntensity: 1,
    autoExposure: true,
    shipMount: "chase",
    engine: "crew",
    crewG: 2,
    animate: true,
    timeSpeed: 1 / M_SECONDS,
    ...GAME_QUALITY,
    quality: "game",
    time: 109.6,
    pose: "earthGround",
  },
  // the game's rehearsal: Artemis II — from a 400 km Earth orbit, round the Moon on a free return
  // and back (O: the planner, the Moon targeted: Free return, PLAN, EXECUTE)
  // the International Space Station where it really is now (its latest elements, SGP4): the Ranger
  // 60 m off Harmony's forward port (IDA-2), its rear hatch to it, at rest against it — back in to dock,
  // seen from the docking camera in the hatch; its arrays turned to the Sun (at night: in the Earth's
  // shadow, as it is)
  "Earth: docking to the ISS": {
    kind: "craft",
    vessel: "ranger",
    ...EARTH_VIEW,
    target: "earth",
    shipMount: "dock",
    pose: "iss",
    issDistance: 60,
  },
  // the Shuttle's (shuttle/rendezvous.ts): 420 m under the station and a little behind, its bay to it — turned over once under it, round to
  // ahead of it, then down the port's axis, by itself (B) or by hand
  "Earth: the Space Shuttle docking to the ISS": {
    kind: "craft",
    ...EARTH_VIEW,
    target: "iss",
    vessel: "shuttle",
    shipMount: "director",
    pose: "iss",
    issDistance: 0,
    issOffset: [-60, 0, 420],
    issDay: true,
  },
  // the last servicing mission (STS-125, May 2009): Atlantis under Hubble, twenty metres to go, the arm out of its cradles
  "Earth: the Space Shuttle and Hubble": {
    kind: "craft",
    ...EARTH_VIEW,
    target: "earth",
    vessel: "shuttle",
    shipMount: "around",
    pose: "hubble",
  },
  // the fleet (fleet.ts) at the real time now, in the station's plane: the Endurance 800 km up, the
  // Ranger on its fore port; the Lander 500 km up — each flown from its own orbit ([ ]: the other craft)
  "Earth: the Endurance, 800 km up": {
    kind: "craft",
    ...EARTH_VIEW,
    target: "earth",
    vessel: "endurance",
    shipMount: "quarter",
    pose: "fleet",
  },
  "Earth: the Lander, 500 km up": { kind: "craft", ...EARTH_VIEW, target: "earth", vessel: "lander", shipMount: "quarter", pose: "fleet" },
  "Earth: the Space Shuttle, 340 km up": {
    kind: "craft",
    ...EARTH_VIEW,
    target: "earth",
    vessel: "shuttle",
    shipMount: "quarter",
    pose: "fleet",
  },
  // the Shuttle on launch pad 39A (controller/launchpad.ts), its last launch's morning: Atlantis, STS-135, 8 July 2011, lifted off at
  // 15:29:04 UTC — nine minutes and a half before
  "Kennedy: the Space Shuttle on launch pad 39A": {
    kind: "craft",
    ...EARTH_VIEW,
    target: "earth",
    vessel: "shuttle",
    shipMount: "around",
    pose: "launchPad",
    // (the cloud map's overcast is not that morning's: a few fair-weather clouds)
    weather: "fair",
    earthClouds: 0.15,
    time: (Date.UTC(2011, 6, 8, 15, 19, 34) - Date.UTC(2067, 0, 1)) / 1000 / M_SECONDS,
  },
  // the film's docking (fleet.ts fleetSpinStart): the Endurance tumbling about its axis at 3 rpm, 300 km up,
  // the Lander on its aft port; the Ranger 150 m out on the fore port's axis — dock while it turns (the turn
  // matched), stop the assembly's turn, then fly the Endurance up to a 400 km orbit
  "Earth: the Endurance tumbling, 300 km up": {
    kind: "craft",
    ...EARTH_VIEW,
    target: "endurance",
    vessel: "ranger",
    shipMount: "dock",
    pose: "fleetSpin",
  },
  "game:artemis": {
    kind: "craft",
    vessel: "ranger",
    system: "gargantua",
    massSolar: 1e8,
    spin: 0.998,
    diskOuter: 7.5,
    diskTemp: 4600,
    turbulence: 0.9,
    diskThickness: 0.02,
    diskTau: 6,
    jet: false,
    sun: false,
    wormhole: true,
    whOrbit: true,
    whDist: 300,
    whPhase: 327.7,
    whRho: 0.05,
    whLength: 0.01,
    whLensing: 0.05,
    anchor: "wormhole",
    target: "moon",
    fov: 60,
    exposure: 0,
    bgIntensity: 1,
    autoExposure: true,
    shipMount: "chase",
    engine: "crew",
    crewG: 2,
    animate: true,
    timeSpeed: 1 / M_SECONDS,
    ...GAME_QUALITY,
    quality: "game",
    time: 109.6,
    pose: "earthMoon",
  },
  // the mission « Lunar take-off » (game/missions.ts): the Ranger standing where « On the Moon » looks
  "game:moon-takeoff": {
    kind: "craft",
    vessel: "ranger",
    shipMount: "dorsal",
    ...EARTH_VIEW,
    target: "sun",
    fov: 70,
    exposure: 2.3,
    time: T0,
    pose: { body: "moon", at: [20, 0], sunEl: 18, off: [90, -10] },
  },
  // our side: sunlit at 9.5 AU, ~10⁻⁷ of the disk's radiance — auto exposure
  "Gargantua system: departure near Saturn": {
    kind: "look",
    system: "gargantua",
    massSolar: 1e8,
    spin: 0.998,
    diskOuter: 7.5,
    diskTemp: 4600,
    turbulence: 0.9,
    diskThickness: 0.02,
    diskTau: 6,
    jet: false,
    sun: false,
    wormhole: true,
    whOrbit: true,
    whDist: 300,
    whPhase: 327.7,
    whRho: 0.05,
    whLength: 0.01,
    whLensing: 0.05,
    anchor: "wormhole",
    target: "wormhole",
    fov: 50,
    exposure: 0,
    bgIntensity: 1,
    autoExposure: true,
    pose: "saturn",
    timeSpeed: 1 / M_SECONDS,
  },
  "Mission: through the wormhole to the companion star (automatic flight)": {
    kind: "craft",
    vessel: "ranger",
    wormhole: true,
    anchor: "wormhole",
    target: "wormhole",
    whL: -16,
    inclination: 90,
    azimuth: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 55,
    spin: 0.9,
    diskTemp: 5200,
    diskOuter: 18,
    turbulence: 0.9,
    diskThickness: 0.02,
    diskTau: 6,
    jet: false,
    skyL: 0,
    skyB: 0,
    skyRoll: 35,
    sun: true,
    sunOrbit: 70,
    sunRadius: 2.5,
    sunTemp: 4300,
    sunBrightness: 6,
    sunPhase: 0,
    shipMount: "quarter",
    mission: true,
  },
  "Wormhole: our Milky Way from Gargantua's side": {
    kind: "look",
    ...GARGANTUA,
    anchor: "wormhole",
    target: "wormhole",
    whL: 6,
    inclination: 90,
    azimuth: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 55,
    skyL: 180,
    skyB: 0,
    skyRoll: 35,
  },
  "Cinematic: the liquid wormhole": {
    kind: "look",
    ...GARGANTUA,
    anchor: "wormhole",
    target: "wormhole",
    whL: 0.9,
    inclination: 90,
    azimuth: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 60,
    skyL: 180,
    skyB: 0,
    skyRoll: 35,
    cinematic: true,
  },
  "Wormhole: long throat (images wrapped around it)": {
    kind: "look",
    ...GARGANTUA,
    anchor: "wormhole",
    target: "wormhole",
    whLength: 10,
    whLensing: 0.05,
    whL: -17,
    inclination: 90,
    azimuth: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 50,
    skyL: 0,
    skyB: 0,
    skyRoll: 35,
  },
  "Wormhole: strong lensing (W = 0.43 ρ)": {
    kind: "look",
    ...GARGANTUA,
    anchor: "wormhole",
    target: "wormhole",
    whLength: 1,
    whLensing: 0.43,
    whL: -11,
    inclination: 90,
    azimuth: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: 55,
    skyL: 0,
    skyB: 0,
    skyRoll: 35,
  },
  "The mouth before Gargantua (banking flight)": {
    kind: "look",
    ...GARGANTUA,
    anchor: "hole",
    target: "wormhole",
    distance: 34,
    inclination: 70,
    azimuth: -150,
    yaw: -25,
    pitch: 8,
    roll: -25,
    fov: 60,
    time: 0,
    animate: false,
  },
  "Companion star close-up": {
    kind: "look",
    ...GARGANTUA,
    anchor: "hole",
    target: "star",
    distance: 74,
    inclination: 89,
    azimuth: 3.5,
    yaw: -20,
    pitch: -1,
    roll: 0,
    fov: 40,
    time: 0,
    animate: false,
  },
  "The star passing Gargantua": {
    kind: "look",
    ...GARGANTUA,
    anchor: "hole",
    distance: 90,
    inclination: 86,
    azimuth: -3,
    yaw: 6,
    pitch: 0,
    roll: 0,
    fov: 35,
    time: 0,
    animate: false,
  },
  "Gargantua under the distant galaxy": {
    kind: "look",
    ...GARGANTUA,
    wormhole: false,
    background: "alien",
    distance: 26,
    inclination: 80,
    azimuth: 0,
    fov: 50,
    sun: false,
  },
  "Schwarzschild (no spin → no BZ jet)": { kind: "look", spin: 0, distance: 36, inclination: 80, jet: false },
  "Luminet 1979 (bolometric)": {
    kind: "look",
    spin: 0,
    distance: 60,
    inclination: 80,
    fov: 30,
    diskEmission: "bolometric",
    diskTemp: 6000,
    diskOuter: 30,
    turbulence: 0,
    limbDarkening: false,
    exposure: 0.5,
    diskTau: 100,
    jet: false,
  },
  "Hot disk (T = 50 000 K, UV-bright AGN)": { kind: "look", diskTemp: 50000, exposure: -2.5 },
  "EHT: M87* at 230 GHz (20 µas beam)": {
    kind: "look",
    spin: 0.94,
    distance: 200,
    inclination: 163,
    fov: 9,
    disk: false,
    hotFlow: true,
    hotFlowHR: 0.4,
    jet: true,
    band: "230GHz",
    beamUas: 20,
    bloom: 0,
    radioPeak: 4,
    polarization: true,
    polField: "spiral",
    polTickSize: 40,
  },
  "Orbiting hot spot (flare, light echoes)": {
    kind: "look",
    spin: 0.9,
    distance: 30,
    inclination: 78,
    fov: 45,
    jet: false,
    hotSpot: true,
    spotRadius: 7,
    diskBrightness: 0.35,
    turbulence: 0.3,
    animate: true,
    timeSpeed: 15,
  },
  "Face-on (M87*-like hot flow)": {
    kind: "look",
    spin: 0.94,
    distance: 60,
    inclination: 17,
    fov: 30,
    disk: false,
    hotFlow: true,
    hotFlowHR: 0.45,
    hotFlowIntensity: 0.25,
    jet: false,
  },
  "Jet launch (blazar-like, i=20°)": {
    kind: "look",
    spin: 0.95,
    distance: 90,
    inclination: 20,
    fov: 50,
    jetLorentz: 5,
    jetIntensity: 0.03,
  },
  "Jet side view": {
    kind: "look",
    spin: 0.95,
    distance: 110,
    inclination: 75,
    fov: 55,
    jetLorentz: 3,
    jetLength: 220,
    diskOuter: 26,
    jetIntensity: 0.6,
  },
  "Extreme spin a=0.998, edge-on": {
    kind: "look",
    spin: 0.998,
    distance: 25,
    inclination: 89,
    fov: 38,
    yaw: 0,
    pitch: 0,
    shiftMode: "full",
    disk: true,
    hotFlow: false,
    motion: "static",
  },
  "Orbiting at r=8 (aberration)": {
    kind: "look",
    spin: 0.7,
    distance: 8,
    inclination: 80,
    fov: 75,
    motion: "orbit",
    diskOuter: 30,
    exposure: -1.5,
  },
  "Falling in (rain frame)": {
    kind: "look",
    spin: 0.7,
    distance: 6,
    inclination: 70,
    fov: 80,
    motion: "infall",
    diskOuter: 30,
    exposure: -1.5,
  },
  "Lensing grid + shadow guide": {
    kind: "look",
    spin: 0.9,
    distance: 25,
    inclination: 75,
    fov: 50,
    background: "checker",
    disk: false,
    jet: false,
    shadowGuide: true,
  },
};

/** The scenes as they are applied (main.ts applyPreset), by their name — with those made on the way: an eclipse's, the Atlas's. */
export const presets: Record<string, Preset> = Object.fromEntries(Object.entries(SCENES).map(([n, d]) => [n, sceneOf(d)]));

/** a scene in which a craft is flown: marked in the gallery, launched from By ship and the missions, not from the title's free camera */
export const isCraftScene = (name: string) => SCENES[name]?.kind === "craft";

/**
 * The game's world with a craft in it, 15 000 km over the Atlantic: what a craft placed from the title, the Atlas or TARS is put in when the
 * world is not yet the game's (main.ts atlasReady). Not a scene: in no list, nobody picks it — until 31 Dec 2026 it was « the Blue Marble »,
 * now looked at. Applied by its name, by the game and the tests (`#scene=game:world`).
 */
export const GAME_WORLD = "game:world";
const GAME_WORLD_SET: Preset = sceneOf({
  kind: "craft",
  ...EARTH_VIEW,
  vessel: "ranger",
  shipMount: "dorsal",
  target: "earth",
  fov: 55,
  time: T0,
  pose: { at: [-10, -40], altKm: 15000, look: "earth" },
});
Object.defineProperty(presets, GAME_WORLD, { value: GAME_WORLD_SET, enumerable: false });

/**
 * A view's place with the Ranger in it, on its hull's view: what Kerr Bench measures there (quality/env-places.ts) — a flight's cost, not a
 * view's, and the figures of before 31 Dec 2026, when these scenes had the craft, still comparable — `former`: what the view has changed
 * since, as it was (its hour, its exposure). In no list, as GAME_WORLD.
 */
export function aboardScene(name: string, former: Partial<Preset> = {}): string {
  const own = `${name} · aboard`;
  if (!(own in presets)) {
    const { rotation: _r, lookAt: _l, ...p } = presets[name]!;
    const value: Preset = { ...p, ship: true, vessel: "ranger", shipMount: "dorsal", ...former };
    Object.defineProperty(presets, own, { value, enumerable: false });
  }
  return own;
}

/** The settings a scene sets: what only its placing reads left out. */
export function settingsOf(p: Preset): Partial<Settings> {
  const { time: _t, mission: _m, pose: _p, issDistance: _d, issOffset: _o, issDay: _n, fall: _f, ...s } = p;
  return s;
}

/**
 * What each setting is — the one table that says what a scene, a saved game and the player each
 * decide (a setting without a kind does not compile):
 * - "pref": the player's own and the machine's — the budget, the display, the sound, the HUD's
 *   aids. Kept through scenes; a saved game neither carries nor changes them.
 * - "carried": the image's look and the flight's rules, as the player left them — kept through
 *   scenes (unless the scene sets them); a saved game brings its own.
 * - "scene": the scene itself — where, what, when. A scene and a saved game set them.
 */
export type SettingKind = "pref" | "carried" | "scene";

export const SETTING_KIND: Record<keyof Settings, SettingKind> = {
  spin: "scene",
  distance: "scene",
  inclination: "scene",
  azimuth: "scene",
  fov: "scene",
  telescope: "scene",
  telescopeSpot: "pref",
  yaw: "scene",
  pitch: "scene",
  roll: "scene",
  motion: "scene",
  beta: "scene",
  velR: "scene",
  velT: "scene",
  velP: "scene",
  thrust: "scene",
  engine: "scene",
  crewG: "scene",
  fuel: "scene",
  exhaust: "scene",
  massRatio: "scene",
  showGeodesic: "scene",
  rotation: "carried",
  lookAt: "carried",
  target: "scene",
  disk: "scene",
  diskTemp: "scene",
  diskOuter: "scene",
  turbulence: "scene",
  limbDarkening: "scene",
  diskBrightness: "scene",
  diskEmission: "scene",
  diskTau: "scene",
  diskThickness: "scene",
  diskHaze: "scene",
  iss: "scene",
  jwst: "scene",
  soho: "scene",
  endurance: "scene",
  enduranceOrbit: "scene",
  endurancePhase: "scene",
  enduranceIncl: "scene",
  enduranceNode: "scene",
  enduranceSize: "scene",
  enduranceSpin: "scene",
  enduranceLight: "scene",
  diskSmoke: "scene",
  flowPeriod: "scene",
  jet: "scene",
  jetLorentz: "scene",
  jetWidth: "scene",
  jetLength: "scene",
  jetIntensity: "scene",
  jetCutoff: "scene",
  jetKnots: "scene",
  hotFlow: "scene",
  hotFlowHR: "scene",
  hotFlowAlpha: "scene",
  hotFlowIntensity: "scene",
  background: "scene",
  bgIntensity: "carried",
  starSize: "carried",
  starBrightness: "carried",
  skyL: "carried",
  skyB: "carried",
  skyRoll: "carried",
  skyLines: "carried",
  skyNames: "carried",
  starNames: "carried",
  gridEquatorial: "carried",
  gridHorizontal: "carried",
  skyEcliptic: "carried",
  skyChartOpacity: "carried",
  animate: "scene",
  timeSpeed: "scene",
  hotSpot: "scene",
  spotRadius: "scene",
  spotSize: "scene",
  spotTau: "scene",
  spotTemp: "scene",
  spotBrightness: "scene",
  spotPhase: "scene",
  spotHeight: "scene",
  band: "scene",
  radioTau: "scene",
  radioTe: "scene",
  radioNuS: "scene",
  radioJet: "scene",
  beamUas: "scene",
  radioPeak: "scene",
  uasPerM: "scene",
  returningRadiation: "scene",
  diskAlbedo: "scene",
  polarization: "scene",
  polView: "scene",
  polField: "scene",
  polFraction: "scene",
  polJetPitch: "scene",
  polTickSize: "scene",
  renderMode: "scene",
  shiftMode: "scene",
  realtimeSubsampling: "pref",
  realtimeBudget: "pref",
  fpsCap: "pref",
  showFps: "pref",
  showLoading: "pref",
  showNetwork: "pref",
  glassBlur: "pref",
  temporalReprojection: "pref",
  sharpen: "pref",
  motionDetail: "pref",
  purkinje: "pref",
  motionBlur: "pref",
  farFieldLut: "pref",
  cloudForm: "scene",
  cloudDetail: "pref",
  volumetricClouds: "pref",
  earthClouds: "scene",
  aurora: "scene",
  auroraLive: "pref",
  magnetosphere: "pref",
  refraction: "pref",
  mirage: "pref",
  horizonMaps: "pref",
  autoWarp: "scene",
  earthTerrain: "scene",
  earthTerrainCache: "pref",
  earthOrtho: "pref",
  orthoDelight: "pref",
  earthIgnRelief: "pref",
  earthIgnSilhouettes: "pref",
  earthOverture: "pref",
  earthTerrainRasterView: "pref",
  earthTerrainRasterLevel: "pref",
  earthTerrainRasterUse: "pref",
  earthPipeline: "pref",
  earthRasterShading: "pref",
  earthRasterScale: "pref",
  earthSurface: "scene",
  earthScenery: "scene",
  groundRelight: "pref",
  detailReach: "pref",
  earthSceneryShadows: "scene",
  sceneryHitboxes: "pref",
  lightPixelCap: "pref",
  lightCraftMaps: "pref",
  lightKernels: "pref",
  lightStillTrace: "pref",
  lightSceneryStream: "pref",
  lightScenery: "pref",
  lightSceneryBuild: "pref",
  lightCellsFlow: "pref",
  lightSceneryOnce: "pref",
  lightSky: "pref",
  lightCraftShadow: "pref",
  lightCockpitScreens: "pref",
  lightEarthMaps: "pref",
  lightSceneryWorker: "pref",
  earthGrass: "pref",
  earthLowCover: "pref",
  earthDetail: "pref",
  earthStreetLamps: "pref",
  earthGrassDensity: "pref",
  earthGrassReach: "pref",
  earthGrassWind: "pref",
  edmundsTreeDist: "pref",
  edmundsTreeLod: "pref",
  edmundsFarTreeDist: "pref",
  edmundsTreeDensity: "pref",
  walkSpeed: "pref",
  runSpeed: "pref",
  jumpSpeed: "pref",
  characterDistance: "pref",
  realtimeEps: "pref",
  realtimeSteps: "pref",
  qualityEps: "pref",
  qualitySteps: "pref",
  targetSpp: "pref",
  adaptiveIntegrator: "pref",
  integratorTolerance: "pref",
  noiseThreshold: "pref",
  temporalBlend: "scene",
  denoise: "pref",
  denoiseStrength: "pref",
  exposure: "carried",
  autoExposure: "scene",
  bloom: "carried",
  dof: "carried",
  dofAperture: "carried",
  dofFocus: "carried",
  lensFlare: "carried",
  tonemap: "carried",
  lookProfile: "pref",
  cameraLens: "pref",
  goproHud: "pref",
  hdr: "pref",
  hdrPeak: "pref",
  pixelRatio: "pref",
  quality: "pref",
  shadowGuide: "scene",
  massSolar: "carried",
  cinematicSpeed: "carried",
  wormhole: "scene",
  anchor: "scene",
  whL: "scene",
  whRho: "scene",
  whLength: "scene",
  whLensing: "scene",
  whDist: "scene",
  whIncl: "scene",
  whAzimuth: "scene",
  whOrbit: "scene",
  whPhase: "scene",
  journeyDuration: "scene",
  cinematic: "carried",
  waterRipples: "carried",
  waterMirror: "carried",
  waterSpeed: "carried",
  waterGlow: "carried",
  waterColor: "carried",
  waterDensity: "carried",
  waterGlowColor: "carried",
  ship: "carried",
  vessel: "scene",
  shipMount: "carried",
  camSoft: "pref",
  camBinding: "pref",
  camDampPitch: "pref",
  camDampYaw: "pref",
  camDampRoll: "pref",
  camDampPos: "pref",
  camLookahead: "pref",
  camScreenX: "pref",
  camScreenY: "pref",
  camDutch: "pref",
  camNoise: "pref",
  camNoiseAmp: "pref",
  camNoiseFreq: "pref",
  camImpulse: "pref",
  camBlend: "pref",
  camBlendTime: "pref",
  voyageBy: "pref",
  voyageBeta: "pref",
  voyageSeconds: "pref",
  voyageG: "pref",
  voyageWall: "pref",
  voyageWho: "pref",
  voyageCine: "pref",
  subjectView: "pref",
  issView: "scene",
  camSpeedFov: "pref",
  cineShot: "pref",
  cineShake: "pref",
  flightShake: "pref",
  heatHaze: "pref",
  f35GEffects: "pref",
  f35Vapour: "pref",
  f35Breathing: "pref",
  f35GLimit: "pref",
  f35Law: "pref",
  f35Assist: "pref",
  f35AarMode: "pref",
  f35AutoProtect: "pref",
  f35Instructor: "pref",
  f35InfiniteFuel: "pref",
  f35Variant: "pref",
  f35InfiniteAmmo: "pref",
  f35Invulnerable: "pref",
  f35AiSkill: "pref",
  formShape: "pref",
  formSpacing: "pref",
  formPos: "pref",
  wingmen: "pref",
  traffic: "pref",
  lighthouses: "pref",
  lighthouseBeams: "pref",
  gisFlight: "pref",
  seaLife: "pref",
  trafficDelay: "pref",
  atcRadio: "pref",
  tcas: "pref",
  nearSea: "pref",
  nearSeaRes: "pref",
  seaState: "pref",
  tide: "pref",
  seaFrom: "pref",
  seaFft: "pref",
  f35EnemyMissiles: "pref",
  f35Radar: "pref",
  f35RadarRange: "pref",
  f35RadarRelief: "pref",
  radarTrails: "pref",
  radarTrailLock: "pref",
  radarTrailMissiles: "pref",
  f35ThreatCalls: "pref",
  f35RadioRoles: "pref",
  f35WeaponPanel: "pref",
  f35Avionics: "pref",
  f35HmdColor: "pref",
  f35HmdBrightness: "pref",
  f35HmdLook: "pref",
  f35PcdStyle: "pref",
  a320Livery: "pref",
  a320Assist: "pref",
  a320Start: "pref",
  a320Effects: "pref",
  f35PcdBrightness: "pref",
  netMenu: "pref",
  netFreeFight: "pref",
  netCrewActions: "pref",
  netLightDelay: "pref",
  cineDynamicFov: "pref",
  characterShoulder: "pref",
  shipAlbedo: "carried",
  shipMetal: "carried",
  shipRough: "carried",
  shipLight: "carried",
  shipCoat: "carried",
  shipLookYaw: "scene",
  shipLookPitch: "scene",
  sun: "scene",
  sunOrbit: "scene",
  sunRadius: "scene",
  sunTemp: "scene",
  sunBrightness: "scene",
  sunPhase: "scene",
  sunMass: "scene",
  system: "scene",
  turnRate: "carried",
  turnAccel: "carried",
  rcsFraction: "carried",
  crashSpeed: "carried",
  gearForgiving: "pref",
  spaceAssist: "pref",
  spaceInfinitePropellant: "pref",
  spaceAutoProtect: "pref",
  spaceFailures: "pref",
  spaceConsumables: "pref",
  heliAssist: "pref",
  heliProtect: "pref",
  shuttleEngineer: "pref",
  gyroscopes: "pref",
  wind: "pref",
  sunShafts: "pref",
  wxSpeed: "carried",
  wxFrom: "carried",
  wxGust: "carried",
  wxShear: "carried",
  wxTurbulence: "carried",
  wxVisibility: "carried",
  wxFogTop: "carried",
  wxRain: "carried",
  wxLightning: "carried",
  wxDust: "carried",
  wxTemperature: "carried",
  wxDew: "carried",
  wxPressure: "carried",
  wx1Base: "carried",
  wx1Depth: "carried",
  wx1Cover: "carried",
  wx1Density: "carried",
  wx2Base: "carried",
  wx2Depth: "carried",
  wx2Cover: "carried",
  wx2Density: "carried",
  wx3Base: "carried",
  wx3Depth: "carried",
  wx3Cover: "carried",
  wx3Density: "carried",
  weather: "carried",
  ballistic: "carried",
  damage: "carried",
  flightMode: "scene",
  antigrav: "carried",
  autosave: "pref",
  autosaveEvery: "pref",
  rangerStatus: "pref",
  soiRings: "pref",
  lagrangePoints: "pref",
  pathInView: "carried",
  hudHorizon: "pref",
  hudKind: "pref",
  hudViews: "pref",
  hudJet: "pref",
  visualAssist: "pref",
  units: "pref",
  speedLines: "pref",
  gVignette: "pref",
  hudHeading: "pref",
  hudBank: "pref",
  hudMarkers: "pref",
  hudEdge: "pref",
  hudAoA: "pref",
  hudEnergy: "pref",
  hudDirector: "pref",
  hudPath: "pref",
  hudFuture: "pref",
  hudImpact: "pref",
  hudRunway: "pref",
  a320GlideAid: "pref",
  hudAllRunways: "pref",
  approachPathOnMap: "pref",
  approachProfile: "pref",
  approachAutoTailwindKt: "pref",
  approachShowBuilt: "pref",
  ilsIdentAudio: "pref",
  markerAudio: "pref",
  hudHover: "pref",
  keyHints: "pref",
  scannerMode: "pref",
  scannerIntensity: "pref",
  scannerLabels: "pref",
  scannerSound: "pref",
  showLicenses: "pref",
  verifyWatch: "pref",
  showNavball: "pref",
  uiScale: "pref",
  hudPalette: "pref",
  reduceMotion: "pref",
  hudBurn: "pref",
  hudDock: "pref",
  hudRelativity: "pref",
  cockpitAids: "pref",
  autoGear: "pref",
  cockpitPages: "pref",
  cabinLight: "pref",
  nightLighting: "pref",
  navLights: "carried",
  strobeLights: "carried",
  landingLights: "carried",
  sound: "pref",
  soundVolume: "pref",
  soundAlerts: "pref",
  soundBeeps: "pref",
  soundEngines: "pref",
  soundWorld: "pref",
  soundAmbience: "pref",
  soundUi: "pref",
  soundHeadphones: "pref",
  groundAlerts: "pref",
  voice: "pref",
  soundVoice: "pref",
  subtitles: "pref",
  music: "pref",
  soundMusic: "pref",
  tarsRemarks: "pref",
  tarsHonesty: "pref",
  tarsHumour: "pref",
  tarsOnline: "pref",
  tarsModel: "pref",
  tarsWake: "pref",
  tarsEar: "pref",
  tarsEarModel: "pref",
  tarsEarLang: "pref",
  tarsTalkMode: "pref",
  tarsVoiceEngine: "pref",
  tarsVoiceFr: "pref",
  tarsVoiceEn: "pref",
  tarsVoiceEffect: "pref",
  tarsSystemVoice: "pref",
  tarsVoiceRate: "pref",
  tarsVoicePitch: "pref",
  radioVoiceEngine: "pref",
  radioVoiceFr: "pref",
  radioVoiceEn: "pref",
  tarsBudget: "pref",
  haptics: "pref",
  pupitre: "pref",
  pupitreBright: "pref",
  pupitreAutoLight: "pref",
  pupitreTilt: "pref",
  pupitreSound: "pref",
  dynamicResolution: "pref",
  droneStickMode: "pref",
  droneThrottle: "pref",
  droneProps3d: "pref",
  droneMap: "pref",
  droneMapRange: "pref",
  flypad: "pref",
  // (DS6: the pilot's own drone — kept across scenes, never in a save, as a radio's profile is)
  droneRatesType: "pref",
  droneLoopKhz: "pref",
  dronePreset: "pref",
  ...(Object.fromEntries(TUNING_NUMBER_KEYS.map((k) => [k, "pref"])) as Record<(typeof TUNING_NUMBER_KEYS)[number], "pref">),
};

/** The settings of these kinds. */
export const settingKeys = (...kinds: SettingKind[]) =>
  (Object.keys(SETTING_KIND) as (keyof Settings)[]).filter((k) => kinds.includes(SETTING_KIND[k]));

/** The settings of these kinds, taken from `s`. */
export const pickSettings = (s: Settings, ...kinds: SettingKind[]): Partial<Settings> =>
  Object.fromEntries(settingKeys(...kinds).map((k) => [k, s[k]]));

/** The world is the game's: the wormhole's, Gargantua's system with ours (main.ts atlasReady keeps the scene then). */
export const isGameWorld = (s: Pick<Settings, "wormhole" | "system">) => s.wormhole && s.system === "gargantua";
/**
 * The settings a craft placed from the title flies with (main.ts placeShip → atlasReady): these, when the world is already the game's;
 * else GAME_WORLD's, as applyPreset sets them (the defaults, the « pref » and « carried » settings kept, the preset). What the
 * title's Earth flight is compiled ahead with (renderer.prewarmEarthFlight) — from the first launch's defaults too (PLAN-REGLAGES-MACHINES
 * B1, 16 Dec 2026: it compiled the defaults' jet, no wormhole, for a flight that has neither).
 */
export function gameWorldSettings(s: Settings): Settings {
  if (isGameWorld(s)) return s;
  return { ...defaultSettings(), ...pickSettings(s, "pref", "carried"), ...settingsOf(GAME_WORLD_SET) };
}
